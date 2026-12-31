// Shared by the City Crafter and the Focus Planner: city names and crests, number formats, the
// recipe and daily-data loaders and the small setting controls.
import { dataUrl, fetchData, useDataVersion } from "@shared/data/dataVersion";
import { useEffect, useState, type ReactNode } from "react";
import { resolveJournalProfit, type JournalData, type OwnedJournals } from "@shared/journals/useJournals";
import { PHONE_QUERY, useMediaQuery } from "@shared/hooks/useMediaQuery";
import { InfoTip } from "@shared/ui/InfoTip";
import type { BmRecipe } from "../bm-crafter";
import { normalizeRecipesPayload } from "../bm-crafter/data/normalizers";
import { dailyFromFiles, type DailyPrices } from "./core/books";
import type { CityCraftOptions } from "./core/cityCraft";
import { accessToken } from "@shared/premium/premium";

/**
 * The `journal` option of a craft: the silver one craft adds by filling crafting journals, priced like
 * in the BM Crafter (the journal prices of the crafting city).
 */
export function journalFiller(owned: OwnedJournals, data: JournalData | null): NonNullable<CityCraftOptions["journal"]> {
  return (recipe, tier, city, enchant, saleKeep) =>
    resolveJournalProfit(
      {
        categoryKey: recipe.categoryKey,
        itemId: `T${tier}_${recipe.itemId}`,
        tier,
        enchant,
        artifactId: recipe.artifactId,
        totalResourceCount: recipe.materials.reduce((sum, m) => sum + Number(m.qty || 0), 0),
        city,
        saleKeep
      },
      true,
      owned,
      data
    )?.journalProfit ?? 0;
}

export const CREST: Record<string, string> = {
  Bridgewatch: "picture/Bridgewatch.png",
  Caerleon: "picture/Carleon.png",
  "Fort Sterling": "picture/Fortsterlingwappen.png",
  Lymhurst: "picture/Lymhurstwappen.png",
  Martlock: "picture/Martlockwappen.png",
  Thetford: "picture/Thefortwappen.png"
};

/** What each city crafts with its bonus (getBonusCityForItem), for the city cards. */
export const CITY_BONUS: Record<string, string> = {
  Bridgewatch: "Crossbows, daggers, cursed, plate armor, cloth shoes",
  Caerleon: "Gloves, tools, gathering gear",
  "Fort Sterling": "Hammers, spears, holy, plate helmets, cloth armor",
  Lymhurst: "Swords, bows, arcane, leather helmets and shoes",
  Martlock: "Axes, quarterstaffs, frost, off-hands, plate shoes",
  Thetford: "Maces, fire, nature, cloth helmets, leather armor",
  Brecilien: "Bags and capes"
};

export const TIERS = [4, 5, 6, 7, 8];
export const ENCHANTS = [0, 1, 2, 3, 4];
export const ENCHANT_COLOR = ["oklch(var(--tl) 0.02 80)", "oklch(var(--tl) 0.15 150)", "oklch(var(--tl) 0.14 255)", "oklch(var(--tl) 0.17 305)", "oklch(var(--tl) 0.13 82)"];

/** Where the prices come from: live, live filled with daily, or daily. */
export type DataMode = "live" | "fill" | "daily";

export const silver = (n: number) => Math.round(n).toLocaleString("de-DE");
export const short = (n: number) => (Math.abs(n) >= 1e6 ? `${(n / 1e6).toFixed(1)}m` : Math.abs(n) >= 1e4 ? `${Math.round(n / 1e3)}k` : silver(n));
export const age = (minutes: number) =>
  minutes < 60 ? `${Math.max(0, Math.round(minutes))} min` : minutes < 48 * 60 ? `${Math.round(minutes / 60)} h` : `${Math.round(minutes / 1440)} d`;
export const nowMinute = () => Math.round(Date.now() / 60000);

/** instead of a list while the snapshot has prices but no sales a day */
export const NO_SALES = "The sales numbers of this server are still on their way. The list appears by itself in a few minutes.";

export const signedIn = () => accessToken().then(Boolean, () => false);

let recipesOnce: Promise<BmRecipe[]> | null = null;
export const loadRecipes = () =>
  (recipesOnce ??= fetchData("/items-categorized-crafting.json")
    .then((res) => res.json())
    .then((json) => normalizeRecipesPayload(json).items)
    .catch(() => {
      recipesOnce = null;
      return [];
    }));

const dailyOnce = new Map<string, Promise<DailyPrices | null>>();
const DAILY_FILES = ["crafting-results", "materials-cities", "artefacts", "bm-crafter"];
const dailyPaths = (region: string) => DAILY_FILES.map((file) => `/data/${file}-${region}.json`);
/** Changes when a region's daily files do: an effect with loadDaily depends on it. */
export const useDailyVersion = (region: string) => useDataVersion(...dailyPaths(region));

/** The free tools' daily files of a region (public/data), loaded once per version. */
export function loadDaily(region: string): Promise<DailyPrices | null> {
  const key = dailyPaths(region).map(dataUrl).join();
  const hit = dailyOnce.get(key);
  if (hit) return hit;
  const load = Promise.all(dailyPaths(region).map((path) => fetchData(path).then((res) => (res.ok ? res.json() : {}))))
    .then(([results, materials, artefacts, blackMarket]) => dailyFromFiles(results, materials, artefacts, blackMarket))
    .catch(() => {
      dailyOnce.delete(key);
      return null;
    });
  dailyOnce.set(key, load);
  return load;
}

/** A server's daily files while a tool needs them: undefined while they load, null when they did not. */
export function useDaily(region: string, on: boolean): DailyPrices | null | undefined {
  const version = useDailyVersion(region);
  const [got, setGot] = useState<{ region: string; daily: DailyPrices | null } | null>(null);
  useEffect(() => {
    if (!on) return;
    let alive = true;
    void loadDaily(region).then((daily) => alive && setGot({ region, daily }));
    return () => {
      alive = false;
    };
  }, [region, on, version]);
  return got?.region === region ? got.daily : undefined;
}

/** The choice of prices in every premium tool, "fill" first: it always has the most to show. */
export const DATA_MODES: Array<[DataMode, string]> = [["fill", "Live + daily"], ["live", "Live"], ["daily", "Daily"]];

/** The short explanations behind the "i" of the City Crafter and the Focus Planner. */
export const INFO = {
  prices:
    "Live: only prices from the snapshot taken every 30 minutes. Live + daily: live where there is a live price, the daily data for the rest. Daily: the data refreshed once a day (sell orders only).",
  flipPrices:
    "Live + daily: live where there is a live price, the daily data for the rest, so every city has flips. Live: only prices from the snapshot taken every 30 minutes. Daily: the data refreshed once a day. Daily prices are marked; what the daily data does not cover (Black Market, runes, souls, relics) counts with its 7-day average.",
  sold: "What this city sold a day over the last 7 days, all qualities together (Albion Online Data Project).",
  journals:
    "Crafting fills crafting journals. On: one craft's share of a full journal (sold in this city, or the best journal city when this one has no journal prices, minus the empty one) counts as profit.",
  perDay: "Profit of one craft times what the city sells of it a day.",
  perFocus: "Profit of one craft divided by the focus it costs with your specs: where one focus point earns the most.",
  sellAs:
    "Your quality odds: each quality's price, weighted by the chance your specs give (one roll, one more per 100 quality points, the best roll counts). Or pick one quality to see what that would pay.",
  matFrom:
    "Cheapest city: each material from the crafting city where it costs least (a tie stays in the crafting city), so you carry it over. Only the crafting city: nothing to carry. Other city: everything from the one city you pick.",
  matFromPlanner:
    "Cheapest city: each material from the crafting city where it costs least, so you carry it over. Crafting city: everything bought where you craft. Materials are always bought instantly here.",
  buy: "Buy instantly: the cheapest sell order. Buy orders: the best buy order's price plus the 2.5 % setup fee; cheaper, but you wait until it fills. Without a buy order the instant price counts.",
  sell: "Sell order: you list the item, pay the sales tax and the 2.5 % setup fee, and wait for a buyer. A listing more than 1.3 × the 7-day average counts as a spike and is left out. Instant sell: to the best buy order, sales tax only.",
  focus: "Focus raises the return rate: production bonus 18 (+15 in the city's bonus category) + 59 with focus. More materials come back, each craft costs focus.",
  tax: "Sales tax on what you sell: 4 % with Albion Premium, 8 % without.",
  stationFee: "What the station owner asks: silver per 100 nutrition. A craft costs item value × 0.1125 × fee / 100.",
  minSold: "Crafts the city sells fewer of a day (7-day average) are left out: they would not sell.",
  minRoi: "Profit per silver you spend: 50 % means 1.000 silver in, 1.500 back. Crafts below it are left out.",
  focusCost: "Focus one craft costs with your specs (from the Crafting Calculator).",
  specs:
    "Your crafting specs and masteries, the same as in the Crafting Calculator (saved to your account). They raise your quality odds and lower the focus a craft costs.",
  plannerMinSold: "Crafts the city sells fewer of a day are left out, and the plan never crafts more than one day's sales.",
  budget: "Focus you want to spend today. Albion Premium gives 10,000 focus a day and stores up to 30,000.",
  cost: "Materials after the return rate, plus artefact and station fee.",
  roi: "Profit per silver spent: 50 % = 1,000 in, 1,500 back."
} as const;

/** A label with its "i" (when there is something to explain). */
export const Label = ({ text, info }: { text: string; info?: ReactNode }) => (
  <span>
    {text}
    {info ? <InfoTip label={`About ${text}`}>{info}</InfoTip> : null}
  </span>
);

/** Buttons for one choice; `children` go at the end of the group (a select for one more choice). */
export function Seg<T extends string>({ label, value, onChange, options, info, children }: { label: string; value: T; onChange: (v: T) => void; options: Array<[T, string]>; info?: ReactNode; children?: ReactNode }) {
  return (
    <div className="cc-field">
      <Label text={label} info={info} />
      <div className="cc-seg" role="group" aria-label={label}>
        {options.map(([key, text]) => (
          <button key={key} type="button" className={key === value ? "is-on" : ""} aria-pressed={key === value} onClick={() => onChange(key)}>
            {text}
          </button>
        ))}
        {children}
      </div>
    </div>
  );
}

export function Chips({ label, all, on, set, text }: { label: string; all: number[]; on: number[]; set: (v: number[]) => void; text: (n: number) => string }) {
  const toggle = (n: number) => {
    const next = on.includes(n) ? on.filter((x) => x !== n) : [...on, n].sort((a, b) => a - b);
    if (next.length) set(next);
  };
  return (
    <div className="cc-field">
      <span>{label}</span>
      <div className={`cc-seg${on.length === all.length ? " is-all" : ""}`} role="group" aria-label={label}>
        {all.map((n) => (
          <button key={n} type="button" className={on.includes(n) ? "is-on" : ""} aria-pressed={on.includes(n)} onClick={() => toggle(n)}>
            {text(n)}
          </button>
        ))}
      </div>
    </div>
  );
}

export function NumberField({ label, value, onChange, hint, info }: { label: string; value: number; onChange: (v: number) => void; hint?: string; info?: ReactNode }) {
  return (
    <label className="cc-field cc-num">
      <Label text={label} info={info} />
      <input inputMode="numeric" value={String(value)} onChange={(e) => onChange(Math.max(0, Number(e.target.value.replace(/\D/g, "")) || 0))} title={hint} />
    </label>
  );
}

/** The settings in one flat line: the ones used most, the others behind a button that shows when one is changed. On phones all of them wait behind it. */
export function FilterLine({ children, more, changed }: { children: ReactNode; more: ReactNode; changed: boolean }) {
  const phone = useMediaQuery(PHONE_QUERY);
  const [open, setOpen] = useState(false);
  return (
    <section className="cc-filters" aria-label="Settings">
      {phone && !open ? null : children}
      <button type="button" className="cc-more-filters" aria-expanded={open} onClick={() => setOpen(!open)}>
        {phone ? (open ? "Hide the filters" : "Filters") : open ? "Fewer filters" : "More filters"}
        {changed && !open ? <i aria-label="changed" /> : null}
      </button>
      {open ? more : null}
    </section>
  );
}
