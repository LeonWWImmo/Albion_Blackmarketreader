import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { parseRegion, type RegionId } from "@shared/region/regions";
import { createAuthService, RegionService, assetUrl, MobileNavBurger, useSessionState, isGuest, buildGuestProfile, enterGuest, exitGuest, GuestSignInLink, exitGuestToLogin, CommunityTile, useFactionTheme, hasChosenFaction, markFactionChosen, StylePicker, BottomSheet, useMediaQuery, PHONE_QUERY, RegionPicker, needsRegionChoice, useFestivities } from "@shared/index";
import type { AuthService } from "@shared/index";
import { formatUpdated } from "@shared/time/lastUpdated";
import { useSeo } from "../../shared/seo/useSeo";
import "./dashboard.css";
import "./flipper.css";
import { CityBoard, Crest, DealDetail, DealIcon } from "./CityBoard";
import { AverageProfit, FlipperBar, type FilterText } from "./FlipperBar";
import { filterDeals, loadDeals, parseAmount, profitDays, sortDeals, type City, type Deal, type History, type Range, type Sort } from "./deals";
import { ToolGuideLink } from "@shared/content/ToolGuideLink";
import { RegionSwitch } from "@shared/ui/RegionSwitch";
import { sanitizeAvatarUrl } from "@shared/account/avatarUrl";
import { PriceCoverage } from "@shared/account/PriceCoverage";
import { PremiumSection } from "@shared/premium/PremiumSection";
import { RegionButton } from "@shared/ui/RegionButton";
import { RegionSwitchDialog } from "@shared/ui/RegionSwitchDialog";
import { ToolSearch } from "@shared/ui/ToolSearch";
import { ToolTitle } from "@shared/ui/ToolTitle";
import { LastUpdatedBadge } from "@shared/time/LastUpdatedBadge";
import { AccountSecurity } from "@shared/account/AccountSecurity";

type Region = RegionId;

type UserState = {
  id: string;
  email: string | null;
  avatar: string;
  region: Region | null;
};

declare global {
  interface Window {
    env?: {
      SUPABASE_URL?: string;
      SUPABASE_ANON_KEY?: string;
    };
  }
}

const allowedAvatars = [
  "/picture/accountsymbol.png",
  "/picture/Bridgewatch.png",
  "/picture/Carleon.png",
  "/picture/Martlockwappen.png",
  "/picture/Lymhurstwappen.png",
  "/picture/Thefortwappen.png",
  "/picture/Fortsterlingwappen.png"
];

function readStoredRegion(): Region | null {
  return parseRegion(localStorage.getItem("region"));
}

async function loadHistory(): Promise<History | null> {
  try {
    const response = await fetch("/avg-profit-history.json");
    return response.ok ? ((await response.json()) as History) : null;
  } catch {
    return null;
  }
}

const NO_FILTER: FilterText = { tier: "ALL", minPercent: "", maxCost: "", minSold: "" };

export function DashboardPage() {
  const TOAST_HIDE_MS = 4000;
  const TOAST_CLEAR_MS = 4500;
  const [authService, setAuthService] = useState<AuthService | null>(null);
  const [regionService, setRegionService] = useState<RegionService | null>(null);
  const [user, setUser] = useState<UserState | null>(null);
  // Faction colours follow the account crest; the picker only asks once.
  useFactionTheme(user?.avatar ?? null);
  const [showStylePicker, setShowStylePicker] = useState(false);
  useEffect(() => {
    if (user && !hasChosenFaction()) setShowStylePicker(true);
  }, [user]);

  const [region, setRegion] = useState<Region>("us");
  const [dataUpdatedIso, setDataUpdatedIso] = useState<string | null>(null);
  const [city, setCity] = useSessionState<City | null>("flip:city", null);
  const [byCity, setByCity] = useSessionState("flip:byCity", true);
  const [sort, setSort] = useSessionState<Sort>("flip:sort", "silver");
  const [filters, setFilters] = useSessionState<FilterText>("flip:filters", NO_FILTER);
  const [searchTerm, setSearchTerm] = useSessionState("dash:searchTerm", "");
  const [range, setRange] = useSessionState<Range>("flip:range", "1M");
  const [loading, setLoading] = useState(true);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [history, setHistory] = useState<History | null>(null);
  // A click opens a deal in its row; on a phone in a sheet, which keeps it while it slides away.
  const isPhone = useMediaQuery(PHONE_QUERY);
  const festivities = useFestivities(region);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [sheetDeal, setSheetDeal] = useState<Deal | null>(null);
  const [showRegionModal, setShowRegionModal] = useState(false);
  const [showRegionSwitch, setShowRegionSwitch] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const [toastText, setToastText] = useState("");
  const [toastVisible, setToastVisible] = useState(false);
  const accountPanelRef = useRef<HTMLDivElement | null>(null);
  const accountBtnRef = useRef<HTMLButtonElement | null>(null);
  const profileChannelRef = useRef<BroadcastChannel | null>(null);
  const toastHideTimerRef = useRef<number | null>(null);
  const toastClearTimerRef = useRef<number | null>(null);
  useSeo({
    title: "Blackmarket Flipper | Albion Online Black Market Deals",
    description:
      "Blackmarket Flipper, a free Albion Online community tool: Black Market profit scans, city filters, tiers, and fast deal discovery, synced once per day.",
    keywords:
      "Blackmarket Reader, Albion Online Tool, Albion Black Market Dashboard, Albion Blackmarket, Market Reader",
    canonical: "https://blackmarketreader.com/dashboard",
    ogTitle: "Blackmarket Flipper | Albion Online Black Market Deals",
    ogDescription:
      "Albion Black Market data with city comparison, tier filters, and profit tracking in the Blackmarket Reader dashboard. Synced once per day.",
    ogUrl: "https://blackmarketreader.com/dashboard",
    ogImage: "https://blackmarketreader.com/picture/Profit-Dashboard.png",
    twitterTitle: "Blackmarket Flipper | Albion Online Black Market Deals",
    twitterDescription:
      "Albion Black Market data with city comparison, tier filters, and profit tracking in the Blackmarket Reader dashboard. Synced once per day.",
    twitterImage: "https://blackmarketreader.com/picture/Profit-Dashboard.png",
    structuredData: {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: "Blackmarket Flipper",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      url: "https://blackmarketreader.com/dashboard",
      description:
        "Albion Online Black Market dashboard with city comparison, deal filtering, and profit tracking.",
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "USD"
      }
    }
  });

  const showToast = useCallback((message: string) => {
    if (!message) return;
    if (toastHideTimerRef.current) window.clearTimeout(toastHideTimerRef.current);
    if (toastClearTimerRef.current) window.clearTimeout(toastClearTimerRef.current);
    setToastText(message);
    setToastVisible(true);
    toastHideTimerRef.current = window.setTimeout(() => setToastVisible(false), TOAST_HIDE_MS);
    toastClearTimerRef.current = window.setTimeout(() => setToastText(""), TOAST_CLEAR_MS);
  }, [TOAST_CLEAR_MS, TOAST_HIDE_MS]);

  useEffect(() => {
    document.body.classList.add("dashboard-body");
    document.body.classList.remove("landing-body", "login-body");
    return () => {
      document.body.classList.remove("dashboard-body");
      if (toastHideTimerRef.current) window.clearTimeout(toastHideTimerRef.current);
      if (toastClearTimerRef.current) window.clearTimeout(toastClearTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (showAccount) {
      document.body.classList.add("panel-open");
    } else {
      document.body.classList.remove("panel-open");
    }
    return () => {
      document.body.classList.remove("panel-open");
    };
  }, [showAccount]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setShowAccount(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (!showAccount) return;
      const target = event.target as Node | null;
      if (!target) return;
      if (accountPanelRef.current?.contains(target)) return;
      if (accountBtnRef.current?.contains(target)) return;
      setShowAccount(false);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [showAccount]);

  useEffect(() => {
    const cfg = window.env;
    if (!cfg?.SUPABASE_URL || !cfg?.SUPABASE_ANON_KEY) return;
    const auth = createAuthService({ supabaseUrl: cfg.SUPABASE_URL, supabaseAnonKey: cfg.SUPABASE_ANON_KEY });
    const regionSync = new RegionService("us");
    setAuthService(auth);
    setRegionService(regionSync);
    return () => regionSync.destroy();
  }, []);

  useEffect(() => {
    if (!regionService) return;
    return regionService.subscribe((next) => setRegion(next));
  }, [regionService]);

  useEffect(() => {
    if (!authService) return;
    (async () => {
      const session = await authService.getSession().catch(() => null);
      if (!session) {
        // No session: open the tool as a guest instead of redirecting to /login, so a
        // first-time visitor sees the same working page a crawler does.
        enterGuest();
        const guest = buildGuestProfile();
        const storedRegion = readStoredRegion();
        const guestRegion = (storedRegion || guest.region || "us") as Region;
        setUser({
          id: guest.id,
          email: guest.email,
          avatar: sanitizeAvatarUrl(guest.avatar || localStorage.getItem("avatar")),
          region: guestRegion
        });
        if (needsRegionChoice(null)) {
          setShowRegionModal(true);
        }
        regionService?.setRegion(guestRegion, { broadcast: false });
        return;
      }
      exitGuest(); // real session supersedes any stale guest flag (prevents guest UI while logged in)
      const profile = await authService.getUserProfile().catch(() => {
        const user = session.user;
        if (!user) return null;
        const meta = (user.user_metadata || {}) as Record<string, unknown>;
        const region = parseRegion(meta.region);
        return {
          id: user.id,
          email: user.email || null,
          emailConfirmed: Boolean(user.email_confirmed_at),
          avatar: typeof meta.avatar === "string" ? meta.avatar : null,
          region
        };
      });
      if (!profile?.emailConfirmed) {
        await authService.signOut().catch(() => undefined);
        const next = encodeURIComponent(window.location.pathname || "/dashboard");
        window.location.href = `/login?next=${next}`;
        return;
      }
      const storedRegion = readStoredRegion();
      const regionFromMeta = (storedRegion || (profile.region as Region | null) || "us") as Region;
      setUser({
        id: profile.id,
        email: profile.email,
        avatar: sanitizeAvatarUrl(profile.avatar || localStorage.getItem("avatar")),
        region: regionFromMeta
      });
      if (needsRegionChoice(profile.region)) {
        setShowRegionModal(true);
      }
      regionService?.setRegion(regionFromMeta, { broadcast: false });
      if (storedRegion && storedRegion !== profile.region) {
        await authService.updateUserMetadata({ region: storedRegion }).catch(() => undefined);
      }
    })();
  }, [authService, regionService]);

  useEffect(() => {
    const applyAvatar = (raw: string) => {
      const safe = sanitizeAvatarUrl(raw);
      localStorage.setItem("avatar", safe);
      setUser((prev) => (prev ? { ...prev, avatar: safe } : prev));
    };

    const onStorage = (event: StorageEvent) => {
      if (event.key !== "avatar" || !event.newValue) return;
      applyAvatar(event.newValue);
    };

    if ("BroadcastChannel" in window) {
      profileChannelRef.current = new BroadcastChannel("rk-profile-sync");
      profileChannelRef.current.onmessage = (event: MessageEvent<{ type?: string; value?: string }>) => {
        if (event.data?.type !== "avatar" || !event.data.value) return;
        applyAvatar(event.data.value);
      };
    }

    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("storage", onStorage);
      profileChannelRef.current?.close();
      profileChannelRef.current = null;
    };
  }, []);

  const signedIn = Boolean(user);
  useEffect(() => {
    if (!signedIn) return;
    let current = true;
    setLoading(true);
    loadDeals(region)
      .then((loaded) => current && setDeals(loaded))
      .catch(() => {
        if (!current) return;
        setDeals([]);
        showToast("Loading failed. Please try again.");
      })
      .finally(() => current && setLoading(false));
    return () => { current = false; };
  }, [signedIn, region, showToast]);
  useEffect(() => {
    void loadHistory().then(setHistory);
  }, []);

  const passing = useMemo(
    () => ({
      tier: filters.tier,
      minPercent: Math.max(0, parseAmount(filters.minPercent) ?? 0),
      maxCost: parseAmount(filters.maxCost) || null,
      minSold: Math.max(0, parseAmount(filters.minSold) ?? 0)
    }),
    [filters]
  );
  const suggestions = useMemo(
    () => [...new Set(filterDeals(deals, { ...passing, search: "" }).map((deal) => deal.name))].sort((a, b) => a.localeCompare(b)),
    [deals, passing]
  );
  const shown = useMemo(() => sortDeals(filterDeals(deals, { ...passing, search: searchTerm }), sort), [deals, passing, searchTerm, sort]);
  const filtered = Boolean(searchTerm.trim()) || (Object.keys(NO_FILTER) as (keyof FilterText)[]).some((key) => filters[key] !== NO_FILTER[key]);
  const resetFilters = () => {
    setFilters(NO_FILTER);
    setSearchTerm("");
  };

  // The first visit opens the city with the best deal.
  const topCity = shown[0]?.city as City | undefined;
  useEffect(() => {
    if (!city && topCity) setCity(topCity);
  }, [city, topCity, setCity]);
  const openCity = byCity ? city ?? topCity ?? "Lymhurst" : null;
  const days = useMemo(() => profitDays(history, region, openCity, range), [history, region, openCity, range]);

  function onDeal(deal: Deal | null) {
    setOpenKey(deal?.key ?? null);
    if (deal) setSheetDeal(deal);
  }

  // Real merge-workflow timestamp for the active region (bm-crafter-{region}.json generatedAt).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/data/bm-crafter-${region}.json`);
        const payload = res.ok ? await res.json() : null;
        if (cancelled) return;
        setDataUpdatedIso(payload && typeof payload.generatedAt === "string" ? payload.generatedAt : null);
      } catch {
        if (!cancelled) setDataUpdatedIso(null);
      }
    })();
    return () => { cancelled = true; };
  }, [region]);

  const stamp = useMemo(() => formatUpdated(dataUpdatedIso), [dataUpdatedIso]);

  async function onRegionConfirm(next: Region) {
    if (!authService) return;
    regionService?.setRegion(next);
    await authService.updateUserMetadata({ region: next }).catch(() => undefined);
    setUser((prev) => (prev ? { ...prev, region: next } : prev));
    setShowRegionModal(false);
  }

  async function onAvatarChange(next: string) {
    if (!authService || !user) return;
    const normalized = sanitizeAvatarUrl(next);
    await authService.updateUserMetadata({ avatar: normalized }).catch(() => undefined);
    localStorage.setItem("avatar", normalized);
    profileChannelRef.current?.postMessage({ type: "avatar", value: normalized });
    setUser({ ...user, avatar: normalized });
    showToast("Avatar updated");
  }

  async function onLogout() {
    if (isGuest()) {
      exitGuestToLogin();
      return;
    }
    if (!authService) return;
    await authService.signOut().catch(() => undefined);
    setUser(null);
    setShowAccount(false);
    showToast("Logged out");
    window.location.href = "/login?next=%2Fdashboard";
  }


  async function onRegionSave(next: Region) {
    regionService?.setRegion(next);
    setUser((prev) => (prev ? { ...prev, region: next } : prev));
    if (!authService) return;
    await authService.updateUserMetadata({ region: next }).catch(() => undefined);
  }

  if (!user) {
    return (
      <div className="dashboard dash-page">
        <div className="static-bg" />
        <div className="loading-overlay" style={{ display: "flex" }}>
          <div className="loading-spinner" />
          <div className="loading-text">Checking session...</div>
        </div>
      </div>
    );
  }

  return (
    <div className="dashboard dash-page">
      <div className="static-bg" />
      {toastText ? <div id="toast" className={`toast ${toastVisible ? "visible" : ""}`}>{toastText}</div> : null}
      <div className="loading-overlay" style={{ display: loading ? "flex" : "none" }}>
        <div className="loading-spinner" />
        <div className="loading-text">Loading data...</div>
      </div>
      {showRegionModal ? <RegionPicker onPick={(next) => void onRegionConfirm(next)} /> : null}
      <RegionSwitchDialog
        open={showRegionSwitch}
        region={region}
        onCancel={() => setShowRegionSwitch(false)}
        onPick={(next) => {
          setShowRegionSwitch(false);
          void onRegionSave(next);
        }}
      />
      <header className="bm-header">
        <MobileNavBurger accent="var(--fx-accent)" />
        <div className="bm-header-row">
          <div className="bm-brand">
            <div className="bm-brand-home">Blackmarket Reader</div>
            <ToolTitle />
          </div>
          <ToolSearch placeholder="Search markets" value={searchTerm} onChange={setSearchTerm} suggestions={suggestions} />
          <div className="bm-meta">
            <LastUpdatedBadge stamp={stamp} />
            <RegionButton region={region} onClick={() => setShowRegionSwitch(true)} />
            <div className="account-wrap">
              <button ref={accountBtnRef} type="button" className="account-btn" aria-label="Account" onClick={() => setShowAccount(true)}>
                <img src={user?.avatar || assetUrl("picture/accountsymbol.png")} alt="avatar" />
              </button>
            </div>
          </div>
        </div>
      </header>
      {user ? (
        <section
          ref={accountPanelRef}
          className={`account-panel ${showAccount ? "open" : ""}`}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="account-header">
            <div className="avatar-ring">
              <img className="avatar-big" src={user.avatar} alt="avatar" />
              <span className="status-dot" aria-hidden="true"></span>
            </div>
            <div className="user-info">
              {isGuest() ? (
                <GuestSignInLink />
              ) : (
                <>
                  <span className="email">{user.email || "-"}</span>
                  <span className="status">Logged in</span>
                  <div className="badge-row">
                    <span className="badge-chip">Active</span>
                    <span className="badge-chip muted">Secure</span>
                  </div>
                </>
              )}
            </div>
            <button className="close-btn" aria-label="Close" onClick={() => setShowAccount(false)}>X</button>
          </div>

          <div className="panel-section">
            <h4>Select profile avatar</h4>
            <div className="avatar-grid">
              {allowedAvatars.filter((src) => !src.includes("accountsymbol")).map((src) => (
                <img
                  key={src}
                  src={assetUrl(src.replace(/^\//, ""))}
                  data-avatar={src}
                  alt=""
                  onClick={() => onAvatarChange(src)}
                />
              ))}
            </div>
          </div>

          <div className="panel-section">
            <h4>Data region</h4>
            <RegionSwitch value={region} onChange={(next) => void onRegionSave(next)} />
          </div>

          <div className="panel-section">
          <h4>Guides</h4>
          <a className="panel-guides-link" href="/guides">
            Albion Online guides
            <span aria-hidden="true"> &rsaquo;</span>
          </a>
        </div>

        <PriceCoverage region={region} open={showAccount} />
        <PremiumSection open={showAccount} />

        <div className="account-actions">
            {!isGuest() && (
              <AccountSecurity client={authService?.client ?? null} email={user?.email ?? null} />
            )}
            <button className="btn danger" onClick={onLogout}>{isGuest() ? "Exit guest mode" : "Logout"}</button>
          </div>

          <div className="account-help">
            <span>Need help?</span>
            <a href="https://discord.gg/HF2Ctg73m5" target="_blank" rel="noopener noreferrer">Join Discord</a>
            <a href="mailto:blackmarketreader@gmail.com">blackmarketreader@gmail.com</a>
          </div>
        </section>
      ) : null}

      <main className="fl">
        <h1 className="fl-hidden">Blackmarket Flipper: today&rsquo;s Black Market deals in Albion Online</h1>
        <FlipperBar
          byCity={byCity}
          onView={setByCity}
          sort={sort}
          onSort={setSort}
          filters={filters}
          onFilters={(change) => setFilters((now) => ({ ...now, ...change }))}
          onReset={filtered ? resetFilters : null}
        >
          <AverageProfit where={openCity ?? "all cities"} days={days} range={range} onRange={setRange} deals={shown} festivities={festivities} phone={isPhone} />
        </FlipperBar>
        <CityBoard
          deals={shown}
          city={openCity}
          onCity={setCity}
          sort={sort}
          region={region}
          phone={isPhone}
          openKey={openKey}
          onOpen={onDeal}
          onToast={showToast}
          empty={
            loading ? null : filtered ? (
              <>
                <p>{shown.length ? "No deal here, but in other cities." : "No deal matches your filters."}</p>
                <button type="button" onClick={resetFilters}>Reset filters</button>
              </>
            ) : (
              <p>No deals today.</p>
            )
          }
        />

        {showStylePicker && !showRegionModal ? (
          <StylePicker
            onPick={(faction) => {
              markFactionChosen();
              setShowStylePicker(false);
              void onAvatarChange(faction.crest);
            }}
            onSkip={() => {
              markFactionChosen();
              setShowStylePicker(false);
            }}
          />
        ) : null}
      </main>
      <CommunityTile />

      <ToolGuideLink slug="dashboard" authService={authService} />

      {isPhone && sheetDeal ? (
        <BottomSheet open={openKey !== null} onClose={() => setOpenKey(null)} label={sheetDeal.name} accent="#d7dde5">
          <div className="fl-sheet">
            <DealIcon deal={sheetDeal} size={217} eager />
            <span>
              <strong>{sheetDeal.name} <em data-enchant={sheetDeal.enchant}>{sheetDeal.level}</em></strong>
              <small><Crest city={sheetDeal.city} />{sheetDeal.city}</small>
            </span>
          </div>
          <DealDetail deal={sheetDeal} region={region} onToast={showToast} />
        </BottomSheet>
      ) : null}
    </div>
  );
}
