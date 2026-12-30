// Our Discord (/community): what it sends, in a window that looks like it, and the way in.
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { fetchGoldHistory, type GoldRegion } from "../features/gold-tracker/useGoldHistory";
import { REGION_IDS, regionName } from "@shared/region/regions";
import { useSeo } from "@shared/seo/useSeo";
import { DiscordIcon } from "@shared/ui/DiscordIcon";
import { SiteShell } from "@shared/ui/SiteShell";
import "./discord.css";

const INVITE = "https://discord.gg/HF2Ctg73m5";
const ROTATE_MS = 6000;
const DAYS = 30 * 86_400_000;

type Points = ReadonlyArray<readonly [number, number]>;
type Gold = Partial<Record<GoldRegion, Points>>;
type Prices = Partial<Record<GoldRegion, number>>;
type Tab = { readonly id: string; readonly icon: string; readonly label: string; readonly channel: string; readonly render: (prices: Prices) => ReactNode };

const silver = (value: number | undefined) => (value ? Math.round(value).toLocaleString("en-US") : "9,500");

function JoinButton({ small }: { small?: boolean }) {
  return (
    <a className={`dc-join${small ? " is-small" : ""}`} href={INVITE} target="_blank" rel="noopener noreferrer">
      <DiscordIcon />
      {small ? "Join" : "Join the Discord"}
    </a>
  );
}

/** One message in the preview: the bot (or a player) with a card. */
function Message({ author, bot = false, time, children }: { author: string; bot?: boolean; time: string; children: ReactNode }) {
  return (
    <div className="dc-msg">
      {bot ? <img className="dc-face" src="/picture/rail-logo.webp" alt="" width={42} height={42} /> : <span className="dc-face" aria-hidden="true">{author.slice(0, 1)}</span>}
      <div>
        <p className="dc-who">
          <b>{author}</b>
          {bot ? <i>APP</i> : null}
          <small>{time}</small>
        </p>
        {children}
      </div>
    </div>
  );
}
const Card = ({ tone, children }: { tone: string; children: ReactNode }) => <div className="dc-card" style={{ "--tone": tone } as CSSProperties}>{children}</div>;

const TABS: ReadonlyArray<Tab> = [
  {
    id: "daily",
    icon: "📬",
    label: "Daily update",
    channel: "eu-daily",
    render: (prices) => (
      <Message author="Blackmarket Reader" bot time="Today at 10:04">
        <Card tone="#3b82f6">
          <small>🇪🇺 Europe · daily update</small>
          <p>⚒️ <b>+20% Plate Armor</b> crafting bonus today</p>
          <p>💰 Gold <b>{silver(prices.eu)}</b> silver · 🟡 fair price</p>
          <p>🏆 Top 3 Black Market crafts with today's bonus</p>
          <p>🎯 Weekly event: what is on and when it ends</p>
        </Card>
      </Message>
    )
  },
  {
    id: "alerts",
    icon: "🚨",
    label: "Gold alerts",
    channel: "gold-signals",
    render: (prices) => (
      <Message author="Blackmarket Reader" bot time="Today at 15:41">
        <p><em>@Gold Alerts</em> 🇺🇸 gold just broke its 30-day low</p>
        <Card tone="#22a45a">
          <small>🚨 Gold alert · America · 30-day low</small>
          <p className="dc-big">🟢 {silver(prices.us ? prices.us * 0.96 : undefined)} silver per gold</p>
          <p>Cheapest gold of the last 30 days: a good time to <b>buy gold</b>.</p>
          <small>Only the big moves, about two a month.</small>
        </Card>
      </Message>
    )
  },
  {
    id: "commands",
    icon: "⚡",
    label: "Commands",
    channel: "any channel",
    render: (prices) => (
      <>
        <Message author="You" time="Today at 18:20">
          <p><code>/gold</code></p>
        </Message>
        <Message author="Blackmarket Reader" bot time="Today at 18:20">
          <Card tone="#d9a441">
            <small>Only you can see this</small>
            <p>🇪🇺 Europe · <b>{silver(prices.eu)}</b> silver</p>
            <p>🇺🇸 America · <b>{silver(prices.us)}</b> silver</p>
            <p>🌏 Asia · <b>{prices.asia ? silver(prices.asia) : "live"}</b> silver</p>
            <small>Also: /bonus for today's crafting bonus</small>
          </Card>
        </Message>
      </>
    )
  },
  {
    id: "support",
    icon: "💬",
    label: "Ask & suggest",
    channel: "feature-requests",
    render: () => (
      <>
        <Message author="Player" time="Today at 20:12">
          <p>Could the calculator show the journal profit too?</p>
        </Message>
        <Message author="Developer" time="Today at 20:31">
          <p>Good idea, it is on the list. You will see it in #changelog when it ships ⚒️</p>
        </Message>
      </>
    )
  }
];

/** The gold price of a server as in its voice channel, with the last 30 days as a line. */
function GoldChannel({ region, points }: { region: GoldRegion; points?: Points }) {
  const last = points?.[points.length - 1];
  const month = points && last ? points.filter(([at]) => at >= last[0] - DAYS) : [];
  const prices = month.map(([, price]) => price);
  const low = Math.min(...prices);
  const span = Math.max(1, Math.max(...prices) - low);
  const line = month.map(([at, price]) => `${(((at - month[0][0]) / Math.max(1, last![0] - month[0][0])) * 300).toFixed(1)},${(46 - ((price - low) / span) * 42).toFixed(1)}`).join(" ");
  const change = month.length > 1 ? (last![1] / month[0][1] - 1) * 100 : null;
  return (
    <a className="dc-gold" href="/gold-tracker">
      <span>{regionName(region)}</span>
      <b>{last ? silver(last[1]) : "–"}</b>
      <small>{change === null ? "silver per gold" : `${change >= 0 ? "+" : ""}${change.toFixed(1)}% in 30 days`}</small>
      <svg viewBox="0 0 300 50" preserveAspectRatio="none" aria-hidden="true">{line ? <polyline points={line} /> : null}</svg>
    </a>
  );
}

export function CommunityPage() {
  // the same words as in scripts/prerender-seo.mjs
  useSeo({
    title: "Community | Blackmarket Reader — Albion Online Tools",
    description: "Join the Blackmarket Reader community for Albion Online crafting, refining, and Black Market trading tools, tips, and updates.",
    canonical: "https://blackmarketreader.com/community"
  });
  const [active, setActive] = useState(0);
  const [touched, setTouched] = useState(false);
  const [gold, setGold] = useState<Gold>({});

  // the real gold prices; on an error the preview keeps its example number
  useEffect(() => {
    let alive = true;
    for (const region of REGION_IDS) {
      fetchGoldHistory(region)
        .then((history) => alive && setGold((all) => ({ ...all, [region]: history.points as Points })))
        .catch(() => undefined);
    }
    return () => {
      alive = false;
    };
  }, []);
  const prices: Prices = {};
  for (const region of REGION_IDS) {
    const points = gold[region];
    if (points?.length) prices[region] = points[points.length - 1][1];
  }

  // the preview flips through the channels by itself until someone clicks one
  useEffect(() => {
    if (touched || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setActive((i) => (i + 1) % TABS.length), ROTATE_MS);
    return () => window.clearInterval(timer);
  }, [touched]);

  const tab = TABS[active];
  return (
    <SiteShell right={<JoinButton small />}>
      <main className="dc" id="top">
        <section className="dc-top">
          <div className="dc-say">
            <h1>Your crafting edge, pinged every day</h1>
            <p>Today's crafting bonus, the gold price and the best Black Market crafts, straight to your Discord after every reset.</p>
            <JoinButton />
            <p className="dc-free">Free, for Europe, America and Asia. You pick what pings you.</p>
          </div>

          <div className="dc-window" aria-label="What you get on the Discord">
            <div className="dc-side" role="tablist" aria-label="Channels">
              <p className="dc-server">Blackmarket Reader</p>
              <small>Live</small>
              {REGION_IDS.map((region) => (
                <p key={region} className="dc-voice">💰 Gold {region.toUpperCase()} · {prices[region] ? silver(prices[region]) : "live"}</p>
              ))}
              <small>Channels</small>
              {TABS.map((one, i) => (
                <button
                  key={one.id}
                  type="button"
                  role="tab"
                  aria-selected={i === active}
                  className={i === active ? "is-on" : ""}
                  onClick={() => {
                    setTouched(true);
                    setActive(i);
                  }}
                >
                  <span aria-hidden="true">{one.icon}</span>
                  {one.label}
                </button>
              ))}
            </div>
            <div className="dc-main" role="tabpanel">
              <p className="dc-head"># {tab.channel}<small>example messages</small></p>
              <div className="dc-feed" key={tab.id}>{tab.render(prices)}</div>
              {touched ? null : <i className="dc-time" key={active} aria-hidden="true" />}
            </div>
          </div>
        </section>

        <section aria-labelledby="dc-gold">
          <h2 id="dc-gold">Gold right now, also as a channel on the server</h2>
          <div className="dc-golds">
            {REGION_IDS.map((region) => <GoldChannel key={region} region={region} points={gold[region]} />)}
          </div>
        </section>

        <section className="dc-know" aria-labelledby="dc-know">
          <h2 id="dc-know">Good to know</h2>
          <div>
            <details className="site-fold">
              <summary>What the server is for</summary>
              <p>
                This is a small Albion Online project run by players, not a company. The Discord is
                where the people who use the calculators actually talk to the person building them.
                If a number looks wrong, if an item is missing, or if you want something the tools
                cannot do yet, that is the place to say so &mdash; most of what gets built next comes
                out of those conversations.
              </p>
            </details>
            <details className="site-fold">
              <summary>Every update gets posted there</summary>
              <p>
                There is an updates channel that receives a post every single time the tools change:
                new features, corrected formulas, fixed prices. You do not have to check the site to
                find out what moved. If a calculation you rely on was adjusted, you will read why.
              </p>
            </details>
            <details className="site-fold">
              <summary>Reporting bad market data</summary>
              <p>
                Market prices come from what other players have scanned in game, so they are only as
                good as the last scan. A stale or manipulated price can make a craft look far more
                profitable than it is. The tools grey out profits that look unrealistic, but they
                cannot catch everything. If you spot a deal that seems too good to be true, post the
                item and the server &mdash; that feedback is how the filters get better.
              </p>
            </details>
            <details className="site-fold">
              <summary>Before you ask</summary>
              <p>
                You do not need an account to use anything here; every tool opens straight away. For
                free users the market data is synced once per day rather than live, and each tool
                shows its own last-updated time so you can judge how old the numbers are. The
                written <a href="/guides">Albion Online guides</a> cover the maths behind the
                calculators &mdash; return rate, bonus cities, station fees and focus cost &mdash; and
                answer most of what gets asked. If you do want your settings to follow you to another
                device, you can <a href="/login?mode=register">create a free account</a>.
              </p>
            </details>
          </div>
        </section>
      </main>
    </SiteShell>
  );
}
