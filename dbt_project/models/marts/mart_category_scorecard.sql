{{ config(
    materialized='external',
    format='parquet',
    location='../frontend/public/data/mart_category_scorecard.parquet',
    options={'compression': 'snappy'}
) }}

with snaps as (
    select * from {{ ref('int_market_horizon_snapshots') }}
),
binned as (
    select
        horizon_days,
        category,
        resolved_outcome,
        implied_prob,
        {{ assign_probability_bin('implied_prob') }}
    from snaps
),
bin_stats as (
    select
        horizon_days,
        category,
        bin_id,
        count(*)::double as n,
        avg(resolved_outcome)::double as accuracy,
        avg(implied_prob)::double as confidence
    from binned
    group by 1, 2, 3
),
ece as (
    select
        horizon_days,
        category,
        sum(n * abs(accuracy - confidence)) / sum(n) as expected_calibration_error
    from bin_stats
    group by 1, 2
),
base as (
    select
        horizon_days,
        category,
        count(*)::bigint as market_count,
        sum(volume_usd)::double as total_volume_usd,
        avg(brier_score)::double as mean_brier_score,
        (1 - avg(brier_score) / 0.25)::double as brier_skill_score,
        avg(case when implied_prob < 0.10 then resolved_outcome end)::double as longshot_win_rate_under_10pct,
        count(case when implied_prob < 0.10 then 1 end)::bigint as longshot_n
    from snaps
    group by 1, 2
)

select
    base.horizon_days,
    base.category,
    base.market_count,
    base.total_volume_usd,
    base.mean_brier_score,
    base.brier_skill_score,
    ece.expected_calibration_error,
    base.longshot_win_rate_under_10pct,
    base.longshot_n,
    base.horizon_days::varchar || '|' || base.category as grain_key
from base
inner join ece
    on base.horizon_days = ece.horizon_days
    and base.category = ece.category
