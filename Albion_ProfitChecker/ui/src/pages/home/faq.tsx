import type { ReactNode } from "react";
import { Link } from "react-router-dom";

export const FAQ: { q: string; a: ReactNode }[] = [
  {
    q: "How often is data updated?",
    a: <>For free users the market data runs on a once per day data sync (around 08:00–09:00 UTC). It is not a live feed, so prices can be several hours old by the time you read them. Every tool shows its own &ldquo;Last updated&rdquo; time at the top, including how long ago that was, so you always know how fresh the numbers are. For anything expensive, check the price in game before you commit.</>
  },
  {
    q: "Is this a live market feed?",
    a: <>For free users no. The numbers come from the Albion Online Data API, which is filled by players running the data client, and they are synced here once per day for free users. Heavily traded items are usually close to current, rarely traded ones can lag well behind.</>
  },
  {
    q: "What is this site?",
    a: <>A free Albion Online community tool built by players, for players. It is not made or endorsed by Sandbox Interactive, and it has no connection to the game client or your account.</>
  },
  {
    q: "Where can I check the Albion Online gold price?",
    a: <>In the <Link to="/gold-tracker">Gold Tracker</Link>: the live gold price for Europe, America and Asia, updated hourly, with a 90-day chart, a buy-or-wait signal and a gold to silver calculator. It also shows what 30 days of Premium (3,750 gold) cost in silver.</>
  },
  {
    q: "How do I split loot with my guild?",
    a: <>Paste the chest log into the <Link to="/loot-split">Loot Split</Link>, pick the run you want to count and it prices every item at live Black Market and city prices. Repairs are paid back first, then the guild&apos;s cut, then the rest by share, ready to copy into Discord.</>
  },
  {
    q: "How do I check the price of an item in every city?",
    a: <>Search it in the <Link to="/prices">Price Checker</Link>. It shows the item&apos;s price in every royal city, Caerleon, Brecilien and the Black Market, the cheapest place to buy, the best place to sell straight away and how long ago each price was seen.</>
  },
  {
    q: "Which regions are available?",
    a: <>Europe, America and Asia (the East server): every tool, the Gold Tracker and the guild tools. You pick your server on your first visit and can switch it any time at the top of each tool.</>
  },
  { q: "Is this official from Sandbox Interactive?", a: <>No. This is community-built and uses the Albion Online Data API.</> },
  { q: "Why do prices differ?", a: <>The API provides city prices and Black Market data that changes constantly.</> },
  {
    q: "Do I need an account?",
    a: <>No. You can open every tool as a guest. An account only matters if you want your region, avatar and saved specs to follow you to another device, since guest settings stay in that one browser.</>
  }
];
