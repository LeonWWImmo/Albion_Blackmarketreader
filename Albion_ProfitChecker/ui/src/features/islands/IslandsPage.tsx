// Islands: plan a player's islands in 3D, with today's prices. React only holds the frame (header,
// account, server); the tool itself is plain JavaScript that fills one element (index.js).
import { useEffect, useRef, useState } from "react";
import { assetUrl } from "@shared/assets/assets";
import { useToolAccount } from "@shared/account/useToolAccount";
import { parseRegion } from "@shared/region/regions";
import { useRegion } from "@shared/region/useRegion";
import { useSeo } from "@shared/seo/useSeo";
import { MobileNavBurger, ToolTitle } from "../../shared";
import { freshToken, useAccessToken } from "../guild/useAccessToken";
import { openIslands, type IslandsHandle } from "./index";
import "../bm-crafter/ui/bmCrafter.css";
import "./islands.css";

/** The account id inside a Supabase access token. */
function userIdOf(token: string): string {
  const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
  return JSON.parse(atob(payload)).sub;
}

export function IslandsPage() {
  const [region, setRegion] = useRegion();
  const { meta, layers } = useToolAccount("/islands", null, region, setRegion);
  const { token, ready } = useAccessToken();
  const root = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [islands, setIslands] = useState<IslandsHandle | null>(null);
  // a link to a regear names the server it lies on
  const [asked, setAsked] = useState(() => parseRegion(new URLSearchParams(window.location.search).get("server")));

  useSeo({
    title: "Albion Online Island Planner: Farm, Animal and Laborer Profit in 3D | Blackmarket Reader",
    description: "Plan your Albion Online islands in 3D: what every field, pasture, kennel and house earns a day at today's prices, chests, harvest timers and a guild island for regears.",
    canonical: "https://blackmarketreader.com/islands",
    noindex: true
  });

  useEffect(() => {
    document.body.classList.add("islands-body");
    document.body.classList.remove("landing-body", "dashboard-body", "bm-crafter");
    return () => document.body.classList.remove("islands-body");
  }, []);

  useEffect(() => {
    if (!asked) return;
    setRegion(asked);
    if (asked === region) setAsked(null);
  }, [asked, region, setRegion]);

  const waiting = asked !== null && asked !== region;
  useEffect(() => {
    if (!root.current || !bar.current || waiting) return;
    const handle = openIslands(root.current, bar.current, region, setRegion);
    setIslands(handle);
    return () => {
      setIslands(null);
      handle.close();
    };
  }, [region, waiting, setRegion]);

  useEffect(() => {
    if (islands && ready) void islands.setUser(token ? { id: userIdOf(token), token: () => freshToken(token) } : null);
  }, [islands, token, ready]);

  return (
    <div className="isl-page">
      {layers}
      <header className="bm-header">
        <MobileNavBurger />
        <div className="bm-header-row">
          <div className="bm-brand">
            <div className="bm-brand-home">
              <div className="bm-logo" aria-hidden="true">
                <img src={assetUrl("picture/testo ohne background.png")} alt="" />
              </div>
              <h1>Blackmarket Reader</h1>
            </div>
            <ToolTitle />
          </div>
          <div ref={bar} className="isl-bar" />
          {meta}
        </div>
      </header>
      <main ref={root} id="islands" />
    </div>
  );
}
