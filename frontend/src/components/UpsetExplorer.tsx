import { useMemo, useState } from "react";
import { formatPct, formatVolume } from "../lib/format";
import type { UpsetPoint } from "../types";

interface UpsetGroup {
  market_id: string;
  question: string;
  category: string;
  volume_usd: number;
  resolved_outcome: number;
  polymarket_url: string;
  min_yes_price: number;
  max_yes_price: number;
  winning_side_low: number;
  upset_rank: number;
  points: { ts: number; prob: number }[];
}

function asTime(value: string): number {
  const parsed = Date.parse(value);
  if (!Number.isNaN(parsed)) return parsed;
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  if (numeric > 1e14) return numeric / 1000;
  if (numeric > 1e11) return numeric;
  return numeric * 1000;
}

function groupUpsets(rows: UpsetPoint[]): UpsetGroup[] {
  const map = new Map<string, UpsetGroup>();
  for (const row of rows) {
    const existing = map.get(row.market_id);
    const point = { ts: asTime(row.price_ts), prob: row.trajectory_prob };
    if (existing) {
      existing.points.push(point);
      continue;
    }
    map.set(row.market_id, {
      market_id: row.market_id,
      question: row.question,
      category: row.category,
      volume_usd: row.volume_usd,
      resolved_outcome: row.resolved_outcome,
      polymarket_url: row.polymarket_url,
      min_yes_price: row.min_yes_price,
      max_yes_price: row.max_yes_price,
      winning_side_low: row.winning_side_low,
      upset_rank: row.upset_rank,
      points: [point],
    });
  }
  return [...map.values()]
    .map((group) => ({ ...group, points: group.points.sort((a, b) => a.ts - b.ts) }))
    .sort((a, b) => a.upset_rank - b.upset_rank);
}

export default function UpsetExplorer({
  rows,
  selectedId,
  onSelect,
}: {
  rows: UpsetPoint[];
  selectedId: string | null;
  onSelect: (marketId: string) => void;
}) {
  const groups = useMemo(() => groupUpsets(rows), [rows]);
  const selected = groups.find((group) => group.market_id === selectedId) ?? groups[0] ?? null;
  if (!selected) {
    return <p className="font-serif text-xl text-ink">No winning side in this audit traded below 15%.</p>;
  }
  return (
    <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
      <div className="max-h-[520px] overflow-auto border border-line bg-white">
        {groups.map((group) => {
          const active = group.market_id === selected.market_id;
          return (
            <button
              key={group.market_id}
              type="button"
              onClick={() => onSelect(group.market_id)}
              className={`block w-full border-b border-line px-4 py-3 text-left ${active ? "bg-paper" : "bg-white hover:bg-paper"}`}
            >
              <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-slate">
                {group.category} · {formatVolume(group.volume_usd)}
              </div>
              <div className="mt-1 font-serif text-[17px] leading-snug text-ink">{group.question}</div>
              <div className="mt-1 font-mono text-[12px] tabular-nums text-slate">
                Winner touched {formatPct(group.winning_side_low)} · {group.resolved_outcome === 1 ? "Yes" : "No"}
              </div>
            </button>
          );
        })}
      </div>
      <Trajectory group={selected} />
    </div>
  );
}

function Trajectory({ group }: { group: UpsetGroup }) {
  const [hover, setHover] = useState<number | null>(null);
  const width = 680;
  const height = 380;
  const margin = { left: 48, right: 16, top: 16, bottom: 32 };
  const innerW = width - margin.left - margin.right;
  const innerH = height - margin.top - margin.bottom;
  const times = group.points.map((point) => point.ts);
  const minT = Math.min(...times);
  const maxT = Math.max(...times);
  const span = Math.max(maxT - minT, 1);
  const x = (ts: number) => margin.left + ((ts - minT) / span) * innerW;
  const y = (prob: number) => margin.top + (1 - prob) * innerH;
  let path = "";
  group.points.forEach((point, index) => {
    const px = x(point.ts);
    const py = y(point.prob);
    if (index === 0) {
      path = `M ${px} ${py}`;
      return;
    }
    path += ` H ${px} V ${py}`;
  });
  const extreme =
    group.resolved_outcome === 1
      ? group.points.reduce((best, point) => (point.prob < best.prob ? point : best))
      : group.points.reduce((best, point) => (point.prob > best.prob ? point : best));
  const note = group.resolved_outcome === 1
    ? `Low ${formatPct(group.min_yes_price)} before Yes`
    : `Peak ${formatPct(group.max_yes_price)} before No`;

  return (
    <div className="border border-line bg-white p-4 md:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h3 className="max-w-xl font-serif text-2xl leading-snug text-ink">{group.question}</h3>
        <a className="font-sans text-sm text-cobalt underline" href={group.polymarket_url} target="_blank" rel="noreferrer">
          Polymarket
        </a>
      </div>
      <p className="mt-2 font-sans text-sm text-slate">
        {group.category} · {formatVolume(group.volume_usd)} · resolved {group.resolved_outcome === 1 ? "Yes" : "No"}
      </p>
      <svg viewBox={`0 0 ${width} ${height}`} className="mt-4 h-auto w-full" role="img">
        {[0, 0.5, 1].map((tick) => (
          <g key={tick}>
            <line x1={margin.left} y1={y(tick)} x2={width - margin.right} y2={y(tick)} stroke="#E5E7EB" />
            <text x={8} y={y(tick) + 4} fill="#6B7280" fontSize="11" fontFamily="IBM Plex Mono, monospace">
              {Math.round(tick * 100)}
            </text>
          </g>
        ))}
        <path d={path} fill="none" stroke="#111827" strokeWidth="1.6" />
        <circle cx={x(extreme.ts)} cy={y(extreme.prob)} r="5" fill="#DC2626" />
        <text x={x(extreme.ts) + 8} y={y(extreme.prob) - 8} fill="#111827" fontSize="12" fontFamily="Newsreader, Georgia, serif">
          {note}
        </text>
        {group.points.map((point, index) => (
          <rect
            key={`${point.ts}-${index}`}
            x={x(point.ts) - 4}
            y={margin.top}
            width="8"
            height={innerH}
            fill="transparent"
            onMouseEnter={() => setHover(index)}
            onMouseLeave={() => setHover(null)}
          />
        ))}
      </svg>
      {hover !== null && group.points[hover] && (
        <p className="font-mono text-[12px] tabular-nums text-slate">
          {new Date(group.points[hover].ts).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}
          {" · "}
          Yes {formatPct(group.points[hover].prob)}
        </p>
      )}
    </div>
  );
}
