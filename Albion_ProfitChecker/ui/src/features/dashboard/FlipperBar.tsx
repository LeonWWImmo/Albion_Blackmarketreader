// The line between the header and the cities: view, order, tiers, filters, live prices and the average
// profit. One line on every desktop width: what does not fit gets shorter (flipper.css), the number
// filters stand explained behind the Filters button. Phones: all filters in a sheet (ResponsiveFilters).
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type KeyboardEvent as KeyPress, type ReactNode, type RefObject } from "react";
import type { RegionId } from "@shared/region/regions";
import { BottomSheet } from "@shared/ui/BottomSheet";
import { InfoTip } from "@shared/ui/InfoTip";
import { ResponsiveFilters } from "@shared/ui/ResponsiveFilters";
import { TIERS, profitDays, type City, type Deal, type Sort } from "./deals";
import type { PackedDays } from "./pack";
import { Pick as Choice, W, line } from "./parts";

const MarketPanel = lazy(() => import("./MarketPanel"));

function Amount({ label, value, onChange, empty, unit, children }: { label: string; value: string; onChange: (value: string) => void; empty: string; unit?: string; children: ReactNode }) {
  return (
    <div className={`fl-amount${value ? " is-set" : ""}`}>
      <label>
        <span>{label}</span>
        <input inputMode="decimal" autoComplete="off" value={value} placeholder={empty} onChange={(event) => onChange(event.target.value)} />
        {unit ? <i aria-hidden="true">{unit}</i> : null}
      </label>
      <InfoTip label={`About ${label.toLowerCase()}`}>{children}</InfoTip>
    </div>
  );
}

/** Something opened from the bar closes with Escape and with a click beside it. */
function useCloses(root: RefObject<HTMLElement>, open: boolean, close: () => void) {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (!open) return;
    const onEvent = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !root.current?.contains(event.target as Node)) latest.current();
    };
    document.addEventListener("pointerdown", onEvent);
    document.addEventListener("keydown", onEvent);
    return () => {
      document.removeEventListener("pointerdown", onEvent);
      document.removeEventListener("keydown", onEvent);
    };
  }, [root, open]);
}

/** The filter fields as typed. */
export type FilterText = { tiers: string[]; minPercent: string; maxCost: string; minSold: string };

type BarProps = {
  byCity: boolean;
  onView: (byCity: boolean) => void;
  sort: Sort;
  onSort: (sort: Sort) => void;
  filters: FilterText;
  onFilters: (change: Partial<FilterText>) => void;
  /** deals that pass the filters */
  count: number;
  phone: boolean;
  /** set when a filter or the search hides deals */
  onReset: (() => void) | null;
  /** the switch between daily and live prices */
  live: ReactNode;
  /** the average profit, at the end of the line */
  children: ReactNode;
};

/** Tiers: as many at once as you like, "All" clears them. */
function Tiers({ value, onChange }: { value: string[]; onChange: (tiers: string[]) => void }) {
  const toggle = (tier: string) => {
    const next = TIERS.filter((one) => (one === tier) !== value.includes(one));
    onChange(next.length === TIERS.length ? [] : next);
  };
  return (
    <div className="fl-pick" role="group" aria-label="Tier">
      <button type="button" className={value.length ? "" : "is-on"} aria-pressed={!value.length} onClick={() => onChange([])}>All</button>
      {TIERS.map((tier) => (
        <button key={tier} type="button" className={value.includes(tier) ? "is-on" : ""} aria-pressed={value.includes(tier)} onClick={() => toggle(tier)}>
          {tier}
        </button>
      ))}
      <InfoTip label="About tiers">Pick one tier or several at once. All shows every tier again. Enchanted items belong to their tier: 6.2 is a T6.</InfoTip>
    </div>
  );
}

const SORTS: readonly (readonly [Sort, string])[] = [["silver", "Silver"], ["percent", "Profit %"], ["sold", "Sold a day"]];

type NumberKey = "minPercent" | "maxCost" | "minSold";
const NUMBERS: { key: NumberKey; label: string; empty: string; unit?: string; about: string }[] = [
  { key: "minPercent", label: "Min profit", unit: "%", empty: "30", about: "Hides deals that earn less than this, in percent of what the item costs you in the city." },
  { key: "maxCost", label: "Max cost", empty: "Any", about: "The most silver you want to pay for one item in the city." },
  { key: "minSold", label: "Min sold", unit: "/day", empty: "Any", about: "Hides items the Black Market buys less often than this a day, on average. A high number sells faster." }
];

/** The number filters, each with its explanation, behind one button that counts what is set. */
function FilterButton({ filters, onFilters, onReset, count }: Pick<BarProps, "filters" | "onFilters" | "onReset" | "count">) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useCloses(root, open, () => setOpen(false));
  const set = NUMBERS.filter(({ key }) => filters[key]).length;
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  // the same key press must not click the button that gets the focus
  const onEnter = (event: KeyPress) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    close();
  };
  return (
    <div className={`fl-open${set || onReset ? " is-set" : ""}`} ref={root}>
      <button ref={button} type="button" className="fl-open-btn" aria-expanded={open} onClick={() => setOpen((now) => !now)}>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 4.5h18l-7 8.25V19l-4 2v-8.25L3 4.5Z" />
        </svg>
        Filters
        {set ? <b aria-label={`${set} set`}>{set}</b> : null}
      </button>
      {onReset ? <button type="button" className="fl-open-clear" aria-label="Reset filters" title="Reset filters" onClick={onReset}>×</button> : null}
      {open ? (
        <div className="fl-pop fl-open-pop" role="dialog" aria-label="Filters">
          <div className="fl-open-tiers">
            <strong>Tiers</strong>
            <Tiers value={filters.tiers} onChange={(tiers) => onFilters({ tiers })} />
          </div>
          {NUMBERS.map(({ key, label, empty, unit, about }, place) => (
            <label key={key}>
              <strong>{label}</strong>
              <span className="fl-open-field">
                <input inputMode="decimal" autoComplete="off" autoFocus={!place} value={filters[key]} placeholder={empty} onChange={(event) => onFilters({ [key]: event.target.value })} onKeyDown={onEnter} />
                {unit ? <i aria-hidden="true">{unit}</i> : null}
              </span>
              <small>{about}</small>
            </label>
          ))}
          <div className="fl-open-foot">
            <button type="button" className="fl-reset" disabled={!onReset} onClick={() => onReset?.()}>Reset all</button>
            <button type="button" className="fl-open-done" onClick={close}>Show {count.toLocaleString("en-US")} {count === 1 ? "deal" : "deals"}</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function FlipperBar({ byCity, onView, sort, onSort, filters, onFilters, onReset, count, phone, live, children }: BarProps) {
  const view = <Choice label="View" value={byCity ? "city" : "all"} options={[["city", "By city"], ["all", "All cities"]]} onPick={(next) => onView(next === "city")} />;
  if (!phone)
    return (
      <div className="fl-bar">
        {view}
        <label className="fl-sort" title="What stands on top: the most silver per item, the most profit for the silver you spend, or what the Black Market buys the most of.">
          <span>Sort by</span>
          <select value={sort} onChange={(event) => onSort(event.target.value as Sort)}>
            {SORTS.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
          </select>
        </label>
        <Tiers value={filters.tiers} onChange={(tiers) => onFilters({ tiers })} />
        <FilterButton filters={filters} onFilters={onFilters} onReset={onReset} count={count} />
        {live}
        {children}
      </div>
    );
  return (
    <div className="fl-bar">
      {view}
      <Choice label="Sort by" value={sort} options={SORTS} onPick={onSort}>
        <InfoTip label="About the order">
          What stands on top: the most silver per item, the most profit for the silver you spend, or what the Black Market buys the most of. Deals whose price is probably not real come last.
        </InfoTip>
      </Choice>
      {live}
      <ResponsiveFilters accent="#d7dde5">
        <div className="fl-filters">
          <Tiers value={filters.tiers} onChange={(tiers) => onFilters({ tiers })} />
          {NUMBERS.map(({ key, label, empty, unit, about }) => (
            <Amount key={key} label={label} unit={unit} empty={empty} value={filters[key]} onChange={(value) => onFilters({ [key]: value })}>
              {about}
            </Amount>
          ))}
          {onReset ? <button type="button" className="fl-reset" onClick={onReset}>Reset</button> : null}
        </div>
      </ResponsiveFilters>
      {children}
    </div>
  );
}

type AverageProps = {
  region: RegionId;
  /** the open city, null: all of them */
  city: City | null;
  /** the last month, null while it loads */
  month: PackedDays | null;
  /** the deals on screen */
  deals: Deal[];
  phone: boolean;
};

/** The average profit of the last month as a button with its line; opened: the chart, the key figures, today's bonuses. */
export function AverageProfit({ region, city, month, deals, phone }: AverageProps) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const days = useMemo(() => (month ? profitDays(month, city, "1M") : []), [month, city]);

  useCloses(root, open && !phone, () => setOpen(false));

  const average = days.reduce((sum, day) => sum + day.value, 0) / (days.length || 1);
  const body = (
    <Suspense fallback={<div className="fl-market is-loading" />}>
      <MarketPanel region={region} city={city} month={month} deals={deals} />
    </Suspense>
  );
  return (
    <div className="fl-average" ref={root}>
      <button type="button" className={`fl-average-btn${open ? " is-on" : ""}`} aria-expanded={open} title="Average of the last month" onClick={() => setOpen((now) => !now)}>
        <span>Average<em> profit</em></span>
        {days.length > 1 ? (
          <>
            <svg viewBox={`0 0 ${W} 40`} preserveAspectRatio="none" aria-hidden="true"><path d={line(days, 30, 40, 4).path} /></svg>
            <strong>{average.toFixed(1)}%</strong>
          </>
        ) : null}
      </button>
      {phone ? (
        <BottomSheet open={open} onClose={() => setOpen(false)} label="Average profit" accent="#d7dde5">{body}</BottomSheet>
      ) : open ? (
        <div className="fl-pop" role="dialog" aria-label="Average profit">{body}</div>
      ) : null}
    </div>
  );
}
