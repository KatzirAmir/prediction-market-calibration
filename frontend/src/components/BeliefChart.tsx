import { useEffect, useRef, useState } from "react";
import { EASE_MS, easeCrowd, lerp, prefersReducedMotion } from "../lib/ease";
import { formatPct, formatVolume } from "../lib/format";
import type { CalibrationBin } from "../types";

interface BeliefChartProps {
  bins: CalibrationBin[];
  showBand: boolean;
}

export default function BeliefChart({ bins, showBand }: BeliefChartProps) {
  const shown = useMorphedBins(bins);
  const [hover, setHover] = useState<number | null>(null);
  const width = 760;
  const height = 460;
  const margin = { left: 46, right: 108, top: 28, bottom: 36 };
  const innerW = width - margin.left - margin.right;
  const innerH = height - margin.top - margin.bottom;
  const x = (prob: number) => margin.left + clamp01(prob) * innerW;
  const y = (prob: number) => margin.top + (1 - clamp01(prob)) * innerH;
  const ordered = [...shown].sort((a, b) => a.avg_implied_prob - b.avg_implied_prob);
  const maxVolume = Math.max(...ordered.map((bin) => bin.total_volume_usd), 1);
  const line = ordered
    .map((bin, index) => `${index === 0 ? "M" : "L"} ${x(bin.avg_implied_prob).toFixed(1)} ${y(bin.actual_win_rate).toFixed(1)}`)
    .join(" ");
  const band =
    showBand && ordered.length > 1
      ? [
          ...ordered.map((bin) => `${x(bin.avg_implied_prob).toFixed(1)},${y(bin.wilson_ci_upper).toFixed(1)}`),
          ...[...ordered].reverse().map((bin) => `${x(bin.avg_implied_prob).toFixed(1)},${y(bin.wilson_ci_lower).toFixed(1)}`),
        ].join(" ")
      : "";
  const callouts = placeCallouts(bins, x, y, margin.top + 8, margin.top + innerH - 12);
  const active = ordered.find((bin) => bin.bin_id === hover) ?? null;

  return (
    <div className="relative min-w-0">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label="How often each price actually happened">
        {[0.25, 0.5, 0.75].map((tick) => (
          <g key={tick}>
            <line x1={margin.left} y1={y(tick)} x2={width - margin.right} y2={y(tick)} stroke="#E6E2D8" />
            <line x1={x(tick)} y1={margin.top} x2={x(tick)} y2={margin.top + innerH} stroke="#E6E2D8" />
          </g>
        ))}
        <line x1={x(0)} y1={y(0)} x2={x(1)} y2={y(1)} stroke="#5C5A52" strokeDasharray="4 5" />
        <text x={x(0.34)} y={y(0.2)} fill="#5C5A52" fontSize="12" fontFamily="Newsreader, Georgia, serif">
          Perfect prediction
        </text>
        <text x={margin.left} y={height - 8} fill="#5C5A52" fontSize="11" fontFamily="IBM Plex Mono, monospace">
          0%
        </text>
        <text x={x(1)} y={height - 8} textAnchor="end" fill="#5C5A52" fontSize="11" fontFamily="IBM Plex Mono, monospace">
          100%
        </text>
        <text x={12} y={y(0) + 4} fill="#5C5A52" fontSize="11" fontFamily="IBM Plex Mono, monospace">
          0
        </text>
        <text x={8} y={y(1) + 4} fill="#5C5A52" fontSize="11" fontFamily="IBM Plex Mono, monospace">
          100
        </text>
        {ordered.map((bin) => {
          const px = x(bin.avg_implied_prob);
          const py = y(bin.actual_win_rate);
          const diagonal = y(bin.avg_implied_prob);
          const top = Math.min(py, diagonal);
          const gap = Math.abs(py - diagonal);
          const fill = bin.actual_win_rate >= bin.avg_implied_prob ? "#2A7B5F" : "#C44536";
          return <rect key={`gap-${bin.bin_id}`} x={px - 5} y={top} width={10} height={Math.max(gap, 0)} fill={fill} opacity={0.18} />;
        })}
        {band && <polygon points={band} fill="#1B5E63" opacity={0.08} />}
        {line && <path d={line} fill="none" stroke="#1B5E63" strokeWidth="2" />}
        {ordered.map((bin) => {
          const radius = 5 + 14 * Math.sqrt(Math.max(bin.total_volume_usd, 0) / maxVolume);
          return (
            <circle
              key={bin.bin_id}
              cx={x(bin.avg_implied_prob)}
              cy={y(bin.actual_win_rate)}
              r={radius}
              fill="#1B5E63"
              fillOpacity={0.9}
              stroke="#F6F4EE"
              strokeWidth={2}
              onMouseEnter={() => setHover(bin.bin_id)}
              onMouseLeave={() => setHover(null)}
            />
          );
        })}
        {callouts.map((note) => (
          <g key={note.key}>
            <line x1={note.px} y1={note.py} x2={note.lx} y2={note.ly} stroke="#5C5A52" strokeWidth="0.75" />
            <text
              x={note.lx}
              y={note.ly}
              textAnchor={note.anchor}
              fill="#161614"
              fontSize="12"
              fontFamily="Newsreader, Georgia, serif"
            >
              {note.text}
            </text>
          </g>
        ))}
      </svg>
      {active && (
        <div className="pointer-events-none absolute left-0 top-0 max-w-[240px] bg-cream px-3 py-2">
          <p className="font-serif text-base leading-snug text-ink">
            Traders said about {formatPct(active.avg_implied_prob, 0)}. It happened {formatPct(active.actual_win_rate, 0)} of the time.
          </p>
          <p className="nums mt-1 text-[11px] text-secondary">
            {active.market_count.toLocaleString("en-US")} contracts · {formatVolume(active.total_volume_usd)}
          </p>
          <p className="nums mt-1 text-[11px] text-secondary">
            Wilson 95% interval {formatPct(active.wilson_ci_lower)}–{formatPct(active.wilson_ci_upper)}
          </p>
        </div>
      )}
    </div>
  );
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function useMorphedBins(bins: CalibrationBin[]): CalibrationBin[] {
  const [shown, setShown] = useState(bins);
  const shownRef = useRef(bins);
  useEffect(() => {
    const from = shownRef.current;
    const start = performance.now();
    const duration = prefersReducedMotion() ? 0 : EASE_MS;
    let frame = 0;
    const tick = (now: number) => {
      const t = duration === 0 ? 1 : Math.min(1, (now - start) / duration);
      const eased = easeCrowd(t);
      const next = bins.map((bin) => {
        const prev = from.find((item) => item.bin_id === bin.bin_id) ?? bin;
        return {
          ...bin,
          avg_implied_prob: lerp(prev.avg_implied_prob, bin.avg_implied_prob, eased),
          actual_win_rate: lerp(prev.actual_win_rate, bin.actual_win_rate, eased),
          total_volume_usd: lerp(prev.total_volume_usd, bin.total_volume_usd, eased),
          wilson_ci_lower: lerp(prev.wilson_ci_lower, bin.wilson_ci_lower, eased),
          wilson_ci_upper: lerp(prev.wilson_ci_upper, bin.wilson_ci_upper, eased),
        };
      });
      shownRef.current = next;
      setShown(next);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [bins]);
  return shown;
}

interface Callout {
  key: string;
  px: number;
  py: number;
  lx: number;
  ly: number;
  anchor: "start" | "end";
  text: string;
}

function placeCallouts(
  bins: CalibrationBin[],
  x: (value: number) => number,
  y: (value: number) => number,
  minY: number,
  maxY: number,
): Callout[] {
  const picks = [...bins]
    .filter((bin) => bin.market_count >= 20 && Number.isFinite(bin.calibration_error))
    .sort((a, b) => Math.abs(b.calibration_error) - Math.abs(a.calibration_error))
    .slice(0, 2);
  const notes: Callout[] = [];
  picks.forEach((bin, index) => {
    const px = x(bin.avg_implied_prob);
    const py = y(bin.actual_win_rate);
    const placeRight = bin.avg_implied_prob < 0.55;
    let ly = py - 26 - index * 4;
    for (const other of notes) {
      if (Math.abs(other.ly - ly) < 22) ly = other.ly + 24;
    }
    ly = Math.min(maxY, Math.max(minY, ly));
    const lx = placeRight ? Math.min(px + 14, 620) : Math.max(px - 14, 150);
    notes.push({
      key: String(bin.bin_id),
      px,
      py,
      lx,
      ly,
      anchor: placeRight ? "start" : "end",
      text: `${formatPct(bin.actual_win_rate, 0)} happened, priced ${formatPct(bin.avg_implied_prob, 0)}`,
    });
  });
  return notes;
}
