import { lazy, Suspense } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { PageErrorBoundary } from "./shared/ui/PageErrorBoundary";
import { useThemeOnPage } from "@shared/theme/theme";
import { ToolRail } from "./shared/ui/ToolRail";
import { islandsVisible } from "./shared/islands/visible";

const LandingPage = lazy(() => import("./pages/LandingPage").then((m) => ({ default: m.LandingPage })));
const LoginPage = lazy(() => import("./pages/LoginPage").then((m) => ({ default: m.LoginPage })));
const DashboardPage = lazy(() => import("./features/dashboard").then((m) => ({ default: m.DashboardPage })));
const CommunityPage = lazy(() => import("./pages/CommunityPage").then((m) => ({ default: m.CommunityPage })));
const BanditPingPage = lazy(() => import("./pages/BanditPingPage").then((m) => ({ default: m.BanditPingPage })));
const PremiumPage = lazy(() => import("./pages/PremiumPage").then((m) => ({ default: m.PremiumPage })));
const AccountPasswordPage = lazy(() => import("./pages/AccountPage").then((m) => ({ default: m.AccountPasswordPage })));
const AccountEmailPage = lazy(() => import("./pages/AccountPage").then((m) => ({ default: m.AccountEmailPage })));
const LegalPage = lazy(() => import("./pages/LegalPage").then((m) => ({ default: m.LegalPage })));
const GuidesIndexPage = lazy(() => import("./pages/GuidesIndexPage").then((m) => ({ default: m.GuidesIndexPage })));
const GuidePage = lazy(() => import("./pages/GuidePage").then((m) => ({ default: m.GuidePage })));
const CraftingCalculatorPage = lazy(() =>
  import("./features/crafting-calculator").then((m) => ({ default: m.CraftingCalculatorPage }))
);
const BmCrafterPage = lazy(() => import("./features/bm-crafter").then((m) => ({ default: m.BmCrafterPage })));
const RefiningCalculatorPage = lazy(() =>
  import("./features/refining-calculator").then((m) => ({ default: m.RefiningCalculatorPage }))
);
const FoodPotionCrafterPage = lazy(() =>
  import("./features/food-potion-crafter").then((m) => ({ default: m.FoodPotionCrafterPage }))
);
const FocusPlannerPage = lazy(() => import("./features/focus-planner").then((m) => ({ default: m.FocusPlannerPage })));
const CityCrafterPage = lazy(() => import("./features/city-crafter").then((m) => ({ default: m.CityCrafterPage })));
const CityFlipperPage = lazy(() => import("./features/city-flipper").then((m) => ({ default: m.CityFlipperPage })));
const EnchantFlipperPage = lazy(() => import("./features/enchant-flipper").then((m) => ({ default: m.EnchantFlipperPage })));
const GoldTrackerPage = lazy(() => import("./features/gold-tracker").then((m) => ({ default: m.GoldTrackerPage })));
const LootSplitPage = lazy(() => import("./features/loot-split").then((m) => ({ default: m.LootSplitPage })));
const PriceCheckerPage = lazy(() => import("./features/price-checker").then((m) => ({ default: m.PriceCheckerPage })));
const ItemPricePage = lazy(() => import("./features/price-checker").then((m) => ({ default: m.ItemPricePage })));
const IslandsPage = lazy(() => import("./features/islands/IslandsPage").then((m) => ({ default: m.IslandsPage })));
const GuildStartPage = lazy(() => import("./features/guild").then((m) => ({ default: m.GuildStartPage })));
const GuildPage = lazy(() => import("./features/guild").then((m) => ({ default: m.GuildPage })));
const BattlePage = lazy(() => import("./features/guild").then((m) => ({ default: m.BattlePage })));

/** Each tool's code, asked for while the pointer rests on its row in the rail: the page is there on click. */
const TOOL_CODE: Record<string, () => Promise<unknown>> = {
  "/crafting-calculator": () => import("./features/crafting-calculator"),
  "/bm-crafter": () => import("./features/bm-crafter"),
  "/refining-calculator": () => import("./features/refining-calculator"),
  "/food-potion-crafter": () => import("./features/food-potion-crafter"),
  "/focus-planner": () => import("./features/focus-planner"),
  "/city-crafter": () => import("./features/city-crafter"),
  "/city-flipper": () => import("./features/city-flipper"),
  "/enchant-flipper": () => import("./features/enchant-flipper"),
  "/gold-tracker": () => import("./features/gold-tracker"),
  "/loot-split": () => import("./features/loot-split"),
  "/prices": () => import("./features/price-checker"),
  "/islands": () => import("./features/islands/IslandsPage"),
  "/guild": () => import("./features/guild"),
  "/dashboard": () => import("./features/dashboard"),
  "/premium": () => import("./pages/PremiumPage")
};
const preloadTool = (path: string) => void TOOL_CODE[path]?.().catch(() => undefined);

export function App() {
  const { pathname } = useLocation();
  useThemeOnPage(pathname);
  return (
    <>
      <ToolRail onAim={preloadTool} />
      <PageErrorBoundary resetKey={pathname}>
        <Suspense fallback={null}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/account/password" element={<AccountPasswordPage />} />
            <Route path="/account/email" element={<AccountEmailPage />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/community" element={<CommunityPage />} />
            <Route path="/bandit-ping" element={<BanditPingPage />} />
            <Route path="/legal" element={<LegalPage />} />
            <Route path="/premium" element={<PremiumPage />} />
            <Route path="/guides" element={<GuidesIndexPage />} />
            <Route path="/guides/:slug" element={<GuidePage />} />
            <Route path="/bm-crafter" element={<BmCrafterPage />} />
            <Route path="/crafting-calculator" element={<CraftingCalculatorPage />} />
            <Route path="/refining-calculator" element={<RefiningCalculatorPage />} />
            <Route path="/food-potion-crafter" element={<FoodPotionCrafterPage />} />
            <Route path="/city-crafter" element={<CityCrafterPage />} />
            <Route path="/focus-planner" element={<FocusPlannerPage />} />
            <Route path="/city-flipper" element={<CityFlipperPage />} />
            <Route path="/enchant-flipper" element={<EnchantFlipperPage />} />
            <Route path="/gold-tracker" element={<GoldTrackerPage />} />
            <Route path="/loot-split" element={<LootSplitPage />} />
            <Route path="/prices" element={<PriceCheckerPage />} />
            <Route path="/prices/:slug" element={<ItemPricePage />} />
            <Route path="/islands" element={islandsVisible() ? <IslandsPage /> : <Navigate to="/" replace />} />
            <Route path="/guild" element={<GuildStartPage />} />
            <Route path="/guild/battle/:region/:id" element={<BattlePage />} />
            <Route path="/guild/:region/:slug" element={<GuildPage />} />
            <Route path="/guild/:region/:slug/:tab" element={<GuildPage />} />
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
