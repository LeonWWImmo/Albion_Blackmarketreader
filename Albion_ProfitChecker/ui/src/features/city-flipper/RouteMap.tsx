// The City Flipper's route map: the markets as nodes (not to scale), each item's best route as a
// thin line with small carts running from where you buy to where you sell. More items on a route =
// a thicker line and more carts. A click on a city buys only there; a row of the departure board
// lights its route.
import type { KeyboardEvent } from "react";
import { assetUrl } from "@shared/assets/assets";
import { CREST } from "../city-crafter/kit";
import { BLACK_MARKET } from "./core/flips";
import { codeOf } from "./FlapBoard";

export type Route = { from: string; to: string; count: number; best: number; bestPct: number };

/** Where each market sits on the map (viewBox 600 x 470): the royal cities around Caerleon. */
const POS: Record<string, [number, number]> = {
  Thetford: [70, 230],
  Lymhurst: [175, 70],
  "Fort Sterling": [425, 70],
  Martlock: [530, 230],
  Bridgewatch: [425, 390],
  Brecilien: [175, 390],
  Caerleon: [300, 185],
  [BLACK_MARKET]: [300, 295]
};

/** The line of one route: bent to its right, so A -> B and B -> A do not overlap. */
function arc(from: string, to: string): string | null {
  const a = POS[from];
  const b = POS[to];
  if (!a || !b) return null;
  const [mx, my] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const bend = 0.16;
  return `M ${a[0]} ${a[1]} Q ${mx - dy * bend} ${my + dx * bend} ${b[0]} ${b[1]}`;
}

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

type Props = {
  routes: Route[];
  /** markets in the snapshot */
  markets: string[];
  /** the city you buy in, or "ALL" */
  from: string;
  /** the route a board row points at ("from>to"), lit while the rest fades */
  hot?: string | null;
  onPick: (city: string) => void;
  /** a still picture (the preview without premium): no clicks */
  demo?: boolean;
};

export function RouteMap({ routes, markets, from, hot = null, onPick, demo = false }: Props) {
  const max = Math.max(1, ...routes.map((r) => r.count));
  const carts = !reducedMotion();
  const out = new Map<string, number>();
  for (const r of routes) out.set(r.from, (out.get(r.from) ?? 0) + r.count);
  const key = (event: KeyboardEvent, city: string) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onPick(city);
    }
  };

  return (
    <svg className={`cf-map${demo ? " is-demo" : ""}${hot ? " has-hot" : ""}`} viewBox="0 0 600 470" role="group" aria-label="Trade routes between the markets">
      <defs>
        <clipPath id="cf-crest">
          <circle r="15" />
        </clipPath>
      </defs>

      {routes.map((r) => {
        const d = arc(r.from, r.to);
        if (!d) return null;
        const id = `${r.from}>${r.to}`;
        const share = r.count / max;
        const dim = hot ? hot !== id : from !== "ALL" && r.from !== from;
        const duration = 5.5 - share * 2.5;
        const count = 1 + Math.round(share * 2);
        return (
          <g key={id} className={`cf-route${dim ? " is-dim" : ""}${hot === id ? " is-hot" : ""}${r.to === BLACK_MARKET ? " is-bm" : ""}`}>
            <title>{`${r.from} → ${r.to}: ${r.count} items`}</title>
            <path className="cf-line" d={d} style={{ strokeWidth: 0.75 + share * 2.25 }} />
            {carts
              ? Array.from({ length: count }, (_, i) => (
                  <circle key={i} className="cf-cart" r={hot === id ? 3.2 : 2.2}>
                    <animateMotion dur={`${duration}s`} begin={`${(-duration * i) / count}s`} repeatCount="indefinite" path={d} />
                  </circle>
                ))
              : null}
          </g>
        );
      })}

      {markets.map((city) => {
        const p = POS[city];
        if (!p) return null;
        const bm = city === BLACK_MARKET;
        const on = from === city;
        const crest = CREST[city];
        const sendable = !bm && !demo;
        const lit = hot ? hot.startsWith(`${city}>`) || hot.endsWith(`>${city}`) : false;
        return (
          <g
            key={city}
            className={`cf-node${on ? " is-on" : ""}${lit ? " is-lit" : ""}${bm ? " is-bm" : ""}${sendable ? " is-click" : ""}`}
            transform={`translate(${p[0]} ${p[1]})`}
            role={sendable ? "button" : undefined}
            tabIndex={sendable ? 0 : undefined}
            aria-pressed={sendable ? on : undefined}
            aria-label={sendable ? `Buy in ${city}` : undefined}
            onClick={sendable ? () => onPick(city) : undefined}
            onKeyDown={sendable ? (e) => key(e, city) : undefined}
          >
            <circle className="cf-node-disc" r="19" />
            {crest ? (
              <image href={assetUrl(crest)} x="-15" y="-15" width="30" height="30" clipPath="url(#cf-crest)" preserveAspectRatio="xMidYMid slice" />
            ) : (
              <text className="cf-node-mark" y="4">
                {bm ? "BM" : city.slice(0, 1)}
              </text>
            )}
            <text className="cf-node-name" y="36">
              {city}
            </text>
            <text className="cf-node-sub" y="50">
              {bm ? codeOf(city) : `${codeOf(city)} · ${out.get(city) ?? 0} out`}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
