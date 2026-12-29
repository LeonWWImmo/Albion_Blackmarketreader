// Enchant Flipper (premium, hidden until the launch): buy gear in a city, put runes, souls or relics
// in and sell it one or more levels up, there or in another city, from the live snapshot every 30 minutes,
// its gaps filled with the daily data (core/enchant.ts). The head is a ladder: the item's price at .0 to .3, where you buy, what each
// step takes and where you sell.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { assetUrl } from "@shared/assets/assets";
import { useToolAccount } from "@shared/account/useToolAccount";
import { baseName } from "@shared/albion/itemNames";
import { loadLive, refreshDue, type LiveSnapshot, type LiveStatus } from "@shared/live/liveData";
import { PREMIUM_OPEN, premiumVisible } from "@shared/premium/premium";
import { useRegion } from "@shared/region/useRegion";
import { useSeo } from "@shared/seo/useSeo";
import { useRailCity } from "@shared/theme/useRailCity";
import { MobileNavBurger, ToolSearch, ToolTitle, useSessionState } from "../../shared";
import { baseName as withoutTier, iconUrl } from "../price-checker/core/items";
import { useItemIndex } from "../price-checker/hooks/usePriceData";
import { CREST, DATA_MODES, ENCHANT_COLOR, INFO, Label, NumberField, Seg, short, silver, useDaily, type DataMode } from "../city-crafter/kit";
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
/** the sticky tool bar's height and a little room */
const TOOLBAR = 86;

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
/** Lymhurst, or Lymhurst → Martlock when carried */
const routeOf = (f: EnchantFlip) => (f.sellCity === f.buyCity ? f.buyCity : `${f.buyCity} → ${f.sellCity}`);

/** A city's crest (Brecilien gets a mark). */
function Crest({ city, size = 20 }: { city: string; size?: number }) {
  const crest = CREST[city];
  if (crest) return <img className="cf-crest" src={assetUrl(crest)} alt="" width={size} height={size} />;
  return (
    <span className="cf-crest is-mark" style={{ width: size, height: size }} aria-hidden="true">
      {city.slice(0, 1)}
    </span>
  );
}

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

/** The side (ladder and settings) sticks below the tool bar; when it is taller than the window, with its bottom in view, so the settings stay reachable. */
function useStickySide() {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const place = () => el.style.setProperty("--ef-top", `${Math.min(TOOLBAR, window.innerHeight - el.offsetHeight - 12)}px`);
    place();
    const watch = new ResizeObserver(place);
    watch.observe(el);
    window.addEventListener("resize", place);
    return () => {
      watch.disconnect();
      window.removeEventListener("resize", place);
    };
  }, []);
  return ref;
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
  const [open, setOpen] = useState<string | null>(null);
  // the row shown on the ladder; the best one until a row is clicked
  const [picked, setPicked] = useState<string | null>(null);
  const side = useStickySide();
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

  const hero = flips.find((f) => flipKey(f) === picked) ?? flips.find((f) => !f.suspect) ?? null;
  const sinceMin = pricesAt ? now - pricesAt / 60000 : 0;

  return (
    <div className="cc-root ef-root">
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
          {live.kind === "ok" ? <ToolSearch placeholder="Search enchants" value={search} onChange={setSearch} /> : <ItemSearch />}
          {meta}
        </div>
      </header>

      <main className="cc-main">
        <section className="cc-hero">
          <span className="cc-kicker">✦ Premium · Enchant Flipper</span>
          <h2>Climb the ladder.</h2>
          <p>Buy the item, put runes, souls or relics in, sell it one step up. Same quality, in the same city or carried to the one that pays more.</p>
        </section>

        {live.kind === "error" || live.kind === "off" ? (
          <p className="cc-note">
            {live.kind === "error" ? live.message : "Live prices are off."}{" "}
            <button type="button" className="cf-link" onClick={() => void refresh()}>
              Try again
            </button>
          </p>
        ) : null}

        <div className="ef-layout">
          <div className="ef-list">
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
                        <i /> {dataMode === "daily" ? "Daily prices" : <>Live prices · {span(sinceMin)} ago{dataMode === "fill" ? ", daily for the rest" : ""}</>}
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
                      snap={market}
                      now={now}
                      albionPremium={opts.albionPremium}
                      picked={f === hero}
                      open={open === flipKey(f)}
                      onToggle={() => {
                        setPicked(flipKey(f));
                        setOpen(open === flipKey(f) ? null : flipKey(f));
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

          <aside className="ef-side" ref={side}>
            <div className="ef-stage">
              {hero && market ? (
                <>
                  <Ladder
                    key={flipKey(hero)}
                    base={hero.base}
                    from={hero.from}
                    to={hero.to}
                    quality={hero.quality}
                    city={hero.buyCity}
                    steps={ladderOf(market, hero, opts, now)}
                    nameOf={nameOf}
                    now={now}
                  />
                  <HeroResult flip={hero} nameOf={nameOf} />
                </>
              ) : market ? (
                <p className="cc-note">No enchant pays with these settings right now.</p>
              ) : teaser && teaser !== "failed" && teaser.top[0] && teaser.ladder ? (
                <>
                  <Ladder
                    base={teaser.top[0].base}
                    from={teaser.top[0].from}
                    to={teaser.top[0].to}
                    quality={teaser.top[0].quality}
                    city={teaser.top[0].buyCity}
                    steps={teaser.ladder}
                    nameOf={nameOf}
                    now={nowMinute()}
                  />
                  <HeroResult flip={teaser.top[0]} nameOf={nameOf} />
                </>
              ) : (
                <Ladder base="T6_MAIN_SWORD" from={1} to={2} quality={1} city="" steps={null} nameOf={nameOf} now={now} />
              )}
            </div>

            {snap ? (
              <section className="cc-filters" aria-label="Settings">
                <Seg label="Prices" info={INFO.flipPrices} value={dataMode} onChange={setDataMode} options={DATA_MODES} />
                <label className="cc-field">
                  <Label text="Buy in" info="Where you buy the item and its runes, souls and relics. A material none sells there fresh comes from the cheapest other city (marked *)." />
                  <select className="cf-select" value={opts.buyCity} onChange={(e) => set("buyCity", e.target.value)}>
                    <option value="ALL">Every city</option>
                    {CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="cc-field">
                  <Label text="Sell in" info="Where you sell the enchanted item: where you bought it, the city that pays best, or one city. Carrying it there is on you." />
                  <select className="cf-select" value={opts.sellCity} onChange={(e) => set("sellCity", e.target.value)}>
                    <option value={SAME_CITY}>Same city</option>
                    <option value="ALL">Best city</option>
                    {CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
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
                <Seg label="Tier" value={opts.tier} onChange={(v) => set("tier", v)} options={TIERS.map((t) => [t, t === "ALL" ? "All" : t] as [string, string])} />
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
              </section>
            ) : null}
          </aside>
        </div>
      </main>
      {layers}
    </div>
  );
}

type RowProps = {
  flip: EnchantFlip;
  name: string;
  nameOf: (id: string) => string;
  /** null in the free preview: no detail */
  snap: LiveSnapshot | null;
  now: number;
  albionPremium: boolean;
  /** shown on the ladder */
  picked: boolean;
  open: boolean;
  onToggle: () => void;
  /** the free preview's rows lead to sign in or premium */
  href?: string;
};

function EnchantRow({ flip, name, nameOf, snap, now, albionPremium, picked, open, onToggle, href }: RowProps) {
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
                <Crest city={flip.buyCity} size={14} /> {flip.buyCity}
                {flip.sellCity !== flip.buyCity ? " →" : ""}
              </span>
              {flip.sellCity !== flip.buyCity ? (
                <span>
                  <Crest city={flip.sellCity} size={14} /> {flip.sellCity}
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
    <div className={`cc-item${open ? " is-open" : ""}${picked ? " ef-picked" : ""}`} role="rowgroup">
      {href ? (
        <a className="cc-row" role="row" href={href}>
          {cells}
        </a>
      ) : (
        <button type="button" className="cc-row" role="row" aria-expanded={open} onClick={onToggle}>
          {cells}
        </button>
      )}
      {open && snap ? <EnchantDetail flip={flip} snap={snap} now={now} albionPremium={albionPremium} /> : null}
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

/** The best enchant's line under the ladder. */
function HeroResult({ flip, nameOf }: { flip: EnchantFlip; nameOf: (id: string) => string }) {
  return (
    <div className="ef-result">
      <span>
        <small>
          {nameOf(flip.base)} · {QUALITY_NAME[flip.quality]} · {routeOf(flip)}
        </small>
        Buy {silver(flip.buy)} + materials {silver(flip.materialCost)} → sell {silver(flip.sell)}
      </span>
      <span>
        <b>+{silver(flip.profit)}</b> <small>per item · {flip.sold == null ? "–" : Math.round(flip.sold).toLocaleString("de-DE")} sold a day</small>
      </span>
    </div>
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
            snap={null}
            now={now}
            albionPremium
            picked={i === 0}
            open={false}
            onToggle={() => undefined}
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
