// Where to sell what is stored: the city that pays the most for each thing, with as few trips as wanted.
import { SETUP_FEE, taxRate } from "./market.js";
import { itemCity } from "./places.js";

/** What a sell order at this price leaves after tax and fee. */
export const afterTax = (p) => p * (1 - taxRate() - SETUP_FEE);

/** Every choice of `k` of these cities. */
const choose = (list, k) => (!k ? [[]] : list.flatMap((x, i) => choose(list.slice(i + 1), k - 1).map((rest) => [x, ...rest])));

/**
 * Where to bring these items ({ id, n, ... }). `skip`: cities the player leaves out; `max`: at most so many cities.
 * { v: after tax, cities: [{ city, v, items: [{ ...x, each, v }] }] (the best first), rest: items nobody sells there }
 */
export function sellPlan(items, { skip = [], max = Infinity } = {}) {
  const priced = items.map((x) => ({ x, pays: new Map(itemCity(x.id).filter(([city]) => !skip.includes(city))) }));
  const all = [...new Set(priced.flatMap(({ pays }) => [...pays.keys()]))];
  const best = (pays, cities) => cities.reduce((a, city) => ((pays.get(city) ?? 0) > (pays.get(a) ?? 0) ? city : a), null);
  let cities = all;
  if (max < all.length) {
    const worth = (set) => priced.reduce((sum, { x, pays }) => sum + x.n * (pays.get(best(pays, set)) ?? 0), 0);
    cities = choose(all, max).reduce((a, set) => (a && a.v >= worth(set) ? a : { set, v: worth(set) }), null).set;
  }
  const out = new Map();
  const rest = [];
  for (const { x, pays } of priced) {
    const city = best(pays, cities);
    if (!city) {
      rest.push(x);
      continue;
    }
    const each = afterTax(pays.get(city));
    if (!out.has(city)) out.set(city, { city, v: 0, items: [] });
    out.get(city).items.push({ ...x, each, v: each * x.n });
    out.get(city).v += each * x.n;
  }
  const list = [...out.values()].sort((a, b) => b.v - a.v);
  for (const c of list) c.items.sort((a, b) => b.v - a.v);
  return { v: list.reduce((sum, c) => sum + c.v, 0), cities: list, rest };
}
