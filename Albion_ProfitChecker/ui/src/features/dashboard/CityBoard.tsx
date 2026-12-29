// The six cities side by side, one of them open with its deals (or every deal in one list).
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type SyntheticEvent } from "react";
import { Link } from "react-router-dom";
import { assetUrl } from "@shared/assets/assets";
import type { RegionId } from "@shared/region/regions";
import { InfoTip } from "@shared/ui/InfoTip";
import { itemPath } from "../price-checker/ui/paths";
import { useItemIndex } from "../price-checker/hooks/usePriceData";
import { CITIES, dealIcon, percent, short, signed, silver, silverInPot, spareIcon, type City, type Deal, type Sort } from "./deals";

const BATCH = 60;
/** on a phone the next cities come after the list, so it starts short */
const PHONE_START = 10;

const crestOf = (city: string) => assetUrl(`picture/crests-small/${city.toLowerCase().replace(/ /g, "-")}.png`);
/** The city's colour scale (flipper.css) and its crest, drawn in that colour. */
const cityLook = (city: string) => ({ "data-city": city, style: { "--crest": `url("${crestOf(city)}")` } as CSSProperties });

export function Crest({ city }: { city: string }) {
  return <span className="fl-crest" aria-hidden="true" {...cityLook(city)} />;
}

/** The game's own picture; our T4 one when its server does not answer. */
export function DealIcon({ deal, size, eager }: { deal: Deal; size: number; eager?: boolean }) {
  const onError = (event: SyntheticEvent<HTMLImageElement>) => {
    const img = event.currentTarget;
    if (img.dataset.spare) return;
    img.dataset.spare = "1";
    img.src = spareIcon(deal.id);
  };
  return <img key={deal.id} className="fl-icon" src={dealIcon(deal.id, size)} alt="" loading={eager ? "eager" : "lazy"} decoding="async" onError={onError} />;
}

const mainNumber = (deal: Deal, sort: Sort) => (sort === "percent" ? percent(deal.percent) : signed(deal.gain));
const sideNumber = (deal: Deal, sort: Sort) => (sort === "percent" ? signed(deal.gain) : percent(deal.percent));
const pieces = (value: number) => (value < 10 ? value.toFixed(1) : silver(value));

/** How many deals, and under it the silver they hold. */
function Pot({ deals, all, explain }: { deals: Deal[]; all?: boolean; explain?: boolean }) {
  return (
    <span className="fl-pot">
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
export function DealDetail({ deal, region, onToast }: { deal: Deal; region: RegionId; onToast: (text: string) => void }) {
  const { index } = useItemIndex();
  const base = deal.id.split("@")[0];
  const item = index?.items.find((entry) => entry.id === base);
  const craft = new URLSearchParams({ item: base.replace(/^T\d+_/, ""), tier: deal.tier.slice(1), enchant: String(deal.enchant), sell: "bm", region });
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(item?.name ?? deal.name);
      onToast("Name copied");
    } catch {
      onToast("Copying is blocked in this browser");
    }
  };
  const facts: [string, ReactNode][] = [
    [`Buy in ${deal.city}`, silver(deal.buy)],
    ["Black Market pays", silver(deal.sell)],
    ["Profit per item", signed(deal.gain)],
    ["Profit", percent(deal.percent)],
    ["Sold a day", pieces(deal.sold)],
    ["Silver a day, if all are yours", short(deal.gain * deal.sold)]
  ];
  return (
    <div className="fl-detail">
      {deal.suspect ? <p className="fl-warn">This profit looks unrealistic. The Black Market price is probably not real, check it in game before you buy.</p> : null}
      <dl className="fl-facts">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="fl-ways">
        {item ? <Link to={itemPath(item, deal.enchant)}>Check the price</Link> : null}
        <Link to={`/crafting-calculator?${craft}`}>Craft it instead</Link>
        <button type="button" onClick={() => void copy()}>Copy name</button>
        <span className="fl-id">{deal.id}, average of {parseInt(deal.span, 10) || 14} days</span>
      </div>
    </div>
  );
}

type ListProps = {
  deals: Deal[];
  sort: Sort;
  region: RegionId;
  phone: boolean;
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
  <div key="columns" className="fl-cols" aria-hidden="true">
    <span>Item</span>
    <span>Buy</span>
    <span>Black Market</span>
    <span>Sold a day</span>
    <span>Profit</span>
  </div>
);

function DealList({ deals, sort, region, phone, openKey, onOpen, onToast, empty, withCity }: ListProps) {
  const start = phone ? PHONE_START : BATCH;
  const [count, setCount] = useState(start);
  const scroller = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);

  // another list starts at its top again
  useEffect(() => {
    setCount(start);
    scroller.current?.scrollTo({ top: 0 });
  }, [deals, start]);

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
              <DealIcon deal={deal} size={place === 0 ? 217 : 100} eager={place < 10} />
              <span className="fl-what">
                <span className="fl-name">
                  <span>{deal.name}</span>
                  <em data-enchant={deal.enchant}>{deal.level}</em>
                  {deal.suspect ? <i>Check price</i> : null}
                </span>
                <small>
                  {withCity ? <span className="fl-from"><Crest city={deal.city} />{deal.city}</span> : null}
                  <span className="fl-route">{silver(deal.buy)} <span aria-label="sells for">→</span> {silver(deal.sell)}</span>
                  <span className="fl-soldnote">{pieces(deal.sold)} sold a day</span>
                </small>
              </span>
              <span className="fl-num fl-buy">{silver(deal.buy)}</span>
              <span className="fl-num fl-sell">{silver(deal.sell)}</span>
              <span className="fl-num fl-sold">{pieces(deal.sold)}</span>
              <span className="fl-gain">
                <strong>{mainNumber(deal, sort)}</strong>
                <small>{sideNumber(deal, sort)}</small>
              </span>
            </button>
            {open ? <DealDetail deal={deal} region={region} onToast={onToast} /> : null}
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

type BoardProps = Omit<ListProps, "deals" | "withCity"> & {
  /** every deal that passes the filters, in order */
  deals: Deal[];
  /** the open city, null: all in one list */
  city: City | null;
  onCity: (city: City) => void;
};

export function CityBoard({ deals, city, onCity, ...list }: BoardProps) {
  const board = useRef<HTMLDivElement>(null);
  const picked = useRef(false);
  const byCity = useMemo(() => new Map(CITIES.map((name) => [name, deals.filter((deal) => deal.city === name)])), [deals]);

  // on a phone the opened city can lie far above or below the tapped one
  useEffect(() => {
    if (!picked.current) return;
    picked.current = false;
    if (list.phone) board.current?.querySelector(".fl-city.is-open")?.scrollIntoView({ block: "start" });
  }, [city, list.phone]);

  if (!city) {
    return (
      <div className="fl-board is-flat">
        <section className="fl-city is-open" aria-label="All cities">
          <header className="fl-head">
            <h2>All cities</h2>
            <Pot deals={deals} all explain />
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
                <span className="fl-crest" aria-hidden="true" />
                <h2>{name}</h2>
                <Pot deals={own} explain />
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
              onClick={() => {
                picked.current = true;
                onCity(name);
              }}
            >
              <span className="fl-crest" aria-hidden="true" />
              <b>{name}</b>
              <Pot deals={own} />
              {best ? (
                <span className="fl-top">
                  <DealIcon deal={best} size={217} eager />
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
