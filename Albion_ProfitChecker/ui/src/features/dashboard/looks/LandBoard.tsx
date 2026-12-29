// Landscape: the open city as its own country, each deal a tree, crag or tower in it. The slider says how
// much silver a piece may cost: what is dearer fades. Under the scene stands every deal in reach as a list.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { InfoTip } from "@shared/ui/InfoTip";
import { calm, Count, crestImage, useBox } from "@shared/looks/kit";
import { DealList } from "../CityBoard";
import { CITIES, percent, short, signed, silver, silverInPot, type City } from "../deals";
import { makeScene, paletteOf } from "./landscape";
import type { ViewProps } from "./LookBoard";
import "./land.css";

export function LandBoard({ deals, byCity, city, sort, region, span, phone, loading, choice, empty, openKey, onOpen, onToast, goTo }: ViewProps) {
  const [frameRef, { width, height }, frame] = useBox<HTMLDivElement>();
  const [reach, setReach] = useState(620);
  const [pickedKey, setPickedKey] = useState<string | null>(null);
  const pots = useMemo(() => new Map(CITIES.map((name) => [name, silverInPot(deals.filter((deal) => deal.city === name))])), [deals]);
  const fullest = CITIES.reduce((best, name) => ((pots.get(name) ?? 0) > (pots.get(best) ?? 0) ? name : best), CITIES[1] as City);
  const here: City | null = byCity ? (city ?? fullest) : null;
  const own = useMemo(() => (here ? deals.filter((deal) => deal.city === here) : deals), [deals, here]);
  const look = paletteOf(here);
  const scene = useMemo(() => (width && height ? makeScene(own, here, width, height, phone ? 204 : 262, phone) : null), [own, here, width, height, phone]);

  const most = scene ? scene.priceAt(reach / 1000) : Infinity;
  const inReach = useMemo(() => own.filter((deal) => deal.buy <= most), [own, most]);
  const standing = scene?.list.filter((deal) => deal.buy <= most) ?? [];
  const picked = standing.find((deal) => deal.key === pickedKey) ?? standing.reduce((best, deal) => (best && best.gain * best.sold >= deal.gain * deal.sold ? best : deal), standing[0]) ?? null;

  // the page wears the country's colours
  useEffect(() => {
    const { style } = document.body;
    style.setProperty("--lk-ground", look.ground);
    style.setProperty("--lk-panel", look.sky[0]);
    style.setProperty("--lk-ink", look.ink);
    return () => ["--lk-ground", "--lk-panel", "--lk-ink"].forEach((name) => style.removeProperty(name));
  }, [look]);

  // a new country fades in over the old one
  const drawn = useRef<string | null>(null);
  useEffect(() => {
    if (!scene || !frame) return;
    const layer = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    layer.setAttribute("viewBox", `0 0 ${width} ${height}`);
    layer.innerHTML = scene.svg;
    const before = [...frame.children];
    const fades = drawn.current !== null && drawn.current !== here && !calm();
    drawn.current = here;
    frame.append(layer);
    if (!fades) {
      before.forEach((old) => old.remove());
      if (before.length) layer.classList.add("is-still");
      return;
    }
    layer.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 600, easing: "ease" });
    const timer = window.setTimeout(() => before.forEach((old) => old.remove()), 620);
    return () => {
      window.clearTimeout(timer);
      before.forEach((old) => old.remove());
    };
  }, [scene]); // eslint-disable-line react-hooks/exhaustive-deps

  const pickedNow = picked?.key;
  useEffect(() => {
    frame?.querySelectorAll<SVGGElement>("svg:last-child .pk").forEach((element) => {
      const deal = scene?.list[Number(element.dataset.i)];
      element.classList.toggle("is-far", Boolean(deal && deal.buy > most));
      element.classList.toggle("is-on", Boolean(deal && deal.key === pickedNow));
    });
  }, [scene, most, pickedNow, frame]);

  useEffect(() => {
    if (phone || calm()) return;
    const onMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const by = event.clientX / window.innerWidth - 0.5;
      frame?.querySelectorAll<SVGGElement>("svg:last-child [data-move]").forEach((layer) => {
        layer.style.transform = `translateX(${(-by * Number(layer.dataset.move)).toFixed(1)}px)`;
      });
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, [phone, frame]);

  const tab = (name: City | null) => (
    <button key={name ?? "all"} type="button" className={name === here ? "is-on" : ""} aria-pressed={name === here} aria-label={name ?? "All cities"} onClick={() => goTo(name)}>
      {name ? <img src={crestImage(name)} alt="" /> : <i>All</i>}
      <span><b>{name ?? "All cities"}</b><small>{short(name ? (pots.get(name) ?? 0) : silverInPot(deals))} a day</small></span>
    </button>
  );
  const toPick = () => document.querySelector(".ld-list")?.scrollIntoView({ behavior: calm() ? "auto" : "smooth" });

  return (
    <div className="ld">
      <div
        className="ld-scene"
        ref={frameRef}
        aria-hidden="true"
        onClick={(event) => {
          const element = (event.target as Element).closest<SVGGElement>(".pk");
          const deal = element && scene?.list[Number(element.dataset.i)];
          if (!deal || !scene) return;
          // the picked one opens; a dear one pulls the slider up to its price
          if (deal.key === pickedNow) return onOpen(deal);
          setPickedKey(deal.key);
          if (deal.buy > most) setReach(Math.min(1000, Math.ceil(scene.partOf(deal) * 1000) + 3));
        }}
      />
      <div className="ld-hero">
        <h2>{here ?? "All cities"}</h2>
        <b>{loading ? "" : <Count value={silverInPot(own)} format={short} />}</b>
        <p>
          silver a day waits in {silver(own.length)} deal{own.length === 1 ? "" : "s"}
          <InfoTip label="About the silver a day">The profit of every deal times the pieces the Black Market buys of it a day, on average. You share it with every other player. The higher something stands, the more silver a day it brings.</InfoTip>
        </p>
      </div>
      {picked ? (
        <section className="ld-pick" aria-live="polite" aria-label="Picked deal">
          <h3>{picked.name} {picked.level}</h3>
          <strong>{sort === "percent" ? percent(picked.percent) : signed(picked.gain)}</strong>
          <dl>
            <dt>Buy in {picked.city}</dt><dd data-src={picked.from?.buy}>{silver(picked.buy)}</dd>
            <dt>Black Market</dt><dd data-src={picked.from?.sell}>{silver(picked.sell)}</dd>
            <dt>Sold a day</dt><dd>{silver(picked.sold)}</dd>
          </dl>
          <button type="button" onClick={() => onOpen(picked)}>Open the deal</button>
        </section>
      ) : loading ? null : !own.length ? <div className="ld-pick is-empty fl-none">{empty}</div> : null}
      <div className="ld-foot">
        <input type="range" min={0} max={1000} value={reach} aria-label="Silver a piece may cost" aria-valuetext={most === Infinity ? "any price" : `up to ${silver(most)} silver`} style={{ "--at": `${reach / 10}%` } as CSSProperties} onChange={(event) => setReach(Number(event.target.value))} />
        <p>
          <span>A piece may cost {most === Infinity ? <b>anything</b> : <>up to <b>{short(most)}</b></>}</span>
          <button type="button" onClick={toPick}><b>{silver(inReach.length)}</b> deals in reach, show the list</button>
        </p>
        <nav aria-label="City">{[null, ...CITIES].map(tab)}</nav>
      </div>
      <section className="ld-list" aria-label="Every deal in reach">
        <h2>{silver(inReach.length)} deals in {here ?? "all cities"}{most === Infinity ? "" : ` up to ${short(most)}`}</h2>
        <div className="fl-city is-open">
          <DealList deals={inReach} sort={sort} region={region} span={span} phone loading={loading} choice={choice} openKey={openKey} onOpen={onOpen} onToast={onToast} empty={own.length ? <p>Everything here costs more. Move the slider to the right.</p> : empty} withCity={!here} />
        </div>
      </section>
    </div>
  );
}
