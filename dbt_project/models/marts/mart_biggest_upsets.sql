{{ config(
    materialized='external',
    format='parquet',
    location='../frontend/public/data/mart_biggest_upsets.parquet',
    options={'compression': 'snappy'}
) }}

with bounds as (
    select
        market_id,
        min(implied_prob) as min_yes_price,
        max(implied_prob) as max_yes_price
    from {{ ref('stg_price_history') }}
    group by 1
),
candidates as (
    select
        m.market_id,
        m.question,
        m.slug,
        m.event_slug,
        m.category,
        m.volume_usd,
        m.volume_tier,
        m.resolved_outcome,
        m.polymarket_url,
        m.closed_at,
        b.min_yes_price,
        b.max_yes_price,
        case
            when m.resolved_outcome = 1 then b.min_yes_price
            else 1.0 - b.max_yes_price
        end as winning_side_low
    from {{ ref('stg_markets') }} m
    inner join bounds b
        on m.market_id = b.market_id
    where (m.resolved_outcome = 1 and b.min_yes_price < 0.15)
        or (m.resolved_outcome = 0 and b.max_yes_price > 0.85)
),
ranked as (
    select
        *,
        row_number() over (order by volume_usd desc, market_id) as upset_rank
    from candidates
),
upsets as (
    select * from ranked where upset_rank <= 60
),
numbered as (
    select
        p.market_id,
        p.price_ts,
        p.implied_prob,
        row_number() over (partition by p.market_id order by p.price_ts) as rn,
        count(*) over (partition by p.market_id) as n_points
    from {{ ref('stg_price_history') }} p
    inner join upsets u
        on p.market_id = u.market_id
),
sampled as (
    select n.market_id, n.price_ts, n.implied_prob
    from numbered n
    inner join upsets u
        on n.market_id = u.market_id
    where n.rn = 1
        or n.rn = n.n_points
        or n.rn % greatest(cast(ceil(n.n_points / 80.0) as integer), 1) = 0
        or abs(n.implied_prob - u.min_yes_price) < 1e-12
        or abs(n.implied_prob - u.max_yes_price) < 1e-12
)

select
    u.market_id,
    u.question,
    u.slug,
    u.event_slug,
    u.category,
    u.volume_usd,
    u.volume_tier,
    u.resolved_outcome,
    u.polymarket_url,
    u.closed_at,
    u.min_yes_price,
    u.max_yes_price,
    u.winning_side_low,
    u.upset_rank,
    s.price_ts,
    s.implied_prob as trajectory_prob,
    u.market_id || '|' || cast(epoch(s.price_ts) * 1000 as bigint)::varchar as grain_key
from upsets u
inner join sampled s
    on u.market_id = s.market_id
qualify row_number() over (
    partition by u.market_id, s.price_ts
    order by s.implied_prob
) = 1
