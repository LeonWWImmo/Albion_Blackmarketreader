// The average profit, opened: the chart, the key figures and today's bonuses. Loaded when it is opened,
// and with it a year of averages (the page itself only has the last month).
import { useEffect, useMemo, useState } from "react";
import { useDataVersion } from "@shared/data/dataVersion";
import { useFestivities } from "@shared/hooks/useFestivities";
import { useSessionState } from "@shared/hooks/useSessionState";
import type { RegionId } from "@shared/region/regions";
import { InfoTip } from "@shared/ui/InfoTip";
import { DashboardEvents } from "./DashboardEvents";
import { RANGES, loadYear, percent, profitDays, signed, type City, type Deal, type ProfitDay, type Range } from "./deals";
import type { PackedDays } from "./pack";
import { Pick, W, line } from "./parts";

const H = 180;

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

type Props = { region: RegionId; city: City | null; month: PackedDays | null; deals: Deal[] };

export default function MarketPanel({ region, city, month, deals }: Props) {
  const [range, setRange] = useSessionState<Range>("flip:range", "1M");
  const [year, setYear] = useState<{ region: RegionId; days: PackedDays | null } | null>(null);
  const festivities = useFestivities(region);
  const version = useDataVersion(`/data/flipper-days-${region}.json`);
  useEffect(() => {
    let current = true;
    loadYear(region).then(
      (days) => current && setYear({ region, days }),
      () => current && setYear({ region, days: null })
    );
    return () => { current = false; };
  }, [region, version]);

  const known = year?.region === region ? year.days : undefined;
  const source = known ?? month;
  const days = useMemo(() => (source ? profitDays(source, city, range) : []), [source, city, range]);
  // the long ranges need the year
  const waiting = known === undefined && RANGES[range] > RANGES["1M"];
  const where = city ?? "all cities";
  const average = days.reduce((sum, day) => sum + day.value, 0) / (days.length || 1);
  const real = deals.filter((deal) => !deal.suspect && (!city || deal.city === city));
  const top = (value: (deal: Deal) => number) => real.reduce((best, deal) => Math.max(best, value(deal)), -Infinity);
  const figures: [string, string, string][] = real.length
    ? [
        ["Top profit", percent(top((deal) => deal.percent)), "The highest profit % among the deals your filters leave."],
        ["Average profit", percent(real.reduce((sum, deal) => sum + deal.percent, 0) / real.length), "The average profit % of the deals your filters leave."],
        ["Top silver per item", signed(top((deal) => deal.gain)), "The biggest gap between the city's price and the Black Market's among the deals your filters leave."]
      ]
    : [];

  return (
    <div className="fl-market">
      <div className="fl-market-head">
        <div>
          <h3>Average profit<InfoTip label="About the average profit">The profit % of all deals of a day, on average: high days are good days to flip. Days with broken prices are left out.</InfoTip></h3>
          <p>All deals of a day, {where}</p>
        </div>
        <Pick label="Range" value={range} options={(Object.keys(RANGES) as Range[]).map((key) => [key, key] as const)} onPick={setRange} />
      </div>
      {waiting ? (
        <p className="fl-chart-none">Loading</p>
      ) : days.length > 1 ? (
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
}
