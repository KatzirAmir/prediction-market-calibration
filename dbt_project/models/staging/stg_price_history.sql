with prices as (
    select * from {{ source('raw', 'raw_price_history') }}
),
markets as (
    select market_id, closed_at
    from {{ ref('stg_markets') }}
),
joined as (
    select
        p.market_id,
        p.price_ts,
        least(1.0, greatest(0.0, p.implied_prob::double)) as implied_prob
    from prices p
    inner join markets m
        on p.market_id = m.market_id
    where p.price_ts < m.closed_at
),
deduped as (
    select * exclude (rn)
    from (
        select
            *,
            row_number() over (
                partition by market_id, price_ts
                order by implied_prob
            ) as rn
        from joined
    )
    where rn = 1
)

select * from deduped
