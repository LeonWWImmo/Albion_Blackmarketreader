// What to buy on one trip: the most profit for the silver and the free slots a player has. No React here
// (plan.test.ts).
import type { Flip } from "../core/flips";

/** Materials, food, potions, runes and the like lie on one slot in stacks; gear takes a slot a piece. */
const GEAR = /^T\d_(2H|MAIN|OFF|HEAD|ARMOR|SHOES|BAG|CAPE|CAPEITEM|BACKPACK)(_|@|$)/;
export const STACK = 999;
export const perSlot = (id: string) => (GEAR.test(id) ? 1 : STACK);

export type Load = { flip: Flip; count: number };
export type Trip = { loads: Load[]; cost: number; gain: number; pieces: number; slots: number };

/** A trip's sums from what is on it. */
function sum(loads: Load[]): Trip {
  return {
    loads: loads.sort((a, b) => b.count * b.flip.profit - a.count * a.flip.profit),
    cost: loads.reduce((all, { flip, count }) => all + flip.buy * count, 0),
    gain: loads.reduce((all, { flip, count }) => all + flip.profit * count, 0),
    pieces: loads.reduce((all, { count }) => all + count, 0),
    slots: loads.reduce((all, { flip, count }) => all + Math.ceil(count / perSlot(flip.id)), 0)
  };
}

/**
 * The best load: each item once, from where it earns the most, at most `share` of what its market sells a
 * day (at least one piece). Prices that are probably not real stay at home. Silver and slots are both
 * scarce, so a flip counts by its profit minus a rent for the silver it ties up; the rent is found so that
 * the silver just suffices, then what is left over is spent on swaps for better pieces.
 */
export function planTrip(flips: readonly Flip[], silver: number, slots: number, share: number): Trip {
  const best = new Map<string, Flip>();
  for (const flip of flips) {
    if (flip.suspect || flip.profit <= 0 || flip.buy > silver) continue;
    const known = best.get(flip.id);
    if (!known || flip.profit > known.profit) best.set(flip.id, flip);
  }
  const all = [...best.values()];
  const most = (flip: Flip) => Math.max(1, Math.floor((flip.pieces ?? flip.sold ?? 0) * share));

  const take = (rent: number) => {
    const worth = (flip: Flip) => (flip.profit - rent * flip.buy) * perSlot(flip.id);
    const loads: Load[] = [];
    let free = slots;
    let cost = 0;
    for (const flip of [...all].sort((a, b) => worth(b) - worth(a))) {
      if (free <= 0 || worth(flip) <= 0) break;
      const count = Math.min(most(flip), free * perSlot(flip.id));
      loads.push({ flip, count });
      free -= Math.ceil(count / perSlot(flip.id));
      cost += count * flip.buy;
    }
    return { loads, cost };
  };
  let load = take(0);
  if (load.cost > silver) {
    let [low, high] = [0, 50];
    for (let i = 0; i < 40; i += 1) {
      const middle = (low + high) / 2;
      if (take(middle).cost > silver) low = middle;
      else high = middle;
    }
    load = take(high);
  }

  const on = new Map(load.loads.map((one) => [one.flip.id, one]));
  let left = silver - load.cost;
  let free = slots - load.loads.reduce((used, { flip, count }) => used + Math.ceil(count / perSlot(flip.id)), 0);
  // silver and slots left over: more pieces that still fit
  for (const flip of [...all].sort((a, b) => b.profit - a.profit)) {
    if (free <= 0) break;
    if (on.has(flip.id) || flip.buy > left) continue;
    const count = Math.min(most(flip), free * perSlot(flip.id), Math.floor(left / flip.buy));
    on.set(flip.id, { flip, count });
    left -= count * flip.buy;
    free -= Math.ceil(count / perSlot(flip.id));
  }
  // no slot left but silver: the weakest pieces give way to better ones
  const gear = all.filter((flip) => perSlot(flip.id) === 1);
  for (let i = 0; i < 400; i += 1) {
    const weakest = [...on.values()].filter(({ flip, count }) => count > 0 && perSlot(flip.id) === 1).sort((a, b) => a.flip.profit - b.flip.profit).slice(0, 3);
    let swap: { out: Load; flip: Flip; gain: number } | null = null;
    for (const out of weakest)
      for (const flip of gear) {
        const gain = flip.profit - out.flip.profit;
        if (gain > (swap?.gain ?? 0) && flip.buy - out.flip.buy <= left && (on.get(flip.id)?.count ?? 0) < most(flip)) swap = { out, flip, gain };
      }
    if (!swap) break;
    swap.out.count -= 1;
    left -= swap.flip.buy - swap.out.flip.buy;
    const known = on.get(swap.flip.id);
    if (known) known.count += 1;
    else on.set(swap.flip.id, { flip: swap.flip, count: 1 });
  }
  return sum([...on.values()].filter(({ count }) => count > 0));
}
