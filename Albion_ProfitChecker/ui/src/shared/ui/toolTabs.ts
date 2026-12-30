import { islandsVisible } from "@shared/islands/visible";
import { premiumVisible } from "@shared/premium/visible";

type Group = "Flipping" | "Crafting" | "Market" | "Island & guild" | "Guild";
type Tab = { to: string; label: string; group?: Group; premium?: true };

/** Every page in the tool switcher, in order: the side rail and the phone menu both use this list. */
export const TOOL_TABS: ReadonlyArray<Tab> = [
  { to: "/", label: "Home" },
  { to: "/dashboard", label: "Blackmarket Flipper", group: "Flipping" },
  { to: "/city-flipper", label: "City Flipper", group: "Flipping", premium: true },
  { to: "/enchant-flipper", label: "Enchant Flipper", group: "Flipping", premium: true },
  { to: "/bm-crafter", label: "Blackmarket Crafter", group: "Crafting" },
  { to: "/crafting-calculator", label: "Crafting Calculator", group: "Crafting" },
  { to: "/refining-calculator", label: "Refining Calculator", group: "Crafting" },
  { to: "/food-potion-crafter", label: "Food & Potion Crafter", group: "Crafting" },
  { to: "/city-crafter", label: "City Crafter", group: "Crafting", premium: true },
  { to: "/focus-planner", label: "Focus Planner", group: "Crafting", premium: true },
  { to: "/prices", label: "Price Checker", group: "Market" },
  { to: "/gold-tracker", label: "Gold Tracker", group: "Market" },
  { to: "/loot-split", label: "Loot Split", group: "Island & guild" },
  { to: "/islands", label: "Islands", group: "Island & guild" },
  { to: "/guild", label: "Guild", group: "Island & guild" },
  { to: "/premium", label: "Premium", premium: true }
];

/** The tabs to show: Premium and Islands only once they are visible. */
export function toolTabs(): ReadonlyArray<Tab> {
  const tabs = premiumVisible() ? TOOL_TABS : TOOL_TABS.filter((tab) => !tab.premium);
  if (islandsVisible()) return tabs;
  return tabs.filter((tab) => tab.to !== "/islands").map((tab) => (tab.group === "Island & guild" ? { ...tab, group: "Guild" } : tab));
}

/** The tab of the page you are on: its own path, or a page below it (/prices/adepts-bag). */
export const isActiveTab = (to: string, pathname: string) => pathname === to || (to !== "/" && pathname.startsWith(`${to}/`));

/** The tool of this page, or undefined on the pages around the tools (landing, guides, login). */
export const currentTool = (pathname: string) => TOOL_TABS.find((tab) => tab.to !== "/" && isActiveTab(tab.to, pathname));

/** The pages beside the tools that wear the tools' frame (SiteShell.tsx): they have the rail, but no row in its list. */
const SITE_PAGES = [
  { to: "/community", label: "Discord" },
  { to: "/guides", label: "Guides" }
];
export const sitePage = (pathname: string) => SITE_PAGES.find((page) => isActiveTab(page.to, pathname));

/** dashboard.css styles bare class names (.profit, .pill) and stays loaded: leaving the dashboard loads the next page fresh. */
export const leavesDashboard = (pathname: string) => isActiveTab("/dashboard", pathname);
