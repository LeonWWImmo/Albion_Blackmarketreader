// Each tool's face on the homepage: a small drawing of what it does, from the tool's own shapes. Drawings carry no numbers
// except the real ones of today (deals, gold).
import { useEffect, useRef, type CSSProperties } from "react";
import { CityMark, CutOut, crestImage, useBox } from "@shared/paper/kit";
import { RollNumber } from "@shared/paper/RollNumber";
import { signed, type Deal } from "../../features/dashboard/deals";
import { useGoldHistory } from "../../features/gold-tracker/useGoldHistory";
import type { RegionId } from "@shared/region/regions";

const css = (vars: Record<string, string | number>) => vars as CSSProperties;

export function DealsFace({ deals }: { deals: Deal[] }) {
  return (
    <ol className="fc-deals" aria-label="Today's best deals">
      {deals.map((deal) => (
        <li key={deal.key}>
          <CutOut id={deal.id} />
          <span>
            <b>{deal.name}</b>
            <small><CityMark city={deal.city} size={15} />{deal.city}, {deal.level}</small>
          </span>
          <strong>{signed(deal.gain)}</strong>
        </li>
      ))}
    </ol>
  );
}

export function RouteFace() {
  return (
    <div className="fc-route" aria-hidden="true">
      <svg viewBox="0 0 400 200" preserveAspectRatio="none"><path pathLength={1} d="M88 128C140 60 250 60 312 104" /></svg>
      <img src={crestImage("Martlock")} alt="" style={{ left: "22%", top: "64%" }} />
      <img src={crestImage("Lymhurst")} alt="" style={{ left: "78%", top: "52%" }} />
    </div>
  );
}

const STEPS = [0, 1, 2, 3];
export function LadderFace() {
  return (
    <div className="fc-ladder" aria-hidden="true">
      {STEPS.map((step) => (
        <span key={step} style={css({ "--s": step })} data-e={step}>
          <CutOut id="T6_MAIN_SWORD" />
          <b>.{step}</b>
        </span>
      ))}
    </div>
  );
}

export function PlanFace() {
  return (
    <div className="fc-plan" aria-hidden="true">
      <span><CutOut id="T5_METALBAR" /></span>
      <span><CutOut id="T5_LEATHER" /></span>
      <svg viewBox="0 0 100 60" preserveAspectRatio="none"><path d="M0 14H50V46H100M0 46H50" /></svg>
      <span className="is-made"><CutOut id="T5_2H_CROSSBOW" large /></span>
    </div>
  );
}

const HEAT = [-3, -1, 2, 1, -2, -1, 3, 2, 1, -1, -2, 1, 4, 2, 1, -3, -1, 1, 3, -1, -2, -1, 2, 1, -2];
export function HeatFace() {
  return (
    <div className="fc-heat" aria-hidden="true">
      {HEAT.map((heat, i) => <i key={i} className={heat > 0 ? "is-up" : ""} style={css({ "--h": `${12 + Math.abs(heat) * 13}%`, "--i": (i % 5) + Math.floor(i / 5) })} />)}
    </div>
  );
}

export function PotsFace() {
  return (
    <div className="fc-pots" aria-hidden="true">
      {[18, 38, 62, 90].map((fill, i) => <span key={fill} style={css({ "--fill": `${fill}%`, "--i": i })}><CutOut id="T4_METALBAR" /></span>)}
    </div>
  );
}

const SHELF = ["T7_MEAL_OMELETTE", "T4_POTION_HEAL", "T8_MEAL_STEW", "T4_POTION_BERSERK", "T7_MEAL_PIE"];
export function ShelfFace() {
  return <div className="fc-shelf" aria-hidden="true">{SHELF.map((id) => <span key={id}><CutOut id={id} /><i /></span>)}</div>;
}

const LANDS = new Map([["Bridgewatch", 6], ["Fort Sterling", 8], ["Lymhurst", 7], ["Martlock", 5], ["Thetford", 9]]);
/** The horizon of the City Crafter; its drawing code comes once the tile is near. */
export function HorizonFace() {
  const [ref, { width, height }] = useBox<HTMLDivElement>();
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el || !width) return;
    let alive = true;
    const watch = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      watch.disconnect();
      void import("@shared/paper/landscape").then(({ makeHorizon }) => {
        if (alive) el.innerHTML = `<svg viewBox="0 0 ${Math.round(width)} ${Math.round(height)}">${makeHorizon(LANDS, "Lymhurst", width, height, 10, width - 10, height - 18, width < 420)}</svg>`;
      }, () => undefined);
    }, { rootMargin: "300px" });
    watch.observe(el);
    return () => {
      alive = false;
      watch.disconnect();
    };
  }, [width, height]);
  return <div className="fc-horizon" aria-hidden="true" ref={(el) => { ref(el); box.current = el; }} />;
}

const DAY = ["T4_SHOES_LEATHER_HELL", "T6_HEAD_PLATE_AVALON", "T5_2H_BOW", "T4_CAPE"];
export function DayFace() {
  return (
    <ol className="fc-day" aria-hidden="true">
      {DAY.map((id, i) => <li key={id} style={css({ "--w": 5 - i })}><i>{i + 1}</i><CutOut id={id} /></li>)}
    </ol>
  );
}

/** Hanging tags: the cheaper, the lower (Price Checker). */
const TAGS: [string, number][] = [["Thetford", 78], ["Lymhurst", 56], ["Bridgewatch", 40], ["Martlock", 24], ["Fort Sterling", 10]];
export function TagsFace() {
  return (
    <div className="fc-tags" aria-hidden="true">
      {TAGS.map(([city, low], i) => <span key={city} className={i ? "" : "is-best"} style={css({ "--low": low })}><img src={crestImage(city)} alt="" /></span>)}
    </div>
  );
}

const thin = (points: ReadonlyArray<readonly [number, number]>) => points.filter((_, i) => i % 4 === 0 || i === points.length - 1);
export function GoldFace({ region, name }: { region: RegionId; name: string }) {
  const { data } = useGoldHistory(region);
  const points = data ? thin(data.points.slice(-24 * 14) as [number, number][]) : [];
  const now = points[points.length - 1]?.[1];
  let line = "";
  if (points.length > 1) {
    const prices = points.map(([, price]) => price);
    const [low, high] = [Math.min(...prices), Math.max(...prices)];
    line = points.map(([, price], i) => `${i ? "L" : "M"}${((i / (points.length - 1)) * 400).toFixed(1)} ${(8 + (1 - (price - low) / (high - low || 1)) * 84).toFixed(1)}`).join("");
  }
  return (
    <div className="fc-gold">
      {now ? <RollNumber gold value={Math.round(now).toLocaleString("de-DE")} /> : <span className="fc-gold-wait" />}
      <small>{now ? `silver for one gold on ${name}, right now` : " "}</small>
      <svg viewBox="0 0 400 100" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="fc-pour" x1="0" y1="0" x2="0" y2="1"><stop offset="0" /><stop offset="1" /></linearGradient></defs>
        {line ? <><path className="is-area" d={`${line}V100H0Z`} /><path className="is-line" d={line} vectorEffect="non-scaling-stroke" /></> : null}
      </svg>
    </div>
  );
}

export function ChestFace() {
  return (
    <div className="fc-chest" aria-hidden="true">
      <span className="fc-box"><i /></span>
      <span className="fc-bar">{[34, 24, 24, 18].map((part, i) => <i key={i} style={css({ "--p": part, "--c": [152, 250, 312, 72][i] })} />)}</span>
    </div>
  );
}

export function BannersFace() {
  return <div className="fc-banners" aria-hidden="true">{[24, 250, 152, 312, 72].map((hue, i) => <span key={hue} style={css({ "--cloth": hue, "--i": i })}><i>{i + 1}</i></span>)}</div>;
}

export function IslandFace() {
  return (
    <svg className="fc-island" viewBox="0 0 240 130" aria-hidden="true">
      <path d="M120 38 226 84 120 126 14 84Z" fill="#7a5638" /><path d="M120 30 226 76 120 118 14 76Z" fill="#5fa35a" />
      {[[70, 72], [98, 84], [126, 96], [98, 60], [126, 72], [154, 84]].map(([x, y], i) => <path key={i} d={`M${x} ${y - 9}l20 9-20 9-20-9Z`} fill={i % 2 ? "#d9b04c" : "#8c6239"} />)}
      <path d="M160 42v22l22 10V52Z" fill="#cdb48c" /><path d="M204 42v22l-22 10V52Z" fill="#a98d64" /><path d="M160 42l22-22 22 22-22 10Z" fill="#a5432f" />
    </svg>
  );
}
