import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { sanitizeAvatarUrl } from "@shared/account/avatarUrl";
import type { AuthService } from "@shared/auth/authService";
import { buildGuestProfile, enterGuest, exitGuest, isGuest } from "@shared/auth/guestMode";
import { useDataVersion } from "@shared/data/dataVersion";
import { ToolGuideLink } from "@shared/content/ToolGuideLink";
import { PHONE_QUERY, useMediaQuery } from "@shared/hooks/useMediaQuery";
import { useSessionState } from "@shared/hooks/useSessionState";
import { LiveModeSwitch } from "@shared/live/LiveModeSwitch";
import { useLiveMode } from "@shared/live/liveData";
import { FLIPPER_LOOKS, looksVisible, useLook } from "@shared/looks/looks";
import { premiumVisible } from "@shared/premium/visible";
import { parseRegion, type RegionId } from "@shared/region/regions";
import { RegionService } from "@shared/region/regionService";
import { crestPicture } from "@shared/theme/factions";
import { hasChosenFaction, markFactionChosen, useFactionTheme } from "@shared/theme/useFactionTheme";
import { useRailCity } from "@shared/theme/useRailCity";
import { formatUpdated } from "@shared/time/lastUpdated";
import { LastUpdatedBadge } from "@shared/time/LastUpdatedBadge";
import { BottomSheet } from "@shared/ui/BottomSheet";
import { CommunityTile } from "@shared/ui/CommunityTile";
import { exitGuestToLogin } from "@shared/ui/GuestSignInLink";
import { MobileNavBurger } from "@shared/ui/MobileNavBurger";
import { RegionButton } from "@shared/ui/RegionButton";
import { ToolSearch } from "@shared/ui/ToolSearch";
import { ToolTitle } from "@shared/ui/ToolTitle";
import { needsRegionChoice } from "@shared/region/regionChoice";
import { useSeo } from "../../shared/seo/useSeo";
import "./dashboard.css";
import "./flipper.css";
import { CityBoard, Crest, DealDetail, DealIcon, type BoardProps } from "./CityBoard";
import { AverageProfit, FlipperBar, type FilterText } from "./FlipperBar";
import { filterDeals, loadItems, loadToday, parseAmount, sortDeals, type City, type Deal, type Sort, type Today } from "./deals";
import { LEAST_PERCENT, liveDeals } from "./liveDeals";
import type { PackedItems } from "./pack";

// what most visits never open is loaded when it is opened
const AccountPanel = lazy(() => import("./AccountPanel").then((m) => ({ default: m.AccountPanel })));
const RegionPicker = lazy(() => import("@shared/ui/RegionPicker").then((m) => ({ default: m.RegionPicker })));
const RegionSwitchDialog = lazy(() => import("@shared/ui/RegionSwitchDialog").then((m) => ({ default: m.RegionSwitchDialog })));
// other looks of this tool, to compare (shared/looks/looks.ts): not for players yet
const LookBoard = lazy(() => import("./looks/LookBoard"));
const LookSwitch = lazy(() => import("@shared/looks/LookSwitch"));
const StylePicker = lazy(() => import("@shared/theme/StylePicker").then((m) => ({ default: m.StylePicker })));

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

function readStoredRegion(): Region | null {
  return parseRegion(localStorage.getItem("region"));
}

/** Whether this browser holds a sign-in, or comes back from one: only then the sign-in code is needed. */
function mayBeSignedIn(): boolean {
  try {
    return Object.keys(localStorage).some((key) => /^sb-.+-auth-token/.test(key)) || /[#&?](access_token|code|error_description)=/.test(location.hash + location.search);
  } catch {
    return false;
  }
}

/** Who is here, from this browser alone: the page is there at once, a sign-in is checked behind it. */
function firstUser(): UserState {
  if (!mayBeSignedIn()) enterGuest();
  const guest = buildGuestProfile();
  return { id: guest.id, email: null, avatar: sanitizeAvatarUrl(guest.avatar), region: readStoredRegion() };
}

const NO_DEALS: Deal[] = [];
const NO_FILTER: FilterText = { tiers: [], minPercent: "", maxCost: "", minSold: "" };

export function DashboardPage() {
  const TOAST_HIDE_MS = 4000;
  const TOAST_CLEAR_MS = 4500;
  const [authService, setAuthService] = useState<AuthService | null>(null);
  const [regionService, setRegionService] = useState<RegionService | null>(null);
  const [user, setUser] = useState<UserState>(firstUser);
  // Faction colours follow the account crest; the picker only asks once.
  useFactionTheme(user.avatar);
  const [showStylePicker, setShowStylePicker] = useState(() => !hasChosenFaction());
  // a sign-in is still being checked: a crest picked now would be lost to the account's own
  const [checking, setChecking] = useState(mayBeSignedIn);

  const [region, setRegion] = useState<Region>(() => readStoredRegion() ?? "us");
  const [look, setLook] = useLook("flipper", FLIPPER_LOOKS);
  // Every visit starts with all cities closed.
  const [city, setCity] = useState<City | null>(null);
  const [byCity, setByCity] = useState(true);
  const [sort, setSort] = useSessionState<Sort>("flip:sort", "silver");
  const [filters, setFilters] = useSessionState<FilterText>("flip:filter", NO_FILTER);
  const [searchTerm, setSearchTerm] = useSessionState("dash:searchTerm", "");
  const [today, setToday] = useState<(Today & { region: Region }) | null>(null);
  const [failed, setFailed] = useState(false);
  // A click opens a deal in its row; on a phone in a sheet, which keeps it while it slides away.
  const isPhone = useMediaQuery(PHONE_QUERY);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [sheetDeal, setSheetDeal] = useState<Deal | null>(null);
  const [showRegionModal, setShowRegionModal] = useState(false);
  const [showRegionSwitch, setShowRegionSwitch] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const [accountSeen, setAccountSeen] = useState(false);
  const closeAccount = useCallback(() => setShowAccount(false), []);
  const [toastText, setToastText] = useState("");
  const [toastVisible, setToastVisible] = useState(false);
  const accountBtnRef = useRef<HTMLButtonElement>(null);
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
    const regionSync = new RegionService("us");
    setRegionService(regionSync);
    return () => regionSync.destroy();
  }, []);

  // The sign-in code is large and only for those who have an account here.
  useEffect(() => {
    const cfg = window.env;
    if (!mayBeSignedIn() || !cfg?.SUPABASE_URL || !cfg?.SUPABASE_ANON_KEY) {
      enterGuest();
      setChecking(false);
      if (needsRegionChoice(null)) setShowRegionModal(true);
      return;
    }
    const config = { supabaseUrl: cfg.SUPABASE_URL, supabaseAnonKey: cfg.SUPABASE_ANON_KEY };
    let here = true;
    import("@shared/auth/authService").then(({ createAuthService }) => here && setAuthService(createAuthService(config))).catch(() => here && setChecking(false));
    return () => { here = false; };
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
    })().finally(() => setChecking(false));
  }, [authService, regionService]);

  useEffect(() => {
    const applyAvatar = (raw: string) => {
      const safe = sanitizeAvatarUrl(raw);
      localStorage.setItem("avatar", safe);
      setUser((prev) => ({ ...prev, avatar: safe }));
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

  // newer deals while the page is open: they replace the old ones, a failed try leaves those
  const version = useDataVersion(`/data/flipper-${region}.json`);
  const loadedRegion = useRef<string | null>(null);
  useEffect(() => {
    let current = true;
    setFailed(false);
    loadToday(region)
      .then((loaded) => {
        if (!current) return;
        loadedRegion.current = region;
        setToday({ ...loaded, region });
      })
      .catch(() => {
        if (!current || loadedRegion.current === region) return;
        loadedRegion.current = null;
        setToday(null);
        setFailed(true);
        showToast("Loading failed. Please try again.");
      });
    return () => { current = false; };
  }, [region, version, showToast]);
  const loading = !failed && today?.region !== region;
  const daily = today?.deals ?? NO_DEALS;

  // premium: the same deals on live prices; daily until the snapshot and the items' names are there
  const live = useLiveMode("flipper", region);
  const [items, setItems] = useState<PackedItems | null>(null);
  const wantsLive = live.active !== "daily";
  const named = Boolean(items && Object.keys(items).length);
  useEffect(() => {
    if (!wantsLive || named) return;
    let here = true;
    // without the names there are live prices only for the items of the daily list; the next snapshot tries again
    loadItems().catch((): PackedItems => ({})).then((loaded) => here && setItems(loaded));
    return () => { here = false; };
  }, [wantsLive, named, live.snap]);
  const deals = useMemo(() => {
    if (!live.snap || live.active === "daily" || !items || live.snap.region !== region) return daily;
    // while another server loads, the old one's daily prices must not fill the gaps
    return liveDeals(today?.region === region ? daily : NO_DEALS, items, live.snap, live.active);
  }, [daily, today, region, items, live.snap, live.active]);
  const showsLive = deals !== daily;

  const passing = useMemo(
    () => ({
      tiers: filters.tiers,
      minPercent: Math.max(0, parseAmount(filters.minPercent) ?? (showsLive ? LEAST_PERCENT : 0)),
      maxCost: parseAmount(filters.maxCost) || null,
      minSold: Math.max(0, parseAmount(filters.minSold) ?? 0)
    }),
    [filters, showsLive]
  );
  const suggestions = useMemo(
    () => [...new Set(filterDeals(deals, { ...passing, search: "" }).map((deal) => deal.name))].sort((a, b) => a.localeCompare(b)),
    [deals, passing]
  );
  const shown = useMemo(() => sortDeals(filterDeals(deals, { ...passing, search: searchTerm }), sort), [deals, passing, searchTerm, sort]);
  const filtered = Boolean(searchTerm.trim()) || (Object.keys(NO_FILTER) as (keyof FilterText)[]).some((key) => filters[key].length > 0);
  const resetFilters = () => {
    setFilters(NO_FILTER);
    setSearchTerm("");
  };

  const openCity = byCity ? city : null;
  // the open city colours the ground of the whole page (flipper.css) and the rail
  useRailCity(openCity);

  // its prices as they are now
  const sheet = useMemo(() => sheetDeal && (deals.find((deal) => deal.key === sheetDeal.key) ?? sheetDeal), [deals, sheetDeal]);
  function onDeal(deal: Deal | null) {
    setOpenKey(deal?.key ?? null);
    if (deal) setSheetDeal(deal);
  }

  const pricesAt = (showsLive && live.snap?.pricesAt) || today?.at || null;
  const stamp = useMemo(() => formatUpdated(pricesAt), [pricesAt]);

  const board: BoardProps = {
    deals: shown,
    byCity,
    city: openCity,
    onCity: setCity,
    sort,
    region,
    span: today?.span ?? "14d",
    phone: isPhone,
    loading,
    choice: JSON.stringify([region, sort, filters, searchTerm, live.active]),
    openKey,
    onOpen: onDeal,
    onToast: showToast,
    empty: loading ? null : filtered ? (
      <>
        <p>{shown.length ? "No deal here, but in other cities." : "No deal matches your filters."}</p>
        <button type="button" onClick={resetFilters}>Reset filters</button>
      </>
    ) : (
      <p>{failed && !showsLive ? "The deals did not load. Please reload the page." : showsLive ? "No live deals right now." : "No deals today."}</p>
    )
  };

  async function onRegionConfirm(next: Region) {
    setShowRegionModal(false);
    regionService?.setRegion(next);
    await authService?.updateUserMetadata({ region: next }).catch(() => undefined);
    setUser((prev) => ({ ...prev, region: next }));
  }

  async function onAvatarChange(next: string) {
    const normalized = sanitizeAvatarUrl(next);
    if (!isGuest()) await authService?.updateUserMetadata({ avatar: normalized }).catch(() => undefined);
    localStorage.setItem("avatar", normalized);
    profileChannelRef.current?.postMessage({ type: "avatar", value: normalized });
    setUser((prev) => ({ ...prev, avatar: normalized }));
    showToast("Avatar updated");
  }

  async function onLogout() {
    if (isGuest()) {
      exitGuestToLogin();
      return;
    }
    if (!authService) return;
    await authService.signOut().catch(() => undefined);
    setShowAccount(false);
    showToast("Logged out");
    window.location.href = "/login?next=%2Fdashboard";
  }

  async function onRegionSave(next: Region) {
    regionService?.setRegion(next);
    setUser((prev) => ({ ...prev, region: next }));
    if (!authService || isGuest()) return;
    await authService.updateUserMetadata({ region: next }).catch(() => undefined);
  }

  return (
    <div className="dashboard dash-page">
      <div className="static-bg" />
      <div className="fl-glow" />
      {toastText ? <div id="toast" className={`toast ${toastVisible ? "visible" : ""}`}>{toastText}</div> : null}
      <Suspense fallback={null}>
        {showRegionModal ? <RegionPicker onPick={(next) => void onRegionConfirm(next)} /> : null}
        {showRegionSwitch ? (
          <RegionSwitchDialog
            open
            region={region}
            onCancel={() => setShowRegionSwitch(false)}
            onPick={(next) => {
              setShowRegionSwitch(false);
              void onRegionSave(next);
            }}
          />
        ) : null}
      </Suspense>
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
              <button ref={accountBtnRef} type="button" className="account-btn" aria-label="Account" onClick={() => { setAccountSeen(true); setShowAccount(true); }}>
                <img src={crestPicture(user.avatar)} alt="avatar" width={38} height={38} />
              </button>
            </div>
          </div>
        </div>
      </header>
      {accountSeen ? (
        <Suspense fallback={null}>
          <AccountPanel
            open={showAccount}
            onClose={closeAccount}
            opener={accountBtnRef}
            user={user}
            region={region}
            client={authService?.client ?? null}
            onAvatar={(next) => void onAvatarChange(next)}
            onRegion={(next) => void onRegionSave(next)}
            onLogout={() => void onLogout()}
          />
        </Suspense>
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
          count={shown.length}
          phone={isPhone}
          live={premiumVisible() ? <LiveModeSwitch mode={live.mode} setMode={live.setMode} status={live.status} /> : null}
        >
          <AverageProfit region={region} city={openCity} month={today?.days ?? null} deals={shown} phone={isPhone} />
        </FlipperBar>
        {look === "classic" ? (
          <CityBoard {...board} />
        ) : (
          <Suspense fallback={null}>
            <LookBoard look={look} {...board} every={deals} onView={setByCity} onSort={setSort} />
          </Suspense>
        )}
        {looksVisible() ? (
          <Suspense fallback={null}>
            <LookSwitch look={look} onLook={setLook} choice={FLIPPER_LOOKS} />
          </Suspense>
        ) : null}
        <CommunityTile />

        {showStylePicker && !showRegionModal && !checking ? (
          <Suspense fallback={null}>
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
          </Suspense>
        ) : null}
      </main>

      <ToolGuideLink slug="dashboard" authService={authService} />

      {isPhone && sheet && look === "classic" ? (
        <BottomSheet open={openKey !== null} onClose={() => setOpenKey(null)} label={sheet.name} accent="#d7dde5">
          <div className="fl-sheet">
            <DealIcon deal={sheet} size={72} eager />
            <span>
              <strong>{sheet.name} <em data-enchant={sheet.enchant}>{sheet.level}</em></strong>
              <small><Crest city={sheet.city} />{sheet.city}</small>
            </span>
          </div>
          <DealDetail deal={sheet} region={region} span={today?.span ?? "14d"} onToast={showToast} />
        </BottomSheet>
      ) : null}
    </div>
  );
}
