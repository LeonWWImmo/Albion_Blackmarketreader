// Everything about one deal beside the list: what it brings, a calculator with the price you see in the game
// (tax, pieces, up to which price it is worth it), what the other cities ask, and the ways on from here.
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import type { RegionId } from "@shared/region/regions";
import { InfoTip } from "@shared/ui/InfoTip";
import { crestImage, CutOut } from "@shared/paper/kit";
import { seenAgo } from "./liveDeals";
import { dealIcon, parseAmount, percent, pieces, short, signed, silver, type Deal } from "./deals";
import "@shared/paper/side.css";
import "./dealSide.css";

const TAX_KEY = "bmr-flip-tax";
const readTax = () => {
  try {
    return localStorage.getItem(TAX_KEY) === "8" ? 8 : 4;
  } catch {
    return 4;
  }
};

/** A price a player can type over. */
function Price({ label, tip, value, seen, source, onValue }: { label: string; tip: string; value: number; seen?: number | null; source?: string; onValue: (value: number) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <div className="ds-price">
      <span>{label}<InfoTip label={`About ${label}`}>{tip}</InfoTip></span>
      <input
        inputMode="decimal"
        autoComplete="off"
        aria-label={label}
        value={typed ?? silver(value)}
        onFocus={(event) => event.target.select()}
        onChange={(event) => {
          setTyped(event.target.value);
          const next = parseAmount(event.target.value);
          if (next && next > 0) onValue(Math.round(next));
        }}
        onBlur={() => setTyped(null)}
        onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
      />
      <small data-src={source}>{seen ? seenAgo(seen) : ""}</small>
    </div>
  );
}

type DealSideProps = {
  deal: Deal;
  /** every deal of the server, also what the filters hide: other cities' prices of the same item */
  every: Deal[];
  region: RegionId;
  /** the days the daily prices are the average of: "14d" */
  span: string;
  bought: boolean;
  onBought: (entry: { cost: number; gain: number } | null) => void;
  /** the same item in another city */
  onDeal: (deal: Deal) => void;
  onToast: (text: string) => void;
  sheet?: boolean;
};

export function DealSide({ deal, every, region, span, bought, onBought, onDeal, onToast, sheet }: DealSideProps) {
  const [tax, setTax] = useState(readTax);
  const [price, setPrice] = useState(deal.buy);
  const [pays, setPays] = useState(deal.sell);
  const [count, setCount] = useState(1);
  // another deal, or new prices for this one: start from its own again
  useEffect(() => {
    setPrice(deal.buy);
    setPays(deal.sell);
  }, [deal.key, deal.buy, deal.sell]);
  useEffect(() => setCount(1), [deal.key]);

  const cities = useMemo(() => every.filter((one) => one.id === deal.id).sort((a, b) => a.buy - b.buy), [every, deal.id]);
  const brings = Math.floor(pays * (1 - tax / 100));
  const keep = (brings - price) * count;
  const dearest = Math.max(brings, price, ...cities.map((one) => one.buy));
  const days = parseInt(span, 10) || 14;
  const { from } = deal;
  const craft = new URLSearchParams({ item: deal.id.split("@")[0].replace(/^T\d+_/, ""), tier: deal.tier.slice(1), enchant: String(deal.enchant), sell: "bm", region });

  const pickTax = (next: number) => {
    setTax(next);
    try {
      localStorage.setItem(TAX_KEY, String(next));
    } catch {
      // private mode: it stays for this visit
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(deal.fullName);
      onToast("Name copied");
    } catch {
      onToast("Copying is blocked in this browser");
    }
  };

  return (
    <aside tabIndex={-1} className={`pp-side ds${sheet ? " is-sheet" : ""}`} data-city={deal.city} aria-label={`${deal.name} ${deal.level}`}>
      <p className="ds-where"><img src={crestImage(deal.city)} alt="" />Buy in {deal.city}<b>{deal.level}</b></p>
      <div className="ds-head">
        <h2>{deal.name}</h2>
        <CutOut id={deal.id} spare={dealIcon(deal.id, true)} large eager />
      </div>
      {deal.suspect ? <p className="ds-warn">This profit looks unrealistic. The Black Market price is probably not real, check it in game before you buy.</p> : null}
      <p className="ds-gain">
        <strong>{signed(deal.gain)}</strong>
        <span>{percent(deal.percent)}</span>
      </p>
      <dl className="ds-facts">
        <div><dt>After {tax}% tax<InfoTip label="About the tax">The big number is the profit per item before the sales tax: 4% of the sale with Albion&rsquo;s own Premium, 8% without.</InfoTip></dt><dd>{signed(Math.floor(deal.sell * (1 - tax / 100)) - deal.buy)}</dd></div>
        <div><dt>Sold a day<InfoTip label="About sold a day">Pieces of this item the Black Market buys a day, on average, from all players together.</InfoTip></dt><dd>{pieces(deal.sold)}</dd></div>
        <div><dt>All of a day</dt><dd>{short(deal.gain * deal.sold)}</dd></div>
      </dl>

      <section className="ds-calc" aria-label="Calculator">
        <Price
          label={`Buy in ${deal.city}`}
          tip={from?.buy === "live" ? `The cheapest sell order in ${deal.city} when a player last looked at that market. Type the price you see in the game.` : `The average price in ${deal.city} over the last ${days} days. Look at the live price in the game before you buy and type it here.`}
          value={price}
          seen={from?.buyAt}
          source={from?.buy}
          onValue={setPrice}
        />
        <Price
          label="Black Market pays"
          tip={from?.sell === "live" ? "The Black Market's best buy order when a player last looked at it. Someone can be faster than you." : `What the Black Market paid on average over the last ${days} days. Its price moves all day.`}
          value={pays}
          seen={from?.sellAt}
          source={from?.sell}
          onValue={setPays}
        />
        <div className="ds-seg" role="group" aria-label="Sales tax">
          <button type="button" className={tax === 4 ? "is-on" : ""} aria-pressed={tax === 4} title="With Albion's own Premium" onClick={() => pickTax(4)}>4% tax</button>
          <button type="button" className={tax === 8 ? "is-on" : ""} aria-pressed={tax === 8} title="Without Albion's own Premium" onClick={() => pickTax(8)}>8% tax</button>
        </div>
        <div className="ds-count" role="group" aria-label="Pieces">
          <button type="button" aria-label="One less" disabled={count < 2} onClick={() => setCount(count - 1)}>−</button>
          <b>{count} {count === 1 ? "piece" : "pieces"}</b>
          <button type="button" aria-label="One more" onClick={() => setCount(count + 1)}>+</button>
        </div>
        <p aria-live="polite" className={keep < 0 ? "is-bad" : ""}>
          {keep < 0 ? "You lose " : "You keep "}<strong>{silver(Math.abs(keep))}</strong> after tax. Worth it up to <strong>{silver(brings)}</strong>
          {price !== deal.buy || pays !== deal.sell ? <button type="button" onClick={() => { setPrice(deal.buy); setPays(deal.sell); }}>Undo</button> : null}
        </p>
      </section>

      <section className="ds-cities" aria-label="Where to buy it">
        {cities.map((one) => (
          <button key={one.key} type="button" data-city={one.city} className={one.key === deal.key ? "is-on" : ""} aria-pressed={one.key === deal.key} style={{ "--part": `${(one.buy / dearest) * 100}%` } as CSSProperties} onClick={() => onDeal(one)}>
            <span>{one.city}</span><i /><b data-src={one.from?.buy}>{silver(one.buy)}</b>
          </button>
        ))}
        <div style={{ "--part": `${(brings / dearest) * 100}%` } as CSSProperties}><span>You get</span><i /><b>{silver(brings)}</b></div>
      </section>

      <button type="button" className="ds-buy" aria-pressed={bought} onClick={() => onBought(bought ? null : { cost: price * count, gain: keep })}>{bought ? "Bought, undo" : "Mark as bought"}</button>
      <p className="ds-ways">
        {/* fresh pages: this one has its own styles */}
        {deal.page ? <Link to={deal.page} reloadDocument>Check the price</Link> : null}
        <Link to={`/crafting-calculator?${craft}`} reloadDocument>Craft it instead</Link>
        <button type="button" onClick={() => void copy()}>Copy name</button>
      </p>
      <p className="ds-id">{deal.id}{from ? "" : `, average of ${days} days`}</p>
    </aside>
  );
}
