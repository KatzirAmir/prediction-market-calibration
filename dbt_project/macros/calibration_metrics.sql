{% macro brier_score(prob_col, outcome_col) %}
power({{ prob_col }} - {{ outcome_col }}, 2)
{% endmacro %}

{% macro wilson_ci_lower(successes, n) %}
greatest(
    0.0,
    least(
        1.0,
        (
            (({{ successes }})::double / ({{ n }})::double)
            + (1.96 * 1.96) / (2.0 * ({{ n }})::double)
            - 1.96 * sqrt(
                (({{ successes }})::double / ({{ n }})::double)
                * (1.0 - (({{ successes }})::double / ({{ n }})::double))
                / ({{ n }})::double
                + (1.96 * 1.96) / (4.0 * ({{ n }})::double * ({{ n }})::double)
            )
        ) / (1.0 + (1.96 * 1.96) / ({{ n }})::double)
    )
)
{% endmacro %}

{% macro wilson_ci_upper(successes, n) %}
greatest(
    0.0,
    least(
        1.0,
        (
            (({{ successes }})::double / ({{ n }})::double)
            + (1.96 * 1.96) / (2.0 * ({{ n }})::double)
            + 1.96 * sqrt(
                (({{ successes }})::double / ({{ n }})::double)
                * (1.0 - (({{ successes }})::double / ({{ n }})::double))
                / ({{ n }})::double
                + (1.96 * 1.96) / (4.0 * ({{ n }})::double * ({{ n }})::double)
            )
        ) / (1.0 + (1.96 * 1.96) / ({{ n }})::double)
    )
)
{% endmacro %}
