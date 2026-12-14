import { useMemo, useState } from "react";
import { formatDay, formatPct, formatVolume } from "../lib/format";
import type { UpsetGroup } from "../lib/upsets";
import { EDITORIAL_CATEGORIES, type MarketRow } from "../types";

type Tab = "twists" | "search";
type SortKey = "volume" | "odds" | "closed" | "question";

export default function Archive({
  groups,
  markets,
}: {
  groups: UpsetGroup[];
  markets: MarketRow[];
}) {
  const [tab, setTab] = useState<Tab>("twists");
  return (
    <section className="py-20">
      <div className="flex flex-wrap gap-6 font-serif text-3xl text-ink sm:text-4xl">
        <button type="button" className={tab === "twists" ? "text-ink" : "text-secondary"} onClick={() => setTab("twists")}>
          Biggest plot twists
        </button>
        <button type="button" className={tab === "search" ? "text-ink" : "text-secondary"} onClick={() => setTab("search")}>
          Search all {markets.length.toLocaleString("en-US")} markets
        </button>
      </div>
      <div className="mt-8 h-px bg-hairline" />
      {tab === "twists" ? <Twists groups={groups} /> : <Search markets={markets} />}
    </section>
  );
}

function Twists({ groups }: { groups: UpsetGroup[] }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [selected, setSelected] = useState<string | null>(groups[0]?.market_id ?? null);
  const filtered = groups.filter((group) => {
    const text = query.trim().toLowerCase();
    if (category !== "All" && group.category !== category) return false;
    if (text && !group.question.toLowerCase().includes(text)) return false;
    return true;
  });
  const current = filtered.find((group) => group.market_id === selected) ?? filtered[0] ?? null;

  return (
    <div className="grid gap-10 pt-8 lg:grid-cols-12">
      <div className="min-w-0 lg:col-span-4">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search twists"
          className="w-full border-0 border-b border-hairline bg-transparent py-2 font-serif text-lg text-ink outline-none"
        />
        <div className="mt-4 flex flex-wrap gap-x-3 gap-y-2">
          {["All", ...EDITORIAL_CATEGORIES].map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={category === name}
              onClick={() => setCategory(name)}
              className={`rounded-full px-3 py-1 font-sans text-sm ${category === name ? "bg-ink text-paper" : "text-secondary"}`}
            >
              {name === "Pop Culture & Other" ? "Pop culture" : name}
            </button>
          ))}
        </div>
        <div className="mt-4 max-h-[560px] overflow-y-auto">
          {filtered.map((group) => {
            const active = current?.market_id === group.market_id;
            return (
              <button
                key={group.market_id}
                type="button"
                onClick={() => setSelected(group.market_id)}
                className={`block w-full border-b border-hairline py-4 text-left ${active ? "border-l-2 border-l-teal pl-3" : "pl-3"}`}
              >
                <div className="font-serif text-lg leading-snug text-ink">{group.question}</div>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-sans text-xs text-secondary">
                  <span className="nums">{formatVolume(group.volume_usd)}</span>
                  <span className="nums">
                    Touched {formatPct(group.winning_side_low)} → {group.resolved_outcome === 1 ? "Won" : "Lost"}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
      <div className="min-w-0 lg:col-span-8">{current && <Trajectory group={current} />}</div>
    </div>
  );
}

function Trajectory({ group }: { group: UpsetGroup }) {
  const width = 760;
  const height = 420;
  const margin = { left: 36, right: 16, top: 24, bottom: 36 };
  const innerW = width - margin.left - margin.right;
  const innerH = height - margin.top - margin.bottom;
  const points = group.points;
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
  const marker = points[group.giveUpIndex] ?? points[0];
  const px = x(marker.ts);
  const py = y(marker.prob);
  const labelRight = px < width - 140;
  const labelY = py < 48 ? py + 18 : py - 12;
  return (
    <div key={group.market_id} className="rise">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h3 className="max-w-xl font-serif text-3xl leading-snug text-ink">{group.question}</h3>
          <p className="nums mt-2 text-sm text-secondary">{formatVolume(group.volume_usd)}</p>
        </div>
        <a className="font-sans text-sm text-teal" href={group.polymarket_url} target="_blank" rel="noreferrer">
          View on Polymarket ↗
        </a>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="mt-4 h-auto w-full" role="img">
        {[0, 0.5, 1].map((tick) => (
          <line key={tick} x1={margin.left} y1={y(tick)} x2={width - margin.right} y2={y(tick)} stroke="#E6E2D8" />
        ))}
        <path d={area} fill="#1B5E63" opacity={0.1} />
        <path d={line} fill="none" stroke="#1B5E63" strokeWidth="2" />
        <circle cx={px} cy={py} r="5" fill="#C44536" stroke="#F6F4EE" strokeWidth="2" />
        <text
          x={labelRight ? px + 10 : px - 10}
          y={labelY}
          textAnchor={labelRight ? "start" : "end"}
          fill="#161614"
          fontSize="13"
          fontFamily="Newsreader, Georgia, serif"
        >
          {`Low ${formatPct(marker.prob)}`}
        </text>
        <text x={margin.left} y={height - 8} fill="#5C5A52" fontSize="12" fontFamily="IBM Plex Mono, monospace">
          {formatDay(new Date(points[0].ts).toISOString())}
        </text>
        <text x={width - margin.right} y={height - 8} textAnchor="end" fill="#5C5A52" fontSize="12" fontFamily="IBM Plex Mono, monospace">
          {formatDay(new Date(last.ts).toISOString())}
        </text>
      </svg>
    </div>
  );
}

function Search({ markets }: { markets: MarketRow[] }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [sort, setSort] = useState<SortKey>("volume");
  const [desc, setDesc] = useState(true);
  const rows = useMemo(() => {
    const text = query.trim().toLowerCase();
    const filtered = markets.filter((row) => {
      if (category !== "All" && row.category !== category) return false;
      if (text && !row.question.toLowerCase().includes(text)) return false;
      return true;
    });
    const directed = desc ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (sort === "question") return a.question.localeCompare(b.question) * (desc ? 1 : -1);
      if (sort === "odds") return ((a.odds_7d ?? -1) - (b.odds_7d ?? -1)) * directed;
      if (sort === "closed") return (Date.parse(a.closed_at) - Date.parse(b.closed_at)) * directed;
      return (a.volume_usd - b.volume_usd) * directed;
    });
  }, [markets, query, category, sort, desc]);

  const toggle = (key: SortKey) => {
    if (sort === key) setDesc((value) => !value);
    else {
      setSort(key);
      setDesc(key !== "question");
    }
  };

  return (
    <div className="pt-8">
      <input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search questions"
        className="w-full max-w-md border-0 border-b border-hairline bg-transparent py-2 font-serif text-lg outline-none"
      />
      <div className="mt-4 flex flex-wrap gap-x-3 gap-y-2">
        {["All", ...EDITORIAL_CATEGORIES].map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={category === name}
            onClick={() => setCategory(name)}
            className={`rounded-full px-3 py-1 font-sans text-sm ${category === name ? "bg-ink text-paper" : "text-secondary"}`}
          >
            {name === "Pop Culture & Other" ? "Pop culture" : name}
          </button>
        ))}
      </div>
      <p className="nums mt-4 text-xs text-secondary">
        {rows.length.toLocaleString("en-US")} of {markets.length.toLocaleString("en-US")}
      </p>
      <div className="mt-2 lg:hidden">
        {rows.slice(0, 40).map((row) => (
          <article key={row.market_id} className="border-b border-hairline py-4">
            <a className="font-serif text-lg text-ink" href={row.polymarket_url} target="_blank" rel="noreferrer">
              {row.question}
            </a>
            <div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-secondary">
              <span>{shortCategory(row.category)}</span>
              <span className="nums">{formatVolume(row.volume_usd)}</span>
              <Odds odds={row.odds_7d} />
              <span className="nums">{formatDay(row.closed_at)}</span>
              <Outcome yes={row.resolved_outcome === 1} />
            </div>
          </article>
        ))}
      </div>
      <table className="mt-2 hidden w-full border-collapse text-left lg:table">
        <thead>
          <tr className="border-b border-hairline font-sans text-xs uppercase tracking-[0.14em] text-secondary">
            <Th onClick={() => toggle("question")}>Market</Th>
            <th className="py-2 font-medium">Category</th>
            <Th onClick={() => toggle("volume")}>Volume</Th>
            <Th onClick={() => toggle("odds")}>7-day chance</Th>
            <Th onClick={() => toggle("closed")}>Closed</Th>
            <th className="py-2 font-medium">Result</th>
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, 80).map((row) => (
            <tr key={row.market_id} className="border-b border-hairline">
              <td className="max-w-md py-3 pr-4 font-serif text-lg leading-snug">
                <a className="text-ink" href={row.polymarket_url} target="_blank" rel="noreferrer">
                  {row.question}
                </a>
              </td>
              <td className="py-3 pr-4 font-sans text-sm text-secondary">{shortCategory(row.category)}</td>
              <td className="nums py-3 pr-4 text-sm">{formatVolume(row.volume_usd)}</td>
              <td className="py-3 pr-4">
                <Odds odds={row.odds_7d} />
              </td>
              <td className="nums py-3 pr-4 text-sm text-secondary">{formatDay(row.closed_at)}</td>
              <td className="py-3">
                <Outcome yes={row.resolved_outcome === 1} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Th({ children, onClick }: { children: string; onClick: () => void }) {
  return (
    <th className="py-2 pr-4 font-medium">
      <button type="button" onClick={onClick}>
        {children}
      </button>
    </th>
  );
}

function Odds({ odds }: { odds: number | null }) {
  if (odds === null || !Number.isFinite(odds)) return <span className="text-secondary">—</span>;
  const width = `${Math.min(100, Math.max(0, odds * 100))}%`;
  return (
    <span className="inline-flex items-center gap-2">
      <span className="relative h-1 w-12 bg-hairline">
        <span className="absolute inset-y-0 left-0 bg-teal" style={{ width }} />
      </span>
      <span className="nums text-sm">{formatPct(odds, 0)}</span>
    </span>
  );
}

function Outcome({ yes }: { yes: boolean }) {
  return (
    <span className={`rounded-full px-2 py-0.5 font-sans text-xs ${yes ? "text-sage" : "text-secondary"}`}>
      {yes ? "Yes" : "No"}
    </span>
  );
}

function shortCategory(category: string): string {
  return category === "Pop Culture & Other" ? "Pop culture" : category;
}
