import { formatPct, formatSignedDollars, horizonLabel } from "./format";
import type { CalibrationBin, RoiRow, ScorecardRow, UpsetPoint } from "../types";

function sum(rows: number[]): number {
  return rows.reduce((total, value) => total + value, 0);
}

export function calibrationPunchline(bins: CalibrationBin[], horizon: number): { title: string; n: number } {
  const tail = bins.filter((bin) => bin.bin_high <= 0.100001);
  const n = sum(tail.map((bin) => bin.market_count));
  const when = horizonLabel(horizon);
  if (n > 0) {
    const actual = sum(tail.map((bin) => bin.actual_win_rate * bin.market_count)) / n;
    const implied = sum(tail.map((bin) => bin.avg_implied_prob * bin.market_count)) / n;
    const actualPct = formatPct(actual);
    const impliedPct = formatPct(implied);
    if (actual + 0.005 < implied) {
      return {
        title: `At ${when} out, longshots priced under 10% win only ${actualPct} of the time`,
        n,
      };
    }
    if (actual > implied + 0.005) {
      return {
        title: `At ${when} out, longshots priced under 10% win ${actualPct} of the time, against a ${impliedPct} price`,
        n,
      };
    }
    return {
      title: `At ${when} out, longshots priced under 10% win ${actualPct} of the time, close to the price`,
      n,
    };
  }
  const ranked = [...bins].filter((bin) => bin.market_count >= 5).sort(
    (a, b) => Math.abs(b.calibration_error) - Math.abs(a.calibration_error),
  );
  const worst = ranked[0];
  if (!worst) {
    return { title: `Not enough contracts at ${when} to judge the tails`, n: sum(bins.map((bin) => bin.market_count)) };
  }
  const direction = worst.calibration_error < 0 ? "less often than the price" : "more often than the price";
  return {
    title: `At ${when} out, the ${worst.bin_label} bin resolves Yes ${formatPct(worst.actual_win_rate)} of the time, ${direction}`,
    n: worst.market_count,
  };
}

export function scorecardPunchline(rows: ScorecardRow[], horizon: number): string {
  const ranked = [...rows].sort((a, b) => a.mean_brier_score - b.mean_brier_score);
  const best = ranked[0];
  const worst = ranked[ranked.length - 1];
  if (!best || !worst) return `No category has a ${horizonLabel(horizon)} price in this audit.`;
  if (best.category === worst.category) {
    return `${best.category} is the only category with a ${horizonLabel(horizon)} book, Brier ${best.mean_brier_score.toFixed(3)}.`;
  }
  return `${best.category} is the sharpest book at ${horizonLabel(horizon)}, with a Brier score of ${best.mean_brier_score.toFixed(3)}.`;
}

export function roiPunchline(rows: RoiRow[], horizon: number): { title: string; n: number } {
  const tail = rows.filter((row) => row.bin_high <= 0.100001);
  const n = sum(tail.map((row) => row.market_count));
  if (n === 0) {
    return { title: `No contracts priced under 10% at ${horizonLabel(horizon)}`, n: 0 };
  }
  const profit = sum(tail.map((row) => row.yes_expected_profit * row.market_count)) / n;
  const amount = formatSignedDollars(Math.abs(profit)).replace("+", "");
  if (profit < -1) {
    return {
      title: `A blind $100 Yes bet on contracts priced under 10% lost ${amount} at ${horizonLabel(horizon)}`,
      n,
    };
  }
  if (profit > 1) {
    return {
      title: `A blind $100 Yes bet on contracts priced under 10% returned ${amount} at ${horizonLabel(horizon)}`,
      n,
    };
  }
  return {
    title: `A blind $100 Yes bet on contracts priced under 10% broke about even at ${horizonLabel(horizon)}`,
    n,
  };
}

export function upsetPunchline(points: UpsetPoint[]): string {
  if (points.length === 0) {
    return "No contract in this audit saw the winning side trade under 15%.";
  }
  const top = points.reduce((best, point) => (point.upset_rank < best.upset_rank ? point : best));
  const question = top.question.length > 88 ? `${top.question.slice(0, 85)}…` : top.question;
  if (top.resolved_outcome === 1) {
    return `${question} traded as low as ${formatPct(top.min_yes_price)} before resolving Yes.`;
  }
  return `${question} peaked at ${formatPct(top.max_yes_price)} before resolving No.`;
}
