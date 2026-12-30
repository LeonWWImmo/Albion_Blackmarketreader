// Journey: the City Flipper beside a map of the continent. Every flip of the page's own filters stands in a
// list with all its numbers, its way lights up on the map, a click on a city buys only there. "My trip" packs
// the best load for the player's silver and free slots and turns into a list to tick off.
import { useDeferredValue, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { InfoTip } from "@shared/ui/InfoTip";
import { useSessionState } from "@shared/hooks/useSessionState";
import { PHONE_QUERY, useMediaQuery } from "@shared/hooks/useMediaQuery";
import { Count, CutOut, useBought, useBox } from "@shared/paper/kit";
import { CityPick } from "@shared/paper/CityPick";
import { short, silver } from "../../city-crafter/kit";
import { ageLabel, BLACK_MARKET, type Flip, type FlipOptions } from "../core/flips";
import { FlipTable, levelOf, Mark } from "./FlipTable";
import { island, type Island } from "./island";
import { planTrip, type Load } from "./plan";
import "./journey.css";

/** in the island's order; the Black Market stands in Caerleon */
const PLACES = ["Lymhurst", "Martlock", "Fort Sterling", "Thetford", "Bridgewatch", "Caerleon", "Brecilien"];
const placeOf = (market: string) => (market === BLACK_MARKET ? 5 : PLACES.indexOf(market));
/** from here down the map, the settings and the list stand under each other (journey.css) */
const STACKED = "(max-width: 1150px)";
const SLOTS = [24, 48, 96];
const SHARES: Array<[number, string]> = [[0.1, "10%"], [0.25, "25%"], [0.5, "50%"]];

/** the slider's silver: 100k to 100m, evenly in steps that feel the same */
const LOW = 1e5;
const RATIO = 1000;
const silverAt = (part: number) => {
  const value = LOW * RATIO ** part;
  const round = 10 ** (Math.floor(Math.log10(value)) - 1);
  return Math.round(value / round) * round;
};
const partOf = (value: number) => Math.min(1, Math.max(0, Math.log(Math.max(LOW, value) / LOW) / Math.log(RATIO)));

const million = (value: number) => (Math.abs(value) >= 1e6 ? `${(value / 1e6).toFixed(2)}m` : silver(value));

type JourneyProps = {
  /** every flip that passes the page's filters */
  flips: Flip[];
  region: string;
  nameOf: (id: string) => string;
  now: number;
  /** where it is sold: a market, or "ALL" */
  to: string;
  onTo?: (to: string) => void;
  /** the one city to buy in, or "ALL" */
  from: string;
  onFrom?: (from: string) => void;
  /** buy where it was sold and the other way round */
  onSwap?: () => void;
  /** what each city's flips could make a day */
  perDay: Map<string, number>;
  /** every flip once, from where it earns the most, in the player's order */
  rows: Flip[];
  /** what the player chose to see (FlipTable) */
  choice?: string;
  sort: FlipOptions["sort"];
  onSort?: (sort: FlipOptions["sort"]) => void;
  /** the page's settings: the three used most, the others, and how old the prices are */
  settings?: { main: ReactNode; more: ReactNode; changed: boolean };
  status?: ReactNode;
  /** the time to the next prices */
  next?: ReactNode;
  detail?: (flip: Flip) => ReactNode;
  /** the small print under the list */
  fine?: ReactNode;
  /** the free preview: its flips and the way to the rest */
  locked?: { href: string; title: string; cta: string };
};

function Row({ load, name, now, done, showTo, onTick }: { load: Load; name: string; now: number; done: boolean; showTo: boolean; onTick: () => void }) {
  const [open, setOpen] = useState(false);
  const { flip, count } = load;
  return (
    <div className={`jy-item${done ? " is-done" : ""}${open ? " is-open" : ""}`}>
      <button type="button" className="jy-tick" role="checkbox" aria-checked={done} aria-label={`${name} bought`} onClick={onTick}>
        <CutOut id={flip.id} />
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
      </button>
      <button type="button" className="jy-what" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span><b>{silver(count)} × {name}</b> <i data-enchant={flip.id.match(/@(\d)/)?.[1] ?? 0}>{levelOf(flip.id)}</i>{showTo ? <small> to {flip.to}</small> : null}</span>
        <span className="jy-each">{silver(flip.buy)}<small>{ageLabel(flip.buyAt, now)}</small></span>
        <span className="jy-each">{silver(flip.sell)}<small>{ageLabel(flip.sellAt, now)}</small></span>
        <span>{Math.round(flip.profitPct)}%</span>
        <em>+{short(flip.profit * count)}</em>
      </button>
      {open ? (
        <dl>
          <div><dt>Buy, seen {ageLabel(flip.buyAt, now)}</dt><dd>{silver(flip.buy)}</dd></div>
          <div><dt>{flip.instant ? "Buy order" : "Sell order"} in {flip.to}, {ageLabel(flip.sellAt, now)}</dt><dd>{silver(flip.sell)}</dd></div>
          <div><dt>Profit each, after tax</dt><dd>+{silver(flip.profit)} ({Math.round(flip.profitPct)}%)</dd></div>
          <div><dt>Sold a day there</dt><dd>{flip.sold == null ? "not known" : silver(flip.sold)}</dd></div>
          <div><dt>You pay for all</dt><dd>{silver(flip.buy * count)}</dd></div>
        </dl>
      ) : null}
    </div>
  );
}

export default function Journey({ flips, region, nameOf, now, to, onTo, from, onFrom, onSwap, perDay, rows, choice = "", sort, onSort, settings, status, next, detail, fine, locked }: JourneyProps) {
  const phone = useMediaQuery(PHONE_QUERY);
  const stacked = useMediaQuery(STACKED);
  const [purse, setPurse] = useSessionState("jy-silver", 2_200_000);
  const [typed, setTyped] = useState<string | null>(null);
  const [slots, setSlots] = useSessionState("jy-slots", 48);
  const [share, setShare] = useSessionState("jy-share", 0.1);
  const [out, setOut] = useSessionState<string[]>("jy-out", []);
  const { bought, mark } = useBought(`trip-${region}`);
  const [copied, setCopied] = useState(false);
  const [tab, setTab] = useSessionState<"flips" | "trip">("jy-tab", "flips");
  const [more, setMore] = useState(false);
  const isTrip = tab === "trip";

  const stops = PLACES.filter((city) => city !== to && (from === "ALL" ? !out.includes(city) : city === from));
  const wanted = useDeferredValue(purse);
  const allowed = stops.join();
  const trip = useMemo(() => {
    const cities = new Set(allowed.split(","));
    return planTrip(flips.filter((flip) => cities.has(flip.from)), wanted, slots, share);
  }, [flips, allowed, wanted, slots, share]);

  // ---------- the island ----------
  const sea = useRef<HTMLDivElement>(null);
  const tags = useRef<HTMLDivElement>(null);
  const model = useRef<Island | null>(null);
  const [frame, box] = useBox<HTMLElement>();
  // no 3D in this browser: the cities stand in rows instead of on the map
  const [flat, setFlat] = useState(false);
  const [order, setOrder] = useState<string[]>([]);
  useEffect(() => {
    if (!sea.current) return;
    // its own canvas every time: one whose graphics context was given back cannot be drawn on again
    const canvas = document.createElement("canvas");
    sea.current.append(canvas);
    try {
      model.current = island(canvas, {
        onFrame: (places) => {
          if (!tags.current) return;
          const width = canvas.clientWidth;
          for (const tag of tags.current.children as HTMLCollectionOf<HTMLElement>) {
            const [x, y] = places[Number(tag.dataset.place)];
            const half = tag.offsetWidth / 2;
            const top = tag.dataset.below ? y + 22 : y - tag.offsetHeight - 15;
            tag.style.transform = `translate(${(Math.min(width - half - 6, Math.max(half + 6, x)) - half).toFixed(1)}px, ${top.toFixed(1)}px)`;
          }
        }
      });
    } catch (error) {
      // no WebGL: the planner and the list work without the picture
      console.warn("The island could not be drawn", error);
      setFlat(true);
    }
    return () => {
      model.current?.stop();
      model.current = null;
      canvas.remove();
    };
  }, []);
  const wide = box.width > 0;
  useEffect(() => model.current?.shift(phone ? [0, 22] : stacked ? [0, 20] : [0, 46], phone ? 0.97 : stacked ? 1.25 : 0.93), [stacked, phone, wide]);
  // the way, once per change of where it goes
  const trades = trip.loads.map(({ flip }) => `${flip.from}>${flip.to}`);
  const used = [...new Set(trades)].join("|");
  const draw = () => {
    const pairs = used ? used.split("|").map((pair) => pair.split(">")) : [];
    const cities = [...new Set(pairs.map(([city]) => city))];
    if (!model.current) return setOrder(cities);
    if (to === "ALL") {
      model.current.links(pairs.map(([a, b]): [number, number] => [placeOf(a), placeOf(b)]).filter(([a, b]) => a !== b));
      setOrder(cities);
    } else setOrder(cities.length ? model.current.route(cities.map(placeOf), placeOf(to)).map((place) => PLACES[place]) : (model.current.links([]), []));
  };
  useEffect(draw, [used, to]); // eslint-disable-line react-hooks/exhaustive-deps
  // the way of the flip under the pointer, then the trip's again
  const looked = useRef<string | null>(null);
  const lookAt = (flip: Flip | null) => {
    const way = flip ? `${flip.from}>${flip.to}` : null;
    if (way === looked.current) return;
    looked.current = way;
    if (!flip) draw();
    else model.current?.links(placeOf(flip.from) === placeOf(flip.to) ? [] : [[placeOf(flip.from), placeOf(flip.to)]]);
  };

  // ---------- the packing list ----------
  const keyOf = ({ flip }: Load) => `${flip.id}|${flip.from}|${flip.to}`;
  const groups = order.map((city) => ({ city, loads: trip.loads.filter(({ flip }) => flip.from === city) })).filter(({ loads }) => loads.length);
  const gainIn = (city: string) => trip.loads.reduce((sum, { flip, count }) => (flip.from === city ? sum + flip.profit * count : sum), 0);
  // what was bought stays bought, also when another filter or price takes it off the plan
  const spent = Object.values(bought).reduce((sum, { cost }) => sum + cost, 0);
  const planned = new Set(trip.loads.map(keyOf));
  const taken = new Map(trip.loads.map((load) => [keyOf(load), load.count]));
  const extra = Object.keys(bought).filter((key) => !planned.has(key));
  const copy = async () => {
    const text = groups.map(({ city, loads }) => `${city}\n${loads.map(({ flip, count }) => `${count}x ${nameOf(flip.id)} ${levelOf(flip.id)}, ${silver(flip.buy)} each${to === "ALL" ? `, to ${flip.to}` : ""}`).join("\n")}`).join("\n\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      setCopied(false);
    }
  };
  const toggle = (city: string) => {
    // one city was picked: this one joins it
    if (from !== "ALL") {
      setOut(PLACES.filter((other) => other !== from && other !== city));
      onFrom?.("ALL");
    } else setOut(out.includes(city) ? out.filter((other) => other !== city) : [...out, city]);
  };
  const note = (city: string) => {
    if (!isTrip) return short(perDay.get(city) ?? 0);
    if (!stops.includes(city)) return "out";
    const gain = gainIn(city);
    return gain ? `+${short(gain)}` : "0";
  };
  // a click on a city: buy only there; while packing: leave it out or take it back in
  const onCity = (city: string) => (isTrip ? toggle(city) : onFrom?.(city === from ? "ALL" : city));
  const isOff = (city: string) => (isTrip ? !stops.includes(city) : from !== "ALL" && city !== from);
  const hint = (city: string) => (isTrip ? (stops.includes(city) ? `Leave ${city} out` : `Buy in ${city} too`) : city === from ? "Buy in every city" : `Buy only in ${city}`);
  const lock = locked ? (
    <div className="jy-lock">
      <b>{locked.title}</b>
      <p>With Premium you see every flip in all eight markets with your own filters, and the trip is planned from all of them.</p>
      <a href={locked.href}>{locked.cta}</a>
    </div>
  ) : null;
  const markets = ["ALL", BLACK_MARKET, ...PLACES];
  const canSwap = from !== "ALL" && to !== "ALL" && to !== BLACK_MARKET;
  const potential = [...perDay.values()].reduce((sum, value) => sum + value, 0);
  const worth = from === "ALL" ? potential : (perDay.get(from) ?? 0);

  return (
    <section className={`jy is-${tab}`} ref={frame} aria-label="City Flipper">
      <div className="jy-map">
        <div className="jy-sea" ref={sea} role="img" aria-label="The continent with your way on it" />
        <div className={`jy-tags${flat ? " is-flat" : ""}`} ref={tags}>
          {PLACES.filter((city) => city !== to).map((city) => {
            const place = placeOf(city);
            const below = city === "Caerleon" && to === BLACK_MARKET ? "1" : undefined;
            const text = <><Mark market={city} /><span><b>{city}</b><small>{note(city)}</small></span></>;
            return locked ? (
              <a key={city} className="jy-tag" href={locked.href} data-place={place} data-below={below} title={city}>{text}</a>
            ) : (
              <button key={city} type="button" className={`jy-tag${isOff(city) ? " is-out" : ""}${city === from ? " is-from" : ""}`} data-place={place} data-below={below} aria-pressed={isTrip ? stops.includes(city) : city === from} title={hint(city)} onClick={() => onCity(city)}>{text}</button>
            );
          })}
          {to === "ALL" ? null : (
            <span className="jy-tag is-end" data-place={placeOf(to)}><Mark market={to} /><span><b>{to}</b><small>{isTrip ? `sell ${silver(trip.pieces)}` : "sell"}</small></span></span>
          )}
        </div>
        <div className="jy-sum">
          {isTrip ? (
            <>
              <b><Count value={trip.gain} format={(value) => `+${million(value)}`} /></b>
              <p>profit after tax. You leave with <strong>{silver(trip.cost)}</strong> and come home with <strong>{silver(trip.cost + trip.gain)}</strong>.</p>
            </>
          ) : (
            <>
              <b>{rows.length && !worth ? "–" : <Count value={worth} format={short} />}</b>
              <p>
                {rows.length && !worth ? "no sales known for these flips" : "potential silver a day"} {from === "ALL" ? "from every city" : <>out of <strong>{from}</strong></>}
                <InfoTip label="About the potential">Profit per item times pieces a day, of the 10 best items of each city. Pieces: what the target market sells a day, but never more than the city you buy in trades. With other flippers it is less.</InfoTip>
              </p>
              {next ? <p>{next}</p> : null}
            </>
          )}
        </div>
      </div>

      <div className="jy-panel jy-paper">
        {locked || !onFrom || !onTo ? null : (
          <div className="jy-route">
            <CityPick label="Buy in" value={from} onPick={onFrom} options={["ALL", ...PLACES].map((city) => ({ value: city, any: city === "ALL", text: city === "ALL" ? "Every city" : city, note: `${short(city === "ALL" ? potential : (perDay.get(city) ?? 0))} a day` }))} />
            <button type="button" className="jy-swap" aria-label="Swap the two cities" title={canSwap ? "The same way back" : "Pick a city on both sides to swap them"} disabled={!canSwap} onClick={onSwap}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d={canSwap ? "M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4" : "M4 12h15M14 7l5 5-5 5"} /></svg>
            </button>
            <CityPick label="Sell in" value={to} onPick={onTo} options={markets.map((market) => ({ value: market, any: market === "ALL", text: market === "ALL" ? "Wherever it pays most" : market, off: market === from && market !== "ALL" ? "You buy here" : undefined }))} />
          </div>
        )}
        <header className="jy-tabs">
          <button type="button" className={isTrip ? "" : "is-on"} aria-pressed={!isTrip} onClick={() => setTab("flips")}>Flips <span>{silver(rows.length)}</span></button>
          <button type="button" className={isTrip ? "is-on" : ""} aria-pressed={isTrip} onClick={() => setTab("trip")}>My trip <span>+{short(trip.gain)}</span></button>
          {status}
        </header>

        {isTrip ? (
          <div className="jy-set">
            <div>
              <label className="jy-purse">
                <span>Silver you take along</span>
                <input
                  inputMode="numeric"
                  value={typed ?? silver(purse)}
                  onFocus={(event) => event.target.select()}
                  onChange={(event) => {
                    setTyped(event.target.value);
                    const value = Number(event.target.value.replace(/\D/g, ""));
                    if (value) setPurse(value);
                  }}
                  onBlur={() => setTyped(null)}
                  onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
                />
              </label>
              <input type="range" min={0} max={1} step={0.005} value={partOf(purse)} aria-label="Silver you take along" aria-valuetext={`${silver(purse)} silver`} style={{ "--at": `${partOf(purse) * 100}%` } as CSSProperties} onChange={(event) => setPurse(silverAt(Number(event.target.value)))} />
            </div>
            <div role="group" aria-label="Free slots">
              <span>Free slots<InfoTip label="About free slots">Empty places in your bag and on your mount. Gear takes one a piece, materials, food and potions lie in stacks. The weight is not counted.</InfoTip></span>
              <div className="jy-seg">{SLOTS.map((value) => <button key={value} type="button" className={value === slots ? "is-on" : ""} aria-pressed={value === slots} onClick={() => setSlots(value)}>{value}</button>)}</div>
            </div>
            <div role="group" aria-label="Share of a day's sales">
              <span>Of a day&rsquo;s sales<InfoTip label="About the share of a day's sales">The most of one item you take, as a part of what its market sells a day. Less is safer: other players flip too.</InfoTip></span>
              <div className="jy-seg">{SHARES.map(([value, text]) => <button key={value} type="button" className={value === share ? "is-on" : ""} aria-pressed={value === share} onClick={() => setShare(value)}>{text}</button>)}</div>
            </div>
          </div>
        ) : settings ? (
          <div className="jy-filters cc-filters">
            {phone && !more ? null : settings.main}
            <button type="button" className="jy-more" aria-expanded={more} onClick={() => setMore(!more)}>{phone ? (more ? "Hide the filters" : "Filters") : more ? "Fewer filters" : "More filters"}{settings.changed && !more ? <i aria-label="changed" /> : null}</button>
            {more ? settings.more : null}
          </div>
        ) : null}

        {isTrip ? null : (
          <FlipTable flips={rows} choice={`${region}|${from}|${to}|${sort}|${choice}`} href={locked?.href} nameOf={nameOf} now={now} sort={sort} onSort={onSort} taken={taken} onLook={lookAt} detail={detail}>
            {rows.length ? null : <p className="jy-none">{locked ? `Nothing in ${from} pays right now. New prices come every 30 minutes.` : "No flip matches these settings right now. Try a lower profit % or another city."}</p>}
            {lock}
            {fine ? <p className="jy-fine">{fine}</p> : null}
          </FlipTable>
        )}
        {isTrip ? <><div className="jy-scroll">
          <p className="jy-from">{trip.slots} of {slots} slots, packed from the {silver(flips.length)} ways your filters leave. {to === "ALL" ? "Sold wherever it brings the most." : `Sold in ${to === BLACK_MARKET ? "the Black Market" : to}.`}</p>
          {groups.length ? <div className="jy-cols"><span>Item</span><span>Buy</span><span>Sell</span><span>%</span><span>Profit</span></div> : null}
          {groups.map(({ city, loads }, place) => (
            <section key={city}>
              <h3><Mark market={city} />{to === "ALL" ? "" : `${place + 1}. `}{city}<span>{short(loads.reduce((sum, { flip, count }) => sum + flip.buy * count, 0))}</span></h3>
              {loads.map((load) => {
                const key = keyOf(load);
                const cost = load.flip.buy * load.count;
                return <Row key={key} load={load} name={nameOf(load.flip.id)} now={now} done={key in bought} showTo={to === "ALL"} onTick={() => mark(key, key in bought ? null : { cost, gain: load.flip.profit * load.count })} />;
              })}
            </section>
          ))}
          {!groups.length ? <p className="jy-none">{flips.length ? "Not enough silver for any flip here. Take a little more along, or let the trip stop in more cities." : "No flip matches your filters right now."}</p> : null}
          {extra.length ? (
            <section>
              <h3>Bought before<span>no longer on the plan</span></h3>
              {extra.map((key) => {
                const [id, city, market] = key.split("|");
                return (
                  <div key={key} className="jy-item is-done">
                    <button type="button" className="jy-tick" role="checkbox" aria-checked aria-label={`${nameOf(id)} bought`} onClick={() => mark(key, null)}>
                      <CutOut id={id} />
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                    </button>
                    <div className="jy-what"><span><b>{nameOf(id)} {levelOf(id)}</b><small>{city} to {market}</small></span><em>{short(bought[key].cost)}</em></div>
                  </div>
                );
              })}
            </section>
          ) : null}
          {lock}
        </div>
        <footer>
          <p><span>Bought so far</span><b>{spent ? `${silver(spent)} silver` : "nothing yet"}</b></p>
          <button type="button" disabled={!groups.length} onClick={() => void copy()}>{copied ? "Copied" : "Copy the list"}</button>
        </footer></> : null}
      </div>
    </section>
  );
}
