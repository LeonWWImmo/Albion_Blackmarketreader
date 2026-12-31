// The homepage: Albion's map with today's best deals riding to the Black Market, then the free tools as they really look, and further down the premium ones.
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { assetUrl } from "@shared/assets/assets";
import { CityMark, CutOut } from "@shared/paper/kit";
import { RollNumber } from "@shared/paper/RollNumber";
import { premiumVisible, TRIAL_CTA } from "@shared/premium/visible";
import { REGIONS } from "@shared/region/regions";
import { keepShownRegion } from "@shared/region/regionChoice";
import { useRegion } from "@shared/region/useRegion";
import { useTheme } from "@shared/theme/theme";
import { DiscordIcon } from "@shared/ui/DiscordIcon";
import { SiteBar, SiteFoot } from "@shared/ui/SiteBar";
import { toolTabs } from "@shared/ui/toolTabs";
import { silver, signed, type Deal } from "../features/dashboard/deals";
import { ItemSearch } from "../features/price-checker/ui/ItemSearch";
import { useSeo } from "../shared/seo/useSeo";
import { AlbionMap } from "./home/AlbionMap";
import { useHomeDeals } from "./home/deals";
import { FAQ } from "./home/faq";
import "@shared/ui/siteShell.css";
import "./home/home.css";

const INVITE = "https://discord.gg/HF2Ctg73m5";
const TEXT =
  "Free Albion Online tools for the Europe, America and Asia servers: Price Checker for every item and city, Black Market Crafter, crafting and refining calculators, Loot Split and Gold Tracker.";
const IMAGE = "https://blackmarketreader.com/picture/bm-crafter-table.png";
const NONE: Deal[] = [];

export function LandingPage() {
  const [region, setRegion] = useRegion();
  const deals = useHomeDeals(region);
  const rides = deals && deals !== "none" ? deals.byCity : NONE;
  const [at, setAt] = useState(0);
  useEffect(() => setAt(0), [region]);
  const pickRegion = (next: typeof region) => {
    setRegion(next);
    keepShownRegion(next); // also the one that is lit already
  };
  /** Any way on from here, by a click or the search: the tools go on with the server shown here. */
  const goOn = (target: EventTarget) => {
    if ((target as Element).closest?.('a[href^="/"], .tool-search')) keepShownRegion(region);
  };
  const tabs = toolTabs();
  const premium = premiumVisible();

  useSeo({
    title: "Albion Online Tool | Blackmarket Reader & Blackmarket Crafter",
    description: TEXT,
    keywords:
      "Albion Online Tool, Albion Online price checker, Albion loot split, Blackmarket Reader, Blackmarket Crafter, Albion Black Market, Albion Blackmarket, Albion Online Asia, Albion Online East server",
    canonical: "https://blackmarketreader.com/",
    ogTitle: "Albion Online Tool | Blackmarket Flipper & Blackmarket Crafter",
    ogDescription: TEXT,
    ogUrl: "https://blackmarketreader.com/",
    ogImage: IMAGE,
    twitterImage: IMAGE,
    structuredData: {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: "Blackmarket Reader",
      url: "https://blackmarketreader.com/",
      description: "Free Albion Online tools: Price Checker, Black Market Crafter, crafting and refining calculators, Loot Split and Gold Tracker.",
      potentialAction: { "@type": "SearchAction", target: "https://blackmarketreader.com/#platform-overview", "query-input": "required name=search_term_string" }
    }
  });

  const theme = useTheme() === "light" ? "light" : "dark";

  /** One tool: how it really looks, its name, what a player gets. Not in the menu (hidden or premium): not here. */
  const tool = (to: string, says: string, size = "", extra: ReactNode = null) => {
    const tab = tabs.find((one) => one.to === to);
    if (!tab) return null;
    return (
      <li className={`hm-tool ${size}`}>
        <Shot name={to.slice(1)} theme={theme} alt={`${tab.label}: ${says}`} />
        <div className="hm-says">
          <h3><Link to={to}>{tab.label}</Link></h3>
          <p>{says}</p>
          {extra}
        </div>
      </li>
    );
  };

  return (
    <div className="site hm" onClickCapture={(event) => goOn(event.target)} onKeyDownCapture={(event) => event.key === "Enter" && goOn(event.target)}>
      <SiteBar tools="#platform-overview" />

      <section className="hm-hero">
        <h1>
          Albion Online.
          <Struck>Profit always.</Struck>
        </h1>
        <AlbionMap deals={rides} at={Math.min(at, Math.max(0, rides.length - 1))} onAt={setAt} />
        <div className="hm-side">
          <p className="hm-lead">Free tools for the Black Market, crafting and your guild.</p>
          <Ticket deal={rides[Math.min(at, rides.length - 1)]} failed={deals === "none"} />
          <div className="hm-go">
            <Link className="hm-main" to="/dashboard">
              {deals && deals !== "none" && deals.count ? `See all ${silver(deals.count)} deals` : "See today's deals"}
              <i aria-hidden="true">&rarr;</i>
            </Link>
            <div className="hm-server" role="group" aria-label="Server">
              {REGIONS.map((one) => (
                <button key={one.id} type="button" className={one.id === region ? "is-on" : ""} aria-pressed={one.id === region} onClick={() => pickRegion(one.id)}>
                  {one.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <main>
        <section className="hm-tools" id="platform-overview" aria-labelledby="hm-tools-title">
          <h2 id="hm-tools-title">All of these are free.</h2>
          <p className="hm-sub">No account needed. Pick one and start.</p>

          <Group title="Find a deal">
            {tool("/dashboard", "What to buy in the cities today and sell to the Black Market. Pick a line and see what is left after tax.", "is-big")}
            {tool("/prices", "One item, every market, and how old each price is.", "", <ItemSearch />)}
            {tool("/gold-tracker", "Buy gold now, or wait? The last 90 days know.")}
          </Group>

          <Group title="Craft, refine, cook">
            {tool("/bm-crafter", "What to craft for the Black Market, what it costs, and how many sell a day.")}
            {tool("/crafting-calculator", "Every tier and enchantment of an item, and which one pays.")}
            {tool("/refining-calculator", "Ore, wood, fiber, hide and stone, from T2 to T8.")}
            {tool("/food-potion-crafter", "Which meals and potions are worth the ingredients.")}
          </Group>

          <Group title="Play together">
            {tool("/guild", "Who plays, who left, every fight, and who needs a regear.")}
            {tool("/loot-split", "Paste the chest log. Everybody's share comes out.")}
            {tool("/islands", "Your islands in 3D: what is ready, and what it is worth.", "is-big")}
          </Group>
        </section>

        <section className="hm-how" id="how-it-works" aria-labelledby="hm-how-title">
          <h2 id="hm-how-title">Where the numbers come from</h2>
          <ol>
            <li><b>Players share prices</b><p>Everybody who runs the Albion Online Data client sends in what the markets show them.</p></li>
            <li><b>We do the maths every day</b><p>Return rate, station fees, taxes and focus are in the number. Prices that cannot be real are sorted out.</p></li>
            <li><b>You see what is left</b><p>And how many sell a day, because a big profit on an item nobody buys is worth nothing.</p></li>
          </ol>
        </section>

        {premium ? (
          <section className="hm-premium" aria-labelledby="hm-premium-title">
            <header>
              <div>
                <h2 id="hm-premium-title">Want it live? <span>That is Premium.</span></h2>
                <p>Four more tools, and prices from the last half hour in the free ones. Plus price alerts in Discord and ZvZ reports for your guild.</p>
              </div>
              <Link className="hm-try" to="/premium">{TRIAL_CTA}<small>then €4.99 a month</small></Link>
            </header>
            <ul>
              {tool("/city-flipper", "Every flip between all 8 markets, with your route packed.")}
              {tool("/enchant-flipper", "Buy it plain, enchant it, sell it higher. Nothing to carry.")}
              {tool("/city-crafter", "Buy, craft and sell in one city. No transport.")}
              {tool("/focus-planner", "What to craft first, so today's focus earns the most.")}
            </ul>
          </section>
        ) : null}

        <section className="hm-more">
          <Link className="hm-guide" to="/guides">
            <img src={assetUrl("video/dashboard-demo-s.webp")} alt="" width={480} height={270} loading="lazy" decoding="async" />
            <span><b>New to this?</b>Every tool has a guide: a short clip and three steps with pictures.</span>
          </Link>
          <a className="hm-discord" href={INVITE} target="_blank" rel="noopener noreferrer">
            <DiscordIcon />
            <span><b>Come to our Discord</b>Daily deals, price alerts, and somebody who answers.</span>
          </a>
        </section>

        <section className="hm-faq" id="faq" aria-labelledby="hm-faq-title">
          <h2 id="hm-faq-title">Good questions</h2>
          <div>
            {FAQ.map(({ q, a }, i) => (
              <details key={q} className="site-fold" open={i === 0}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>
      </main>

      <SiteFoot />
    </div>
  );
}

/** The second line of the title, struck in gold. */
const Struck = ({ children }: { children: string }) => <span className="hm-gold">{children}</span>;

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="hm-group" aria-label={title}>
      <h3>{title}</h3>
      <ul>{children}</ul>
    </section>
  );
}

/** A tool as it really looks (scripts/e2e/home-shots.mjs), in the look of the page; a phone gets the picture of a phone. */
function Shot({ name, theme, alt }: { name: string; theme: "light" | "dark"; alt: string }) {
  const file = `picture/home/tools/${name}-${theme}`;
  return (
    <picture className="hm-shot">
      <source media="(max-width: 640px)" srcSet={assetUrl(`${file}-p.avif`)} width={720} height={609} />
      <img src={assetUrl(`${file}.avif`)} alt={alt} width={1300} height={780} loading="lazy" decoding="async" />
    </picture>
  );
}

function Ticket({ deal, failed }: { deal?: Deal; failed: boolean }) {
  if (!deal) return <div className="hm-ticket is-empty">{failed ? "Today's deals do not load right now. The tools below work." : null}</div>;
  return (
    <Link className="hm-ticket" to="/dashboard" key={deal.key}>
      <small>Today&apos;s best from {deal.city}</small>
      <span className="hm-ticket-item">
        <CutOut id={deal.id} large eager />
        <span><b>{deal.fullName}</b><small>{deal.level}</small></span>
      </span>
      <dl>
        <div><dt><CityMark city={deal.city} size={18} />Buy in {deal.city}</dt><dd>{silver(deal.buy)}</dd></div>
        <div><dt><CityMark city="Black Market" size={18} />Black Market pays</dt><dd>{silver(deal.sell)}</dd></div>
      </dl>
      <span className="hm-ticket-gain">
        <RollNumber value={signed(deal.gain)} />
        <small>a piece, before tax</small>
      </span>
    </Link>
  );
}

