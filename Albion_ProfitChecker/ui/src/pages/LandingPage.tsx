// The homepage: Albion's map with today's best deals riding to the Black Market, then every tool with a drawing of what it does.
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { assetUrl } from "@shared/assets/assets";
import { CityMark, CutOut } from "@shared/paper/kit";
import { RollNumber } from "@shared/paper/RollNumber";
import { premiumVisible, TRIAL_CTA } from "@shared/premium/visible";
import { REGIONS, regionName } from "@shared/region/regions";
import { useRegion } from "@shared/region/useRegion";
import { DiscordIcon } from "@shared/ui/DiscordIcon";
import { SiteBar, SiteFoot } from "@shared/ui/SiteBar";
import { toolTabs } from "@shared/ui/toolTabs";
import { silver, signed, type Deal } from "../features/dashboard/deals";
import { ItemSearch } from "../features/price-checker/ui/ItemSearch";
import { useSeo } from "../shared/seo/useSeo";
import { AlbionMap } from "./home/AlbionMap";
import { useHomeDeals } from "./home/deals";
import { BannersFace, ChestFace, DayFace, DealsFace, GoldFace, HeatFace, HorizonFace, IslandFace, LadderFace, PlanFace, PotsFace, RouteFace, ShelfFace, TagsFace } from "./home/Faces";
import { FAQ } from "./home/faq";
import "@shared/ui/siteShell.css";
import "./home/home.css";
import "./home/faces.css";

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

  /** One tool: its drawing, its name, what a player gets. Not in the menu (hidden or premium): not here. */
  const tool = (to: string, says: string, face: ReactNode, size = "") => {
    const tab = tabs.find((one) => one.to === to);
    if (!tab) return null;
    return (
      <li className={`hm-tool ${size}${tab.premium ? " is-premium" : ""}`}>
        <div className="hm-face">{face}</div>
        <h3>
          <Link to={to}>{tab.label}</Link>
          {tab.premium ? <em>Premium</em> : null}
        </h3>
        <p>{says}</p>
      </li>
    );
  };

  return (
    <div className="site hm">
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
                <button key={one.id} type="button" className={one.id === region ? "is-on" : ""} aria-pressed={one.id === region} onClick={() => setRegion(one.id)}>
                  {one.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <main>
        <section className="hm-tools" id="platform-overview" aria-labelledby="hm-tools-title">
          <h2 id="hm-tools-title">What do you want to do?</h2>

          <Group title="Buy low, sell high" text="No crafting, no levels. Just silver and a mount.">
            {tool("/dashboard", "What to buy in the cities and sell to the Black Market today.", <DealsFace deals={deals && deals !== "none" ? deals.top : NONE} />, "is-tall is-wide")}
            {tool("/city-flipper", "Every flip between all 8 markets, with your route packed.", <RouteFace />, "is-wide")}
            {tool("/enchant-flipper", "Buy it plain, enchant it, sell it higher. Nothing to carry.", <LadderFace />, "is-wide")}
          </Group>

          <Group title="Make things" text="Know what a craft brings before you spend a single bar.">
            {tool("/bm-crafter", "What to craft for the Black Market, and how many sell a day.", <PlanFace />, "is-5")}
            {tool("/crafting-calculator", "Every tier and enchantment of an item, and which one pays.", <HeatFace />, "is-4")}
            {tool("/refining-calculator", "Ore, wood, fiber, hide and stone, from T2 to T8.", <PotsFace />, "is-3")}
            {tool("/food-potion-crafter", "Which meals and potions are worth the ingredients.", <ShelfFace />, "is-4")}
            {tool("/city-crafter", "Buy, craft and sell in one city. No transport.", <HorizonFace />, "is-5")}
            {tool("/focus-planner", "What to craft first, so today's focus earns the most.", <DayFace />, "is-3")}
          </Group>

          <Group title="Know the price" text="What it costs, where, and if now is the moment.">
            <li className="hm-tool is-wide has-search">
              <div className="hm-face"><TagsFace /></div>
              <h3><Link to="/prices">Price Checker</Link></h3>
              <p>One item, every market, and how old each price is.</p>
              <ItemSearch />
            </li>
            {tool("/gold-tracker", "Buy gold now, or wait? The last 90 days know.", <GoldFace region={region} name={regionName(region)} />, "is-wide is-full")}
          </Group>

          <Group title="Play together" text="For the guild master who is done with spreadsheets.">
            {tool("/guild", "Who plays, who left, every fight, and who needs a regear.", <BannersFace />, "is-5")}
            {tool("/loot-split", "Paste the chest log. Everybody's share comes out.", <ChestFace />, "is-4")}
            {tool("/islands", "Your islands in 3D: what is ready, and what it is worth.", <IslandFace />, "is-3")}
          </Group>
        </section>

        {premium ? (
          <section className="hm-premium" aria-labelledby="hm-premium-title">
            <div>
              <h2 id="hm-premium-title">Prices from half an hour ago, <br />not from this morning.</h2>
              <p>Every free tool stays free. Premium adds live prices in all of them, the four gold tools above, price alerts in Discord and ZvZ reports for your guild.</p>
            </div>
            <Link to="/premium">{TRIAL_CTA}<small>then €4.99 a month</small></Link>
          </section>
        ) : null}

        <section className="hm-how" id="how-it-works" aria-labelledby="hm-how-title">
          <h2 id="hm-how-title">Where the numbers come from</h2>
          <ol>
            <li><b>Players share prices</b><p>Everybody who runs the Albion Online Data client sends in what the markets show them.</p></li>
            <li><b>We do the maths every day</b><p>Return rate, station fees, taxes and focus are in the number. Prices that cannot be real are sorted out.</p></li>
            <li><b>You see what is left</b><p>And how many sell a day, because a big profit on an item nobody buys is worth nothing.</p></li>
          </ol>
        </section>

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

function Group({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <section className="hm-group" aria-label={title}>
      <header><b>{title}</b><p>{text}</p></header>
      <ul>{children}</ul>
    </section>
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

