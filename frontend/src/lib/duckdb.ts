import * as duckdb from "@duckdb/duckdb-wasm";
import ehWasm from "@duckdb/duckdb-wasm/dist/duckdb-eh.wasm?url";
import ehWorker from "@duckdb/duckdb-wasm/dist/duckdb-browser-eh.worker.js?url";
import mvpWasm from "@duckdb/duckdb-wasm/dist/duckdb-mvp.wasm?url";
import mvpWorker from "@duckdb/duckdb-wasm/dist/duckdb-browser-mvp.worker.js?url";

const BUNDLES: duckdb.DuckDBBundles = {
  mvp: { mainModule: mvpWasm, mainWorker: mvpWorker },
  eh: { mainModule: ehWasm, mainWorker: ehWorker },
};

const FILES = [
  "mart_calibration_bins.parquet",
  "mart_category_scorecard.parquet",
  "mart_longshot_roi.parquet",
  "mart_biggest_upsets.parquet",
  "mart_market_explorer.parquet",
];

let opening: Promise<duckdb.AsyncDuckDBConnection> | null = null;
let queue: Promise<unknown> = Promise.resolve();

function normalize(value: unknown): unknown {
  if (typeof value === "bigint") return Number(value);
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(normalize);
  if (value && typeof value === "object") {
    const proto = Object.getPrototypeOf(value);
    if (proto === Object.prototype || proto === null) {
      const out: Record<string, unknown> = {};
      for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
        out[key] = normalize(entry);
      }
      return out;
    }
    if (typeof (value as { valueOf?: () => unknown }).valueOf === "function") {
      const primitive = (value as { valueOf: () => unknown }).valueOf();
      if (typeof primitive !== "object" || primitive === null) return normalize(primitive);
    }
  }
  return value;
}

async function open(): Promise<duckdb.AsyncDuckDBConnection> {
  const bundle = await duckdb.selectBundle(BUNDLES);
  if (bundle.pthreadWorker) {
    throw new Error("Refusing the multi-threaded DuckDB bundle. GitHub Pages cannot set COOP/COEP.");
  }
  if (!bundle.mainWorker) {
    throw new Error("DuckDB bundle is missing its single-threaded worker.");
  }
  const worker = new Worker(bundle.mainWorker);
  worker.addEventListener("error", (event) => {
    console.error("DuckDB worker error", event.message);
  });
  const db = new duckdb.AsyncDuckDB(new duckdb.ConsoleLogger(), worker);
  await db.instantiate(bundle.mainModule);
  const base = import.meta.env.BASE_URL;
  for (const name of FILES) {
    const url = `${base}data/${name}`;
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Could not load ${url} (${response.status})`);
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    await db.registerFileBuffer(name, bytes);
  }
  const conn = await db.connect();
  const probe = await conn.query("SELECT count(*) AS n FROM read_parquet('mart_market_explorer.parquet')");
  const probeRow = probe.toArray()[0]?.toJSON() as { n?: unknown } | undefined;
  const n = Number(probeRow?.n ?? 0);
  if (!Number.isFinite(n) || n < 1) {
    throw new Error("DuckDB-WASM opened the marts but found no audited markets.");
  }
  return conn;
}

export function ready(): Promise<duckdb.AsyncDuckDBConnection> {
  if (!opening) opening = open();
  return opening;
}

export async function query(sql: string): Promise<Record<string, unknown>[]> {
  const run = queue.then(async () => {
    const conn = await ready();
    const table = await conn.query(sql);
    return table.toArray().map((row) => normalize(row.toJSON()) as Record<string, unknown>);
  });
  queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}
