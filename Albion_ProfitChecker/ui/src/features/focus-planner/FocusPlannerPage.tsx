// Focus Planner (premium, hidden until the launch): how to spend a day's focus for the most silver.
// The City Crafter's prices and engine with focus on (core/plan.ts), the player's specs from the
// Crafting Calculator (same storage and account sync).
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { assetUrl } from "@shared/assets/assets";
import { useToolAccount } from "@shared/account/useToolAccount";
import { createAuthService, type AuthService } from "@shared/auth/authService";
import { isGuest } from "@shared/auth/guestMode";
import { PREMIUM_OPEN, premiumVisible } from "@shared/premium/premium";
import { useRegion } from "@shared/region/useRegion";
import { useSeo } from "@shared/seo/useSeo";
import { useRailCity } from "@shared/theme/useRailCity";
import { hasSales, isNewer, loadLive, refreshDue, type LiveStatus } from "@shared/live/liveData";
import { MobileNavBurger, ToolTitle, useFestivities, useJournals, useSessionState } from "../../shared";
import type { BmRecipe } from "../bm-crafter";
import { iconUrl } from "../price-checker/core/items";
import { dailyBook, liveBook, mixBook, type DailyPrices, type PriceBook } from "../city-crafter/core/books";
import { CRAFT_CITIES, type CityCraftRow, type MatFrom, type SellMode } from "../city-crafter/core/cityCraft";
import { onlyQuality, QUALITY_NAMES, qualityShares, withQuality } from "../city-crafter/core/quality";
import { CraftDetail } from "../city-crafter/CraftDetail";
import { CityTabs } from "@shared/paper/CityTabs";
import { calm, CityMark } from "@shared/paper/kit";
import { InfoTip } from "@shared/ui/InfoTip";
import { Chips, CITY_BONUS, DATA_MODES, ENCHANT_COLOR, ENCHANTS, FilterLine, INFO, journalFiller, Label, loadDaily, loadRecipes, NO_SALES, signedIn, nowMinute, useDailyVersion, NumberField, Seg, short, silver, TIERS, type DataMode } from "../city-crafter/kit";
import { computeFocusEfficiency, computeQualityBonus, resolveSpecKey } from "../crafting-calculator/specs/data";
import { SpecsModal } from "../crafting-calculator/specs/SpecsModal";
import { useCraftingSpecs } from "../crafting-calculator/specs/useCraftingSpecs";
import { FocusRibbon } from "./FocusRibbon";
import { focusRows, planFocus, rankFocus, type FocusCandidate } from "./core/plan";
import "../bm-crafter/ui/bmCrafter.css";
import "../city-crafter/cityCrafter.css";
import "./focusPlanner.css";
import { TRIAL_CTA, TRIAL_CTA_GUEST } from "@shared/premium/premium";
import { ItemSearch } from "../price-checker/ui/ItemSearch";

const BUDGETS = [10000, 20000, 30000];
const MORE = 25;
const ALL = "All cities";
/** sell at the odds of the player's specs, or at one quality ("0" Normal to "4" Masterpiece) */
const ODDS = "odds";

type Line = FocusCandidate & { crafts?: number; total?: number };
/** a line of the free preview: only what the table shows, no detail */
type PreviewLine = {
  row: Pick<CityCraftRow, "id" | "name" | "tier" | "enchant" | "bonusCity" | "dailyBonus" | "profit" | "sold">;
  city: string;
  focus: number;
  perFocus: number;
  crafts: number;
  total: number;
};
/** The free preview, as /api/market/teaser?tool=focus sends it (api/_lib/focusTeaser.js). */
type FocusTeaser = {
  pricesAt: string;
  count: number;
  plans: Array<{ budget: number; total: number; used: number; crafts: number; lineCount: number; top: PreviewLine[] }>;
};

export function FocusPlannerPage() {
  const visible = premiumVisible();
  const { pathname } = useLocation();
  const [region, setRegion] = useRegion();
  // the free preview's time; with premium the snapshot's own (both: when the live prices were taken)
  const [previewAt, setPreviewAt] = useState<string | null>(null);
  const [live, setLive] = useState<LiveStatus>({ kind: "loading" });
  const { meta, layers } = useToolAccount(pathname, "focus-planner", region, setRegion, live.kind === "ok" ? live.snap.pricesAt : previewAt);
  const festivities = useFestivities(region);
  const journals = useJournals(region);

  const [budget, setBudget] = useSessionState("fp-budget", 10000);
  const [where, setWhere] = useSessionState<string>("fp-city", ALL);
  useRailCity(where);
  const [dataMode, setDataMode] = useSessionState<DataMode>("fp-data", "fill");
  const [matFrom, setMatFrom] = useSessionState<MatFrom>("fp-mat-from", "cheapest");
  const [sell, setSell] = useSessionState<SellMode>("fp-sell", "order");
  const [premiumTax, setPremiumTax] = useSessionState("fp-premium-tax", true);
  const [usageFee, setUsageFee] = useSessionState("fp-usage-fee", 1000);
  const [tiers, setTiers] = useSessionState<number[]>("fp-tiers", [4, 5, 6, 7, 8]);
  const [enchants, setEnchants] = useSessionState<number[]>("fp-enchants-v2", [0, 1, 2, 3, 4]);
  const [minSold, setMinSold] = useSessionState("fp-min-sold-v2", 1);
  // on by default, as in the City Crafter: crafting fills journals anyway
  const [fillJournals, setFillJournals] = useSessionState("fp-journals", true);
  const [quality, setQuality] = useSessionState<string>("fp-quality", ODDS);
  const [open, setOpen] = useState<string | null>(null);
  const [shown, setShown] = useState(MORE);
  const [showSpecs, setShowSpecs] = useState(false);

  const [recipes, setRecipes] = useState<BmRecipe[]>([]);
  const [daily, setDaily] = useState<DailyPrices | null>(null);

  // the specs of the Crafting Calculator: same browser storage and the same account sync
  const [authService, setAuthService] = useState<AuthService | null>(null);
  useEffect(() => {
    const cfg = window.env;
    if (cfg?.SUPABASE_URL && cfg?.SUPABASE_ANON_KEY) setAuthService(createAuthService({ supabaseUrl: cfg.SUPABASE_URL, supabaseAnonKey: cfg.SUPABASE_ANON_KEY }));
  }, []);
  const specs = useCraftingSpecs({ authService, enabled: Boolean(authService) && !isGuest() });
  const specItems = useMemo(() => recipes.map((r) => ({ id: r.itemId, name: r.name, categoryKey: r.categoryKey })), [recipes]);
  const specsSet = Object.values(specs.progress.specs).filter((n) => n > 0).length + Object.values(specs.progress.masteries).filter((n) => n > 0).length;

  useSeo({
    title: "Albion Online Focus Planner | Blackmarket Reader",
    description: "Spend your Albion Online focus where it pays most: every craft priced with focus and your specs, ranked by silver per focus point.",
    canonical: "https://blackmarketreader.com/focus-planner",
    noindex: !PREMIUM_OPEN
  });

  useEffect(() => {
    document.body.classList.add("city-crafter-body");
    document.body.classList.remove("landing-body", "dashboard-body", "bm-crafter");
    return () => document.body.classList.remove("city-crafter-body");
  }, []);

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    setLive({ kind: "loading" });
    void loadLive(region).then((status) => alive && setLive(status));
    // without a sign-in there is only the server's preview: it needs no recipes and no daily prices
    void signedIn().then((yes) => yes && alive && loadRecipes().then((list) => alive && setRecipes(list)));
    return () => {
      alive = false;
    };
  }, [region, visible]);

  // another server's daily prices must not fill this one's gaps while its own load
  useEffect(() => setDaily(null), [region, dataMode]);
  const dailyVersion = useDailyVersion(region);
  useEffect(() => {
    if (!visible || dataMode === "live") return;
    let alive = true;
    void signedIn().then((yes) => yes && alive && loadDaily(region).then((data) => alive && data && setDaily(data)));
    return () => {
      alive = false;
    };
  }, [region, visible, dataMode, dailyVersion]);

  const snap = live.kind === "ok" ? live.snap : null;
  const now = useMemo(() => nowMinute(), [snap]); // eslint-disable-line react-hooks/exhaustive-deps
  // as in the City Crafter: the next snapshot once it is due, while the tab is in view
  useEffect(() => {
    if (!snap) return;
    let alive = true;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible" || !refreshDue(snap)) return;
      void loadLive(region).then((status) => {
        if (alive && status.kind === "ok" && isNewer(status.snap, snap)) setLive(status);
      });
    }, 60000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [snap, region]);
  const book: PriceBook | null = useMemo(() => {
    if (!snap) return null;
    const liveOnly = liveBook(snap, now);
    if (dataMode === "live") return liveOnly;
    if (!daily) return null;
    return dataMode === "daily" ? dailyBook(daily, snap) : mixBook(liveOnly, dailyBook(daily, snap));
  }, [snap, now, daily, dataMode]);

  // two steps, so a spec change does not price every craft again
  const rows = useMemo(() => {
    if (!book || !recipes.length) return [];
    return focusRows(book, recipes, {
      cities: CRAFT_CITIES,
      matFrom,
      buy: "instant",
      sell,
      taxRate: premiumTax ? 0.04 : 0.08,
      usageFee,
      tiers,
      enchants,
      bonuses: festivities.craftBonuses,
      journal: fillJournals ? journalFiller(journals.owned, journals.data) : undefined,
      minRoi: 0,
      minSold
    });
  }, [book, recipes, matFrom, sell, premiumTax, usageFee, tiers, enchants, festivities.craftBonuses, fillJournals, journals.owned, journals.data, minSold]);

  // the quality a craft sells at: the odds of the player's specs (with focus), or the one picked
  const taxRate = premiumTax ? 0.04 : 0.08;
  const reprice = useCallback(
    (row: CityCraftRow) => {
      const shares =
        quality === ODDS
          ? qualityShares(computeQualityBonus(specs.progress, resolveSpecKey({ id: row.baseId }), { id: row.baseId, categoryKey: row.categoryKey }, specItems, true))
          : onlyQuality(Number(quality));
      return withQuality(row, shares, sell, taxRate);
    },
    [quality, specs.progress, specItems, sell, taxRate]
  );
  const ranked = useMemo(
    () => rankFocus(rows, (baseId, categoryKey) => computeFocusEfficiency(specs.progress, resolveSpecKey({ id: baseId }), { id: baseId, categoryKey }, specItems), reprice),
    [rows, specs.progress, specItems, reprice]
  );
  const candidates: Line[] = useMemo(() => (where === ALL ? ranked : ranked.filter((c) => c.city === where)), [ranked, where]);
  // what the same focus would earn in one city alone
  const perCity = useMemo(() => CRAFT_CITIES.map((city) => ({ city, total: planFocus(ranked.filter((c) => c.city === city), budget).total })), [ranked, budget]);
  const allTotal = useMemo(() => planFocus(ranked, budget).total, [ranked, budget]);
  const plan = useMemo(() => planFocus(candidates, budget), [candidates, budget]);
  const rest = useMemo(() => candidates.filter((c) => !plan.lines.some((l) => l.row.id === c.row.id && l.city === c.city)), [candidates, plan]);

  if (!visible) return <Navigate to="/" replace />;

  const hasMore = !fillJournals || !premiumTax || usageFee !== 1000 || minSold !== 1;
  const more = (
    <>
      <Seg label="Journals" info={INFO.journals} value={fillJournals ? "on" : "off"} onChange={(v) => setFillJournals(v === "on")} options={[["off", "Off"], ["on", "Fill journals"]]} />
      <Seg label="Tax" info={INFO.tax} value={premiumTax ? "4" : "8"} onChange={(v) => setPremiumTax(v === "4")} options={[["4", "4 %"], ["8", "8 %"]]} />
      <NumberField label="Station fee" info={INFO.stationFee} value={usageFee} onChange={setUsageFee} hint="silver per 100 nutrition" />
      <NumberField label="Sold / day ≥" info={INFO.plannerMinSold} value={minSold} onChange={setMinSold} />
    </>
  );
  const crafts = plan.lines.reduce((n, l) => n + l.crafts, 0);

  return (
    <div className="cc-root">
      <header className="bm-header">
        <MobileNavBurger accent="var(--t-ink)" />
        <div className="bm-header-row">
          <div className="bm-brand">
            <div className="bm-brand-home">
              <div className="bm-logo" aria-hidden="true">
                <img src={assetUrl("picture/testo ohne background.png")} alt="" />
              </div>
              <h1>Blackmarket Reader</h1>
            </div>
            <ToolTitle />
          </div>
          <ItemSearch />
          {meta}
        </div>
      </header>

      <main className="cc-main">
        {live.kind === "guest" || live.kind === "locked" ? (
          <Teaser region={region} guest={live.kind === "guest"} onTime={setPreviewAt} />
        ) : live.kind === "error" ? (
          <section className="cc-gate">
            <p>{live.message}</p>
          </section>
        ) : !book || !recipes.length ? (
          <p className="cc-note">Loading the market…</p>
        ) : (
          <>
            <section className="fp-hero" aria-label="Your day">
              <p className="fp-hero-line">
                <span className="fp-focus">
                  <input
                    aria-label="Focus to spend"
                    inputMode="numeric"
                    value={silver(budget)}
                    onChange={(e) => setBudget(Math.max(0, Number(e.target.value.replace(/\D/g, "")) || 0))}
                  />
                  focus<InfoTip label="About the focus to spend">{INFO.budget}</InfoTip>
                </span>
                <i aria-hidden="true">→</i>
                <strong>+{silver(plan.total)}</strong>
                <span className="fp-unit">silver today</span>
              </p>
              <div className="fp-hero-chips">
                {where === ALL ? null : <button type="button" className="fp-all" onClick={() => setWhere(ALL)}>All cities</button>}
                <div className="cc-seg" role="group" aria-label="Focus presets">
                  {BUDGETS.map((b) => (
                    <button key={b} type="button" className={budget === b ? "is-on" : ""} aria-pressed={budget === b} onClick={() => setBudget(b)}>
                      {b / 1000}k
                    </button>
                  ))}
                </div>
                <span>
                  <b>{crafts}</b> crafts
                </span>
                <span>
                  <b>{plan.used > 0 ? (plan.total / plan.used).toFixed(1) : "–"}</b> silver / focus
                </span>
                <button type="button" className={`fp-specs${specsSet ? " is-set" : ""}`} onClick={() => setShowSpecs(true)}>
                  {specsSet ? `✓ Specs (${specsSet})` : "Add your specs"}
                </button>
              </div>
            </section>
            <FocusRibbon
              lines={plan.lines}
              budget={budget}
              rest="left"
              onPick={({ row, city }) => {
                const key = `p-${row.id}-${city}`;
                setOpen(key);
                window.requestAnimationFrame(() => document.getElementById(key)?.scrollIntoView({ block: "center", behavior: calm() ? "auto" : "smooth" }));
              }}
            />
            <CityTabs
              label="The city you craft in"
              cities={CRAFT_CITIES}
              city={where === ALL ? null : where}
              onCity={(city) => setWhere(city ?? ALL)}
              title={(city) => `Crafting only in ${city}. Its bonus: ${CITY_BONUS[city]}`}
              note={(city) => {
                const total = city ? (perCity.find((one) => one.city === city)?.total ?? 0) : allTotal;
                return total > 0 ? short(total) : "–";
              }}
            />

            <FilterLine changed={hasMore} more={more}>
              <Seg label="Prices" info={INFO.prices} value={dataMode} onChange={setDataMode} options={DATA_MODES} />
              <Seg label="Materials" info={INFO.matFromPlanner} value={matFrom} onChange={setMatFrom} options={[["cheapest", "Cheapest city"], ["city", "Crafting city"]]} />
              <Seg label="Sell" info={INFO.sell} value={sell} onChange={setSell} options={[["order", "Sell order"], ["instant", "Instant"]]} />
              <div className="cc-field">
                <Label text="Sell as" info={INFO.sellAs} />
                <select
                  className="fp-select"
                  value={quality}
                  onChange={(e) => setQuality(e.target.value)}
                  disabled={sell !== "order"}
                  title={sell !== "order" ? "Instant sales go to a Normal buy order: the quality does not matter" : undefined}
                >
                  <option value={ODDS}>Your quality odds</option>
                  {QUALITY_NAMES.map((name, q) => (
                    <option key={name} value={String(q)}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
              <Chips label="Tier" all={TIERS} on={tiers} set={setTiers} text={(t) => `T${t}`} />
              <Chips label="Enchant" all={ENCHANTS} on={enchants} set={setEnchants} text={(e) => `.${e}`} />
            </FilterLine>

            <section className="cc-results" aria-label="Today's plan">
              <PlanTable lines={plan.lines} plan open={open} setOpen={setOpen} sell={sell} now={now} usageFee={usageFee} />
              {!plan.lines.length ? (
                <p className="cc-note">{snap && !hasSales(snap) ? NO_SALES : "Nothing fits: more focus, more tiers or a lower sold-per-day floor."}</p>
              ) : null}
            </section>

            <section className="cc-results" aria-label="More crafts">
              <h3 className="fp-sub">
                Next best per focus point <b>· {rest.length} more pay</b>
              </h3>
              <PlanTable lines={rest.slice(0, shown)} open={open} setOpen={setOpen} sell={sell} now={now} usageFee={usageFee} />
              {rest.length > shown ? (
                <button type="button" className="cc-more" onClick={() => setShown(shown + MORE)}>
                  Show more ({rest.length - shown})
                </button>
              ) : null}
              <p className="cc-fine">
                Focus and quality odds with your specs from the Crafting Calculator (quality: one roll plus one per 100 quality points, the best
                counts; with live prices of each quality, daily data has Normal only). Sold / day: the city's 7-day average, all qualities; a plan
                crafts at most a day's sales of an item.
              </p>
            </section>
          </>
        )}
      </main>
      <SpecsModal
        open={showSpecs}
        progress={specs.progress}
        items={specItems}
        pendingSync={specs.pendingSync}
        readOnly={isGuest()}
        onChange={specs.setSpecLevel}
        onMasteryChange={specs.setMasteryLevel}
        onReset={specs.resetAll}
        onClose={() => setShowSpecs(false)}
      />
      {layers}
    </div>
  );
}

type TableProps = {
  lines: Array<Line | PreviewLine>;
  plan?: boolean;
  /** the free preview's rows lead to sign in or premium, no detail */
  href?: string;
  open: string | null;
  setOpen: (key: string | null) => void;
  sell: SellMode;
  now: number;
  usageFee: number;
};

function PlanTable({ lines, plan = false, href, open, setOpen, sell, now, usageFee }: TableProps) {
  return (
    <div className="cc-table" role="table">
      <div className={`cc-row cc-row-head fp-row${plan ? " is-plan" : ""}`} role="row">
        <span role="columnheader">{plan ? "Today's plan" : "Item"}</span>
        <span role="columnheader">City</span>
        {plan ? <span role="columnheader">Crafts</span> : null}
        <span role="columnheader">
          Focus<InfoTip label="About focus">{INFO.focusCost}</InfoTip>
        </span>
        <span role="columnheader">Profit</span>
        <span role="columnheader">
          Silver / focus<InfoTip label="About silver per focus">{INFO.perFocus}</InfoTip>
        </span>
        <span role="columnheader">
          Sold / day<InfoTip label="About sold / day">{INFO.sold}</InfoTip>
        </span>
        {plan ? <span role="columnheader">Total</span> : null}
      </div>
      {lines.map((l) => {
        const key = `${plan ? "p" : "c"}-${l.row.id}-${l.city}`;
        const isOpen = open === key;
        const cells = (
          <>
            <span className="cc-name" role="cell">
              <img src={iconUrl(l.row.id)} alt="" width={40} height={40} loading="lazy" />
              <span>
                <b>{l.row.name}</b>
                <span className="cc-chips">
                  <i className="cc-chip" style={{ "--chip": ENCHANT_COLOR[l.row.enchant] } as CSSProperties}>
                    T{l.row.tier}.{l.row.enchant}
                  </i>
                  {l.row.bonusCity ? <i className="cc-chip is-gold">★ City bonus</i> : null}
                  {l.row.dailyBonus ? <i className="cc-chip is-green">+{l.row.dailyBonus}% today</i> : null}
                </span>
              </span>
            </span>
            <span role="cell" data-label="City" className="fp-city">
              <CityMark city={l.city} size={20} />
              {l.city}
            </span>
            {plan ? (
              <span role="cell" data-label="Crafts" className="fp-crafts">
                × {l.crafts}
              </span>
            ) : null}
            <span role="cell" data-label="Focus">{silver(l.focus)}</span>
            <span role="cell" data-label="Profit" className="cc-profit">+{silver(l.row.profit)}</span>
            <span role="cell" data-label="Silver / focus" className="cc-daily">{l.perFocus.toFixed(1)}</span>
            <span role="cell" data-label="Sold / day">{soldText(l.row.sold)}</span>
            {plan ? (
              <span role="cell" data-label="Total" className="cc-daily">
                +{short(l.total ?? 0)}
              </span>
            ) : null}
          </>
        );
        return (
          <div key={key} id={key} className={`cc-item${isOpen ? " is-open" : ""}`} role="rowgroup">
            {href ? (
              <a className={`cc-row fp-row${plan ? " is-plan" : ""}`} role="row" href={href}>
                {cells}
              </a>
            ) : (
              <button type="button" className={`cc-row fp-row${plan ? " is-plan" : ""}`} role="row" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : key)}>
                {cells}
              </button>
            )}
            {isOpen && "efficiency" in l ? (
              <CraftDetail
                row={l.row}
                city={l.city}
                sell={sell}
                now={now}
                usageFee={usageFee}
                focus={{ perCraft: l.focus, perFocus: l.perFocus, efficiency: l.efficiency }}
              />
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

/**
 * Without premium: what 10k, 20k and 30k focus earn today and the first three crafts of each plan,
 * worked out on the server (live prices, no specs, sold as Normal). The rest never reaches the
 * browser, so there is nothing to unlock here.
 */
function Teaser({ region, guest, onTime }: { region: string; guest: boolean; onTime: (at: string | null) => void }) {
  const [data, setData] = useState<FocusTeaser | "failed" | null>(null);
  const [budget, setBudget] = useState(BUDGETS[0]);

  useEffect(() => {
    let alive = true;
    setData(null);
    fetch(`/api/market/teaser?region=${region}&tool=focus`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((body: FocusTeaser) => {
        if (!alive) return;
        setData(body);
        onTime(body.pricesAt);
      })
      .catch(() => alive && setData("failed"));
    return () => {
      alive = false;
    };
  }, [region, onTime]);

  const href = guest ? `/login?next=${encodeURIComponent("/focus-planner")}` : "/premium";
  const cta = (
    <a className="cc-cta" href={href}>
      {guest ? TRIAL_CTA_GUEST : TRIAL_CTA}
    </a>
  );
  if (data === "failed")
    return (
      <section className="cc-gate">
        <p>{guest ? "Sign in with Premium to plan your focus." : "The Focus Planner is part of Premium."}</p>
        {cta}
      </section>
    );
  if (!data) return <p className="cc-note">Loading the market…</p>;
  const plan = data.plans.find((p) => p.budget === budget) ?? data.plans[0];
  const more = Math.max(0, data.count - plan.top.length);

  return (
    <>
      <section className="fp-hero" aria-label="Your day">
        <p className="fp-hero-line">
          <span className="fp-focus">
            <input aria-label="Focus to spend" value={silver(plan.budget)} readOnly />
            focus
          </span>
          <i aria-hidden="true">→</i>
          <strong>+{silver(plan.total)}</strong>
          <span className="fp-unit">silver today</span>
        </p>
        <div className="fp-hero-chips">
          <div className="cc-seg" role="group" aria-label="Focus presets">
            {data.plans.map((p) => (
              <button key={p.budget} type="button" className={budget === p.budget ? "is-on" : ""} aria-pressed={budget === p.budget} onClick={() => setBudget(p.budget)}>
                {p.budget / 1000}k
              </button>
            ))}
          </div>
          <span>
            <b>{plan.crafts}</b> crafts
          </span>
          <span>
            <b>{plan.used > 0 ? (plan.total / plan.used).toFixed(1) : "–"}</b> silver / focus
          </span>
          <a className="fp-specs" href={href}>
            Add your specs
          </a>
        </div>
      </section>
      <FocusRibbon lines={plan.top} budget={plan.budget} rest="planned in Premium" href={href} />

      <section className="cc-results" aria-label="Today's plan">
        <h3 className="fp-sub">
          Free preview: the first {plan.top.length} of {plan.lineCount} crafts in today&apos;s plan
        </h3>
        <PlanTable lines={plan.top} plan href={href} open={null} setOpen={() => undefined} sell="order" now={nowMinute()} usageFee={1000} />
        {!plan.top.length ? <p className="cc-note">Nothing pays with focus right now with the preview&apos;s settings.</p> : null}
        <div className="cc-lock">
          <div className="cc-lock-rows" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <span key={i} />
            ))}
          </div>
          <div className="cc-lock-card">
            <b>{more > 0 ? `${more.toLocaleString("de-DE")} more crafts that pay with focus` : "Every craft that pays with focus"}</b>
            <p>
              Premium plans your focus with your specs and quality odds, live and daily prices, journals and today&apos;s festival bonus, in the
              cities you pick.
            </p>
            {cta}
          </div>
        </div>
        <p className="cc-fine">
          The preview plans with live prices and the daily data where there is none, no specs, every craft sold as Normal at the cheapest listing, no journals, 4 % tax and a
          station fee of 1.000. Each craft at most as often as its city sells it a day.
        </p>
      </section>
    </>
  );
}

/** What the city sells a day (7-day average): "0.4", "3.5", "120". */
const soldText = (sold: number) => (sold < 10 ? sold.toFixed(1) : silver(Math.round(sold)));
