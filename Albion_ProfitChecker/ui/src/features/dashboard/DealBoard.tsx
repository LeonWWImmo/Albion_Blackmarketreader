// The deals: the cities as tabs, every deal as one line with all its numbers, and beside the list the
// details of the line under the pointer (DealSide.tsx; on phones and small windows in a sheet).
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { RegionId } from "@shared/region/regions";
import { useMediaQuery } from "@shared/hooks/useMediaQuery";
import { CityTabs } from "@shared/paper/CityTabs";
import { toDetails, useBought } from "@shared/paper/kit";
import { BottomSheet } from "@shared/ui/BottomSheet";
import { InfoTip } from "@shared/ui/InfoTip";
import { CITIES, short, signed, silver, silverInPot, type City, type Deal, type Sort } from "./deals";
import { DealSide } from "./DealSide";
import { DealTable } from "./DealTable";

export type BoardProps = {
  /** every deal that passes the filters, in order */
  deals: Deal[];
  /** and every deal there is */
  every: Deal[];
  /** the picked city, null: all of them */
  city: City | null;
  onCity: (city: City | null) => void;
  sort: Sort;
  onSort: (sort: Sort) => void;
  region: RegionId;
  /** the days the prices are the average of: "14d" */
  span: string;
  loading: boolean;
  /** what the player chose to see: only another choice starts the list at its top again, new prices do not */
  choice: string;
  onToast: (text: string) => void;
  /** shown when nothing is left */
  empty: ReactNode;
};

export function DealBoard({ deals, every, city, onCity, sort, onSort, region, span, loading, choice, onToast, empty }: BoardProps) {
  // no room for the details beside the list (side.css)
  const narrow = useMediaQuery("(max-width: 1180px)");
  const { bought, mark } = useBought(region);
  const list = useMemo(() => (city ? deals.filter((deal) => deal.city === city) : deals), [deals, city]);
  const pots = useMemo(() => new Map(CITIES.map((name) => [name, silverInPot(deals.filter((deal) => deal.city === name))])), [deals]);
  const all = useMemo(() => silverInPot(deals), [deals]);
  // a click holds a deal, so the pointer can go to the details over other lines; without one they follow it
  const [key, setKey] = useState<string | null>(null);
  const [held, setHeld] = useState<string | null>(null);
  const [sheet, setSheet] = useState<Deal | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  useEffect(() => {
    setKey(null);
    setHeld(null);
  }, [choice, city]);
  const wanted = held ?? key;
  const place = Math.max(0, list.findIndex((deal) => deal.key === wanted));
  // the same item in another city can be outside the list
  const deal = (wanted && (list.find((one) => one.key === wanted) ?? every.find((one) => one.key === wanted))) || list[0];

  useEffect(() => {
    if (narrow) return;
    const onKey = (event: KeyboardEvent) => {
      if ((event.target as HTMLElement).closest?.("input, select, textarea, [role=dialog], .account-panel")) return;
      if (event.key === "Escape") {
        if (document.activeElement?.closest(".pp-side")) document.querySelector<HTMLElement>(".dt-row.is-current")?.focus();
        return setHeld(null);
      }
      const by = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
      const next = by ? list[place + by] : undefined;
      if (!next) return;
      event.preventDefault();
      setHeld(next.key);
      document.querySelectorAll<HTMLElement>(".dt-row")[place + by]?.scrollIntoView({ block: "nearest" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [narrow, list, place]);

  const done = Object.values(bought);
  const side = (one: Deal, inSheet: boolean) => (
    <DealSide
      deal={one}
      every={every}
      region={region}
      span={span}
      bought={one.key in bought}
      onBought={(entry) => mark(one.key, entry)}
      onDeal={(next) => (inSheet ? setSheet(next) : setHeld(next.key))}
      onToast={onToast}
      sheet={inSheet}
    />
  );
  // its prices as they are now
  const inSheet = sheet && (every.find((one) => one.key === sheet.key) ?? sheet);
  return (
    <div className="pp db">
      <section className="pp-list" aria-label="Deals">
        <CityTabs cities={CITIES} city={city} onCity={onCity} note={(name) => (loading ? "" : short(name ? (pots.get(name) ?? 0) : all))} />
        {loading ? null : (
          <DealTable
            deals={list}
            sort={sort}
            onSort={onSort}
            withCity={!city}
            choice={`${choice}|${city}`}
            empty={empty}
            bought={bought}
            onOpen={(one, event) => {
              if (!narrow) {
                if (held !== one.key) toDetails(event);
                return setHeld(held === one.key ? null : one.key);
              }
              setSheet(one);
              setSheetOpen(true);
            }}
            onLook={narrow ? undefined : (one) => setKey(one.key)}
            current={narrow ? undefined : deal?.key}
            held={held !== null}
          />
        )}
        <p className="db-pot">
          {loading ? null : <span className="db-count">{silver(list.length)} deal{list.length === 1 ? "" : "s"}. </span>}
          Under each city: silver in the pot a day
          <InfoTip label="About the silver a day">
            What is in the pot in theory: the profit of every deal times the pieces the Black Market buys of it a day, on average. An item that several cities offer counts once under All. You share it with every other player.
          </InfoTip>
        </p>
        {done.length ? <p className="db-done">Bought today: <b>{done.length}</b> for {silver(done.reduce((sum, one) => sum + one.cost, 0))}, <b>{signed(done.reduce((sum, one) => sum + one.gain, 0))}</b> profit</p> : null}
      </section>
      {deal && !narrow && !loading ? side(deal, false) : null}
      {inSheet ? <BottomSheet open={narrow && sheetOpen} onClose={() => setSheetOpen(false)} label={`${inSheet.name} ${inSheet.level}`} accent="var(--t-ink)">{side(inSheet, true)}</BottomSheet> : null}
    </div>
  );
}
