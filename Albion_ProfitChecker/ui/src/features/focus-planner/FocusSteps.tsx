// The top of the Focus Planner: what you spend and what it brings, then the day's plan as numbered steps.
import { Fragment, type CSSProperties, type ReactNode } from "react";
import { CityMark, CutOut } from "@shared/paper/kit";
import { InfoTip } from "@shared/ui/InfoTip";
import { INFO, short, silver } from "../city-crafter/kit";
import { iconUrl } from "../price-checker/core/items";

type HeadProps = {
  budget: number;
  /** missing in the free preview, which only knows the presets */
  onBudget?: (budget: number) => void;
  presets: number[];
  onPreset: (budget: number) => void;
  total: number;
  used: number;
  crafts: number;
  /** the way to the player's specs */
  specs: ReactNode;
};

export function FocusHead({ budget, onBudget, presets, onPreset, total, used, crafts, specs }: HeadProps) {
  const left = Math.max(0, budget - used);
  return (
    <section className="fh" aria-label="Your day">
      <div className="fh-box">
        <h2>Focus you spend today{onBudget ? <InfoTip label="About the focus to spend">{INFO.budget}</InfoTip> : null}</h2>
        <input
          aria-label="Focus to spend"
          inputMode="numeric"
          value={silver(budget)}
          readOnly={!onBudget}
          onChange={(e) => onBudget?.(Math.max(0, Number(e.target.value.replace(/\D/g, "")) || 0))}
        />
        <div className="cc-seg" role="group" aria-label="Focus presets">
          {presets.map((one) => (
            <button key={one} type="button" className={budget === one ? "is-on" : ""} aria-pressed={budget === one} onClick={() => onPreset(one)}>
              {one / 1000}k
            </button>
          ))}
        </div>
      </div>
      <div className="fh-box is-gain">
        <h2>Silver you earn with it</h2>
        <strong>+{silver(total)}</strong>
        <p>
          <b>{crafts}</b> crafts, <b>{used > 0 ? (total / used).toFixed(1) : "–"}</b> silver for each focus point
          {left > 0 && used > 0 ? <>, <b>{silver(left)}</b> focus left over</> : null}
        </p>
      </div>
      <div className="fh-box is-specs">
        <h2>Your specs</h2>
        <p>Higher specs need less focus for each craft: the plan gets better and fits you.</p>
        {specs}
      </div>
    </section>
  );
}

export type Step = {
  row: { id: string; name: string; tier: number; enchant: number; profit: number; sold: number; bonusCity?: unknown; dailyBonus?: number | null };
  city: string;
  crafts: number;
  /** of one craft */
  focus: number;
  perFocus: number;
  total: number;
};

type StepsProps<S extends Step> = {
  steps: S[];
  /** the free preview: every step leads to sign in or premium */
  href?: string;
  open?: string | null;
  onOpen?: (key: string | null) => void;
  detail?: (step: S) => ReactNode;
  soldText: (sold: number) => string;
  /** the last card, for what the preview keeps back */
  more?: ReactNode;
};

export const stepKey = (step: { row: { id: string }; city: string }) => `p-${step.row.id}-${step.city}`;

export function FocusSteps<S extends Step>({ steps, href, open, onOpen, detail, soldText, more }: StepsProps<S>) {
  return (
    <ol className="fs">
      {steps.map((step, i) => {
        const { row, city, crafts } = step;
        const key = stepKey(step);
        const isOpen = open === key;
        const inside = (
          <>
            <span className="fs-top"><i>{i + 1}</i><CityMark city={city} size={20} /><span>{city}</span>{row.bonusCity ? <em>City bonus</em> : null}{row.dailyBonus ? <em>+{row.dailyBonus}% today</em> : null}</span>
            <CutOut id={row.id} spare={iconUrl(row.id, 1, 80)} eager={i < 6} />
            <span className="fs-do">Craft <b>{crafts}×</b></span>
            <b className="fs-name">{row.name} <small>T{row.tier}.{row.enchant}</small></b>
            <strong>+{short(step.total)}</strong>
            <span className="fs-facts">
              <span>Focus<b>{silver(step.focus * crafts)}</b></span>
              <span>Profit each<b>+{short(row.profit)}</b></span>
              <span>Per focus<b>{step.perFocus.toFixed(1)}</b></span>
              <span>Sold a day<b>{soldText(row.sold)}</b></span>
            </span>
          </>
        );
        return (
          <Fragment key={key}>
            <li data-city={city} style={{ "--i": i } as CSSProperties}>
              {href ? (
                <a className="fs-card" href={href}>{inside}</a>
              ) : (
                <button type="button" id={key} className={`fs-card${isOpen ? " is-open" : ""}`} aria-expanded={isOpen} onClick={() => onOpen?.(isOpen ? null : key)}>{inside}</button>
              )}
            </li>
            {isOpen && detail ? <li className="fs-detail">{detail(step)}</li> : null}
          </Fragment>
        );
      })}
      {more ? <li>{more}</li> : null}
    </ol>
  );
}
