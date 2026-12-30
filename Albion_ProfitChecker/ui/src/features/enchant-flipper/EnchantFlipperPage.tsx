// Enchant Flipper (premium, hidden until the launch): buy gear in a city, put runes, souls or relics
// in and sell it one or more levels up, there or in another city, from the live snapshot every 30 minutes,
// its gaps filled with the daily data (core/enchant.ts). Beside the list stands one enchant: the item's price
// at .0 to .3 as a ladder, what each step takes, and the whole math.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { assetUrl } from "@shared/assets/assets";
import { useToolAccount } from "@shared/account/useToolAccount";
import { baseName } from "@shared/albion/itemNames";
import { loadLive, refreshDue, type LiveSnapshot, type LiveStatus } from "@shared/live/liveData";
import { PREMIUM_OPEN, premiumVisible } from "@shared/premium/premium";
import { useRegion } from "@shared/region/useRegion";
import { useSeo } from "@shared/seo/useSeo";
import { useRailCity } from "@shared/theme/useRailCity";
import { useMediaQuery } from "@shared/hooks/useMediaQuery";
import { CityMark, toDetails } from "@shared/paper/kit";
import { CityPick } from "@shared/paper/CityPick";
import { BottomSheet } from "@shared/ui/BottomSheet";
import { InfoTip } from "@shared/ui/InfoTip";
import "@shared/paper/side.css";
import { MobileNavBurger, ToolSearch, ToolTitle, useSessionState } from "../../shared";
import { baseName as withoutTier, iconUrl } from "../price-checker/core/items";
import { useItemIndex } from "../price-checker/hooks/usePriceData";
import { DATA_MODES, ENCHANT_COLOR, FilterLine, INFO, Label, NumberField, Seg, short, silver, useDaily, type DataMode } from "../city-crafter/kit";
import { ageLabel } from "../city-flipper/core/flips";
import {
  enchantCount,
  enchantFlips,
  feeOf,
  idAt,
  ladderOf,
  MATERIAL_NAME,
  MATERIALS,
  QUALITY_NAME,
  SAME_CITY,
  type EnchantFlip,
  type EnchantOptions,
  type EnchantSort,
  type LadderStep,
  type MaterialUse
} from "./core/enchant";
import { autoAgeH } from "../city-flipper/core/flips";
import { fillSnapshot, isDailyAt } from "../../../api/_lib/dailyFill.js";
import "../bm-crafter/ui/bmCrafter.css";
import "../city-crafter/cityCrafter.css";
import "../city-flipper/cityFlipper.css";
import "./enchantFlipper.css";
import { TRIAL_CTA, TRIAL_CTA_GUEST } from "@shared/premium/premium";
import { ItemSearch } from "../price-checker/ui/ItemSearch";

const PAGE = 40;
const TIERS = ["ALL", "T4", "T5", "T6", "T7", "T8"];
const AGES = [1, 3, 6, 24, 72];
/** maxAgeH: 24 h, with only live prices 6 h (24 on a server where few are that young, autoAgeH) */
const AUTO = 0;
const CITIES = ["Caerleon", "Bridgewatch", "Fort Sterling", "Lymhurst", "Martlock", "Thetford", "Brecilien"];
/** the ladder's steps, .0 low to .3 high (share of its height) */
const STEP_HEIGHT = [44, 60, 77, 94];

type Settings = Omit<EnchantOptions, "search"> & { sort: EnchantSort };

const DEFAULTS: Settings = {
  mode: "order",
  albionPremium: true,
  maxAgeH: AUTO,
  minProfitPct: 10,
  minSold: 1,
  tier: "ALL",
  buyCity: "ALL",
  sellCity: SAME_CITY,
  from: "ALL",
  sort: "day"
};

const nowMinute = () => Math.round(Date.now() / 60000);
const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
/** minutes as "35 min" or "4 h" */
const span = (minutes: number) => (minutes < 60 ? `${Math.max(0, Math.round(minutes))} min` : `${Math.round(minutes / 60)} h`);
const flipKey = (f: EnchantFlip) => `${f.base}|${f.buyCity}|${f.sellCity}`;

/** A price's age, green while fresh, red when old. */
function Age({ at, now }: { at: number; now: number }) {
  const minutes = now - at;
  return <small className={`cc-age cf-age ${isDailyAt(at) ? "is-daily" : minutes <= 60 ? "is-fresh" : minutes <= 180 ? "is-ok" : "is-old"}`}>{ageLabel(at, now)}</small>;
}

/** T5.0 -> T5.2 as two coloured chips */
function Steps({ tier, from, to }: { tier: number; from: number; to: number }) {
  return (
    <span className="ef-steps">
      <i className="cc-chip" style={{ "--chip": ENCHANT_COLOR[from] } as CSSProperties}>
        T{tier}.{from}
      </i>
      <span aria-hidden="true">→</span>
      <i className="cc-chip" style={{ "--chip": ENCHANT_COLOR[to] } as CSSProperties}>
        T{tier}.{to}
      </i>
    </span>
  );
}

/** A rune's, soul's or relic's details on hover (or focus): price for one, the step's total, where and how old. */
function MaterialTip({ m, name, city, now }: { m: MaterialUse; name: string; city: string; now: number }) {
  return (
    <span className="ef-tip" role="tooltip">
      <b>{name}</b>
      <span>
        <em>Step</em> .{m.level - 1} → .{m.level}
      </span>
      <span>
        <em>Price for 1</em> {silver(m.price)}
      </span>
      <span>
        <em>{m.count} pieces</em> {silver(m.count * m.price)}
      </span>
      <span>
        <em>{m.city === city ? "Bought in" : "Cheapest in"}</em> {m.city}
      </span>
      <span>
        <em>Price seen</em> {ageLabel(m.at, now)}
      </span>
      {m.city !== city ? <small>None fresh in {city}: carry them over, they weigh next to nothing.</small> : null}
    </span>
  );
}

type LadderProps = {
  base: string;
  from: number;
  to: number;
  quality: number;
  city: string;
  /** each level's price, material, cost and profit; null: hidden (the locked view) */
  steps: LadderStep[] | null;
  nameOf: (id: string) => string;
  now: number;
};

/** The item at .0 to .3 as rising steps: buy, the materials between the steps, what each level above costs and makes. */
function Ladder({ base, from, to, quality, city, steps, nameOf, now }: LadderProps) {
  const tier = Number(base.match(/^T(\d)/)?.[1] ?? 4);
  const count = enchantCount(base);
  return (
    <div className="ef-ladder" aria-label="Price at each enchant level">
      {[0, 1, 2, 3].map((level) => {
        const step = steps?.[level];
        return (
          <div
            key={level}
            className={`ef-step${level >= from && level <= to ? " is-in" : ""}`}
            style={{ "--e": ENCHANT_COLOR[level], "--h": `${STEP_HEIGHT[level]}%`, "--d": `${level * 120}ms` } as CSSProperties}
          >
            {level === from ? <span className="ef-tag">Buy</span> : level === to ? <span className="ef-tag">Sell</span> : null}
            <img src={iconUrl(idAt(base, level), quality || 1, 128)} alt="" width={56} height={56} />
            <span className="ef-lv">.{level}</span>
            <span className="ef-pr">{step ? (step.price ? silver(step.price) : "–") : "✦"}</span>
            {step && level > from ? (
              <span className="ef-calc">
                <span>
                  <small>Enchant</small>
                  {step.enchantCost == null ? "–" : silver(step.enchantCost)}
                </span>
                <span className={step.profit == null ? "" : step.profit > 0 ? "is-plus" : "is-minus"}>
                  <small>Profit =</small>
                  {step.profit == null ? "–" : `${step.profit > 0 ? "+" : ""}${silver(step.profit)}`}
                </span>
              </span>
            ) : null}
          </div>
        );
      })}
      {[1, 2, 3].map((level) => {
        const used = level > from && level <= to;
        const m = steps?.[level].material;
        return (
          <div
            key={`m${level}`}
            className={`ef-join${used ? " is-in" : ""}`}
            style={{ "--x": `${level * 25}%` } as CSSProperties}
            tabIndex={steps ? 0 : undefined}
            aria-label={`${MATERIAL_NAME[level]}s: .${level - 1} → .${level}`}
          >
            <img src={iconUrl(`T${tier}_${MATERIALS[level]}`)} alt="" width={30} height={30} />
            <span>×{count}</span>
            {m ? <small>{short(m.count * m.price)}</small> : null}
            {m ? <MaterialTip m={m} name={nameOf(m.id)} city={city} now={now} /> : null}
            {steps && !m ? (
              <span className="ef-tip" role="tooltip">
                <b>{nameOf(`T${tier}_${MATERIALS[level]}`)}</b>
                <small>No fresh price in any city.</small>
              </span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

export function EnchantFlipperPage() {
  const visible = premiumVisible();
  const { pathname } = useLocation();
  const [region, setRegion] = useRegion();
  const [live, setLive] = useState<LiveStatus>({ kind: "loading" });
  const outside = live.kind === "guest" || live.kind === "locked";
  const teaser = useTeaser(region, outside);
  const { meta, layers } = useToolAccount(pathname, "enchant-flipper", region, setRegion, live.kind === "ok" ? live.snap.pricesAt : teaser && teaser !== "failed" ? teaser.pricesAt : null);

  const [picks, setOpts] = useSessionState<Settings>("ef-settings-3", DEFAULTS);
  const [dataMode, setDataMode] = useSessionState<DataMode>("ef-data", "fill");
  useRailCity(picks.buyCity);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(nowMinute);
  const [shown, setShown] = useState(PAGE);
  // the line whose details stand beside the list: the one under the pointer, or the one a click holds
  const [looked, setLooked] = useState<string | null>(null);
  const [held, setHeld] = useState<string | null>(null);
  const rest = useRef(0);
  const narrow = useMediaQuery("(max-width: 1180px)");
  const [sheet, setSheet] = useState<EnchantFlip | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const look = (key: string | null) => {
    window.clearTimeout(rest.current);
    if (key) rest.current = window.setTimeout(() => setLooked(key), 80);
  };
  // the real item names (the Price Checker's list); the id's words until it is loaded
  const { index } = useItemIndex();
  const nameOf = useMemo(() => {
    const names = new Map<string, string>();
    for (const item of index?.items ?? []) for (const id of item.variants) names.set(id, withoutTier(item.name));
    return (id: string) => names.get(id) ?? names.get(id.split("@")[0]) ?? baseName(id);
  }, [index]);

  useSeo({
    title: "Albion Online Enchant Flipper | Blackmarket Reader",
    description: "Live Albion Online enchant flips: buy gear, add runes, souls or relics and sell it higher, in the same city or another one, after tax.",
    canonical: "https://blackmarketreader.com/enchant-flipper",
    noindex: !PREMIUM_OPEN
  });

  useEffect(() => {
    document.body.classList.add("city-crafter-body");
    document.body.classList.remove("landing-body", "dashboard-body", "bm-crafter");
    return () => document.body.classList.remove("city-crafter-body");
  }, []);

  // the region asked last: a slower answer for the region before must not overwrite it
  const asked = useRef(region);
  asked.current = region;
  const refresh = useCallback(async () => {
    setBusy(true);
    const status = await loadLive(region);
    if (asked.current !== region) return;
    setLive(status);
    setBusy(false);
    setNow(nowMinute());
  }, [region]);

  useEffect(() => {
    if (!visible) return;
    setLive({ kind: "loading" });
    void refresh();
  }, [refresh, visible]);

  const snap: LiveSnapshot | null = live.kind === "ok" ? live.snap : null;
  const pricesAt = snap ? Date.parse(snap.pricesAt) : null;

  // the ages tick every minute; once the next snapshot is due, it is fetched (only while visible)
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(nowMinute());
      if (snap && document.visibilityState === "visible" && refreshDue(snap)) void refresh();
    }, 60000);
    return () => window.clearInterval(timer);
  }, [snap, refresh]);

  // the prices the page works with: live, live with its gaps filled by the daily data, or daily only
  const daily = useDaily(region, Boolean(snap) && dataMode !== "live");
  const autoAge = dataMode !== "live" || !snap ? 24 : autoAgeH(snap, now);
  const maxAgeH = picks.maxAgeH || autoAge;
  const market = useMemo(() => {
    if (!snap || dataMode === "live") return snap;
    return daily === undefined ? null : fillSnapshot(snap, daily, { maxAgeH, now, live: dataMode === "fill" });
  }, [snap, daily, dataMode, maxAgeH, now]);
  // a filled market has settled the ages already
  const opts = useMemo(() => ({ ...picks, maxAgeH: dataMode === "live" ? maxAgeH : Infinity }), [picks, dataMode, maxAgeH]);
  useEffect(() => setShown(PAGE), [picks, search, dataMode]);

  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => setOpts((o) => ({ ...o, [key]: value }));

  const flips = useMemo(() => (market ? enchantFlips(market, { ...opts, search }, now, nameOf, opts.sort) : []), [market, opts, search, now, nameOf]);

  if (!visible) return <Navigate to="/" replace />;

  const wanted = held ?? looked;
  const hero = flips.find((f) => flipKey(f) === wanted) ?? flips.find((f) => !f.suspect) ?? null;
  const side = (flip: EnchantFlip, inSheet: boolean) =>
    market ? (
      <EnchantSide flip={flip} nameOf={nameOf} now={now} steps={ladderOf(market, flip, opts, now)} sheet={inSheet}>
        <EnchantDetail flip={flip} snap={market} now={now} albionPremium={opts.albionPremium} />
      </EnchantSide>
    ) : null;
  // its prices as they are now
  const inSheet = sheet && (flips.find((f) => flipKey(f) === flipKey(sheet)) ?? sheet);
  const hasMore = (["mode", "albionPremium", "minProfitPct", "minSold", "maxAgeH"] as const).some((key) => picks[key] !== DEFAULTS[key]);
  const sinceMin = pricesAt ? now - pricesAt / 60000 : 0;

  return (
    <div className="cc-root ef-root">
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
          {live.kind === "ok" ? <ToolSearch placeholder="Search enchants" value={search} onChange={setSearch} /> : <ItemSearch />}
          {meta}
        </div>
      </header>

      <main className="cc-main">
        {snap ? null : (
          <section className="cc-hero">
            <h2>Climb the ladder.</h2>
            <p>Buy the item, put runes, souls or relics in, sell it one step up. Same quality, in the same city or carried to the one that pays more.</p>
          </section>
        )}
        {snap ? (
          <FilterLine changed={hasMore} more={<>
            <Seg
              label="Sell"
              info="Sell order: bought and sold in the same quality (enchanting keeps it), 2.5 % setup fee plus tax. Instantly: the cheapest of any quality, sold into the best buy order, tax only."
              value={opts.mode}
              onChange={(v) => set("mode", v)}
              options={[
                ["order", "Sell order"],
                ["instant", "Instantly"]
              ]}
            />
            <Seg
              label="Tax"
              info="Sales tax: 4 % with Albion Premium, 8 % without."
              value={opts.albionPremium ? "4" : "8"}
              onChange={(v) => set("albionPremium", v === "4")}
              options={[
                ["4", "4 %"],
                ["8", "8 %"]
              ]}
            />
            <NumberField label="Profit % ≥" value={opts.minProfitPct} onChange={(v) => set("minProfitPct", v)} />
            <NumberField label="Sold / day ≥" value={opts.minSold} onChange={(v) => set("minSold", v)} />
            <label className="cc-field">
              <Label text="Live prices max" info="Live prices older than this are ignored: an old order may be gone already. With Live + daily the daily data takes their place (Auto: 24 hours). With Live, Auto is 6 hours, or 24 while few prices of this server are that young." />
              <select className="cf-select" value={picks.maxAgeH} disabled={dataMode === "daily"} onChange={(e) => set("maxAgeH", Number(e.target.value))}>
                <option value={AUTO}>Auto ({autoAge} h)</option>
                {AGES.map((h) => (
                  <option key={h} value={h}>
                    {h} h old
                  </option>
                ))}
              </select>
            </label>
          </>}>
            <div className="ef-route">
              <CityPick label="Buy in" value={opts.buyCity} onPick={(v) => set("buyCity", v)} options={[{ value: "ALL", any: true, text: "Every city" }, ...CITIES.map((c) => ({ value: c, text: c }))]} />
              <span aria-hidden="true">→</span>
              <CityPick label="Sell in" value={opts.sellCity} onPick={(v) => set("sellCity", v)} options={[{ value: SAME_CITY, any: true, text: "Same city" }, { value: "ALL", any: true, text: "Best city" }, ...CITIES.map((c) => ({ value: c, text: c }))]} />
              <InfoTip label="About the two cities">Buy in: where you buy the item and its runes, souls and relics. A material none sells there fresh comes from the cheapest other city (marked *). Sell in: where you bought it, the city that pays best, or one city. Carrying it there is on you.</InfoTip>
            </div>
            <Seg label="Prices" info={INFO.flipPrices} value={dataMode} onChange={setDataMode} options={DATA_MODES} />
            <Seg label="Tier" value={opts.tier} onChange={(v) => set("tier", v)} options={TIERS.map((t) => [t, t === "ALL" ? "All" : t] as [string, string])} />
            <Seg
              label="Buy at"
              info="The level you buy. From there one or more steps up: .0 → .1 takes runes, .1 → .2 souls, .2 → .3 relics."
              value={opts.from}
              onChange={(v) => set("from", v)}
              options={[
                ["ALL", "Any"],
                ["0", ".0"],
                ["1", ".1"],
                ["2", ".2"]
              ]}
            />
          </FilterLine>
        ) : null}

        {live.kind === "error" || live.kind === "off" ? (
          <p className="cc-note">
            {live.kind === "error" ? live.message : "Live prices are off."}{" "}
            <button type="button" className="cf-link" onClick={() => void refresh()}>
              Try again
            </button>
          </p>
        ) : null}

        <div className="pp">
          <div className="pp-list">
            {outside ? (
              teaser === "failed" ? (
                <Locked guest={live.kind === "guest"} />
              ) : teaser ? (
                <TeaserList data={teaser} guest={live.kind === "guest"} nameOf={nameOf} />
              ) : (
                <p className="cc-note">Loading the market…</p>
              )
            ) : null}
            {live.kind === "loading" || (snap && !market) ? <p className="cc-note">Loading the market…</p> : null}
            {snap && market ? (
              <section className="cc-results" aria-label="Enchants">
                <div className="cc-results-head">
                  <h3>
                    {flips.length.toLocaleString("de-DE")} enchants {opts.buyCity === "ALL" ? "in every city" : <>buying in <b>{opts.buyCity}</b></>}
                  </h3>
                  <span className="cf-status">
                    {pricesAt ? (
                      <span className="cc-live">
                        <i /> {dataMode === "daily" ? "Daily prices" : `Live, ${span(sinceMin)} ago`}
                      </span>
                    ) : null}
                    <button type="button" className="cf-badge cf-refresh" onClick={() => void refresh()} disabled={busy}>
                      {busy ? "Loading…" : "↻ Refresh"}
                    </button>
                  </span>
                  <Seg
                    label="Sort"
                    value={opts.sort}
                    onChange={(v) => set("sort", v)}
                    options={[
                      ["day", "Silver / day"],
                      ["silver", "Profit"],
                      ["pct", "Profit %"]
                    ]}
                  />
                </div>
                <div className="cc-table" role="table">
                  <div className="cc-row cc-row-head" role="row">
                    <span role="columnheader">Item</span>
                    <span role="columnheader">Buy</span>
                    <span role="columnheader">Materials</span>
                    <span role="columnheader">Sell</span>
                    <span role="columnheader">Profit</span>
                    <span role="columnheader">Sold / day</span>
                  </div>
                  {flips.slice(0, shown).map((f) => (
                    <EnchantRow
                      key={flipKey(f)}
                      flip={f}
                      name={nameOf(f.base)}
                      nameOf={nameOf}
                      now={now}
                      picked={!narrow && f === hero}
                      held={held !== null}
                      onLook={narrow ? undefined : (on) => look(on ? flipKey(f) : null)}
                      onOpen={(event) => {
                        if (!narrow) {
                          if (held !== flipKey(f)) toDetails(event);
                          return setHeld(held === flipKey(f) ? null : flipKey(f));
                        }
                        setSheet(f);
                        setSheetOpen(true);
                      }}
                    />
                  ))}
                </div>
                {!flips.length ? <p className="cc-note">No enchant matches these settings right now. Try {dataMode === "fill" ? "" : "Live + daily, "}a lower profit % or other cities.</p> : null}
                {flips.length > shown ? (
                  <button type="button" className="cc-more" onClick={() => setShown(shown + PAGE)}>
                    Show more ({(flips.length - shown).toLocaleString("de-DE")})
                  </button>
                ) : null}
                <p className="cc-fine">
                  Prices are the best orders players with the Albion Data Client saw, so check them in game before you buy. A price marked daily comes from the daily data. Profits are after tax and fees.
                  Enchanting keeps the quality, so a sell order is bought and sold in the same one. Sold / day is the enchanted item&apos;s average in the city you sell in
                  over the last 7 days{snap.volumeAt ? ` (as of ${clock(Date.parse(snap.volumeAt))})` : ""}. Next snapshot around{" "}
                  {pricesAt ? clock(pricesAt + 30 * 60000) : "–"}.
                </p>
              </section>
            ) : null}
          </div>

          {hero && market ? (
            narrow ? null : side(hero, false)
          ) : teaser && teaser !== "failed" && teaser.top[0] && teaser.ladder ? (
            <EnchantSide flip={teaser.top[0]} nameOf={nameOf} now={nowMinute()} steps={teaser.ladder} sheet={narrow}>
              <p>
                Buy {silver(teaser.top[0].buy)} and materials {silver(teaser.top[0].materialCost)}, sell for {silver(teaser.top[0].sell)}.
              </p>
            </EnchantSide>
          ) : market ? null : (
            <aside className={`pp-side ef-side${narrow ? " is-sheet" : ""}`} data-city="Lymhurst">
              <Ladder base="T6_MAIN_SWORD" from={1} to={2} quality={1} city="" steps={null} nameOf={nameOf} now={now} />
            </aside>
          )}
        </div>
        {inSheet ? (
          <BottomSheet open={narrow && sheetOpen} onClose={() => setSheetOpen(false)} label={nameOf(inSheet.base)} accent="var(--t-ink)">
            {side(inSheet, true)}
          </BottomSheet>
        ) : null}
      </main>
      {layers}
    </div>
  );
}

type RowProps = {
  flip: EnchantFlip;
  name: string;
  nameOf: (id: string) => string;
  now: number;
  /** its details stand beside the list, held there by a click */
  picked: boolean;
  held?: boolean;
  onLook?: (on: boolean) => void;
  onOpen?: (event: { detail: number }) => void;
  /** the free preview's rows lead to sign in or premium */
  href?: string;
};

function EnchantRow({ flip, name, nameOf, now, picked, held, onLook, onOpen, href }: RowProps) {
  const cells = (
    <>
      <span className="cc-name" role="cell">
        <img src={iconUrl(idAt(flip.base, flip.to), flip.quality || 1)} alt="" width={40} height={40} loading="lazy" />
        <span>
          <b>
            {name}
            {flip.quality ? <em className="ef-quality">{QUALITY_NAME[flip.quality]}</em> : null}
          </b>
          <span className="cc-chips">
            <Steps tier={flip.tier} from={flip.from} to={flip.to} />
            <small className="ef-city">
              <span>
                <CityMark city={flip.buyCity} size={16} /> {flip.buyCity}
                {flip.sellCity !== flip.buyCity ? " →" : ""}
              </span>
              {flip.sellCity !== flip.buyCity ? (
                <span>
                  <CityMark city={flip.sellCity} size={16} /> {flip.sellCity}
                </span>
              ) : null}
            </small>
            {flip.suspect ? <i className="cc-chip is-red">Check the price</i> : null}
          </span>
        </span>
      </span>
      <span role="cell" data-label="Buy">
        {silver(flip.buy)} <Age at={flip.buyAt} now={now} />
      </span>
      <span role="cell" data-label="Materials" className="ef-mats">
        <span>
          {flip.materials.map((m) => (
            <span key={m.level} className="ef-mat">
              <img src={iconUrl(m.id)} alt={MATERIAL_NAME[m.level]} width={20} height={20} loading="lazy" />
              {m.city !== flip.buyCity ? <i aria-label={`from ${m.city}`}>*</i> : null}
              <MaterialTip m={m} name={nameOf(m.id)} city={flip.buyCity} now={now} />
            </span>
          ))}
        </span>
        <small>{silver(flip.materialCost)}</small>
      </span>
      <span role="cell" data-label={flip.instant ? "Sell (buy order)" : "Sell (order)"}>
        {silver(flip.sell)} <Age at={flip.sellAt} now={now} />
      </span>
      <span role="cell" data-label="Profit" className="cc-profit ef-profit-cell">
        +{silver(flip.profit)}
        <small>+{Math.round(flip.profitPct)} %</small>
      </span>
      <span role="cell" data-label="Sold / day" className="cc-daily">
        {flip.sold == null ? "–" : Math.round(flip.sold).toLocaleString("de-DE")}
      </span>
    </>
  );
  return (
    <div className={`cc-item${picked ? ` is-current${held ? " is-held" : ""}` : ""}`} data-city={flip.buyCity} role="rowgroup">
      {href ? (
        <a className="cc-row" role="row" href={href}>
          {cells}
        </a>
      ) : (
        <button type="button" className="cc-row" role="row" aria-pressed={picked && held} onClick={onOpen} onPointerEnter={(event) => event.pointerType !== "touch" && onLook?.(true)} onPointerLeave={() => onLook?.(false)} onFocus={() => onLook?.(true)}>
          {cells}
        </button>
      )}
    </div>
  );
}

/** The item at .0 to .3 in one market: cheapest listing, best buy order, sold a day. */
function LevelTable({ flip, snap, now, city, role }: { flip: EnchantFlip; snap: LiveSnapshot; now: number; city: string; role: "both" | "buy" | "sell" }) {
  const at = snap.locations.indexOf(city);
  return (
    <div>
      <h4>
        {role === "buy" ? "Buy in" : role === "sell" ? "Sell in" : "Every level in"} {city}
      </h4>
      <div className="cc-shop cf-markets">
        <div className="cc-shop-row cc-shop-head">
          <span>Level</span>
          <span>Cheapest listing</span>
          <span>Best buy order</span>
          <span>Sold / day</span>
        </div>
        {[0, 1, 2, 3].map((level) => {
          const cell = snap.prices[idAt(flip.base, level)]?.[at];
          const vol = snap.volume[idAt(flip.base, level)]?.[at];
          const isFrom = level === flip.from && role !== "sell";
          const isTo = level === flip.to && role !== "buy";
          return (
            <div key={level} className={`cc-shop-row${isFrom ? " is-from" : ""}${isTo ? " is-to" : ""}`}>
              <span>
                <b>
                  <i className="cc-chip" style={{ "--chip": ENCHANT_COLOR[level] } as CSSProperties}>
                    T{flip.tier}.{level}
                  </i>
                </b>
                {isFrom ? <small>buy</small> : isTo ? <small>sell</small> : null}
              </span>
              <span>{cell && cell[0] ? <>{silver(cell[0])} <Age at={cell[1]} now={now} /></> : "–"}</span>
              <span>{cell && cell[2] ? <>{silver(cell[2])} <Age at={cell[3]} now={now} /></> : "–"}</span>
              <span>{vol ? Math.round(vol[0]).toLocaleString("de-DE") : "–"}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** One enchant in detail: the math on the left, the item's levels where it is bought and sold on the right. */
function EnchantDetail({ flip, snap, now, albionPremium }: { flip: EnchantFlip; snap: LiveSnapshot; now: number; albionPremium: boolean }) {
  const fee = feeOf(albionPremium, flip.instant);
  const cost = flip.buy + flip.materialCost;
  const quality = flip.quality ? ` (${QUALITY_NAME[flip.quality]})` : "";
  const carried = flip.sellCity !== flip.buyCity;
  return (
    <div className="cc-detail">
      <div>
        <h4>The enchant · one item</h4>
        <ul>
          <li>
            <span>
              Buy .{flip.from}
              {quality} in {flip.buyCity}
            </span>
            <b>{silver(flip.buy)}</b>
          </li>
          {flip.materials.map((m) => (
            <li key={m.level}>
              <span>
                {m.count} × {MATERIAL_NAME[m.level]} at {silver(m.price)}
                {m.city !== flip.buyCity ? ` (from ${m.city})` : ""}
              </span>
              <b>{silver(m.count * m.price)}</b>
            </li>
          ))}
          <li>
            <span>
              {carried ? `Carry it to ${flip.sellCity}, ` : ""}
              {flip.instant ? "sell into the best buy order" : "list a sell order"} at .{flip.to}
            </span>
            <b>{silver(flip.sell)}</b>
          </li>
          <li>
            <span>
              Tax{flip.instant ? "" : " and setup fee"} ({(fee * 100).toFixed(1)} %)
            </span>
            <b>−{silver(flip.sell * fee)}</b>
          </li>
          <li className="is-total">
            <span>Profit per item</span>
            <b className="cc-plus">+{silver(flip.profit)}</b>
          </li>
        </ul>
        <p className="cc-explain">
          You put in <b>{silver(cost)}</b> and get <b>{silver(flip.net)}</b> back: <b>+{silver(flip.profit)}</b>, that is <b>+{Math.round(flip.profitPct)} %</b> on your
          silver.{carried ? " Carrying it is on you: the route is not priced in." : ""}
        </p>
      </div>
      <div className="ef-levels">
        {carried ? (
          <>
            <LevelTable flip={flip} snap={snap} now={now} city={flip.buyCity} role="buy" />
            <LevelTable flip={flip} snap={snap} now={now} city={flip.sellCity} role="sell" />
          </>
        ) : (
          <LevelTable flip={flip} snap={snap} now={now} city={flip.buyCity} role="both" />
        )}
      </div>
    </div>
  );
}

/** One enchant beside the list: what it is, what it brings, the ladder, and the math as children. */
function EnchantSide({ flip, nameOf, now, steps, sheet, children }: { flip: EnchantFlip; nameOf: (id: string) => string; now: number; steps: LadderStep[]; sheet?: boolean; children: ReactNode }) {
  return (
    <aside tabIndex={-1} className={`pp-side ef-side${sheet ? " is-sheet" : ""}`} data-city={flip.buyCity} aria-label={nameOf(flip.base)}>
      <p className="ef-where">
        <CityMark city={flip.buyCity} size={24} />
        Buy in {flip.buyCity}{flip.sellCity === flip.buyCity ? ", sell there" : `, sell in ${flip.sellCity}`}
        <b>{flip.tier}.{flip.from} → {flip.tier}.{flip.to}</b>
      </p>
      <h2>{nameOf(flip.base)}{flip.quality ? <small>{QUALITY_NAME[flip.quality]}</small> : null}</h2>
      {flip.suspect ? <p className="ef-warn">This price is probably not real. Check it in the game before you buy.</p> : null}
      <p className="ef-gain"><strong>+{silver(flip.profit)}</strong><span>+{Math.round(flip.profitPct)}%</span></p>
      <p className="ef-sold"><b>{flip.sold == null ? "–" : silver(flip.sold)}</b> sold a day{flip.sold ? <>, <b>{short(flip.profit * flip.sold)}</b> if all are yours</> : null}</p>
      <Ladder key={flipKey(flip)} base={flip.base} from={flip.from} to={flip.to} quality={flip.quality} city={flip.buyCity} steps={steps} nameOf={nameOf} now={now} />
      {children}
    </aside>
  );
}

/** The free preview, as /api/market/teaser?tool=enchant sends it (api/_lib/enchantTeaser.js). */
type EnchantTeaser = { city: string; pricesAt: string; total: number; count: number; settings: { maxAgeH: number }; top: EnchantFlip[]; ladder: LadderStep[] | null };

/** Without premium: the free preview from the server (only while `on`); "failed" when it cannot load. */
function useTeaser(region: string, on: boolean) {
  const [data, setData] = useState<EnchantTeaser | "failed" | null>(null);
  useEffect(() => {
    if (!on) return;
    let alive = true;
    setData(null);
    fetch(`/api/market/teaser?region=${region}&tool=enchant`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((body: EnchantTeaser) => alive && setData(body))
      .catch(() => alive && setData("failed"));
    return () => {
      alive = false;
    };
  }, [region, on]);
  return on ? data : null;
}

/**
 * Lymhurst's best three enchants, worked out on the server with the standard settings. The rest
 * never reaches the browser, so there is nothing to unlock here.
 */
function TeaserList({ data, guest, nameOf }: { data: EnchantTeaser; guest: boolean; nameOf: (id: string) => string }) {
  const href = guest ? `/login?next=${encodeURIComponent("/enchant-flipper")}` : "/premium";
  const now = nowMinute();
  const more = Math.max(0, data.total - data.top.length);
  return (
    <section className="cc-results" aria-label={`Best enchants in ${data.city}`}>
      <div className="cc-results-head">
        <h3>
          Free preview: the best 3 of {data.count.toLocaleString("de-DE")} enchants in <b>{data.city}</b>
        </h3>
      </div>
      <div className="cc-table" role="table">
        <div className="cc-row cc-row-head" role="row">
          <span role="columnheader">Item</span>
          <span role="columnheader">Buy</span>
          <span role="columnheader">Materials</span>
          <span role="columnheader">Sell</span>
          <span role="columnheader">Profit</span>
          <span role="columnheader">Sold / day</span>
        </div>
        {data.top.map((f, i) => (
          <EnchantRow
            key={flipKey(f)}
            flip={f}
            name={nameOf(f.base)}
            nameOf={nameOf}
            now={now}
            picked={i === 0}
            href={href}
          />
        ))}
      </div>
      {!data.top.length ? <p className="cc-note">No enchant pays in {data.city} right now with the standard settings.</p> : null}
      <div className="cc-lock">
        <div className="cc-lock-rows" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <span key={i} />
          ))}
        </div>
        <div className="cc-lock-card">
          <b>{more > 0 ? `${more.toLocaleString("de-DE")} more enchants that pay, in every city` : "Every enchant that pays, in every city"}</b>
          <p>Premium shows every item from .0 to .3 in every city, sold where you buy or carried to the city that pays more, with your own settings.</p>
          <a className="cc-cta" href={href}>
            {guest ? TRIAL_CTA_GUEST : TRIAL_CTA}
          </a>
        </div>
      </div>
      <p className="cc-fine">
        The preview uses the standard settings: bought and sold in the same quality and city with a sell order, 4 % tax. Live prices, and the daily data (marked daily) where there is none.
        Sold / day is the enchanted item&apos;s average over the last 7 days.
      </p>
    </section>
  );
}

/** What guests and players without premium see when the preview cannot load: the list locked and the way in. */
function Locked({ guest }: { guest: boolean }) {
  const href = guest ? `/login?next=${encodeURIComponent("/enchant-flipper")}` : "/premium";
  return (
    <section className="cc-results">
      <div className="cc-lock">
        <div className="cc-lock-rows" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <span key={i} />
          ))}
        </div>
        <div className="cc-lock-card">
          <b>Every enchant that pays, in every city</b>
          <p>Every item from .0 to .3 with runes, souls and relics, fresh every 30 minutes, with the price age and how much sells a day.</p>
          <a className="cc-cta" href={href}>
            {guest ? TRIAL_CTA_GUEST : TRIAL_CTA}
          </a>
        </div>
      </div>
    </section>
  );
}
