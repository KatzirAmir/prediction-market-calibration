import { useState } from "react";
import { accuracyScore, formatPct } from "../lib/format";
import { EDITORIAL_CATEGORIES, type CalibrationBin, type ScorecardRow } from "../types";

interface DeskGridProps {
  rows: ScorecardRow[];
  bins: CalibrationBin[];
  selected: string;
  onSelect: (category: string) => void;
}

export default function DeskGrid({ rows, bins, selected, onSelect }: DeskGridProps) {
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
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
      {cards.map((card, index) => (
        <Desk
          key={card.category}
          category={card.category}
          row={card.row}
          bins={card.bins}
          active={selected === card.category}
          edge={index % 3 !== 2}
          onSelect={() => onSelect(card.category)}
        />
      ))}
    </div>
  );
}

function Desk({
  category,
  row,
  bins,
  active,
  edge,
  onSelect,
}: {
  category: string;
  row: ScorecardRow | null;
  bins: CalibrationBin[];
  active: boolean;
  edge: boolean;
  onSelect: () => void;
}) {
  const [hover, setHover] = useState(false);
  const score = row ? accuracyScore(row.mean_brier_score) : null;
  return (
    <button
      type="button"
      onClick={onSelect}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      className={`relative min-w-0 px-2 py-8 text-left sm:px-6 ${edge ? "lg:border-r lg:border-hairline" : ""} border-b border-hairline`}
    >
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="font-serif text-2xl text-ink">
          {active && <span className="mr-2 inline-block h-2 w-2 rounded-full bg-teal align-middle" />}
          {category}
        </h3>
        <span className="nums text-lg text-ink">{score === null ? "—" : `${score}/100`}</span>
      </div>
      <p className="mt-1 font-sans text-xs uppercase tracking-[0.14em] text-secondary">Accuracy</p>
      {row ? <Mini bins={bins} /> : <p className="mt-8 font-serif text-secondary">No contracts at this horizon.</p>}
      {hover && row && (
        <p className="nums mt-3 text-[11px] leading-relaxed text-secondary">
          Brier {row.mean_brier_score.toFixed(3)} · Skill {row.brier_skill_score.toFixed(2)} · ECE {formatPct(row.expected_calibration_error)}
          <br />
          {row.market_count.toLocaleString("en-US")} contracts
        </p>
      )}
    </button>
  );
}

function Mini({ bins }: { bins: CalibrationBin[] }) {
  const width = 280;
  const height = 110;
  const pad = 14;
  const x = (prob: number) => pad + Math.min(1, Math.max(0, prob)) * (width - pad * 2);
  const y = (prob: number) => pad + (1 - Math.min(1, Math.max(0, prob))) * (height - pad * 2);
  const ordered = [...bins].sort((a, b) => a.avg_implied_prob - b.avg_implied_prob);
  const line = ordered
    .map((bin, index) => `${index === 0 ? "M" : "L"} ${x(bin.avg_implied_prob)} ${y(bin.actual_win_rate)}`)
    .join(" ");
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="mt-4 h-24 w-full" aria-hidden="true">
      <line x1={x(0)} y1={y(0)} x2={x(1)} y2={y(1)} stroke="#D8D3C6" strokeDasharray="3 3" />
      {ordered.map((bin) => {
        const py = y(bin.actual_win_rate);
        const diagonal = y(bin.avg_implied_prob);
        const fill = bin.actual_win_rate >= bin.avg_implied_prob ? "#2A7B5F" : "#C44536";
        return (
          <rect
            key={bin.bin_id}
            x={x(bin.avg_implied_prob) - 3}
            y={Math.min(py, diagonal)}
            width={6}
            height={Math.abs(py - diagonal)}
            fill={fill}
            opacity={0.25}
          />
        );
      })}
      {line && <path d={line} fill="none" stroke="#1B5E63" strokeWidth="1.6" />}
      <text x={pad} y={height - 2} fill="#5C5A52" fontSize="10" fontFamily="IBM Plex Mono, monospace">
        0%
      </text>
      <text x={width - pad} y={height - 2} textAnchor="end" fill="#5C5A52" fontSize="10" fontFamily="IBM Plex Mono, monospace">
        100%
      </text>
    </svg>
  );
}
