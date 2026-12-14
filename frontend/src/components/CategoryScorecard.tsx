import { formatBrier, formatPct, formatVolume } from "../lib/format";
import type { CalibrationBin, ScorecardRow } from "../types";
import { EDITORIAL_CATEGORIES } from "../types";

interface CategoryScorecardProps {
  rows: ScorecardRow[];
  bins: CalibrationBin[];
  selected: string;
  onSelect: (category: string) => void;
}

export default function CategoryScorecard({ rows, bins, selected, onSelect }: CategoryScorecardProps) {
  const cards = EDITORIAL_CATEGORIES.map((category) => ({
    category,
    row: rows.find((item) => item.category === category) ?? null,
    bins: bins.filter((bin) => bin.category_filter === category),
  })).sort((a, b) => {
    if (!a.row && !b.row) return 0;
    if (!a.row) return 1;
    if (!b.row) return -1;
    return a.row.mean_brier_score - b.row.mean_brier_score;
  });

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {cards.map((card) => {
        const active = selected === card.category;
        return (
          <button
            key={card.category}
            type="button"
            onClick={() => onSelect(card.category)}
            className={`border bg-white p-4 text-left ${active ? "border-ink" : "border-line hover:border-ink"}`}
          >
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="font-serif text-xl text-ink">{card.category}</h3>
              <span className="font-mono text-sm tabular-nums text-ink">
                {card.row ? formatBrier(card.row.mean_brier_score) : "—"}
              </span>
            </div>
            {card.row ? (
              <>
                <p className="mt-1 font-sans text-xs uppercase tracking-[0.14em] text-slate">
                  Brier · skill {card.row.brier_skill_score.toFixed(2)} · ECE {formatPct(card.row.expected_calibration_error, 1)}
                </p>
                <MiniCurve bins={card.bins} />
                <p className="mt-2 font-mono text-[12px] tabular-nums text-slate">
                  n = {card.row.market_count.toLocaleString("en-US")} · {formatVolume(card.row.total_volume_usd)}
                </p>
              </>
            ) : (
              <p className="mt-6 font-serif text-base text-slate">No contracts at this horizon.</p>
            )}
          </button>
        );
      })}
    </div>
  );
}

function MiniCurve({ bins }: { bins: CalibrationBin[] }) {
  const width = 280;
  const height = 120;
  const pad = 8;
  const x = (prob: number) => pad + prob * (width - pad * 2);
  const y = (prob: number) => pad + (1 - prob) * (height - pad * 2);
  const ordered = [...bins].sort((a, b) => a.avg_implied_prob - b.avg_implied_prob);
  const line = ordered
    .map((bin, index) => `${index === 0 ? "M" : "L"} ${x(bin.avg_implied_prob)} ${y(bin.actual_win_rate)}`)
    .join(" ");
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="mt-3 h-24 w-full" aria-hidden="true">
      <line x1={x(0)} y1={y(0)} x2={x(1)} y2={y(1)} stroke="#D1D5DB" strokeDasharray="3 3" />
      {line && <path d={line} fill="none" stroke="#1D4ED8" strokeWidth="1.6" />}
      {ordered.map((bin) => (
        <circle key={bin.bin_id} cx={x(bin.avg_implied_prob)} cy={y(bin.actual_win_rate)} r="2.4" fill="#1D4ED8" />
      ))}
    </svg>
  );
}
