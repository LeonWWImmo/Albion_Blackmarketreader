// /premium: the price first, then what live means, every premium tool as a clip of the real thing, and what it adds to the rest.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, Navigate } from "react-router-dom";
import { assetUrl } from "@shared/assets/assets";
import { useToolAccount } from "@shared/account/useToolAccount";
import { CityMark, CutOut } from "@shared/paper/kit";
import { useRegion } from "@shared/region/useRegion";
import { DiscordIcon } from "@shared/ui/DiscordIcon";
import { SiteBar, SiteFoot } from "@shared/ui/SiteBar";
import clips from "@shared/content/guideClips.json";
import { useSeo } from "../shared/seo/useSeo";
import { checkoutUrl, PREMIUM_OPEN, portalUrl, premiumVisible } from "../shared/premium/premium";
import { premiumDay, usePremium, type PremiumState } from "../shared/premium/usePremium";
// the account panel and its dialogs, as on every tool
import "../features/bm-crafter/ui/bmCrafter.css";
import "@shared/ui/siteShell.css";
import "./premium-page.css";

const TOOLS = [
  {
    slug: "city-flipper",
    title: "City Flipper",
    line: "Every item, every city and the Black Market, fresh every 30 minutes.",
    points: ["City to city flips and Black Market deals", "Your trip packed: what to buy, how many, where to sell", "Price age and sales per day"]
  },
  {
    slug: "enchant-flipper",
    title: "Enchant Flipper",
    line: "Buy it, put runes, souls or relics in, sell it higher. Same city, nothing to carry.",
    points: ["Every gear item from .0 to .3", "Same quality in and out, enchanting keeps it", "Profit a day from what the city sells"]
  },
  {
    slug: "city-crafter",
    title: "City Crafter",
    line: "Buy, craft and sell in one city. No transport, nothing to lose on the road.",
    points: ["Every craft in every city, T4 to T8, .0 to .4", "Materials from the cheapest city, journals filled in", "Profit a day from what the city really sells"]
  },
  {
    slug: "focus-planner",
    title: "Focus Planner",
    line: "Type your focus, get the day's plan: what to craft, where and how often.",
    points: ["Every craft ranked by silver per focus point", "Your specs from the Crafting Calculator, synced", "Never more than the city sells a day"]
  }
];

/** What stays free, said once more next to the price. */
const FREE: [string, string][] = [["Blackmarket Flipper", "/dashboard"], ["Blackmarket Crafter", "/bm-crafter"], ["All calculators", "/crafting-calculator"], ["Price Checker", "/prices"], ["Gold Tracker", "/gold-tracker"], ["Loot Split", "/loot-split"], ["Guild tools", "/guild"]];

const welcomeBack = () => new URLSearchParams(window.location.search).get("premium") === "welcome";

export function PremiumPage() {
  const visible = premiumVisible();
  const { state, busy, error, go, reload } = usePremium(visible);
  const welcome = useRef(welcomeBack()).current;
  const tries = useRef(0);
  const [region, setRegion] = useRegion();
  const { meta, layers } = useToolAccount("/premium", null, region, setRegion);

  useSeo({
    title: "Premium: Live Albion Online Market Tools | Blackmarket Reader",
    description:
      "Blackmarket Reader Premium: the City Flipper and Enchant Flipper on live prices every 30 minutes, price alerts in Discord, Guild Pro with ZvZ reports, live prices in every calculator, the City Crafter and the Focus Planner. Try it 3 days free; every free tool stays free.",
    canonical: "https://blackmarketreader.com/premium",
    noindex: !PREMIUM_OPEN
  });

  // back from Stripe: the webhook can land a few seconds after the player, so ask again for a while
  const waiting = welcome && typeof state === "object" && state !== null && !state.premium && tries.current < 8;
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setTimeout(() => {
      tries.current += 1;
      reload();
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [waiting, state, reload]);

  if (!visible) return <Navigate to="/" replace />;

  const hasPremium = typeof state === "object" && state !== null && state.premium;

  return (
    <div className="site pm">
      <SiteBar right={meta} />

      <section className="pm-hero">
        <div>
          <h1>Premium</h1>
          <p className="pm-lead">{hasPremium ? "Welcome back. Everything below is yours." : "See the market before everyone else."}</p>
          <Day />
        </div>
        <div className="pm-price" id="price">
          {hasPremium ? null : <b className="pm-trial">First 3 days free</b>}
          <p className="pm-amount"><strong>€4.99</strong> a month</p>
          <PlanAction state={state} busy={busy} waiting={waiting} onBuy={() => void go(checkoutUrl)} onManage={() => void go(portalUrl)} onRetry={reload} />
          {error ? <p className="pm-error" role="alert">{error}</p> : null}
          <p className="pm-fine">
            {hasPremium ? null : "3 days free for new accounts. "}Cancel any time. Paid through Stripe. <Link to="/legal#premium">Premium terms</Link>
          </p>
        </div>
      </section>

      <main>
        <h2>Four tools you only get here</h2>
        {TOOLS.map((tool) => (
          <section key={tool.slug} className="pm-tool" aria-label={tool.title}>
            <Clip slug={tool.slug} label={tool.title} />
            <div>
              <h3>{tool.title}</h3>
              <p>{tool.line}</p>
              <ul>{tool.points.map((point) => <li key={point}>{point}</li>)}</ul>
              <Link to={`/${tool.slug}`}>Open the {tool.title} <i aria-hidden="true">&rarr;</i></Link>
            </div>
          </section>
        ))}

        <h2>And more in the tools you know</h2>
        <div className="pm-extras">
          <Extra title="Price alerts" text="Name your price. Discord pings you when the market hits it. Up to 25 items, any tier, enchantment and quality, straight to your own channel." to="/prices" link="Pick an item">
            <div className="pm-ping">
              <DiscordIcon />
              <CutOut id="T4_BAG" />
              <span><b>Adept&apos;s Bag</b>is now below your price in <CityMark city="Lymhurst" size={16} /> Lymhurst</span>
            </div>
          </Extra>
          <Extra title="Guild Pro" text="A ZvZ report in your Discord after every big fight, with MVP and regear. Attendance over 30 and 90 days, up to 5 guilds per server." to="/guild" link="Open your guild">
            <div className="pm-fight"><span>{FIGHT.map((on, i) => <i key={i} className={on ? "is-here" : ""} />)}</span></div>
          </Extra>
          <Extra title="Live prices everywhere" text="All four calculators and the Blackmarket Flipper on live prices. Every price is marked, live or daily." to="/dashboard" link="Open the Flipper">
            <div className="pm-marks">
              {["T5_METALBAR", "T5_LEATHER", "T5_PLANKS"].map((id, i) => <span key={id}><CutOut id={id} /><i className={i < 2 ? "is-live" : ""} />{i < 2 ? "live" : "daily"}</span>)}
            </div>
          </Extra>
        </div>

        <section className="pm-free">
          <h2>What is free stays free</h2>
          <p>{FREE.map(([name, to]) => <Link key={to} to={to}>{name}</Link>)}</p>
        </section>
      </main>

      <SiteFoot />
      {layers}
    </div>
  );
}

/** One day of the market: free prices come once, live ones 48 times. */
function Day() {
  return (
    <div className="pm-day" role="img" aria-label="In one day: free prices come once, premium prices every 30 minutes, 48 times.">
      <p><b>Free</b> once a day</p>
      <div>{Array.from({ length: 48 }, (_, i) => <i key={i} className={i === 17 ? "is-on" : ""} />)}</div>
      <p><b>Premium</b> every 30 minutes</p>
      <div className="is-live">{Array.from({ length: 48 }, (_, i) => <i key={i} className="is-on" style={{ animationDelay: `${i * 22}ms` }} />)}</div>
      <ol aria-hidden="true"><li>0:00</li><li>6:00</li><li>12:00</li><li>18:00</li><li>24:00</li></ol>
    </div>
  );
}

const FIGHT = Array.from({ length: 70 }, (_, i) => (i * 37) % 10 > 2);

function Extra({ title, text, to, link, children }: { title: string; text: string; to: string; link: string; children: ReactNode }) {
  return (
    <section>
      <div className="pm-face" aria-hidden="true">{children}</div>
      <h3>{title}</h3>
      <p>{text}</p>
      <Link to={to}>{link} <i aria-hidden="true">&rarr;</i></Link>
    </section>
  );
}

/** The guide's clip of the tool. Nothing of it loads before a click. */
function Clip({ slug, label }: { slug: string; label: string }) {
  const [plays, setPlays] = useState(false);
  const seconds = (clips as Record<string, { seconds: number }>)[slug]?.seconds ?? 0;
  if (plays) return <video className="pm-clip" src={`${assetUrl(`video/${slug}-demo.mp4`)}?v=${seconds}`} poster={assetUrl(`video/${slug}-demo.webp`)} width={1280} height={720} controls autoPlay muted playsInline aria-label={label} />;
  return (
    <button type="button" className="pm-clip" onClick={() => setPlays(true)}>
      <img src={assetUrl(`video/${slug}-demo.webp`)} alt="" width={1280} height={720} loading="lazy" decoding="async" />
      <span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>See it work<small>{Math.round(seconds)} seconds</small></span>
    </button>
  );
}

/* ---------- the buy button ---------- */

type PlanActionProps = {
  state: PremiumState;
  busy: boolean;
  waiting: boolean;
  onBuy: () => void;
  onManage: () => void;
  onRetry: () => void;
};

/** The price block's button: sign in, buy, manage, or why it can't be bought yet. */
function PlanAction({ state, busy, waiting, onBuy, onManage, onRetry }: PlanActionProps) {
  if (state === null) {
    return (
      <button type="button" className="pm-cta" disabled>
        <span>Loading…</span>
      </button>
    );
  }
  if (state === "failed") {
    return (
      <>
        <button type="button" className="pm-cta is-quiet" onClick={onRetry}>
          <span>Try again</span>
        </button>
        <p className="pm-note">Could not load your premium right now.</p>
      </>
    );
  }
  if (state === "guest") {
    return (
      <>
        <a className="pm-cta" href={`/login?next=${encodeURIComponent("/premium")}`}>
          <span>Sign in · 3 days free</span>
        </a>
        <p className="pm-note">Premium belongs to your account. The free trial is for new accounts.</p>
      </>
    );
  }
  if (state.premium) {
    const until =
      state.status === "on_trial" && state.renewsAt
        ? `Free trial until ${premiumDay(state.renewsAt)}, then €4.99 / month`
        : state.status === "cancelled" && state.endsAt
          ? `Ends on ${premiumDay(state.endsAt)}`
          : state.renewsAt
            ? `Renews on ${premiumDay(state.renewsAt)}`
            : "Active";
    return (
      <>
        <p className="pm-active">
          <span className="pm-badge">Premium</span>
          {until}
        </p>
        {state.status === "past_due" ? <p className="pm-note pm-warn">Your last payment did not go through: update your card to keep Premium.</p> : null}
        {state.manage ? (
          <button type="button" className="pm-cta is-quiet" onClick={onManage} disabled={busy}>
            <span>{busy ? "Opening…" : "Manage subscription"}</span>
          </button>
        ) : null}
      </>
    );
  }
  if ((state.status === "unpaid" || state.status === "past_due") && state.manage) {
    return (
      <>
        <button type="button" className="pm-cta is-quiet" onClick={onManage} disabled={busy}>
          <span>{busy ? "Opening…" : "Manage subscription"}</span>
        </button>
        <p className="pm-note pm-warn">Your payment did not go through: update your card to get Premium.</p>
      </>
    );
  }
  if (waiting) {
    return (
      <button type="button" className="pm-cta" disabled>
        <span>Activating your Premium…</span>
      </button>
    );
  }
  if (state.open) {
    return (
      <>
        <button type="button" className="pm-cta" onClick={onBuy} disabled={busy}>
          <span>{busy ? "Opening checkout…" : state.trial ? "Start 3-day free trial" : "Get Premium"}</span>
        </button>
        {state.trial ? <p className="pm-note">Card needed, one free trial per card. Free for 3 days, then €4.99 / month. Cancel before it ends and you pay nothing.</p> : null}
      </>
    );
  }
  return (
    <>
      <button type="button" className="pm-cta" disabled>
        <span>Coming soon</span>
      </button>
      <p className="pm-note">Premium opens soon. Every tool stays free until then and after.</p>
    </>
  );
}
