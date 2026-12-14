{{ config(
    materialized='external',
    format='parquet',
    location='../frontend/public/data/mart_calibration_bins.parquet',
    options={'compression': 'snappy'}
) }}

with snapshots as (
    select * from {{ ref('int_market_horizon_snapshots') }}
),
binned as (
    select
        horizon_days,
        category,
        volume_usd,
        resolved_outcome,
        implied_prob,
        {{ assign_probability_bin('implied_prob') }}
    from snapshots
),
rolled as (
    select
        horizon_days,
        category as category_filter,
        bin_id,
        bin_label,
        bin_midpoint,
        bin_low,
        bin_high,
        bin_sort,
        volume_usd,
        resolved_outcome,
        implied_prob
    from binned
    union all
    select
        horizon_days,
        'All Categories' as category_filter,
        bin_id,
        bin_label,
        bin_midpoint,
        bin_low,
        bin_high,
        bin_sort,
        volume_usd,
        resolved_outcome,
        implied_prob
    from binned
),
agg as (
    select
        horizon_days,
        category_filter,
        bin_id,
        any_value(bin_label) as bin_label,
        any_value(bin_midpoint) as bin_midpoint,
        any_value(bin_low) as bin_low,
        any_value(bin_high) as bin_high,
        any_value(bin_sort) as bin_sort,
        count(*)::bigint as market_count,
        sum(volume_usd)::double as total_volume_usd,
        avg(implied_prob)::double as avg_implied_prob,
        avg(resolved_outcome)::double as actual_win_rate,
        (sum(resolved_outcome * volume_usd) / nullif(sum(volume_usd), 0))::double as volume_weighted_win_rate,
        sum(resolved_outcome)::double as successes
    from rolled
    group by horizon_days, category_filter, bin_id
)

select
    horizon_days,
    category_filter,
    bin_id,
    bin_label,
    bin_midpoint::double as bin_midpoint,
    bin_low::double as bin_low,
    bin_high::double as bin_high,
    bin_sort,
    market_count,
    total_volume_usd,
    avg_implied_prob,
    actual_win_rate,
    volume_weighted_win_rate,
    {{ wilson_ci_lower('successes', 'market_count') }} as wilson_ci_lower,
    {{ wilson_ci_upper('successes', 'market_count') }} as wilson_ci_upper,
    (actual_win_rate - avg_implied_prob)::double as calibration_error,
    horizon_days::varchar || '|' || category_filter || '|' || bin_id::varchar as grain_key
from agg
where market_count > 0
