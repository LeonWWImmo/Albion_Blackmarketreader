// Wall: every deal is a tile in its city's colour, filled as high as its profit in percent (full: the
// silver doubles). Six cities side by side; one city or all of them as one wall, with every number on the tile.
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { Count, crestImage, CutOut } from "@shared/looks/kit";
import { CITIES, percent, short, signed, silver, silverInPot, type City, type Deal, type Sort } from "../deals";
import type { ViewProps } from "./LookBoard";
import "./wall.css";

const pieces = (value: number) => (value < 10 ? value.toFixed(1) : silver(value));

type TileProps = { deal: Deal; sort: Sort; place: number; bought: boolean; withCity?: boolean; onOpen: (deal: Deal) => void };

function Tile({ deal, sort, place, bought, withCity, onOpen }: TileProps) {
  const full = Math.min(100, deal.percent);
  return (
    <button
      type="button"
      className={`wl-tile${deal.suspect ? " is-suspect" : ""}${bought ? " is-bought" : ""}`}
      data-city={deal.city}
      data-key={deal.key}
      style={{ "--p": `${full.toFixed(0)}%`, "--w": `${Math.min(place, 24) * 22}ms` } as CSSProperties}
      aria-label={`${deal.name} ${deal.level} in ${deal.city}: buy ${silver(deal.buy)}, sells for ${silver(deal.sell)}, ${signed(deal.gain)} silver`}
      onClick={() => onOpen(deal)}
    >
      <i className="wl-fill" />
      <small className="wl-top">
        <span data-enchant={deal.enchant}>{deal.level}</span>
        {withCity ? <img src={crestImage(deal.city)} alt="" /> : null}
        <span>{sort === "percent" ? `+${short(deal.gain)}` : `${Math.round(deal.percent)}%`}</span>
      </small>
      <CutOut id={deal.id} eager={place < 12} />
      <span className="wl-foot">
        <span className="wl-name">{deal.suspect ? "Check price" : deal.name}</span>
        <b>{sort === "percent" ? percent(deal.percent) : `+${short(deal.gain)}`}</b>
        <span className="wl-facts">
          <span data-src={deal.from?.buy}><u>Buy</u>{silver(deal.buy)}</span>
          <span data-src={deal.from?.sell}><u>Sells</u>{silver(deal.sell)}</span>
          <span><u>A day</u>{pieces(deal.sold)}</span>
        </span>
      </span>
    </button>
  );
}

/** Ten tiles more fit on a tall window. */
const START = { column: 10, wall: 48, phone: 12 };
const MORE = { column: 20, wall: 96, phone: 24 };

export function WallBoard({ deals, byCity, city, sort, phone, loading, choice, empty, onOpen, bought, goTo }: ViewProps) {
  const [more, setMore] = useState<Record<string, number>>({});
  useEffect(() => setMore({}), [choice, city, byCity]);
  const groups = useMemo(() => CITIES.map((name) => ({ name, own: deals.filter((deal) => deal.city === name) })), [deals]);
  const pots = useMemo(() => new Map(groups.map(({ name, own }) => [name, silverInPot(own)])), [groups]);
  // a phone shows one city at a time: the fullest until the player picks one
  const fullest = groups.reduce((best, group) => ((pots.get(group.name) ?? 0) > (pots.get(best.name) ?? 0) ? group : best), groups[0]).name;
  const open: City | null = byCity ? (city ?? (phone ? fullest : null)) : null;
  const onWall = open ? (groups.find(({ name }) => name === open)?.own ?? []) : byCity ? null : deals;
  const counted = open ? (onWall ?? []) : deals;

  const wall = (list: Deal[], key: string, kind: "column" | "wall", withCity?: boolean) => {
    const size = phone ? "phone" : kind;
    const count = more[key] ?? START[size];
    return (
      <>
        <div className={`wl-grid is-${kind}`}>
          {list.slice(0, count).map((deal, place) => (
            <Tile key={deal.key} deal={deal} sort={sort} place={place} bought={deal.key in bought} withCity={withCity} onOpen={onOpen} />
          ))}
        </div>
        {list.length > count ? (
          <button type="button" className="wl-more" onClick={() => setMore((old) => ({ ...old, [key]: count + MORE[size] }))}>
            {silver(list.length - count)} more
          </button>
        ) : null}
      </>
    );
  };

  return (
    <>
      <header className="wl-head">
        {open && !phone ? <img src={crestImage(open)} alt="" /> : null}
        <div className="wl-pot">{loading ? <span className="is-loading">0</span> : <Count value={silverInPot(counted)} format={short} />}</div>
        <p>
          silver a day is in the pot{open ? <> in <b>{open}</b></> : null},<br />
          <b>{silver(counted.length)} deals</b>{open ? "" : " in six cities"}. A full tile doubles your silver.
        </p>
      </header>
      {onWall ? (
        <section className="wl-open" aria-label={open ?? "All cities"}>
          {open && !phone ? (
            <nav className="wl-cities" aria-label="City">
              <button type="button" onClick={() => goTo(null)}>All cities</button>
              {groups.map(({ name }) => (
                <button key={name} type="button" data-city={name} aria-pressed={name === open} className={name === open ? "is-on" : ""} onClick={() => goTo(name)}>
                  <img src={crestImage(name)} alt="" />
                  {name}
                  <span>{short(pots.get(name) ?? 0)}</span>
                </button>
              ))}
            </nav>
          ) : null}
          {onWall.length ? wall(onWall, open ?? "all", "wall", !open) : <div className="fl-none">{empty}</div>}
        </section>
      ) : deals.length ? (
        <div className="wl-columns">
          {groups.map(({ name, own }) => (
            <section key={name} aria-label={name}>
              <button type="button" className="wl-city" title={`Only ${name}`} onClick={() => goTo(name)}>
                <img src={crestImage(name)} alt="" />
                <span>
                  <b>{name}</b>
                  {short(pots.get(name) ?? 0)} in {silver(own.length)} deal{own.length === 1 ? "" : "s"}
                </span>
              </button>
              {own.length ? wall(own, name, "column") : loading ? null : <p className="wl-nothing">Nothing here fits the filters.</p>}
            </section>
          ))}
        </div>
      ) : (
        <div className="fl-none">{empty}</div>
      )}
      {phone && byCity ? (
        <nav className="wl-dock" aria-label="City">
          {groups.map(({ name }) => (
            <button key={name} type="button" aria-label={name} aria-pressed={name === open} className={name === open ? "is-on" : ""} onClick={() => goTo(name)}>
              <img src={crestImage(name)} alt="" />
            </button>
          ))}
        </nav>
      ) : null}
    </>
  );
}
