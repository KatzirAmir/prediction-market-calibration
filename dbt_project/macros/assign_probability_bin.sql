{% macro assign_probability_bin(prob_col) %}
{%- set bins = [
    (0.00, 0.02, '0-2%', 0.01, 1),
    (0.02, 0.05, '2-5%', 0.035, 2),
    (0.05, 0.10, '5-10%', 0.075, 3),
    (0.10, 0.20, '10-20%', 0.15, 4),
    (0.20, 0.30, '20-30%', 0.25, 5),
    (0.30, 0.40, '30-40%', 0.35, 6),
    (0.40, 0.50, '40-50%', 0.45, 7),
    (0.50, 0.60, '50-60%', 0.55, 8),
    (0.60, 0.70, '60-70%', 0.65, 9),
    (0.70, 0.80, '70-80%', 0.75, 10),
    (0.80, 0.90, '80-90%', 0.85, 11),
    (0.90, 0.95, '90-95%', 0.925, 12),
    (0.95, 0.98, '95-98%', 0.965, 13),
    (0.98, 1.0000001, '98-100%', 0.99, 14)
] -%}
case
    {%- for low, high, label, mid, sort in bins %}
    when {{ prob_col }} >= {{ low }} and {{ prob_col }} < {{ high }} then {{ sort }}
    {%- endfor %}
    else 14
end as bin_id,
case
    {%- for low, high, label, mid, sort in bins %}
    when {{ prob_col }} >= {{ low }} and {{ prob_col }} < {{ high }} then '{{ label }}'
    {%- endfor %}
    else '98-100%'
end as bin_label,
case
    {%- for low, high, label, mid, sort in bins %}
    when {{ prob_col }} >= {{ low }} and {{ prob_col }} < {{ high }} then {{ mid }}
    {%- endfor %}
    else 0.99
end as bin_midpoint,
case
    {%- for low, high, label, mid, sort in bins %}
    when {{ prob_col }} >= {{ low }} and {{ prob_col }} < {{ high }} then {{ low }}
    {%- endfor %}
    else 0.98
end as bin_low,
case
    {%- for low, high, label, mid, sort in bins %}
    when {{ prob_col }} >= {{ low }} and {{ prob_col }} < {{ high }} then {{ high if high <= 1 else 1.0 }}
    {%- endfor %}
    else 1.0
end as bin_high,
case
    {%- for low, high, label, mid, sort in bins %}
    when {{ prob_col }} >= {{ low }} and {{ prob_col }} < {{ high }} then {{ sort }}
    {%- endfor %}
    else 14
end as bin_sort
{% endmacro %}
