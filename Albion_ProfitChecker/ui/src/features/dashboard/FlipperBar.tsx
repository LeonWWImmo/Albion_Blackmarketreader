// The line between the header and the cities: view, order, filters and the average profit.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { BottomSheet, ResponsiveFilters, type FestivitiesState } from "@shared/index";
import { InfoTip } from "@shared/ui/InfoTip";
import { DashboardEvents } from "./DashboardEvents";
import { RANGES, TIERS, percent, signed, type Deal, type ProfitDay, type Range, type Sort } from "./deals";

function Pick<T extends string>({ label, value, options, onPick }: { label: string; value: T; options: readonly (readonly [T, string])[]; onPick: (value: T) => void }) {
  return (
    <div className="fl-pick" role="group" aria-label={label}>
      {options.map(([key, text]) => (
        <button key={key} type="button" className={key === value ? "is-on" : ""} aria-pressed={key === value} onClick={() => onPick(key)}>
          {text}
        </button>
      ))}
    </div>
  );
}

function Amount({ label, value, onChange, empty, unit }: { label: string; value: string; onChange: (value: string) => void; empty: string; unit?: string }) {
  return (
    <label className={`fl-amount${value ? " is-set" : ""}`}>
      <span>{label}</span>
      <input inputMode="decimal" autoComplete="off" value={value} placeholder={empty} onChange={(event) => onChange(event.target.value)} />
      {unit ? <i aria-hidden="true">{unit}</i> : null}
    </label>
  );
}

/** The filter fields as typed. */
export type FilterText = { tier: string; minPercent: string; maxCost: string; minSold: string };

type BarProps = {
  byCity: boolean;
  onView: (byCity: boolean) => void;
  sort: Sort;
  onSort: (sort: Sort) => void;
  filters: FilterText;
  onFilters: (change: Partial<FilterText>) => void;
  /** set when a filter or the search hides deals */
  onReset: (() => void) | null;
  /** the average profit, at the end of the line */
  children: ReactNode;
};

const TIER_OPTIONS = [["ALL", "All"] as const, ...TIERS.map((tier) => [tier as string, tier] as const)];

export function FlipperBar({ byCity, onView, sort, onSort, filters, onFilters, onReset, children }: BarProps) {
  return (
    <div className="fl-bar">
      <Pick label="View" value={byCity ? "city" : "all"} options={[["city", "By city"], ["all", "All cities"]]} onPick={(view) => onView(view === "city")} />
      <Pick label="Sort by" value={sort} options={[["silver", "Silver"], ["percent", "Profit %"], ["sold", "Sold a day"]]} onPick={onSort} />
      <ResponsiveFilters accent="#d7dde5">
        <div className="fl-filters">
          <Pick label="Tier" value={filters.tier} options={TIER_OPTIONS} onPick={(tier) => onFilters({ tier })} />
          <Amount label="Min profit" unit="%" empty="30" value={filters.minPercent} onChange={(minPercent) => onFilters({ minPercent })} />
          <Amount label="Max cost" empty="Any" value={filters.maxCost} onChange={(maxCost) => onFilters({ maxCost })} />
          <Amount label="Min sold" unit="/day" empty="Any" value={filters.minSold} onChange={(minSold) => onFilters({ minSold })} />
          {onReset ? <button type="button" className="fl-reset" onClick={onReset}>Reset</button> : null}
        </div>
      </ResponsiveFilters>
      {children}
    </div>
  );
}

const W = 600;
const H = 180;

function line(days: ProfitDay[], span: number, height: number, pad: number) {
  const values = days.map((day) => day.value);
  const low = Math.min(...values);
  const room = Math.max(...values) - low || 1;
  const points = days.map(({ day, value }) => [(day / (span - 1)) * W, height - pad - ((value - low) / room) * (height - 2 * pad)] as const);
  return { points, path: points.map(([x, y], place) => `${place ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("") };
}

const dayName = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

function ProfitChart({ days, range }: { days: ProfitDay[]; range: Range }) {
  const [at, setAt] = useState<number | null>(null);
  const span = RANGES[range];
  const { points, path } = line(days, span, H, 14);
  const first = points[0];
  const last = points[points.length - 1];
  const point = at !== null ? points[at] : undefined;
  return (
    <div
      className="fl-chart"
      onPointerMove={(event) => {
        const box = event.currentTarget.getBoundingClientRect();
        const day = ((event.clientX - box.left) / box.width) * (span - 1);
        setAt(days.reduce((best, entry, place) => (Math.abs(entry.day - day) < Math.abs(days[best].day - day) ? place : best), 0));
      }}
      onPointerLeave={() => setAt(null)}
    >
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`Average profit from ${dayName(days[0].date)} to ${dayName(days[days.length - 1].date)}`}>
        <path className="fl-chart-area" d={`${path}L${last[0]} ${H}L${first[0]} ${H}Z`} />
        <path className="fl-chart-line" d={path} />
      </svg>
      {point && at !== null && days[at] ? (
        <span className="fl-chart-at" style={{ left: `${(point[0] / W) * 100}%`, top: `${(point[1] / H) * 100}%` }}>
          <span className={point[0] < W * 0.2 ? "is-left" : point[0] > W * 0.8 ? "is-right" : ""}>
            <strong>{days[at].value.toFixed(1)}%</strong> {dayName(days[at].date)}
          </span>
        </span>
      ) : null}
    </div>
  );
}

type MarketProps = {
  /** whose profit it is: a city or "all cities" */
  where: string;
  days: ProfitDay[];
  range: Range;
  onRange: (range: Range) => void;
  /** the deals on screen */
  deals: Deal[];
  festivities: FestivitiesState;
  phone: boolean;
};

/** The average profit as a button with its line; opened: the chart, the key figures, today's bonuses. */
export function AverageProfit({ where, days, range, onRange, deals, festivities, phone }: MarketProps) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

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
  const real = deals.filter((deal) => !deal.suspect);
  const top = (value: (deal: Deal) => number) => real.reduce((best, deal) => Math.max(best, value(deal)), -Infinity);
  const figures: [string, string, string][] = real.length
    ? [
        ["Top profit", percent(top((deal) => deal.percent)), "The highest profit % among the deals your filters leave."],
        ["Average profit", percent(real.reduce((sum, deal) => sum + deal.percent, 0) / real.length), "The average profit % of the deals your filters leave."],
        ["Top silver per item", signed(top((deal) => deal.gain)), "The biggest gap between the city's price and the Black Market's among the deals your filters leave."]
      ]
    : [];

  const body = (
    <div className="fl-market">
      <div className="fl-market-head">
        <div>
          <h3>Average profit</h3>
          <p>All deals of a day, {where}</p>
        </div>
        <Pick label="Range" value={range} options={(Object.keys(RANGES) as Range[]).map((key) => [key, key] as const)} onPick={onRange} />
      </div>
      {days.length > 1 ? (
        <>
          <ProfitChart key={`${where}${range}`} days={days} range={range} />
          <p className="fl-chart-sum">
            <span>Average <strong>{average.toFixed(1)}%</strong></span>
            <span>Best day <strong>{Math.max(...days.map((day) => day.value)).toFixed(1)}%</strong></span>
          </p>
        </>
      ) : (
        <p className="fl-chart-none">Not enough days yet.</p>
      )}
      <dl className="fl-figures">
        {figures.map(([label, value, tip]) => (
          <div key={label}>
            <dt>{label}<InfoTip label={`About ${label.toLowerCase()}`}>{tip}</InfoTip></dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <DashboardEvents festivities={festivities} />
    </div>
  );

  return (
    <div className="fl-average" ref={root}>
      <button type="button" className={`fl-average-btn${open ? " is-on" : ""}`} aria-expanded={open} onClick={() => setOpen((now) => !now)}>
        <span>Average profit</span>
        {days.length > 1 ? (
          <>
            <svg viewBox={`0 0 ${W} 40`} preserveAspectRatio="none" aria-hidden="true"><path d={line(days, RANGES[range], 40, 4).path} /></svg>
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
