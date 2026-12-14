export default function Methodology() {
  return (
    <footer className="mt-16 border-t border-ink pt-8">
      <p className="font-sans text-xs uppercase tracking-[0.18em] text-cobalt">Method</p>
      <h2 className="mt-2 font-serif text-3xl text-ink">How a contract gets a grade</h2>
      <div className="mt-4 max-w-3xl space-y-4 font-serif text-lg leading-relaxed text-ink">
        <p>
          A market is in the audit when it is a binary Yes/No contract, at least $10,000 traded, and the final Yes price is at least 0.99 or at most 0.01. Books that closed near 0.50, the usual signature of a void, are left out. Each contract is one row, including the many mutually exclusive names inside a single election or championship.
        </p>
        <p>
          The price at each horizon is the latest Yes trade at or before the close minus 1, 3, 7, 14, or 30 days, taken with a DuckDB ASOF join. The Brier score is the squared gap between that price and the outcome. Skill compares the average Brier with 0.25, the score of a coin flip. The shaded band on the calibration curve is a 95% Wilson interval, so a thin tail does not pretend to be precise.
        </p>
        <p>
          The longshot bars simulate buying $100 of Yes at the posted price. If Yes wins, the payout is $100 divided by the price; otherwise it is zero. The same stake is run separately on No. Contracts quoted at exactly 0 or 1 are dropped from that simulation because there is no fill. An upset is a contract whose winning side traded below 15% at some point before the close. The chart shows the 60 largest of those by volume, with the price path downsampled.
        </p>
        <p>
          Categories come from Polymarket tags, normalized by a dbt seed into six desks. The legacy CLOB prices-history route now returns HTTP 410. The series are read from the Data API v2 endpoint that response names. Hourly bars are not kept for older markets, so the last 14 days fall back to 3-hour bars when the hourly request is empty, and the rest of the life uses the default 12-hour history.
        </p>
        <p className="font-sans text-sm text-slate">
          Source: Polymarket Gamma and Data API, public and unauthenticated. Parquet marts are queried in the browser with single-threaded DuckDB-WASM. No SharedArrayBuffer, no COOP or COEP headers, no wallet, no API key.
        </p>
      </div>
    </footer>
  );
}
