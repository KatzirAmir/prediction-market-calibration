select market_id, 'resolved_outcome ' || cast(resolved_outcome as varchar) as detail
from {{ ref('stg_markets') }}
where resolved_outcome not in (0, 1)

union all

select
    'horizon-' || cast(h.horizon_days as varchar) as market_id,
    'missing All Categories calibration rows' as detail
from (select * from (values (1), (3), (7), (14), (30)) as v(horizon_days)) h
left join (
    select horizon_days, count(*) as n
    from {{ ref('mart_calibration_bins') }}
    where category_filter = 'All Categories'
    group by 1
) b
    on h.horizon_days = b.horizon_days
where coalesce(b.n, 0) = 0
