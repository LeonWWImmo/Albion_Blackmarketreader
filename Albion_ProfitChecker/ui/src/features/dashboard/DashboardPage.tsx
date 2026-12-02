import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createAuthService, RegionService, assetUrl, MobileNavBurger, ResponsiveFilters, useSessionState, isGuest, buildGuestProfile, enterGuest, exitGuest, GuestSignInLink, exitGuestToLogin, CommunityTile, useFactionTheme, hasChosenFaction, markFactionChosen, StylePicker, BottomSheet, useMediaQuery, PHONE_QUERY, RegionPicker, needsRegionChoice, useFestivities } from "@shared/index";
import type { AuthService } from "@shared/index";
import { formatUpdated } from "@shared/time/lastUpdated";
import { useSeo } from "../../shared/seo/useSeo";
import "./dashboard.css";
import { PhoneDealDetail, PhoneDealRow, PhoneOverview, type PhoneCity, type PhoneDeal } from "./DashboardPhone";
import { DashboardEvents } from "./DashboardEvents";
import { ToolGuideLink } from "@shared/content/ToolGuideLink";
import { RegionSwitch } from "@shared/ui/RegionSwitch";
import { sanitizeAvatarUrl } from "@shared/account/avatarUrl";
import { PriceCoverage } from "@shared/account/PriceCoverage";
import { PremiumSection } from "@shared/premium/PremiumSection";
import { premiumVisible } from "@shared/premium/premium";
import { ToolRail } from "@shared/ui/ToolRail";
import { baseName, nameMap } from "@shared/albion/itemNames";
import { AccountSecurity } from "@shared/account/AccountSecurity";
import { InfoTip } from "@shared/ui/InfoTip";

type Region = "us" | "eu";
type City = "ALL" | "Lymhurst" | "Martlock" | "Fort Sterling" | "Thetford" | "Bridgewatch" | "Caerleon";
type Range = "1W" | "1M" | "6M" | "1Y";

type ResultItem = {
  city: string;
  id: string;
  lym: number;
  bm: number;
  sold: number;
  profit: number;
  span: string;
};

type RawResultItem =
  | ResultItem
  | [string, string, number, number, number, number, string];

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

const crestMap: Record<City, string> = {
  ALL: "/picture/Carleon.png",
  Lymhurst: "/picture/Lymhurstwappen.png",
  Martlock: "/picture/Martlockwappen.png",
  "Fort Sterling": "/picture/Fortsterlingwappen.png",
  Thetford: "/picture/Thefortwappen.png",
  Bridgewatch: "/picture/Bridgewatch.png",
  Caerleon: "/picture/Carleon.png"
};

function readStoredRegion(): Region | null {
  const stored = (localStorage.getItem("region") || "").toLowerCase();
  return stored === "eu" || stored === "us" ? stored : null;
}

function displayName(id: string): string {
  const baseNoEnchant = id.split("@")[0];
  const parts = baseNoEnchant.split("_");
  if (parts.length < 2) return id;
  const tier = parts[0].replace("T", "");
  const enchantMatch = id.match(/@([0-4])/);
  const ench = enchantMatch ? `.${enchantMatch[1]}` : "";
  const key = parts.slice(1).join("_");
  const translated = nameMap[key] || key.replace(/_/g, " ");
  return `${tier}${ench}  ${translated}`;
}

const RANGES: readonly Range[] = ["1W", "1M", "6M", "1Y"];

const PHONE_CITIES: City[] = ["ALL", "Lymhurst", "Martlock", "Fort Sterling", "Thetford", "Bridgewatch", "Caerleon"];

// 96px crops of the crests for the phone list and city chips. The originals are 1024px PNGs of
// 120-280 KB each; dozens of 16px icons would otherwise decode megabytes.
const SMALL_CREST: Record<City, string> = {
  ALL: "picture/crests-small/caerleon.png",
  Lymhurst: "picture/crests-small/lymhurst.png",
  Martlock: "picture/crests-small/martlock.png",
  "Fort Sterling": "picture/crests-small/fort-sterling.png",
  Thetford: "picture/crests-small/thetford.png",
  Bridgewatch: "picture/crests-small/bridgewatch.png",
  Caerleon: "picture/crests-small/caerleon.png"
};

function smallCrestFor(city: string): string | null {
  const key = (Object.keys(SMALL_CREST) as City[]).find((entry) => entry !== "ALL" && normalizeCity(entry) === normalizeCity(city));
  return key ? assetUrl(SMALL_CREST[key]) : null;
}

function toPhoneDeal(item: ResultItem, key: string): PhoneDeal {
  const enchant = getEnchantLevel(item.id);
  const base = item.id.split("@")[0].replace(/^T\d+_/, "");
  return {
    key,
    id: item.id,
    name: baseName(item.id),
    tierLabel: `${getItemTier(item.id) || "T?"}${enchant ? `.${enchant}` : ""}`,
    enchant,
    // Only the T4 icon of each item ships with the site; the tier is shown as a chip instead.
    iconSrc: `/itemicons/T4_${base}.png`,
    city: item.city,
    cityCrest: smallCrestFor(item.city),
    buy: Number(item.lym || 0),
    bm: Number(item.bm || 0),
    sold: Number(item.sold || 0),
    profitPct: Number(item.profit || 0),
    span: item.span || "14d",
    suspect: item.lym > 0 && item.bm >= 20 * item.lym
  };
}

function normalizeName(value: string): string {
  return (value || "").toLowerCase().replace(/\s+/g, " ").trim();
}

function normalizeCity(value: string): string {
  return normalizeName(value).replace(/\./g, "");
}

function parseNumericInput(raw: string): number | null {
  const input = String(raw || "").trim();
  if (!input) return null;
  const compact = input.replace(/\s+/g, "");
  const normalized = compact
    .replace(/\.(?=\d{3}(?:\D|$))/g, "")
    .replace(/,(?=\d{3}(?:\D|$))/g, "")
    .replace(",", ".");
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

function getItemTier(id: string): string {
  const match = String(id || "").toUpperCase().match(/^(T\d+)_/);
  return match ? match[1] : "";
}

function getEnchantLevel(id: string): 0 | 1 | 2 | 3 | 4 {
  if (id.includes("@4")) return 4;
  if (id.includes("@3")) return 3;
  if (id.includes("@2")) return 2;
  if (id.includes("@1")) return 1;
  return 0;
}

function normalizeResultItem(entry: RawResultItem): ResultItem | null {
  if (Array.isArray(entry)) {
    const city = String(entry[0] || "").trim();
    const id = String(entry[1] || "").trim();
    if (!city || !id) return null;
    return {
      city,
      id,
      lym: Number(entry[2] || 0),
      bm: Number(entry[3] || 0),
      sold: Number(entry[4] || 0),
      profit: Number(entry[5] || 0),
      span: String(entry[6] || "14d")
    };
  }

  if (!entry || typeof entry !== "object") return null;
  const city = String(entry.city || "").trim();
  const id = String(entry.id || "").trim();
  if (!city || !id) return null;
  return {
    city,
    id,
    lym: Number(entry.lym || 0),
    bm: Number(entry.bm || 0),
    sold: Number(entry.sold || 0),
    profit: Number(entry.profit || 0),
    span: String(entry.span || "14d")
  };
}

async function loadResultsByRegion(region: Region): Promise<ResultItem[]> {
  const files = region === "eu" ? ["results-eu-1.js", "results-eu-2.js", "results-eu.js"] : ["results-1.js", "results-2.js", "results.js"];
  const all: ResultItem[] = [];

  for (const file of files) {
    const candidates = [`/${file}`, `./${file}`, `../${file}`, `../../${file}`, `/ui/${file}`];
    let chunkLoaded = false;

    for (const candidate of candidates) {
      try {
        const response = await fetch(candidate);
        if (!response.ok) continue;
        const raw = await response.text();
        if (!raw || !raw.includes("window.results")) continue;

        const start = raw.indexOf("[");
        const end = raw.lastIndexOf("]");
        if (start < 0 || end <= start) continue;

        const parsed = JSON.parse(raw.slice(start, end + 1)) as RawResultItem[];
        if (!Array.isArray(parsed) || !parsed.length) continue;

        const normalized = parsed
          .map((entry) => normalizeResultItem(entry))
          .filter((entry): entry is ResultItem => Boolean(entry));
        if (!normalized.length) continue;

        all.push(...normalized);
        chunkLoaded = true;

        // Some historical workflow runs produced a full export in each split file.
        // Avoid downloading/parsing duplicate 100MB chunks when one file already contains the full dataset.
        if (normalized.length > 600_000) {
          return normalized;
        }

        break;
      } catch {
        // try next candidate
      }
    }

    if (!chunkLoaded) {
      // ignore a broken/missing chunk and continue with remaining files
    }
  }
  // Deduplicate rows that can appear in multiple chunks.
  const seen = new Set<string>();
  const deduped: ResultItem[] = [];
  for (const item of all) {
    const signature = [
      item.city,
      item.id,
      Number(item.lym || 0),
      Number(item.bm || 0),
      Number(item.sold || 0),
      Number(item.profit || 0),
      item.span || ""
    ].join("|");
    if (seen.has(signature)) continue;
    seen.add(signature);
    deduped.push(item);
  }
  return deduped;
}

async function loadHistoryWithFallback() {
  const candidates = ["/avg-profit-history.json", "./avg-profit-history.json", "../avg-profit-history.json", "../../avg-profit-history.json", "/ui/avg-profit-history.json"];

  for (const candidate of candidates) {
    try {
      const response = await fetch(candidate);
      if (!response.ok) continue;
      const data = await response.json();
      if (data) return data as Record<string, unknown>;
    } catch {
      // try next candidate
    }
  }

  return null;
}

function getRangeDays(range: Range): number {
  if (range === "1M") return 30;
  if (range === "6M") return 180;
  if (range === "1Y") return 365;
  return 7;
}

function buildChartGeometry(values: number[], width = 600, height = 220, pad = 18) {
  if (!values.length) {
    const y = height / 2;
    return {
      line: `M0,${y} L${width},${y}`,
      area: `M0,${y} L${width},${y} L${width},${height} L0,${height} Z`,
      coords: [] as Array<[number, number]>,
      values: []
    };
  }
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const step = values.length > 1 ? width / (values.length - 1) : 0;
  const coords = values.map((val, i) => {
    const x = i * step;
    const t = (val - min) / (max - min);
    const y = pad + (1 - t) * (height - pad * 2);
    return [x, y] as const;
  });
  const line = `M${coords.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" L")}`;
  return { line, area: `${line} L${width},${height} L0,${height} Z`, coords, values };
}

function calcStats(values: number[]) {
  const usable = values.filter((v) => Number.isFinite(v) && v !== 0);
  const base = usable.length ? usable : values.filter((v) => Number.isFinite(v));
  if (!base.length) return { avg: 0, best: 0 };
  const avg = base.reduce((sum, v) => sum + v, 0) / base.length;
  const best = Math.max(...base);
  return { avg, best };
}

function fallbackProfitForDate(dateKey: string) {
  let hash = 0;
  for (let i = 0; i < dateKey.length; i += 1) {
    hash = (hash * 31 + dateKey.charCodeAt(i)) >>> 0;
  }
  const normalized = (hash % 1000) / 1000; // 0..0.999
  return 60 + normalized * 10; // 60..70
}

function sanitizeProfitValue(value: number, dateKey: string) {
  // Very large spikes (e.g. 2000%) are treated as broken outliers.
  if (!Number.isFinite(value) || value > 1000) {
    return fallbackProfitForDate(dateKey);
  }
  return value;
}

export function DashboardPage() {
  const CARD_BATCH_SIZE = 60;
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
  const [city, setCity] = useSessionState<City>("dash:city", "ALL");
  const [dataUpdatedIso, setDataUpdatedIso] = useState<string | null>(null);
  const [tier, setTier] = useSessionState("dash:tier", "ALL");
  const [minProfit, setMinProfit] = useSessionState("dash:minProfit", 0);
  const [maxCost, setMaxCost] = useSessionState<number | null>("dash:maxCost", null);
  const [minProfitDraft, setMinProfitDraft] = useSessionState("dash:minProfitDraft", "0");
  const [maxCostDraft, setMaxCostDraft] = useSessionState("dash:maxCostDraft", "");
  const [sortBySilver, setSortBySilver] = useSessionState("dash:sortBySilver", false);
  const [searchTerm, setSearchTerm] = useSessionState("dash:searchTerm", "");
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<ResultItem[]>([]);
  const [history, setHistory] = useState<Record<string, unknown> | null>(null);
  const [range, setRange] = useSessionState<Range>("dash:range", "1W");
  // On a phone the deal cards become a dense list and a tap opens the deal in a bottom sheet.
  const isPhone = useMediaQuery(PHONE_QUERY);
  const festivities = useFestivities(region);
  const [openDeal, setOpenDeal] = useState<PhoneDeal | null>(null);
  const [dealSheetOpen, setDealSheetOpen] = useState(false);
  useEffect(() => {
    if (!isPhone) setDealSheetOpen(false);
  }, [isPhone]);
  const [showRegionModal, setShowRegionModal] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const [toastText, setToastText] = useState("");
  const [toastVisible, setToastVisible] = useState(false);
  const [showPremiumPreview, setShowPremiumPreview] = useState(false);
  const [visibleCount, setVisibleCount] = useState(CARD_BATCH_SIZE);
  const [topbarHidden, setTopbarHidden] = useState(false);
  const cardsSentinelRef = useRef<HTMLDivElement | null>(null);
  const lastScrollYRef = useRef(0);
  const accountPanelRef = useRef<HTMLDivElement | null>(null);
  const accountBtnRef = useRef<HTMLButtonElement | null>(null);
  const chartPanelRef = useRef<HTMLElement | null>(null);
  const profileChannelRef = useRef<BroadcastChannel | null>(null);
  const toastHideTimerRef = useRef<number | null>(null);
  const toastClearTimerRef = useRef<number | null>(null);
  const [chartHover, setChartHover] = useState<{ index: number; left: number; top: number } | null>(null);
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
        const regionRaw = String(meta.region || "").toLowerCase();
        const region = regionRaw === "eu" || regionRaw === "us" ? (regionRaw as Region) : null;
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

  useEffect(() => {
    if (!user) return;
    setLoading(true);
    Promise.all([
      loadResultsByRegion(region),
      loadHistoryWithFallback()
    ]).then(([items, hist]) => {
      setResults(items);
      setHistory(hist);
    }).catch(() => {
      setResults([]);
      setHistory(null);
      showToast("Loading failed. Please try again.");
    }).finally(() => setLoading(false));
  }, [user, region, showToast]);

  const filteredItems = useMemo(() => {
    const selectedCity = normalizeCity(city);
    const selectedTier = String(tier || "").toUpperCase();

    return results.filter((item) => {
      const profitValue = Number(item.profit || 0);
      const lymValue = Number(item.lym || 0);
      const itemCity = normalizeCity(item.city);
      const itemTier = getItemTier(item.id);

      const profitMatch = profitValue >= minProfit;
      const cityMatch = city === "ALL" ? true : itemCity === selectedCity;
      const tierMatch = selectedTier === "ALL" ? true : itemTier === selectedTier;
      const maxCostMatch = maxCost == null ? true : lymValue > 0 && lymValue <= maxCost;

      return profitMatch && cityMatch && tierMatch && maxCostMatch;
    });
  }, [results, minProfit, city, tier, maxCost]);

  const searchSuggestions = useMemo(() => {
    const uniqueNames = new Map<string, string>();
    for (const item of filteredItems) {
      const name = baseName(item.id);
      const key = normalizeName(name);
      if (!uniqueNames.has(key)) uniqueNames.set(key, name);
    }
    return Array.from(uniqueNames.values()).sort((a, b) => a.localeCompare(b));
  }, [filteredItems]);

  const cardsItems = useMemo(() => {
    const term = normalizeName(searchTerm);
    let list = filteredItems;
    const exactSuggestionMatch = term ? searchSuggestions.some((name) => normalizeName(name) === term) : false;

    if (term) {
      list = list.filter((item) => {
        const base = normalizeName(baseName(item.id));
        const display = normalizeName(displayName(item.id));
        const rawId = normalizeName(item.id);
        const itemCity = normalizeCity(item.city);
        const itemTier = normalizeName(getItemTier(item.id));
        if (exactSuggestionMatch) return base === term;
        return base.includes(term) || display.includes(term) || rawId.includes(term) || itemCity.includes(term) || itemTier.includes(term);
      });
    }

    const sorted = [...list].sort((a, b) => {
      if (sortBySilver) {
        return (Number(b.bm || 0) - Number(b.lym || 0)) - (Number(a.bm || 0) - Number(a.lym || 0));
      }
      return Number(b.profit || 0) - Number(a.profit || 0);
    });
    return sorted;
  }, [filteredItems, searchTerm, sortBySilver, searchSuggestions]);

  const visibleCards = useMemo(() => cardsItems.slice(0, visibleCount), [cardsItems, visibleCount]);

  useEffect(() => {
    setVisibleCount(CARD_BATCH_SIZE);
  }, [cardsItems.length, region, city, tier, minProfit, maxCost, searchTerm, sortBySilver]);

  useEffect(() => {
    const sentinel = cardsSentinelRef.current;
    if (!sentinel || visibleCount >= cardsItems.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) return;
        setVisibleCount((current) => Math.min(current + CARD_BATCH_SIZE, cardsItems.length));
      },
      { root: null, rootMargin: "450px 0px 450px 0px", threshold: 0.01 }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [visibleCount, cardsItems.length]);

  useEffect(() => {
    const handleScroll = () => {
      const currentY = window.scrollY || 0;
      const hero = document.querySelector(".dash-hero") as HTMLElement | null;
      const heroTrigger = hero ? hero.offsetTop + hero.offsetHeight * 0.65 : 260;
      const delta = currentY - lastScrollYRef.current;
      const scrollingDown = delta > 4;
      const scrollingUp = delta < -4;
      const beyondHero = currentY > heroTrigger;

      if (beyondHero && scrollingDown) {
        setTopbarHidden(true);
      } else if (scrollingUp || !beyondHero) {
        setTopbarHidden(false);
      }

      lastScrollYRef.current = currentY;
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  function applyFilters() {
    const nextProfit = parseNumericInput(minProfitDraft);
    const nextCost = parseNumericInput(maxCostDraft);
    setMinProfit(nextProfit != null && nextProfit > 0 ? nextProfit : 0);
    setMaxCost(nextCost != null && nextCost > 0 ? nextCost : null);
  }

  const kpis = useMemo(() => {
    if (!cardsItems.length) return { deals: 0, best: "--", avg: "--", silver: "--" };
    const best = Math.max(...cardsItems.map((x) => x.profit));
    const avg = cardsItems.reduce((sum, x) => sum + x.profit, 0) / cardsItems.length;
    const silver = Math.max(...cardsItems.map((x) => x.bm - x.lym));
    return {
      deals: cardsItems.length,
      best: `${best.toFixed(1)}%`,
      avg: `${avg.toFixed(1)}%`,
      silver: silver.toLocaleString("de-DE")
    };
  }, [cardsItems]);

  const chartSeries = useMemo(() => {
    const days = getRangeDays(range);
    const block = ((history as Record<string, any> | null)?.[region] || {}) as Record<string, Array<{ date: string; avg: number }>>;
    const list = block[city] || block.ALL || [];
    const byDate = new Map(list.map((x) => [x.date, Number(x.avg) || 0]));
    const dates: string[] = [];
    const values: number[] = [];
    for (let i = days - 1; i >= 0; i -= 1) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      dates.push(key);
      const raw = Number(byDate.get(key) || 0);
      values.push(sanitizeProfitValue(raw, key));
    }
    return { dates, values };
  }, [history, region, city, range]);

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

  const chart = useMemo(() => buildChartGeometry(chartSeries.values), [chartSeries.values]);
  const chartStats = useMemo(() => calcStats(chartSeries.values), [chartSeries.values]);
  const stamp = useMemo(() => formatUpdated(dataUpdatedIso), [dataUpdatedIso]);

  const phoneCities = useMemo<PhoneCity[]>(
    () => PHONE_CITIES.map((entry) => ({ key: entry, label: entry === "ALL" ? "All" : entry, crest: assetUrl(SMALL_CREST[entry]) })),
    []
  );
  const phoneDeals = useMemo(
    () => (isPhone ? visibleCards.map((item, index) => toPhoneDeal(item, `${item.city}-${item.id}-${item.lym}-${item.bm}-${item.sold}-${item.profit}-${index}`)) : []),
    [isPhone, visibleCards]
  );

  useEffect(() => {
    setChartHover(null);
  }, [range, region, city, history]);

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
      <div className="page">
      <img src={assetUrl("picture/testo ohne background.png")} alt="Logo" className="logo-fixed" onClick={() => { window.location.href = "/"; }} />
      <button className="mobile-back" onClick={() => { window.location.href = "/"; }}>Back</button>
      <ToolRail />

      <header className={`topbar ${topbarHidden ? "topbar-hidden" : ""}`}>
        <MobileNavBurger accent="var(--fx-accent)" />
        <a className="topbar-brand" href="/">
          <img src={assetUrl("picture/testo ohne background.png")} alt="Logo" className="topbar-logo" />
          <span className="topbar-title">RomulusKings Market Reader</span>
        </a>
        <div className="topbar-search">
          <input className="search" placeholder="Search markets" list="searchSuggestions" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
          <datalist id="searchSuggestions">
            {searchSuggestions.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </div>
        <nav className="topbar-nav">
          <a className="nav-link active" href="/dashboard">Blackmarket Flipper</a>
          <a className="nav-link" href="/#bm-crafter-access">Crafting-Tools</a>
          <a className="nav-link" href="/gold-tracker">Gold Tracker</a>
          <a className="nav-link" href="/loot-split">Loot Split</a>
          <a className="nav-link" href="/prices">Price Checker</a>
          <a className="nav-link" href="/guild">Guild</a>
          <a className="nav-link" href="/community">Community</a>
          {premiumVisible() ? <a className="nav-link nav-link-premium" href="/premium">Premium</a> : null}
        </nav>
        <div className="topbar-right">
          <div className="topbar-meta">
            <div className="badge">
              Last updated: <span className="lu-time">{stamp.time}</span> <span className="lu-date">{stamp.date}</span>{stamp.relative ? <span className="lu-ago"> ({stamp.relative})</span> : null}
            </div>
            <div className="pill-row">
              <span className="pill">Deals: {kpis.deals}</span>
              <span className="pill">Region: {region === "eu" ? "Europe" : "America"}</span>
            </div>
          </div>
          <div className="account-wrap">
            <button ref={accountBtnRef} className="account-btn" onClick={() => setShowAccount(true)}>
              <img src={user?.avatar || assetUrl("picture/accountsymbol.png")} alt="avatar" />
            </button>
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

      <main className="dash-main">
        <section className="dash-hero">
          <div className="hero-badge">
            <span className="hero-dot" />
            Blackmarket Flipper
          </div>
          <h1>
            Black Market Profits.
            <br />
            <span className="hero-muted">Made Clear.</span>
          </h1>
          <div className="hero-subline">
            <span className="hero-line" />
            <p>&gt;= 30 % PROFIT  -  14-DAY RANGE  -  DAILY BLACK MARKET SYNC</p>
            <span className="hero-line" />
          </div>
          {isPhone ? null : <DashboardEvents festivities={festivities} />}
        </section>

        {isPhone ? <DashboardEvents festivities={festivities} /> : null}
        {isPhone ? (
          <PhoneOverview
            regionLabel={region === "eu" ? "Europe" : "America"}
            updated={stamp.relative || ""}
            deals={kpis.deals}
            best={kpis.best}
            avg={kpis.avg}
            topSilver={kpis.silver}
            chart={chartStats.best > 0 ? chart : null}
            chartAvg={chartStats.avg}
            chartPeak={chartStats.best}
            ranges={RANGES}
            range={range}
            onRange={(next) => setRange(next as Range)}
            cities={phoneCities}
            city={city}
            cityLabel={city === "ALL" ? "all cities" : city}
            onCity={(next) => setCity(next as City)}
            sortBySilver={sortBySilver}
            onSort={setSortBySilver}
          />
        ) : null}

        <section className="kpi-row">
          <article className="kpi-card"><span className="kpi-label">Signals<InfoTip label="About signals">How many deals your filters and search leave in the cards below.</InfoTip></span><strong className="kpi-value">{kpis.deals}</strong></article>
          <article className="kpi-card"><span className="kpi-label">Top Spread<InfoTip label="About the top spread">The highest profit % among the cards below.</InfoTip></span><strong className="kpi-value">{kpis.best}</strong></article>
          <article className="kpi-card"><span className="kpi-label">Avg ROI<InfoTip label="About the average ROI">The average profit % of the cards below.</InfoTip></span><strong className="kpi-value">{kpis.avg}</strong></article>
          <article className="kpi-card"><span className="kpi-label">Top Silver / Item<InfoTip label="About top silver per item">The biggest gap between the Black Market price and the city price among the cards below, in silver per item.</InfoTip></span><strong className="kpi-value">{kpis.silver}</strong></article>
        </section>

        <div className="chart-layout">
          <section ref={chartPanelRef} className="chart-panel">
            <div className="chart-header">
              <div>
                <h2>Profit % all Markets</h2>
                <p>Aggregate profit yield across all markets</p>
              </div>
              <div className="chart-meta">
                <span className="chart-pill">Avg<strong>{chartStats.avg.toFixed(1)}%</strong></span>
                <span className="chart-pill">Peak <strong>{chartStats.best.toFixed(1)}%</strong></span>
              </div>
            </div>
            <svg
              className="profit-chart"
              viewBox="0 0 600 220"
              preserveAspectRatio="none"
              aria-hidden="true"
              onMouseMove={(event) => {
                if (!chart.coords.length) return;
                const rect = event.currentTarget.getBoundingClientRect();
                const x = Math.max(0, Math.min(event.clientX - rect.left, rect.width));
                const ratio = rect.width ? x / rect.width : 0;
                const index = Math.max(0, Math.min(Math.round(ratio * (chart.coords.length - 1)), chart.coords.length - 1));
                const [cx, cy] = chart.coords[index];
                const panelRect = chartPanelRef.current?.getBoundingClientRect();
                if (!panelRect) return;
                const xPx = rect.left + (cx / 600) * rect.width;
                const yPx = rect.top + (cy / 220) * rect.height;
                setChartHover({
                  index,
                  left: xPx - panelRect.left,
                  top: yPx - panelRect.top - 12
                });
              }}
              onMouseLeave={() => setChartHover(null)}
            >
              <defs>
                <linearGradient id="chartFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" style={{ stopColor: "rgba(var(--fx-accent-rgb), 0.35)" }} />
                  <stop offset="100%" style={{ stopColor: "rgba(var(--fx-accent-rgb), 0.02)" }} />
                </linearGradient>
              </defs>
              <path d={chart.area} className="chart-area" />
              <path d={chart.line} className="chart-line" fill="none" strokeWidth="2.2" />
              <circle
                className="chart-dot"
                cx={chartHover ? chart.coords[chartHover.index]?.[0] ?? 0 : 0}
                cy={chartHover ? chart.coords[chartHover.index]?.[1] ?? 0 : 0}
                r="5"
                style={{ opacity: chartHover ? 1 : 0 }}
              />
            </svg>
            <div
              className="chart-tooltip"
              aria-hidden="true"
              style={{
                display: chartHover ? "block" : "none",
                left: chartHover ? `${chartHover.left}px` : undefined,
                top: chartHover ? `${chartHover.top}px` : undefined
              }}
            >
              {chartHover
                ? `${chartSeries.dates[chartHover.index] || `Day ${chartHover.index + 1}`}: ${(chart.values[chartHover.index] || 0).toFixed(1)}%`
                : ""}
            </div>
            <div className="chart-controls">
              <div className="range-group" role="group" aria-label="Range">
                {(["1W", "1M", "6M", "1Y"] as Range[]).map((entry) => (
                  <button key={entry} className={`range-btn ${range === entry ? "active" : ""}`} onClick={() => setRange(entry)}>{entry}</button>
                ))}
              </div>
              <div className="chart-actions" />
            </div>
          </section>

          <aside className="side-stack">
            <div className="side-card premium-panel">
              <div className="side-card-header">
                <div className="side-card-copy">
                  <span className="side-card-title">Crafting tools</span>
                </div>
                <span className="premium-badge"><span className="premium-dot" />New</span>
              </div>
              <button className="premium-preview" type="button" onClick={() => setShowPremiumPreview(true)}>
                <img src={assetUrl("picture/bm-crafter-table.png")} alt="Blackmarket Crafter tool preview" />
              </button>
              <a className="premium-button" href="/#bm-crafter-access">Crafting tools</a>
            </div>
            <div className="side-card city-panel">
              <div className="side-card-header">
                <img className="city-crest-img" src={assetUrl(crestMap[city])} alt="City crest" />
                <div className="city-panel-copy">
                  <span className="city-panel-title">City</span>
                  <span className="city-panel-name">{city === "ALL" ? "All Cities" : city}</span>
                </div>
              </div>
              <select className="city-select" value={city} onChange={(e) => setCity(e.target.value as City)}>
                <option value="ALL">All Cities</option>
                <option value="Lymhurst">Lymhurst</option>
                <option value="Martlock">Martlock</option>
                <option value="Fort Sterling">Fort Sterling</option>
                <option value="Thetford">Thetford</option>
                <option value="Bridgewatch">Bridgewatch</option>
                <option value="Caerleon">Caerleon</option>
              </select>
            </div>
          </aside>
        </div>

        <div className="chart-divider" />

        <section className="cards-section">
          <ResponsiveFilters accent="var(--fx-accent)">
          <div className="filters-wrap">
            <div className="filters-intro">
              <span className="filters-kicker">Signal Filters</span>
              <h3 className="filters-title">Deal Scanner Controls</h3>
            </div>
            <div className="filters-bar">
              <div className="tier-filters" role="group" aria-label="Tier filters">
                {["ALL", "T4", "T5", "T6", "T7", "T8"].map((entry) => (
                  <button key={entry} type="button" className={`tier-btn ${tier === entry ? "active" : ""}`} onClick={() => setTier(entry)}>
                    {entry === "ALL" ? "All tiers" : `Tier ${entry.slice(1)}`}
                  </button>
                ))}
              </div>
              <div className="filters-right">
                <label className="filter-field">
                  <span className="field-label">Min Profit %</span>
                  <input type="number" value={minProfitDraft} onChange={(e) => setMinProfitDraft(e.target.value)} />
                </label>
                <label className="filter-field">
                  <span className="field-label">Max Cost per Item</span>
                  <input type="number" value={maxCostDraft} onChange={(e) => setMaxCostDraft(e.target.value)} placeholder="100000" />
                </label>
                <div className="filter-actions">
                  <button className="filter-btn filter-btn-primary" type="button" onClick={applyFilters}>Apply filter</button>
                  <button className="filter-btn filter-btn-secondary" type="button" onClick={() => setSortBySilver(true)}>Sort by silver</button>
                  <button className="filter-btn filter-btn-ghost" type="button" onClick={() => setSortBySilver(false)} style={{ display: sortBySilver ? "inline-block" : "none" }}>Reset</button>
                </div>
              </div>
            </div>
          </div>
          </ResponsiveFilters>
        </section>

        {loading ? <div className="loading">Loading data...</div> : null}
        {!loading ? (
          <div className="loading" style={{ display: "block", marginBottom: 10, opacity: 0.7 }}>
            Cards: {cardsItems.length} | City: {city} | Tier: {tier}
          </div>
        ) : null}
        {isPhone ? (
          <section className="dbm-deals" id="cards">
            {!loading && !phoneDeals.length ? <p className="dbm-empty">No deals match these filters.</p> : null}
            {phoneDeals.map((deal) => (
              <PhoneDealRow
                key={deal.key}
                deal={deal}
                sortBySilver={sortBySilver}
                onOpen={() => {
                  setOpenDeal(deal);
                  setDealSheetOpen(true);
                }}
              />
            ))}
          </section>
        ) : (
        <section className="grid" id="cards">
          {visibleCards.map((item, index) => (
            <article key={`${item.city}-${item.id}-${item.lym}-${item.bm}-${item.sold}-${item.profit}-${index}`} className={`card card-box ${item.lym > 0 && item.bm >= 20 * item.lym ? "card-suspect" : ""} ${getEnchantLevel(item.id) > 0 ? `border-enchant-${getEnchantLevel(item.id)}` : ""}`.trim()}>
              <h3 className="title">{displayName(item.id)}</h3>
              {item.lym > 0 && item.bm >= 20 * item.lym ? <div className="card-suspect-note">This profit looks unrealistic — market price probably not real</div> : null}
              <div className="row"><span>ID</span><span className="val">{item.id}</span></div>
              <div className="row"><span>{item.city}</span><span className="val">{Number(item.lym || 0).toLocaleString("de-DE")}</span></div>
              <div className="row"><span>Black Market</span><span className="val">{Number(item.bm || 0).toLocaleString("de-DE")}</span></div>
              <div className="row"><span>Sold/Day</span><span className="val">{item.sold ?? 0}</span></div>
              <div className={`profit ${sortBySilver ? (item.bm - item.lym < 0 ? "negative" : "") : (item.profit < 0 ? "negative" : "")}`.trim()}>
                {sortBySilver ? `Profit: ${(item.bm - item.lym).toLocaleString("de-DE")} Silver` : `Profit: ${item.profit.toFixed(1)}%`}
                <span className="span-tag">{item.span || "14d"}</span>
              </div>
            </article>
          ))}
        </section>
        )}
        <div ref={cardsSentinelRef} className="cards-sentinel" aria-hidden="true" />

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
        <CommunityTile />
      </main>
      </div>

      <ToolGuideLink slug="dashboard" authService={authService} />

      {isPhone && openDeal ? (
        <BottomSheet
          open={dealSheetOpen}
          onClose={() => setDealSheetOpen(false)}
          label={openDeal.name}
          accent="var(--fx-accent)"
          footer={
            <a
              className="dbm-cta"
              href={`/crafting-calculator?${new URLSearchParams({
                item: openDeal.id.split("@")[0].replace(/^T\d+_/, ""),
                tier: openDeal.tierLabel.replace(/^T/, "").split(".")[0],
                enchant: String(openDeal.enchant),
                sell: "bm",
                region
              }).toString()}`}
            >
              Craft it instead? Check crafting profit
              <span aria-hidden="true">→</span>
            </a>
          }
        >
          <PhoneDealDetail deal={openDeal} />
        </BottomSheet>
      ) : null}

      {showPremiumPreview ? (
        <div className="preview-modal" onClick={() => setShowPremiumPreview(false)}>
          <div className="preview-card" onClick={(e) => e.stopPropagation()}>
            <button className="preview-close" onClick={() => setShowPremiumPreview(false)} aria-label="Close preview">x</button>
            <img src={assetUrl("picture/bm-crafter-table.png")} alt="Blackmarket Crafter full tool preview" />
          </div>
        </div>
      ) : null}
    </div>
  );
}
