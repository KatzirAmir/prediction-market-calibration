{{ config(
    materialized='external',
    format='parquet',
    location='../frontend/public/data/mart_longshot_roi.parquet',
    options={'compression': 'snappy'}
) }}

with priced as (
    select
        horizon_days,
        resolved_outcome,
        implied_prob,
        volume_usd,
        case
            when implied_prob > 0 and implied_prob < 1 and resolved_outcome = 1 then 100.0 / implied_prob
            when implied_prob > 0 and implied_prob < 1 then 0.0
        end as yes_payout,
        case
            when implied_prob > 0 and implied_prob < 1 and resolved_outcome = 0 then 100.0 / (1.0 - implied_prob)
            when implied_prob > 0 and implied_prob < 1 then 0.0
        end as no_payout,
        {{ assign_probability_bin('implied_prob') }}
    from {{ ref('int_market_horizon_snapshots') }}
),
agg as (
    select
        horizon_days,
        bin_id,
        any_value(bin_label) as prob_bucket,
        any_value(bin_sort) as bin_sort,
        any_value(bin_low) as bin_low,
        any_value(bin_high) as bin_high,
        any_value(bin_midpoint) as bin_midpoint,
        count(*)::bigint as market_count,
        sum(volume_usd)::double as total_volume_usd,
        avg(implied_prob)::double as avg_yes_price,
        avg(yes_payout)::double as yes_expected_payout,
        avg(no_payout)::double as no_expected_payout
    from priced
    where yes_payout is not null
    group by horizon_days, bin_id
)

select
    horizon_days,
    prob_bucket,
    bin_id,
    bin_sort,
    bin_low::double as bin_low,
    bin_high::double as bin_high,
    bin_midpoint::double as bin_midpoint,
    market_count,
    total_volume_usd,
    avg_yes_price,
    yes_expected_payout,
    (yes_expected_payout - 100.0)::double as yes_expected_profit,
    (yes_expected_payout - 100.0)::double as yes_roi_pct,
    no_expected_payout,
    (no_expected_payout - 100.0)::double as no_expected_profit,
    (no_expected_payout - 100.0)::double as no_roi_pct,
    horizon_days::varchar || '|' || bin_id::varchar as grain_key
from agg
where market_count > 0
