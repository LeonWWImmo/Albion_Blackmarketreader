// The City Flipper's route map: the markets as nodes (not to scale), the flips grouped by route as
// glowing arcs. Thicker = more items take that route; the dashes run from where you buy to where
// you sell. A click on a city buys only there.
import type { KeyboardEvent } from "react";
import { assetUrl } from "@shared/assets/assets";
import { CREST, short } from "../city-crafter/kit";
import { BLACK_MARKET } from "./core/flips";

export type Route = { from: string; to: string; count: number; best: number; bestPct: number };

/** Where each market sits on the map (viewBox 1000 x 500): the royal cities around Caerleon. */
const POS: Record<string, [number, number]> = {
  Thetford: [120, 250],
  Lymhurst: [300, 86],
  "Fort Sterling": [700, 86],
  Martlock: [880, 250],
  Bridgewatch: [700, 414],
  Brecilien: [300, 414],
  Caerleon: [500, 196],
  [BLACK_MARKET]: [500, 330]
};

/** The arc of one route: bent to its right, so A -> B and B -> A do not overlap. */
function arc(from: string, to: string): string | null {
  const a = POS[from];
  const b = POS[to];
  if (!a || !b) return null;
  const [mx, my] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const bend = 0.2;
  return `M ${a[0]} ${a[1]} Q ${mx - dy * bend} ${my + dx * bend} ${b[0]} ${b[1]}`;
}

type Props = {
  routes: Route[];
  /** markets in the snapshot */
  markets: string[];
  /** the city you buy in, or "ALL" */
  from: string;
  onPick: (city: string) => void;
  /** a still picture (the preview without premium): no clicks */
  demo?: boolean;
};

export function RouteMap({ routes, markets, from, onPick, demo = false }: Props) {
  const max = Math.max(1, ...routes.map((r) => r.count));
  const out = new Map<string, number>();
  const into = new Map<string, number>();
  for (const r of routes) {
    out.set(r.from, (out.get(r.from) ?? 0) + r.count);
    into.set(r.to, (into.get(r.to) ?? 0) + r.count);
  }
  const key = (event: KeyboardEvent, city: string) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onPick(city);
    }
  };

  return (
    <svg className={`cf-map${demo ? " is-demo" : ""}`} viewBox="0 0 1000 500" role="group" aria-label="Trade routes between the markets">
      <defs>
        <radialGradient id="cf-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="rgba(224,178,82,0.22)" />
          <stop offset="100%" stopColor="rgba(224,178,82,0)" />
        </radialGradient>
        <linearGradient id="cf-arc" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0%" stopColor="#e0b252" />
          <stop offset="100%" stopColor="#4ade80" />
        </linearGradient>
        <clipPath id="cf-crest">
          <circle r="22" />
        </clipPath>
      </defs>

      <ellipse cx="500" cy="262" rx="330" ry="190" fill="url(#cf-glow)" />
      <ellipse className="cf-ring" cx="500" cy="250" rx="390" ry="170" />
      <ellipse className="cf-ring is-inner" cx="500" cy="262" rx="210" ry="96" />

      {routes.map((r) => {
        const d = arc(r.from, r.to);
        if (!d) return null;
        const width = 1.5 + (r.count / max) * 9;
        const dim = from !== "ALL" && r.from !== from;
        return (
          <g key={`${r.from}>${r.to}`} className={`cf-route${dim ? " is-dim" : ""}${r.to === BLACK_MARKET ? " is-bm" : ""}`}>
            <title>{`${r.from} → ${r.to}: ${r.count} items, best +${short(r.best)} (${Math.round(r.bestPct)} %)`}</title>
            <path className="cf-arc" d={d} style={{ strokeWidth: width }} />
            <path className="cf-flow" d={d} style={{ strokeWidth: Math.max(1.5, width * 0.45), animationDuration: `${Math.max(1.2, 4 - (r.count / max) * 2.6)}s` }} />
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
        return (
          <g
            key={city}
            className={`cf-node${on ? " is-on" : ""}${bm ? " is-bm" : ""}${sendable ? " is-click" : ""}`}
            transform={`translate(${p[0]} ${p[1]})`}
            role={sendable ? "button" : undefined}
            tabIndex={sendable ? 0 : undefined}
            aria-pressed={sendable ? on : undefined}
            aria-label={sendable ? `Buy in ${city}` : undefined}
            onClick={sendable ? () => onPick(city) : undefined}
            onKeyDown={sendable ? (e) => key(e, city) : undefined}
          >
            <circle className="cf-node-halo" r="40" />
            <circle className="cf-node-disc" r="30" />
            {crest ? (
              <image href={assetUrl(crest)} x="-22" y="-22" width="44" height="44" clipPath="url(#cf-crest)" preserveAspectRatio="xMidYMid slice" />
            ) : (
              <text className="cf-node-mark" y="7">
                {bm ? "BM" : city.slice(0, 1)}
              </text>
            )}
            <text className="cf-node-name" y="52">
              {city}
            </text>
            <text className="cf-node-sub" y="68">
              {bm ? `${into.get(city) ?? 0} items in` : `${out.get(city) ?? 0} out · ${into.get(city) ?? 0} in`}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
