select 'snapshot' as model_name, market_id, brier_score as value
from {{ ref('int_market_horizon_snapshots') }}
where brier_score is null or brier_score < 0 or brier_score > 1

union all

select 'explorer', market_id, brier_score_7d
from {{ ref('mart_market_explorer') }}
where brier_score_7d is not null
    and (brier_score_7d < 0 or brier_score_7d > 1)

union all

select 'scorecard', category, mean_brier_score
from {{ ref('mart_category_scorecard') }}
where mean_brier_score is null
    or mean_brier_score < 0
    or mean_brier_score > 1
