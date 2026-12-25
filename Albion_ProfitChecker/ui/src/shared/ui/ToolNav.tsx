import { useLocation } from "react-router-dom";
import { premiumVisible } from "@shared/premium/premium";
import "./toolNav.css";

type Group = "Flipping" | "Crafting" | "Market" | "Island & guild";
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

/** The tabs to show: Premium only once it is visible (premiumVisible). */
export const toolTabs = () => (premiumVisible() ? TOOL_TABS : TOOL_TABS.filter((tab) => !tab.premium));

/** The tab of the page you are on: its own path, or a page below it (/prices/adepts-bag). */
export const isActiveTab = (to: string, pathname: string) => pathname === to || (to !== "/" && pathname.startsWith(`${to}/`));

/** The tool of this page, or undefined on the pages around the tools (landing, guides, login). */
export const currentTool = (pathname: string) => TOOL_TABS.find((tab) => tab.to !== "/" && isActiveTab(tab.to, pathname));

/** dashboard.css styles bare class names (.profit, .pill) and stays loaded: leaving the dashboard loads the next page fresh. */
export const leavesDashboard = (pathname: string) => isActiveTab("/dashboard", pathname);

/** The tool's name in its header. Desktop only: phones show the site's name between burger and account. */
export function ToolTitle() {
  const { pathname } = useLocation();
  return <span className="tool-title">{currentTool(pathname)?.label}</span>;
}
