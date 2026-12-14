import type { CalibrationBin, Kpis, MarketRow, RoiRow, ScorecardRow, UpsetPoint } from "../types";

function num(row: Record<string, unknown>, key: string): number {
  const value = row[key];
  if (typeof value === "number") return value;
  if (typeof value === "bigint") return Number(value);
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : Number.NaN;
  }
  if (value && typeof value === "object") {
    const text = String(value);
    if (text !== "[object Object]") {
      const parsed = Number(text);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return Number.NaN;
}

function numOrNull(row: Record<string, unknown>, key: string): number | null {
  const value = row[key];
  if (value === null || value === undefined) return null;
  const parsed = num(row, key);
  return Number.isFinite(parsed) ? parsed : null;
}

function str(row: Record<string, unknown>, key: string): string {
  const value = row[key];
  if (value === null || value === undefined) return "";
  return String(value);
}

export function asBin(row: Record<string, unknown>): CalibrationBin {
  return {
    horizon_days: num(row, "horizon_days"),
    category_filter: str(row, "category_filter"),
    bin_id: num(row, "bin_id"),
    bin_label: str(row, "bin_label"),
    bin_midpoint: num(row, "bin_midpoint"),
    bin_low: num(row, "bin_low"),
    bin_high: num(row, "bin_high"),
    bin_sort: num(row, "bin_sort"),
    market_count: num(row, "market_count"),
    total_volume_usd: num(row, "total_volume_usd"),
    avg_implied_prob: num(row, "avg_implied_prob"),
    actual_win_rate: num(row, "actual_win_rate"),
    volume_weighted_win_rate: num(row, "volume_weighted_win_rate"),
    wilson_ci_lower: num(row, "wilson_ci_lower"),
    wilson_ci_upper: num(row, "wilson_ci_upper"),
    calibration_error: num(row, "calibration_error"),
  };
}

export function asScore(row: Record<string, unknown>): ScorecardRow {
  return {
    horizon_days: num(row, "horizon_days"),
    category: str(row, "category"),
    market_count: num(row, "market_count"),
    total_volume_usd: num(row, "total_volume_usd"),
    mean_brier_score: num(row, "mean_brier_score"),
    brier_skill_score: num(row, "brier_skill_score"),
    expected_calibration_error: num(row, "expected_calibration_error"),
    longshot_win_rate_under_10pct: numOrNull(row, "longshot_win_rate_under_10pct"),
    longshot_n: num(row, "longshot_n"),
  };
}

export function asRoi(row: Record<string, unknown>): RoiRow {
  return {
    horizon_days: num(row, "horizon_days"),
    prob_bucket: str(row, "prob_bucket"),
    bin_id: num(row, "bin_id"),
    bin_sort: num(row, "bin_sort"),
    bin_low: num(row, "bin_low"),
    bin_high: num(row, "bin_high"),
    market_count: num(row, "market_count"),
    total_volume_usd: num(row, "total_volume_usd"),
    avg_yes_price: num(row, "avg_yes_price"),
    yes_expected_profit: num(row, "yes_expected_profit"),
    yes_roi_pct: num(row, "yes_roi_pct"),
    no_expected_profit: num(row, "no_expected_profit"),
    no_roi_pct: num(row, "no_roi_pct"),
  };
}

export function asUpset(row: Record<string, unknown>): UpsetPoint {
  return {
    market_id: str(row, "market_id"),
    question: str(row, "question"),
    category: str(row, "category"),
    volume_usd: num(row, "volume_usd"),
    resolved_outcome: num(row, "resolved_outcome"),
    polymarket_url: str(row, "polymarket_url"),
    min_yes_price: num(row, "min_yes_price"),
    max_yes_price: num(row, "max_yes_price"),
    winning_side_low: num(row, "winning_side_low"),
    upset_rank: num(row, "upset_rank"),
    price_ts: str(row, "price_ts"),
    trajectory_prob: num(row, "trajectory_prob"),
  };
}

export function asMarket(row: Record<string, unknown>): MarketRow {
  return {
    market_id: str(row, "market_id"),
    question: str(row, "question"),
    category: str(row, "category"),
    event_slug: str(row, "event_slug"),
    volume_usd: num(row, "volume_usd"),
    resolved_outcome: num(row, "resolved_outcome"),
    polymarket_url: str(row, "polymarket_url"),
    closed_at: str(row, "closed_at"),
    odds_1d: numOrNull(row, "odds_1d"),
    odds_7d: numOrNull(row, "odds_7d"),
    odds_30d: numOrNull(row, "odds_30d"),
    brier_score_7d: numOrNull(row, "brier_score_7d"),
  };
}

export function asKpis(row: Record<string, unknown>): Kpis {
  return {
    markets: num(row, "markets"),
    events: num(row, "events"),
    volume: num(row, "volume"),
    brier7: numOrNull(row, "brier7"),
    brierN: num(row, "brier_n"),
  };
}
