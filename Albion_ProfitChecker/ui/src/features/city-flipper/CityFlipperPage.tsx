// City Flipper (premium, hidden until the launch): buy in one market, carry it, sell in another,
// from the live snapshot every 30 minutes (core/flips.ts). The trade matrix (TradeMatrix.tsx) shows
// every route between the markets at once; the list below has each item's best route. The free
// daily Black Market deals stay on the dashboard (the Blackmarket Flipper).
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { assetUrl } from "@shared/assets/assets";
import { useToolAccount } from "@shared/account/useToolAccount";
import { baseName } from "@shared/albion/itemNames";
import { loadLive, type LiveStatus } from "@shared/live/liveData";
import { PREMIUM_OPEN, premiumVisible } from "@shared/premium/premium";
import { useRegion } from "@shared/region/useRegion";
import { useSeo } from "@shared/seo/useSeo";
import { MobileNavBurger, ToolNav, useSessionState } from "../../shared";
import { baseName as withoutTier, iconUrl } from "../price-checker/core/items";
import { useItemIndex } from "../price-checker/hooks/usePriceData";
import { CREST, Label, NumberField, Seg, short, silver } from "../city-crafter/kit";
import { ageLabel, BLACK_MARKET, bestPerItem, computeRoutes, SALES_TAX, SETUP_FEE, type Flip, type FlipOptions, type LiveSnapshot } from "./core/flips";
import { pairKey, TradeMatrix, type Pair } from "./TradeMatrix";
import "../bm-crafter/ui/bmCrafter.css";
import "../city-crafter/cityCrafter.css";
import "./cityFlipper.css";

const PAGE = 40;
/** The job runs every 30 minutes; a little later the next snapshot is there. */
const NEXT_AFTER_MIN = 32;
const TIERS = ["ALL", "T4", "T5", "T6", "T7", "T8"];
const AGES = [1, 3, 6, 24, 72];

/** the filters, and the route picked in the matrix (each side "ALL" when open) */
type Settings = Omit<FlipOptions, "search"> & { from: string; to: string };

// city prices are seen less often than the Black Market's and city buy orders are thin, so city
// flips start with sell orders and prices up to 6 hours old
const DEFAULTS: Settings = {
  from: "ALL",
  to: "ALL",
  mode: "order",
  albionPremium: true,
  maxAgeH: 6,
  minProfitPct: 10,
  maxCost: null,
  minSold: 1,
  tier: "ALL",
  sort: "silver"
};

const nowMinute = () => Math.round(Date.now() / 60000);
const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const tierLabel = (id: string) => `${id.match(/^T(\d)/)?.[1] ?? "?"}.${id.match(/@([1-4])/)?.[1] ?? "0"}`;
/** minutes as "35 min" or "4 h" */
const span = (minutes: number) => (minutes < 60 ? `${Math.max(0, Math.round(minutes))} min` : `${Math.round(minutes / 60)} h`);

/** The routes of the matrix: how many items, the best and the summed profit per route (no suspect prices). */
function groupPairs(routes: readonly Flip[]): Map<string, Pair> {
  const pairs = new Map<string, Pair>();
  for (const r of routes) {
    if (r.suspect) continue;
    const key = pairKey(r.from, r.to);
    const p = pairs.get(key) ?? { count: 0, best: 0, total: 0, top: [] };
    p.count += 1;
    p.best = Math.max(p.best, r.profit);
    p.total += r.profit;
    p.top.push({ id: r.id, profit: r.profit });
    pairs.set(key, p);
  }
  for (const p of pairs.values()) p.top = p.top.sort((a, b) => b.profit - a.profit).slice(0, 3);
  return pairs;
}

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

function Age({ at, now }: { at: number; now: number }) {
  const minutes = now - at;
  return <small className={`cf-age ${minutes <= 60 ? "is-fresh" : minutes <= 180 ? "is-ok" : "is-old"}`}>{ageLabel(at, now)}</small>;
}

export function CityFlipperPage() {
  const visible = premiumVisible();
  const { pathname } = useLocation();
  const [region, setRegion] = useRegion();
  const { meta, layers } = useToolAccount(pathname, null, region, setRegion);

  const [opts, setOpts] = useSessionState<Settings>("cf-settings-2", DEFAULTS);
  const [search, setSearch] = useState("");
  const [live, setLive] = useState<LiveStatus>({ kind: "loading" });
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
    title: "City Flipper | Blackmarket Reader",
    description: "Live Albion Online flips between every city and the Black Market, after tax, from prices refreshed every 30 minutes.",
    canonical: "https://blackmarketreader.com/city-flipper",
    noindex: !PREMIUM_OPEN
  });

  useEffect(() => {
    document.body.classList.add("city-crafter-body");
    document.body.classList.remove("landing-body", "dashboard-body", "bm-crafter");
    return () => document.body.classList.remove("city-crafter-body");
  }, []);

  const refresh = useCallback(async () => {
    setBusy(true);
    setLive(await loadLive(region));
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
      if (pricesAt && document.visibilityState === "visible" && nowMinute() - pricesAt / 60000 > NEXT_AFTER_MIN) void refresh();
    }, 60000);
    return () => window.clearInterval(timer);
  }, [pricesAt, refresh]);

  useEffect(() => setShown(PAGE), [opts, search]);

  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => setOpts((o) => ({ ...o, [key]: value }));

  const routes = useMemo(() => (snap ? computeRoutes(snap, { ...opts, search }, now, nameOf) : []), [snap, opts, search, now, nameOf]);
  const pairs = useMemo(() => groupPairs(routes), [routes]);
  const flips = useMemo(
    () => bestPerItem(routes.filter((r) => (opts.from === "ALL" || r.from === opts.from) && (opts.to === "ALL" || r.to === opts.to)), opts.sort),
    [routes, opts.from, opts.to, opts.sort]
  );
  // how old the prices behind the flips are: the older of buy and sell, the middle one
  const medianAge = useMemo(() => {
    const ages = flips.map((f) => now - Math.min(f.buyAt, f.sellAt)).sort((a, b) => a - b);
    return ages.length ? ages[Math.floor(ages.length / 2)] : null;
  }, [flips, now]);

  if (!visible) return <Navigate to="/" replace />;

  const markets = snap?.locations ?? [];
  const cities = markets.filter((m) => m !== BLACK_MARKET);
  const sinceMin = pricesAt ? now - pricesAt / 60000 : 0;
  const pick = (from: string, to: string) => setOpts((o) => ({ ...o, from, to }));
  const picked = opts.from !== "ALL" || opts.to !== "ALL";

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
              <h1>RomulusKings Market Tools</h1>
            </div>
            <ToolNav />
          </div>
          {meta}
        </div>
      </header>

      <main className="cc-main cf-main">
        <section className="cf-top">
          <div className="cf-title">
            <h2>City Flipper</h2>
            <p>Buy in one market, sell in another. Every item in all eight markets, after tax and fees.</p>
          </div>
          {snap && pricesAt ? (
            <dl className="cf-facts">
              <div>
                <dt>Snapshot</dt>
                <dd>
                  {clock(pricesAt)} <small>{span(sinceMin)} ago</small>
                </dd>
              </div>
              <div title="Half the flips below have both prices younger than this. Players with the Albion Data Client report what they see, so quiet markets are seen less often.">
                <dt>Prices seen</dt>
                <dd>{medianAge == null ? "–" : <>~{span(medianAge)} ago</>}</dd>
              </div>
              <div>
                <dt>Flips</dt>
                <dd>{flips.length.toLocaleString("de-DE")}</dd>
              </div>
              <button type="button" className="cf-refresh" onClick={() => void refresh()} disabled={busy}>
                {busy ? "Loading…" : "Refresh"}
              </button>
            </dl>
          ) : null}
        </section>

        {live.kind === "guest" || live.kind === "locked" ? <Locked guest={live.kind === "guest"} /> : null}
        {live.kind === "loading" ? <p className="cc-note">Loading the live market…</p> : null}
        {live.kind === "error" || live.kind === "off" ? (
          <p className="cc-note">
            {live.kind === "error" ? live.message : "Live prices are off."}{" "}
            <button type="button" className="cf-link" onClick={() => void refresh()}>
              Try again
            </button>
          </p>
        ) : null}

        {snap ? (
          <>
            <section className="cf-routes-sec" aria-label="Routes">
              <div className="cf-sec-head">
                <h3>Routes</h3>
                <p>Brighter fields make more silver. Click a field, a city or a market to see only those flips.</p>
              </div>
              <TradeMatrix markets={markets} pairs={pairs} from={opts.from} to={opts.to} onPick={pick} nameOf={(id) => `${nameOf(id)} ${tierLabel(id)}`} iconOf={iconUrl} />
            </section>

            <section className="cc-filters" aria-label="Settings">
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
              <Seg label="Tier" value={opts.tier} onChange={(v) => set("tier", v)} options={TIERS.map((t) => [t, t === "ALL" ? "All" : t] as [string, string])} />
              <NumberField label="Profit % ≥" value={opts.minProfitPct} onChange={(v) => set("minProfitPct", v)} />
              <label className="cc-field cc-num">
                <Label text="Max cost" info="Only items you can buy for at most this much. Empty: any price." />
                <input inputMode="numeric" placeholder="any" value={opts.maxCost ?? ""} onChange={(e) => set("maxCost", Number(e.target.value.replace(/\D/g, "")) || null)} />
              </label>
              <NumberField label="Sold / day ≥" value={opts.minSold} onChange={(v) => set("minSold", v)} />
              <label className="cc-field">
                <Label text="Prices max" info="Prices older than this are ignored: an old order may be gone already." />
                <select className="cf-select" value={opts.maxAgeH} onChange={(e) => set("maxAgeH", Number(e.target.value))}>
                  {AGES.map((h) => (
                    <option key={h} value={h}>
                      {h} h old
                    </option>
                  ))}
                </select>
              </label>
              <label className="cc-field cc-search">
                <span>Search</span>
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Item name" />
              </label>
            </section>

            <section className="cf-list" aria-label="Flips">
              <div className="cf-list-head">
                <h3>
                  {flips.length.toLocaleString("de-DE")} flips
                  {picked ? (
                    <span className="cf-pick">
                      {opts.from === "ALL" ? "any city" : opts.from} → {opts.to === "ALL" ? "anywhere" : opts.to}
                      <button type="button" className="cf-link" onClick={() => pick("ALL", "ALL")}>
                        Show all
                      </button>
                    </span>
                  ) : null}
                </h3>
                <Seg
                  label="Sort"
                  value={opts.sort}
                  onChange={(v) => set("sort", v)}
                  options={[
                    ["silver", "Silver"],
                    ["pct", "Profit %"],
                    ["sold", "Sold / day"]
                  ]}
                />
              </div>
              <div className="cf-table" role="table">
                <div className="cf-row cf-row-head" role="row">
                  <span role="columnheader">Item</span>
                  <span role="columnheader">Route</span>
                  <span role="columnheader">Buy</span>
                  <span role="columnheader">Sell</span>
                  <span role="columnheader">Profit</span>
                  <span role="columnheader">Sold / day</span>
                </div>
                {flips.slice(0, shown).map((f) => (
                  <Fragment key={f.id}>
                    <FlipRow flip={f} name={nameOf(f.id)} now={now} open={open === f.id} onToggle={() => setOpen(open === f.id ? null : f.id)} />
                    {open === f.id ? <FlipDetail flip={f} snap={snap} now={now} albionPremium={opts.albionPremium} /> : null}
                  </Fragment>
                ))}
              </div>
              {!flips.length ? <p className="cc-note">No flip matches these filters right now. Try older prices or a lower profit.</p> : null}
              {flips.length > shown ? (
                <button type="button" className="cc-more" onClick={() => setShown(shown + PAGE)}>
                  Show more ({(flips.length - shown).toLocaleString("de-DE")})
                </button>
              ) : null}
              <p className="cc-fine">
                Prices are the best orders players with the Albion Data Client saw, so check them in game before you buy. How many items an order still has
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

function FlipRow({ flip, name, now, open, onToggle }: { flip: Flip; name: string; now: number; open: boolean; onToggle: () => void }) {
  return (
    <button type="button" className={`cf-row${open ? " is-open" : ""}${flip.suspect ? " is-suspect" : ""}`} role="row" aria-expanded={open} onClick={onToggle}>
      <span className="cf-item" role="cell">
        <img src={iconUrl(flip.id)} alt="" width={40} height={40} loading="lazy" />
        <span>
          <b>{name}</b>
          <small>
            T{tierLabel(flip.id)}
            {flip.suspect ? <em> · check the price</em> : null}
          </small>
        </span>
      </span>
      <span className="cf-route" role="cell" data-label="Route">
        <Crest city={flip.from} />
        <span>{flip.from}</span>
        <i aria-hidden="true">→</i>
        <Crest city={flip.to} />
        <span className={flip.to === BLACK_MARKET ? "is-bm" : ""}>{flip.to}</span>
      </span>
      <span role="cell" data-label="Buy">
        {silver(flip.buy)} <Age at={flip.buyAt} now={now} />
      </span>
      <span role="cell" data-label={flip.instant ? "Sell (buy order)" : "Sell (order)"}>
        {silver(flip.sell)} <Age at={flip.sellAt} now={now} />
      </span>
      <span role="cell" data-label="Profit" className="cf-profit">
        +{silver(flip.profit)}
        <small>{flip.profitPct.toFixed(1)} %</small>
      </span>
      <span role="cell" data-label="Sold / day">
        {flip.sold == null ? "–" : Math.round(flip.sold).toLocaleString("de-DE")}
      </span>
    </button>
  );
}

function FlipDetail({ flip, snap, now, albionPremium }: { flip: Flip; snap: LiveSnapshot; now: number; albionPremium: boolean }) {
  const cells = snap.prices[flip.id] ?? [];
  const volume = snap.volume[flip.id] ?? [];
  const fee = (albionPremium ? SALES_TAX.premium : SALES_TAX.normal) + (flip.instant ? 0 : SETUP_FEE);
  return (
    <div className="cf-detail">
      <p className="cf-math">
        <span>
          Buy in {flip.from} <b>{silver(flip.buy)}</b>
        </span>
        <span>
          {flip.instant ? "Sell into the buy order" : "Sell order"} in {flip.to} <b>{silver(flip.sell)}</b>
        </span>
        <span>
          Fees {(fee * 100).toFixed(1)} % <b>−{silver(flip.sell * fee)}</b>
        </span>
        <span className="cf-plus">
          Per item <b>+{silver(flip.profit)}</b>
        </span>
      </p>
      <div className="cf-markets">
        <div className="cf-mrow cf-mrow-head">
          <span>Market</span>
          <span>Cheapest listing</span>
          <span>Best buy order</span>
          <span>Sold / day</span>
          <span>7-day avg</span>
        </div>
        {snap.locations.map((market, i) => {
          const cell = cells[i];
          const vol = volume[i];
          return (
            <div key={market} className={`cf-mrow${market === flip.from ? " is-from" : ""}${market === flip.to ? " is-to" : ""}`}>
              <span>
                <Crest city={market} size={18} /> {market}
                {market === flip.from ? <em>buy</em> : market === flip.to ? <em>sell</em> : null}
              </span>
              <span>{cell && cell[0] ? <>{silver(cell[0])} <Age at={cell[1]} now={now} /></> : "–"}</span>
              <span>{cell && cell[2] ? <>{silver(cell[2])} <Age at={cell[3]} now={now} /></> : "–"}</span>
              <span>{vol ? Math.round(vol[0]).toLocaleString("de-DE") : "–"}</span>
              <span>{vol ? silver(vol[1]) : "–"}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const LOCKED_MARKETS = [BLACK_MARKET, "Caerleon", "Bridgewatch", "Fort Sterling", "Lymhurst", "Martlock", "Thetford", "Brecilien"];

/** What guests and players without premium see: the empty matrix and the way in. */
function Locked({ guest }: { guest: boolean }) {
  return (
    <section className="cf-locked">
      <div aria-hidden="true">
        <TradeMatrix markets={LOCKED_MARKETS} pairs={new Map()} from="ALL" to="ALL" onPick={() => undefined} locked />
      </div>
      <div className="cc-lock-card cf-locked-card">
        <b>Every route between all 8 markets</b>
        <p>Every item in every city and the Black Market, fresh every 30 minutes, with the price age and how much sells a day.</p>
        <a className="cc-cta" href={guest ? `/login?next=${encodeURIComponent("/city-flipper")}` : "/premium"}>
          {guest ? "Sign in" : "Get Premium"}
        </a>
      </div>
    </section>
  );
}
