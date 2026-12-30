// The cities as tabs over a list, each with the one number that says how much is in it. The line under a tab
// is the city's colour; the picked one is filled with it.
import type { ReactNode } from "react";
import { crestImage } from "./kit";
import "./cityTabs.css";

type CityTabsProps<C extends string> = {
  cities: readonly C[];
  /** null: every city */
  city: C | null;
  onCity: (city: C | null) => void;
  /** the number under a name; null for all of them */
  note: (city: C | null) => ReactNode;
  label?: string;
  /** what a city's tab says under the pointer; its name when not given */
  title?: (city: C) => string;
};

export function CityTabs<C extends string>({ cities, city, onCity, note, label = "City", title }: CityTabsProps<C>) {
  return (
    <nav className="ct" aria-label={label} style={{ "--ct-n": cities.length } as React.CSSProperties}>
      <button type="button" className={city ? "" : "is-on"} aria-pressed={!city} onClick={() => onCity(null)}>
        <b>All</b>
        <small>{note(null)}</small>
      </button>
      {cities.map((name) => (
        <button key={name} type="button" data-city={name} className={name === city ? "is-on" : ""} aria-pressed={name === city} title={title ? title(name) : name} onClick={() => onCity(name === city ? null : name)}>
          {name === "Brecilien" ? <i aria-hidden="true">B</i> : <img src={crestImage(name)} alt="" />}
          <b>{name}</b>
          <small>{note(name)}</small>
        </button>
      ))}
    </nav>
  );
}
