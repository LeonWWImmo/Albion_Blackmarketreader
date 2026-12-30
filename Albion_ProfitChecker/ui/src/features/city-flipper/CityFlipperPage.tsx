// City Flipper (premium, hidden until the launch): buy in one market, carry it, sell in another,
// from the live snapshot every 30 minutes, its gaps filled with the daily data (core/flips.ts). Built like the City Crafter: pick the city
// you buy in, then each item's best route from there. The free daily Black Market deals stay on the
// dashboard (the Blackmarket Flipper).
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { assetUrl } from "@shared/assets/assets";
import { useToolAccount } from "@shared/account/useToolAccount";
import { baseName } from "@shared/albion/itemNames";
import { hasSales, loadLive, refreshDue, type LiveStatus } from "@shared/live/liveData";
import { CITY_FLIPPER_LOOKS, looksVisible, useLook } from "@shared/looks/looks";
import { PREMIUM_OPEN, premiumVisible } from "@shared/premium/premium";
import { useRegion } from "@shared/region/useRegion";
import { useSeo } from "@shared/seo/useSeo";
import { useRailCity } from "@shared/theme/useRailCity";
import { MobileNavBurger, ToolSearch, ToolTitle, useSessionState } from "../../shared";
import { baseName as withoutTier, iconUrl } from "../price-checker/core/items";
import { useItemIndex } from "../price-checker/hooks/usePriceData";
import { CREST, DATA_MODES, ENCHANT_COLOR, INFO, Label, NumberField, Seg, short, silver, useDaily, type DataMode } from "../city-crafter/kit";
import { ageLabel, BLACK_MARKET, bestPerItem, autoAgeH, cityPotential, computeRoutes, SALES_TAX, SETUP_FEE, type Flip, type FlipOptions, type LiveSnapshot } from "./core/flips";
import { fillSnapshot, isDailyAt, withSales } from "../../../api/_lib/dailyFill.js";
import "../bm-crafter/ui/bmCrafter.css";
import "../city-crafter/cityCrafter.css";
import "./cityFlipper.css";
import { TRIAL_CTA, TRIAL_CTA_GUEST } from "@shared/premium/premium";
import { ItemSearch } from "../price-checker/ui/ItemSearch";

// another look of this tool, to compare (shared/looks/looks.ts): not for players yet
const Journey = lazy(() => import("./journey/Journey"));
const LookSwitch = lazy(() => import("@shared/looks/LookSwitch"));

const PAGE = 40;
/** The job runs every 30 minutes; a little later the next snapshot is there. */
const NEXT_AFTER_MIN = 32;
const TIERS = ["ALL", "T4", "T5", "T6", "T7", "T8"];
const AGES = [1, 3, 6, 24, 72];
/** maxAgeH: 24 h, with only live prices 6 h (24 on a server where few are that young, autoAgeH) */
const AUTO = 0;
/** the markets you can buy in (the Black Market only buys) */
const BUY_CITIES = ["Caerleon", "Bridgewatch", "Fort Sterling", "Lymhurst", "Martlock", "Thetford", "Brecilien"];

/** the filters, the city you buy in and where you sell ("ALL" when open) */
type Settings = Omit<FlipOptions, "search"> & { from: string; to: string };

// city buy orders are thin, so city flips start with sell orders
const DEFAULTS: Settings = {
  from: "ALL",
  to: BLACK_MARKET,
  mode: "order",
  albionPremium: true,
  maxAgeH: AUTO,
  minProfitPct: 10,
  maxCost: null,
  minSold: 1,
  tier: "ALL",
  sort: "silver"
};

/** behind the numbers of the hero and the city cards (core/flips.ts cityPotential) */
const POTENTIAL = "Potential: profit per item × pieces a day. Pieces: what the target market sells a day, but never more than the city you buy in trades.";

const nowMinute = () => Math.round(Date.now() / 60000);
const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const tierOf = (id: string) => Number(id.match(/^T(\d)/)?.[1] ?? 0);
const enchantOf = (id: string) => Number(id.match(/@([1-4])/)?.[1] ?? 0);
/** minutes as "35 min" or "4 h" */
const span = (minutes: number) => (minutes < 60 ? `${Math.max(0, Math.round(minutes))} min` : `${Math.round(minutes / 60)} h`);

/** A market's crest (the Black Market and Brecilien get a mark). */
function Crest({ city, size = 20 }: { city: string; size?: number }) {
  const crest = CREST[city];
  if (crest) return <img className="cf-crest" src={assetUrl(crest)} alt="" width={size} height={size} />;
  return (
    <span className={`cf-crest is-mark${city === BLACK_MARKET ? " is-bm" : ""}`} style={{ width: size, height: size }} aria-hidden="true">
      {city === BLACK_MARKET ? "BM" : city.slice(0, 1)}
    </span>
  );
}

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

/** A number whose digits roll into place like an odometer (and roll again when it changes). */
function Odometer({ value }: { value: number }) {
  const text = Math.round(value).toLocaleString("de-DE");
  // start at 0 so the digits roll in on the first paint
  const [rolled, setRolled] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setRolled(true), 60);
    return () => window.clearTimeout(timer);
  }, []);
  const chars = [...text];
  let digit = 0;
  return (
    <span className="cf-odo" role="img" aria-label={`${text} potential silver a day`}>
      {chars.map((ch, i) => {
        // keyed from the right, so a column keeps its place (and rolls) when the number changes
        const key = chars.length - i;
        if (!/\d/.test(ch))
          return (
            <span key={`s${key}`} className="cf-odo-sep" aria-hidden="true">
              {ch}
            </span>
          );
        const delay = digit++ * 70;
        return (
          <span key={key} className="cf-odo-digit" aria-hidden="true">
            <span style={{ transform: `translateY(-${rolled ? Number(ch) : 0}em)`, transitionDelay: `${delay}ms` }}>
              {DIGITS.map((n) => (
                <i key={n}>{n}</i>
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
}

/** A ring that runs down to the next snapshot (one every 30 minutes). */
function NextPrices({ pricesAt }: { pricesAt: number }) {
  const [nowMs, setNowMs] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const left = Math.max(0, pricesAt + NEXT_AFTER_MIN * 60000 - nowMs);
  const share = Math.min(1, left / (30 * 60000));
  const r = 48;
  const length = 2 * Math.PI * r;
  return (
    <div className="cf-next" aria-label="Time until the next prices">
      <div className="cf-ring">
        <svg width="110" height="110" viewBox="0 0 110 110" aria-hidden="true">
          <defs>
            <linearGradient id="cf-ring-gold">
              <stop offset="0" stopColor="#b8862f" />
              <stop offset="1" stopColor="#ffe7a8" />
            </linearGradient>
          </defs>
          <circle cx="55" cy="55" r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="6" />
          <circle cx="55" cy="55" r={r} fill="none" stroke="url(#cf-ring-gold)" strokeWidth="6" strokeLinecap="round" strokeDasharray={length} strokeDashoffset={length * (1 - share)} />
        </svg>
        <b>{left > 0 ? `${Math.floor(left / 60000)}:${String(Math.floor((left % 60000) / 1000)).padStart(2, "0")}` : "soon"}</b>
      </div>
      new prices in
    </div>
  );
}

/** A price's age, green while fresh, red when old. */
function Age({ at, now }: { at: number; now: number }) {
  const minutes = now - at;
  return <small className={`cc-age cf-age ${isDailyAt(at) ? "is-daily" : minutes <= 60 ? "is-fresh" : minutes <= 180 ? "is-ok" : "is-old"}`}>{ageLabel(at, now)}</small>;
}

export function CityFlipperPage() {
  const visible = premiumVisible();
  const { pathname } = useLocation();
  const [region, setRegion] = useRegion();
  const [look, setLook] = useLook("city-flipper", CITY_FLIPPER_LOOKS);
  const isJourney = look === "journey";
  // the free preview's time; with premium the snapshot's own (both: when the live prices were taken)
  const [previewAt, setPreviewAt] = useState<string | null>(null);
  const [live, setLive] = useState<LiveStatus>({ kind: "loading" });
  const { meta, layers } = useToolAccount(pathname, "city-flipper", region, setRegion, live.kind === "ok" ? live.snap.pricesAt : previewAt);

  const [picks, setOpts] = useSessionState<Settings>("cf-settings-3", DEFAULTS);
  const [dataMode, setDataMode] = useSessionState<DataMode>("cf-data", "fill");
  useRailCity(picks.from);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(nowMinute);
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);
  // the real item names (the Price Checker's list); the id's words until it is loaded
  const { index } = useItemIndex();
  const nameOf = useMemo(() => {
    const names = new Map<string, string>();
    for (const item of index?.items ?? []) for (const id of item.variants) names.set(id, withoutTier(item.name));
    return (id: string) => names.get(id) ?? names.get(id.split("@")[0]) ?? baseName(id);
  }, [index]);

  useSeo({
    title: "Albion Online City Flipper | Blackmarket Reader",
    description: "Live Albion Online flips between every city and the Black Market, after tax, from prices refreshed every 30 minutes.",
    canonical: "https://blackmarketreader.com/city-flipper",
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

  const snap = live.kind === "ok" ? (live.snap as unknown as LiveSnapshot) : null;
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
  const daily = useDaily(region, snap !== null && (dataMode !== "live" || !hasSales(snap)));
  const autoAge = dataMode !== "live" || !snap ? 24 : autoAgeH(snap, now);
  const maxAgeH = picks.maxAgeH || autoAge;
  const market = useMemo(() => {
    if (!snap || dataMode === "live") return snap && withSales(snap, daily);
    return daily === undefined ? null : fillSnapshot(snap, daily, { maxAgeH, now, live: dataMode === "fill" });
  }, [snap, daily, dataMode, maxAgeH, now]);
  // a filled market has settled the ages already
  const opts = useMemo(() => ({ ...picks, maxAgeH: dataMode === "live" ? maxAgeH : Infinity }), [picks, dataMode, maxAgeH]);
  useEffect(() => setShown(PAGE), [picks, search, dataMode]);

  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => setOpts((o) => ({ ...o, [key]: value }));

  // every route that passes the filters and goes where the player sells
  const routes = useMemo(
    () => (market ? computeRoutes(market, { ...opts, search }, now, nameOf).filter((r) => opts.to === "ALL" || r.to === opts.to) : []),
    [market, opts, search, now, nameOf]
  );
  // per city you can buy in: what its flips could make a day
  const cities = useMemo(
    () =>
      BUY_CITIES.map((city) => ({ city, perDay: cityPotential(routes, city).perDay })),
    [routes]
  );
  const flips = useMemo(() => bestPerItem(opts.from === "ALL" ? routes : routes.filter((r) => r.from === opts.from), opts.sort), [routes, opts.from, opts.sort]);

  if (!visible) return <Navigate to="/" replace />;

  const best = Math.max(0, ...cities.map((c) => c.perDay));
  const total = cities.reduce((sum, c) => sum + c.perDay, 0);
  const picked = cities.find((c) => c.city === opts.from) ?? null;
  const shownTotal = picked ? picked.perDay : total;
  const sinceMin = pricesAt ? now - pricesAt / 60000 : 0;
  const sellCities = (snap?.locations ?? BUY_CITIES).filter((m) => m !== BLACK_MARKET && m !== opts.from);

  // buying where it was to be sold: sell anywhere instead of an empty list
  const pickFrom = (from: string) => setOpts((o) => ({ ...o, from, to: o.to === from ? "ALL" : o.to }));

  const hasMoreFilters = (["mode", "albionPremium", "minProfitPct", "maxCost", "minSold", "maxAgeH"] as const).some((key) => picks[key] !== DEFAULTS[key]);
  // the settings, each drawn once: this page shows them in a row, Journey the most used ones first
  const pricesAndTarget = (
    <>
      <Seg label="Prices" info={INFO.flipPrices} value={dataMode} onChange={setDataMode} options={DATA_MODES} />
      <Seg
        label="Sell to"
        value={opts.to}
        onChange={(v) => set("to", v)}
        options={[
          ["ALL", "Anywhere"],
          [BLACK_MARKET, "Black Market"]
        ]}
      >
        <select
          className={`cc-seg-pick${opts.to !== "ALL" && opts.to !== BLACK_MARKET ? " is-on" : ""}`}
          aria-label="Sell in one city"
          value={opts.to !== "ALL" && opts.to !== BLACK_MARKET ? opts.to : ""}
          onChange={(e) => set("to", e.target.value)}
        >
          <option value="" disabled hidden>
            One city
          </option>
          {sellCities.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </Seg>
    </>
  );
  const saleSettings = (
    <>
      <Seg
        label="Sell in cities"
        info="Sell order: you list it, pay the 2.5 % setup fee and the tax, and wait for a buyer. Instantly: into the best buy order, tax only. The Black Market always buys instantly."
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
    </>
  );
  const tierSetting = (
    <>
      <Seg label="Tier" value={opts.tier} onChange={(v) => set("tier", v)} options={TIERS.map((t) => [t, t === "ALL" ? "All" : t] as [string, string])} />
    </>
  );
  const limits = (
    <>
      <NumberField label="Profit % ≥" value={opts.minProfitPct} onChange={(v) => set("minProfitPct", v)} />
      <label className="cc-field cc-num">
        <Label text="Max cost" info="Only items you can buy for at most this much. Empty: any price." />
        <input inputMode="numeric" placeholder="any" value={opts.maxCost ?? ""} onChange={(e) => set("maxCost", Number(e.target.value.replace(/\D/g, "")) || null)} />
      </label>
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
    </>
  );

  return (
    <div className="cc-root cf-root">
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
          {live.kind === "ok" ? <ToolSearch placeholder="Search flips" value={search} onChange={setSearch} /> : <ItemSearch />}
          {meta}
        </div>
      </header>

      {isJourney && market ? (
        <Suspense fallback={<div className="jy" />}>
          <Journey
            flips={routes}
            region={region}
            nameOf={nameOf}
            now={now}
            to={opts.to}
            onTo={(to) => setOpts((o) => ({ ...o, to, from: o.from === to ? "ALL" : o.from }))}
            from={opts.from}
            onFrom={pickFrom}
            perDay={new Map(cities.map((c) => [c.city, c.perDay]))}
            rows={flips}
            sort={opts.sort}
            onSort={(sort) => set("sort", sort)}
            settings={{ main: <>{pricesAndTarget}{tierSetting}</>, more: <>{saleSettings}{limits}</>, changed: hasMoreFilters }}
            status={
              <span className="cf-status">
                <span className="cc-live"><i /> {dataMode === "daily" ? "Daily prices" : `Live, ${span(sinceMin)} ago`}</span>
                <button type="button" className="cf-badge cf-refresh" onClick={() => void refresh()} disabled={busy}>{busy ? "Loading…" : "↻ Refresh"}</button>
              </span>
            }
            next={pricesAt ? <NextPrices pricesAt={pricesAt} /> : null}
            detail={(flip) => <FlipDetail flip={flip} snap={market} now={now} albionPremium={opts.albionPremium} />}
          />
        </Suspense>
      ) : null}
      {looksVisible() ? (
        <Suspense fallback={null}>
          <LookSwitch look={look} onLook={setLook} choice={CITY_FLIPPER_LOOKS} />
        </Suspense>
      ) : null}
      {isJourney && (live.kind === "guest" || live.kind === "locked") ? <Teaser region={region} guest={live.kind === "guest"} nameOf={nameOf} onTime={setPreviewAt} journey /> : null}

      <main className="cc-main">
        {isJourney && market ? null : market && pricesAt ? (
          <section className="cc-hero cf-hero">
            <div className="cf-hero-main">
              <span className="cc-kicker">✦ Premium · City Flipper</span>
              <p className="cf-label">
                {picked ? (
                  <>
                    Potential flips out of <b>{picked.city}</b> today
                  </>
                ) : (
                  <>
                    Potential flips today, <b>all 7 cities</b>
                  </>
                )}
              </p>
              <div className="cf-odo-row" title={`${POTENTIAL} The 10 best items of each city. With other flippers it is less.`}>
                {shownTotal > 0 || !flips.length ? <Odometer value={shownTotal} /> : <span className="cf-odo">–</span>}
                <span className="cf-unit">{shownTotal > 0 || !flips.length ? "potential silver / day" : "no sales known for these flips"}</span>
              </div>
            </div>
            <NextPrices pricesAt={pricesAt} />
          </section>
        ) : live.kind === "guest" || live.kind === "locked" ? null : (
          <PlainHero />
        )}

        {!isJourney && (live.kind === "guest" || live.kind === "locked") ? <Teaser region={region} guest={live.kind === "guest"} nameOf={nameOf} onTime={setPreviewAt} /> : null}
        {live.kind === "loading" || (snap && !market) ? <p className="cc-note">Loading the market…</p> : null}
        {live.kind === "error" || live.kind === "off" ? (
          <p className="cc-note">
            {live.kind === "error" ? live.message : "Live prices are off."}{" "}
            <button type="button" className="cf-link" onClick={() => void refresh()}>
              Try again
            </button>
          </p>
        ) : null}

        {snap && market && !isJourney ? (
          <>
            <section className="cf-strip" aria-label="The city you buy in">
              {cities.map((c) => (
                <button
                  key={c.city}
                  type="button"
                  className={`cf-city${c.city === opts.from ? " is-on" : ""}`}
                  aria-pressed={c.city === opts.from}
                  onClick={() => pickFrom(c.city === opts.from ? "ALL" : c.city)}
                  style={{ "--fill": best > 0 ? `${Math.round((c.perDay / best) * 100)}%` : "0%" } as CSSProperties}
                  title={`${POTENTIAL} The 10 best items from here. With other flippers it is less.`}
                >
                  <span className="cf-city-head">
                    <Crest city={c.city} size={24} />
                    <b>{c.city}</b>
                  </span>
                  <strong>
                    {c.perDay ? short(c.perDay) : "–"}
                    <em> potential / day</em>
                  </strong>
                </button>
              ))}
            </section>

            <section className="cc-filters" aria-label="Settings">
              {pricesAndTarget}
              {saleSettings}
              {tierSetting}
              {limits}
            </section>

            <section className="cc-results" aria-label="Flips">
              <div className="cc-results-head">
                <h3>
                  {flips.length.toLocaleString("de-DE")} flips {opts.from === "ALL" ? "from every city" : <>buying in <b>{opts.from}</b></>}
                  {opts.from !== "ALL" ? (
                    <button type="button" className="cf-link" onClick={() => set("from", "ALL")}>
                      All cities
                    </button>
                  ) : null}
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
                    ["silver", "Profit"],
                    ["pct", "Profit %"],
                    ["sold", "Sold / day"]
                  ]}
                />
              </div>
              <div className="cc-table" role="table">
                <div className="cc-row cc-row-head" role="row">
                  <span role="columnheader">Item</span>
                  <span role="columnheader">Route</span>
                  <span role="columnheader">Buy</span>
                  <span role="columnheader">Sell</span>
                  <span role="columnheader">Profit</span>
                  <span role="columnheader">Profit %</span>
                  <span role="columnheader">Sold / day</span>
                </div>
                {flips.slice(0, shown).map((f) => (
                  <FlipRow
                    key={f.id}
                    flip={f}
                    name={nameOf(f.id)}
                    snap={market}
                    now={now}
                    albionPremium={opts.albionPremium}
                    open={open === f.id}
                    onToggle={() => setOpen(open === f.id ? null : f.id)}
                  />
                ))}
              </div>
              {!flips.length ? <p className="cc-note">No flip matches these settings right now. Try {dataMode === "fill" ? "" : "Live + daily, "}a lower profit % or another city.</p> : null}
              {flips.length > shown ? (
                <button type="button" className="cc-more" onClick={() => setShown(shown + PAGE)}>
                  Show more ({(flips.length - shown).toLocaleString("de-DE")})
                </button>
              ) : null}
              <p className="cc-fine">
                Prices are the best orders players with the Albion Data Client saw, so check them in game before you buy. A price marked daily comes from the daily data. How many items an order still has
                is not public; sold / day is the target market's average of the last 7 days{snap.volumeAt ? ` (as of ${clock(Date.parse(snap.volumeAt))})` : ""}. Next
                snapshot around {pricesAt ? clock(pricesAt + 30 * 60000) : "–"}.
              </p>
            </section>
          </>
        ) : null}
      </main>
      {layers}
    </div>
  );
}

/** `href`: the free preview's row, a link to premium instead of the details. */
type RowProps = { flip: Flip; name: string; snap: LiveSnapshot | null; now: number; albionPremium: boolean; open: boolean; onToggle: () => void; href?: string };

function FlipRow({ flip, name, snap, now, albionPremium, open, onToggle, href }: RowProps) {
  const enchant = enchantOf(flip.id);
  const cells = (
    <>
        <span className="cc-name" role="cell">
          <img src={iconUrl(flip.id)} alt="" width={40} height={40} loading="lazy" />
          <span>
            <b>{name}</b>
            <span className="cc-chips">
              <i className="cc-chip" style={{ "--chip": ENCHANT_COLOR[enchant] } as CSSProperties}>
                T{tierOf(flip.id)}.{enchant}
              </i>
              {flip.suspect ? <i className="cc-chip is-red">Check the price</i> : null}
            </span>
          </span>
        </span>
        <span role="cell" data-label="Route" className="cf-route">
          <Crest city={flip.from} />
          <span>{flip.from}</span>
          <i aria-hidden="true">→</i>
          <Crest city={flip.to} />
          <span>{flip.to}</span>
        </span>
        <span role="cell" data-label="Buy">
          {silver(flip.buy)} <Age at={flip.buyAt} now={now} />
        </span>
        <span role="cell" data-label={flip.instant ? "Sell (buy order)" : "Sell (order)"}>
          {silver(flip.sell)} <Age at={flip.sellAt} now={now} />
        </span>
        <span role="cell" data-label="Profit" className="cc-profit">
          +{silver(flip.profit)}
        </span>
        <span role="cell" data-label="Profit %">
          +{Math.round(flip.profitPct)} %
        </span>
        <span role="cell" data-label="Sold / day" className="cc-daily">
          {flip.sold == null ? "–" : Math.round(flip.sold).toLocaleString("de-DE")}
        </span>
    </>
  );
  return (
    <div className={`cc-item${open ? " is-open" : ""}`} role="rowgroup">
      {href ? (
        <a className="cc-row" role="row" href={href}>
          {cells}
        </a>
      ) : (
        <button type="button" className="cc-row" role="row" aria-expanded={open} onClick={onToggle}>
          {cells}
        </button>
      )}
      {open && snap ? <FlipDetail flip={flip} snap={snap} now={now} albionPremium={albionPremium} /> : null}
    </div>
  );
}

/** One flip in detail, like the City Crafter's: the math on the left, every market on the right. */
function FlipDetail({ flip, snap, now, albionPremium }: { flip: Flip; snap: LiveSnapshot; now: number; albionPremium: boolean }) {
  const cells = snap.prices[flip.id] ?? [];
  const volume = snap.volume[flip.id] ?? [];
  const fee = (albionPremium ? SALES_TAX.premium : SALES_TAX.normal) + (flip.instant ? 0 : SETUP_FEE);
  const net = flip.sell * (1 - fee);
  return (
    <div className="cc-detail">
      <div>
        <h4>The trip · one item</h4>
        <ul>
          <li>
            <span>Buy in {flip.from} (cheapest listing)</span>
            <b>{silver(flip.buy)}</b>
          </li>
          <li>
            <span>
              {flip.instant ? "Sell into the best buy order" : "List a sell order"} in {flip.to}
            </span>
            <b>{silver(flip.sell)}</b>
          </li>
          <li>
            <span>
              Tax{flip.instant ? "" : " and setup fee"} ({(fee * 100).toFixed(1)} %)
            </span>
            <b>−{silver(flip.sell * fee)}</b>
          </li>
          <li>
            <span>You get</span>
            <b>{silver(net)}</b>
          </li>
          <li className="is-total">
            <span>Profit per item</span>
            <b className="cc-plus">+{silver(flip.profit)}</b>
          </li>
        </ul>
        <p className="cc-explain">
          You put in <b>{silver(flip.buy)}</b> and get <b>{silver(net)}</b> back: <b>+{silver(flip.profit)}</b>, that is <b>+{Math.round(flip.profitPct)} %</b> on
          your silver.
        </p>
      </div>
      <div>
        <h4>Every market</h4>
        <div className="cc-shop cf-markets">
          <div className="cc-shop-row cc-shop-head">
            <span>Market</span>
            <span>Cheapest listing</span>
            <span>Best buy order</span>
            <span>Sold / day</span>
          </div>
          {snap.locations.map((market, i) => {
            const cell = cells[i];
            const vol = volume[i];
            const role = market === flip.from ? "buy here" : market === flip.to ? "sell here" : null;
            return (
              <div key={market} className={`cc-shop-row${market === flip.from ? " is-from" : ""}${market === flip.to ? " is-to" : ""}`}>
                <span>
                  <b>
                    <Crest city={market} size={18} /> {market}
                  </b>
                  {role ? <small>{role}</small> : null}
                </span>
                <span>{cell && cell[0] ? <>{silver(cell[0])} <Age at={cell[1]} now={now} /></> : "–"}</span>
                <span>{cell && cell[2] ? <>{silver(cell[2])} <Age at={cell[3]} now={now} /></> : "–"}</span>
                <span>{vol ? Math.round(vol[0]).toLocaleString("de-DE") : "–"}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function PlainHero() {
  return (
    <section className="cc-hero">
      <span className="cc-kicker">✦ Premium · City Flipper</span>
      <h2>Buy low, sell high.</h2>
      <p>Buy in one city, carry it over and sell in another city or to the Black Market. Every item in all eight markets, after tax and fees.</p>
    </section>
  );
}

/** The free preview, as /api/market/teaser?tool=flips sends it (api/_lib/flipTeaser.js). */
type FlipTeaser = { city: string; pricesAt: string; cities: Array<{ city: string; perDay: number; count: number }>; settings: { maxAgeH: number }; top: Flip[] };

/**
 * Without premium: what each city's flips could make today and Lymhurst's best three flips, worked
 * out on the server. The rest never reaches the browser, so there is nothing to unlock here.
 */
function Teaser({ region, guest, nameOf, onTime, journey }: { region: string; guest: boolean; nameOf: (id: string) => string; onTime: (at: string | null) => void; journey?: boolean }) {
  const [data, setData] = useState<FlipTeaser | null>(null);
  const [failed, setFailed] = useState(false);
  const now = useMemo(nowMinute, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let alive = true;
    setData(null);
    setFailed(false);
    fetch(`/api/market/teaser?region=${region}&tool=flips`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((body: FlipTeaser) => {
        if (!alive) return;
        setData(body);
        onTime(body.pricesAt);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [region, onTime]);

  const href = guest ? `/login?next=${encodeURIComponent("/city-flipper")}` : "/premium";
  if (failed)
    return (
      <>
        <PlainHero />
        <Locked guest={guest} />
      </>
    );
  if (!data)
    return (
      <>
        <PlainHero />
        <p className="cc-note">Loading the market…</p>
      </>
    );
  const total = data.cities.reduce((sum, c) => sum + c.perDay, 0);
  const best = Math.max(0, ...data.cities.map((c) => c.perDay));
  const here = data.cities.find((c) => c.city === data.city);
  const more = Math.max(0, (here?.count ?? 0) - data.top.length);

  if (journey)
    return (
      <Suspense fallback={<div className="jy" />}>
        <Journey
          flips={data.top}
          region={region}
          nameOf={nameOf}
          now={now}
          to={BLACK_MARKET}
          onTo={() => undefined}
          from="ALL"
          onFrom={() => undefined}
          perDay={new Map(data.cities.map((c) => [c.city, c.perDay]))}
          rows={data.top}
          sort="silver"
          locked={{ href, title: more > 0 ? `${more} more flips out of ${data.city}, and every other city` : "Every flip between all 8 markets", cta: guest ? TRIAL_CTA_GUEST : TRIAL_CTA }}
        />
      </Suspense>
    );

  return (
    <>
      <section className="cc-hero cf-hero">
        <div className="cf-hero-main">
          <span className="cc-kicker">✦ Premium · City Flipper</span>
          <p className="cf-label">
            Potential flips to the Black Market today, <b>all 7 cities</b>
          </p>
          <div className="cf-odo-row" title={`${POTENTIAL} The 10 best items of each city. With other flippers it is less.`}>
            <Odometer value={total} />
            <span className="cf-unit">potential silver / day</span>
          </div>
        </div>
        <NextPrices pricesAt={Date.parse(data.pricesAt)} />
      </section>

      <section className="cf-strip" aria-label="The city you buy in">
        {data.cities.map((c) => (
          <a
            key={c.city}
            className={`cf-city is-teaser${c.city === data.city ? " is-on" : ""}`}
            href={href}
            style={{ "--fill": best > 0 ? `${Math.round((c.perDay / best) * 100)}%` : "0%" } as CSSProperties}
            title={c.city === data.city ? "The free preview's city" : "Premium: every flip out of this city"}
          >
            <span className="cf-city-head">
              <Crest city={c.city} size={24} />
              <b>{c.city}</b>
            </span>
            <strong>
              {c.perDay ? short(c.perDay) : "–"}
              <em> potential / day</em>
            </strong>
          </a>
        ))}
      </section>

      <section className="cc-results" aria-label={`Best flips out of ${data.city}`}>
        <div className="cc-results-head">
          <h3>
            Free preview: the best 3 of {here?.count ?? 0} flips out of <b>{data.city}</b>
          </h3>
        </div>
        <div className="cc-table" role="table">
          <div className="cc-row cc-row-head" role="row">
            <span role="columnheader">Item</span>
            <span role="columnheader">Route</span>
            <span role="columnheader">Buy</span>
            <span role="columnheader">Sell</span>
            <span role="columnheader">Profit</span>
            <span role="columnheader">Profit %</span>
            <span role="columnheader">Sold / day</span>
          </div>
          {data.top.map((f) => (
            <FlipRow key={f.id} flip={f} name={nameOf(f.id)} snap={null} now={now} albionPremium open={false} onToggle={() => undefined} href={href} />
          ))}
        </div>
        {!data.top.length ? <p className="cc-note">Nothing flips out of {data.city} right now with the standard settings.</p> : null}
        <div className="cc-lock">
          <div className="cc-lock-rows" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <span key={i} />
            ))}
          </div>
          <div className="cc-lock-card">
            <b>{more > 0 ? `${more} more flips out of ${data.city}, and every other city` : "Every flip between all 8 markets"}</b>
            <p>
              Premium shows every flip from every city to every market, with the trip step by step, every market&rsquo;s price and your own
              settings.
            </p>
            <a className="cc-cta" href={href}>
              {guest ? TRIAL_CTA_GUEST : TRIAL_CTA}
            </a>
          </div>
        </div>
        <p className="cc-fine">
          The preview uses the standard settings: bought at the cheapest listing, sold into the Black Market&rsquo;s buy orders, 4 % tax. Live prices, and the daily data (marked daily) where there is none.
        </p>
      </section>
    </>
  );
}

/** What guests and players without premium see when the preview cannot load: the cities locked and the way in. */
function Locked({ guest }: { guest: boolean }) {
  const href = guest ? `/login?next=${encodeURIComponent("/city-flipper")}` : "/premium";
  return (
    <>
      <section className="cc-cities" aria-label="Cities">
        {BUY_CITIES.map((city) => (
          <a key={city} className="cc-city is-locked" href={href}>
            <span className="cc-city-head">
              <Crest city={city} size={30} />
              <b>{city}</b>
            </span>
            <span className="cc-city-lock">✦ Premium</span>
          </a>
        ))}
      </section>
      <section className="cc-results">
        <div className="cc-lock">
          <div className="cc-lock-rows" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <span key={i} />
            ))}
          </div>
          <div className="cc-lock-card">
            <b>Every flip between all 8 markets</b>
            <p>Every item in every city and the Black Market, fresh every 30 minutes, with the price age and how much sells a day.</p>
            <a className="cc-cta" href={href}>
              {guest ? TRIAL_CTA_GUEST : TRIAL_CTA}
            </a>
          </div>
        </div>
      </section>
    </>
  );
}
