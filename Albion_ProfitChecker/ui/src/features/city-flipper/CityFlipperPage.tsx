// City Flipper (premium, hidden until the launch): buy in one market, carry it, sell in another,
// from the live snapshot every 30 minutes (core/flips.ts). The route map shows where the flips go,
// the three best stand on top, then every item with its best route. The free daily Black Market
// deals stay on the dashboard (the Blackmarket Flipper).
import { Fragment, useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { assetUrl } from "@shared/assets/assets";
import { useToolAccount } from "@shared/account/useToolAccount";
import { baseName } from "@shared/albion/itemNames";
import { loadLive, type LiveStatus } from "@shared/live/liveData";
import { PREMIUM_OPEN, premiumVisible } from "@shared/premium/premium";
import { useRegion } from "@shared/region/useRegion";
import { useSeo } from "@shared/seo/useSeo";
import { MobileNavBurger, ToolNav, useSessionState } from "../../shared";
import { iconUrl } from "../price-checker/core/items";
import { CREST, Label, NumberField, Seg, short, silver } from "../city-crafter/kit";
import { ageLabel, BLACK_MARKET, computeFlips, SALES_TAX, SETUP_FEE, type Flip, type FlipOptions, type LiveSnapshot } from "./core/flips";
import { RouteMap, type Route } from "./RouteMap";
import "../bm-crafter/ui/bmCrafter.css";
import "../city-crafter/cityCrafter.css";
import "./cityFlipper.css";

const PAGE = 40;
/** The job runs every 30 minutes; a little later the next snapshot is there. */
const NEXT_AFTER_MIN = 32;
const TIERS = ["ALL", "T4", "T5", "T6", "T7", "T8"];
const AGES = [1, 3, 6, 24, 72];

type Settings = Omit<FlipOptions, "search">;

// city prices are seen less often than the Black Market's and city buy orders are thin, so city
// flips start with sell orders and prices up to 6 hours old
const DEFAULTS: Settings = {
  kind: "city",
  from: "ALL",
  to: "ALL",
  mode: "order",
  albionPremium: true,
  maxAgeH: 6,
  minProfitPct: 10,
  maxCost: null,
  minSold: 1,
  tier: "ALL",
  sort: "pct"
};

const nowMinute = () => Math.round(Date.now() / 60000);
const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const tierLabel = (id: string) => `${id.match(/^T(\d)/)?.[1] ?? "?"}.${id.match(/@([1-4])/)?.[1] ?? "0"}`;

/** The best route of each item, grouped by route: what the map draws. */
function groupRoutes(flips: readonly Flip[]): Route[] {
  const map = new Map<string, Route>();
  for (const f of flips) {
    const key = `${f.from}>${f.to}`;
    const r = map.get(key) ?? { from: f.from, to: f.to, count: 0, best: 0, bestPct: 0 };
    r.count += 1;
    if (f.profit > r.best) [r.best, r.bestPct] = [f.profit, f.profitPct];
    map.set(key, r);
  }
  return [...map.values()].sort((a, b) => b.count - a.count || b.best - a.best);
}

/** A market's crest (the Black Market and Brecilien get a mark). */
function Crest({ city, size = 22 }: { city: string; size?: number }) {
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

  const [opts, setOpts] = useSessionState<Settings>("cf-settings", DEFAULTS);
  const [search, setSearch] = useState("");
  const [live, setLive] = useState<LiveStatus>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(nowMinute);
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);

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

  const flips = useMemo(() => (snap ? computeFlips(snap, { ...opts, search }, now, baseName) : []), [snap, opts, search, now]);
  const routes = useMemo(() => groupRoutes(flips), [flips]);
  const spotlight = useMemo(() => flips.filter((f) => !f.suspect).sort((a, b) => b.profit - a.profit).slice(0, 3), [flips]);
  const stats = useMemo(() => {
    if (!flips.length) return null;
    return {
      best: Math.max(...flips.map((f) => f.profitPct)),
      silver: Math.max(...flips.map((f) => f.profit)),
      fresh: Math.round((flips.filter((f) => now - f.buyAt <= 60 && now - f.sellAt <= 60).length / flips.length) * 100)
    };
  }, [flips, now]);

  if (!visible) return <Navigate to="/" replace />;

  const markets = snap?.locations ?? [];
  const cities = markets.filter((m) => m !== BLACK_MARKET);
  const sinceMin = pricesAt ? now - pricesAt / 60000 : 0;
  const pickCity = (city: string) => set("from", opts.from === city ? "ALL" : city);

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

      <main className="cc-main">
        <section className="cf-hero">
          <div className="cf-hero-text">
            <span className="cc-kicker">✦ Premium · City Flipper</span>
            <h2>
              Buy low. Ride.
              <br />
              Sell high.
            </h2>
            <p>Every item in every city and the Black Market, priced every 30 minutes. The best route for each one, after tax and fees.</p>
          </div>
          {snap && pricesAt ? (
            <div className="cf-pulse">
              <div className="cf-ring-clock" style={{ "--p": Math.min(1, sinceMin / 30) } as CSSProperties} aria-hidden="true">
                <span>{Math.max(0, Math.round(30 - sinceMin))}</span>
                <small>min</small>
              </div>
              <div className="cf-pulse-text">
                <span className="cc-live">
                  <i /> Live
                </span>
                <b>Snapshot {clock(pricesAt)}</b>
                <small>next ~{clock(pricesAt + 30 * 60000)}</small>
                <button type="button" className="cf-refresh" onClick={() => void refresh()} disabled={busy}>
                  {busy ? "Loading…" : "Refresh"}
                </button>
              </div>
            </div>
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
            <div className="cf-kinds" role="tablist" aria-label="Kind of flip">
              <button type="button" role="tab" aria-selected={opts.kind === "city"} className={`cf-kind${opts.kind === "city" ? " is-on" : ""}`} onClick={() => set("kind", "city")}>
                <span className="cf-kind-icon" aria-hidden="true">
                  ⇄
                </span>
                <span>
                  <b>City to city</b>
                  <small>Buy in one city, sell in another</small>
                </span>
              </button>
              <button type="button" role="tab" aria-selected={opts.kind === "bm"} className={`cf-kind${opts.kind === "bm" ? " is-on" : ""}`} onClick={() => set("kind", "bm")}>
                <span className="cf-kind-icon" aria-hidden="true">
                  ⚖
                </span>
                <span>
                  <b>Into the Black Market</b>
                  <small>Buy in a city, sell to the Black Market in Caerleon</small>
                </span>
              </button>
            </div>

            <section className="cf-board" aria-label="Trade routes">
              <div className="cf-board-map">
                <div className="cf-board-head">
                  <h3>Where the silver flows</h3>
                  <span>
                    Each item's best route; thicker = more items. Click a city to buy only there.
                    {opts.from !== "ALL" ? (
                      <button type="button" className="cf-link" onClick={() => set("from", "ALL")}>
                        Show all cities
                      </button>
                    ) : null}
                  </span>
                </div>
                <RouteMap routes={routes.slice(0, 14)} markets={markets} from={opts.from} onPick={pickCity} />
              </div>
              <div className="cf-board-side">
                <div className="cf-kpis">
                  <div>
                    <span>Flips</span>
                    <b>{flips.length.toLocaleString("de-DE")}</b>
                  </div>
                  <div>
                    <span>Best</span>
                    <b>{stats ? `${Math.round(stats.best)} %` : "–"}</b>
                  </div>
                  <div>
                    <span>Most silver</span>
                    <b>{stats ? short(stats.silver) : "–"}</b>
                  </div>
                  <div title="Share of the flips whose buy and sell price are both under an hour old">
                    <span>Both prices &lt; 1 h</span>
                    <b>{stats ? `${stats.fresh} %` : "–"}</b>
                  </div>
                </div>
                <h4>Busiest routes</h4>
                <ol className="cf-routes">
                  {routes.slice(0, 6).map((r) => (
                    <li key={`${r.from}>${r.to}`}>
                      <span className="cf-routes-path">
                        <Crest city={r.from} size={20} />
                        <i aria-hidden="true">→</i>
                        <Crest city={r.to} size={20} />
                        <b>
                          {r.from} → {r.to}
                        </b>
                      </span>
                      <span className="cf-routes-num">
                        {r.count} items · best <em>+{short(r.best)}</em>
                      </span>
                    </li>
                  ))}
                  {!routes.length ? <li className="cf-routes-none">No route with these filters.</li> : null}
                </ol>
              </div>
            </section>

            {spotlight.length ? (
              <section className="cf-spot" aria-label="Best flips right now">
                {spotlight.map((f, i) => (
                  <button key={f.id} type="button" className="cf-spot-card" style={{ "--d": `${i * 90}ms` } as CSSProperties} onClick={() => setOpen(f.id)}>
                    <span className="cf-spot-rank">#{i + 1}</span>
                    <img src={iconUrl(f.id)} alt="" width={64} height={64} loading="lazy" />
                    <b className="cf-spot-name">{baseName(f.id)}</b>
                    <small className="cf-spot-tier">T{tierLabel(f.id)}</small>
                    <span className="cf-spot-route">
                      <Crest city={f.from} size={24} />
                      <i aria-hidden="true" />
                      <Crest city={f.to} size={24} />
                    </span>
                    <span className="cf-spot-profit">+{silver(f.profit)}</span>
                    <small className="cf-spot-pct">
                      {f.profitPct.toFixed(0)} % · {f.sold == null ? "sales unknown" : `${f.sold.toLocaleString("de-DE")} sold / day`}
                    </small>
                  </button>
                ))}
              </section>
            ) : null}

            <section className="cc-filters" aria-label="Settings">
              <label className="cc-field">
                <span>Buy in</span>
                <select className="cf-select" value={opts.from} onChange={(e) => set("from", e.target.value)}>
                  <option value="ALL">Any city</option>
                  {cities.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              </label>
              {opts.kind === "city" ? (
                <>
                  <label className="cc-field">
                    <span>Sell in</span>
                    <select className="cf-select" value={opts.to} onChange={(e) => set("to", e.target.value)}>
                      <option value="ALL">Any city</option>
                      {cities.map((m) => (
                        <option key={m}>{m}</option>
                      ))}
                    </select>
                  </label>
                  <Seg
                    label="Sell"
                    info="Sell order: you list it, pay the 2.5 % setup fee and the tax, and wait for a buyer. Sell instantly: into the best buy order, tax only."
                    value={opts.mode}
                    onChange={(v) => set("mode", v)}
                    options={[
                      ["order", "Sell order"],
                      ["instant", "Instantly"]
                    ]}
                  />
                </>
              ) : null}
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

            <section className="cc-results" aria-label="Every flip">
              <div className="cc-results-head">
                <h3>
                  {flips.length.toLocaleString("de-DE")} flips {opts.from !== "ALL" ? <>from <b>{opts.from}</b></> : null}
                </h3>
                <Seg
                  label="Sort"
                  value={opts.sort}
                  onChange={(v) => set("sort", v)}
                  options={[
                    ["pct", "Profit %"],
                    ["silver", "Silver"],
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
                    <FlipRow flip={f} now={now} open={open === f.id} onToggle={() => setOpen(open === f.id ? null : f.id)} />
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
                is not public; sold / day is the target market's average of the last 7 days{snap.volumeAt ? ` (as of ${clock(Date.parse(snap.volumeAt))})` : ""}.
              </p>
            </section>
          </>
        ) : null}
      </main>
      {layers}
    </div>
  );
}

function FlipRow({ flip, now, open, onToggle }: { flip: Flip; now: number; open: boolean; onToggle: () => void }) {
  return (
    <button type="button" className={`cf-row${open ? " is-open" : ""}${flip.suspect ? " is-suspect" : ""}`} role="row" aria-expanded={open} onClick={onToggle}>
      <span className="cf-item" role="cell">
        <img src={iconUrl(flip.id)} alt="" width={40} height={40} loading="lazy" />
        <span>
          <b>{baseName(flip.id)}</b>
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
        {flip.sold == null ? "–" : flip.sold.toLocaleString("de-DE")}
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
        Buy at <b>{silver(flip.buy)}</b> in {flip.from}, {flip.instant ? "sell into the buy order" : "list a sell order"} at <b>{silver(flip.sell)}</b> in {flip.to},
        minus {(fee * 100).toFixed(1)} % fees = <b>{silver(flip.sell * (1 - fee))}</b> → <b className="cf-plus">+{silver(flip.profit)}</b> per item.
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
              <span>{vol ? vol[0].toLocaleString("de-DE") : "–"}</span>
              <span>{vol ? silver(vol[1]) : "–"}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const DEMO_ROUTES: Route[] = [
  { from: "Martlock", to: BLACK_MARKET, count: 9, best: 68900, bestPct: 38 },
  { from: "Thetford", to: "Caerleon", count: 7, best: 14200, bestPct: 34 },
  { from: "Lymhurst", to: BLACK_MARKET, count: 6, best: 24700, bestPct: 26 },
  { from: "Bridgewatch", to: "Fort Sterling", count: 4, best: 9800, bestPct: 21 },
  { from: "Fort Sterling", to: "Lymhurst", count: 3, best: 7400, bestPct: 18 },
  { from: "Brecilien", to: "Martlock", count: 2, best: 5200, bestPct: 15 }
];
const DEMO_MARKETS = [BLACK_MARKET, "Caerleon", "Bridgewatch", "Fort Sterling", "Lymhurst", "Martlock", "Thetford", "Brecilien"];

/** What guests and players without premium see: the map with example routes and the way in. */
function Locked({ guest }: { guest: boolean }) {
  return (
    <section className="cf-locked">
      <RouteMap routes={DEMO_ROUTES} markets={DEMO_MARKETS} from="ALL" onPick={() => undefined} demo />
      <div className="cc-lock-card cf-locked-card">
        <b>Live flips across all 8 markets</b>
        <p>Every item, every city and the Black Market, fresh every 30 minutes, with the price age and how much sells a day.</p>
        <a className="cc-cta" href={guest ? `/login?next=${encodeURIComponent("/city-flipper")}` : "/premium"}>
          {guest ? "Sign in" : "Get Premium"}
        </a>
      </div>
    </section>
  );
}
