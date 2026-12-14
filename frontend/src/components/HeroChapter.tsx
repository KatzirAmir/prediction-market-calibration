import { useEffect, useState, type ReactNode } from "react";
import { EASE_MS, easeCrowd, prefersReducedMotion } from "../lib/ease";
import { accuracyScore, formatDollars, formatPct, formatVolume } from "../lib/format";
import type { UpsetGroup } from "../lib/upsets";
import type { Kpis } from "../types";

interface HeroChapterProps {
  kpis: Kpis | null;
  featured: UpsetGroup[];
}

export default function HeroChapter({ kpis, featured }: HeroChapterProps) {
  const grade = accuracyScore(kpis?.brier7 ?? null);
  const markets = kpis?.markets ?? 0;
  const volume = kpis?.volume ?? 0;
  return (
    <section className="grid items-start gap-12 py-20 lg:grid-cols-12 lg:gap-8">
      <div className="min-w-0 lg:col-span-5">
        <h1 className="font-serif text-4xl font-medium leading-[1.05] text-ink sm:text-5xl lg:text-[3.15rem]">
          When the crowd says 90%, do you believe them?
        </h1>
        <p className="mt-6 max-w-md font-serif text-lg leading-relaxed text-secondary">
          This audit covers {markets > 0 ? markets.toLocaleString("en-US") : "—"} real Polymarket contracts.
          Together they carried {Number.isFinite(volume) && volume > 0 ? formatVolume(volume) : "—"} in wagers.
        </p>
        <ul className="mt-10 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-0">
          <Byline>{markets > 0 ? `${markets.toLocaleString("en-US")} resolved markets` : "—"}</Byline>
          <Rule />
          <Byline>{volume > 0 ? `${formatVolume(volume)} wagered` : "—"}</Byline>
          <Rule />
          <Byline>7-day accuracy grade: {grade === null ? "—" : `${grade}/100`}</Byline>
        </ul>
      </div>
      <div className="min-w-0 lg:col-span-7">
        <PlotTwist featured={featured} />
      </div>
    </section>
  );
}

function Byline({ children }: { children: ReactNode }) {
  return <li className="font-sans text-sm text-ink">{children}</li>;
}

function Rule() {
  return <li aria-hidden="true" className="mx-4 hidden h-4 w-px bg-hairline sm:block" />;
}

function PlotTwist({ featured }: { featured: UpsetGroup[] }) {
  const [index, setIndex] = useState(0);
  const [choice, setChoice] = useState<"yes" | "no" | null>(null);
  const [progress, setProgress] = useState(0);
  const group = featured[index] ?? null;

  useEffect(() => {
    setChoice(null);
    setProgress(0);
  }, [index]);

  if (!group) {
    return <p className="font-serif text-2xl text-ink">No contract in this cut was a real plot twist.</p>;
  }

  const guess = (next: "yes" | "no") => {
    if (choice) return;
    setChoice(next);
    const start = performance.now();
    const duration = prefersReducedMotion() ? 0 : EASE_MS;
    const tick = (now: number) => {
      const t = duration === 0 ? 1 : Math.min(1, (now - start) / duration);
      setProgress(easeCrowd(t));
      if (t < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };

  const advance = (step: number) => {
    if (featured.length === 0) return;
    setIndex((current) => (current + step + featured.length) % featured.length);
  };

  const result = choice ? payoff(choice, group) : null;
  const shown = visiblePoints(group, progress);

  return (
    <div>
      <p className="font-sans text-xs uppercase tracking-[0.18em] text-teal">Spot the plot twist</p>
      <h2 key={group.market_id} className="rise mt-3 font-serif text-2xl leading-snug text-ink sm:text-3xl">
        {group.question}
      </h2>
      <p className="nums mt-2 text-sm text-secondary">{formatVolume(group.volume_usd)} traded</p>
      <TwistChart points={shown} />
      <p className="mt-3 font-serif text-lg text-ink">
        At this point, traders gave it just a {formatPct(group.winning_side_low)} chance.
      </p>
      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button
          type="button"
          disabled={choice !== null}
          onClick={() => guess("yes")}
          className="rounded-full bg-sage px-4 py-3 font-sans text-sm text-paper disabled:opacity-60"
        >
          Back the longshot (Yes)
        </button>
        <button
          type="button"
          disabled={choice !== null}
          onClick={() => guess("no")}
          className="rounded-full bg-ink px-4 py-3 font-sans text-sm text-paper disabled:opacity-60"
        >
          Trust the crowd (No)
        </button>
      </div>
      {result && (
        <div key={result.line} className="rise mt-5">
          <p className="nums text-sm text-secondary">
            {result.payout > 0 ? `${formatDollars(result.payout)} back on $100` : "$100 lost"}
          </p>
          <p className="mt-1 font-serif text-xl text-ink">{result.line}</p>
        </div>
      )}
      <div className="mt-6 flex items-center justify-between font-sans text-sm text-secondary">
        <button type="button" onClick={() => advance(1)}>
          Skip
        </button>
        <span className="nums">
          {index + 1}/{featured.length}
        </span>
        <button type="button" onClick={() => advance(1)}>
          Next
        </button>
      </div>
    </div>
  );
}

function visiblePoints(group: UpsetGroup, progress: number): { ts: number; prob: number }[] {
  const full = [...group.points];
  const last = full[full.length - 1];
  if (last) full.push({ ts: last.ts + 60_000, prob: group.resolved_outcome === 1 ? 1 : 0 });
  const cut = Math.min(group.giveUpIndex + 1, full.length);
  const rest = full.length - cut;
  const extra = Math.round(Math.min(1, Math.max(0, progress)) * rest);
  return full.slice(0, cut + extra);
}

function payoff(choice: "yes" | "no", group: UpsetGroup): { payout: number; line: string } {
  const marker = group.points[group.giveUpIndex];
  const yesPrice = marker && marker.prob > 0 && marker.prob < 1 ? marker.prob : group.winning_side_low;
  const chance = formatPct(group.winning_side_low);
  if (!(yesPrice > 0 && yesPrice < 1)) {
    return { payout: 0, line: "That price never traded in a way you could fill." };
  }
  const yesPayout = group.resolved_outcome === 1 ? 100 / yesPrice : 0;
  const noPrice = 1 - yesPrice;
  const noPayout = group.resolved_outcome === 0 && noPrice > 0 && noPrice < 1 ? 100 / noPrice : 0;
  if (choice === "yes" && group.resolved_outcome === 1) {
    return {
      payout: yesPayout,
      line: `The longshot won. $100 at ${chance} came back as ${formatDollars(yesPayout)}.`,
    };
  }
  if (choice === "no" && group.resolved_outcome === 0) {
    return {
      payout: noPayout,
      line: `The crowd was right. $100 on No came back as ${formatDollars(noPayout)}.`,
    };
  }
  if (choice === "yes") return { payout: 0, line: "The longshot lost. The $100 is gone." };
  return { payout: 0, line: "The crowd was wrong. The favorite lost, and the $100 is gone." };
}

function TwistChart({ points }: { points: { ts: number; prob: number }[] }) {
  const width = 640;
  const height = 220;
  const margin = { left: 8, right: 8, top: 12, bottom: 12 };
  const innerW = width - margin.left - margin.right;
  const innerH = height - margin.top - margin.bottom;
  if (points.length === 0) return null;
  const minT = points[0].ts;
  const maxT = points[points.length - 1].ts;
  const span = Math.max(maxT - minT, 1);
  const x = (ts: number) => margin.left + ((ts - minT) / span) * innerW;
  const y = (prob: number) => margin.top + (1 - Math.min(1, Math.max(0, prob))) * innerH;
  let line = "";
  points.forEach((point, index) => {
    const px = x(point.ts);
    const py = y(point.prob);
    line = index === 0 ? `M ${px} ${py}` : `${line} H ${px} V ${py}`;
  });
  const last = points[points.length - 1];
  const area = `${line} L ${x(last.ts)} ${y(0)} L ${x(points[0].ts)} ${y(0)} Z`;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="mt-4 h-auto w-full" aria-hidden="true">
      <path d={area} fill="#1B5E63" opacity={0.1} />
      <path d={line} fill="none" stroke="#1B5E63" strokeWidth="2" />
    </svg>
  );
}
