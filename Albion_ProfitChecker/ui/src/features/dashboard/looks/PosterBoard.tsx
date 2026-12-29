// Poster: one deal fills the window in its city's colour, the arrows (keys, swipe) turn to the next one.
// "Bought it" ticks it off and turns on; below, every deal as a small poster to jump to.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type TouchEvent } from "react";
import { Count, crestImage, CutOut, cutOut, useBox } from "@shared/looks/kit";
import { CITIES, percent, short, signed, silver, silverInPot, type City } from "../deals";
import type { ViewProps } from "./LookBoard";
import "./poster.css";

const COLOUR: Record<City, string> = { Lymhurst: "#6fa860", Martlock: "#4d8bc9", "Fort Sterling": "#b4c2cf", Thetford: "#a97fce", Bridgewatch: "#eea23f", Caerleon: "#db5145" };

/** One or two lines, cut where they come out alike. */
function linesOf(name: string): string[] {
  const words = name.split(" ");
  let best = [name];
  let length = Infinity;
  for (let i = 1; i < words.length; i += 1) {
    const cut = [words.slice(0, i).join(" "), words.slice(i).join(" ")];
    const longest = Math.max(...cut.map((line) => line.length));
    if (longest < length) [best, length] = [cut, longest];
  }
  return best;
}

let ruler: CanvasRenderingContext2D | null = null;
/** The largest size at which the name fits its box. */
function sizeOf(lines: string[], width: number, height: number, most: number): number {
  ruler ??= document.createElement("canvas").getContext("2d");
  if (!ruler || !width) return 120;
  ruler.font = '800 100px "Grenze Look"';
  const widest = Math.max(...lines.map((line) => ruler!.measureText(line).width)) * 0.97;
  return Math.min((width / widest) * 100, height / (lines.length * 0.76 + 0.3), most);
}

const PAGE = 48;

export function PosterBoard({ deals, byCity, city, sort, phone, loading, choice, empty, openKey, onOpen, goTo, bought, mark }: ViewProps) {
  const here = byCity ? city : null;
  // with every city, an item stands here once: from the city where it earns the most
  const list = useMemo(() => {
    if (here) return deals.filter((deal) => deal.city === here);
    const best = new Map<string, (typeof deals)[number]>();
    for (const deal of deals) if (!best.has(deal.id) || deal.gain > best.get(deal.id)!.gain) best.set(deal.id, deal);
    return deals.filter((deal) => best.get(deal.id) === deal);
  }, [deals, here]);
  const [key, setKey] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [turn, setTurn] = useState(0);
  const [fonts, setFonts] = useState(false);
  const [stage, box] = useBox<HTMLDivElement>();
  useEffect(() => {
    setKey(null);
    setShown(PAGE);
  }, [choice, here]);
  useEffect(() => {
    let alive = true;
    void document.fonts.load('800 100px "Grenze Look"').finally(() => alive && setFonts(true));
    return () => {
      alive = false;
    };
  }, []);

  const place = Math.max(0, list.findIndex((deal) => deal.key === key));
  const deal = list[place];
  const show = (index: number) => {
    const next = list[(index + list.length) % list.length];
    if (!next) return;
    setKey(next.key);
    setTurn((now) => now + 1);
  };
  const latest = useRef(show);
  latest.current = show;
  const at = useRef(place);
  at.current = place;
  // the pictures of the next two are there before they are asked for
  useEffect(() => {
    for (const next of [list[place + 1], list[place + 2]]) if (next) new Image().src = cutOut(next.id, true);
  }, [list, place]);
  const isOpen = openKey !== null;
  useEffect(() => {
    if (isOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if ((event.target as HTMLElement).closest?.("input, select, textarea")) return;
      if (event.key === "ArrowRight") latest.current(at.current + 1);
      if (event.key === "ArrowLeft") latest.current(at.current - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen]);

  const colour = deal ? COLOUR[deal.city] : "#d8dbd2";
  useLayoutEffect(() => {
    document.body.style.setProperty("--lk-ground", colour);
    return () => void document.body.style.removeProperty("--lk-ground");
  }, [colour]);

  const swipe = useRef(0);
  const onTouchEnd = (event: TouchEvent) => {
    const by = event.changedTouches[0].clientX - swipe.current;
    if (Math.abs(by) > 50) show(place + (by < 0 ? 1 : -1));
  };
  const lines = deal ? linesOf(deal.name) : [];
  const room = phone ? 0 : box.width > 1000 ? 210 : 140;
  const size = useMemo(() => sizeOf(lines, box.width - room, box.height, phone ? 128 : 320), [lines.join("|"), box, room, phone, fonts]); // eslint-disable-line react-hooks/exhaustive-deps
  const isBought = Boolean(deal && deal.key in bought);
  const done = Object.values(bought);

  const tabs = (
    <nav className="ps-cities" aria-label="City">
      <button type="button" className={here ? "" : "is-on"} aria-pressed={!here} onClick={() => goTo(null)}>All cities</button>
      {CITIES.map((name) => (
        <button key={name} type="button" className={name === here ? "is-on" : ""} aria-pressed={name === here} aria-label={name} onClick={() => goTo(name)}>
          <img src={crestImage(name)} alt="" />
          <span>{name}</span>
        </button>
      ))}
    </nav>
  );
  if (!deal) return <>{tabs}<div className="fl-none">{loading ? null : empty}</div></>;

  return (
    <>
      {tabs}
      <section className="ps" data-turned={turn > 0 || undefined} aria-live="polite" onTouchStart={(event) => (swipe.current = event.touches[0].clientX)} onTouchEnd={onTouchEnd}>
        <div className="ps-stage" ref={stage}>
          <h2 key={`name-${turn}`} style={{ fontSize: size }}>{lines.map((line) => <span key={line}>{line}</span>)}</h2>
          <button key={`item-${turn}`} type="button" className="ps-item" aria-label={`Open ${deal.name}`} onClick={() => onOpen(deal)}><CutOut id={deal.id} large eager /></button>
          <div className="ps-level">
            <b>{deal.level}</b>
            <img src={crestImage(deal.city)} alt="" />
            <p>Buy in {deal.city}{deal.suspect ? <em>Check this price in the game</em> : null}</p>
          </div>
        </div>
        <div className="ps-foot">
          <div className="ps-gain">
            <b><Count value={sort === "percent" ? deal.percent : deal.gain} format={sort === "percent" ? percent : signed} /></b>
            <p>{sort === "percent" ? "on what you pay" : "silver for every piece, before tax"}</p>
          </div>
          <dl>
            <div><dt>You pay</dt><dd data-src={deal.from?.buy}>{silver(deal.buy)}</dd></div>
            <div><dt>They pay</dt><dd data-src={deal.from?.sell}>{silver(deal.sell)}</dd></div>
            <div><dt>Sold a day</dt><dd>{deal.sold < 10 ? deal.sold.toFixed(1) : silver(deal.sold)}</dd></div>
            <div><dt>{sort === "percent" ? "Silver" : "Profit"}</dt><dd>{sort === "percent" ? short(deal.gain) : `${Math.round(deal.percent)}%`}</dd></div>
          </dl>
          <div className="ps-go">
            <button type="button" aria-label="Previous deal" onClick={() => show(place - 1)}><svg viewBox="0 0 24 24"><path d="M20 12H4m7-7-7 7 7 7" /></svg></button>
            <button type="button" aria-label="Next deal" onClick={() => show(place + 1)}><svg viewBox="0 0 24 24"><path d="M4 12h16m-7-7 7 7-7 7" /></svg></button>
            <button type="button" onClick={() => onOpen(deal)}>Weigh it</button>
            <button
              type="button"
              className={`is-main${isBought ? " is-done" : ""}`}
              onClick={() => {
                mark(deal.key, isBought ? null : { cost: deal.buy, gain: deal.gain });
                if (!isBought) show(place + 1);
              }}
            >
              {isBought ? "Bought" : "Bought it"}
            </button>
          </div>
        </div>
      </section>
      <section className="ps-index" aria-label="Every deal">
        <h2>All {silver(list.length)} {here ? "deals" : "items"}</h2>
        <p>
          {short(silverInPot(list))} silver a day in the pot{here ? ` in ${here}` : ""}.
          {done.length ? <b> Bought today: {done.length}, for {silver(done.reduce((sum, one) => sum + one.cost, 0))} silver, {signed(done.reduce((sum, one) => sum + one.gain, 0))} profit.</b> : null}
        </p>
        <div className="ps-cards">
          {list.slice(0, shown).map((one, index) => (
            <button
              key={one.key}
              type="button"
              className={`ps-card${one.key in bought ? " is-bought" : ""}${one.key === deal.key ? " is-on" : ""}`}
              style={{ "--card": COLOUR[one.city] } as CSSProperties}
              onClick={() => {
                show(index);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
            >
              <b>{one.name} {one.level}</b>
              <CutOut id={one.id} />
              <span><b>{sort === "percent" ? percent(one.percent) : `+${short(one.gain)}`}</b><small data-src={one.from?.buy}>{silver(one.buy)}</small></span>
            </button>
          ))}
        </div>
        {list.length > shown ? <button type="button" className="ps-more" onClick={() => setShown(shown + PAGE * 2)}>Show more</button> : null}
      </section>
    </>
  );
}
