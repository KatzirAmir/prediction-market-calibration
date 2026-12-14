import { CATEGORIES, type CategoryFilter, type Horizon } from "../types";

function assertHorizon(horizon: number): asserts horizon is Horizon {
  if (![1, 3, 7, 14, 30].includes(horizon)) {
    throw new Error(`Unexpected horizon ${horizon}`);
  }
}

function assertCategory(category: string): asserts category is CategoryFilter {
  if (!(CATEGORIES as readonly string[]).includes(category)) {
    throw new Error(`Unexpected category ${category}`);
  }
}

export function calibrationSql(horizon: number): string {
  assertHorizon(horizon);
  return `SELECT horizon_days, category_filter, bin_id, bin_label, bin_midpoint, bin_low, bin_high, bin_sort,
       market_count, total_volume_usd, avg_implied_prob, actual_win_rate,
       volume_weighted_win_rate, wilson_ci_lower, wilson_ci_upper, calibration_error
FROM read_parquet('mart_calibration_bins.parquet')
WHERE horizon_days = ${horizon}
ORDER BY category_filter, bin_sort`;
}

export function scorecardSql(horizon: number): string {
  assertHorizon(horizon);
  return `SELECT horizon_days, category, market_count, total_volume_usd, mean_brier_score,
       brier_skill_score, expected_calibration_error, longshot_win_rate_under_10pct, longshot_n
FROM read_parquet('mart_category_scorecard.parquet')
WHERE horizon_days = ${horizon}
ORDER BY mean_brier_score`;
}

export function roiSql(horizon: number): string {
  assertHorizon(horizon);
  return `SELECT horizon_days, prob_bucket, bin_id, bin_sort, bin_low, bin_high, market_count,
       total_volume_usd, avg_yes_price, yes_expected_profit, yes_roi_pct,
       no_expected_profit, no_roi_pct
FROM read_parquet('mart_longshot_roi.parquet')
WHERE horizon_days = ${horizon}
ORDER BY bin_sort`;
}

export const UPSET_SQL = `SELECT market_id, question, category, volume_usd, resolved_outcome, polymarket_url,
       min_yes_price, max_yes_price, winning_side_low, upset_rank, price_ts, trajectory_prob
FROM read_parquet('mart_biggest_upsets.parquet')
WHERE market_id IS NOT NULL
ORDER BY upset_rank, price_ts`;

export const KPI_SQL = `SELECT count(*) AS markets,
       count(DISTINCT event_slug) AS events,
       sum(volume_usd) AS volume,
       avg(brier_score_7d) AS brier7,
       count(brier_score_7d) AS brier_n
FROM read_parquet('mart_market_explorer.parquet')
WHERE market_id IS NOT NULL`;

const SORTS: Record<string, string> = {
  volume: "volume_usd DESC",
  brier: "brier_score_7d ASC NULLS LAST",
  odds: "odds_7d ASC NULLS LAST",
  closed: "closed_at DESC",
};

function sqlString(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

export const EXPLORER_SQL = `SELECT market_id, question, category, event_slug, volume_usd, resolved_outcome,
       polymarket_url, closed_at, odds_1d, odds_7d, odds_30d, brier_score_7d
FROM read_parquet('mart_market_explorer.parquet')
WHERE market_id IS NOT NULL`;

export function explorerSql(search: string, sort: string): string {
  const order = SORTS[sort] ?? SORTS.volume;
  const needle = search.trim().toLowerCase().replace(/[%_]/g, " ");
  const filter = needle
    ? `AND lower(question) LIKE ${sqlString(`%${needle}%`)}`
    : "";
  return `SELECT market_id, question, category, event_slug, volume_usd, resolved_outcome,
       polymarket_url, closed_at, odds_1d, odds_7d, odds_30d, brier_score_7d
FROM read_parquet('mart_market_explorer.parquet')
WHERE market_id IS NOT NULL
${filter}
ORDER BY ${order}
LIMIT 40`;
}

export function explorerCountSql(search: string): string {
  const needle = search.trim().toLowerCase().replace(/[%_]/g, " ");
  const filter = needle
    ? `AND lower(question) LIKE ${sqlString(`%${needle}%`)}`
    : "";
  return `SELECT count(*) AS n
FROM read_parquet('mart_market_explorer.parquet')
WHERE market_id IS NOT NULL
${filter}`;
}

export function filteredCalibrationSql(horizon: number, category: string): string {
  assertHorizon(horizon);
  assertCategory(category);
  return `SELECT bin_label, bin_sort, bin_low, bin_high, market_count, total_volume_usd,
       avg_implied_prob, actual_win_rate, volume_weighted_win_rate,
       wilson_ci_lower, wilson_ci_upper, calibration_error
FROM read_parquet('mart_calibration_bins.parquet')
WHERE horizon_days = ${horizon}
  AND category_filter = '${category}'
ORDER BY bin_sort`;
}
