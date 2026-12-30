// Poster: every deal as a line on the left, and on the right the one under the pointer as a poster in its
// city's colour: what it is, what it brings, up to which price it is worth it, and who else sells it cheaply.
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { crestImage, CutOut, useBox } from "@shared/looks/kit";
import { CITIES, percent, short, signed, silver, silverInPot, type City, type Deal } from "../deals";
import { readTax } from "./DealStage";
import { DealTable, pieces } from "./DealTable";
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
  if (!ruler || !width) return 90;
  ruler.font = '800 100px "Grenze Look"';
  const widest = Math.max(...lines.map((line) => ruler!.measureText(line).width)) * 0.97;
  return Math.min((width / widest) * 100, height / (lines.length * 0.76 + 0.3), most);
}

type PosterProps = { phone: boolean; deal: Deal; every: Deal[]; bought: boolean; onOpen: () => void; onBought: () => void };

function Poster({ phone, deal, every, bought, onOpen, onBought }: PosterProps) {
  const [frame, box] = useBox<HTMLElement>();
  const [art, room] = useBox<HTMLDivElement>();
  const [, setFonts] = useState(false);
  useEffect(() => {
    let alive = true;
    void document.fonts.load('800 100px "Grenze Look"').finally(() => alive && setFonts(true));
    return () => {
      alive = false;
    };
  }, []);
  const lines = linesOf(deal.name);
  const tax = readTax();
  const worth = Math.floor(deal.sell * (1 - tax / 100));
  const others = every.filter((one) => one.id === deal.id && one.city !== deal.city && one.buy < worth).sort((a, b) => a.buy - b.buy).slice(0, 3);
  return (
    <aside className="ps" ref={frame} onClick={phone ? onOpen : undefined} style={{ "--card": COLOUR[deal.city] } as CSSProperties} aria-live="polite" aria-label="Deal under the pointer">
      <div className="ps-where"><img src={crestImage(deal.city)} alt="" /><span>Buy in {deal.city}</span><b>{deal.level}</b></div>
      <div className="ps-art" ref={art}>
        <h2 style={{ fontSize: sizeOf(lines, box.width - 44, room.height * 0.62, 210) }}>{lines.map((line) => <span key={line}>{line}</span>)}</h2>
        <CutOut id={deal.id} large eager />
      </div>
      <div className="ps-gain"><b>{signed(deal.gain)}</b><span>{percent(deal.percent)}</span></div>
      <dl>
        <div><dt>You pay</dt><dd>{silver(deal.buy)}</dd></div>
        <div><dt>They pay</dt><dd>{silver(deal.sell)}</dd></div>
        <div><dt>Sold a day</dt><dd>{pieces(deal.sold)}</dd></div>
      </dl>
      <p>{deal.suspect ? <strong>Check this price in the game first. </strong> : null}Worth it up to <strong>{silver(worth)}</strong> after {tax}% tax.</p>
      <p>{others.length ? <>Also in {others.map((one, i) => <span key={one.key}>{i ? ", " : ""}{one.city} <strong>{short(one.buy)}</strong></span>)}</> : "No other city sells it at a profit."}</p>
      <div className="ps-go">
        <button type="button" onClick={onOpen}>Weigh it</button>
        <button type="button" className="is-main" aria-pressed={bought} onClick={onBought}>{bought ? "Bought, undo" : "Bought it"}</button>
      </div>
    </aside>
  );
}

export function PosterBoard({ deals, every, byCity, city, sort, onSort, phone, loading, choice, empty, openKey, onOpen, goTo, bought, mark }: ViewProps) {
  const here = byCity ? city : null;
  const list = useMemo(() => (here ? deals.filter((deal) => deal.city === here) : deals), [deals, here]);
  const pots = useMemo(() => new Map(CITIES.map((name) => [name, silverInPot(deals.filter((deal) => deal.city === name))])), [deals]);
  const [key, setKey] = useState<string | null>(null);
  useEffect(() => setKey(null), [choice, here]);
  const place = Math.max(0, list.findIndex((deal) => deal.key === key));
  const deal = list[place];

  // up and down go through the list, Enter opens
  const isOpen = openKey !== null;
  useEffect(() => {
    if (isOpen || phone) return;
    const onKey = (event: KeyboardEvent) => {
      if ((event.target as HTMLElement).closest?.("input, select, textarea, [role=dialog]")) return;
      const by = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
      const next = by ? list[place + by] : undefined;
      if (!next) return;
      event.preventDefault();
      setKey(next.key);
      document.querySelectorAll<HTMLElement>(".ps-list .dt-row")[place + by]?.scrollIntoView({ block: "nearest" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, phone, list, place]);

  const done = Object.values(bought);
  return (
    <div className="ps-page">
      <section className="ps-list" aria-label="Every deal">
        <nav className="ps-cities" aria-label="City">
          <button type="button" className={here ? "" : "is-on"} aria-pressed={!here} onClick={() => goTo(null)}><b>All</b><small>{short(silverInPot(deals))}</small></button>
          {CITIES.map((name) => (
            <button key={name} type="button" className={name === here ? "is-on" : ""} aria-pressed={name === here} style={{ "--card": COLOUR[name] } as CSSProperties} onClick={() => goTo(name)}>
              <img src={crestImage(name)} alt="" />
              <b>{name}</b>
              <small>{short(pots.get(name) ?? 0)}</small>
            </button>
          ))}
        </nav>
        {loading ? null : <DealTable deals={list} sort={sort} onSort={onSort} withCity={!here} choice={`${choice}|${here}`} empty={empty} bought={bought} onOpen={onOpen} onLook={phone ? undefined : (one) => setKey(one.key)} current={phone ? undefined : deal?.key} />}
      </section>
      {deal ? (
        <Poster
          phone={phone}
          deal={deal}
          every={every}
          bought={deal.key in bought}
          onOpen={() => onOpen(deal)}
          onBought={() => {
            const before = deal.key in bought;
            mark(deal.key, before ? null : { cost: deal.buy, gain: deal.gain });
            if (!before && list[place + 1]) setKey(list[place + 1].key);
          }}
        />
      ) : null}
      {done.length ? <p className="ps-done">Bought today: <b>{done.length}</b> for {silver(done.reduce((sum, one) => sum + one.cost, 0))}, <b>{signed(done.reduce((sum, one) => sum + one.gain, 0))}</b> profit</p> : null}
    </div>
  );
}
