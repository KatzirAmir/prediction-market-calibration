import { useEffect, useMemo, useState } from "react";
import Archive from "./components/Archive";
import BeliefChart from "./components/BeliefChart";
import DeskGrid from "./components/DeskGrid";
import HeroChapter from "./components/HeroChapter";
import MethodDrawer from "./components/MethodDrawer";
import TrapChart from "./components/TrapChart";
import { query } from "./lib/duckdb";
import { formatPct, formatUpdated, horizonPhrase } from "./lib/format";
import { EXPLORER_SQL, KPI_SQL, UPSET_SQL, calibrationSql, roiSql, scorecardSql } from "./lib/sql";
import { groupUpsets } from "./lib/upsets";
import { asBin, asKpis, asMarket, asRoi, asScore, asUpset } from "./lib/rows";
import {
  CATEGORIES,
  HORIZONS,
  type CalibrationBin,
  type CategoryFilter,
  type Horizon,
  type Kpis,
  type MarketRow,
  type PipelineMeta,
  type RoiRow,
  type ScorecardRow,
  type UpsetPoint,
} from "./types";

const REPO = "https://github.com/KatzirAmir/prediction-market-calibration";

export default function App() {
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [horizon, setHorizon] = useState<Horizon>(7);
  const [category, setCategory] = useState<CategoryFilter>("All Categories");
  const [band, setBand] = useState(false);
  const [stake, setStake] = useState(100);
  const [drawer, setDrawer] = useState(false);
  const [bins, setBins] = useState<CalibrationBin[]>([]);
  const [scores, setScores] = useState<ScorecardRow[]>([]);
  const [roi, setRoi] = useState<RoiRow[]>([]);
  const [upsets, setUpsets] = useState<UpsetPoint[]>([]);
  const [markets, setMarkets] = useState<MarketRow[]>([]);
  const [kpis, setKpis] = useState<Kpis | null>(null);
  const [meta, setMeta] = useState<PipelineMeta | null>(null);

  useEffect(() => {
    let stale = false;
    Promise.all([
      query(KPI_SQL),
      query(UPSET_SQL),
      query(EXPLORER_SQL),
      fetch(`${import.meta.env.BASE_URL}data/pipeline_metadata.json`).then((res) => (res.ok ? res.json() : null)),
    ])
      .then(([kpiRows, upsetRows, marketRows, metadata]) => {
        if (stale) return;
        setKpis(asKpis(kpiRows[0] ?? {}));
        setUpsets(upsetRows.map(asUpset));
        setMarkets(marketRows.map(asMarket));
        setMeta(metadata as PipelineMeta | null);
        setStatus("ready");
      })
      .catch((err: unknown) => {
        if (stale) return;
        setError(err instanceof Error ? err.message : "The audit tables did not open.");
        setStatus("error");
      });
    return () => {
      stale = true;
    };
  }, []);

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
        if (!stale) setError(err instanceof Error ? err.message : "A chart query failed.");
      });
    return () => {
      stale = true;
    };
  }, [status, horizon]);

  const visibleBins = useMemo(
    () => bins.filter((bin) => bin.category_filter === category),
    [bins, category],
  );
  const groups = useMemo(() => groupUpsets(upsets), [upsets]);
  const featured = groups.slice(0, 6);
  const queries = [
    { title: "Does the price match what happened?", sql: calibrationSql(horizon) },
    { title: "What a blind bet returned", sql: roiSql(horizon) },
    { title: "Plot twists", sql: UPSET_SQL },
    { title: "Every market", sql: EXPLORER_SQL },
    { title: "The grade on the masthead", sql: KPI_SQL },
  ];

  const chooseCategory = (next: string) => {
    if ((CATEGORIES as readonly string[]).includes(next)) {
      setCategory(next as CategoryFilter);
      document.getElementById("belief")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  return (
    <div className="mx-auto max-w-page px-5">
      <header className="flex flex-wrap items-center justify-between gap-4 py-8">
        <div className="flex items-center gap-3">
          <p className="font-sans text-[11px] font-medium uppercase tracking-[0.22em] text-ink">The Crowd Audit</p>
          <span className="live-dot relative inline-flex h-2 w-2 rounded-full bg-sage" aria-hidden="true" />
          <p className="font-sans text-sm text-secondary">Updated {formatUpdated(meta?.run_timestamp)}</p>
        </div>
        <nav className="flex flex-wrap gap-x-5 gap-y-2 font-sans text-sm">
          <button type="button" className="text-ink" onClick={() => setDrawer(true)}>
            Methodology & SQL
          </button>
          <a className="text-ink" href="./dbt-docs/index.html" target="_blank" rel="noreferrer">
            dbt Lineage ↗
          </a>
          <a className="text-ink" href={REPO} target="_blank" rel="noreferrer">
            GitHub ↗
          </a>
        </nav>
      </header>

      {status === "loading" && <p className="py-24 font-serif text-3xl text-ink">Reading the contracts…</p>}
      {status === "error" && <p className="py-24 font-serif text-3xl text-terracotta">{error}</p>}

      {status === "ready" && (
        <main>
          <HeroChapter kpis={kpis} featured={featured} />

          <section id="belief" className="grid items-start gap-10 py-20 lg:grid-cols-12">
            <div className="min-w-0 lg:col-span-4">
              <h2 className="font-serif text-4xl font-medium leading-tight text-ink">Does 70% actually mean 70%?</h2>
              <p key={`${horizon}-${category}`} className="rise mt-6 font-serif text-2xl leading-snug text-ink">
                <BeliefLine bins={visibleBins} />
              </p>
              <div className="mt-5 space-y-3 font-sans text-sm leading-relaxed text-secondary">
                <p>Each dot is a price range, {horizonPhrase(horizon)}.</p>
                <p>The dashed line is a perfect crowd: a 70% price happens 70% of the time.</p>
                <p>Dots above the line happened more often than traders thought. Dots below happened less.</p>
              </div>
              <div className="mt-8 flex flex-wrap gap-2">
                {HORIZONS.map((item) => (
                  <Pill key={item} active={horizon === item} onClick={() => setHorizon(item)}>
                    {`${item}d`}
                  </Pill>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {CATEGORIES.map((item) => (
                  <Pill key={item} active={category === item} onClick={() => setCategory(item)}>
                    {item === "All Categories" ? "All" : item === "Pop Culture & Other" ? "Pop culture" : item}
                  </Pill>
                ))}
              </div>
              <button
                type="button"
                aria-pressed={band}
                className="mt-4 font-sans text-sm text-secondary"
                onClick={() => setBand((value) => !value)}
              >
                {band ? "Hide the uncertainty band" : "Show uncertainty band"}
              </button>
            </div>
            <div className="min-w-0 lg:col-span-8">
              <BeliefChart bins={visibleBins} showBand={band} />
            </div>
          </section>

          <section className="py-20">
            <h2 className="max-w-3xl font-serif text-4xl font-medium leading-tight text-ink">
              The penny-stock trap vs. the underdog sweet spot
            </h2>
            <div className="mt-10">
              <TrapChart rows={roi} bins={visibleBins} stake={stake} onStake={setStake} />
            </div>
          </section>

          <section className="py-20">
            <h2 className="font-serif text-4xl font-medium leading-tight text-ink">Which crowds were actually sharp?</h2>
            <p key={horizon} className="rise mt-4 max-w-2xl font-serif text-2xl leading-snug text-ink">
              <SharpLine rows={scores} />
            </p>
            <div className="mt-8">
              <DeskGrid rows={scores} bins={bins} selected={category} onSelect={chooseCategory} />
            </div>
          </section>

          <Archive groups={groups} markets={markets} />

          <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-hairline py-10">
            <button type="button" className="font-sans text-sm text-ink" onClick={() => setDrawer(true)}>
              Methodology & SQL
            </button>
            <p className="font-sans text-sm text-secondary">Polymarket public markets, graded in the browser.</p>
          </footer>
        </main>
      )}

      <MethodDrawer open={drawer} onClose={() => setDrawer(false)} queries={queries} />
      {error && status === "ready" && <p className="pb-8 font-sans text-sm text-terracotta">{error}</p>}
    </div>
  );
}

function Pill({ active, onClick, children }: { active: boolean; onClick: () => void; children: string | number }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`rounded-full px-3 py-1 font-sans text-sm transition-colors duration-[420ms] ease-crowd ${
        active ? "bg-ink text-paper" : "text-secondary"
      }`}
    >
      {children}
    </button>
  );
}

function BeliefLine({ bins }: { bins: CalibrationBin[] }) {
  const around =
    bins.find((bin) => bin.bin_low >= 0.7 && bin.bin_high <= 0.8) ??
    [...bins].sort((a, b) => Math.abs(a.bin_midpoint - 0.7) - Math.abs(b.bin_midpoint - 0.7))[0];
  if (!around || around.market_count < 8) {
    return <>There isn’t a thick enough 70% range here to test the crowd.</>;
  }
  const price = formatPct(around.avg_implied_prob, 0);
  const actual = formatPct(around.actual_win_rate, 0);
  const gap = around.actual_win_rate - around.avg_implied_prob;
  if (Math.abs(gap) < 0.04) {
    return (
      <>
        A {price} price was <em className="font-serif italic">roughly honest</em>. It happened {actual} of the time.
      </>
    );
  }
  if (gap < 0) {
    return (
      <>
        When the crowd says {price}, it happens <em className="font-serif italic">only {actual}</em> of the time.
      </>
    );
  }
  return (
    <>
      When the crowd says {price}, it happens <em className="font-serif italic">more often</em> — {actual} of the time.
    </>
  );
}

function SharpLine({ rows }: { rows: ScorecardRow[] }) {
  const ranked = [...rows].filter((row) => row.market_count > 0).sort((a, b) => a.mean_brier_score - b.mean_brier_score);
  const best = ranked[0];
  const worst = ranked[ranked.length - 1];
  if (!best || !worst) return <>No crowd has a grade at this horizon.</>;
  if (best.category === worst.category) {
    return (
      <>
        <em className="font-serif italic">{best.category}</em> is the only crowd with a grade here.
      </>
    );
  }
  return (
    <>
      <em className="font-serif italic">{best.category}</em> stayed closest to the truth.{" "}
      <em className="font-serif italic">{worst.category}</em> wandered the furthest.
    </>
  );
}
