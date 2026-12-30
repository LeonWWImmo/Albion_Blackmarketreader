// Landscape: the six cities as one horizon, each as high as the silver in its pot, under the sky of the open
// one. On its ground stands every deal as a line with all its numbers; the slider says what a piece may cost.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { InfoTip } from "@shared/ui/InfoTip";
import { calm, crestImage, useBox } from "@shared/looks/kit";
import { CITIES, short, silver, silverInPot, type City } from "../deals";
import { DealTable } from "./DealTable";
import { makeHorizon, paletteOf } from "./landscape";
import type { ViewProps } from "./LookBoard";
import "./land.css";

export function LandBoard({ deals, byCity, city, sort, onSort, phone, loading, choice, empty, onOpen, goTo, bought }: ViewProps) {
  const [frameRef, { width, height }, frame] = useBox<HTMLDivElement>();
  const [zonesRef, zones, zonesElement] = useBox<HTMLElement>();
  const [reach, setReach] = useState(1000);
  const groups = useMemo(() => new Map(CITIES.map((name) => [name, deals.filter((deal) => deal.city === name)])), [deals]);
  const pots = useMemo(() => new Map(CITIES.map((name) => [name, silverInPot(groups.get(name) ?? [])])), [groups]);
  const here: City | null = byCity ? city : null;
  const own = here ? (groups.get(here) ?? []) : deals;
  const look = paletteOf(here);

  // the slider runs evenly from price to price, from the cheapest deal to the dearest
  const [low, high] = useMemo(() => own.reduce(([min, max], deal) => [Math.min(min, deal.buy), Math.max(max, deal.buy)], [Infinity, 1]), [own]);
  const most = reach >= 1000 || low === Infinity ? Infinity : low * (high / low) ** (reach / 1000);
  const inReach = useMemo(() => (most === Infinity ? own : own.filter((deal) => deal.buy <= most)), [own, most]);

  // the page wears the country's colours
  useEffect(() => {
    const { style } = document.body;
    style.setProperty("--lk-ground", look.ground);
    style.setProperty("--lk-panel", look.sky[0]);
    style.setProperty("--lk-ink", look.ink);
    return () => ["--lk-ground", "--lk-panel", "--lk-ink"].forEach((name) => style.removeProperty(name));
  }, [look]);

  // another sky fades in over the old one
  const drawn = useRef<City | null | undefined>(undefined);
  useEffect(() => {
    if (!frame || !zonesElement || !width || !zones.width) return;
    const at = frame.getBoundingClientRect();
    const box = zonesElement.getBoundingClientRect();
    const layer = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    layer.setAttribute("viewBox", `0 0 ${width} ${height}`);
    layer.innerHTML = makeHorizon(pots, here, width, height, box.left - at.left, box.right - at.left, box.top - at.top + (phone ? 66 : 122), phone);
    const before = [...frame.children];
    const fades = drawn.current !== undefined && drawn.current !== here && !calm();
    if (drawn.current !== undefined) layer.classList.add("is-still");
    drawn.current = here;
    frame.append(layer);
    const clear = () => before.forEach((old) => old.remove());
    if (!fades) return clear();
    layer.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 450, easing: "ease" });
    const timer = window.setTimeout(clear, 470);
    return () => {
      window.clearTimeout(timer);
      clear();
    };
  }, [pots, here, width, height, zones, phone, frame, zonesElement]);

  return (
    <div className="ld">
      <div className="ld-scene" ref={frameRef} aria-hidden="true" />
      <nav className="hz" ref={zonesRef} aria-label="City">
        {CITIES.map((name) => {
          const count = groups.get(name)?.length ?? 0;
          return (
            <button key={name} type="button" className={`hz-zone${name === here ? " is-on" : ""}${here && name !== here ? " is-off" : ""}`} aria-pressed={name === here} title={name === here ? "Back to all cities" : `Only ${name}`} onClick={() => goTo(name === here ? null : name)}>
              <span className="hz-top"><img src={crestImage(name)} alt="" /><b>{name}</b></span>
              <strong>{loading ? "" : short(pots.get(name) ?? 0)}</strong>
              <small>{silver(count)} deal{count === 1 ? "" : "s"}</small>
            </button>
          );
        })}
      </nav>
      <section className="ld-list" aria-label="Every deal in reach">
        <div className="ld-line">
          <h2>
            {here ?? "All cities"} <span>{silver(inReach.length)} deals, {short(silverInPot(inReach))} silver a day</span>
            <InfoTip label="About the silver a day">The profit of every deal times the pieces the Black Market buys of it a day, on average. You share it with every other player. The higher a city&rsquo;s country, the more silver is in it.</InfoTip>
          </h2>
          {here ? <button type="button" className="ld-all" onClick={() => goTo(null)}>All cities</button> : null}
          <label>
            <span>A piece may cost <b>{most === Infinity ? "anything" : `up to ${short(most)}`}</b></span>
            <input type="range" min={0} max={1000} value={reach} aria-valuetext={most === Infinity ? "any price" : `up to ${silver(most)} silver`} style={{ "--at": `${reach / 10}%` } as CSSProperties} onChange={(event) => setReach(Number(event.target.value))} />
          </label>
        </div>
        {loading ? null : <DealTable deals={inReach} sort={sort} onSort={onSort} withCity={!here} choice={`${choice}|${here}`} empty={own.length ? <p>Everything here costs more. Move the slider to the right.</p> : empty} bought={bought} onOpen={onOpen} />}
      </section>
    </div>
  );
}
