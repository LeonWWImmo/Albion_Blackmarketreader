// What the looks share: item pictures without their frame, numbers that count up, the coloured crests.
import { useEffect, useLayoutEffect, useRef, useState, type SyntheticEvent } from "react";

/** The kind of an item, without tier and enchantment: its picture is the same in every tier. */
export const kindOf = (id: string) => id.replace(/^T\d_/, "").replace(/@\d$/, "").replace(/_LEVEL\d$/, "");
export const cutOut = (id: string, large?: boolean) => `/itemicons/cut/${kindOf(id)}${large ? "-l" : ""}.avif`;
const gamePicture = (id: string) => `https://render.albiononline.com/v1/item/${id}.png?size=217`;

/** An item without its frame; one we have not cut out shows the game's picture, framed. */
export function CutOut({ id, large, eager, spare, className = "" }: { id: string; large?: boolean; eager?: boolean; spare?: string; className?: string }) {
  const onError = (event: SyntheticEvent<HTMLImageElement>) => {
    const img = event.currentTarget;
    const tried = Number(img.dataset.spare ?? 0);
    const next = [spare, gamePicture(id)].filter(Boolean)[tried];
    if (!next) return;
    img.dataset.spare = String(tried + 1);
    img.classList.add("is-framed");
    img.src = next;
  };
  return <img key={kindOf(id)} className={`cut ${className}`} src={cutOut(id, large)} alt="" loading={eager ? "eager" : "lazy"} decoding="async" draggable={false} onError={onError} />;
}

export const crestImage = (city: string) => `/picture/crests/${city.toLowerCase().replace(/ /g, "-")}.webp`;

/** A city's crest (Brecilien and the Black Market have none: a mark). */
export function CityMark({ city, size = 22 }: { city: string; size?: number }) {
  if (city === "Brecilien" || city === "Black Market")
    return <i className={`city-mark${city === "Brecilien" ? "" : " is-bm"}`} data-city={city} style={{ width: size, height: size, fontSize: size * (city === "Brecilien" ? 0.62 : 0.48) }} aria-hidden="true">{city === "Brecilien" ? "B" : "BM"}</i>;
  return <img className="city-mark" src={crestImage(city)} alt="" style={{ width: size, height: size * 1.12 }} loading="lazy" />;
}

export const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A number that runs to its new value. */
export function Count({ value, format }: { value: number; format: (value: number) => string }) {
  const [shown, setShown] = useState(value);
  const now = useRef(value);
  useEffect(() => {
    const from = now.current;
    if (from === value) return;
    if (calm() || document.hidden) {
      now.current = value;
      setShown(value);
      return;
    }
    const start = performance.now();
    let frame = requestAnimationFrame(function step(time) {
      const part = Math.min(1, Math.max(0, time - start) / 550);
      now.current = part < 1 ? from + (value - from) * (1 - (1 - part) ** 4) : value;
      setShown(now.current);
      if (part < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <>{format(shown)}</>;
}

/** The size of an element, kept up to date: [its ref, the size, the element]. */
export function useBox<T extends Element>() {
  const [element, setElement] = useState<T | null>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    if (!element) return;
    const read = () => {
      const { width, height } = element.getBoundingClientRect();
      setBox((old) => (Math.abs(old.width - width) < 1 && Math.abs(old.height - height) < 1 ? old : { width, height }));
    };
    read();
    const observer = new ResizeObserver(read);
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return [setElement, box, element] as const;
}

/** What a player marked as bought today, by key: kept in this browser, per server and day. */
export type Bought = Record<string, { cost: number; gain: number }>;
export function useBought(region: string) {
  const key = `bmr-bought:${region}`;
  const day = new Date().toISOString().slice(0, 10);
  const read = (): Bought => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? "null") as { day: string; items: Bought } | null;
      return saved?.day === day ? saved.items : {};
    } catch {
      return {};
    }
  };
  const [bought, setBought] = useState(read);
  useEffect(() => setBought(read()), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const mark = (item: string, entry: { cost: number; gain: number } | null) => {
    const next = { ...bought };
    if (entry) next[item] = entry;
    else delete next[item];
    setBought(next);
    try {
      localStorage.setItem(key, JSON.stringify({ day, items: next }));
    } catch {
      // private mode: it stays for this visit
    }
  };
  return { bought, mark };
}
