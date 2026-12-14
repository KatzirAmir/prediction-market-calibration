interface SqlDrawerProps {
  sql: string;
  lineage: string;
}

export default function SqlDrawer({ sql, lineage }: SqlDrawerProps) {
  return (
    <details className="mt-6 border-t border-line pt-3 group">
      <summary className="cursor-pointer list-none font-sans text-xs uppercase tracking-[0.16em] text-slate hover:text-ink">
        Inspect the live SQL
      </summary>
      <pre className="mt-3 overflow-x-auto bg-paper p-4 font-mono text-[12px] leading-relaxed text-ink">
        {sql}
      </pre>
      <p className="mt-2 font-sans text-sm leading-relaxed text-slate">{lineage}</p>
    </details>
  );
}
