// City Flipper (premium, hidden until the launch): the live market on its own page, city to city
// and into the Black Market from the 30-minute snapshot (live/LiveMarket.tsx). The free daily
// Black Market deals stay on the dashboard (the Blackmarket Flipper).
import { useEffect } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { assetUrl } from "@shared/assets/assets";
import { useToolAccount } from "@shared/account/useToolAccount";
import { baseName } from "@shared/albion/itemNames";
import { PREMIUM_OPEN, premiumVisible } from "@shared/premium/premium";
import { useRegion } from "@shared/region/useRegion";
import { useSeo } from "@shared/seo/useSeo";
import { MobileNavBurger, ToolNav } from "../../shared";
import { LiveMarket } from "./live/LiveMarket";
import "../bm-crafter/ui/bmCrafter.css";
import "../city-crafter/cityCrafter.css";

export function CityFlipperPage() {
  const visible = premiumVisible();
  const { pathname } = useLocation();
  const [region, setRegion] = useRegion();
  const { meta, layers } = useToolAccount(pathname, null, region, setRegion);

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

  if (!visible) return <Navigate to="/" replace />;

  return (
    <div className="cc-root">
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
        <LiveMarket region={region} nameOf={baseName} />
      </main>
      {layers}
    </div>
  );
}
