with horizons as (
    select * from (values (1), (3), (7), (14), (30)) as t(horizon_days)
),
markets as (
    select * from {{ ref('stg_markets') }}
),
bounds as (
    select
        market_id,
        min(implied_prob) as min_yes_price,
        max(implied_prob) as max_yes_price
    from {{ ref('stg_price_history') }}
    group by 1
),
targets as (
    select
        m.market_id,
        m.question,
        m.slug,
        m.event_slug,
        m.category,
        m.volume_usd,
        m.volume_tier,
        m.created_at,
        m.closed_at,
        m.resolved_outcome,
        m.lifespan_days,
        m.polymarket_url,
        h.horizon_days,
        m.closed_at - (h.horizon_days * interval 1 day) as asof_ts,
        b.min_yes_price,
        b.max_yes_price
    from markets m
    cross join horizons h
    inner join bounds b
        on m.market_id = b.market_id
),
snapped as (
    select
        t.market_id,
        t.question,
        t.slug,
        t.event_slug,
        t.category,
        t.volume_usd,
        t.volume_tier,
        t.created_at,
        t.closed_at,
        t.resolved_outcome,
        t.lifespan_days,
        t.polymarket_url,
        t.horizon_days,
        t.asof_ts,
        t.min_yes_price,
        t.max_yes_price,
        p.implied_prob,
        p.price_ts as snapshot_ts
    from targets t
    asof join {{ ref('stg_price_history') }} p
        on t.market_id = p.market_id
        and t.asof_ts >= p.price_ts
)

select
    market_id,
    question,
    slug,
    event_slug,
    category,
    volume_usd,
    volume_tier,
    created_at,
    closed_at,
    resolved_outcome,
    lifespan_days,
    polymarket_url,
    horizon_days,
    asof_ts,
    snapshot_ts,
    min_yes_price,
    max_yes_price,
    implied_prob,
    least(1.0, greatest(0.0, {{ brier_score('implied_prob', 'resolved_outcome') }})) as brier_score,
    -(
        resolved_outcome * ln(least(1 - 1e-6, greatest(1e-6, implied_prob)))
        + (1 - resolved_outcome) * ln(least(1 - 1e-6, greatest(1e-6, 1 - implied_prob)))
    ) as log_loss
from snapped
where implied_prob is not null
