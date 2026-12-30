// An opened deal on the scales, over the whole window: what it costs against what it brings after tax, with
// the price you see in the game, how many you take, what the other cities ask, and every fact and way on of
// the deal's details. The deals of the list stand beside it, so a player can go through them one by one.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import type { RegionId } from "@shared/region/regions";
import { Count, crestImage, CutOut, type Bought, type useBought } from "@shared/looks/kit";
import { DealDetail } from "../CityBoard";
import { parseAmount, short, silver, type Deal } from "../deals";
import { PriceTape } from "./PriceTape";
import { Scales } from "./Scales";
import "./stage.css";

type StageProps = {
  deal: Deal;
  /** the list it was opened from, in order */
  deals: Deal[];
  every: Deal[];
  region: RegionId;
  span: string;
  bought: Bought;
  mark: ReturnType<typeof useBought>["mark"];
  onOpen: (deal: Deal | null) => void;
  onToast: (text: string) => void;
};

const TAX_KEY = "bmr-flip-tax";
export const readTax = () => {
  try {
    return localStorage.getItem(TAX_KEY) === "8" ? 8 : 4;
  } catch {
    return 4;
  }
};

/** A sum a player can type over. */
function Sum({ label, value, onValue }: { label: string; value: number; onValue: (value: number) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <label className="sg-sum">
      <span>{label}</span>
      <input
        inputMode="decimal"
        autoComplete="off"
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
    </label>
  );
}

export function DealStage({ deal, deals, every, region, span, bought, mark, onOpen, onToast }: StageProps) {
  const [tax, setTax] = useState(readTax);
  const [price, setPrice] = useState(deal.buy);
  const [pays, setPays] = useState(deal.sell);
  const [count, setCount] = useState(1);
  const [shown, setShown] = useState(60);
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  // another deal, or new prices for this one: start from its own again
  useEffect(() => {
    setPrice(deal.buy);
    setPays(deal.sell);
  }, [deal.key, deal.buy, deal.sell]);
  useEffect(() => setCount(1), [deal.key]);

  const place = deals.findIndex((one) => one.key === deal.key);
  const go = (by: number) => {
    const next = deals[(place + by + deals.length) % deals.length];
    if (next) onOpen(next);
  };
  const cities = useMemo(() => every.filter((one) => one.id === deal.id).sort((a, b) => a.buy - b.buy), [every, deal.id]);
  const dearest = Math.max(pays, price, ...cities.map((one) => one.buy));
  const brings = Math.floor(pays * (1 - tax / 100));
  const keep = (brings - price) * count;
  const changed = price !== deal.buy || pays !== deal.sell;

  // over the page: it does not scroll, the focus starts and stays here and goes back afterwards
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    root.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = overflow;
      before?.focus?.({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    list.current?.querySelector(".is-on")?.scrollIntoView({ block: "nearest" });
  }, [deal.key]);
  useEffect(() => setShown((now) => Math.max(now, place + 20)), [place]);

  const onKey = (event: KeyboardEvent) => {
    const typing = (event.target as HTMLElement).tagName === "INPUT";
    if (event.key === "Escape") onOpen(null);
    else if (!typing && event.key === "ArrowRight") go(1);
    else if (!typing && event.key === "ArrowLeft") go(-1);
    else if (event.key === "Tab") {
      const stops = [...(root.current?.querySelectorAll<HTMLElement>("a[href], button:not(:disabled), input, [tabindex='0']") ?? [])].filter((one) => one.offsetParent);
      const edge = event.shiftKey ? stops[0] : stops[stops.length - 1];
      if (document.activeElement !== edge && document.activeElement !== root.current) return;
      if (document.activeElement === root.current && !event.shiftKey) return;
      event.preventDefault();
      (event.shiftKey ? stops[stops.length - 1] : stops[0])?.focus();
    }
  };
  const pickTax = (next: number) => {
    setTax(next);
    try {
      localStorage.setItem(TAX_KEY, String(next));
    } catch {
      // private mode: it stays for this visit
    }
  };
  const isBought = deal.key in bought;

  return createPortal(
    <div className="sg" role="dialog" aria-modal="true" aria-label={`${deal.name} ${deal.level}`} tabIndex={-1} ref={root} onKeyDown={onKey}>
      <aside className="sg-list">
        <header>
          <h2>{silver(deals.length)} deals</h2>
          <p>Your filters and order. The arrow keys go through them.</p>
        </header>
        <div ref={list}>
          {deals.slice(0, shown).map((one) => (
            <button key={one.key} type="button" className={`${one.key === deal.key ? "is-on" : ""}${one.key in bought ? " is-bought" : ""}`} onClick={() => onOpen(one)}>
              <CutOut id={one.id} />
              <span>
                <b>{one.name} {one.level}</b>
                <small>{one.suspect ? "Check price" : one.city}</small>
              </span>
              <em>+{short(one.gain)}</em>
            </button>
          ))}
          {deals.length > shown ? <button type="button" className="sg-list-more" onClick={() => setShown(shown + 100)}>Show more</button> : null}
        </div>
      </aside>

      <section className="sg-main">
        <div className="sg-title">
          <h1>{deal.name} <span>{deal.level}</span></h1>
          <p><img src={crestImage(deal.city)} alt="" />{deal.city} to the Black Market</p>
        </div>
        <div className={`sg-keep${keep < 0 ? " is-bad" : ""}`} aria-live="polite">
          <strong><Count value={keep} format={(value) => `${value < 0 ? "−" : "+"}${silver(Math.abs(value))}`} /></strong>
          <p>{keep < 0 ? <>you lose. Pay <b>{silver(brings)}</b> at most</> : <>you keep after tax. Worth it up to <b>{silver(brings)}</b></>}</p>
        </div>
        <Scales id={deal.id} cost={price} brings={brings} />
        <div className="sg-controls">
          <div className="sg-prices">
            <Sum label={`Price you see in ${deal.city}`} value={price} onValue={setPrice} />
            <Sum label="Black Market pays" value={pays} onValue={setPays} />
            {changed ? <button type="button" className="sg-undo" onClick={() => { setPrice(deal.buy); setPays(deal.sell); }}>Undo</button> : null}
          </div>
          <PriceTape price={price} limit={brings} around={deal.sell} onPrice={setPrice} />
          <div className="sg-count" role="group" aria-label="Pieces">
            <button type="button" aria-label="One less" disabled={count < 2} onClick={() => setCount(count - 1)}>−</button>
            <b>{count}<small>{count === 1 ? "piece" : "pieces"}</small></b>
            <button type="button" aria-label="One more" onClick={() => setCount(count + 1)}>+</button>
          </div>
          <div className="sg-tax" role="group" aria-label="Sales tax">
            <button type="button" className={tax === 4 ? "is-on" : ""} aria-pressed={tax === 4} onClick={() => pickTax(4)}>Albion Premium, 4% tax</button>
            <button type="button" className={tax === 8 ? "is-on" : ""} aria-pressed={tax === 8} onClick={() => pickTax(8)}>No Premium, 8% tax</button>
          </div>
        </div>
      </section>

      <aside className="sg-side">
        <div className="sg-go">
          <button type="button" className={isBought ? "is-on" : ""} onClick={() => mark(deal.key, isBought ? null : { cost: price * count, gain: keep })}>{isBought ? "Bought" : "Mark as bought"}</button>
          {deals.length > 1 ? (
            <>
              <button type="button" aria-label="Previous deal" onClick={() => go(-1)}><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" /></svg></button>
              <button type="button" aria-label="Next deal" onClick={() => go(1)}><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7" /></svg></button>
            </>
          ) : null}
          <button type="button" aria-label="Close" onClick={() => onOpen(null)}><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
        </div>
        <h2>Where to buy it</h2>
        <div className="sg-cities">
          {cities.map((one) => (
            <button key={one.key} type="button" data-city={one.city} className={one.key === deal.key ? "is-on" : ""} aria-pressed={one.key === deal.key} onClick={() => onOpen(one)} style={{ "--part": `${(one.buy / dearest) * 100}%` } as CSSProperties}>
              <span>{one.city}</span>
              <i />
              <b data-src={one.from?.buy}>{silver(one.buy)}</b>
            </button>
          ))}
          <div style={{ "--part": `${(pays / dearest) * 100}%` } as CSSProperties}>
            <span>Black Market</span>
            <i />
            <b data-src={deal.from?.sell}>{silver(pays)}</b>
          </div>
        </div>
        <DealDetail deal={deal} region={region} span={span} onToast={onToast} />
      </aside>
    </div>,
    document.body
  );
}
