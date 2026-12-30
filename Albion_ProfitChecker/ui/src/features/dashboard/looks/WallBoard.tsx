// Wall: the six cities as six rankings side by side, as many lines as the window holds. Every line says it
// all: item, level, profit, percent (also as the colour behind it), buy, Black Market, sold a day. One city
// or all of them as one list: the table.
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { InfoTip } from "@shared/ui/InfoTip";
import { Count, crestImage, CutOut } from "@shared/looks/kit";
import { CITIES, percent, short, silver, silverInPot, type City, type Deal, type Sort } from "../deals";
import { DealTable, pieces } from "./DealTable";
import type { ViewProps } from "./LookBoard";
import "./wall.css";

const LINE = 63;
/** what stands above and below the lines, in pixels, with the best deal's card */
const AROUND = 392;

function Line({ deal, sort, place, bought, onOpen }: { deal: Deal; sort: Sort; place: number; bought: boolean; onOpen: (deal: Deal) => void }) {
  return (
    <button
      type="button"
      className={`br-line${place === 0 && !deal.suspect ? " is-best" : ""}${deal.suspect ? " is-suspect" : ""}${bought ? " is-bought" : ""}`}
      style={{ "--p": `${Math.min(100, Math.max(0, deal.percent)).toFixed(0)}%` } as CSSProperties}
      title={`${deal.fullName} ${deal.level}: buy ${silver(deal.buy)}, the Black Market pays ${silver(deal.sell)}, +${silver(deal.gain)}`}
      onClick={() => onOpen(deal)}
    >
      <CutOut id={deal.id} eager={place < 10} />
      <span className="br-top"><span>{bought ? "Bought: " : deal.suspect ? "Check: " : ""}{deal.name}</span><em data-enchant={deal.enchant}>{deal.level}</em></span>
      <span className="br-main"><b>{sort === "percent" ? percent(deal.percent) : `+${short(deal.gain)}`}</b><span>{sort === "percent" ? `+${short(deal.gain)}` : `${Math.round(deal.percent)}%`}</span></span>
      <i className="br-bar" />
      <span className="br-more"><span><span data-src={deal.from?.buy}>{short(deal.buy)}</span> → <span data-src={deal.from?.sell}>{short(deal.sell)}</span></span><span>{pieces(deal.sold)}/d</span></span>
    </button>
  );
}

export function WallBoard({ deals, byCity, city, sort, onSort, phone, loading, choice, empty, onOpen, bought, goTo }: ViewProps) {
  const [tall, setTall] = useState(window.innerHeight);
  useEffect(() => {
    const read = () => setTall(window.innerHeight);
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, []);
  const lines = Math.max(8, 1 + Math.floor((tall - AROUND) / LINE));
  const groups = useMemo(() => CITIES.map((name) => ({ name, own: deals.filter((deal) => deal.city === name) })), [deals]);
  const pots = useMemo(() => new Map(groups.map(({ name, own }) => [name, silverInPot(own)])), [groups]);
  // a phone shows one city at a time: the fullest until the player picks one
  const fullest = groups.reduce((best, group) => ((pots.get(group.name) ?? 0) > (pots.get(best.name) ?? 0) ? group : best), groups[0]).name;
  const open: City | null = byCity ? (city ?? (phone ? fullest : null)) : null;
  const inList = open ? (groups.find(({ name }) => name === open)?.own ?? []) : byCity ? null : deals;
  const counted = open ? (inList ?? []) : deals;

  return (
    <>
      <header className="wl-head">
        {open ? <img src={crestImage(open)} alt="" /> : null}
        <div className="wl-pot">{loading ? <span className="is-loading">0</span> : <Count value={silverInPot(counted)} format={short} />}</div>
        <p>
          <b>{open ?? (byCity ? "Six cities" : "All cities")}, {silver(counted.length)} deals</b>
          <span>
            silver a day in the pot
            <InfoTip label="About the numbers">
              The pot: the profit of every deal times the pieces the Black Market buys of it a day, shared with every other player. A line of the board: what you pay in the city → what the Black Market pays, pieces it buys a day (/d), and the profit before tax. The longer the bar under a line, the higher the profit in percent: a full one doubles your silver.
            </InfoTip>
          </span>
        </p>
      </header>
      {inList ? (
        <section className="wl-open" data-city={open ?? undefined} aria-label={open ?? "All cities"}>
          {open && !phone ? (
            <nav className="wl-cities" aria-label="City">
              <button type="button" onClick={() => goTo(null)}>All</button>
              {groups.map(({ name }) => (
                <button key={name} type="button" data-city={name} aria-pressed={name === open} className={name === open ? "is-on" : ""} onClick={() => goTo(name)}>
                  <img src={crestImage(name)} alt="" />
                  {name}
                  <span>{short(pots.get(name) ?? 0)}</span>
                </button>
              ))}
            </nav>
          ) : null}
          {loading ? null : <DealTable deals={inList} sort={sort} onSort={onSort} withCity={!open} choice={choice} empty={empty} bought={bought} onOpen={onOpen} />}
        </section>
      ) : deals.length ? (
        <div className="wl-columns dt">
          {groups.map(({ name, own }) => (
            <section key={name} data-city={name} aria-label={name}>
              <button type="button" className="wl-city" title={`All deals in ${name}`} onClick={() => goTo(name)}>
                <img src={crestImage(name)} alt="" />
                <span><b>{name}</b>{short(pots.get(name) ?? 0)} a day</span>
              </button>
              {own.slice(0, lines).map((deal, place) => <Line key={deal.key} deal={deal} sort={sort} place={place} bought={deal.key in bought} onOpen={onOpen} />)}
              {own.length > lines ? <button type="button" className="wl-more" onClick={() => goTo(name)}>All {silver(own.length)} deals</button> : null}
              {own.length ? null : <p className="wl-nothing">Nothing here fits the filters.</p>}
            </section>
          ))}
        </div>
      ) : loading ? null : (
        <div className="fl-none">{empty}</div>
      )}
      {phone && byCity ? (
        <nav className="wl-dock" aria-label="City">
          {groups.map(({ name }) => (
            <button key={name} type="button" aria-label={name} aria-pressed={name === open} className={name === open ? "is-on" : ""} onClick={() => goTo(name)}>
              <img src={crestImage(name)} alt="" />
              <small>{short(pots.get(name) ?? 0)}</small>
            </button>
          ))}
        </nav>
      ) : null}
    </>
  );
}
