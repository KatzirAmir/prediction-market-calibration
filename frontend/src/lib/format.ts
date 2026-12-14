export function formatVolume(value: number): string {
  if (!Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  const sign = value < 0 ? "−" : "";
  if (abs >= 1_000_000_000) return `${sign}$${(abs / 1_000_000_000).toFixed(1)}B`;
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}$${Math.round(abs / 1_000)}k`;
  return `${sign}$${Math.round(abs)}`;
}

export function formatPct(value: number, digits = 1): string {
  if (!Number.isFinite(value)) return "—";
  return `${(value * 100).toFixed(digits)}%`;
}

export function formatDollars(value: number): string {
  if (!Number.isFinite(value)) return "—";
  const rounded = Math.round(Math.abs(value));
  const body = `$${rounded.toLocaleString("en-US")}`;
  return value < 0 ? `−${body}` : body;
}

export function formatSignedDollars(value: number): string {
  if (!Number.isFinite(value)) return "—";
  if (Math.abs(value) < 0.5) return "$0";
  const body = formatDollars(Math.abs(value));
  return value > 0 ? `+${body}` : `−${body.replace("−", "")}`;
}

export function formatDay(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function formatUpdated(iso: string | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "America/Los_Angeles",
  }).format(date);
}

export function accuracyScore(brier: number | null | undefined): number | null {
  if (brier === null || brier === undefined || !Number.isFinite(brier)) return null;
  return Math.round((1 - brier) * 100);
}

export function horizonPhrase(days: number): string {
  return days === 1 ? "the day before" : `${days} days out`;
}
