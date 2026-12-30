// What one costs in every city as price tags on a line: the cheaper, the lower a tag hangs. The dark tag
// at the end is the best buy order, what selling one straight away brings.
import type { CSSProperties } from "react";
import { ageLabel, freshness, type Best, type MarketQuote } from "../core/quotes";
import { MARKET_COLOR } from "./badges";
import { silver } from "./format";
import "./priceLine.css";

export function PriceLine({ quotes, cheapest, bestSell, now, loading }: { quotes: MarketQuote[]; cheapest: Best; bestSell: Best; now: number; loading: boolean }) {
  const tags = quotes.flatMap(({ market, sell }) => (sell ? [{ market, ...sell }] : [])).sort((a, b) => a.price - b.price);
  if (!tags.length && !bestSell) return loading ? <div className="pl" aria-hidden="true" /> : null;
  // one dreamer's price must not push all others to the bottom: the scale ends at twice the cheapest
  const prices = [...tags.map((tag) => tag.price), ...(bestSell ? [bestSell.price] : [])];
  const low = Math.min(...prices);
  const span = Math.min(Math.max(...prices), 2 * (cheapest?.price ?? low)) - low || 1;
  const hang = (price: number) => ({ "--string": `${Math.round(12 + (1 - Math.min(1, (price - low) / span)) * 62)}px` });
  const above = (price: number) => (!cheapest ? "to buy" : price > 10 * cheapest.price ? "far too much" : `${price < cheapest.price ? "" : "+"}${Math.round((price / cheapest.price - 1) * 100)}%`);
  return (
    <section className="pl" aria-label="Prices on a line, cheapest first">
      <ul>
        {tags.map(({ market, price, seenAt }) => {
          const best = cheapest?.market === market;
          return (
            <li key={market} className={`${best ? "is-best" : ""}${freshness(seenAt, now) === "stale" ? " is-stale" : ""}`} style={{ ...hang(price), "--market": MARKET_COLOR[market] } as CSSProperties}>
              <span>
                <b>{market}</b>
                <strong>{silver(price)}</strong>
                <small>{best ? "cheapest" : above(price)} · {ageLabel(seenAt, now)}</small>
              </span>
            </li>
          );
        })}
        {bestSell ? (
          <li className="is-sell" style={{ ...hang(bestSell.price), "--market": MARKET_COLOR[bestSell.market] } as CSSProperties}>
            <span>
              <b>{bestSell.market}</b>
              <strong>{silver(bestSell.price)}</strong>
              <small>pays at once · {ageLabel(bestSell.seenAt, now)}</small>
            </span>
          </li>
        ) : null}
      </ul>
    </section>
  );
}
