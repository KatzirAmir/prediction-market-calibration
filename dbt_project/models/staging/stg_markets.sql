with source as (
    select * from {{ source('raw', 'raw_markets') }}
),
deduped as (
    select * exclude (rn)
    from (
        select
            *,
            row_number() over (
                partition by market_id
                order by volume_usd desc, closed_at desc
            ) as rn
        from source
    )
    where rn = 1
),
tagged as (
    select
        *,
        ' ' || replace(
            lower(coalesce(tags_text, '') || ' ' || coalesce(category, '')),
            '-',
            ' '
        ) || ' ' as tag_blob
    from deduped
),
matched as (
    select
        t.market_id,
        m.editorial_category,
        row_number() over (
            partition by t.market_id
            order by m.priority asc, length(m.keyword) desc
        ) as rn
    from tagged t
    inner join {{ ref('category_mapping') }} m
        on position(
            ' ' || replace(lower(m.keyword), '-', ' ') || ' '
            in t.tag_blob
        ) > 0
)

select
    t.market_id,
    t.question,
    t.slug,
    t.event_slug,
    coalesce(m.editorial_category, 'Pop Culture & Other') as category,
    t.category as category_raw,
    t.tags_text,
    t.volume_usd::double as volume_usd,
    t.created_at,
    t.closed_at,
    t.resolved_outcome::integer as resolved_outcome,
    t.yes_token_id,
    t.polymarket_url,
    date_diff('day', t.created_at, t.closed_at) as lifespan_days,
    case
        when t.volume_usd >= 1000000 then '$1M+'
        when t.volume_usd >= 100000 then '$100k-$1M'
        else '$10k-$100k'
    end as volume_tier
from tagged t
left join matched m
    on t.market_id = m.market_id
    and m.rn = 1
