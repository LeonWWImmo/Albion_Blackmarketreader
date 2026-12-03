// The City Flipper's departure board: the best flips as a split-flap display, like the boards in old
// train stations. When the list changes, every letter rattles through a few others before it lands.
import { useEffect, useRef, useState, type CSSProperties } from "react";

const RANDOM = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const TICK_MS = 42;

/** Three letters per market, the way a station board shortens its destinations. */
export const CODE: Record<string, string> = {
  Thetford: "THF",
  Lymhurst: "LYM",
  "Fort Sterling": "FST",
  Martlock: "MRT",
  Bridgewatch: "BRW",
  Caerleon: "CAE",
  Brecilien: "BRC",
  "Black Market": "BLK"
};
export const codeOf = (market: string) => CODE[market] ?? market.slice(0, 3).toUpperCase();

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** `text` in capitals, cut or padded to `size` letters. */
function fit(text: string, size: number, right: boolean): string {
  const upper = text.toUpperCase().slice(0, size);
  return right ? upper.padStart(size) : upper.padEnd(size);
}

/** One field of flaps. */
function Flap({ text, size, right = false, delay = 0 }: { text: string; size: number; right?: boolean; delay?: number }) {
  const target = fit(text, size, right);
  const [shown, setShown] = useState(() => " ".repeat(size));
  const current = useRef(shown);

  useEffect(() => {
    if (reducedMotion()) {
      current.current = target;
      setShown(target);
      return;
    }
    // how many more flips each letter makes before it lands: later letters a little longer
    const left = [...target].map((goal, i) => (current.current[i] === goal ? 0 : 3 + Math.floor(Math.random() * 5) + Math.floor(i / 4)));
    let timer = 0;
    const start = window.setTimeout(() => {
      timer = window.setInterval(() => {
        let busy = false;
        const next = [...target]
          .map((goal, i) => {
            if (left[i] > 1) {
              left[i] -= 1;
              busy = true;
              return RANDOM[Math.floor(Math.random() * RANDOM.length)];
            }
            left[i] = 0;
            return goal;
          })
          .join("");
        current.current = next;
        setShown(next);
        if (!busy) window.clearInterval(timer);
      }, TICK_MS);
    }, delay);
    return () => {
      window.clearTimeout(start);
      window.clearInterval(timer);
    };
  }, [target, delay]);

  return (
    <span className="cf-flap" aria-hidden="true">
      {[...shown].map((ch, i) => (
        // a new key per letter replays the flip
        <span key={`${i}${ch}`} className="cf-flap-c">
          {ch === " " ? " " : ch}
        </span>
      ))}
    </span>
  );
}

export type BoardRow = {
  key: string;
  /** the route, "from>to", for the map */
  route: string;
  item: string;
  from: string;
  to: string;
  profit: string;
  pct: string;
  status: string;
  fresh: boolean;
  /** the words a screen reader says for the row */
  label: string;
};

const COLS = [
  ["No", 2],
  ["Item", 22],
  ["Route", 7],
  ["Profit", 7],
  ["Margin", 4],
  ["Status", 7]
] as const;
/** a phone shows item, route and profit, with a shorter item name */
const PHONE = "(max-width: 760px)";
const PHONE_ITEM = 16;

const width = (n: number) => ({ "--n": n }) as CSSProperties;

function usePhone(): boolean {
  const [phone, setPhone] = useState(() => typeof window !== "undefined" && !!window.matchMedia?.(PHONE).matches);
  useEffect(() => {
    const query = window.matchMedia?.(PHONE);
    if (!query) return;
    const change = () => setPhone(query.matches);
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  }, []);
  return phone;
}

type Props = {
  rows: BoardRow[];
  /** a row was pointed at (null: none): the map lights its route */
  onHot?: (route: string | null) => void;
  onPick?: (key: string) => void;
};

export function FlapBoard({ rows, onHot, onPick }: Props) {
  const phone = usePhone();
  const size = (i: number) => (phone && i === 1 ? PHONE_ITEM : COLS[i][1]);
  return (
    <div className="cf-board-flaps" role="list">
      <div className="cf-flap-row is-head" aria-hidden="true">
        {COLS.map(([name], i) => (
          <span key={name} className={`cf-cell c${i}`} style={width(size(i))}>
            {name}
          </span>
        ))}
      </div>
      {rows.map((row, r) => {
        const delay = r * 80;
        const cells: Array<[string, boolean?]> = [
          [String(r + 1).padStart(2, "0")],
          [row.item],
          [`${codeOf(row.from)}>${codeOf(row.to)}`],
          [row.profit, true],
          [row.pct, true],
          [row.status]
        ];
        return (
          <button
            key={row.key}
            type="button"
            role="listitem"
            className={`cf-flap-row${row.fresh ? " is-fresh" : ""}`}
            aria-label={row.label}
            onMouseEnter={() => onHot?.(row.route)}
            onMouseLeave={() => onHot?.(null)}
            onFocus={() => onHot?.(row.route)}
            onBlur={() => onHot?.(null)}
            onClick={() => onPick?.(row.key)}
            disabled={!onPick}
          >
            {cells.map(([text, right], i) => (
              <span key={i} className={`cf-cell c${i}`} style={width(size(i))}>
                <Flap text={text} size={size(i)} right={right} delay={delay + i * 30} />
              </span>
            ))}
          </button>
        );
      })}
    </div>
  );
}
