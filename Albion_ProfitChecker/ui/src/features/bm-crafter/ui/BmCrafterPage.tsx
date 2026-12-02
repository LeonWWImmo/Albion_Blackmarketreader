import { useCallback, useEffect, useMemo, useRef, useState, type UIEvent } from "react";
import { useNavigate } from "react-router-dom";
import { assetUrl, onItemIconError } from "@shared/assets/assets";
import { formatUpdated } from "@shared/time/lastUpdated";
import { LastUpdatedBadge } from "@shared/time/LastUpdatedBadge";
import { premiumVisible } from "@shared/premium/premium";
import { useLiveMode } from "@shared/live/liveData";
import { LiveModeSwitch } from "@shared/live/LiveModeSwitch";
import { withLivePrices } from "../data/liveBundle";
import { createAuthService, type AuthService } from "@shared/auth/authService";
import { isGuest, buildGuestProfile, enterGuest, exitGuest } from "@shared/auth/guestMode";
import { RegionService } from "@shared/region/regionService";
import { useSeo } from "../../../shared/seo/useSeo";
import { SeoHeading } from "../../../shared/seo/SeoHeading";
import { JournalControls, MobileNavBurger, ToolNav, ResponsiveFilters, useJournals, GuestSignInLink, exitGuestToLogin, CommunityTile, useFactionTheme, hasChosenFaction, markFactionChosen, StylePicker, RegionPicker, needsRegionChoice, BottomSheet, useMediaQuery, PHONE_QUERY, useFestivities, DailyBonusInfo, DailyBonusTag } from "../../../shared";
import {
  buildArtefactId,
  buildMaterialId,
  normalizeItemId,
  parseEnchant,
  parseTier,
  type MarketRegion
} from "../domain";
import { useBmCrafterData, useBmCrafterState } from "../hooks";
import { CrafterInsight } from "./CrafterInsight";
import { formatNumber, formatPct, isSuspectPrice, tierLabel } from "./format";
import "./bmCrafter.css";
import { ToolGuideLink } from "@shared/content/ToolGuideLink";
import { RegionSwitch } from "@shared/ui/RegionSwitch";
import { sanitizeAvatarUrl } from "@shared/account/avatarUrl";
import { PriceCoverage } from "@shared/account/PriceCoverage";
import { PremiumSection } from "@shared/premium/PremiumSection";
import { AccountSecurity } from "@shared/account/AccountSecurity";
import { InfoTip } from "@shared/ui/InfoTip";

function useRegion(): [MarketRegion, (next: MarketRegion) => void] {
  const [service] = useState(() => new RegionService("eu"));
  const [region, setRegion] = useState<MarketRegion>(service.getRegion());

  useEffect(() => {
    const off = service.subscribe((next) => setRegion(next));
    return () => {
      off();
      service.destroy();
    };
  }, [service]);

  const setNext = useCallback((next: MarketRegion) => service.setRegion(next), [service]);
  return [region, setNext];
}

type UserState = {
  id: string;
  email: string | null;
  avatar: string;
  region: MarketRegion | null;
};

const allowedAvatars = [
  "/picture/accountsymbol.png",
  "/picture/Bridgewatch.png",
  "/picture/Carleon.png",
  "/picture/Martlockwappen.png",
  "/picture/Lymhurstwappen.png",
  "/picture/Thefortwappen.png",
  "/picture/Fortsterlingwappen.png"
];

declare global {
  interface Window {
    env?: {
      SUPABASE_URL?: string;
      SUPABASE_ANON_KEY?: string;
    };
  }
}

/** Daily bonus categories the BM Crafter lists items for (gear; no refining, food or potions). */
const BM_BONUS_CATEGORIES: ReadonlySet<string> = new Set([
  "sword", "axe", "crossbow", "hammer", "mace", "knuckles", "spear", "bow", "dagger", "quarterstaff",
  "naturestaff", "arcanestaff", "cursestaff", "firestaff", "froststaff", "holystaff",
  "plate_helmet", "plate_armor", "plate_shoes", "leather_helmet", "leather_armor", "leather_shoes",
  "cloth_helmet", "cloth_armor", "cloth_shoes", "offhand", "tools", "gatherergear", "bag", "cape"
]);

function readStoredRegion(): MarketRegion | null {
  const stored = (localStorage.getItem("region") || "").toLowerCase();
  return stored === "us" || stored === "eu" ? stored : null;
}

export function BmCrafterPage() {
  const INITIAL_ROWS = 40;
  const ROWS_STEP = 40;

  const [region, setRegion] = useRegion();
  const { data: dailyData, loading, error } = useBmCrafterData(region);
  // premium: live prices from the 30-minute snapshot (Daily / Live / Live + fill)
  const live = useLiveMode("bm-crafter", region);
  const priced = useMemo(() => withLivePrices(dailyData, live.snap, live.active), [dailyData, live.snap, live.active]);
  const data = priced.bundle;
  const journals = useJournals(region);
  // BM Crafter lists every item type, so all four journals always apply — ownership is not a
  // per-profession choice here (unlike the single-item Crafting Calculator).
  const journalConfig = useMemo(
    () => ({
      enabled: journals.enabled,
      owned: { warrior: true, hunter: true, mage: true, toolmaker: true } as const,
      data: journals.data
    }),
    [journals.enabled, journals.data]
  );
  const festivities = useFestivities(region);
  // Only the bonuses for gear: a refining or food bonus covers none of these rows, and with no gear
  // bonus the "only bonus items" filter switches itself off instead of emptying the table.
  const bmBonuses = useMemo(
    () => festivities.craftBonuses.filter((bonus) => BM_BONUS_CATEGORIES.has(bonus.category)),
    [festivities.craftBonuses]
  );
  const { rows, selectedRow, setSelectedRowKey, filters } = useBmCrafterState(data, journalConfig, bmBonuses);
  const hasRelevantBonus = bmBonuses.length > 0;
  const navigate = useNavigate();

  // Open the clicked item in the Crafting Calculator, pre-set to sell to the Black Market
  // and craft in the city selected here.
  const openInCraftingCalculator = useCallback((itemId: string) => {
    const tier = parseTier(itemId);
    const enchant = parseEnchant(itemId);
    const base = normalizeItemId(itemId);
    const params = new URLSearchParams({
      item: base,
      tier: String(tier ?? 4),
      enchant: String(enchant),
      sell: "bm",
      craftCity: filters.craftCity,
      // Carry the region so the Crafting Calculator loads the same Black Market prices we showed.
      region
    });
    navigate(`/crafting-calculator?${params.toString()}`);
  }, [navigate, filters.craftCity, region]);

  const [authService, setAuthService] = useState<AuthService | null>(null);
  const [user, setUser] = useState<UserState | null>(null);
  // Faction colours follow the account crest; the picker only asks once.
  useFactionTheme(user?.avatar ?? null);
  const [showStylePicker, setShowStylePicker] = useState(false);
  // First visit on this tool (not only via the dashboard): ask which server's prices to load.
  const [showRegionPicker, setShowRegionPicker] = useState(false);
  useEffect(() => {
    if (user && !hasChosenFaction()) setShowStylePicker(true);
  }, [user]);
  const [showAccount, setShowAccount] = useState(false);
  const [showRegionConfirm, setShowRegionConfirm] = useState(false);
  const [pendingRegion, setPendingRegion] = useState<MarketRegion | null>(null);
  const [visibleRows, setVisibleRows] = useState(INITIAL_ROWS);
  // On a phone a tapped row opens its breakdown in a bottom sheet instead of jumping to the
  // Crafting Calculator: the side panel sits below the whole table there, and touch has no
  // right-click to reach it the way desktop does.
  const isPhone = useMediaQuery(PHONE_QUERY);
  const [detailOpen, setDetailOpen] = useState(false);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const accountPanelRef = useRef<HTMLDivElement | null>(null);
  const accountBtnRef = useRef<HTMLButtonElement | null>(null);
  const profileChannelRef = useRef<BroadcastChannel | null>(null);

  useSeo({
    title: "Albion Online Black Market Crafter | Blackmarket Reader",
    description:
      "Albion Online Black Market Crafter with material costs, artefact prices, Black Market values, and profit views for profitable crafting routes.",
    keywords:
      "Albion Online Black Market Crafter, Albion crafting profit calculator, Albion black market tool, Albion Online crafting tool",
    canonical: "https://blackmarketreader.com/bm-crafter",
    ogTitle: "Albion Online Black Market Crafter | Blackmarket Reader",
    ogDescription:
      "Compare material costs, artefact prices, and Black Market values in the Albion Online Black Market Crafter.",
    ogUrl: "https://blackmarketreader.com/bm-crafter",
    ogImage: "https://blackmarketreader.com/picture/bm-crafter-table.png",
    twitterTitle: "Albion Online Black Market Crafter | Blackmarket Reader",
    twitterDescription:
      "Compare material costs, artefact prices, and Black Market values in the Albion Online Black Market Crafter.",
    twitterImage: "https://blackmarketreader.com/picture/bm-crafter-table.png",
    structuredData: {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: "Black Market Crafter",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      url: "https://blackmarketreader.com/bm-crafter",
      description:
        "Albion Online Black Market crafting calculator with market inputs, material cost breakdowns, and profit analysis.",
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "USD"
      }
    }
  });

  useEffect(() => {
    document.body.classList.add("bm-crafter");
    document.body.classList.remove("landing-body");
    document.body.classList.remove("dashboard-body");
    return () => {
      document.body.classList.remove("bm-crafter");
    };
  }, []);

  useEffect(() => {
    const cfg = window.env;
    if (!cfg?.SUPABASE_URL || !cfg?.SUPABASE_ANON_KEY) return;
    setAuthService(createAuthService({ supabaseUrl: cfg.SUPABASE_URL, supabaseAnonKey: cfg.SUPABASE_ANON_KEY }));
  }, []);

  useEffect(() => {
    if (!authService) return;
    let cancelled = false;
    (async () => {
      const session = await authService.getSession().catch(() => null);
      if (cancelled) return;
      if (!session) {
        // No session: open the tool as a guest instead of redirecting to /login, so a
        // first-time visitor sees the same working page a crawler does.
        enterGuest();
        const guest = buildGuestProfile();
        if (needsRegionChoice(null)) setShowRegionPicker(true);
        const guestRegion: MarketRegion = readStoredRegion() || guest.region || "eu";
        setUser({
          id: guest.id,
          email: guest.email,
          avatar: sanitizeAvatarUrl(guest.avatar || localStorage.getItem("avatar")),
          region: guestRegion
        });
        setRegion(guestRegion);
        return;
      }
      exitGuest(); // real session supersedes any stale guest flag (prevents guest UI while logged in)
      const profile = await authService.getUserProfile().catch(() => {
        const user = session.user;
        if (!user) return null;
        const meta = (user.user_metadata || {}) as Record<string, unknown>;
        const regionRaw = String(meta.region || "").toLowerCase();
        const region = regionRaw === "eu" || regionRaw === "us" ? (regionRaw as MarketRegion) : null;
        return {
          id: user.id,
          email: user.email || null,
          emailConfirmed: Boolean(user.email_confirmed_at),
          avatar: typeof meta.avatar === "string" ? meta.avatar : null,
          region
        };
      });
      if (cancelled) return;
      if (!profile?.emailConfirmed) {
        await authService.signOut().catch(() => undefined);
        const next = encodeURIComponent(window.location.pathname || "/bm-crafter");
        window.location.href = `/login?next=${next}`;
        return;
      }
      const safeRegion: MarketRegion = readStoredRegion() || profile.region || "eu";
      const askRegion = needsRegionChoice(profile.region);
      if (askRegion) setShowRegionPicker(true);
      setUser({
        id: profile.id,
        email: profile.email,
        avatar: sanitizeAvatarUrl(profile.avatar || localStorage.getItem("avatar")),
        region: safeRegion
      });
      setRegion(safeRegion);
      if (!askRegion && safeRegion !== profile.region) {
        await authService.updateUserMetadata({ region: safeRegion }).catch(() => undefined);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authService]);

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

  useEffect(() => {
    setVisibleRows(INITIAL_ROWS);
  }, [rows.length, region, filters.selectedTiers, filters.selectedEnchants, filters.minSold, filters.searchTerm, filters.sortByDailyTop, filters.showOnlyProfitable, filters.onlyBonusItems]);

  const lastUpdated = useMemo(
    () => formatUpdated(dailyData?.market.generatedAt ?? dailyData?.materials.generatedAt ?? null),
    [dailyData]
  );

  const soldMax = 200;
  const soldRatio = Math.max(0, Math.min(1, filters.minSold / soldMax));

  const materialBreakdown = useMemo(() => {
    if (!selectedRow || !data) return [];
    const tier = parseTier(selectedRow.item.id);
    const enchant = parseEnchant(selectedRow.item.id);
    if (!tier) return [];

    return selectedRow.recipe.materials.map((mat) => {
      const key = buildMaterialId(mat.itemId, tier, enchant);
      // live prices: the craft city's price, the one the cost is made of, with its source
      const source = key && priced.sources ? priced.sources.materials.get(key)?.[filters.craftCity] : undefined;
      const unit = key ? (priced.sources ? (data.cityMaterials.get(key)?.[filters.craftCity] ?? null) : (data.materials.byItemId.get(key) ?? null)) : null;
      return {
        itemId: mat.itemId,
        qty: mat.qty,
        unit,
        total: typeof unit === "number" ? unit * mat.qty : null,
        source
      };
    });
  }, [selectedRow, data, priced.sources, filters.craftCity]);

  const artefactCost = useMemo(() => {
    if (!selectedRow || !data || !selectedRow.recipe.artifactId) return null;
    const tier = parseTier(selectedRow.item.id);
    if (!tier) return null;
    const key = buildArtefactId(selectedRow.recipe.artifactId, tier);
    if (!key) return null;
    return data.artefacts.byItemId.get(key) ?? null;
  }, [selectedRow, data]);

  const insightSources = useMemo(() => {
    if (!selectedRow || !priced.sources || !selectedRow.recipe.artifactId) return { bm: selectedRow ? priced.sources?.bm.get(selectedRow.item.id) : undefined };
    const tier = parseTier(selectedRow.item.id);
    const key = tier ? buildArtefactId(selectedRow.recipe.artifactId, tier) : null;
    return { bm: priced.sources.bm.get(selectedRow.item.id), artefact: key ? priced.sources.artefacts.get(key) : undefined };
  }, [selectedRow, priced.sources]);

  async function onLogout() {
    if (isGuest()) {
      exitGuestToLogin();
      return;
    }
    if (!authService) return;
    await authService.signOut().catch(() => undefined);
    setUser(null);
    setShowAccount(false);
    window.location.href = "/login?next=%2Fbm-crafter";
  }


  async function onAvatarChange(next: string) {
    if (!authService || !user) return;
    const avatar = sanitizeAvatarUrl(next);
    await authService.updateUserMetadata({ avatar }).catch(() => undefined);
    localStorage.setItem("avatar", avatar);
    profileChannelRef.current?.postMessage({ type: "avatar", value: avatar });
    setUser({ ...user, avatar });
  }

  async function onRegionSave(next: MarketRegion) {
    setRegion(next);
    setUser((prev) => (prev ? { ...prev, region: next } : prev));
    if (!authService) return;
    await authService.updateUserMetadata({ region: next }).catch(() => undefined);
  }

  function requestRegionToggle() {
    if (showRegionConfirm) return;
    const next = region === "eu" ? "us" : "eu";
    setPendingRegion(next);
    setShowRegionConfirm(true);
  }

  useEffect(() => {
    if (!isPhone || !rows.length) setDetailOpen(false);
  }, [isPhone, rows.length]);

  // The phone layout drops the table's own scroll box so the page scrolls as one, which means
  // onTableScroll never fires there. Load the next batch when the end of the list comes near.
  useEffect(() => {
    if (!isPhone) return;
    const sentinel = loadMoreRef.current;
    if (!sentinel || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleRows((current) => Math.min(rows.length, current + ROWS_STEP));
        }
      },
      { rootMargin: "600px 0px" }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [isPhone, rows.length]);

  function onTableScroll(event: UIEvent<HTMLDivElement>) {
    const el = event.currentTarget;
    const nearBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 120;
    if (!nearBottom) return;
    setVisibleRows((current) => Math.min(rows.length, current + ROWS_STEP));
  }

  async function confirmRegionSwitch() {
    setShowRegionConfirm(false);
    const next = pendingRegion ?? (region === "eu" ? "us" : "eu");
    setPendingRegion(null);
    await onRegionSave(next);
  }

  return (
    <>
      <SeoHeading title="Albion Online Black Market Crafter">
        Find the most profitable items to craft and sell to the Albion Online Black Market — with material and artefact costs, return rate, station fees, focus, and daily profit potential.
      </SeoHeading>
      <div className={`modal-overlay ${showRegionConfirm ? "open" : ""}`} aria-hidden={showRegionConfirm ? "false" : "true"}>
        <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="regionConfirmTitle">
          <h3 id="regionConfirmTitle">Switch region?</h3>
          <p>Do you really want to switch the region?</p>
          <div className="modal-actions">
            <button type="button" className="modal-btn ghost" onClick={() => { setShowRegionConfirm(false); setPendingRegion(null); }}>
              Cancel
            </button>
            <button type="button" className="modal-btn primary" onClick={confirmRegionSwitch}>
              Switch
            </button>
          </div>
        </div>
      </div>

      <header className="bm-header">
        <MobileNavBurger accent="var(--fx-accent)" />
        <div className="bm-header-row">
          <div className="bm-brand">
            <div className="bm-brand-home">
              <div className="bm-logo" aria-hidden="true">
                <img src={assetUrl("picture/testo ohne background.png")} alt="" />
              </div>
              <h1>RomulusKings Crafting Tools</h1>
            </div>
            <ToolNav />
          </div>
          <div className="bm-meta">
            <button className="bm-pill" type="button" onClick={requestRegionToggle}>
              <span className="material-symbols-outlined">language</span>
              Region: <span>{region.toUpperCase()}</span>
            </button>
            <LastUpdatedBadge stamp={lastUpdated} />
            <div className="account-wrap">
              <button ref={accountBtnRef} className="account-btn" type="button" onClick={() => setShowAccount(true)} aria-label="Account">
                <img src={user?.avatar || assetUrl("picture/accountsymbol.png")} alt="avatar" />
              </button>
            </div>
          </div>
        </div>
      </header>

      <div
        ref={accountPanelRef}
        id="accountPanel"
        className={`account-panel ${showAccount ? "open" : ""}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="account-header">
          <div className="avatar-ring">
            <img id="profileAvatar" className="avatar-big" src={user?.avatar || assetUrl("picture/accountsymbol.png")} alt="Avatar" />
            <span className="status-dot" aria-hidden="true"></span>
          </div>
          <div className="user-info">
            {isGuest() ? (
              <GuestSignInLink />
            ) : (
              <>
                <span className="email">{user?.email || "-"}</span>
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
      </div>

      <ResponsiveFilters accent="var(--fx-accent)">
      <section className="bm-filters">
        <div className="filter-block">
          <p>Item Tiers</p>
          <div className="chip-row">
            {[4, 5, 6, 7, 8].map((tier) => (
              <button
                key={tier}
                className={`chip ${filters.selectedTiers.includes(tier) ? "active" : ""}`}
                type="button"
                onClick={() => filters.toggleTier(tier)}
              >
                T{tier}
              </button>
            ))}
          </div>
        </div>

        <div className="filter-block">
          <p>Enchantment</p>
          <div className="chip-toggle">
            {[0, 1, 2, 3].map((enchant) => (
              <button
                key={enchant}
                className={`chip ${filters.selectedEnchants.includes(enchant) ? "active" : ""}`}
                type="button"
                onClick={() => filters.toggleEnchant(enchant)}
              >
                .{enchant}
              </button>
            ))}
          </div>
        </div>

        <div className="filter-block">
          <div className="filter-head">
            <p>Min Sold / Day</p>
            <span className="filter-value">{filters.minSold}+</span>
          </div>
          <div className="slider">
            <div className="slider-track">
              <div className="slider-fill" style={{ width: `${soldRatio * 100}%` }}></div>
              <div className="slider-thumb" style={{ left: `${soldRatio * 100}%` }}></div>
            </div>
            <input
              type="range"
              min="0"
              max={soldMax}
              value={filters.minSold}
              step="1"
              onChange={(e) => filters.setMinSold(Number(e.target.value || 0))}
            />
          </div>
        </div>

        <div className="filter-block">
          <div className="filter-head">
            <p>Top Daily Profit</p>
            <span className="filter-value">{filters.sortByDailyTop ? "On" : "Off"}</span>
          </div>
          <label className="daily-top-toggle">
            <input
              type="checkbox"
              checked={filters.sortByDailyTop}
              onChange={(e) => filters.setSortByDailyTop(e.target.checked)}
            />
            <span>Sort by highest daily potential</span>
          </label>
        </div>

        <div className="filter-block">
          <div className="filter-head">
            <p>Non-Artefact Only</p>
            <span className="filter-value">{filters.nonArtefactOnly ? "On" : "Off"}</span>
          </div>
          <label className="daily-top-toggle">
            <input
              type="checkbox"
              checked={filters.nonArtefactOnly}
              onChange={(e) => filters.setNonArtefactOnly(e.target.checked)}
            />
            <span>Hide items that need an artefact</span>
          </label>
        </div>

        <div className="filter-block">
          <div className="filter-head">
            <p>Journal Profit<InfoTip label="About journal profit">Crafting fills crafting journals. On: one craft's share of a full journal (sold in the craft city, minus the empty one) counts as profit.</InfoTip></p>
            <span className="filter-value">{journals.enabled ? "On" : "Off"}</span>
          </div>
          <JournalControls
            enabled={journals.enabled}
            owned={journals.owned}
            onToggleEnabled={journals.setEnabled}
            onToggleOwned={journals.toggleOwned}
            data={journals.data}
            city={filters.craftCity}
            showOwnership={false}
          />
        </div>

        <div className="filter-block">
          <div className="filter-head">
            <p>Return Rate<InfoTip label="About the return rate">Share of the materials you get back. 15.25 % at a royal station, 24.81 % for the city's bonus category (Bonus city); today's crafting bonus comes on top. Crafting with focus: type your own rate (up to 60 %).</InfoTip></p>
            <span className="filter-value">{filters.returnRatePercent.toFixed(2)}%</span>
          </div>
          <div className="return-rate">
            <input
              type="number"
              min={15.25}
              max={60}
              step={0.25}
              value={filters.returnRatePercent}
              onChange={(e) => filters.setReturnRatePercent(Number(e.target.value || 15.25))}
            />
            <span className="suffix">%</span>
            <label className="bonus-toggle">
              <input
                type="checkbox"
                checked={filters.bonusCity}
                onChange={(e) => filters.setBonusCityPreset(e.target.checked)}
              />
              <span>Bonus city</span>
            </label>
          </div>
        </div>

        <div className="filter-block">
          <p>Search Item</p>
          <div className="search-field">
            <input
              type="search"
              placeholder="Type item name"
              value={filters.searchTerm}
              onChange={(e) => filters.setSearchTerm(e.target.value)}
            />
            <span className="material-symbols-outlined">search</span>
          </div>
        </div>

        <div className="filter-block">
          <p>Craft City</p>
          <div className="bm-city-field">
            <span className="material-symbols-outlined">location_city</span>
            <select
              value={filters.craftCity}
              onChange={(e) => filters.setCraftCity(e.target.value)}
            >
              <option value="Caerleon">Caerleon</option>
              <option value="Lymhurst">Lymhurst</option>
              <option value="Bridgewatch">Bridgewatch</option>
              <option value="Martlock">Martlock</option>
              <option value="Fort Sterling">Fort Sterling</option>
              <option value="Thetford">Thetford</option>
              <option value="Brecilien">Brecilien</option>
            </select>
          </div>
        </div>

        {premiumVisible() ? (
          <div className="filter-block bm-live-block">
            <LiveModeSwitch mode={live.mode} setMode={live.setMode} status={live.status} />
          </div>
        ) : null}

        <div className="filter-block">
          <div className="filter-head">
            <p>Usage Fee / 100<InfoTip label="About the usage fee">What the station owner asks: silver per 100 nutrition. A craft costs item value × 0.1125 × fee / 100.</InfoTip></p>
            <span className="filter-value">{filters.usageFeePer100}</span>
          </div>
          <div className="bm-fee-field">
            <span className="material-symbols-outlined">construction</span>
            <input
              type="number"
              min={0}
              step={50}
              value={filters.usageFeePer100}
              onChange={(e) => filters.setUsageFeePer100(Math.max(0, Number(e.target.value) || 0))}
            />
          </div>
        </div>

        <div className="filter-block">
          <div className="filter-head">
            <p>Market Tax</p>
            <span className="filter-value">{filters.usePremium ? "4%" : "8%"}</span>
          </div>
          <label className="daily-top-toggle">
            <input
              type="checkbox"
              checked={filters.usePremium}
              onChange={(e) => filters.setUsePremium(e.target.checked)}
            />
            <span>Premium</span>
          </label>
        </div>

        <div className="filter-block bm-bonus-block">
          <div className="filter-head">
            <p>Daily Bonus<InfoTip label="About the daily bonus">Today's crafting bonus for some categories; it raises the return rate.</InfoTip></p>
            <span className="filter-value">{filters.onlyBonusItems && hasRelevantBonus ? "Only" : "Auto"}</span>
          </div>
          <DailyBonusInfo festivities={festivities} relevant={BM_BONUS_CATEGORIES} noneLabel="No gear bonus today." />
          {hasRelevantBonus ? (
            <label className="daily-top-toggle">
              <input
                type="checkbox"
                checked={filters.onlyBonusItems}
                onChange={(e) => filters.setOnlyBonusItems(e.target.checked)}
              />
              <span>Only items with today&rsquo;s bonus</span>
            </label>
          ) : null}
        </div>
      </section>
      </ResponsiveFilters>

      <main className="bm-main">
        <section className="bm-table">
          <div className="table-wrap custom-scrollbar" onScroll={onTableScroll}>
            <table>
              <thead>
                <tr>
                  <th className="bm-cell-item">Item Specification</th>
                  <th className="num bm-cell-bm">BM Price<InfoTip label="About the BM price">What the Black Market's buy order pays for one. Selling to it costs the sales tax only, no setup fee.</InfoTip></th>
                  <th className="num bm-cell-cost">Craft Cost<InfoTip label="About the craft cost">Materials after the return rate, plus artefact and station fee.</InfoTip></th>
                  <th className="num bm-cell-profit">Net Profit / U<InfoTip label="About net profit">Per item: BM price minus sales tax minus the craft cost (materials after the return, artefact, station fee), plus the journal share when Journal Profit is on.</InfoTip></th>
                  <th className="center bm-cell-sold">Sold/Day<InfoTip label="About sold per day">What the Black Market buys of this item a day: the 14-day average (7 days with live prices).</InfoTip></th>
                  <th className="num bm-cell-daily">Daily Potential<InfoTip label="About daily potential">Net profit per item times what the Black Market buys of it a day.</InfoTip></th>
                  <th className="num bm-cell-pct">Profit %</th>
                </tr>
              </thead>
              <tbody>
                {!rows.length && !loading ? (
                  <tr className="empty-row">
                    <td colSpan={7}>{error || "No data loaded yet."}</td>
                  </tr>
                ) : null}
                {rows.slice(0, visibleRows).map((row, idx) => {
                  const tier = parseTier(row.item.id);
                  const enchant = parseEnchant(row.item.id);
                  const baseId = normalizeItemId(row.item.id);
                  const suspect = isSuspectPrice(row.item.bm, row.economics.craftCost);
                  return (
                    <tr
                      key={row.rowKey}
                      className={`high-density-row bm-clickable-row ${idx % 2 === 1 ? "alt" : ""} ${suspect ? "bm-suspect-row" : ""}`}
                      title={isPhone ? undefined : "Click: open in Crafting Calculator · Right-click: show craft details here"}
                      onClick={() => {
                        setSelectedRowKey(row.rowKey);
                        if (isPhone) setDetailOpen(true);
                        else openInCraftingCalculator(row.item.id);
                      }}
                      onContextMenu={(e) => { e.preventDefault(); setSelectedRowKey(row.rowKey); }}
                    >
                      <td className="bm-cell-item">
                        <div className="item">
                          <div className="item-info">
                            <div className="item-icon">
                              <img
                                src={`/itemicons/T4_${baseId}.png`}
                                alt=""
                                loading="lazy"
                                decoding="async"
                                onError={onItemIconError}
                              />
                            </div>
                            <div>
                              <div className="item-name">{row.displayName}<DailyBonusTag percent={row.dailyBonusPercent ?? 0} /><span className="bm-open-calc-icon" aria-hidden="true">↗</span></div>
                              {suspect ? <div className="bm-suspect-note">This profit looks unrealistic — market price probably not real</div> : null}
                              {suspect ? <span className="bm-suspect-chip">Check price</span> : null}
                              <div className="item-meta">{baseId}</div>
                            </div>
                          </div>
                          <span className="item-tier-pill" data-tier={tier ?? undefined} data-enchant={enchant}>
                            {tierLabel(row.item.id)}
                          </span>
                        </div>
                      </td>
                      <td className="num bm-cell-bm" data-src={priced.sources?.bm.get(row.item.id)}>{formatNumber(row.item.bm)}</td>
                      <td className="num muted bm-cell-cost">{formatNumber(row.economics.craftCost)}</td>
                      <td className={`num bm-cell-profit ${row.economics.profit >= 0 ? "profit" : "loss"}`}>
                        {formatNumber(row.economics.profit)}
                      </td>
                      <td className="center bm-cell-sold">{formatNumber(row.item.sold)}</td>
                      <td className={`num bm-cell-daily ${(row.economics.dailyPotential ?? 0) >= 0 ? "profit" : "loss"}`}>
                        {formatNumber(row.economics.dailyPotential)}
                      </td>
                      <td className={`num bm-cell-pct ${(row.economics.profitPct ?? 0) >= 0 ? "profit" : "loss"}`}>
                        {formatPct(row.economics.profitPct)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {isPhone ? <div ref={loadMoreRef} className="bm-load-more" aria-hidden="true" /> : null}
          </div>
          <div className="table-footer">
            <p>Showing {Math.min(visibleRows, rows.length)} of {rows.length} items</p>
            {loading ? <p>Loading...</p> : null}
          </div>
        </section>

        {isPhone ? null : (
          <aside className="bm-side">
            <div className="side-card teal-glow custom-scrollbar">
              <div className="side-header">
                <h3>Crafter Insight</h3>
                <span className="material-symbols-outlined">info</span>
              </div>
              <CrafterInsight row={selectedRow} materials={materialBreakdown} artefactCost={artefactCost} sources={insightSources} />
              <div className="side-chart">
                <div className="side-chart-head">
                  <span className="material-symbols-outlined">trending_up</span>
                  <span>Monthly Avg Profit</span>
                </div>
                <div className="chart-bars">
                  <span style={{ height: "40%" }}></span>
                  <span style={{ height: "60%" }}></span>
                  <span style={{ height: "55%" }}></span>
                  <span style={{ height: "75%" }}></span>
                  <span style={{ height: "90%" }}></span>
                  <span style={{ height: "85%" }}></span>
                  <span className="strong" style={{ height: "100%" }}></span>
                </div>
              </div>
            </div>
          </aside>
        )}
      </main>

      {isPhone ? (
        <BottomSheet
          open={detailOpen && Boolean(selectedRow)}
          onClose={() => setDetailOpen(false)}
          label={selectedRow ? `${selectedRow.displayName} breakdown` : "Item breakdown"}
          accent="var(--fx-accent)"
          footer={
            selectedRow ? (
              <button type="button" className="bm-sheet-cta" onClick={() => openInCraftingCalculator(selectedRow.item.id)}>
                Open in Crafting Calculator
                <span aria-hidden="true">→</span>
              </button>
            ) : null
          }
        >
          <div className="bm-sheet">
            {selectedRow && isSuspectPrice(selectedRow.item.bm, selectedRow.economics.craftCost) ? (
              <p className="bm-sheet-warning">
                This profit looks unrealistic. The Black Market price is probably a stale or troll order, so check it in game
                before crafting.
              </p>
            ) : null}
            <CrafterInsight row={selectedRow} materials={materialBreakdown} artefactCost={artefactCost} sources={insightSources} />
          </div>
        </BottomSheet>
      ) : null}

      {showRegionPicker ? (
        <RegionPicker
          onPick={(next) => {
            setShowRegionPicker(false);
            void onRegionSave(next);
          }}
        />
      ) : null}
      {showStylePicker && !showRegionPicker ? (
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
      <CommunityTile />
      <ToolGuideLink slug="bm-crafter" authService={authService} />
    </>
  );
}
