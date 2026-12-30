// The day's focus as one bar: every craft of the plan as wide as the focus it takes, on its city's ground.
import type { CSSProperties } from "react";
import { CityMark, CutOut } from "@shared/paper/kit";
import { short, silver } from "../city-crafter/kit";
import { iconUrl } from "../price-checker/core/items";

type Piece = { row: { id: string; name: string; tier: number; enchant: number }; city: string; crafts: number; focus: number; total?: number };
type FocusRibbonProps = {
  lines: Piece[];
  budget: number;
  /** what lies in the rest of the bar */
  rest: string;
  onPick?: (line: Piece) => void;
  /** the free preview: every piece leads to sign in or premium */
  href?: string;
};

export function FocusRibbon({ lines, budget, rest, onPick, href }: FocusRibbonProps) {
  const spent = lines.reduce((sum, line) => sum + line.focus * line.crafts, 0);
  const whole = Math.max(budget, spent, 1);
  const left = whole - spent;
  const marks = [0, 0.25, 0.5, 0.75, 1].map((part) => silver(whole * part));
  return (
    <section className="fr" aria-label="Your focus today">
      <div className="fr-bar">
        {lines.map((line) => {
          const focus = line.focus * line.crafts;
          const text = `${line.crafts} × ${line.row.name} T${line.row.tier}.${line.row.enchant} in ${line.city}: ${silver(focus)} focus, +${silver(line.total ?? 0)}`;
          const inside = (
            <>
              <span className="fr-top"><CityMark city={line.city} size={18} /><b>× {line.crafts}</b></span>
              <CutOut id={line.row.id} spare={iconUrl(line.row.id)} eager />
              <strong>+{short(line.total ?? 0)}</strong>
              <small>{silver(focus)}</small>
            </>
          );
          const look = { className: "fr-piece", "data-city": line.city, style: { "--w": focus / whole } as CSSProperties, title: text, "aria-label": text };
          const key = `${line.row.id}-${line.city}`;
          return href ? <a key={key} href={href} {...look}>{inside}</a> : <button key={key} type="button" {...look} onClick={() => onPick?.(line)}>{inside}</button>;
        })}
        {left / whole > 0.004 ? (
          <div className={`fr-rest${left / whole < 0.12 ? " is-thin" : ""}`} style={{ "--w": left / whole } as CSSProperties}><span><b>{silver(left)}</b> focus {rest}</span></div>
        ) : null}
      </div>
      <p className="fr-axis" aria-hidden="true">{marks.map((mark, i) => <span key={i}>{mark}</span>)}</p>
    </section>
  );
}
