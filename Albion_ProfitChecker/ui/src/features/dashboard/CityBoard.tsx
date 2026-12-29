// The six cities side by side, one of them open with its deals (or every deal in one list).
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type SyntheticEvent } from "react";
import { Link } from "react-router-dom";
import type { PriceSource } from "@shared/live/liveData";
import type { RegionId } from "@shared/region/regions";
import { InfoTip } from "@shared/ui/InfoTip";
import { seenAgo } from "./liveDeals";
import { CITIES, dealIcon, percent, short, signed, silver, silverInPot, spareIcons, type City, type Deal, type Sort } from "./deals";

const BATCH = 60;
/** on a phone the next cities come after the list, so it starts short */
const PHONE_START = 10;

const crestOf = (city: string) => `/picture/crests-small/${city.toLowerCase().replace(/ /g, "-")}.webp`;
/** The city's colour scale (flipper.css) and its crest, drawn in that colour. */
const cityLook = (city: string) => ({ "data-city": city, style: { "--crest": `url("${crestOf(city)}")` } as CSSProperties });

export function Crest({ city }: { city: string }) {
  return <span className="fl-crest" aria-hidden="true" {...cityLook(city)} />;
}

/** The item's picture, as large as this screen needs it for `size` CSS pixels. */
export function DealIcon({ deal, size, eager }: { deal: Deal; size: number; eager?: boolean }) {
  const large = size * (window.devicePixelRatio || 1) > 100;
  const spares = spareIcons(deal.id, large);
  const onError = (event: SyntheticEvent<HTMLImageElement>) => {
    const img = event.currentTarget;
    const tried = Number(img.dataset.spare ?? (deal.picture ? -1 : 0)) + 1;
    if (tried >= spares.length) return;
    img.dataset.spare = String(tried);
    img.src = spares[tried];
  };
  return (
    <img
      key={deal.id}
      className="fl-icon"
      src={deal.picture ? dealIcon(deal.id, large) : spares[0]}
      alt=""
      width={size}
      height={size}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      onError={onError}
    />
  );
}

const mainNumber = (deal: Deal, sort: Sort) => (sort === "percent" ? percent(deal.percent) : signed(deal.gain));
const sideNumber = (deal: Deal, sort: Sort) => (sort === "percent" ? signed(deal.gain) : percent(deal.percent));
const pieces = (value: number) => (value < 10 ? value.toFixed(1) : silver(value));

/** How many deals, and under it the silver they hold. */
function Pot({ deals, all, explain, loading }: { deals: Deal[]; all?: boolean; explain?: boolean; loading: boolean }) {
  return (
    <span className={`fl-pot${loading ? " is-loading" : ""}`}>
      <span>{silver(deals.length)} deal{deals.length === 1 ? "" : "s"}</span>
      <strong>{short(silverInPot(deals))}</strong>
      <span className="fl-pot-note">
        silver in the pot{explain ? " a day" : ""}
        {explain ? (
          <InfoTip label="About the silver a day">
            What is in the pot in theory: the profit of every deal times the pieces the Black Market buys of it a day, on average.
            {all ? " An item that several cities offer counts once." : ""} You share it with every other player.
          </InfoTip>
        ) : null}
      </span>
    </span>
  );
}

/** Everything about one deal, with the ways on from here. */
export function DealDetail({ deal, region, span, onToast }: { deal: Deal; region: RegionId; span: string; onToast: (text: string) => void }) {
  const days = parseInt(span, 10) || 14;
  const craft = new URLSearchParams({ item: deal.id.split("@")[0].replace(/^T\d+_/, ""), tier: deal.tier.slice(1), enchant: String(deal.enchant), sell: "bm", region });
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(deal.fullName);
      onToast("Name copied");
    } catch {
      onToast("Copying is blocked in this browser");
    }
  };
  const { from } = deal;
  const facts: { label: string; value: string; tip?: string; seen?: number | null; source?: PriceSource }[] = [
    {
      label: `Buy in ${deal.city}`,
      value: silver(deal.buy),
      source: from?.buy,
      seen: from?.buyAt,
      tip: from?.buy === "live"
        ? `The cheapest sell order in ${deal.city} when a player last looked at that market.`
        : `The average price in ${deal.city} over the last ${days} days. Look at the live price in game before you buy.`
    },
    {
      label: "Black Market pays",
      value: silver(deal.sell),
      source: from?.sell,
      seen: from?.sellAt,
      tip: from?.sell === "live"
        ? "The Black Market's best buy order when a player last looked at it. Someone can be faster than you."
        : `What the Black Market paid on average over the last ${days} days. Its price moves all day.`
    },
    { label: "Profit per item", value: signed(deal.gain), tip: "Before the sales tax: 4% of the sale with Albion's own Premium, 8% without." },
    { label: "Profit", value: percent(deal.percent) },
    { label: "Sold a day", value: pieces(deal.sold), tip: "Pieces of this item the Black Market buys a day, on average, from all players together." },
    { label: "Silver a day, if all are yours", value: short(deal.gain * deal.sold) }
  ];
  return (
    <div className="fl-detail">
      {deal.suspect ? <p className="fl-warn">This profit looks unrealistic. The Black Market price is probably not real, check it in game before you buy.</p> : null}
      <dl className="fl-facts">
        {facts.map(({ label, value, tip, seen, source }) => (
          <div key={label}>
            <dt>{label}{tip ? <InfoTip label={`About ${label}`}>{tip}</InfoTip> : null}</dt>
            <dd data-src={source}>{value}{seen ? <small>{seenAgo(seen)}</small> : null}</dd>
          </div>
        ))}
      </dl>
      <div className="fl-ways">
        {/* fresh pages: this one has its own fonts and styles */}
        {deal.page ? <Link to={deal.page} reloadDocument>Check the price</Link> : null}
        <Link to={`/crafting-calculator?${craft}`} reloadDocument>Craft it instead</Link>
        <button type="button" onClick={() => void copy()}>Copy name</button>
        <span className="fl-id">{deal.id}{from ? "" : `, average of ${days} days`}</span>
      </div>
    </div>
  );
}

type ListProps = {
  deals: Deal[];
  sort: Sort;
  region: RegionId;
  /** the days the prices are the average of: "14d" */
  span: string;
  loading: boolean;
  phone: boolean;
  /** what the player chose to see: only another choice starts the list at its top again, new prices do not */
  choice: string;
  /** the open deal's key */
  openKey: string | null;
  onOpen: (deal: Deal | null) => void;
  onToast: (text: string) => void;
  /** shown when nothing is left */
  empty: ReactNode;
  /** name the city on every row */
  withCity?: boolean;
};

const COLUMNS = (
  <div key="columns" className="fl-cols">
    <span>Item</span>
    <span>Buy</span>
    <span>Black Market</span>
    <span>
      Sold a day
      <InfoTip label="About sold a day">Pieces the Black Market buys a day, on average, from all players together.</InfoTip>
    </span>
    <span>
      Profit
      <InfoTip label="About the profit">The Black Market&rsquo;s price minus the city&rsquo;s, per item, and what that is in percent of the city&rsquo;s price. Before the sales tax.</InfoTip>
    </span>
  </div>
);

export function DealList({ deals, sort, region, span, phone, choice, openKey, onOpen, onToast, empty, withCity }: ListProps) {
  const start = phone ? PHONE_START : BATCH;
  const [count, setCount] = useState(start);
  const scroller = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setCount(start);
    scroller.current?.scrollTo({ top: 0 });
  }, [choice, start]);

  useEffect(() => {
    if (phone || !end.current || count >= deals.length) return;
    const observer = new IntersectionObserver((entries) => entries[0]?.isIntersecting && setCount((now) => now + BATCH), {
      root: scroller.current,
      rootMargin: "450px 0px"
    });
    observer.observe(end.current);
    return () => observer.disconnect();
  }, [count, deals, phone]);

  if (!deals.length) return <div className="fl-none">{empty}</div>;
  return (
    <div className="fl-scroll" ref={scroller}>
      {deals.slice(0, count).flatMap((deal, place) => {
        const open = !phone && deal.key === openKey;
        const best = place === 0 && !deal.suspect;
        const row = (
          <article key={deal.key} className={`fl-deal${best ? " is-best" : ""}${open ? " is-open" : ""}${deal.suspect ? " is-suspect" : ""}`}>
            <button type="button" className="fl-row" aria-expanded={open} onClick={() => onOpen(open ? null : deal)}>
              <DealIcon deal={deal} size={best ? 116 : 46} eager={place < 8} />
              <span className="fl-what">
                <span className="fl-name">
                  <span>{deal.name}</span>
                  <em data-enchant={deal.enchant}>{deal.level}</em>
                  {deal.suspect ? <i>Check price</i> : null}
                </span>
                <small>
                  {withCity ? <span className="fl-from"><Crest city={deal.city} />{deal.city}</span> : null}
                  <span className="fl-route"><span data-src={deal.from?.buy}>{silver(deal.buy)}</span> <span aria-label="sells for">→</span> <span data-src={deal.from?.sell}>{silver(deal.sell)}</span></span>
                  <span className="fl-soldnote">{pieces(deal.sold)} sold a day</span>
                </small>
              </span>
              <span className="fl-num fl-buy" data-src={deal.from?.buy}>{silver(deal.buy)}</span>
              <span className="fl-num fl-sell" data-src={deal.from?.sell}>{silver(deal.sell)}</span>
              <span className="fl-num fl-sold">{pieces(deal.sold)}</span>
              <span className="fl-gain">
                <strong>{mainNumber(deal, sort)}</strong>
                <small>{sideNumber(deal, sort)}</small>
              </span>
            </button>
            {open ? <DealDetail deal={deal} region={region} span={span} onToast={onToast} /> : null}
          </article>
        );
        // the columns' names come under the best deal, which has no columns
        return place === 0 ? (best ? [row, COLUMNS] : [COLUMNS, row]) : [row];
      })}
      {phone && count < deals.length ? (
        <button type="button" className="fl-more" onClick={() => setCount((now) => now + BATCH)}>Show more deals</button>
      ) : null}
      <div ref={end} />
    </div>
  );
}

export type BoardProps = Omit<ListProps, "deals" | "withCity"> & {
  /** every deal that passes the filters, in order */
  deals: Deal[];
  /** the cities side by side, else every deal in one list */
  byCity: boolean;
  /** the open city, if one is */
  city: City | null;
  onCity: (city: City | null) => void;
};

export function CityBoard({ deals, byCity: split, city, onCity, ...list }: BoardProps) {
  const board = useRef<HTMLDivElement>(null);
  const picked = useRef(false);
  const byCity = useMemo(() => new Map(CITIES.map((name) => [name, deals.filter((deal) => deal.city === name)])), [deals]);

  // on a phone the opened city can lie far above or below the tapped one
  useEffect(() => {
    if (!picked.current) return;
    picked.current = false;
    if (list.phone) board.current?.querySelector(".fl-city.is-open")?.scrollIntoView({ block: "start" });
    board.current?.querySelector<HTMLElement>(".fl-name-btn")?.focus({ preventScroll: true });
  }, [city, list.phone]);

  if (!split) {
    return (
      <div className="fl-board is-flat">
        <section className="fl-city is-open" aria-label="All cities">
          <header className="fl-head">
            <h2>All cities</h2>
            <Pot deals={deals} all explain loading={list.loading} />
          </header>
          <DealList deals={deals} withCity {...list} />
        </section>
      </div>
    );
  }
  return (
    <div className="fl-board" ref={board}>
      {CITIES.map((name) => {
        const own = byCity.get(name) ?? [];
        const best = own[0];
        if (name === city) {
          return (
            <section key={name} className="fl-city is-open" aria-label={name} {...cityLook(name)}>
              <header className="fl-head">
                <button type="button" className="fl-name-btn" aria-expanded="true" title={`Close ${name}`} onClick={() => onCity(null)}>
                  <span className="fl-crest" aria-hidden="true" />
                  <h2>{name}</h2>
                </button>
                <Pot deals={own} explain loading={list.loading} />
                <button type="button" className="fl-close" aria-label={`Close ${name}`} onClick={() => onCity(null)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                </button>
              </header>
              <DealList key={name} deals={own} {...list} />
            </section>
          );
        }
        return (
          <section key={name} className="fl-city" {...cityLook(name)}>
            <button
              type="button"
              className="fl-shut"
              aria-expanded="false"
              onClick={() => {
                picked.current = true;
                onCity(name);
              }}
            >
              <span className="fl-crest" aria-hidden="true" />
              <b>{name}</b>
              <Pot deals={own} loading={list.loading} />
              {best ? (
                <span className="fl-top">
                  <DealIcon deal={best} size={list.phone ? 42 : 96} eager />
                  <strong>{mainNumber(best, list.sort)}</strong>
                  <small>{best.name}</small>
                </span>
              ) : null}
            </button>
          </section>
        );
      })}
    </div>
  );
}
