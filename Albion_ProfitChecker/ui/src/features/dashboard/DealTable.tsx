// The deals as a table: one line a deal with everything a player decides on (item, level,
// city, buy, Black Market, sold a day, profit, percent), each number in its own column so the eye can run down.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { InfoTip } from "@shared/ui/InfoTip";
import { crestImage, CutOut, type Bought } from "@shared/paper/kit";
import { dealIcon, percent, pieces, signed, silver, type Deal, type Sort } from "./deals";
import "./dealTable.css";

const BATCH = 60;
/** how long the pointer rests on a line before it counts: passing over lines on the way elsewhere does not */
const REST = 70;

type TableProps = {
  deals: Deal[];
  sort: Sort;
  onSort: (sort: Sort) => void;
  withCity: boolean;
  /** what the player chose to see: another choice starts at the top */
  choice: string;
  empty: ReactNode;
  bought: Bought;
  onOpen: (deal: Deal, event: { detail: number }) => void;
  /** the pointer rests on a line, or the keyboard reached it */
  onLook?: (deal: Deal) => void;
  current?: string;
  /** a click holds the current line */
  held?: boolean;
};

export function DealTable({ deals, sort, onSort, withCity, choice, empty, bought, onOpen, onLook, current, held }: TableProps) {
  const [count, setCount] = useState(BATCH);
  const end = useRef<HTMLDivElement>(null);
  const rest = useRef(0);
  useEffect(() => setCount(BATCH), [choice]);
  useEffect(() => () => window.clearTimeout(rest.current), []);
  useEffect(() => {
    if (!end.current || count >= deals.length) return;
    const observer = new IntersectionObserver((entries) => entries[0]?.isIntersecting && setCount((now) => now + BATCH), { rootMargin: "600px 0px" });
    observer.observe(end.current);
    return () => observer.disconnect();
  }, [count, deals]);

  if (!deals.length) return <div className="fl-none">{empty}</div>;
  const head = (key: Sort, text: string, tip: string) => (
    <span className={sort === key ? "is-on" : ""}>
      <button type="button" aria-pressed={sort === key} title={`Sort by ${text.toLowerCase()}`} onClick={() => onSort(key)}>{text}</button>
      <InfoTip label={`About ${text.toLowerCase()}`}>{tip}</InfoTip>
    </span>
  );
  return (
    <div className={`dt${withCity ? " has-city" : ""}`}>
      <div className="dt-head">
        <span>{silver(deals.length)} deal{deals.length === 1 ? "" : "s"}</span>
        {withCity ? <span>Buy in</span> : null}
        <span>Buy</span>
        <span>Black Market</span>
        {head("sold", "Sold a day", "Pieces the Black Market buys a day, on average, from all players together.")}
        {head("silver", "Profit", "The Black Market’s price minus the city’s, per item. Before the sales tax.")}
        {head("percent", "Profit %", "The profit in percent of what you pay. A full bar doubles your silver.")}
      </div>
      {deals.slice(0, count).map((deal, place) => (
        <button
          key={deal.key}
          type="button"
          className={`dt-row${deal.key === current ? (held ? " is-current is-held" : " is-current") : ""}${deal.suspect ? " is-suspect" : ""}${deal.key in bought ? " is-bought" : ""}`}
          data-city={deal.city}
          aria-pressed={current ? deal.key === current && Boolean(held) : undefined}
          onClick={(event) => onOpen(deal, event)}
          onFocus={() => onLook?.(deal)}
          onPointerEnter={(event) => {
            if (!onLook || event.pointerType === "touch") return;
            window.clearTimeout(rest.current);
            rest.current = window.setTimeout(() => onLook(deal), REST);
          }}
          onPointerLeave={() => window.clearTimeout(rest.current)}
        >
          <CutOut id={deal.id} spare={dealIcon(deal.id, false)} eager={place < 14} />
          <span className="dt-name"><b title={deal.name}>{deal.name}</b><em data-enchant={deal.enchant}>{deal.level}</em>{deal.suspect ? <i>Check price</i> : null}{deal.key in bought ? <i>Bought</i> : null}</span>
          {withCity ? <span className="dt-city"><img src={crestImage(deal.city)} alt="" /><span>{deal.city}</span></span> : null}
          <span className="dt-buy" data-src={deal.from?.buy}>{silver(deal.buy)}</span>
          <span className="dt-sell" data-src={deal.from?.sell}>{silver(deal.sell)}</span>
          <span className="dt-sold">{pieces(deal.sold)}</span>
          <strong className="dt-gain">{signed(deal.gain)}</strong>
          <span className="dt-pct" style={{ "--p": `${Math.min(100, Math.max(0, deal.percent)).toFixed(0)}%` } as CSSProperties}><i />{percent(deal.percent)}</span>
        </button>
      ))}
      <div ref={end} />
    </div>
  );
}
