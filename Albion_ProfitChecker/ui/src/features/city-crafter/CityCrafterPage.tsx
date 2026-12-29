// City Crafter (premium, hidden until the launch): craft and sell in one city, the materials from
// there, from wherever they are cheapest or from one picked city. Live, daily or mixed prices
// (core/books.ts) for every recipe in the picked city (core/cityCraft.ts), ranked by profit a day.
import { useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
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
import { MobileNavBurger, ToolSearch, ToolTitle, useFestivities, useJournals, useSessionState } from "../../shared";
import type { BmRecipe } from "../bm-crafter";
import { iconUrl } from "../price-checker/core/items";
import { dailyBook, liveBook, mixBook, type DailyPrices, type PriceBook } from "./core/books";
import { CraftDetail, QuoteAge } from "./CraftDetail";
import { InfoTip } from "@shared/ui/InfoTip";
import { age, CITY_BONUS, Chips, CREST, DATA_MODES, ENCHANT_COLOR, ENCHANTS, INFO, journalFiller, Label, loadDaily, loadRecipes, NO_SALES, signedIn, nowMinute, useDailyVersion, NumberField, Seg, short, silver, TIERS, type DataMode } from "./kit";
import { CRAFT_CITIES, cityCraftRows, citySummary, worthIt, type BuyMode, type CityCraftOptions, type CityCraftRow, type MatFrom, type SellMode } from "./core/cityCraft";
import { onlyQuality, QUALITY_NAMES, qualityShares, withQuality } from "./core/quality";
import { applyFocusEfficiency, computeFocusEfficiency, computeQualityBonus, resolveSpecKey } from "../crafting-calculator/specs/data";
import { SpecsModal } from "../crafting-calculator/specs/SpecsModal";
import { useCraftingSpecs } from "../crafting-calculator/specs/useCraftingSpecs";
import { isDailyAt } from "../../../api/_lib/dailyFill.js";
import "../bm-crafter/ui/bmCrafter.css";
import "../focus-planner/focusPlanner.css";
import "./cityCrafter.css";
import { TRIAL_CTA, TRIAL_CTA_GUEST } from "@shared/premium/premium";
import { ItemSearch } from "../price-checker/ui/ItemSearch";

const PAGE = 40;
/** sell at the odds of the player's specs, or at one quality ("0" Normal to "4" Masterpiece) */
const ODDS = "odds";
/** each city's banner colour */
const CITY_COLOR: Record<string, string> = {
  Caerleon: "#e0573f",
  Bridgewatch: "#e3a23b",
  "Fort Sterling": "#cfd8e3",
  Lymhurst: "#7cc36a",
  Martlock: "#5b9be0",
  Thetford: "#b07ae0",
  Brecilien: "#4fc2a8"
};

type SortKey = "daily" | "profit" | "roi";

export function CityCrafterPage() {
  const visible = premiumVisible();
  const { pathname } = useLocation();
  const [region, setRegion] = useRegion();
  // the free preview's time; with premium the snapshot's own (both: when the live prices were taken)
  const [previewAt, setPreviewAt] = useState<string | null>(null);
  const [live, setLive] = useState<LiveStatus>({ kind: "loading" });
  const { meta, layers } = useToolAccount(pathname, "city-crafter", region, setRegion, live.kind === "ok" ? live.snap.pricesAt : previewAt);
  const festivities = useFestivities(region);
  const journals = useJournals(region);
  // on by default here (the other tools keep theirs off): crafting fills journals anyway
  const [fillJournals, setFillJournals] = useSessionState("cc-journals", true);

  const [city, setCity] = useSessionState<string>("cc-city", "Lymhurst");
  useRailCity(city);
  const [dataMode, setDataMode] = useSessionState<DataMode>("cc-data", "fill");
  const [matFrom, setMatFrom] = useSessionState<MatFrom>("cc-mat-from", "cheapest");
  const [matCity, setMatCity] = useSessionState<string>("cc-mat-city", "Caerleon");
  const [buy, setBuy] = useSessionState<BuyMode>("cc-buy", "instant");
  const [sell, setSell] = useSessionState<SellMode>("cc-sell", "order");
  const [focus, setFocus] = useSessionState("cc-focus", false);
  const [premiumTax, setPremiumTax] = useSessionState("cc-premium-tax", true);
  const [usageFee, setUsageFee] = useSessionState("cc-usage-fee", 1000);
  const [tiers, setTiers] = useSessionState<number[]>("cc-tiers", [4, 5, 6, 7, 8]);
  const [enchants, setEnchants] = useSessionState<number[]>("cc-enchants-v2", [0, 1, 2, 3, 4]);
  const [minSold, setMinSold] = useSessionState("cc-min-sold-v2", 1);
  const [minRoi, setMinRoi] = useSessionState("cc-min-roi", 10);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useSessionState<SortKey>("cc-sort", "daily");
  const [quality, setQuality] = useSessionState<string>("cc-quality", ODDS);
  const [open, setOpen] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE);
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
    title: "Albion Online City Crafter | Blackmarket Reader",
    description: "Buy, craft and sell in one Albion Online city: every craft priced live, ranked by what it earns a day.",
    canonical: "https://blackmarketreader.com/city-crafter",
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

  useEffect(() => setShown(PAGE), [city, dataMode, matFrom, matCity, buy, sell, focus, premiumTax, usageFee, tiers, enchants, minSold, minRoi, search, sort, quality]);

  const snap = live.kind === "ok" ? live.snap : null;
  const now = useMemo(() => nowMinute(), [snap]); // eslint-disable-line react-hooks/exhaustive-deps

  // once the next snapshot is due, it is fetched (only while the tab is in view); the list stays as
  // it is until a newer one is there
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
  const options: Omit<CityCraftOptions, "city"> = useMemo(
    () => ({
      matFrom,
      matCity,
      buy,
      sell,
      focus,
      taxRate: premiumTax ? 0.04 : 0.08,
      usageFee,
      tiers,
      enchants,
      bonuses: festivities.craftBonuses,
      journal: fillJournals ? journalFiller(journals.owned, journals.data) : undefined
    }),
    [matFrom, matCity, buy, sell, focus, premiumTax, usageFee, tiers, enchants, festivities.craftBonuses, fillJournals, journals.owned, journals.data]
  );
  // the prices: live, daily, or live filled with daily (the sales a day always come from the snapshot)
  const book: PriceBook | null = useMemo(() => {
    if (!snap) return null;
    const live = liveBook(snap, now);
    if (dataMode === "live") return live;
    if (!daily) return null;
    return dataMode === "daily" ? dailyBook(daily, snap) : mixBook(live, dailyBook(daily, snap));
  }, [snap, now, daily, dataMode]);

  // the quality a craft sells at: the odds of the player's specs (and focus), or the one picked
  const taxRate = premiumTax ? 0.04 : 0.08;
  const reprice = useMemo(() => {
    const shares = new Map<string, number[]>();
    const sharesOf = (row: CityCraftRow) => {
      let s = shares.get(row.baseId);
      if (!s) {
        s = qualityShares(computeQualityBonus(specs.progress, resolveSpecKey({ id: row.baseId }), { id: row.baseId, categoryKey: row.categoryKey }, specItems, focus));
        shares.set(row.baseId, s);
      }
      return s;
    };
    return (row: CityCraftRow) => withQuality(row, quality === ODDS ? sharesOf(row) : onlyQuality(Number(quality)), sell, taxRate);
  }, [quality, specs.progress, specItems, focus, sell, taxRate]);
  // focus cost efficiency of a recipe with the player's specs and masteries
  const efficiencyOf = useCallback(
    (row: CityCraftRow) => computeFocusEfficiency(specs.progress, resolveSpecKey({ id: row.baseId }), { id: row.baseId, categoryKey: row.categoryKey }, specItems),
    [specs.progress, specItems]
  );

  // without sales numbers nobody knows what sells or which price is a spike: no list, a word why
  const sales = !snap || hasSales(snap);
  const summary = useMemo(() => (book && recipes.length ? citySummary(book, recipes, options, minRoi, minSold, reprice) : []), [book, recipes, options, minRoi, minSold, reprice]);
  const rows = useMemo(() => {
    if (!book || !recipes.length) return [];
    const needle = search.trim().toLowerCase();
    const list = cityCraftRows(book, recipes, { ...options, city })
      .map(reprice)
      .filter((row) => worthIt(row, minRoi, minSold))
      .filter((row) => !needle || row.name.toLowerCase().includes(needle));
    if (sort === "daily") list.sort((a, b) => b.dailyProfit - a.dailyProfit || b.profit - a.profit);
    if (sort === "profit") list.sort((a, b) => b.profit - a.profit);
    if (sort === "roi") list.sort((a, b) => b.roi - a.roi);
    return list;
  }, [book, recipes, options, city, minRoi, minSold, search, sort, reprice]);

  if (!visible) return <Navigate to="/" replace />;

  const best = summary.length ? Math.max(...summary.map((s) => s.topDaily)) : 0;
  const pricesAge = snap ? (Date.now() - Date.parse(snap.pricesAt)) / 60000 : null;

  return (
    <div className="cc-root">
      <header className="bm-header">
        <MobileNavBurger accent="#e0b252" />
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
          {live.kind === "ok" ? <ToolSearch placeholder="Search crafts" value={search} onChange={setSearch} /> : <ItemSearch />}
          {meta}
        </div>
      </header>

      <main className="cc-main">
        {live.kind === "ok" && book && recipes.length ? (
          <section className="ccb-hero">
            <div className="ccb-head">
              <span className="cc-kicker">✦ Premium · City Crafter</span>
              <h2 className="ccb-title">Craft where you sell.</h2>
              <p>Each banner is a city. The more gold, the more its best crafts earn a day. Pick the city you craft in.</p>
            </div>
            <Banners
              picked={city}
              onPick={setCity}
              cities={summary}
              best={best}
            />
            <div className="ccb-foot">
              {pricesAge !== null ? (
                <span className="cc-live">
                  <i /> Live prices · {age(pricesAge)} ago
                </span>
              ) : null}
            </div>
          </section>
        ) : (
          <section className="cc-hero">
            <span className="cc-kicker">✦ Premium · City Crafter</span>
            <h2>Craft where you sell.</h2>
            <p>
              Craft and sell in one city, the materials from there, from wherever they are cheapest or from a city you pick. Every craft priced and ranked by what
              it earns a day.
            </p>
          </section>
        )}

        {live.kind === "guest" || live.kind === "locked" ? (
          <Teaser region={region} guest={live.kind === "guest"} onTime={setPreviewAt} />
        ) : live.kind === "error" ? (
          <Gate status={live} />
        ) : !book || !recipes.length ? (
          <p className="cc-note">Loading the market…</p>
        ) : (
          <>

            <section className="cc-filters" aria-label="Settings">
              <Seg label="Prices" info={INFO.prices} value={dataMode} onChange={setDataMode} options={DATA_MODES} />
              <Seg label="Materials from" info={INFO.matFrom} value={matFrom} onChange={setMatFrom} options={[["cheapest", "Cheapest city"], ["city", `Only ${city}`]]}>
                <select
                  className={`cc-seg-pick${matFrom === "pick" ? " is-on" : ""}`}
                  aria-label="Materials from one city"
                  value={matFrom === "pick" ? matCity : ""}
                  onChange={(e) => {
                    setMatCity(e.target.value);
                    setMatFrom("pick");
                  }}
                >
                  <option value="" disabled hidden>
                    Other city
                  </option>
                  {CRAFT_CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </Seg>
              <Seg label="Materials" info={INFO.buy} value={buy} onChange={setBuy} options={[["instant", "Buy instantly"], ["order", "Buy orders"]]} />
              <Seg label="Sell" info={INFO.sell} value={sell} onChange={setSell} options={[["order", "Sell order"], ["instant", "Instant sell"]]} />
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
              <div className="cc-field">
                <Label text="Specs" info={INFO.specs} />
                <button type="button" className={`fp-specs cc-specs${specsSet ? " is-set" : ""}`} onClick={() => setShowSpecs(true)}>
                  {specsSet ? `✓ Specs (${specsSet})` : "Add your specs"}
                </button>
              </div>
              <Seg label="Focus" info={INFO.focus} value={focus ? "on" : "off"} onChange={(v) => setFocus(v === "on")} options={[["off", "No focus"], ["on", "Focus"]]} />
              <Seg label="Journals" info={INFO.journals} value={fillJournals ? "on" : "off"} onChange={(v) => setFillJournals(v === "on")} options={[["off", "Off"], ["on", "Fill journals"]]} />
              <Seg label="Tax" info={INFO.tax} value={premiumTax ? "4" : "8"} onChange={(v) => setPremiumTax(v === "4")} options={[["4", "4 %"], ["8", "8 %"]]} />
              <Chips label="Tier" all={TIERS} on={tiers} set={setTiers} text={(t) => `T${t}`} />
              <Chips label="Enchant" all={ENCHANTS} on={enchants} set={setEnchants} text={(e) => `.${e}`} />
              <NumberField label="Station fee" info={INFO.stationFee} value={usageFee} onChange={setUsageFee} hint="per 100 nutrition" />
              <NumberField label="Sold / day ≥" info={INFO.minSold} value={minSold} onChange={setMinSold} />
              <NumberField label="Profit % ≥" info={INFO.minRoi} value={minRoi} onChange={setMinRoi} hint="profit per silver spent" />
            </section>

            <section className="cc-results" aria-label={`Crafts in ${city}`}>
              <div className="cc-results-head">
                <h3>
                  {rows.length} crafts pay in <b>{city}</b>
                </h3>
                <Seg label="Sort" value={sort} onChange={setSort} options={[["daily", "Profit / day"], ["profit", "Profit / craft"], ["roi", "Profit %"]]} />
              </div>
              <div className="cc-table" role="table">
                <div className="cc-row cc-row-head" role="row">
                  <span role="columnheader">Item</span>
                  <span role="columnheader">
                    Cost<InfoTip label="About the cost">{INFO.cost}</InfoTip>
                  </span>
                  <span role="columnheader">{sell === "order" ? "Sell order" : "Buy order"}</span>
                  <span role="columnheader">Profit</span>
                  <span role="columnheader">
                    Profit %<InfoTip label="About profit %">{INFO.roi}</InfoTip>
                  </span>
                  <span role="columnheader">
                    Sold / day<InfoTip label="About sold / day">{INFO.sold}</InfoTip>
                  </span>
                  <span role="columnheader">
                    Profit / day<InfoTip label="About profit / day">{INFO.perDay}</InfoTip>
                  </span>
                </div>
                {rows.slice(0, shown).map((row) => (
                  <Row
                    key={row.id}
                    row={row}
                    city={city}
                    sell={sell}
                    now={now}
                    usageFee={usageFee}
                    efficiency={focus ? efficiencyOf(row) : 0}
                    open={open === row.id}
                    onToggle={() => setOpen(open === row.id ? null : row.id)}
                  />
                ))}
              </div>
              {!rows.length && !sales ? <p className="cc-note">{NO_SALES}</p> : null}
              {!rows.length && sales ? (
                <p className="cc-note">
                  Nothing pays with these settings in {city}.{" "}
                  {dataMode === "daily" && sell === "instant" ? "The daily data has no buy orders: pick Sell order or live prices." : "Lower the profit % or sold-per-day floor, or try another city."}
                </p>
              ) : null}
              {rows.length > shown ? (
                <button type="button" className="cc-more" onClick={() => setShown(shown + PAGE)}>
                  Show more ({rows.length - shown})
                </button>
              ) : null}
              <p className="cc-fine">
                Profit %: the profit on the silver you put in (50 % = 1.000 in, 1.500 back). Prices: live every 30 minutes, daily once a day
                (marked "daily"), or live filled with daily where live has none. Sold / day: the city's 7-day average, all qualities. Listings far above that average are left out. Profit / day assumes you
                get the city's whole daily sales: with other crafters it is less. Quality odds and focus cost with your specs from the Crafting
                Calculator (each quality's live price; daily data has Normal only).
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

type RowProps = {
  row: CityCraftRow;
  city: string;
  sell: SellMode;
  now: number;
  usageFee: number;
  /** focus cost efficiency with the player's specs (0 without focus or specs) */
  efficiency: number;
  open: boolean;
  onToggle: () => void;
};

function Row({ row, city, sell, now, usageFee, efficiency, open, onToggle }: RowProps) {
  const perCraft = row.focusCost ? applyFocusEfficiency(row.focusCost, efficiency) : 0;
  const focusInfo = perCraft > 0 ? { perCraft, perFocus: row.profit / perCraft, efficiency } : undefined;
  return (
    <div className={`cc-item${open ? " is-open" : ""}`} role="rowgroup">
      <button type="button" className="cc-row" role="row" aria-expanded={open} onClick={onToggle}>
        <span className="cc-name" role="cell">
          <img src={iconUrl(row.id)} alt="" width={40} height={40} loading="lazy" />
          <span>
            <b>{row.name}</b>
            <span className="cc-chips">
              <i className="cc-chip" style={{ "--chip": ENCHANT_COLOR[row.enchant] } as CSSProperties}>
                T{row.tier}.{row.enchant}
              </i>
              {row.bonusCity ? <i className="cc-chip is-gold">★ City bonus</i> : null}
              {row.dailyBonus ? <i className="cc-chip is-green">+{row.dailyBonus}% today</i> : null}
              {row.artefact ? <i className="cc-chip">Artefact</i> : null}
              {row.imported ? <i className="cc-chip is-blue">Materials from {[...new Set([...row.materials, ...(row.artefact ? [row.artefact] : [])].filter((p) => p.city !== city).map((p) => p.city))].join(", ")}</i> : null}
            </span>
          </span>
        </span>
        <span role="cell" data-label="Cost">{silver(row.cost)}</span>
        <span role="cell" data-label={sell === "order" ? "Sell order" : "Buy order"}>
          {silver(row.sale.unit)} <QuoteAge quote={row.sale} now={now} />
        </span>
        <span role="cell" data-label="Profit" className="cc-profit">+{silver(row.profit)}</span>
        <span role="cell" data-label="Profit %">+{Math.round(row.roi)} %</span>
        <span role="cell" data-label="Sold / day">{Math.round(row.sold)}</span>
        <span role="cell" data-label="Profit / day" className="cc-daily">+{short(row.dailyProfit)}</span>
      </button>
      {open ? (
        <CraftDetail row={row} city={city} sell={sell} now={now} usageFee={usageFee} focus={focusInfo} />
      ) : null}
    </div>
  );
}

type BannerCity = { city: string; topDaily: number };

/**
 * One banner per city on a gold rod: the gold rising from its tip is what its best crafts could
 * make a day. The picked city hangs lower and glows, the others step back. Without `onPick` the
 * cities other than `picked` are locked links to `lockHref` (the free preview).
 */
function Banners({ cities, picked, best, onPick, lockHref }: { cities: BannerCity[]; picked: string; best: number; onPick?: (city: string) => void; lockHref?: string }) {
  return (
    <div>
      <div className="ccb-rod" aria-hidden="true" />
      <div className="ccb-banners has-pick" role="group" aria-label="The city you craft in">
        {cities.map((c, i) => {
          const on = c.city === picked;
          const style = {
            "--c": CITY_COLOR[c.city] ?? "#888",
            "--fill": best > 0 ? `${Math.round((c.topDaily / best) * 100)}%` : "0%",
            "--d": `${i * 90}ms`
          } as CSSProperties;
          const crest = CREST[c.city] ? (
            <img src={assetUrl(CREST[c.city])} alt="" width={54} height={54} />
          ) : (
            <span className="cc-crest" style={{ width: 54, height: 54 }}>
              B
            </span>
          );
          if (!onPick && !on) {
            return (
              <a key={c.city} className="ccb is-locked" href={lockHref} style={{ ...style, "--fill": "0%" } as CSSProperties} title={CITY_BONUS[c.city]}>
                {crest}
                <span className="ccb-name">{c.city}</span>
                <span className="ccb-lock">✦ Premium</span>
              </a>
            );
          }
          return (
            <button
              key={c.city}
              type="button"
              className={`ccb${on ? " is-on" : ""}`}
              aria-pressed={on}
              onClick={() => onPick?.(c.city)}
              title={CITY_BONUS[c.city]}
              style={style}
            >
              {on ? <span className="ccb-flag">
                  ✓ <span className="ccb-flag-long">Crafting </span>here
                </span> : null}
              {crest}
              <span className="ccb-name">{c.city}</span>
              <span className="ccb-num">{c.topDaily > 0 ? short(c.topDaily) : "–"}</span>
              <span className="ccb-sub">a day</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** One craft of the free preview, as /api/market/teaser sends it (api/_lib/cityTeaser.js). */
type TeaserRow = {
  id: string;
  name: string;
  tier: number;
  enchant: number;
  bonusCity: boolean;
  materials: Array<{ city: string }>;
  artefact: { city: string } | null;
  cost: number;
  price: number; priceAt: number;
  profit: number;
  roi: number;
  sold: number;
  dailyProfit: number;
};
type TeaserCity = { city: string; count: number; topDaily: number; top: TeaserRow[] };

/**
 * Without premium: Lymhurst's best three crafts, worked out on the server. The rest never reaches
 * the browser, so there is nothing to unlock here; the other cities are shown locked.
 */
function Teaser({ region, guest, onTime }: { region: string; guest: boolean; onTime: (at: string | null) => void }) {
  const [cities, setCities] = useState<TeaserCity[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    setCities(null);
    setFailed(false);
    fetch(`/api/market/teaser?region=${region}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((data: { cities?: TeaserCity[]; pricesAt?: string }) => {
        if (!alive) return;
        setCities(data.cities ?? []);
        onTime(data.pricesAt ?? null);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [region, onTime]);

  if (failed) return <Gate status={{ kind: guest ? "guest" : "locked" }} />;
  if (!cities) return <p className="cc-note">Loading the market…</p>;
  const here = cities[0];
  const city = here?.city ?? "Lymhurst";
  const more = Math.max(0, (here?.count ?? 0) - (here?.top.length ?? 0));

  return (
    <>
      <section className="ccb-hero is-teaser" aria-label="Cities">
        <Banners
          picked={city}
          best={here?.topDaily ?? 0}
          lockHref={guest ? `/login?next=${encodeURIComponent("/city-crafter")}` : "/premium"}
          cities={CRAFT_CITIES.map((name) => ({ city: name, topDaily: name === city ? (here?.topDaily ?? 0) : 0 }))}
        />
      </section>

      <section className="cc-results" aria-label={`Best crafts in ${city}`}>
        <div className="cc-results-head">
          <h3>
            Free preview: the best 3 of {here?.count ?? 0} crafts in <b>{city}</b>
          </h3>
        </div>
        <div className="cc-table" role="table">
          <div className="cc-row cc-row-head" role="row">
            <span role="columnheader">Item</span>
            <span role="columnheader">Cost</span>
            <span role="columnheader">Sell order</span>
            <span role="columnheader">Profit</span>
            <span role="columnheader">Profit %</span>
            <span role="columnheader">Sold / day</span>
            <span role="columnheader">Profit / day</span>
          </div>
          {(here?.top ?? []).map((row) => {
            const away = [...new Set([...row.materials, ...(row.artefact ? [row.artefact] : [])].map((p) => p.city).filter((c) => c !== city))];
            return (
              <div key={row.id} className="cc-item" role="rowgroup">
                <div className="cc-row" role="row">
                  <span className="cc-name" role="cell">
                    <img src={iconUrl(row.id)} alt="" width={40} height={40} loading="lazy" />
                    <span>
                      <b>{row.name}</b>
                      <span className="cc-chips">
                        <i className="cc-chip" style={{ "--chip": ENCHANT_COLOR[row.enchant] } as CSSProperties}>
                          T{row.tier}.{row.enchant}
                        </i>
                        {row.bonusCity ? <i className="cc-chip is-gold">★ City bonus</i> : null}
                        {row.artefact ? <i className="cc-chip">Artefact</i> : null}
                        {away.length ? <i className="cc-chip is-blue">Materials from {away.join(", ")}</i> : null}
                      </span>
                    </span>
                  </span>
                  <span role="cell" data-label="Cost">{silver(row.cost)}</span>
                  <span role="cell" data-label="Sell order">
                    {silver(row.price)} <QuoteAge quote={{ unit: row.price, at: row.priceAt, src: isDailyAt(row.priceAt) ? "daily" : "live" }} now={nowMinute()} />
                  </span>
                  <span role="cell" data-label="Profit" className="cc-profit">+{silver(row.profit)}</span>
                  <span role="cell" data-label="Profit %">+{Math.round(row.roi)} %</span>
                  <span role="cell" data-label="Sold / day">{Math.round(row.sold)}</span>
                  <span role="cell" data-label="Profit / day" className="cc-daily">+{short(row.dailyProfit)}</span>
                </div>
              </div>
            );
          })}
        </div>
        {!here?.top.length ? <p className="cc-note">Nothing pays in {city} right now with the standard settings.</p> : null}
        <div className="cc-lock">
          <div className="cc-lock-rows" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <span key={i} />
            ))}
          </div>
          <div className="cc-lock-card">
            <b>{more > 0 ? `${more} more crafts pay in ${city}, and 6 more cities` : "Every craft in every city"}</b>
            <p>
              Premium shows all of them with the shopping list, your own settings (focus, journals, buy orders, instant sell) and
              live or daily prices.
            </p>
            {guest ? (
              <a className="cc-cta" href={`/login?next=${encodeURIComponent("/city-crafter")}`}>
                {TRIAL_CTA_GUEST}
              </a>
            ) : (
              <a className="cc-cta" href="/premium">
                {TRIAL_CTA}
              </a>
            )}
          </div>
        </div>
        <p className="cc-fine">
          The preview uses the standard settings: materials bought instantly where they are cheapest, sold by sell order, no focus, 4 %
          tax, live prices with the daily data where there is none.
        </p>
      </section>
    </>
  );
}

function Gate({ status }: { status: LiveStatus }) {
  let body: ReactNode;
  if (status.kind === "guest") {
    body = (
      <>
        <p>Sign in with Premium to see what pays in every city right now.</p>
        <a className="cc-cta" href={`/login?next=${encodeURIComponent("/city-crafter")}`}>
          {TRIAL_CTA_GUEST}
        </a>
      </>
    );
  } else if (status.kind === "locked") {
    body = (
      <>
        <p>The City Crafter is part of Premium: every craft in every city, priced live every 30 minutes.</p>
        <a className="cc-cta" href="/premium">
          {TRIAL_CTA}
        </a>
      </>
    );
  } else {
    body = <p>{status.kind === "error" ? status.message : "Live prices could not load."}</p>;
  }
  return <section className="cc-gate">{body}</section>;
}
