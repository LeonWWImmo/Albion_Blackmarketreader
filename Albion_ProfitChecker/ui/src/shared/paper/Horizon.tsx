// The cities as one horizon: each with its own country (landscape.ts), as high as the number under it. A
// click picks a city; the sky is the picked one's.
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { PHONE_QUERY, useMediaQuery } from "@shared/hooks/useMediaQuery";
import { calm, crestImage, useBox } from "./kit";
import { makeHorizon } from "./landscape";
import "./horizon.css";

export type HorizonCity = { city: string; value: number; text: string; note: ReactNode; title?: string };
type HorizonProps = {
  cities: HorizonCity[];
  /** null: every city */
  picked: string | null;
  onPick?: (city: string) => void;
  /** without onPick: where the other cities lead (the free preview) */
  href?: string;
  label: string;
};

export function Horizon({ cities, picked, onPick, href, label }: HorizonProps) {
  const phone = useMediaQuery(PHONE_QUERY);
  const [frameRef, { width, height }, frame] = useBox<HTMLDivElement>();
  const order = cities.map(({ city }) => city).join("|");
  const values = cities.map(({ value }) => Math.round(value)).join("|");
  const pots = useMemo(() => new Map(order.split("|").map((city, i) => [city, Number(values.split("|")[i])])), [order, values]);
  // another sky fades in over the old one
  const drawn = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (!frame || !width) return;
    const side = phone ? 8 : 24;
    const layer = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    layer.setAttribute("viewBox", `0 0 ${width} ${height}`);
    layer.innerHTML = makeHorizon(pots, picked, width, height, side, width - side, height - (phone ? 56 : 84), phone);
    const before = [...frame.children];
    const fades = drawn.current !== undefined && drawn.current !== picked && !calm();
    if (drawn.current !== undefined) layer.classList.add("is-still");
    drawn.current = picked;
    frame.append(layer);
    const clear = () => before.forEach((old) => old.remove());
    if (!fades) return clear();
    layer.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 400, easing: "ease" });
    const timer = window.setTimeout(clear, 420);
    return () => {
      window.clearTimeout(timer);
      clear();
    };
  }, [pots, picked, width, height, phone, frame]);

  return (
    <section className="hz">
      <div className="hz-scene" ref={frameRef} aria-hidden="true" />
      <div className="hz-zones" role="group" aria-label={label} style={{ gridTemplateColumns: `repeat(${cities.length}, minmax(0, 1fr))` }}>
        {cities.map(({ city, text, note, title }) => {
          const on = city === picked;
          const inside = (
            <>
              <span className="hz-top">{city === "Brecilien" ? <i aria-hidden="true">B</i> : <img src={crestImage(city)} alt="" />}<b>{city}</b></span>
              <strong>{text}</strong>
              <small>{note}</small>
            </>
          );
          const look = `hz-zone${on ? " is-on" : picked ? " is-off" : ""}`;
          return onPick || on ? (
            <button key={city} type="button" data-city={city} className={look} aria-pressed={on} title={title} onClick={() => onPick?.(city)}>{inside}</button>
          ) : (
            <a key={city} data-city={city} className={look} href={href} title={title}>{inside}</a>
          );
        })}
      </div>
    </section>
  );
}
