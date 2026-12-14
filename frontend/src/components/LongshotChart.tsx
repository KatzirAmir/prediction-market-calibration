import { formatSignedDollars } from "../lib/format";
import type { RoiRow } from "../types";

export default function LongshotChart({ rows }: { rows: RoiRow[] }) {
  const width = 760;
  const height = 380;
  const margin = { left: 64, right: 16, top: 20, bottom: 78 };
  const innerW = width - margin.left - margin.right;
  const innerH = height - margin.top - margin.bottom;
  const profits = rows.map((row) => row.yes_expected_profit);
  const extreme = Math.max(...profits.map((value) => Math.abs(value)), 1);
  const y = (profit: number) => margin.top + ((extreme - profit) / (2 * extreme)) * innerH;
  const zero = y(0);
  const slot = innerW / Math.max(rows.length, 1);

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img">
      <line x1={margin.left} y1={zero} x2={width - margin.right} y2={zero} stroke="#111827" strokeWidth="1" />
      <text x={8} y={zero + 4} fill="#6B7280" fontSize="11" fontFamily="IBM Plex Mono, monospace">
        $0
      </text>
      {rows.map((row, index) => {
        const profit = row.yes_expected_profit;
        const barX = margin.left + index * slot + slot * 0.22;
        const barW = slot * 0.56;
        const y1 = y(profit);
        const top = Math.min(y1, zero);
        const barH = Math.max(Math.abs(y1 - zero), 1);
        const fill = profit >= 0 ? "#047857" : "#DC2626";
        return (
          <g key={row.bin_id}>
            <rect x={barX} y={top} width={barW} height={barH} fill={fill} />
            <text
              x={barX + barW / 2}
              y={profit >= 0 ? top - 6 : top + barH + 14}
              textAnchor="middle"
              fill="#111827"
              fontSize="11"
              fontFamily="IBM Plex Mono, monospace"
            >
              {formatSignedDollars(profit)}
            </text>
            <text
              x={barX + barW / 2}
              y={height - 46}
              textAnchor="end"
              transform={`rotate(-40 ${barX + barW / 2} ${height - 46})`}
              fill="#6B7280"
              fontSize="11"
              fontFamily="Inter, sans-serif"
            >
              {row.prob_bucket}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
