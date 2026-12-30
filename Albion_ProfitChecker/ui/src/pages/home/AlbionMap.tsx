// Albion as a picture (scripts/home-map.mjs), by day in the light look and by night in the dark ones. On it today's best deal of
// one city after the other rides the real road to the Black Market. A click on a city shows its deal.
import { useEffect, useMemo, useRef, useState } from "react";
import { calm, crestImage, cutOut } from "@shared/paper/kit";
import { signed, type Deal } from "../../features/dashboard/deals";
import map from "./albion.json";

type Point = [number, number];
const [W, H] = map.size;
const PLACES = map.places as unknown as Record<string, { at: Point; road: Point[] }>;
const MARKET = PLACES.Caerleon.at;
/** ms: on the road, and how long it stands there before the next one leaves */
const RIDE = 2600;
const REST = 4200;
/** after a click the visitor's own pick stays longer */
const REST_PICKED = 14000;

/** A smooth line through the points. */
function smooth(points: Point[]): string {
  let d = `M${points[0]}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const [a, b, c, e] = [points[i - 1] ?? points[i], points[i], points[i + 1], points[i + 2] ?? points[i + 1]];
    d += `C${b[0] + (c[0] - a[0]) / 6} ${b[1] + (c[1] - a[1]) / 6} ${c[0] - (e[0] - b[0]) / 6} ${c[1] - (e[1] - b[1]) / 6} ${c}`;
  }
  return d;
}
const share = ([x, y]: Point) => ({ left: `${((x / W) * 100).toFixed(2)}%`, top: `${((y / H) * 100).toFixed(2)}%` });

type AlbionMapProps = { deals: Deal[]; at: number; onAt: (index: number) => void };

export function AlbionMap({ deals, at, onAt }: AlbionMapProps) {
  const deal = deals[at] as Deal | undefined;
  const box = useRef<HTMLDivElement>(null);
  const road = useRef<SVGPathElement>(null);
  const done = useRef<SVGPathElement>(null);
  const cargo = useRef<SVGGElement>(null);
  const picked = useRef(false);
  const [seen, setSeen] = useState(true);
  const [there, setThere] = useState(false);
  const line = useMemo(() => (deal ? smooth(PLACES[deal.city].road) : ""), [deal]);

  // it only rides while somebody can see it
  useEffect(() => {
    if (!box.current) return;
    const watch = new IntersectionObserver(([entry]) => setSeen(entry.isIntersecting), { threshold: 0.2 });
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    const [way, trail, load] = [road.current, done.current, cargo.current];
    if (!deal || !way || !trail || !load || !seen) return;
    const long = way.getTotalLength();
    const show = (part: number) => {
      const point = way.getPointAtLength(long * part);
      load.setAttribute("transform", `translate(${point.x} ${point.y - 26})`);
      trail.style.strokeDashoffset = String(1 - part);
    };
    if (calm()) {
      show(1);
      setThere(true);
      return;
    }
    setThere(false);
    show(0);
    let frame = 0;
    let timer = 0;
    let start = 0;
    const step = (now: number) => {
      start ||= now;
      const t = Math.min(1, (now - start) / RIDE);
      show(t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
      if (t < 1) frame = requestAnimationFrame(step);
      else {
        setThere(true);
        timer = window.setTimeout(() => {
          picked.current = false;
          if (deals.length > 1) onAt((at + 1) % deals.length);
        }, picked.current ? REST_PICKED : REST);
      }
    };
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [deal, deals, at, onAt, seen]);

  return (
    <div className={`hm-map${there ? " is-there" : ""}`} ref={box}>
      {/* both pictures are lazy and only one is ever shown, so only that one loads */}
      <div className="hm-land" role="img" aria-label="Map of the royal continent of Albion Online with its cities" />
      <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        {deal ? (
          <g data-city={deal.city}>
            <path ref={road} className="hm-road" d={line} />
            <path ref={done} className="hm-trail" d={line} pathLength={1} />
            <g ref={cargo} className="hm-cargo">
              <circle r="46" />
              <image key={deal.key} href={cutOut(deal.id)} x="-36" y="-36" width="72" height="72" />
            </g>
          </g>
        ) : null}
      </svg>
      {Object.entries(PLACES).map(([city, place]) => {
        if (city === "Caerleon" || city === "Brecilien") return null;
        const index = deals.findIndex((one) => one.city === city);
        return (
          <button
            key={city}
            type="button"
            data-city={city}
            className={`hm-city${index === at && deal ? " is-on" : ""}`}
            style={share(place.at)}
            disabled={index < 0}
            aria-pressed={index === at}
            title={index < 0 ? undefined : `Today's best deal from ${city}`}
            onClick={() => {
              picked.current = true;
              onAt(index);
            }}
          >
            <img src={crestImage(city)} alt="" />
            <span>{city}</span>
          </button>
        );
      })}
      <div className="hm-market" style={share(MARKET)}>
        <b>Black Market</b>
        <strong aria-hidden="true">{deal ? signed(deal.gain) : ""}</strong>
      </div>
    </div>
  );
}
