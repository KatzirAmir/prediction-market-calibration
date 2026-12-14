export const HORIZONS = [30, 14, 7, 3, 1] as const;
export type Horizon = (typeof HORIZONS)[number];

export const CATEGORIES = [
  "All Categories",
  "Politics",
  "Sports",
  "Crypto",
  "Economics & Finance",
  "Tech & AI",
  "Pop Culture & Other",
] as const;
export type CategoryFilter = (typeof CATEGORIES)[number];

export const EDITORIAL_CATEGORIES = CATEGORIES.filter(
  (category) => category !== "All Categories",
);

export type Weighting = "equal" | "volume";

export interface CalibrationBin {
  horizon_days: number;
  category_filter: string;
  bin_id: number;
  bin_label: string;
  bin_midpoint: number;
  bin_low: number;
  bin_high: number;
  bin_sort: number;
  market_count: number;
  total_volume_usd: number;
  avg_implied_prob: number;
  actual_win_rate: number;
  volume_weighted_win_rate: number;
  wilson_ci_lower: number;
  wilson_ci_upper: number;
  calibration_error: number;
}

export interface ScorecardRow {
  horizon_days: number;
  category: string;
  market_count: number;
  total_volume_usd: number;
  mean_brier_score: number;
  brier_skill_score: number;
  expected_calibration_error: number;
  longshot_win_rate_under_10pct: number | null;
  longshot_n: number;
}

export interface RoiRow {
  horizon_days: number;
  prob_bucket: string;
  bin_id: number;
  bin_sort: number;
  bin_low: number;
  bin_high: number;
  market_count: number;
  total_volume_usd: number;
  avg_yes_price: number;
  yes_expected_profit: number;
  yes_roi_pct: number;
  no_expected_profit: number;
  no_roi_pct: number;
}

export interface UpsetPoint {
  market_id: string;
  question: string;
  category: string;
  volume_usd: number;
  resolved_outcome: number;
  polymarket_url: string;
  min_yes_price: number;
  max_yes_price: number;
  winning_side_low: number;
  upset_rank: number;
  price_ts: string;
  trajectory_prob: number;
}

export interface MarketRow {
  market_id: string;
  question: string;
  category: string;
  event_slug: string;
  volume_usd: number;
  resolved_outcome: number;
  polymarket_url: string;
  closed_at: string;
  odds_1d: number | null;
  odds_7d: number | null;
  odds_30d: number | null;
  brier_score_7d: number | null;
}

export interface Kpis {
  markets: number;
  events: number;
  volume: number;
  brier7: number | null;
  brierN: number;
}

export interface PipelineMeta {
  run_timestamp?: string;
  markets_fetched?: number;
  complete?: boolean;
  sample?: boolean;
}
