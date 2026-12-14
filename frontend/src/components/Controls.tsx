import { CATEGORIES, HORIZONS, type CategoryFilter, type Horizon, type Weighting } from "../types";

export function HorizonToggle({
  value,
  onChange,
}: {
  value: Horizon;
  onChange: (horizon: Horizon) => void;
}) {
  return (
    <div className="flex flex-wrap gap-x-5" role="group" aria-label="Days before resolution">
      {HORIZONS.map((horizon) => (
        <button
          key={horizon}
          type="button"
          aria-pressed={value === horizon}
          onClick={() => onChange(horizon)}
          className={`border-b-2 pb-1 font-sans text-sm ${
            value === horizon ? "border-ink text-ink" : "border-transparent text-slate hover:text-ink"
          }`}
        >
          {horizon}d
        </button>
      ))}
    </div>
  );
}

export function CategoryToggle({
  value,
  onChange,
}: {
  value: CategoryFilter;
  onChange: (category: CategoryFilter) => void;
}) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-2" role="group" aria-label="Category">
      {CATEGORIES.map((category) => (
        <button
          key={category}
          type="button"
          aria-pressed={value === category}
          onClick={() => onChange(category)}
          className={`font-sans text-sm ${value === category ? "text-ink underline decoration-ink underline-offset-4" : "text-slate hover:text-ink"}`}
        >
          {category === "All Categories" ? "All" : category}
        </button>
      ))}
    </div>
  );
}

export function WeightToggle({
  value,
  onChange,
}: {
  value: Weighting;
  onChange: (weight: Weighting) => void;
}) {
  const options: { id: Weighting; label: string }[] = [
    { id: "equal", label: "Equal-weighted" },
    { id: "volume", label: "Volume-weighted" },
  ];
  return (
    <div className="flex gap-x-4" role="group" aria-label="Weighting">
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          aria-pressed={value === option.id}
          onClick={() => onChange(option.id)}
          className={`font-sans text-sm ${value === option.id ? "text-ink" : "text-slate hover:text-ink"}`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
