select 'stg_price_history' as model_name, market_id, implied_prob as value
from {{ ref('stg_price_history') }}
where implied_prob < 0 or implied_prob > 1

union all

select 'int_market_horizon_snapshots', market_id, implied_prob
from {{ ref('int_market_horizon_snapshots') }}
where implied_prob < 0 or implied_prob > 1

union all

select 'mart_calibration_bins', category_filter, avg_implied_prob
from {{ ref('mart_calibration_bins') }}
where avg_implied_prob < 0
    or avg_implied_prob > 1
    or actual_win_rate < 0
    or actual_win_rate > 1
    or wilson_ci_lower < 0
    or wilson_ci_upper > 1
    or wilson_ci_lower > wilson_ci_upper
