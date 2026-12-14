import { useEffect, useState } from "react";

interface MethodDrawerProps {
  open: boolean;
  onClose: () => void;
  queries: { title: string; sql: string }[];
}

const DOCS = "./dbt-docs/index.html";

export default function MethodDrawer({ open, onClose, queries }: MethodDrawerProps) {
  const [tab, setTab] = useState<"method" | "sql">("method");
  const [copied, setCopied] = useState("");

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <div className={`fixed inset-0 z-40 ${open ? "" : "pointer-events-none"}`} aria-hidden={!open}>
      <button
        type="button"
        aria-label="Close methodology"
        className={`absolute inset-0 bg-ink/30 transition-opacity duration-[420ms] ease-crowd ${open ? "opacity-100" : "opacity-0"}`}
        onClick={onClose}
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Methodology and SQL"
        className={`absolute right-0 top-0 flex h-full w-full max-w-[440px] flex-col bg-cream shadow-none transition-transform duration-[420ms] ease-crowd ${
          open ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between px-6 pt-6">
          <div className="flex gap-4 font-sans text-sm">
            <button
              type="button"
              className={tab === "method" ? "text-ink" : "text-secondary"}
              onClick={() => setTab("method")}
            >
              How we graded the crowd
            </button>
            <button
              type="button"
              className={tab === "sql" ? "text-ink" : "text-secondary"}
              onClick={() => setTab("sql")}
            >
              Live SQL
            </button>
          </div>
          <button type="button" className="text-sm text-secondary" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="mt-4 h-px bg-hairline" />
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-6">
          {tab === "method" ? <MethodCopy /> : <SqlCopy queries={queries} copied={copied} onCopy={setCopied} />}
        </div>
      </aside>
    </div>
  );
}

function MethodCopy() {
  return (
    <div className="space-y-5 font-serif text-[17px] leading-relaxed text-ink">
      <p>
        A contract is in the audit when it is a real Yes/No market, at least $10,000 changed hands, and it closed decisively: the Yes price finished at 99 cents or higher, or at 1 cent or lower. Toss-ups that expired near 50 cents are left out.
      </p>
      <p>
        We look at the last trade at or before four deadlines and the day itself: 30, 14, 7, 3, and 1 day before the close. That lookup is an ASOF JOIN. It keeps the forecast that was actually on the board, not a price printed after the result was known.
      </p>
      <p>
        The grade on the masthead is how close those prices were to the truth. The distance, squared, is the Brier score. A perfect call is 0. A coin flip is 0.25. The score out of 100 is that gap turned around: 100 means the price was the outcome, 0 means it was no better than noise. Skill is how much better the crowd was than the coin flip.
      </p>
      <p>
        The faint band, off unless you ask for it, is a 95% Wilson interval. A price range with only a handful of contracts gets a wide band, so a lucky streak cannot look like a law.
      </p>
      <p>
        Prices come from Polymarket’s Data API v2. The older CLOB history route now answers HTTP 410 and names that replacement. Hourly bars are gone for most resolved markets, so the last two weeks use 3-hour bars when the hourly request comes back empty. The rest of the life is the 12-hour history.
      </p>
      <p className="font-sans text-sm text-secondary">
        Each contract is one row, including every name in a crowded field. The count of markets is not a count of independent events.
      </p>
      <a className="inline-block font-sans text-sm text-teal" href={DOCS} target="_blank" rel="noreferrer">
        dbt lineage ↗
      </a>
    </div>
  );
}

function SqlCopy({
  queries,
  copied,
  onCopy,
}: {
  queries: { title: string; sql: string }[];
  copied: string;
  onCopy: (title: string) => void;
}) {
  return (
    <div className="space-y-8">
      {queries.map((query) => (
        <section key={query.title}>
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-sans text-sm text-ink">{query.title}</h3>
            <button
              type="button"
              className="font-sans text-xs text-teal"
              onClick={() => {
                void navigator.clipboard.writeText(query.sql);
                onCopy(query.title);
              }}
            >
              {copied === query.title ? "Copied" : "Copy"}
            </button>
          </div>
          <pre className="nums mt-3 overflow-x-auto whitespace-pre-wrap text-[12px] leading-relaxed text-ink">
            <SqlColored sql={query.sql} />
          </pre>
        </section>
      ))}
      <a className="inline-block font-sans text-sm text-teal" href={DOCS} target="_blank" rel="noreferrer">
        dbt lineage ↗
      </a>
    </div>
  );
}

function SqlColored({ sql }: { sql: string }) {
  const parts = sql.split(/('(?:''|[^'])*'|\b(?:SELECT|FROM|WHERE|AND|OR|ORDER|BY|GROUP|AS|DESC|ASC|LIMIT|COUNT|SUM|AVG|DISTINCT|NULLS|LAST|JOIN)\b)/g);
  return (
    <>
      {parts.map((part, index) => {
        if (part.startsWith("'")) return <span key={index} className="text-gold">{part}</span>;
        if (/^(SELECT|FROM|WHERE|AND|OR|ORDER|BY|GROUP|AS|DESC|ASC|LIMIT|COUNT|SUM|AVG|DISTINCT|NULLS|LAST|JOIN)$/.test(part)) {
          return <span key={index} className="text-teal">{part}</span>;
        }
        return <span key={index}>{part}</span>;
      })}
    </>
  );
}
