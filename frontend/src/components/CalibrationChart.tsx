import { useState } from "react";
import { formatPct, formatVolume } from "../lib/format";
import type { CalibrationBin, Weighting } from "../types";

interface CalibrationChartProps {
  bins: CalibrationBin[];
  weight: Weighting;
}

function yOf(bin: CalibrationBin, weight: Weighting): number {
  if (weight === "volume" && Number.isFinite(bin.volume_weighted_win_rate)) {
    return bin.volume_weighted_win_rate;
  }
  return bin.actual_win_rate;
}

export default function CalibrationChart({ bins, weight }: CalibrationChartProps) {
  const [hover, setHover] = useState<number | null>(null);
  const width = 760;
  const height = 460;
  const margin = { left: 58, right: 24, top: 16, bottom: 42 };
  const innerW = width - margin.left - margin.right;
  const innerH = height - margin.top - margin.bottom;
  const x = (prob: number) => margin.left + prob * innerW;
  const y = (prob: number) => margin.top + (1 - prob) * innerH;
  const ordered = [...bins].sort((a, b) => a.avg_implied_prob - b.avg_implied_prob);
  const maxVolume = Math.max(...ordered.map((bin) => bin.total_volume_usd), 1);

  const ribbon =
    ordered.length > 1
      ? [
          ...ordered.map((bin) => `${x(bin.avg_implied_prob)},${y(bin.wilson_ci_upper)}`),
          ...[...ordered].reverse().map((bin) => `${x(bin.avg_implied_prob)},${y(bin.wilson_ci_lower)}`),
        ].join(" ")
      : "";

  const line = ordered
    .map((bin, index) => `${index === 0 ? "M" : "L"} ${x(bin.avg_implied_prob)} ${y(yOf(bin, weight))}`)
    .join(" ");

  const callouts = [...ordered]
    .filter((bin) => bin.market_count >= 5)
    .sort((a, b) => Math.abs(b.calibration_error) - Math.abs(a.calibration_error))
    .slice(0, 3);

  const ticks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img">
        <line x1={x(0)} y1={y(0)} x2={x(1)} y2={y(1)} stroke="#9CA3AF" strokeDasharray="4 4" />
        <text x={x(0.62)} y={y(0.7)} fill="#6B7280" fontSize="11" fontFamily="Inter, sans-serif">
          Perfect calibration
        </text>
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={x(tick)} y1={y(0)} x2={x(tick)} y2={y(0) + 6} stroke="#111827" />
            <line x1={x(0) - 6} y1={y(tick)} x2={x(0)} y2={y(tick)} stroke="#111827" />
            <text x={x(tick)} y={height - 16} textAnchor="middle" fill="#6B7280" fontSize="11" fontFamily="IBM Plex Mono, monospace">
              {Math.round(tick * 100)}
            </text>
            <text x={16} y={y(tick) + 4} fill="#6B7280" fontSize="11" fontFamily="IBM Plex Mono, monospace">
              {Math.round(tick * 100)}
            </text>
          </g>
        ))}
        <text x={width / 2} y={height - 2} textAnchor="middle" fill="#6B7280" fontSize="11" fontFamily="Inter, sans-serif">
          Implied probability (%)
        </text>
        <text
          transform={`translate(12 ${margin.top + innerH / 2}) rotate(-90)`}
          textAnchor="middle"
          fill="#6B7280"
          fontSize="11"
          fontFamily="Inter, sans-serif"
        >
          Actual win rate (%)
        </text>
        {ribbon && <polygon points={ribbon} fill="#1D4ED8" opacity="0.13" />}
        {line && <path d={line} fill="none" stroke="#1D4ED8" strokeWidth="1.75" />}
        {ordered.map((bin) => {
          const radius = 5 + 13 * Math.sqrt(bin.total_volume_usd / maxVolume);
          return (
            <circle
              key={bin.bin_id}
              cx={x(bin.avg_implied_prob)}
              cy={y(yOf(bin, weight))}
              r={radius}
              fill="#1D4ED8"
              fillOpacity="0.9"
              stroke="#ffffff"
              strokeWidth="1.25"
              onMouseEnter={() => setHover(bin.bin_id)}
              onMouseLeave={() => setHover(null)}
            />
          );
        })}
        {callouts.map((bin, index) => {
          const px = x(bin.avg_implied_prob);
          const py = y(yOf(bin, weight));
          const labelX = bin.avg_implied_prob < 0.55 ? px + 14 : px - 14;
          const labelY = Math.min(margin.top + innerH - 28, Math.max(margin.top + 16, py - 28 - index * 18));
          const anchor = bin.avg_implied_prob < 0.55 ? "start" : "end";
          const won = formatPct(yOf(bin, weight), 0);
          const priced = formatPct(bin.avg_implied_prob, 0);
          return (
            <g key={`note-${bin.bin_id}`}>
              <line x1={px} y1={py} x2={labelX} y2={labelY + 4} stroke="#111827" strokeWidth="0.6" />
              <text x={labelX} y={labelY} textAnchor={anchor} fill="#111827" fontSize="12" fontFamily="Newsreader, Georgia, serif">
                {`${bin.bin_label}: ${won} won, priced ${priced}`}
              </text>
            </g>
          );
        })}
      </svg>
      {hover !== null && (
        <HoverCard bin={ordered.find((bin) => bin.bin_id === hover) ?? null} weight={weight} />
      )}
    </div>
  );
}

function HoverCard({ bin, weight }: { bin: CalibrationBin | null; weight: Weighting }) {
  if (!bin) return null;
  return (
    <div className="pointer-events-none absolute right-3 top-3 max-w-xs border border-line bg-white px-3 py-2 font-sans text-sm text-ink shadow-sm">
      <div className="font-serif text-base">{bin.bin_label}</div>
      <div className="mt-1 font-mono text-[12px] tabular-nums text-slate">
        n = {bin.market_count.toLocaleString("en-US")} · {formatVolume(bin.total_volume_usd)}
      </div>
      <div className="mt-1 font-mono text-[12px] tabular-nums">
        {weight === "volume" ? "Volume-weighted" : "Equal-weighted"} win rate {formatPct(yOf(bin, weight))}
      </div>
      <div className="font-mono text-[12px] tabular-nums text-slate">
        Wilson {formatPct(bin.wilson_ci_lower)}–{formatPct(bin.wilson_ci_upper)}
      </div>
    </div>
  );
}
