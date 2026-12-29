// The line between the header and the cities: view, order, filters and the average profit.
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { RegionId } from "@shared/region/regions";
import { BottomSheet } from "@shared/ui/BottomSheet";
import { InfoTip } from "@shared/ui/InfoTip";
import { ResponsiveFilters } from "@shared/ui/ResponsiveFilters";
import { TIERS, profitDays, type City, type Deal, type Sort } from "./deals";
import type { PackedDays } from "./pack";
import { Pick, W, line } from "./parts";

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

/** The filter fields as typed. */
export type FilterText = { tiers: string[]; minPercent: string; maxCost: string; minSold: string };

type BarProps = {
  byCity: boolean;
  onView: (byCity: boolean) => void;
  sort: Sort;
  onSort: (sort: Sort) => void;
  filters: FilterText;
  onFilters: (change: Partial<FilterText>) => void;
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

export function FlipperBar({ byCity, onView, sort, onSort, filters, onFilters, onReset, live, children }: BarProps) {
  return (
    <div className="fl-bar">
      <Pick label="View" value={byCity ? "city" : "all"} options={[["city", "By city"], ["all", "All cities"]]} onPick={(view) => onView(view === "city")} />
      <Pick label="Sort by" value={sort} options={[["silver", "Silver"], ["percent", "Profit %"], ["sold", "Sold a day"]]} onPick={onSort}>
        <InfoTip label="About the order">
          What stands on top: the most silver per item, the most profit for the silver you spend, or what the Black Market buys the most of. Deals whose price is probably not real come last.
        </InfoTip>
      </Pick>
      {live}
      <ResponsiveFilters accent="#d7dde5">
        <div className="fl-filters">
          <Tiers value={filters.tiers} onChange={(tiers) => onFilters({ tiers })} />
          <Amount label="Min profit" unit="%" empty="30" value={filters.minPercent} onChange={(minPercent) => onFilters({ minPercent })}>
            Hides deals that earn less than this, in percent of what the item costs you in the city.
          </Amount>
          <Amount label="Max cost" empty="Any" value={filters.maxCost} onChange={(maxCost) => onFilters({ maxCost })}>
            The most silver you want to pay for one item in the city.
          </Amount>
          <Amount label="Min sold" unit="/day" empty="Any" value={filters.minSold} onChange={(minSold) => onFilters({ minSold })}>
            Hides items the Black Market buys less often than this a day, on average. A high number sells faster.
          </Amount>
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

  useEffect(() => {
    if (!open || phone) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open, phone]);

  const average = days.reduce((sum, day) => sum + day.value, 0) / (days.length || 1);
  const body = (
    <Suspense fallback={<div className="fl-market is-loading" />}>
      <MarketPanel region={region} city={city} month={month} deals={deals} />
    </Suspense>
  );
  return (
    <div className="fl-average" ref={root}>
      <button type="button" className={`fl-average-btn${open ? " is-on" : ""}`} aria-expanded={open} title="Average of the last month" onClick={() => setOpen((now) => !now)}>
        <span>Average profit</span>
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
