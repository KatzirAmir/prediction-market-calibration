{{ config(
    materialized='external',
    format='parquet',
    location='../frontend/public/data/mart_market_explorer.parquet',
    options={'compression': 'snappy'}
) }}

with horizon as (
    select
        market_id,
        max(case when horizon_days = 1 then implied_prob end) as odds_1d,
        max(case when horizon_days = 7 then implied_prob end) as odds_7d,
        max(case when horizon_days = 30 then implied_prob end) as odds_30d,
        max(case when horizon_days = 1 then brier_score end) as brier_score_1d,
        max(case when horizon_days = 7 then brier_score end) as brier_score_7d,
        max(case when horizon_days = 30 then brier_score end) as brier_score_30d
    from {{ ref('int_market_horizon_snapshots') }}
    group by 1
),
bounds as (
    select
        market_id,
        min(implied_prob) as min_yes_price,
        max(implied_prob) as max_yes_price
    from {{ ref('stg_price_history') }}
    group by 1
)

select
    m.market_id,
    m.question,
    m.category,
    m.event_slug,
    m.volume_usd,
    m.volume_tier,
    m.resolved_outcome,
    m.polymarket_url,
    m.closed_at,
    m.lifespan_days,
    b.min_yes_price,
    b.max_yes_price,
    h.odds_1d,
    h.odds_7d,
    h.odds_30d,
    h.brier_score_1d,
    h.brier_score_7d,
    h.brier_score_30d
from {{ ref('stg_markets') }} m
left join horizon h
    on m.market_id = h.market_id
left join bounds b
    on m.market_id = b.market_id
