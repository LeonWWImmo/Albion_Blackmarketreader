// Every flip beside the map: one line with item, way, both prices and their ages, profit, percent, sales and
// how many the planned trip takes. A line under the pointer shows its way on the map; opened, it shows the math.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { crestImage, CutOut } from "@shared/paper/kit";
import { silver } from "../../city-crafter/kit";
import { ageLabel, BLACK_MARKET, tierOf, type Flip, type FlipOptions } from "../core/flips";
import { isDailyAt } from "../../../../api/_lib/dailyFill.js";

type Sort = FlipOptions["sort"];
const BATCH = 50;
const REST = 80;

export const levelOf = (id: string) => `${tierOf(id).slice(1)}.${id.match(/@(\d)/)?.[1] ?? 0}`;
export const Mark = ({ market }: { market: string }) =>
  market === "Brecilien" ? <i className="jy-mark" data-city="Brecilien">B</i> : market === BLACK_MARKET ? <i className="jy-mark is-bm">BM</i> : <img src={crestImage(market)} alt="" />;

function Seen({ at, now }: { at: number; now: number }) {
  const minutes = now - at;
  return <small className={isDailyAt(at) ? "is-daily" : minutes <= 60 ? "is-fresh" : minutes <= 180 ? "is-ok" : "is-old"}>{ageLabel(at, now)}</small>;
}

type FlipTableProps = {
  flips: Flip[];
  /** what the player chose to see: only another choice starts the list at its top again, new prices do not */
  choice: string;
  nameOf: (id: string) => string;
  now: number;
  sort: Sort;
  onSort?: (sort: Sort) => void;
  /** pieces of a flip the trip takes, by "id|from|to" */
  taken: Map<string, number>;
  onLook: (flip: Flip | null) => void;
  detail?: (flip: Flip) => ReactNode;
  /** the free preview: every line leads there */
  href?: string;
  children?: ReactNode;
};

export function FlipTable({ flips, choice, nameOf, now, sort, onSort, taken, onLook, detail, href, children }: FlipTableProps) {
  const [count, setCount] = useState(BATCH);
  const [open, setOpen] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const rest = useRef(0);
  useEffect(() => {
    setCount(BATCH);
    root.current?.scrollTo({ top: 0 });
  }, [choice]);
  useEffect(() => () => window.clearTimeout(rest.current), []);
  useEffect(() => {
    if (!end.current || count >= flips.length) return;
    // on a phone the page scrolls, not the table: the window is the frame that counts in both
    const observer = new IntersectionObserver((entries) => entries[0]?.isIntersecting && setCount((n) => n + BATCH), { rootMargin: "300px 0px" });
    observer.observe(end.current);
    return () => observer.disconnect();
  }, [count, flips]);
  const look = (flip: Flip | null) => {
    window.clearTimeout(rest.current);
    rest.current = window.setTimeout(() => onLook(flip), flip ? REST : 260);
  };
  const head = (key: Sort, text: string) =>
    onSort ? <button type="button" className={sort === key ? "is-on" : ""} aria-pressed={sort === key} title={`Sort by ${text.toLowerCase()}`} onClick={() => onSort(key)}>{text}</button> : <span>{text}</span>;
  return (
    <div className="jt" ref={root} onPointerLeave={() => look(null)}>
      <div className="jt-head"><span>Item</span><span>Way</span><span>Buy</span><span>Sell</span>{head("silver", "Profit")}{head("pct", "%")}{head("sold", "Sold/day")}</div>
      {flips.slice(0, count).map((flip, place) => {
        const isOpen = open === flip.id;
        const Line = href ? "a" : "button";
        const inTrip = taken.get(`${flip.id}|${flip.from}|${flip.to}`);
        return (
          <div key={flip.id} className={`jt-item${isOpen ? " is-open" : ""}${flip.suspect ? " is-suspect" : ""}`} data-city={flip.from}>
            <Line {...(href ? { href } : { type: "button" as const, onClick: () => setOpen(isOpen ? null : flip.id) })} className="jt-row" aria-expanded={detail ? isOpen : undefined} onPointerEnter={(event) => event.pointerType !== "touch" && look(flip)} onFocus={() => onLook(flip)}>
              <CutOut id={flip.id} eager={place < 14} />
              <span className="jt-name"><b title={nameOf(flip.id)}>{nameOf(flip.id)}</b><em data-enchant={flip.id.match(/@(\d)/)?.[1] ?? 0}>{levelOf(flip.id)}</em><span className="jt-day">{flip.sold == null ? "sales unknown" : `${silver(flip.sold)} a day`}</span>{inTrip ? <span className="jt-trip">{silver(inTrip)}× in trip</span> : null}{flip.suspect ? <i>Check price</i> : null}</span>
              <span className="jt-way" title={`${flip.from} to ${flip.to}`}><Mark market={flip.from} />→<Mark market={flip.to} /></span>
              <span className="jt-buy">{silver(flip.buy)}<Seen at={flip.buyAt} now={now} /></span>
              <span className="jt-sell">{silver(flip.sell)}<Seen at={flip.sellAt} now={now} /></span>
              <strong className="jt-gain">+{silver(flip.profit)}</strong>
              <span className="jt-pct">{Math.round(flip.profitPct)}%</span>
              <span className="jt-sold">{flip.sold == null ? "–" : silver(flip.sold)}</span>
            </Line>
            {isOpen && detail ? <div className="jt-more">{detail(flip)}</div> : null}
          </div>
        );
      })}
      <div ref={end} />
      {children}
    </div>
  );
}
