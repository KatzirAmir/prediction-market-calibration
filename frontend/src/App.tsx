import { useEffect, useMemo, useState } from "react";
import CalibrationChart from "./components/CalibrationChart";
import CategoryScorecard from "./components/CategoryScorecard";
import { CategoryToggle, HorizonToggle, WeightToggle } from "./components/Controls";
import LongshotChart from "./components/LongshotChart";
import MarketExplorer from "./components/MarketExplorer";
import Methodology from "./components/Methodology";
import SqlDrawer from "./components/SqlDrawer";
import UpsetExplorer from "./components/UpsetExplorer";
import { query } from "./lib/duckdb";
import { formatBrier, formatRefresh, formatVolume, horizonLabel } from "./lib/format";
import { calibrationPunchline, roiPunchline, scorecardPunchline, upsetPunchline } from "./lib/punchlines";
import { asBin, asKpis, asMarket, asRoi, asScore, asUpset } from "./lib/rows";
import {
  KPI_SQL,
  UPSET_SQL,
  calibrationSql,
  explorerCountSql,
  explorerSql,
  filteredCalibrationSql,
  roiSql,
  scorecardSql,
} from "./lib/sql";
import type { CalibrationBin, CategoryFilter, Horizon, Kpis, MarketRow, PipelineMeta, RoiRow, ScorecardRow, UpsetPoint, Weighting } from "./types";

const REPO = "https://github.com/KatzirAmir/prediction-market-calibration";
const DOCS = `${import.meta.env.BASE_URL}dbt-docs/index.html`;

const CALIBRATION_LINEAGE =
  "mart_calibration_bins → int_market_horizon_snapshots (ASOF join) → stg_markets + stg_price_history → Gamma and price-history Parquet. Macros: assign_probability_bin, wilson_ci_lower, wilson_ci_upper.";
const SCORE_LINEAGE =
  "mart_category_scorecard → int_market_horizon_snapshots. Brier skill uses brier_score against a 0.25 baseline. ECE is the count-weighted absolute gap inside assign_probability_bin.";
const ROI_LINEAGE =
  "mart_longshot_roi → int_market_horizon_snapshots. Yes payout is 100/price when the outcome is 1, else 0. No is the same stake at 1 − price.";
const UPSET_LINEAGE =
  "mart_biggest_upsets → stg_markets + stg_price_history. Winning side below 15%, top 60 by volume, trajectory downsampled to about 80 points.";

export default function App() {
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [horizon, setHorizon] = useState<Horizon>(7);
  const [category, setCategory] = useState<CategoryFilter>("All Categories");
  const [weight, setWeight] = useState<Weighting>("equal");
  const [bins, setBins] = useState<CalibrationBin[]>([]);
  const [scores, setScores] = useState<ScorecardRow[]>([]);
  const [roi, setRoi] = useState<RoiRow[]>([]);
  const [upsets, setUpsets] = useState<UpsetPoint[]>([]);
  const [markets, setMarkets] = useState<MarketRow[]>([]);
  const [marketTotal, setMarketTotal] = useState(0);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("volume");
  const [kpis, setKpis] = useState<Kpis | null>(null);
  const [meta, setMeta] = useState<PipelineMeta | null>(null);
  const [selectedUpset, setSelectedUpset] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    readyProbe().then(
      () => {
        if (!stale) setStatus("ready");
      },
      (err: unknown) => {
        if (!stale) {
          setError(err instanceof Error ? err.message : String(err));
          setStatus("error");
        }
      },
    );
    return () => {
      stale = true;
    };
  }, []);

  useEffect(() => {
    if (status !== "ready") return;
    let stale = false;
    Promise.all([query(KPI_SQL), query(UPSET_SQL), fetch(`${import.meta.env.BASE_URL}data/pipeline_metadata.json`).then((res) => (res.ok ? res.json() : null))])
      .then(([kpiRows, upsetRows, metadata]) => {
        if (stale) return;
        setKpis(asKpis(kpiRows[0] ?? {}));
        const points = upsetRows.map(asUpset);
        setUpsets(points);
        setSelectedUpset(points[0]?.market_id ?? null);
        setMeta(metadata as PipelineMeta | null);
      })
      .catch((err: unknown) => {
        if (!stale) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      stale = true;
    };
  }, [status]);

  useEffect(() => {
    if (status !== "ready") return;
    let stale = false;
    Promise.all([query(calibrationSql(horizon)), query(scorecardSql(horizon)), query(roiSql(horizon))])
      .then(([binRows, scoreRows, roiRows]) => {
        if (stale) return;
        setBins(binRows.map(asBin));
        setScores(scoreRows.map(asScore));
        setRoi(roiRows.map(asRoi));
      })
      .catch((err: unknown) => {
        if (!stale) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      stale = true;
    };
  }, [status, horizon]);

  useEffect(() => {
    if (status !== "ready") return;
    let stale = false;
    const handle = window.setTimeout(() => {
      Promise.all([query(explorerSql(search, sort)), query(explorerCountSql(search))])
        .then(([rows, countRows]) => {
          if (stale) return;
          setMarkets(rows.map(asMarket));
          setMarketTotal(Number(countRows[0]?.n ?? 0));
        })
        .catch((err: unknown) => {
          if (!stale) setError(err instanceof Error ? err.message : String(err));
        });
    }, 150);
    return () => {
      stale = true;
      window.clearTimeout(handle);
    };
  }, [status, search, sort]);

  const heroBins = useMemo(
    () => bins.filter((bin) => bin.category_filter === category),
    [bins, category],
  );
  const hero = calibrationPunchline(heroBins, horizon);
  const heroN = heroBins.reduce((total, bin) => total + bin.market_count, 0);
  const heroVolume = heroBins.reduce((total, bin) => total + bin.total_volume_usd, 0);
  const scoreLine = scorecardPunchline(scores, horizon);
  const roiLine = roiPunchline(roi, horizon);
  const upsetLine = upsetPunchline(upsets);
  const upsetIds = useMemo(() => new Set(upsets.map((point) => point.market_id)), [upsets]);

  return (
    <div className="mx-auto max-w-[1080px] px-5 pb-20 pt-8">
      <header className="border-y border-ink py-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <p className="font-sans text-[11px] uppercase tracking-[0.22em] text-cobalt">The Calibration Lab</p>
          <nav className="flex gap-5 font-sans text-sm">
            <a className="text-ink underline decoration-line underline-offset-4" href={DOCS} target="_blank" rel="noreferrer">
              View dbt Lineage & Docs →
            </a>
            <a className="text-ink underline decoration-line underline-offset-4" href={REPO} target="_blank" rel="noreferrer">
              GitHub Repo
            </a>
          </nav>
        </div>
        <h1 className="mt-4 max-w-3xl font-serif text-5xl leading-[1.05] text-ink md:text-6xl">
          Auditing prediction market accuracy
        </h1>
        <p className="mt-4 max-w-2xl font-serif text-xl leading-snug text-ink">
          Resolved Polymarket contracts with at least $10,000 traded, graded on the Yes price posted days before the outcome.
        </p>
      </header>

      <section className="mt-6 grid grid-cols-2 gap-px border border-line bg-line md:grid-cols-4">
        <Kpi label="Markets audited" value={kpis ? kpis.markets.toLocaleString("en-US") : "—"} />
        <Kpi label="Total volume" value={kpis ? formatVolume(kpis.volume) : "—"} />
        <Kpi label="Overall 7-day Brier" value={kpis?.brier7 === null || kpis?.brier7 === undefined ? "—" : formatBrier(kpis.brier7)} />
        <Kpi label="Last pipeline refresh" value={formatRefresh(meta?.run_timestamp)} />
      </section>
      {kpis && (
        <p className="mt-3 font-sans text-sm text-slate">
          {kpis.markets.toLocaleString("en-US")} contracts across {kpis.events.toLocaleString("en-US")} events.
          The 7-day Brier averages {kpis.brierN.toLocaleString("en-US")} contracts with a price at least a week before close.
        </p>
      )}

      {status === "loading" && <p className="mt-16 font-serif text-2xl text-ink">Loading the audit tables…</p>}
      {status === "error" && <p className="mt-16 font-serif text-2xl text-crimson">{error}</p>}
      {error && status === "ready" && <p className="mt-6 font-sans text-sm text-crimson">{error}</p>}

      {status === "ready" && (
        <>
          <section className="mt-14">
            <p className="font-sans text-xs uppercase tracking-[0.18em] text-cobalt">01 · Calibration</p>
            <h2 className="mt-2 max-w-3xl font-serif text-4xl leading-tight text-ink">{hero.title}</h2>
            <p className="mt-3 font-sans text-sm text-slate">
              n = {heroN.toLocaleString("en-US")} contracts
              {hero.n > 0 ? ` · ${hero.n.toLocaleString("en-US")} priced under 10%` : ""} · {formatVolume(heroVolume)} · {horizonLabel(horizon)} before resolution
              {category !== "All Categories" ? ` · ${category}` : ""}
            </p>
            <div className="mt-6 flex flex-col gap-4 border border-line bg-white p-4 md:p-6">
              <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
                <HorizonToggle value={horizon} onChange={setHorizon} />
                <WeightToggle value={weight} onChange={setWeight} />
              </div>
              <CategoryToggle value={category} onChange={setCategory} />
              <CalibrationChart bins={heroBins} weight={weight} />
              <p className="font-sans text-xs leading-relaxed text-slate">
                Dashed line: a perfect book. Shaded band: 95% Wilson interval on the equal-weighted win rate. Bubbles scale with dollars traded.
                {weight === "volume" ? " Points use the volume-weighted win rate; the band stays a count interval." : " Points are equal-weighted across contracts."}
              </p>
              <SqlDrawer sql={filteredCalibrationSql(horizon, category)} lineage={CALIBRATION_LINEAGE} />
            </div>
          </section>

          <section className="mt-16">
            <p className="font-sans text-xs uppercase tracking-[0.18em] text-cobalt">02 · Categories</p>
            <h2 className="mt-2 max-w-3xl font-serif text-4xl leading-tight text-ink">{scoreLine}</h2>
            <p className="mt-3 font-sans text-sm text-slate">
              Ranked from sharpest to loosest by mean Brier score at {horizonLabel(horizon)}. A click filters the curve above.
            </p>
            <div className="mt-6">
              <CategoryScorecard
                rows={scores}
                bins={bins}
                selected={category}
                onSelect={(next) => setCategory(next as CategoryFilter)}
              />
            </div>
            <SqlDrawer sql={scorecardSql(horizon)} lineage={SCORE_LINEAGE} />
          </section>

          <section className="mt-16">
            <p className="font-sans text-xs uppercase tracking-[0.18em] text-cobalt">03 · The longshot tax</p>
            <h2 className="mt-2 max-w-3xl font-serif text-4xl leading-tight text-ink">{roiLine.title}</h2>
            <p className="mt-3 font-sans text-sm text-slate">
              n = {roiLine.n.toLocaleString("en-US")} contracts under 10% · each bar is the average profit on a $100 Yes stake · {horizonLabel(horizon)}
            </p>
            <div className="mt-6 border border-line bg-white p-4 md:p-6">
              <HorizonToggle value={horizon} onChange={setHorizon} />
              <div className="mt-4">
                <LongshotChart rows={roi} />
              </div>
              <p className="font-sans text-xs text-slate">
                Crimson is a losing stake. Emerald cleared the $100 cost. Labels are the dollar result, which is also the ROI in percent.
              </p>
              <SqlDrawer sql={roiSql(horizon)} lineage={ROI_LINEAGE} />
            </div>
          </section>

          <section className="mt-16" id="twists">
            <p className="font-sans text-xs uppercase tracking-[0.18em] text-cobalt">04 · Plot twists</p>
            <h2 className="mt-2 max-w-3xl font-serif text-4xl leading-tight text-ink">{upsetLine}</h2>
            <p className="mt-3 font-sans text-sm text-slate">
              Highest-volume contracts whose winning side traded below 15% before the close.
            </p>
            <div className="mt-6">
              <UpsetExplorer rows={upsets} selectedId={selectedUpset} onSelect={setSelectedUpset} />
            </div>
            <SqlDrawer sql={UPSET_SQL} lineage={UPSET_LINEAGE} />
            <MarketExplorer
              rows={markets}
              total={marketTotal}
              search={search}
              sort={sort}
              onSearch={setSearch}
              onSort={setSort}
              upsetIds={upsetIds}
              onUpset={(marketId) => {
                setSelectedUpset(marketId);
                document.getElementById("twists")?.scrollIntoView({ behavior: "smooth" });
              }}
            />
            <SqlDrawer sql={explorerSql(search, sort)} lineage="mart_market_explorer, one row per contract, with the 1-day, 7-day, and 30-day Yes price and Brier score." />
          </section>

          <Methodology />
        </>
      )}
    </div>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-paper px-4 py-3">
      <div className="font-sans text-[11px] uppercase tracking-[0.14em] text-slate">{label}</div>
      <div className="mt-1 font-mono text-lg tabular-nums text-ink">{value}</div>
    </div>
  );
}

async function readyProbe(): Promise<void> {
  await query("SELECT 1 AS ok");
}
