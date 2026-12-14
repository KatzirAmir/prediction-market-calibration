import { formatBrier, formatPct, formatVolume } from "../lib/format";
import type { MarketRow } from "../types";

const COLUMNS: { id: string; label: string }[] = [
  { id: "volume", label: "Volume" },
  { id: "odds", label: "7d Yes" },
  { id: "brier", label: "7d Brier" },
  { id: "closed", label: "Closed" },
];

export default function MarketExplorer({
  rows,
  total,
  search,
  sort,
  onSearch,
  onSort,
  upsetIds,
  onUpset,
}: {
  rows: MarketRow[];
  total: number;
  search: string;
  sort: string;
  onSearch: (value: string) => void;
  onSort: (value: string) => void;
  upsetIds: Set<string>;
  onUpset: (marketId: string) => void;
}) {
  return (
    <div className="mt-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <label className="block font-sans text-sm text-slate">
          Search questions
          <input
            value={search}
            onChange={(event) => onSearch(event.target.value)}
            className="mt-1 block w-72 max-w-full border border-line bg-white px-3 py-2 font-serif text-base text-ink outline-none focus:border-ink"
          />
        </label>
        <p className="font-mono text-[12px] tabular-nums text-slate">
          Showing {rows.length.toLocaleString("en-US")} of {total.toLocaleString("en-US")}
        </p>
      </div>
      <div className="mt-4 overflow-x-auto border border-line bg-white">
        <table className="w-full min-w-[720px] border-collapse text-left">
          <thead>
            <tr className="border-b border-line font-sans text-xs uppercase tracking-[0.14em] text-slate">
              <th className="px-3 py-2 font-medium">Question</th>
              <th className="px-3 py-2 font-medium">Category</th>
              <th className="px-3 py-2 font-medium">Result</th>
              {COLUMNS.map((column) => (
                <th key={column.id} className="px-3 py-2 font-medium">
                  <button type="button" className={sort === column.id ? "text-ink" : ""} onClick={() => onSort(column.id)}>
                    {column.label}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const upset = upsetIds.has(row.market_id);
              return (
                <tr key={row.market_id} className="border-b border-line last:border-0">
                  <td className="px-3 py-3 font-serif text-[16px] leading-snug">
                    {upset ? (
                      <button type="button" className="text-left text-ink underline decoration-line underline-offset-2" onClick={() => onUpset(row.market_id)}>
                        {row.question}
                      </button>
                    ) : (
                      <a className="text-ink" href={row.polymarket_url} target="_blank" rel="noreferrer">
                        {row.question}
                      </a>
                    )}
                  </td>
                  <td className="px-3 py-3 font-sans text-sm text-slate">{row.category}</td>
                  <td className="px-3 py-3 font-mono text-[12px] tabular-nums">{row.resolved_outcome === 1 ? "Yes" : "No"}</td>
                  <td className="px-3 py-3 font-mono text-[12px] tabular-nums">{formatVolume(row.volume_usd)}</td>
                  <td className="px-3 py-3 font-mono text-[12px] tabular-nums">{row.odds_7d === null ? "—" : formatPct(row.odds_7d)}</td>
                  <td className="px-3 py-3 font-mono text-[12px] tabular-nums">{row.brier_score_7d === null ? "—" : formatBrier(row.brier_score_7d)}</td>
                  <td className="px-3 py-3 font-mono text-[12px] tabular-nums text-slate">
                    {row.closed_at ? row.closed_at.slice(0, 10) : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
