import type { GoldPoint } from "./goldStats";
import type { GoldHistory } from "./useGoldHistory";

/** The history as /api/aodp/gold?short=1 sends it (packGold in api/_lib/aodp.js): the first price, then the changes. */
export function unpackGold(body: unknown): GoldHistory | null {
  // the long form, from a cache or an older server
  if (Array.isArray((body as GoldHistory | null)?.points)) return body as GoldHistory;
  const packed = body as { region?: string; fetchedAt?: string; start?: number; steps?: number[]; gaps?: [number, number][] } | null;
  if (!packed || !Array.isArray(packed.steps) || !packed.steps.length || !Number.isFinite(packed.start)) return null;
  const gaps = new Map(packed.gaps);
  let at = packed.start as number;
  let price = 0;
  const points = packed.steps.map((step, i): GoldPoint => {
    if (i) at += gaps.get(i) ?? 3600;
    price += step;
    return [at, price];
  });
  return { region: packed.region, fetchedAt: packed.fetchedAt, points } as GoldHistory;
}
