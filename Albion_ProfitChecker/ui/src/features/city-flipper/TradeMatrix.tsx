// The City Flipper's trade matrix: where you buy down the side, where you sell across the top (the
// Black Market last), each field the routes between the two. The brighter a field, the more silver
// its items make together. A click on a field, a row or a column filters the list below.
import { useState, type CSSProperties } from "react";
import { assetUrl } from "@shared/assets/assets";
import { CREST } from "../city-crafter/kit";
import { BLACK_MARKET } from "./core/flips";

/** Three letters per market, for narrow screens. */
const CODE: Record<string, string> = {
  Thetford: "THF",
  Lymhurst: "LYM",
  "Fort Sterling": "FST",
  Martlock: "MRT",
  Bridgewatch: "BRW",
  Caerleon: "CAE",
  Brecilien: "BRC",
  [BLACK_MARKET]: "BM"
};

/** a route: how many items, the best profit, all profits together, and its best items for the preview */
export type Pair = { count: number; best: number; total: number; top: Array<{ id: string; profit: number }> };
export const pairKey = (from: string, to: string) => `${from}>${to}`;

/** 48, 2.6k, 75k */
const compact = (n: number) => (n >= 9950 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(Math.round(n)));

function Market({ city }: { city: string }) {
  const crest = CREST[city];
  return (
    <>
      {crest ? <img className="cf-m-crest" src={assetUrl(crest)} alt="" width={22} height={22} /> : <i className={`cf-m-crest is-mark${city === BLACK_MARKET ? " is-bm" : ""}`}>{city === BLACK_MARKET ? "BM" : city.slice(0, 1)}</i>}
      <span className="cf-m-name">{city}</span>
      <span className="cf-m-code">{CODE[city] ?? city.slice(0, 3)}</span>
    </>
  );
}

type Props = {
  /** the markets in the snapshot */
  markets: string[];
  pairs: ReadonlyMap<string, Pair>;
  /** the city you buy in and the market you sell in, each "ALL" when open */
  from: string;
  to: string;
  onPick: (from: string, to: string) => void;
  /** an item's name and icon for the preview */
  nameOf?: (id: string) => string;
  iconOf?: (id: string) => string;
  /** without premium: the empty grid, nothing to click */
  locked?: boolean;
};

export function TradeMatrix({ markets, pairs, from, to, onPick, nameOf = (id) => id, iconOf, locked = false }: Props) {
  const [cross, setCross] = useState<[number, number] | null>(null);
  const buyers = markets.filter((m) => m !== BLACK_MARKET);
  const sellers = [...buyers, ...markets.filter((m) => m === BLACK_MARKET)];
  // the Black Market pays far more than the cities: each gets its own scale, and a log one, so a
  // route with ten times the silver is clearly brighter without making the rest look empty
  const scale = (bm: boolean) => {
    const totals = [...pairs].filter(([key]) => key.endsWith(`>${BLACK_MARKET}`) === bm).map(([, p]) => Math.log1p(p.total));
    const low = Math.min(...totals);
    return { low, span: Math.max(...totals) - low };
  };
  const scales = { city: scale(false), bm: scale(true) };
  const toggle = (row: string, col: string) => onPick(from === row && to === col ? "ALL" : row, from === row && to === col ? "ALL" : col);

  return (
    <div className={`cf-matrix${locked ? " is-locked" : ""}`} role="grid" aria-label="Routes: where you buy (rows) and where you sell (columns)" onMouseLeave={() => setCross(null)}>
      <div className="cf-mx-row is-head" role="row">
        <span className="cf-mx-corner" role="columnheader">
          <small>Buy in ↓</small>
          <small>Sell in →</small>
        </span>
        {sellers.map((col, c) => (
          <button
            key={col}
            type="button"
            role="columnheader"
            className={`cf-mx-head is-col${col === BLACK_MARKET ? " is-bm" : ""}${to === col ? " is-on" : ""}${cross?.[1] === c ? " is-cross" : ""}`}
            onClick={() => onPick(from, to === col ? "ALL" : col)}
            disabled={locked}
            aria-pressed={to === col}
            title={`Sell in ${col}`}
          >
            <Market city={col} />
          </button>
        ))}
      </div>
      {buyers.map((row, r) => (
        <div key={row} className="cf-mx-row" role="row">
          <button
            type="button"
            role="rowheader"
            className={`cf-mx-head is-row${from === row ? " is-on" : ""}${cross?.[0] === r ? " is-cross" : ""}`}
            onClick={() => onPick(from === row ? "ALL" : row, to)}
            disabled={locked}
            aria-pressed={from === row}
            title={`Buy in ${row}`}
          >
            <Market city={row} />
          </button>
          {sellers.map((col, c) => {
            const style = { "--d": `${(r + c) * 28}ms` } as CSSProperties;
            const bm = col === BLACK_MARKET ? " is-bm" : "";
            if (row === col) return <span key={col} className={`cf-mx-cell is-self${bm}`} style={style} role="gridcell" aria-label="Same market" />;
            const pair = pairs.get(pairKey(row, col));
            if (!pair) return <span key={col} className={`cf-mx-cell is-empty${bm}`} style={style} role="gridcell" aria-label={`${row} to ${col}: nothing`} />;
            const { low, span } = col === BLACK_MARKET ? scales.bm : scales.city;
            // the weakest route still shows; a lone route is full
            const heat = span > 0 ? 0.12 + (0.88 * (Math.log1p(pair.total) - low)) / span : 1;
            // the preview opens away from the edges
            const side = c >= sellers.length - 2 ? " is-left" : c === 0 ? " is-right" : "";
            const up = r >= buyers.length - 2 ? " is-up" : "";
            const on = (from === row || from === "ALL") && (to === col || to === "ALL");
            const picked = from === row && to === col;
            return (
              <button
                key={col}
                type="button"
                role="gridcell"
                className={`cf-mx-cell${bm}${heat > 0.72 ? " is-hot" : ""}${picked ? " is-on" : ""}${on ? "" : " is-off"}${cross && (cross[0] === r || cross[1] === c) ? " is-cross" : ""}`}
                style={{ ...style, "--h": heat.toFixed(3) } as CSSProperties}
                onMouseEnter={() => setCross([r, c])}
                onFocus={() => setCross([r, c])}
                onClick={() => toggle(row, col)}
                aria-pressed={picked}
                aria-label={`${row} to ${col}: ${pair.count} items, best +${compact(pair.best)}`}
              >
                <b>+{compact(pair.best)}</b>
                <small>
                  {pair.count} {pair.count === 1 ? "item" : "items"}
                </small>
                {/* phones: the count alone */}
                <i aria-hidden="true">{pair.count}</i>
                <span className={`cf-peek${side}${up}`} aria-hidden="true">
                  <span className="cf-peek-head">
                    {row} → {col}
                  </span>
                  {pair.top.map((t) => (
                    <span key={t.id} className="cf-peek-row">
                      {iconOf ? <img src={iconOf(t.id)} alt="" width={30} height={30} loading="lazy" /> : null}
                      <span>{nameOf(t.id)}</span>
                      <b>+{compact(t.profit)}</b>
                    </span>
                  ))}
                  {pair.count > pair.top.length ? <span className="cf-peek-more">+{pair.count - pair.top.length} more · click to see all</span> : null}
                </span>
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
