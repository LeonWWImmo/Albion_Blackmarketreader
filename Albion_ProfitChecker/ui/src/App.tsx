import { lazy, Suspense, useState, type ComponentType } from "react";
import { matchPath, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { PageErrorBoundary } from "./shared/ui/PageErrorBoundary";
import { useThemeOnPage } from "@shared/theme/theme";
import { ToolRail } from "./shared/ui/ToolRail";
import { islandsVisible } from "./shared/islands/visible";

/**
 * A page whose code loads on its own. Once it is here (the first page: main.tsx, a tool: the pointer on its row in the
 * rail) the page shows at once; React would put an empty one first and hold the real one back for half a second.
 */
function page(load: () => Promise<ComponentType>) {
  let here: ComponentType | null = null;
  const get = () => load().then((Page) => (here = Page));
  const Later = lazy(() => get().then((Page) => ({ default: Page })));
  const Page = () => {
    const [Now] = useState(() => here);
    return Now ? <Now /> : <Later />;
  };
  return Object.assign(Page, { load: get });
}

const HomePage = page(() => import("./pages/LandingPage").then((m) => m.LandingPage));
const LoginPage = page(() => import("./pages/LoginPage").then((m) => m.LoginPage));
const DashboardPage = page(() => import("./features/dashboard").then((m) => m.DashboardPage));
const CommunityPage = page(() => import("./pages/CommunityPage").then((m) => m.CommunityPage));
const BanditPingPage = page(() => import("./pages/BanditPingPage").then((m) => m.BanditPingPage));
const PremiumPage = page(() => import("./pages/PremiumPage").then((m) => m.PremiumPage));
const AccountPasswordPage = page(() => import("./pages/AccountPage").then((m) => m.AccountPasswordPage));
const AccountEmailPage = page(() => import("./pages/AccountPage").then((m) => m.AccountEmailPage));
const LegalPage = page(() => import("./pages/LegalPage").then((m) => m.LegalPage));
const GuidesIndexPage = page(() => import("./pages/GuidesIndexPage").then((m) => m.GuidesIndexPage));
const GuidePage = page(() => import("./pages/GuidePage").then((m) => m.GuidePage));
const CraftingCalculatorPage = page(() => import("./features/crafting-calculator").then((m) => m.CraftingCalculatorPage));
const BmCrafterPage = page(() => import("./features/bm-crafter").then((m) => m.BmCrafterPage));
const RefiningCalculatorPage = page(() => import("./features/refining-calculator").then((m) => m.RefiningCalculatorPage));
const FoodPotionCrafterPage = page(() => import("./features/food-potion-crafter").then((m) => m.FoodPotionCrafterPage));
const FocusPlannerPage = page(() => import("./features/focus-planner").then((m) => m.FocusPlannerPage));
const CityCrafterPage = page(() => import("./features/city-crafter").then((m) => m.CityCrafterPage));
const CityFlipperPage = page(() => import("./features/city-flipper").then((m) => m.CityFlipperPage));
const EnchantFlipperPage = page(() => import("./features/enchant-flipper").then((m) => m.EnchantFlipperPage));
const GoldTrackerPage = page(() => import("./features/gold-tracker").then((m) => m.GoldTrackerPage));
const LootSplitPage = page(() => import("./features/loot-split").then((m) => m.LootSplitPage));
const PriceCheckerPage = page(() => import("./features/price-checker").then((m) => m.PriceCheckerPage));
const ItemPricePage = page(() => import("./features/price-checker").then((m) => m.ItemPricePage));
const IslandsPage = page(() => import("./features/islands/IslandsPage").then((m) => m.IslandsPage));
const GuildStartPage = page(() => import("./features/guild").then((m) => m.GuildStartPage));
const GuildPage = page(() => import("./features/guild").then((m) => m.GuildPage));
const BattlePage = page(() => import("./features/guild").then((m) => m.BattlePage));

/** The pages by address; the ones of the rail are asked for while the pointer rests on their row. */
const PAGES: [path: string, Page: ReturnType<typeof page>][] = [
  ["/", HomePage],
  ["/login", LoginPage],
  ["/account/password", AccountPasswordPage],
  ["/account/email", AccountEmailPage],
  ["/dashboard", DashboardPage],
  ["/community", CommunityPage],
  ["/bandit-ping", BanditPingPage],
  ["/legal", LegalPage],
  ["/premium", PremiumPage],
  ["/guides", GuidesIndexPage],
  ["/guides/:slug", GuidePage],
  ["/bm-crafter", BmCrafterPage],
  ["/crafting-calculator", CraftingCalculatorPage],
  ["/refining-calculator", RefiningCalculatorPage],
  ["/food-potion-crafter", FoodPotionCrafterPage],
  ["/city-crafter", CityCrafterPage],
  ["/focus-planner", FocusPlannerPage],
  ["/city-flipper", CityFlipperPage],
  ["/enchant-flipper", EnchantFlipperPage],
  ["/gold-tracker", GoldTrackerPage],
  ["/loot-split", LootSplitPage],
  ["/prices", PriceCheckerPage],
  ["/prices/:slug", ItemPricePage],
  ...(islandsVisible() ? [["/islands", IslandsPage] as [string, typeof IslandsPage]] : []),
  ["/guild", GuildStartPage],
  ["/guild/battle/:region/:id", BattlePage],
  ["/guild/:region/:slug", GuildPage],
  ["/guild/:region/:slug/:tab", GuildPage]
];

/** The code of the page at an address. Never fails: a page whose code does not load says so itself. */
export const loadPage = async (pathname: string): Promise<void> => {
  const found = PAGES.find(([path]) => matchPath(path, pathname));
  await found?.[1].load().catch(() => undefined);
};

export function App() {
  const { pathname } = useLocation();
  useThemeOnPage();
  return (
    <>
      <ToolRail onAim={loadPage} />
      <PageErrorBoundary resetKey={pathname}>
        <Suspense fallback={null}>
          <Routes>
            {PAGES.map(([path, Page]) => <Route key={path} path={path} element={<Page />} />)}
            <Route path="/Blackmarket-Crafter" element={<Navigate to="/bm-crafter" replace />} />
            <Route path="/Blackmarket-Crafter/index.html" element={<Navigate to="/bm-crafter" replace />} />
            <Route path="/crafting-calculator/index.html" element={<Navigate to="/crafting-calculator" replace />} />
            {/* old links: the router matches the decoded path, so the space is written as a space here */}
            <Route path="/Refining Calculator" element={<Navigate to="/refining-calculator" replace />} />
            <Route path="/Refining Calculator/index.html" element={<Navigate to="/refining-calculator" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </PageErrorBoundary>
    </>
  );
}
