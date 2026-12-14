import type { UpsetPoint } from "../types";

export interface PricePoint {
  ts: number;
  prob: number;
}

export interface UpsetGroup {
  market_id: string;
  question: string;
  category: string;
  volume_usd: number;
  resolved_outcome: number;
  polymarket_url: string;
  min_yes_price: number;
  max_yes_price: number;
  winning_side_low: number;
  upset_rank: number;
  points: PricePoint[];
  giveUpIndex: number;
}

export function asTime(value: string): number {
  const parsed = Date.parse(value);
  if (!Number.isNaN(parsed)) return parsed;
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return 0;
  if (numeric > 1e14) return numeric / 1000;
  if (numeric > 1e11) return numeric;
  return numeric * 1000;
}

export function groupUpsets(rows: UpsetPoint[]): UpsetGroup[] {
  const map = new Map<string, UpsetGroup>();
  for (const row of rows) {
    const ts = asTime(row.price_ts);
    if (!row.market_id || !Number.isFinite(row.trajectory_prob) || ts <= 0) continue;
    const point = { ts, prob: row.trajectory_prob };
    const existing = map.get(row.market_id);
    if (existing) {
      existing.points.push(point);
      continue;
    }
    map.set(row.market_id, {
      market_id: row.market_id,
      question: row.question,
      category: row.category,
      volume_usd: row.volume_usd,
      resolved_outcome: row.resolved_outcome,
      polymarket_url: row.polymarket_url,
      min_yes_price: row.min_yes_price,
      max_yes_price: row.max_yes_price,
      winning_side_low: row.winning_side_low,
      upset_rank: row.upset_rank,
      points: [point],
      giveUpIndex: 0,
    });
  }
  return [...map.values()]
    .map((group) => {
      const points = group.points.sort((a, b) => a.ts - b.ts);
      let giveUpIndex = 0;
      points.forEach((point, index) => {
        const better =
          group.resolved_outcome === 1
            ? point.prob < points[giveUpIndex].prob
            : point.prob > points[giveUpIndex].prob;
        if (better) giveUpIndex = index;
      });
      return { ...group, points, giveUpIndex };
    })
    .sort((a, b) => a.upset_rank - b.upset_rank);
}
