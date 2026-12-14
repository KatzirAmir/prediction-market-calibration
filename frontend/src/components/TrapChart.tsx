import { useEffect, useRef, useState } from "react";
import { EASE_MS, easeCrowd, lerp, prefersReducedMotion } from "../lib/ease";
import { formatPct, formatSignedDollars } from "../lib/format";
import type { CalibrationBin, RoiRow } from "../types";

const STAKES = [100, 1_000, 10_000] as const;

interface TrapChartProps {
  rows: RoiRow[];
  bins: CalibrationBin[];
  stake: number;
  onStake: (stake: number) => void;
}

export default function TrapChart({ rows, bins, stake, onStake }: TrapChartProps) {
  const shown = useMorphedRoi(rows);
  const [hover, setHover] = useState<number | null>(null);
  const width = 720;
  const height = 380;
  const margin = { left: 16, right: 12, top: 28, bottom: 56 };
  const innerW = width - margin.left - margin.right;
  const innerH = height - margin.top - margin.bottom;
  const profits = shown.map((row) => row.yes_expected_profit * (stake / 100));
  const extreme = Math.max(...profits.map((value) => Math.abs(value)), 1);
  const y = (profit: number) => margin.top + ((extreme - profit) / (2 * extreme)) * innerH;
  const zero = y(0);
  const slot = innerW / Math.max(shown.length, 1);
  const active = shown.find((row) => row.bin_id === hover) ?? null;
  const match = active ? bins.find((bin) => bin.bin_label === active.prob_bucket) : null;
  const wins = match ? Math.round(match.actual_win_rate * match.market_count) : null;
  const takeaway = zoneCopy(rows, stake);

  return (
    <div className="grid items-start gap-10 lg:grid-cols-12">
      <div className="min-w-0 lg:col-span-7">
        <div className="mb-4 flex flex-wrap gap-2">
          {STAKES.map((amount) => (
            <button
              key={amount}
              type="button"
              aria-pressed={stake === amount}
              onClick={() => onStake(amount)}
              className={`rounded-full px-3 py-1 font-sans text-sm transition-colors duration-[420ms] ease-crowd ${
                stake === amount ? "bg-ink text-paper" : "text-secondary"
              }`}
            >
              {amount === 100 ? "$100" : amount === 1000 ? "$1,000" : "$10,000"}
            </button>
          ))}
        </div>
        <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label="What a blind bet returned in each price range">
          <line x1={margin.left} y1={zero} x2={width - margin.right} y2={zero} stroke="#161614" strokeWidth="1" />
          {shown.map((row, index) => {
            const profit = row.yes_expected_profit * (stake / 100);
            const barW = slot * 0.62;
            const barX = margin.left + index * slot + (slot - barW) / 2;
            const y1 = y(profit);
            const top = Math.min(y1, zero);
            const barH = Math.max(Math.abs(y1 - zero), 1);
            const fill = row.bin_high <= 0.02 ? "#C44536" : row.bin_high <= 0.2 ? "#2A7B5F" : "#5C5A52";
            const faded = row.bin_high > 0.2;
            return (
              <g key={row.bin_id} onMouseEnter={() => setHover(row.bin_id)} onMouseLeave={() => setHover(null)}>
                <rect x={barX} y={top} width={barW} height={barH} rx={4} fill={fill} opacity={faded ? 0.35 : 0.9} />
                <text
                  x={barX + barW / 2}
                  y={height - 28}
                  textAnchor="middle"
                  fill="#5C5A52"
                  fontSize="11"
                  fontFamily="Plus Jakarta Sans, sans-serif"
                >
                  {row.prob_bucket}
                </text>
              </g>
            );
          })}
        </svg>
        {active && wins !== null && match && (
          <p className="mt-2 font-serif text-lg text-ink">
            Won {wins.toLocaleString("en-US")} of {match.market_count.toLocaleString("en-US")} bets — average return{" "}
            {formatSignedDollars(active.yes_expected_profit)} per $100
          </p>
        )}
        {active && wins === null && (
          <p className="mt-2 font-serif text-lg text-ink">
            Average return {formatSignedDollars(active.yes_expected_profit * (stake / 100))} on a {formatStake(stake)} bet. Priced {formatPct(active.avg_yes_price)}.
          </p>
        )}
      </div>
      <aside className="lg:col-span-5 lg:pt-16">
        <p key={takeaway} className="rise font-serif text-2xl leading-snug text-ink">
          {takeaway}
        </p>
        <p className="mt-4 font-sans text-sm leading-relaxed text-secondary">
          Terracotta is a price under 2 cents on the dollar. Sage is the 2% to 20% range, where the underdog was cheap but not a lottery ticket. The pale bars are the rest of the book, closer to even money.
        </p>
      </aside>
    </div>
  );
}

function formatStake(stake: number): string {
  return stake >= 1000 ? `$${stake.toLocaleString("en-US")}` : `$${stake}`;
}

function zoneCopy(rows: RoiRow[], stake: number): string {
  const penny = weighted(rows.filter((row) => row.bin_high <= 0.02));
  const dogs = weighted(rows.filter((row) => row.bin_low >= 0.02 && row.bin_high <= 0.2));
  const scale = stake / 100;
  if (!penny || !dogs) return "Not enough cheap contracts at this horizon to separate the trap from the sweet spot.";
  const pennyResult = penny.profit * scale;
  const dogResult = dogs.profit * scale;
  const stakeLabel = formatStake(stake);
  const pennyVerb = pennyResult < 0 ? "lost" : "made";
  const dogVerb = dogResult < 0 ? "lost" : "made";
  return `Prices under 2% ${pennyVerb} ${formatSignedDollars(Math.abs(pennyResult)).replace("+", "")} on every ${stakeLabel}. From 2% to 20%, the same blind bet ${dogVerb} ${formatSignedDollars(Math.abs(dogResult)).replace("+", "")}.`;
}

function weighted(rows: RoiRow[]): { profit: number; n: number } | null {
  const n = rows.reduce((total, row) => total + row.market_count, 0);
  if (n <= 0) return null;
  const profit = rows.reduce((total, row) => total + row.yes_expected_profit * row.market_count, 0) / n;
  return { profit, n };
}

function useMorphedRoi(rows: RoiRow[]): RoiRow[] {
  const [shown, setShown] = useState(rows);
  const ref = useRef(rows);
  useEffect(() => {
    const from = ref.current;
    const start = performance.now();
    const duration = prefersReducedMotion() ? 0 : EASE_MS;
    let frame = 0;
    const tick = (now: number) => {
      const t = duration === 0 ? 1 : Math.min(1, (now - start) / duration);
      const eased = easeCrowd(t);
      const next = rows.map((row) => {
        const prev = from.find((item) => item.bin_id === row.bin_id) ?? row;
        return { ...row, yes_expected_profit: lerp(prev.yes_expected_profit, row.yes_expected_profit, eased) };
      });
      ref.current = next;
      setShown(next);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [rows]);
  return shown;
}
