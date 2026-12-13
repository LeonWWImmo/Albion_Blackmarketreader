import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useSearchParams } from "react-router-dom";
import { assetUrl, onItemIconError } from "@shared/assets/assets";
import { createAuthService, type AuthService } from "@shared/auth/authService";
import { isGuest, buildGuestProfile, enterGuest, exitGuest } from "@shared/auth/guestMode";
import { RegionService } from "@shared/region/regionService";
import { formatUpdated } from "@shared/time/lastUpdated";
import { LastUpdatedBadge } from "@shared/time/LastUpdatedBadge";
import { premiumVisible } from "@shared/premium/premium";
import { BLACK_MARKET, mergeBuyMap, mergeCities, mergeCityMap, sourceOf, useLiveMode, type LiveMode, type LiveSnapshot, type PriceSource } from "@shared/live/liveData";
import { LiveModeSwitch } from "@shared/live/LiveModeSwitch";
import { useSeo } from "../../shared/seo/useSeo";
import { SeoHeading } from "../../shared/seo/SeoHeading";
import { JournalControls, MobileNavBurger, ToolNav, NumberStepper, professionForItem, resolveJournalProfit, useJournals, useSessionState, GuestSignInLink, exitGuestToLogin, CommunityTile, useFactionTheme, hasChosenFaction, markFactionChosen, StylePicker, RegionPicker, needsRegionChoice, ResponsiveFilters, BottomSheet, useMediaQuery, PHONE_QUERY, useFestivities, DailyBonusInfo, craftBonusPercentFor, craftCategoryOf, craftCategoryLabel, nextDailyReset } from "../../shared";
import "../bm-crafter/ui/bmCrafter.css";
import "./craftingCalculator.css";
import {
  buildMaterialItemId,
  calculateEconomics,
  clampNumber,
  getBonusCityForItem,
  KNOWN_CITIES,
  MATERIAL_BASES,
  normalizeResultPriceEntry,
  resolveArtefactPriceByCity,
  resolvePriceByCity,
  resolveResultPrice
} from "./craftingCalculator.logic";
import {
  DEFAULT_HIDEOUT_POWER,
  DEFAULT_ZONE_QUALITY,
  MAX_HIDEOUT_POWER,
  MAX_ZONE_QUALITY,
  MIN_HIDEOUT_POWER,
  MIN_ZONE_QUALITY,
  stationReturnRate,
  type StationKind
} from "@shared/albion/stationBonus";
import { SpecsModal } from "./specs/SpecsModal";
import { CraftRowDetail, type PriceLine, type Tone } from "./CraftRowDetail";
import { ItemPicker, type PickerCategory } from "./ItemPicker";
import { ShareLinkButton } from "./ShareLinkButton";
import {
  applyFocusEfficiency,
  computeCraftBaseFocus,
  computeFocusEfficiency,
  resolveSpecKey
} from "./specs/data";
import { useCraftingSpecs } from "./specs/useCraftingSpecs";
import { ToolGuideLink } from "@shared/content/ToolGuideLink";
import { RegionSwitch } from "@shared/ui/RegionSwitch";
import { sanitizeAvatarUrl } from "@shared/account/avatarUrl";
import { PriceCoverage } from "@shared/account/PriceCoverage";
import { PremiumSection } from "@shared/premium/PremiumSection";
import { AccountSecurity } from "@shared/account/AccountSecurity";
import { InfoTip } from "@shared/ui/InfoTip";

type MarketRegion = "eu" | "us";

// The Crafting Calculator shows one item, whose single journal always applies — no per-profession
// opt-out (unlike nothing; matches the BM Crafter which also counts all). Ownership is always on.
const ALL_JOURNALS_OWNED = { warrior: true, hunter: true, mage: true, toolmaker: true } as const;

type UserState = {
  id: string;
  email: string | null;
  avatar: string;
  region: MarketRegion | null;
};

type MaterialDraft = {
  key: string;
  name: string;
  qty: number;
  price: number;
  isArtifact: boolean;
  isRequired: boolean;
};

type CraftingItem = {
  id: string;
  name: string;
  categoryKey?: string;
  materials?: Array<{ itemId?: string; id?: string; name?: string; qty?: number }>;
  artifact?: string | null;
  artifactId?: string | null;
};

type TableRow = {
  key: string;
  uid: string;
  mat1: string;
  mat2: string;
  artefact: string;
  tax: string;
  market: string;
  profit: string;
  gain: string;
  focus: string;
};

type TableSection = {
  key: string;
  label: string;
  fogClass: string;
  stripClass: string;
  rows: TableRow[];
};

type RowEdit = {
  mat1: number;
  mat2: number;
  artefact: number;
  tax: number;
  market: number;
  sold: number;
};

type MaterialsCityPayload = {
  items?: Array<{ itemId?: string; prices?: Record<string, number> }>;
};

type ArtefactsPayload = {
  items?: Array<{ itemId?: string; city?: string; price?: number }>;
};

type ResultItem = {
  city?: string;
  id?: string;
  itemId?: string;
  baseId?: string;
  price?: number;
  prices?: Record<string, number>;
  lym?: number;
  bm?: number;
  sold?: number;
};

declare global {
  interface Window {
    env?: {
      SUPABASE_URL?: string;
      SUPABASE_ANON_KEY?: string;
    };
  }
}

const CITY_FILTER_OPTIONS = [...KNOWN_CITIES] as const;
const SELL_CITY_OPTIONS = [...KNOWN_CITIES, "Black Market"] as const;
const BASE_PRODUCTION_BONUS = 18;
const BONUS_CITY_PRODUCTION_BONUS = 15;
const FOCUS_PRODUCTION_BONUS = 59;

const allowedAvatars = [
  "/picture/accountsymbol.png",
  "/picture/Bridgewatch.png",
  "/picture/Carleon.png",
  "/picture/Martlockwappen.png",
  "/picture/Lymhurstwappen.png",
  "/picture/Thefortwappen.png",
  "/picture/Fortsterlingwappen.png"
];

const TABLE_SECTIONS: TableSection[] = [
  {
    key: "t4",
    label: "TIER 4 ADEPT_CLASS",
    fogClass: "fog-t4",
    stripClass: "bg-t4-blue",
    rows: [
      { key: "t4-0", uid: "T4.0", mat1: "1.2k", mat2: "840", artefact: "0", tax: "420", market: "12.5k", profit: "10.0k", gain: "80.3%", focus: "54" },
      { key: "t4-1", uid: "T4.1", mat1: "2.9k", mat2: "1.6k", artefact: "0", tax: "850", market: "21.0k", profit: "15.7k", gain: "74.6%", focus: "94" },
      { key: "t4-2", uid: "T4.2", mat1: "6.4k", mat2: "4.2k", artefact: "0", tax: "1.2k", market: "48.0k", profit: "36.2k", gain: "75.4%", focus: "164" },
      { key: "t4-3", uid: "T4.3", mat1: "24.2k", mat2: "18.5k", artefact: "0", tax: "4.5k", market: "152k", profit: "104k", gain: "68.4%", focus: "287" },
      { key: "t4-4", uid: "T4.4", mat1: "124k", mat2: "98k", artefact: "42k", tax: "18k", market: "820k", profit: "538k", gain: "65.6%", focus: "503" }
    ]
  },
  {
    key: "t5",
    label: "TIER 5 EXPERT_CLASS",
    fogClass: "fog-t5",
    stripClass: "bg-t5-red",
    rows: [
      { key: "t5-0", uid: "T5.0", mat1: "8.4k", mat2: "6.2k", artefact: "0", tax: "2.4k", market: "42k", profit: "25k", gain: "59.5%", focus: "94" },
      { key: "t5-1", uid: "T5.1", mat1: "18k", mat2: "14k", artefact: "0", tax: "5.2k", market: "98k", profit: "60k", gain: "61.2%", focus: "164" },
      { key: "t5-2", uid: "T5.2", mat1: "45k", mat2: "32k", artefact: "0", tax: "12k", market: "240k", profit: "151k", gain: "63%", focus: "287" },
      { key: "t5-3", uid: "T5.3", mat1: "112k", mat2: "88k", artefact: "0", tax: "24k", market: "620k", profit: "396k", gain: "63.8%", focus: "503" },
      { key: "t5-4", uid: "T5.4", mat1: "410k", mat2: "295k", artefact: "120k", tax: "65k", market: "2.4M", profit: "1.5M", gain: "62%", focus: "880" }
    ]
  },
  {
    key: "t6",
    label: "TIER 6 MASTER_CLASS",
    fogClass: "fog-t6",
    stripClass: "bg-t6-orange",
    rows: [
      { key: "t6-0", uid: "T6.0", mat1: "12k", mat2: "8.4k", artefact: "0", tax: "8.5k", market: "112k", profit: "83k", gain: "74%", focus: "164" },
      { key: "t6-1", uid: "T6.1", mat1: "32k", mat2: "24k", artefact: "0", tax: "14k", market: "310k", profit: "240k", gain: "77%", focus: "287" },
      { key: "t6-2", uid: "T6.2", mat1: "84k", mat2: "62k", artefact: "0", tax: "32k", market: "820k", profit: "642k", gain: "78%", focus: "503" },
      { key: "t6-3", uid: "T6.3", mat1: "320k", mat2: "280k", artefact: "0", tax: "120k", market: "2.2M", profit: "1.4M", gain: "63%", focus: "880" },
      { key: "t6-4", uid: "T6.4", mat1: "1.1M", mat2: "820k", artefact: "440k", tax: "210k", market: "8.4M", profit: "5.8M", gain: "69%", focus: "1539" }
    ]
  },
  {
    key: "t7",
    label: "TIER 7 GRANDMASTER_CLASS",
    fogClass: "fog-t7",
    stripClass: "bg-t7-yellow",
    rows: [
      { key: "t7-0", uid: "T7.0", mat1: "42k", mat2: "32k", artefact: "0", tax: "35k", market: "420k", profit: "311k", gain: "74%", focus: "287" },
      { key: "t7-1", uid: "T7.1", mat1: "110k", mat2: "85k", artefact: "0", tax: "62k", market: "1.1M", profit: "843k", gain: "76%", focus: "503" },
      { key: "t7-2", uid: "T7.2", mat1: "280k", mat2: "210k", artefact: "0", tax: "110k", market: "2.4M", profit: "1.8M", gain: "75%", focus: "880" },
      { key: "t7-3", uid: "T7.3", mat1: "840k", mat2: "650k", artefact: "0", tax: "320k", market: "7.8M", profit: "5.9M", gain: "75%", focus: "1539" },
      { key: "t7-4", uid: "T7.4", mat1: "2.4M", mat2: "1.9M", artefact: "1.2M", tax: "620k", market: "22M", profit: "15.8M", gain: "71%", focus: "2694" }
    ]
  },
  {
    key: "t8",
    label: "TIER 8 ELDER_CLASS",
    fogClass: "fog-t8",
    stripClass: "bg-t8-silver",
    rows: [
      { key: "t8-0", uid: "T8.0", mat1: "95k", mat2: "82k", artefact: "0", tax: "65k", market: "1.1M", profit: "858k", gain: "78%", focus: "503" },
      { key: "t8-1", uid: "T8.1", mat1: "340k", mat2: "290k", artefact: "0", tax: "140k", market: "3.2M", profit: "2.4M", gain: "75%", focus: "880" },
      { key: "t8-2", uid: "T8.2", mat1: "920k", mat2: "810k", artefact: "0", tax: "380k", market: "9.5M", profit: "7.3M", gain: "76%", focus: "1539" },
      { key: "t8-3", uid: "T8.3", mat1: "2.8M", mat2: "2.4M", artefact: "0", tax: "1.1M", market: "32M", profit: "25.7M", gain: "80%", focus: "2694" },
      { key: "t8-4", uid: "T8.4", mat1: "1.2M", mat2: "1.1M", artefact: "3.5M", tax: "850k", market: "44.2M", profit: "37.5M", gain: "84.8%", focus: "4714" }
    ]
  }
];

function readStoredRegion(): MarketRegion | null {
  const stored = (localStorage.getItem("region") || "").toLowerCase();
  return stored === "eu" || stored === "us" ? stored : null;
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-US").format(Math.round(value || 0));
}

function formatMaybeNumber(value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "-";
  return formatNumber(value);
}

function formatCompact(value: number): string {
  const num = Number(value) || 0;
  const abs = Math.abs(num);
  if (abs >= 1000000) return `${(num / 1000000).toFixed(1).replace(/\.0$/, "")}M`;
  if (abs >= 1000) return `${(num / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return String(Math.round(num));
}

function formatCompactOrDash(value: number): string {
  return Number(value) > 0 ? formatCompact(value) : "-";
}

/**
 * Crafting fame = total material count × tier factor × 2^enchant.
 * Tier factors are the per-item-value fame multipliers from the source workbook
 * (Fame = itemValue × factor, where itemValue = sum of material quantities).
 * Verified: 2H Bow (32 mats) → T4.0 = 32×22.5 = 720, T7.0 = 32×645 = 20640, T8.4 = 32×1395×16 = 714240.
 */
const CRAFT_FAME_FACTOR_BY_TIER: Record<number, number> = {
  4: 22.5,
  5: 90,
  6: 270,
  7: 645,
  8: 1395,
};

function parseCompactNumber(value: string): number {
  const raw = String(value || "").trim().toLowerCase().replace(/,/g, "");
  if (!raw) return 0;
  if (raw.endsWith("k")) return (Number.parseFloat(raw) || 0) * 1000;
  if (raw.endsWith("m")) return (Number.parseFloat(raw) || 0) * 1000000;
  return Number.parseFloat(raw) || 0;
}

function parseTierEnchant(uid: string): { tier: number; enchant: number } {
  const m = String(uid || "").match(/^T?(\d+)(?:\.(\d+))?/i);
  const tier = m ? Number(m[1]) : 4;
  const enchant = m && m[2] ? Number(m[2]) : 0;
  return { tier: Number.isFinite(tier) ? tier : 4, enchant: Number.isFinite(enchant) ? enchant : 0 };
}

function rowTierFromKey(rowKey: string): number {
  const row = TABLE_SECTIONS.flatMap((section) => section.rows).find((entry) => entry.key === rowKey);
  if (!row) return 4;
  return parseTierEnchant(row.uid).tier;
}

function normalizeSearchText(value: string): string {
  return String(value || "")
    .toLowerCase()
    .replace(/[_\-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function scoreSearchItem(item: CraftingItem, query: string): number {
  const q = normalizeSearchText(query);
  if (!q) return 0;

  const name = normalizeSearchText(item.name);
  const id = normalizeSearchText(item.id);
  const combined = `${name} ${id}`.trim();
  const tokens = q.split(" ").filter(Boolean);
  if (!tokens.length) return 0;

  // Require every token to appear in name or id.
  const allTokensMatch = tokens.every((token) => combined.includes(token));
  if (!allTokensMatch) return 0;

  let score = 0;
  if (name === q || id === q) score += 1000;
  if (name.startsWith(q)) score += 700;
  if (id.startsWith(q)) score += 650;
  if (name.includes(q)) score += 420;
  if (id.includes(q)) score += 380;

  for (const token of tokens) {
    if (name.startsWith(token)) score += 120;
    if (id.startsWith(token)) score += 110;
    if (name.includes(token)) score += 70;
    if (id.includes(token)) score += 60;
  }

  // Slight preference for shorter names when scores are close.
  score -= Math.min(name.length, 80) * 0.5;
  return score;
}

function normalizeCityName(raw: string | null): string {
  const text = String(raw || "").trim().toLowerCase();
  if (!text || text === "all" || text === "all cities") return "ALL";
  const hit = KNOWN_CITIES.find((city) => city.toLowerCase() === text);
  return hit || "ALL";
}

function getStoredCity(keys: string[], fallback = "Lymhurst"): string {
  for (const key of keys) {
    const city = normalizeCityName(localStorage.getItem(key));
    if (KNOWN_CITIES.includes(city)) return city;
  }
  return fallback;
}

function buildCraftedItemId(baseId: string, tier: number, enchant: number): string {
  const root = `T${tier}_${baseId}`;
  return enchant > 0 ? `${root}@${enchant}` : root;
}

async function loadResultsByRegion(region: MarketRegion): Promise<ResultItem[]> {
  const all: ResultItem[] = [];

  try {
    const response = await fetch(`/data/crafting-results-${region}.json`);
    if (response.ok) {
      const payload = await response.json();
      const items = Array.isArray(payload?.items) ? payload.items : [];
      if (items.length) {
        const normalized = items
          .map((entry: unknown) => normalizeResultPriceEntry(entry))
          .filter((entry: ResultItem | null): entry is ResultItem => Boolean(entry));
        all.push(...normalized);
      }
    }
  } catch {
    // keep loading the Black Market shards below
  }

  // The shards the Dashboard uses. (results-crafting-<region>.js was the same prices as the JSON
  // above, row by row, and is no longer made; results.js / results-eu.js do not exist.)
  const files = region === "eu" ? ["results-eu-1.js", "results-eu-2.js"] : ["results-1.js", "results-2.js"];

  for (const file of files) {
    try {
      const response = await fetch(`/${file}`);
      if (!response.ok) continue;
      const raw = await response.text();
      const start = raw.indexOf("[");
      const end = raw.lastIndexOf("]");
      if (start < 0 || end <= start) continue;
      const parsed = JSON.parse(raw.slice(start, end + 1)) as unknown[];
      if (Array.isArray(parsed)) {
        const normalized = parsed
          .map((entry) => normalizeResultPriceEntry(entry))
          .filter((entry: ResultItem | null): entry is ResultItem => Boolean(entry));
        all.push(...normalized);
      }
    } catch {
      // ignore broken shard files and keep loading others
    }
  }

  return all;
}


function useRegion(): [MarketRegion, (next: MarketRegion) => void] {
  const [service] = useState(() => new RegionService("eu"));
  const [region, setRegion] = useState<MarketRegion>(service.getRegion());

  useEffect(() => {
    const off = service.subscribe((next) => setRegion(next as MarketRegion));
    return () => {
      off();
      service.destroy();
    };
  }, [service]);

  // Stable across renders: the sign-in effect depends on it, and a new function every render
  // re-ran that effect on every render, which re-rendered again (about 100 runs a second).
  const update = useCallback((next: MarketRegion) => service.setRegion(next), [service]);
  return [region, update];
}

/** A crafted item's daily price per city, from its rows of crafting-results (the cheapest per city). */
function dailyCityRecord(matches: ResultItem[]): Record<string, number> {
  const record: Record<string, number> = {};
  const add = (city: string, price: number) => {
    if (city && price > 0 && (!record[city] || price < record[city])) record[city] = price;
  };
  for (const entry of matches) {
    for (const [city, price] of Object.entries(entry.prices ?? {})) add(city, Number(price) || 0);
    if (entry.city) add(String(entry.city), Number(entry.price || 0));
  }
  return record;
}

/** Premium live prices: a crafted item's sell price in a city (or anywhere), with its source. */
function liveMarketPrice(matches: ResultItem[], snap: LiveSnapshot, id: string, city: string, mode: LiveMode): { price: number; source?: PriceSource } {
  const merged = mergeCities(dailyCityRecord(matches), snap, id, KNOWN_CITIES, mode);
  const exact = resolvePriceByCity(merged.prices, city);
  const price = exact > 0 ? exact : resolvePriceByCity(merged.prices, "ALL");
  return { price, source: sourceOf(merged.prices, merged.sources, exact > 0 ? city : "ALL", price) };
}

export function CraftingCalculatorPage() {
  const [savedRegion, saveRegion] = useRegion();
  // A shared link shows the prices of the server it was made on, without changing the region the
  // visitor has saved for every tool. Their own region switch ends that and saves as usual.
  const [linkRegionView, setLinkRegionView] = useState<MarketRegion | null>(() => {
    const fromLink = new URLSearchParams(window.location.search).get("region");
    return fromLink === "eu" || fromLink === "us" ? fromLink : null;
  });
  const region = linkRegionView ?? savedRegion;
  const setRegion = useCallback(
    (next: MarketRegion) => {
      setLinkRegionView(null);
      saveRegion(next);
    },
    [saveRegion]
  );
  // Whether the region is settled (chosen, saved, on the account or from the link). Until then it
  // stays out of the address: a reload with the default written into it would look like a shared
  // link and skip the first-visit question.
  const [regionSettled, setRegionSettled] = useState(() => linkRegionView !== null || readStoredRegion() !== null);
  // Cities that came with a shared link. They start the page (no flash of the visitor's own) and
  // are not saved over the visitor's own cities until changed here (see the effects below).
  const [linkCityParams] = useState(() => {
    const query = new URLSearchParams(window.location.search);
    const craft = query.get("craftCity");
    const sell = query.get("sell");
    return {
      craft: craft && (CITY_FILTER_OPTIONS as readonly string[]).includes(craft) ? craft : null,
      sell: sell === "bm" ? "Black Market" : sell && (KNOWN_CITIES as readonly string[]).includes(sell) ? sell : null
    };
  });
  const linkCities = useRef<{ craft: string | null; sell: string | null }>({ ...linkCityParams });
  const [craftCity, setCraftCity] = useState<string>(() => linkCityParams.craft ?? getStoredCity(["craftCity", "selectedCity", "city", "cityFilter", "currentCity"]));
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
  const accountPanelRef = useRef<HTMLDivElement | null>(null);
  const accountBtnRef = useRef<HTMLButtonElement | null>(null);
  const profileChannelRef = useRef<BroadcastChannel | null>(null);

  useSeo({
    title: "Albion Online Crafting Calculator | Blackmarket Reader",
    description:
      "Albion Online Crafting Calculator with city prices, artefacts, return rate, Black Market selling, and profit breakdowns for crafted gear.",
    keywords:
      "Albion Online Crafting Calculator, Albion crafting calculator, Albion artifact crafting, Albion profit calculator, Albion black market crafting",
    canonical: "https://blackmarketreader.com/crafting-calculator",
    ogTitle: "Albion Online Crafting Calculator | Blackmarket Reader",
    ogDescription:
      "Calculate Albion Online crafting profit with material prices, return rate, artefacts, and Black Market sell values.",
    ogUrl: "https://blackmarketreader.com/crafting-calculator",
    ogImage: "https://blackmarketreader.com/picture/bm-crafter-table.png",
    twitterTitle: "Albion Online Crafting Calculator | Blackmarket Reader",
    twitterDescription:
      "Calculate Albion Online crafting profit with material prices, return rate, artefacts, and Black Market sell values.",
    twitterImage: "https://blackmarketreader.com/picture/bm-crafter-table.png",
    structuredData: {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: "Crafting Calculator",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      url: "https://blackmarketreader.com/crafting-calculator",
      description:
        "Albion Online crafting calculator for gear profit analysis with city market prices, return rates, artefacts, and Black Market support.",
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "USD"
      }
    }
  });

  const [allItems, setAllItems] = useState<CraftingItem[]>([]);
  const [itemCategories, setItemCategories] = useState<PickerCategory[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  // Height of the sticky table header (one or two text lines, depending on the column widths),
  // so the share button in its corner can sit centred on it.
  const tableHeadRef = useRef<HTMLTableSectionElement | null>(null);
  const [tableHeadHeight, setTableHeadHeight] = useState(44);
  useEffect(() => {
    const head = tableHeadRef.current;
    if (!head || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setTableHeadHeight(Math.round(head.getBoundingClientRect().height) || 44));
    observer.observe(head);
    return () => observer.disconnect();
  }, []);
  const [selectedRowKey, setSelectedRowKey] = useSessionState("cc:selectedRowKey", "t8-4");
  const [selectedItem, setSelectedItem] = useState<CraftingItem | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [searchParams, setSearchParams] = useSearchParams();
  // The region the page was opened with. The address is rewritten below as soon as the item list
  // loads, which can be before the sign-in check asks "did this link bring a region?".
  const [linkRegion] = useState(() => searchParams.get("region"));
  const [materialState, setMaterialState] = useState<MaterialDraft[]>([]);
  const [materialPriceMap, setMaterialPriceMap] = useState<Map<string, Record<string, number>>>(new Map());
  const [artefactPriceMap, setArtefactPriceMap] = useState<Map<string, Record<string, number>>>(new Map());
  const [resultsItems, setResultsItems] = useState<ResultItem[]>([]);
  // Black Market sell prices keyed by full item id (T{tier}_{base}@{enchant}), from the same
  // dataset the Dashboard and BM Crafter use — crafting-results.json has no Black Market prices.
  const [bmSellByItemId, setBmSellByItemId] = useState<Map<string, number>>(new Map());
  // premium: live prices from the 30-minute snapshot (Daily / Live / Live + fill); daily = the maps above
  const live = useLiveMode("crafting", region);
  const materialLive = useMemo(() => mergeCityMap(materialPriceMap, live.snap, live.active, KNOWN_CITIES), [materialPriceMap, live.snap, live.active]);
  const artefactLive = useMemo(() => mergeCityMap(artefactPriceMap, live.snap, live.active, KNOWN_CITIES), [artefactPriceMap, live.snap, live.active]);
  const bmLive = useMemo(() => mergeBuyMap(bmSellByItemId, live.snap, live.active, BLACK_MARKET), [bmSellByItemId, live.snap, live.active]);
  const [rowEdits, setRowEdits] = useState<Record<string, RowEdit>>(() => {
    const entries: Array<[string, RowEdit]> = TABLE_SECTIONS
      .flatMap((section) => section.rows)
      .map((row) => [
        row.key,
        {
          mat1: parseCompactNumber(row.mat1),
          mat2: parseCompactNumber(row.mat2),
          artefact: parseCompactNumber(row.artefact),
          tax: parseCompactNumber(row.tax),
          market: parseCompactNumber(row.market),
          sold: 0
        }
      ]);
    return Object.fromEntries(entries);
  });
  const [usePremium, setUsePremium] = useSessionState("cc:usePremium", true);
  const [useFocus, setUseFocus] = useSessionState("cc:useFocus", false);
  // A daily bonus picked by hand, for the item and the day (reset) it was picked on. Without one
  // the bonus follows today's reported Daily Production Bonuses (see dailyBonusPercent below).
  const [dailyBonusOverride, setDailyBonusOverride] = useSessionState<{ itemId: string | null; percent: number; reset?: number } | null>("cc:dailyBonusOverride", null);
  const [stationKind, setStationKind] = useSessionState<StationKind>("cc:stationKind", "city");
  const [hideoutPower, setHideoutPower] = useSessionState("cc:hideoutPower", DEFAULT_HIDEOUT_POWER);
  const [zoneQuality, setZoneQuality] = useSessionState("cc:zoneQuality", DEFAULT_ZONE_QUALITY);
  const [sellCity, setSellCity] = useState<string>(() => {
    if (linkCityParams.sell) return linkCityParams.sell;
    const stored = localStorage.getItem("sellCity");
    return stored === "Black Market" ? "Black Market" : getStoredCity(["sellCity"], "Lymhurst");
  });
  const [itemValue, setItemValue] = useState(256);
  const [stationFee, setStationFee] = useSessionState("cc:stationFee", 1000);
  const [setupFeePercent, setSetupFeePercent] = useSessionState("cc:setupFeePercent", 2.5);
  const [transactionTaxPercent, setTransactionTaxPercent] = useSessionState("cc:transactionTaxPercent", 4);

  const allTableRows = useMemo(() => TABLE_SECTIONS.flatMap((section) => section.rows), []);
  const selectedRow = useMemo(
    () => allTableRows.find((row) => row.key === selectedRowKey) || allTableRows[allTableRows.length - 1],
    [allTableRows, selectedRowKey]
  );
  const artefactByTier = useMemo<Record<number, number>>(() => {
    const map: Record<number, number> = {};
    for (const section of TABLE_SECTIONS) {
      const firstRow = section.rows[0];
      const tier = parseTierEnchant(firstRow.uid).tier;
      const fromEdits = rowEdits[firstRow.key]?.artefact;
      map[tier] = typeof fromEdits === "number" ? fromEdits : parseCompactNumber(firstRow.artefact);
    }
    return map;
  }, [rowEdits]);
  const selectedRowValues = useMemo<RowEdit>(() => {
    const selectedTier = parseTierEnchant(selectedRow.uid).tier;
    return rowEdits[selectedRow.key] || {
      mat1: parseCompactNumber(selectedRow.mat1),
      mat2: parseCompactNumber(selectedRow.mat2),
      artefact: artefactByTier[selectedTier] ?? parseCompactNumber(selectedRow.artefact),
      tax: parseCompactNumber(selectedRow.tax),
      market: parseCompactNumber(selectedRow.market),
      sold: 0
    };
  }, [rowEdits, selectedRow, artefactByTier]);
  const festivities = useFestivities(region);
  const itemBonusCategory = selectedItem ? craftCategoryOf(selectedItem.id) : null;
  const autoDailyBonus = selectedItem ? craftBonusPercentFor(selectedItem.id, festivities.craftBonuses) : 0;
  // A hand-picked bonus holds for the item it was picked on. While no bonus is reported for the
  // server it holds for every item, as the plain toggle did before the bonus was known.
  // Daily bonuses change at 10:00 UTC, so a value picked by hand ends with the day it was picked on.
  const currentReset = nextDailyReset(festivities.now);
  const dailyBonusIsManual = Boolean(
    dailyBonusOverride &&
      dailyBonusOverride.reset === currentReset &&
      (!festivities.confirmed || dailyBonusOverride.itemId === (selectedItem?.id ?? null))
  );
  const dailyBonusPercent = dailyBonusIsManual && dailyBonusOverride ? dailyBonusOverride.percent : autoDailyBonus;
  const pickDailyBonus = (percent: 10 | 20) => {
    const next = dailyBonusPercent === percent ? 0 : percent;
    setDailyBonusOverride(next === autoDailyBonus && festivities.confirmed ? null : { itemId: selectedItem?.id ?? null, percent: next, reset: currentReset });
  };
  const bonusCity = useMemo(() => getBonusCityForItem(selectedItem), [selectedItem]);
  const isBonusCityActive = Boolean(bonusCity && bonusCity === craftCity);
  const [showSpecsModal, setShowSpecsModal] = useState(false);
  // On a phone the price cells are far too small to edit and the result columns sit off-screen,
  // so a tapped tier opens its breakdown in a bottom sheet with real inputs instead.
  const isPhone = useMediaQuery(PHONE_QUERY);
  const [detailOpen, setDetailOpen] = useState(false);
  useEffect(() => {
    if (!isPhone) setDetailOpen(false);
  }, [isPhone]);
  const specsState = useCraftingSpecs({ authService, enabled: Boolean(user) });
  const activeSpecKey = useMemo(() => resolveSpecKey(selectedItem), [selectedItem]);
  const focusEfficiency = useMemo(
    () => computeFocusEfficiency(specsState.progress, activeSpecKey, selectedItem, allItems),
    [specsState.progress, activeSpecKey, selectedItem, allItems]
  );
  const station = useMemo(
    () => ({ kind: stationKind, hideoutPower, zoneQuality }),
    [stationKind, hideoutPower, zoneQuality]
  );
  // The royal-city specialisation only exists in a royal city; a hideout or island has none.
  const bonusCityApplies = isBonusCityActive && stationKind === "city";
  // Bonuses that are not tied to the station: city specialisation, daily bonus and focus.
  const extraProductionBonus = useMemo(() => {
    return (bonusCityApplies ? BONUS_CITY_PRODUCTION_BONUS : 0)
      + dailyBonusPercent
      + (useFocus ? FOCUS_PRODUCTION_BONUS : 0);
  }, [bonusCityApplies, dailyBonusPercent, useFocus]);
  const returnRatePercent = useMemo(
    () => stationReturnRate({ station, royalBonusPercent: BASE_PRODUCTION_BONUS, extraBonusPercent: extraProductionBonus }) * 100,
    [station, extraProductionBonus]
  );
  const returnRate = useMemo(() => returnRatePercent / 100, [returnRatePercent]);
  const isBlackMarketSell = sellCity === "Black Market";

  // The address follows the item, tier, cities and region on screen, so the current URL opens the
  // same item in the same setup (read back when the page opens: region and cities by the state
  // above, item and tier row by the deep-link effects). Bonuses, specs, premium and typed-in prices
  // stay the visitor's own. Starts once the item list has loaded, after an incoming link has been
  // applied, and replaces the history entry instead of adding one per click.
  const shareQuery = useMemo(() => {
    if (!selectedItem) return null;
    const params = new URLSearchParams({ item: selectedItem.id });
    const row = /^t(\d)-(\d)$/.exec(selectedRowKey);
    if (row) {
      params.set("tier", row[1]);
      params.set("enchant", row[2]);
    }
    params.set("sell", sellCity === "Black Market" ? "bm" : sellCity);
    params.set("craftCity", craftCity);
    if (regionSettled) params.set("region", region);
    return params.toString();
  }, [selectedItem, selectedRowKey, sellCity, craftCity, region, regionSettled]);

  useEffect(() => {
    if (shareQuery === null || shareQuery === window.location.search.replace(/^\?/, "")) return;
    setSearchParams(new URLSearchParams(shareQuery), { replace: true });
  }, [shareQuery, setSearchParams]);
  const effectiveSellCity = isBlackMarketSell ? "Caerleon" : sellCity;
  const effectiveSetupFeePercent = isBlackMarketSell ? 0 : setupFeePercent;
  const selectedItemMaterials = useMemo(
    () => (Array.isArray(selectedItem?.materials) ? selectedItem.materials : []),
    [selectedItem]
  );
  const selectedBaseFocus = useMemo(() => {
    const { tier, enchant } = parseTierEnchant(selectedRow.uid);
    return computeCraftBaseFocus(selectedItemMaterials, tier, enchant);
  }, [selectedItemMaterials, selectedRow.uid]);
  const selectedFocusCost = useMemo(
    () => applyFocusEfficiency(selectedBaseFocus, focusEfficiency),
    [selectedBaseFocus, focusEfficiency]
  );

  useEffect(() => {
    setTransactionTaxPercent(usePremium ? 4 : 8);
  }, [usePremium]);

  useEffect(() => {
    document.body.classList.add("crafting-calculator-body");
    document.body.classList.remove("landing-body");
    document.body.classList.remove("dashboard-body");
    document.body.classList.remove("bm-crafter");
    return () => {
      document.body.classList.remove("crafting-calculator-body");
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
        if (needsRegionChoice(null, linkRegion)) setShowRegionPicker(true);
        else setRegionSettled(true);
        const guestRegion: MarketRegion = readStoredRegion() || guest.region || "eu";
        setUser({
          id: guest.id,
          email: guest.email,
          avatar: sanitizeAvatarUrl(guest.avatar || localStorage.getItem("avatar")),
          region: guestRegion
        });
        saveRegion(guestRegion);
        return;
      }
      exitGuest(); // real session supersedes any stale guest flag (prevents guest UI while logged in)
      const profile = await authService.getUserProfile().catch(() => {
        const currentUser = session.user;
        if (!currentUser) return null;
        const meta = (currentUser.user_metadata || {}) as Record<string, unknown>;
        const regionRaw = String(meta.region || "").toLowerCase();
        const normalizedRegion = regionRaw === "eu" || regionRaw === "us" ? (regionRaw as MarketRegion) : null;
        return {
          id: currentUser.id,
          email: currentUser.email || null,
          emailConfirmed: Boolean(currentUser.email_confirmed_at),
          avatar: typeof meta.avatar === "string" ? meta.avatar : null,
          region: normalizedRegion
        };
      });
      if (cancelled) return;
      if (!profile?.emailConfirmed) {
        await authService.signOut().catch(() => undefined);
        const next = encodeURIComponent(window.location.pathname || "/crafting-calculator");
        window.location.href = `/login?next=${next}`;
        return;
      }
      const safeRegion = readStoredRegion() || profile.region || "eu";
      const storedRegion = readStoredRegion();
      if (needsRegionChoice(profile.region, linkRegion)) setShowRegionPicker(true);
      else setRegionSettled(true);
      setUser({
        id: profile.id,
        email: profile.email,
        avatar: sanitizeAvatarUrl(profile.avatar || localStorage.getItem("avatar")),
        region: safeRegion
      });
      saveRegion(safeRegion);
      // Keep the account in step with a region saved on this device; never with the "eu" fallback
      // or a region that only came with a link.
      if (storedRegion && storedRegion !== profile.region) {
        await authService.updateUserMetadata({ region: safeRegion }).catch(() => undefined);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authService, setRegion]);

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
    (async () => {
      try {
        const response = await fetch("/items-categorized-crafting.json");
        if (!response.ok) return;
        const payload = await response.json();
        const categories = Array.isArray(payload?.categories) ? payload.categories : [];
        const items = categories.flatMap((category: { key?: string; items?: CraftingItem[] }) =>
          (Array.isArray(category.items) ? category.items : []).map((item) => ({ ...item, categoryKey: category.key || "" }))
        );
        setAllItems(items);
        setItemCategories(
          categories
            .filter((category: { key?: string; items?: CraftingItem[] }) => category.key && Array.isArray(category.items) && category.items.length)
            .map((category: { key: string; label?: string }) => ({ key: category.key, label: category.label || category.key }))
        );
        const deepItemId = searchParams.get("item");
        const deepItem = deepItemId ? items.find((item: CraftingItem) => item.id === deepItemId) : null;
        const defaultItem = deepItem || items.find((item: CraftingItem) => item.id === "2H_BOW") || items[0] || null;
        setSelectedItem(defaultItem);
        setSearchTerm("");
      } catch {
        setAllItems([]);
      }
    })();
    // searchParams is read once on mount (deep-link from the BM Crafter); intentionally not a dep.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Deep-link (shared link or the BM Crafter): the tier/enchant row. Region and cities are taken
  // from the link when the state is created, above.
  useEffect(() => {
    // Only real table rows (T4-T8, .0-.4) are taken from a link; anything else keeps the current row.
    const tier = searchParams.get("tier");
    const enchant = searchParams.get("enchant") ?? "0";
    if (tier && /^[4-8]$/.test(tier) && /^[0-4]$/.test(enchant)) setSelectedRowKey(`t${tier}-${enchant}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (linkCities.current.craft !== null) {
      if (craftCity === linkCities.current.craft) return;
      linkCities.current.craft = null;
    }
    localStorage.setItem("craftCity", craftCity);
    localStorage.setItem("selectedCity", craftCity);
    localStorage.setItem("city", craftCity);
  }, [craftCity]);

  useEffect(() => {
    if (linkCities.current.sell !== null) {
      if (sellCity === linkCities.current.sell) return;
      linkCities.current.sell = null;
    }
    localStorage.setItem("sellCity", sellCity);
  }, [sellCity]);

  useEffect(() => {
    (async () => {
      try {
        const response = await fetch(`/data/materials-cities-${region}.json`);
        if (!response.ok) {
          setMaterialPriceMap(new Map());
          return;
        }
        const payload = (await response.json()) as MaterialsCityPayload;
        const map = new Map<string, Record<string, number>>();
        const items = Array.isArray(payload.items) ? payload.items : [];
        items.forEach((entry) => {
          if (entry?.itemId) map.set(entry.itemId, entry.prices || {});
        });
        setMaterialPriceMap(map);
      } catch {
        setMaterialPriceMap(new Map());
      }
    })();
  }, [region]);

  useEffect(() => {
    (async () => {
      try {
        const rows = await loadResultsByRegion(region);
        setResultsItems(rows);
      } catch {
        setResultsItems([]);
      }
    })();
  }, [region]);

  // Black Market sell prices (same source as Dashboard / BM Crafter). Items are
  // [itemId, bmPrice, soldPerDay] tuples keyed by full item id.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/data/bm-crafter-${region}.json`);
        const payload = res.ok ? await res.json() : null;
        if (cancelled) return;
        const items = Array.isArray(payload?.items) ? payload.items : [];
        const map = new Map<string, number>();
        for (const entry of items) {
          if (!Array.isArray(entry)) continue;
          const id = String(entry[0] || "").trim();
          const price = Number(entry[1]) || 0;
          if (id && price > 0) map.set(id, price);
        }
        setBmSellByItemId(map);
      } catch {
        if (!cancelled) setBmSellByItemId(new Map());
      }
    })();
    return () => { cancelled = true; };
  }, [region]);

  // Real data-refresh timestamp for the active region (from the crafting-results workflow output).
  const [craftingUpdatedIso, setCraftingUpdatedIso] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/data/crafting-results-${region}.json`);
        const payload = res.ok ? await res.json() : null;
        if (cancelled) return;
        const stamp = payload && typeof payload.generatedAt === "string" ? payload.generatedAt : null;
        setCraftingUpdatedIso(stamp);
      } catch {
        if (!cancelled) setCraftingUpdatedIso(null);
      }
    })();
    return () => { cancelled = true; };
  }, [region]);
  const craftingUpdated = useMemo(() => formatUpdated(craftingUpdatedIso), [craftingUpdatedIso]);

  useEffect(() => {
    (async () => {
      try {
        const response = await fetch(`/data/artefacts-${region}.json`);
        if (!response.ok) {
          setArtefactPriceMap(new Map());
          return;
        }
        const payload = (await response.json()) as ArtefactsPayload;
        const items = Array.isArray(payload.items) ? payload.items : [];
        const map = new Map<string, Record<string, number>>();
        items.forEach((entry) => {
          const itemId = String(entry?.itemId || "").trim();
          const city = normalizeCityName(entry?.city || null);
          const price = Number(entry?.price || 0);
          if (!itemId || !Number.isFinite(price) || price <= 0) return;
          const key = city === "ALL" ? "ALL" : city;
          const current = map.get(itemId) || {};
          const previous = Number(current[key] || 0);
          if (!previous || price < previous) current[key] = price;
          map.set(itemId, current);
        });
        setArtefactPriceMap(map);
      } catch {
        setArtefactPriceMap(new Map());
      }
    })();
  }, [region]);

  useEffect(() => {
    if (!selectedItem) {
      setMaterialState([]);
      return;
    }

    const baseMaterials = Array.isArray(selectedItem.materials) ? selectedItem.materials : [];
    const next: MaterialDraft[] = [];

    baseMaterials.forEach((mat, index) => {
      const source = mat.itemId || mat.id || mat.name || "";
      const name = String(source).trim();
      if (!name) return;
      next.push({
        key: `${selectedItem.id}-${name}-${index}`,
        name: name.replace(/_/g, " "),
        qty: Number(mat.qty) || 0,
        price: 0,
        isArtifact: false,
        isRequired: true
      });
    });

    if (selectedItem.artifactId || selectedItem.artifact) {
      const artifactName = String(selectedItem.artifact || selectedItem.artifactId || "Artifact").replace(/_/g, " ");
      next.push({
        key: `${selectedItem.id}-artifact`,
        name: artifactName,
        qty: 1,
        price: 0,
        isArtifact: true,
        isRequired: true
      });
    } else {
      next.push({
        key: `${selectedItem.id}-artifact-none`,
        name: "Non Artefact",
        qty: 0,
        price: 0,
        isArtifact: true,
        isRequired: false
      });
    }

    setMaterialState(next);
  }, [selectedItem]);

  useEffect(() => {
    if (!materialState.length) return;
    const { tier, enchant } = parseTierEnchant(selectedRow.uid);

    setMaterialState((prev) =>
      prev.map((mat) => {
        if (mat.isArtifact) return mat;
        const normalized = mat.name.toUpperCase().replace(/\s+/g, "_").replace(/^T\d+_/, "").replace(/^T\d+/, "");
        if (!MATERIAL_BASES.has(normalized)) return mat;
        const itemId = buildMaterialItemId(normalized, tier, enchant);
        if (!itemId) return mat;
        const price = resolvePriceByCity(materialLive.prices.get(itemId), craftCity);
        return { ...mat, price };
      })
    );
  }, [selectedRow.uid, materialLive, craftCity]);

  useEffect(() => {
    if (!selectedItem || !materialLive.prices.size) return;
    const filteredMaterialPairs = (Array.isArray(selectedItem.materials) ? selectedItem.materials : [])
      .map((mat) => {
        const source = String(mat.itemId || mat.id || mat.name || "").trim();
        const name = source.toUpperCase().replace(/\s+/g, "_").replace(/^T\d+_/, "").replace(/^T\d+/, "");
        return { name, qty: Number(mat.qty) || 0 };
      })
      .filter(({ name }) => MATERIAL_BASES.has(name))
      .slice(0, 2);
    const baseMaterials = filteredMaterialPairs.map(({ name }) => name);
    const quantities = filteredMaterialPairs.map(({ qty }) => qty);

    if (!baseMaterials.length) return;

    setRowEdits((prev) => {
      const next = { ...prev };
      TABLE_SECTIONS.flatMap((section) => section.rows).forEach((row) => {
        const { tier, enchant } = parseTierEnchant(row.uid);
        const mat1Id = buildMaterialItemId(baseMaterials[0], tier, enchant);
        const mat2Id = baseMaterials[1] ? buildMaterialItemId(baseMaterials[1], tier, enchant) : null;
        const mat1 = resolvePriceByCity(mat1Id ? materialLive.prices.get(mat1Id) : undefined, craftCity) * (quantities[0] || 0);
        const mat2 = resolvePriceByCity(mat2Id ? materialLive.prices.get(mat2Id) : undefined, craftCity) * (quantities[1] || 0);
        const current = next[row.key] || {
          mat1: parseCompactNumber(row.mat1),
          mat2: parseCompactNumber(row.mat2),
          artefact: parseCompactNumber(row.artefact),
          tax: parseCompactNumber(row.tax),
          market: parseCompactNumber(row.market),
          sold: 0
        };
        next[row.key] = {
          ...current,
          mat1: mat1 > 0 ? mat1 : 0,
          mat2: mat2 > 0 ? mat2 : 0
        };
      });
      return next;
    });
  }, [selectedItem, materialLive, craftCity]);

  useEffect(() => {
    // Black Market prices come from bmSellByItemId, not resultsItems, so don't block on the latter
    // being loaded when selling to the Black Market (that left BM sell prices at 0 until/if the
    // city-price dataset finished loading).
    if (!selectedItem) return;
    if (!isBlackMarketSell && !resultsItems.length) return;

    setRowEdits((prev) => {
      const next = { ...prev };
      TABLE_SECTIONS.flatMap((section) => section.rows).forEach((row) => {
        const { tier, enchant } = parseTierEnchant(row.uid);
        const targetItemId = buildCraftedItemId(selectedItem.id, tier, enchant);
        const matches = resultsItems.filter((entry) => String(entry.id || entry.itemId || "").trim() === targetItemId);
        const resolvedMarket = isBlackMarketSell
          ? (bmLive.prices.get(targetItemId) ?? 0)
          : live.snap && live.active !== "daily"
            ? liveMarketPrice(matches, live.snap, targetItemId, effectiveSellCity, live.active).price
          : matches.length
            ? (() => {
              const exactCityPrice = resolveResultPrice(matches, effectiveSellCity);
              return exactCityPrice > 0 ? exactCityPrice : resolveResultPrice(matches, "ALL");
            })()
            : 0;

        const soldValue = matches
          .map((entry) => Number(entry.sold || 0))
          .filter((value) => Number.isFinite(value) && value > 0)
          .reduce((max, value) => Math.max(max, value), 0);

        const current = next[row.key] || {
          mat1: parseCompactNumber(row.mat1),
          mat2: parseCompactNumber(row.mat2),
          artefact: parseCompactNumber(row.artefact),
          tax: parseCompactNumber(row.tax),
          market: parseCompactNumber(row.market),
          sold: 0
        };
        next[row.key] = { ...current, market: resolvedMarket > 0 ? resolvedMarket : 0, sold: soldValue };
      });
      return next;
    });
  }, [selectedItem, resultsItems, effectiveSellCity, isBlackMarketSell, bmLive, live.snap, live.active]);

  useEffect(() => {
    if (!selectedItem) return;
    const artifactId = String(selectedItem.artifactId || "").trim();

    setRowEdits((prev) => {
      const next = { ...prev };
      for (const tier of [4, 5, 6, 7, 8]) {
        const artefactKey = artifactId ? `T${tier}_${artifactId}` : "";
        const resolved = artefactKey ? resolveArtefactPriceByCity(artefactLive.prices.get(artefactKey), craftCity) : 0;
        const artefactValue = Number.isFinite(resolved) && resolved > 0 ? resolved : 0;

        TABLE_SECTIONS.flatMap((section) => section.rows).forEach((row) => {
          if (parseTierEnchant(row.uid).tier !== tier) return;
          const current = next[row.key] || {
            mat1: parseCompactNumber(row.mat1),
            mat2: parseCompactNumber(row.mat2),
            artefact: parseCompactNumber(row.artefact),
            tax: parseCompactNumber(row.tax),
            market: parseCompactNumber(row.market),
            sold: 0
          };
          next[row.key] = { ...current, artefact: artefactValue };
        });
      }
      return next;
    });
  }, [selectedItem, artefactLive, craftCity]);

  // Live / Live + fill: where each looked-up price of a row came from, with the value it had (a
  // price typed over it loses its mark)
  const rowSources = useMemo(() => {
    const out: Record<string, Partial<Record<"mat1" | "mat2" | "artefact" | "market", { source: PriceSource; value: number }>>> = {};
    if (!selectedItem || !live.snap || live.active === "daily") return out;
    const snap = live.snap;
    const mats = (Array.isArray(selectedItem.materials) ? selectedItem.materials : [])
      .map((mat) => ({
        name: String(mat.itemId || mat.id || mat.name || "").trim().toUpperCase().replace(/\s+/g, "_").replace(/^T\d+_/, "").replace(/^T\d+/, ""),
        qty: Number(mat.qty) || 0
      }))
      .filter(({ name }) => MATERIAL_BASES.has(name))
      .slice(0, 2);
    const artifactId = String(selectedItem.artifactId || "").trim();
    TABLE_SECTIONS.flatMap((section) => section.rows).forEach((row) => {
      const { tier, enchant } = parseTierEnchant(row.uid);
      const entry: (typeof out)[string] = {};
      mats.forEach(({ name, qty }, i) => {
        const id = buildMaterialItemId(name, tier, enchant);
        const record = id ? materialLive.prices.get(id) : undefined;
        const unit = resolvePriceByCity(record, craftCity);
        const source = sourceOf(record, id ? materialLive.sources?.get(id) : undefined, craftCity, unit);
        if (source) entry[i === 0 ? "mat1" : "mat2"] = { source, value: unit * qty };
      });
      if (artifactId) {
        const key = `T${tier}_${artifactId}`;
        const record = artefactLive.prices.get(key);
        const price = resolveArtefactPriceByCity(record, craftCity);
        const source = sourceOf(record, artefactLive.sources?.get(key), craftCity, price);
        if (source) entry.artefact = { source, value: price };
      }
      const targetItemId = buildCraftedItemId(selectedItem.id, tier, enchant);
      if (isBlackMarketSell) {
        const price = bmLive.prices.get(targetItemId) ?? 0;
        const source = bmLive.sources?.get(targetItemId);
        if (source && price > 0) entry.market = { source, value: price };
      } else {
        const matches = resultsItems.filter((item) => String(item.id || item.itemId || "").trim() === targetItemId);
        const { price, source } = liveMarketPrice(matches, snap, targetItemId, effectiveSellCity, live.active);
        if (source && price > 0) entry.market = { source, value: price };
      }
      out[row.key] = entry;
    });
    return out;
  }, [selectedItem, live.snap, live.active, materialLive, artefactLive, bmLive, resultsItems, craftCity, effectiveSellCity, isBlackMarketSell]);
  /** The live / daily mark of a shown price, when it is still the looked-up one. */
  const srcOf = (rowKey: string, field: "mat1" | "mat2" | "artefact" | "market", shown: number): PriceSource | undefined => {
    const hit = rowSources[rowKey]?.[field];
    return hit && Math.round(hit.value) === Math.round(shown) ? hit.source : undefined;
  };

  const journals = useJournals(region);
  const totalResourceCount = useMemo(
    () => (Array.isArray(selectedItem?.materials) ? selectedItem.materials : []).reduce((sum, mat) => sum + (Number(mat?.qty) || 0), 0),
    [selectedItem]
  );
  // Per-craft journal ("book") profit for the selected item at a given tier, or 0 when off.
  const getJournalProfit = useCallback(
    (tier: number, enchant: number) => {
      if (!journals.enabled) return 0;
      const jr = resolveJournalProfit(
        {
          categoryKey: selectedItem?.categoryKey,
          itemId: selectedItem?.id ?? "",
          tier,
          enchant,
          artifactId: selectedItem?.artifactId,
          totalResourceCount,
          city: craftCity,
          // full journals are sold with a sell order: the tax set here plus the setup fee
          saleKeep: 1 - (Number(transactionTaxPercent) || 0) / 100 - 0.025
        },
        journals.enabled,
        // The single item's own journal always applies here (no per-profession opt-out in the
        // Crafting Calculator), so ownership is always true — the on/off toggle alone gates it.
        ALL_JOURNALS_OWNED,
        journals.data
      );
      return jr?.journalProfit ?? 0;
    },
    [journals.enabled, journals.data, selectedItem, totalResourceCount, craftCity, transactionTaxPercent]
  );

  const totals = useMemo(() => {
    const requiredMaterials = Array.isArray(selectedItem?.materials) ? selectedItem.materials : [];
    const requiresMat1 = (Number(requiredMaterials[0]?.qty) || 0) > 0;
    const requiresMat2 = (Number(requiredMaterials[1]?.qty) || 0) > 0;
    const requiresArtefact = Boolean(selectedItem?.artifactId || selectedItem?.artifact);
    const calculation = calculateEconomics({
      mat1: selectedRowValues.mat1,
      mat2: selectedRowValues.mat2,
      artefact: selectedRowValues.artefact,
      market: Number(selectedRowValues.market) || 0,
      requiresMat1,
      requiresMat2,
      requiresArtefact,
      returnRate,
      itemValue,
      stationFee,
      setupFeePercent: effectiveSetupFeePercent,
      transactionTaxPercent
    });
    // Positive profit: spec raises SPF (profit / effectiveFocus).
    // Negative profit: heuristic = profit * (effectiveFocus / baseFocus²) → magnitude shrinks with specs.
    const silverPerFocus = (() => {
      if (typeof calculation.profit !== "number") return null;
      if (selectedBaseFocus <= 0 || selectedFocusCost <= 0) return null;
      if (calculation.profit >= 0) return calculation.profit / selectedFocusCost;
      const ratio = selectedFocusCost / selectedBaseFocus;
      return (calculation.profit / selectedBaseFocus) * ratio;
    })();

    // Fold journal profit into the headline profit/ROI (silver-per-focus stays on the base
    // craft profit, since journal profit is a separate revenue stream, not a focus efficiency).
    const selectedTierEnchant = parseTierEnchant(selectedRow.uid);
    const journalProfit = getJournalProfit(selectedTierEnchant.tier, selectedTierEnchant.enchant);
    const profitWithJournal = typeof calculation.profit === "number" ? calculation.profit + journalProfit : calculation.profit;
    const roiWithJournal =
      typeof calculation.totalCost === "number" && calculation.totalCost > 0 && typeof profitWithJournal === "number"
        ? (profitWithJournal / calculation.totalCost) * 100
        : calculation.roi;

    return {
      ...calculation,
      profit: profitWithJournal,
      roi: roiWithJournal,
      journalProfit,
      returnRatePercent,
      silverPerFocus
    };
  }, [
    selectedItem,
    selectedRow,
    selectedRowValues.mat1,
    selectedRowValues.mat2,
    selectedRowValues.artefact,
    returnRatePercent,
    returnRate,
    itemValue,
    stationFee,
    effectiveSetupFeePercent,
    transactionTaxPercent,
    selectedRowValues.market,
    selectedFocusCost,
    selectedBaseFocus,
    getJournalProfit
  ]);
  const materialBreakdown = useMemo(() => {
    if (!selectedItem) return [] as Array<{ name: string; qty: number; unitPrice: number; total: number }>;
    const { tier, enchant } = parseTierEnchant(selectedRow.uid);
    const requiredMaterials = Array.isArray(selectedItem.materials) ? selectedItem.materials : [];
    const entries: Array<{ name: string; qty: number; unitPrice: number; total: number }> = [];
    requiredMaterials.slice(0, 2).forEach((mat, idx) => {
      const source = String(mat.itemId || mat.id || mat.name || "").trim();
      const baseName = source.toUpperCase().replace(/\s+/g, "_").replace(/^T\d+_/, "").replace(/^T\d+/, "");
      const qty = Number(mat.qty) || 0;
      if (qty <= 0) return;
      const total = idx === 0 ? selectedRowValues.mat1 : selectedRowValues.mat2;
      const unitPrice = qty > 0 && total > 0 ? total / qty : 0;
      const enchantLabel = enchant > 0 ? `.${enchant}` : "";
      entries.push({ name: `T${tier}${enchantLabel} ${baseName.replace(/_/g, " ")}`, qty, unitPrice, total });
    });
    return entries;
  }, [selectedItem, selectedRow.uid, selectedRowValues.mat1, selectedRowValues.mat2]);

  const artefactBreakdown = useMemo(() => {
    if (!selectedItem) return null;
    const artifactId = String(selectedItem.artifactId || "").trim();
    if (!artifactId) return null;
    const total = selectedRowValues.artefact;
    return { name: artifactId, qty: 1, total };
  }, [selectedItem, selectedRowValues.artefact]);

  const searchResults = useMemo(() => {
    const q = normalizeSearchText(searchTerm);
    if (q.length < 2) return [];
    return allItems
      .map((item) => ({ item, score: scoreSearchItem(item, q) }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name))
      .slice(0, 20)
      .map((entry) => entry.item);
  }, [allItems, searchTerm]);

  const searchSuggestions = useMemo(
    () => searchResults.map((item) => item.name),
    [searchResults]
  );

  function findItemBySearchInput(raw: string): CraftingItem | null {
    const text = String(raw || "").trim();
    if (!text) return null;

    const idFromLabel = text.match(/\(([^)]+)\)\s*$/)?.[1]?.trim();
    if (idFromLabel) {
      const byId = allItems.find((item) => item.id === idFromLabel);
      if (byId) return byId;
    }

    const normalized = normalizeSearchText(text);
    return (
      allItems.find((item) => normalizeSearchText(item.id) === normalized) ||
      allItems.find((item) => normalizeSearchText(item.name) === normalized) ||
      null
    );
  }

  function onSelectSearchItem(item: CraftingItem) {
    setSelectedItem(item);
    setSearchTerm(item.name);
  }

  async function onRegionSave(next: MarketRegion) {
    setRegion(next);
    setRegionSettled(true);
    setUser((prev) => (prev ? { ...prev, region: next } : prev));
    if (!authService) return;
    await authService.updateUserMetadata({ region: next }).catch(() => undefined);
  }

  async function onAvatarChange(next: string) {
    if (!authService || !user) return;
    const avatar = sanitizeAvatarUrl(next);
    await authService.updateUserMetadata({ avatar }).catch(() => undefined);
    localStorage.setItem("avatar", avatar);
    profileChannelRef.current?.postMessage({ type: "avatar", value: avatar });
    setUser({ ...user, avatar });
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
    window.location.href = "/login?next=%2Fcrafting-calculator";
  }

  async function confirmRegionSwitch() {
    setShowRegionConfirm(false);
    const next = pendingRegion ?? (region === "eu" ? "us" : "eu");
    setPendingRegion(null);
    await onRegionSave(next);
  }

  // Everything one table row shows, worked out in one place so the desktop cells and the phone
  // detail sheet can never disagree about a number.
  function computeRowView(row: TableRow) {
    const { tier: rowTier, enchant: rowEnchant } = parseTierEnchant(row.uid);
    const requiredMaterials = Array.isArray(selectedItem?.materials) ? selectedItem.materials : [];
    const qty1 = Number(requiredMaterials[0]?.qty) || 0;
    const qty2 = Number(requiredMaterials[1]?.qty) || 0;
    const requiresMat1 = qty1 > 0;
    const requiresMat2 = qty2 > 0;
    const values = rowEdits[row.key] || {
      mat1: parseCompactNumber(row.mat1),
      mat2: parseCompactNumber(row.mat2),
      artefact: artefactByTier[rowTier] ?? parseCompactNumber(row.artefact),
      tax: parseCompactNumber(row.tax),
      market: parseCompactNumber(row.market),
      sold: 0
    };
    const mat1Unit = qty1 > 0 ? values.mat1 / qty1 : values.mat1;
    const mat2Unit = qty2 > 0 ? values.mat2 / qty2 : values.mat2;
    const itemNeedsArtifact = Boolean(selectedItem?.artifactId || selectedItem?.artifact);
    const rowEconomics = calculateEconomics({
      mat1: values.mat1,
      mat2: values.mat2,
      artefact: values.artefact,
      market: values.market,
      requiresMat1,
      requiresMat2,
      requiresArtefact: itemNeedsArtifact,
      returnRate,
      itemValue,
      stationFee,
      setupFeePercent: effectiveSetupFeePercent,
      transactionTaxPercent
    });
    const rowJournalProfit = getJournalProfit(rowTier, rowEnchant);
    const profit = typeof rowEconomics.profit === "number" ? rowEconomics.profit + rowJournalProfit : rowEconomics.profit;
    const gain = typeof rowEconomics.totalCost === "number" && rowEconomics.totalCost > 0 && typeof profit === "number"
      ? (profit / rowEconomics.totalCost) * 100
      : rowEconomics.roi;
    const rowMatTotal = values.mat1 + values.mat2 + values.artefact;
    const suspect = rowMatTotal > 0 && values.market >= 10 * rowMatTotal;

    const rowBaseFocus = computeCraftBaseFocus(selectedItemMaterials, rowTier, rowEnchant);
    let focusTitle: string | undefined;
    let silverPerFocus = "-";
    if (rowBaseFocus > 0) {
      const effective = applyFocusEfficiency(rowBaseFocus, focusEfficiency);
      focusTitle = `Profit ${typeof profit === "number" ? formatNumber(Math.round(profit)) : "?"} · Focus ${formatNumber(Math.round(effective))} (base ${formatNumber(Math.round(rowBaseFocus))})`;
      if (effective > 0 && typeof profit === "number") {
        // Positive profit: grows with specs (more silver per focus).
        // Negative profit: shrinks magnitude with specs to keep "better specs
        // = better metric" UX direction. Formula: (profit / base) * (effective / base)
        // = profit * effective / base² (linear scaling, NOT squared).
        const ratio = effective / rowBaseFocus;
        const spf = profit >= 0
          ? profit / effective
          : (profit / rowBaseFocus) * ratio;
        if (Number.isFinite(spf)) {
          const abs = Math.abs(spf);
          const sign = spf < 0 ? "-" : "";
          if (abs >= 1000) silverPerFocus = `${sign}${formatCompact(abs)}`;
          else if (abs >= 10) silverPerFocus = `${sign}${Math.round(abs)}`;
          else silverPerFocus = `${sign}${abs.toFixed(1)}`;
        }
      }
    }

    return { tier: rowTier, qty1, qty2, values, mat1Unit, mat2Unit, itemNeedsArtifact, profit, gain, suspect, focusTitle, silverPerFocus };
  }

  function updateRowField(rowKey: string, field: keyof RowEdit, rawValue: string) {
    const parsed = Math.max(0, parseCompactNumber(rawValue));
    if (field === "artefact") {
      const targetTier = rowTierFromKey(rowKey);
      setRowEdits((prev) => {
        const next = { ...prev };
        TABLE_SECTIONS.flatMap((section) => section.rows).forEach((row) => {
          const tier = parseTierEnchant(row.uid).tier;
          if (tier !== targetTier) return;
          next[row.key] = {
            ...(next[row.key] || { mat1: 0, mat2: 0, artefact: 0, tax: 0, market: 0, sold: 0 }),
            artefact: parsed
          };
        });
        return next;
      });
      return;
    }
    setRowEdits((prev) => ({
      ...prev,
      [rowKey]: {
        ...(prev[rowKey] || { mat1: 0, mat2: 0, artefact: 0, tax: 0, market: 0, sold: 0 }),
        [field]: parsed
      }
    }));
  }

  // Props for the phone breakdown sheet, from the same row view the table cells use.
  function buildPhoneDetail() {
    const view = computeRowView(selectedRow);
    const materials = Array.isArray(selectedItem?.materials) ? selectedItem.materials : [];
    const nameOf = (index: number) => materials[index]?.name || materials[index]?.itemId || materials[index]?.id || `Material ${index + 1}`;
    const tone = (value: unknown): Tone => (typeof value === "number" ? (value >= 0 ? "gain" : "loss") : "none");
    const prices: PriceLine[] = [];
    if (view.qty1 > 0) {
      prices.push({ key: "mat1", label: nameOf(0), hint: `× ${view.qty1} per craft, price each`, value: view.mat1Unit, source: srcOf(selectedRow.key, "mat1", view.values.mat1), onCommit: (unit) => updateRowField(selectedRow.key, "mat1", String(unit * view.qty1)) });
    }
    if (view.qty2 > 0) {
      prices.push({ key: "mat2", label: nameOf(1), hint: `× ${view.qty2} per craft, price each`, value: view.mat2Unit, source: srcOf(selectedRow.key, "mat2", view.values.mat2), onCommit: (unit) => updateRowField(selectedRow.key, "mat2", String(unit * view.qty2)) });
    }
    if (view.itemNeedsArtifact) {
      // updateRowField applies an artefact price to every enchant of the row's tier.
      prices.push({ key: "art", label: "Artefact", hint: `shared by every T${view.tier} enchant`, value: artefactByTier[view.tier] ?? 0, source: srcOf(selectedRow.key, "artefact", artefactByTier[view.tier] ?? 0), onCommit: (value) => updateRowField(selectedRow.key, "artefact", String(value)) });
    }
    prices.push({ key: "market", label: isBlackMarketSell ? "Black Market value" : "Market value", value: view.values.market, source: srcOf(selectedRow.key, "market", view.values.market), onCommit: (value) => updateRowField(selectedRow.key, "market", String(value)) });
    return {
      label: `${selectedItem?.name || "Item"} ${selectedRow.uid} breakdown`,
      props: {
        itemName: selectedItem?.name || "Item",
        iconSrc: selectedItem ? `/itemicons/T4_${selectedItem.id}.png` : assetUrl("picture/accountsymbol.png"),
        tierLabel: selectedRow.uid,
        profit: { text: typeof view.profit === "number" ? formatNumber(view.profit) : "-", tone: tone(view.profit) },
        gain: { text: typeof view.gain === "number" ? `${view.gain.toFixed(1)}%` : "-", tone: tone(view.gain) },
        silverPerFocus: view.silverPerFocus,
        sold: view.values.sold > 0 ? formatNumber(view.values.sold) : "-",
        suspect: view.suspect,
        prices
      }
    };
  }
  const phoneDetail = isPhone ? buildPhoneDetail() : null;

  return (
    <div className="cc-page">
      <SeoHeading title="Albion Online Crafting Calculator">
        Plan profitable crafts in Albion Online. Enter material and artefact prices per city, set return rate and focus, and get exact craft cost, profit, ROI, and silver-per-focus for every tier and enchantment.
      </SeoHeading>
      <div className={`modal-overlay ${showRegionConfirm ? "open" : ""}`} aria-hidden={showRegionConfirm ? "false" : "true"}>
        <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="regionConfirmTitle">
          <h3 id="regionConfirmTitle">Switch region?</h3>
          <p>Do you really want to switch the region?</p>
          <div className="modal-actions">
            <button type="button" className="modal-btn ghost" onClick={() => { setShowRegionConfirm(false); setPendingRegion(null); }}>Cancel</button>
            <button type="button" className="modal-btn primary" onClick={confirmRegionSwitch}>Switch</button>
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
              <h1>Blackmarket Reader</h1>
            </div>
            <ToolNav />
          </div>
          <div className="bm-meta">
            <button className="bm-pill" type="button" onClick={() => { setPendingRegion(region === "eu" ? "us" : "eu"); setShowRegionConfirm(true); }}>
              <span className="material-symbols-outlined">language</span>
              Region: <span>{region.toUpperCase()}</span>
            </button>
            <LastUpdatedBadge stamp={craftingUpdated} />
            <div className="account-wrap">
              <button ref={accountBtnRef} className="account-btn" type="button" onClick={() => setShowAccount(true)} aria-label="Account">
                <img src={user?.avatar || assetUrl("picture/accountsymbol.png")} alt="avatar" />
              </button>
            </div>
          </div>
        </div>
      </header>
      {user ? (
      <div ref={accountPanelRef} className={`account-panel ${showAccount ? "open" : ""}`} onClick={(e) => e.stopPropagation()}>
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
              <img key={src} src={assetUrl(src.replace(/^\//, ""))} alt="" onClick={() => onAvatarChange(src)} />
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
      ) : null}

      <div className="workbench-container">
        <main className="matrix-side">
          {isPhone ? (
            <div className="cc-phone-head">
            <button type="button" className="cc-phone-item" onClick={() => setPickerOpen(true)} aria-label={`Change item (current: ${selectedItem?.name || "none"})`}>
              <img
                src={selectedItem ? `/itemicons/T4_${selectedItem.id}.png` : assetUrl("picture/accountsymbol.png")}
                onError={onItemIconError}
                alt=""
              />
              <span className="cc-phone-item-text">
                <strong>{selectedItem?.name || "Pick an item"}</strong>
                <span>{craftCity} → {sellCity} · return {returnRatePercent.toFixed(1)}%</span>
              </span>
              <span className="cc-phone-item-change" aria-hidden="true">Change</span>
            </button>
            {selectedItem ? <ShareLinkButton shareTitle={`${selectedItem.name} crafting profit`} /> : null}
            </div>
          ) : null}
          {/* desktop: pinned to the visible top-right corner of the table (the phone has it in its item row) */}
          {!isPhone && selectedItem ? (
            <div className="cc-table-share" style={{ "--cc-head-h": `${tableHeadHeight}px` } as CSSProperties}>
              <ShareLinkButton shareTitle={`${selectedItem.name} crafting profit`} />
            </div>
          ) : null}
          <table className="spreadsheet-table">
            <thead ref={tableHeadRef}>
              <tr>
                <th className="cc-cell-uid">UID</th><th className="cc-cell-mat1">Material 1</th><th className="cc-cell-mat2">Material 2</th><th className="cc-cell-art">Artefact</th><th className="cc-cell-market">Market Value</th><th className="cc-cell-sold">Sold/Day<InfoTip label="About sold per day">What the Black Market buys of this item a day (14-day average).</InfoTip></th><th className="cc-cell-profit">Profit</th><th className="cc-cell-gain">Gain %<InfoTip label="About gain %">Profit per silver spent.</InfoTip></th><th className="cc-cell-spf">Silver / Focus<InfoTip label="About silver per focus">Profit of one craft divided by the focus it costs with your specs: where a focus point earns the most.</InfoTip></th>
              </tr>
            </thead>
            <tbody>
              {TABLE_SECTIONS.map((section) => (
                <Fragment key={section.key}>
                  <tr className="tier-header-row" key={`${section.key}-head`}><td colSpan={9}><label><span className={`neon-strip ${section.stripClass}`}></span>{section.label}</label></td></tr>
                  {section.rows.map((row, rowIndex) => {
                    const selected = row.key === selectedRowKey;
                    const { tier: rowTier, qty1, qty2, values, mat1Unit, mat2Unit, itemNeedsArtifact, profit: rowProfit, gain: rowGain, suspect: rowSuspect, focusTitle, silverPerFocus } = computeRowView(row);
                    return (
                      <tr key={row.key} className={`sub-row ${section.fogClass} ${selected ? "selected" : ""} ${rowSuspect ? "cc-suspect-row" : ""}`} onClick={() => {
                        setSelectedRowKey(row.key);
                        if (isPhone) setDetailOpen(true);
                      }}>
                        <td className="cc-cell-uid">{row.uid}{rowSuspect ? <span className="cc-suspect-overlay">This profit looks unrealistic — market price probably not real</span> : null}{rowSuspect ? <span className="cc-suspect-chip">Check price</span> : null}</td>
                        <td
                          className="mono-num editable-cell cc-cell-mat1"
                          data-src={srcOf(row.key, "mat1", values.mat1)}
                          contentEditable
                          suppressContentEditableWarning
                          title={qty1 > 0 ? `Unit price × ${qty1}` : undefined}
                          onBlur={(e) => {
                            const unit = Math.max(0, parseCompactNumber(e.currentTarget.textContent || "0"));
                            const total = qty1 > 0 ? unit * qty1 : unit;
                            updateRowField(row.key, "mat1", String(total));
                          }}
                          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); (e.currentTarget as HTMLElement).blur(); } }}
                        >
                          {formatCompactOrDash(mat1Unit)}
                        </td>
                        <td
                          className="mono-num editable-cell cc-cell-mat2"
                          data-src={srcOf(row.key, "mat2", values.mat2)}
                          contentEditable
                          suppressContentEditableWarning
                          title={qty2 > 0 ? `Unit price × ${qty2}` : undefined}
                          onBlur={(e) => {
                            const unit = Math.max(0, parseCompactNumber(e.currentTarget.textContent || "0"));
                            const total = qty2 > 0 ? unit * qty2 : unit;
                            updateRowField(row.key, "mat2", String(total));
                          }}
                          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); (e.currentTarget as HTMLElement).blur(); } }}
                        >
                          {formatCompactOrDash(mat2Unit)}
                        </td>
                        {rowIndex === 0 ? (itemNeedsArtifact ? (
                          <td
                            rowSpan={section.rows.length}
                            className="mono-num editable-cell cc-cell-art"
                            data-src={srcOf(row.key, "artefact", artefactByTier[rowTier] ?? 0)}
                            contentEditable
                            suppressContentEditableWarning
                            onBlur={(e) => updateRowField(section.rows[0].key, "artefact", e.currentTarget.textContent || "0")}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); }
                            }}
                          >
                            {(artefactByTier[rowTier] ?? 0) > 0 ? formatCompact(artefactByTier[rowTier]) : "-"}
                          </td>
                        ) : (
                          <td rowSpan={section.rows.length} className="mono-num muted cc-cell-art">Non Artefact</td>
                        )) : null}
                        <td className="mono-num editable-cell cc-cell-market" data-src={srcOf(row.key, "market", values.market)} contentEditable suppressContentEditableWarning onBlur={(e) => updateRowField(row.key, "market", e.currentTarget.textContent || "0")} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }}>{formatCompactOrDash(values.market)}</td>
                        <td className="mono-num muted cc-cell-sold" data-empty={values.sold > 0 ? undefined : ""}>{values.sold > 0 ? formatCompact(values.sold) : "-"}</td>
                        <td className={`mono-num cc-cell-profit ${typeof rowProfit === "number" ? (rowProfit >= 0 ? "value-positive" : "value-negative") : ""}`}>
                          {typeof rowProfit === "number" ? formatCompact(rowProfit) : "-"}
                        </td>
                        <td className={`mono-num cc-cell-gain ${typeof rowGain === "number" ? (rowGain >= 0 ? "value-positive" : "value-negative") : ""}`}>
                          {typeof rowGain === "number" ? `${rowGain.toFixed(1)}%` : "-"}
                        </td>
                        <td
                          className={`mono-num cc-cell-spf ${typeof rowProfit === "number" ? (rowProfit >= 0 ? "value-positive" : "value-negative") : ""}`}
                          title={focusTitle}
                          data-empty={silverPerFocus === "-" ? "" : undefined}
                        >
                          {silverPerFocus}
                        </td>
                      </tr>
                    );
                  })}
                </Fragment>
              ))}
            </tbody>
          </table>
        </main>

        <ResponsiveFilters title="Item & settings" accent="var(--fx-accent)">
        <aside className="detail-side">
          <div className="detail-grid-12">
            <div className="bento-card span-8">
              <div className="focus-layout">
                <div className="focus-main">
                  <span className="cc-caption">Selection Focus</span>
                  <h2 id="selectedItemTitle">{selectedItem?.name || `Selected ${selectedRow.uid}`}</h2>
                  <div className="badge-row">
                    <span className="badge-chip">{selectedRow.uid}</span>
                    <span className="badge-chip muted">
                      {typeof totals.roi === "number" ? (totals.roi >= 0 ? "PROFIT" : "LOSS") : "PENDING"}
                    </span>
                  </div>
                </div>
                <div className="focus-stats">
                  <div className="focus-stat">
                    <span className="cc-caption">Return Rate</span>
                    <strong className="profit-cell">
                      {totals.returnRatePercent.toFixed(2)}%
                    </strong>
                  </div>
                  <div className="focus-stat">
                    <span className="cc-caption">Bonus City</span>
                    <strong>{bonusCity ? (isBonusCityActive ? `${bonusCity} active` : bonusCity) : "None"}</strong>
                  </div>
                </div>
              </div>
            </div>
            <div className="bento-card span-4 item-preview-card">
              <button type="button" className="cc-item-pick" onClick={() => setPickerOpen(true)} title="Change item" aria-label={`Change item (current: ${selectedItem?.name || "none"})`}>
                <img
                  className="cc-item-image"
                  src={selectedItem ? `/itemicons/T4_${selectedItem.id}.png` : assetUrl("picture/accountsymbol.png")}
                  onError={onItemIconError}
                  alt="item"
                />
                <span className="cc-item-pick-badge" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" />
                  </svg>
                  Change
                </span>
              </button>
            </div>
          </div>

          <button
            type="button"
            className="specs-trigger specs-trigger-standalone"
            onClick={() => setShowSpecsModal(true)}
          >
            <span>Manage Specs</span>
            {specsState.pendingSync ? <span className="specs-trigger-badge">Saving…</span> : null}
          </button>

          <div className="bento-card">
            <div className="cc-caption">Item Search</div>
            <div className="cc-grid-2 compact-grid">
              <div>
                <div className="cc-caption">Craft City</div>
                <select
                  className="detail-input"
                  value={craftCity}
                  onChange={(e) => setCraftCity(normalizeCityName(e.target.value))}
                >
                  {CITY_FILTER_OPTIONS.map((city) => (
                    <option key={city} value={city}>{city}</option>
                  ))}
                </select>
              </div>
              <div>
                <div className="cc-caption">Sell City</div>
                <select
                  className="detail-input"
                  value={sellCity}
                  onChange={(e) => setSellCity(e.target.value === "Black Market" ? "Black Market" : normalizeCityName(e.target.value))}
                >
                  {SELL_CITY_OPTIONS.map((city) => (
                    <option key={city} value={city}>{city}</option>
                  ))}
                </select>
              </div>
            </div>
            {premiumVisible() ? (
              <div className="cc-live">
                <LiveModeSwitch mode={live.mode} setMode={live.setMode} status={live.status} />
              </div>
            ) : null}
            <input
              className="detail-input"
              list="cc-item-suggestions"
              value={searchTerm}
              onChange={(e) => {
                const next = e.target.value;
                setSearchTerm(next);
                const exact = findItemBySearchInput(next);
                if (exact) onSelectSearchItem(exact);
              }}
              onBlur={() => {
                const exact = findItemBySearchInput(searchTerm);
                if (exact) {
                  onSelectSearchItem(exact);
                  return;
                }
                if (searchResults.length) onSelectSearchItem(searchResults[0]);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && searchResults.length) {
                  e.preventDefault();
                  const exact = findItemBySearchInput(searchTerm);
                  onSelectSearchItem(exact || searchResults[0]);
                }
              }}
              placeholder="Search by item name"
            />
            <datalist id="cc-item-suggestions">
              {searchSuggestions.map((value) => (
                <option key={value} value={value} />
              ))}
            </datalist>

            <div className="cc-grid-2">
              <div>
                <div className="cc-caption">{isBlackMarketSell ? "Black Market Value" : "Market Value"}</div>
                <input className="detail-input" type="number" min={0} step={1} value={Math.round(selectedRowValues.market)} onChange={(e) => updateRowField(selectedRow.key, "market", e.target.value)} />
              </div>
              <div>
                <div className="cc-caption">Item Value (Craft)<InfoTip label="About the item value">Albion's hidden item value (not its price) the station fee is worked out from: fee = item value × 0.1125 × station fee / 100.</InfoTip></div>
                <input className="detail-input" type="number" min={0} step={1} value={Math.round(itemValue)} onChange={(e) => setItemValue(Math.max(0, Number(e.target.value) || 0))} />
              </div>
            </div>

            <div className="cc-grid-2">
              <div>
                <div className="cc-caption">Station Usage Fee<InfoTip label="About the station fee">What the station owner asks: silver per 100 nutrition.</InfoTip></div>
                <input className="detail-input" type="number" min={0} step={1} value={Math.round(stationFee)} onChange={(e) => setStationFee(Math.max(0, Number(e.target.value) || 0))} />
              </div>
              <div>
                <div className="cc-caption">Craft Bonus City</div>
                <input className="detail-input" value={bonusCity || "None"} readOnly />
              </div>
            </div>

            <div className="bonus-section">
              <div>
                <div className="cc-caption">Return Bonuses<InfoTip label="About return bonuses">Production bonuses add up and become the return rate (the share of materials you get back): royal station 18, bonus city +15, today's bonus +10 or +20, focus +59. A hideout uses its power and zone bonus instead; an island station gives nothing back.</InfoTip></div>
                <div className="bonus-grid">
                  <button
                    type="button"
                    className={`bonus-tile ${bonusCityApplies ? "active" : ""}`}
                    onClick={() => { if (bonusCity && KNOWN_CITIES.includes(bonusCity)) setCraftCity(bonusCity); }}
                  >
                    <span>Bonus City</span>
                    <strong>{bonusCity || "None"}</strong>
                  </button>
                  <button
                    type="button"
                    className={`bonus-tile ${dailyBonusPercent === 10 ? "active" : ""}`}
                    onClick={() => pickDailyBonus(10)}
                  >
                    <span>Daily Bonus{autoDailyBonus === 10 ? " · today" : ""}</span>
                    <strong>+10%</strong>
                  </button>
                  <button
                    type="button"
                    className={`bonus-tile ${dailyBonusPercent === 20 ? "active" : ""}`}
                    onClick={() => pickDailyBonus(20)}
                  >
                    <span>Daily Bonus{autoDailyBonus === 20 ? " · today" : ""}</span>
                    <strong>+20%</strong>
                  </button>
                  <div className="bonus-tile-wrap">
                    <button
                      type="button"
                      className={`bonus-tile ${useFocus ? "active" : ""}`}
                      onClick={() => setUseFocus((prev) => !prev)}
                    >
                      <span>Focus</span>
                      <strong>{useFocus ? "Active" : "Off"}</strong>
                    </button>
                    <InfoTip label="About focus">Crafting with focus adds +59 production bonus: more materials come back, but each craft costs focus.</InfoTip>
                  </div>
                  <button
                    type="button"
                    className={`bonus-tile ${stationKind === "hideout" ? "active" : ""}`}
                    onClick={() => setStationKind((prev) => (prev === "hideout" ? "city" : "hideout"))}
                  >
                    <span>Hideout</span>
                    <strong>{stationKind === "hideout" ? "Active" : "Off"}</strong>
                  </button>
                  <button
                    type="button"
                    className={`bonus-tile ${stationKind === "island" ? "active" : ""}`}
                    onClick={() => setStationKind((prev) => (prev === "island" ? "city" : "island"))}
                  >
                    <span>Island</span>
                    <strong>{stationKind === "island" ? "Active" : "Off"}</strong>
                  </button>
                </div>

                <div className="cc-daily">
                  <DailyBonusInfo
                    festivities={festivities}
                    relevant={itemBonusCategory ? new Set([itemBonusCategory]) : new Set<string>()}
                    noneLabel={itemBonusCategory ? `No bonus for ${craftCategoryLabel(itemBonusCategory)} today.` : "This item never gets a daily bonus."}
                    fallback="Pick +10% or +20% above if your item has one."
                  />
                  {dailyBonusIsManual && festivities.confirmed && dailyBonusPercent !== autoDailyBonus ? (
                    <p className="station-note">
                      Daily bonus set by hand.{" "}
                      <button type="button" className="cc-daily-reset" onClick={() => setDailyBonusOverride(null)}>
                        Use today&rsquo;s ({autoDailyBonus > 0 ? `+${autoDailyBonus}%` : "none"})
                      </button>
                    </p>
                  ) : autoDailyBonus > 0 && itemBonusCategory && stationKind !== "island" ? (
                    <p className="station-note">
                      Applied: {craftCategoryLabel(itemBonusCategory)} get +{autoDailyBonus}% today.
                    </p>
                  ) : null}
                </div>

                {stationKind === "hideout" ? (
                  <div className="station-row">
                    <NumberStepper
                      label="Hideout power"
                      hint={`${MIN_HIDEOUT_POWER}-${MAX_HIDEOUT_POWER}`}
                      value={hideoutPower}
                      min={MIN_HIDEOUT_POWER}
                      max={MAX_HIDEOUT_POWER}
                      onChange={setHideoutPower}
                    />
                    <NumberStepper
                      label="Zone quality"
                      hint={`${MIN_ZONE_QUALITY}-${MAX_ZONE_QUALITY}`}
                      value={zoneQuality}
                      min={MIN_ZONE_QUALITY}
                      max={MAX_ZONE_QUALITY}
                      onChange={setZoneQuality}
                    />
                  </div>
                ) : null}
                {stationKind === "island" ? (
                  <p className="station-note">Island stations give no resource return.</p>
                ) : null}
                {stationKind === "hideout" ? (
                  <p className="station-note">A hideout replaces the royal city bonus with its power and zone quality.</p>
                ) : null}
              </div>

              <div>
                <div className="cc-caption">Premium</div>
                <label className="checkbox-chip premium-chip">
                  <input type="checkbox" checked={usePremium} onChange={(e) => setUsePremium(e.target.checked)} />
                  <span>Use Premium market tax (4% instead of 8%)</span>
                </label>
              </div>
            </div>

            <div>
              <div className="cc-caption">Journals</div>
              <JournalControls
                enabled={journals.enabled}
                owned={journals.owned}
                onToggleEnabled={journals.setEnabled}
                onToggleOwned={journals.toggleOwned}
                data={journals.data}
                city={craftCity}
                onlyProfession={selectedItem ? professionForItem(selectedItem.categoryKey, selectedItem.id) : null}
                showOwnership={false}
              />
            </div>

            <div className="cc-grid-2">
              <div>
                <div className="cc-caption">Market Setup Fee %<InfoTip label="About the setup fee">Paid when you list a sell order (2.5 % in Albion). Selling to the Black Market or into a buy order has none.</InfoTip></div>
                <input
                  className="detail-input"
                  type="number"
                  min={0}
                  max={100}
                  step={0.1}
                  value={Number((isBlackMarketSell ? 0 : setupFeePercent).toFixed(2))}
                  disabled={isBlackMarketSell}
                  onChange={(e) => setSetupFeePercent(clampNumber(Number(e.target.value) || 0, 0, 100))}
                />
              </div>
              <div>
                <div className="cc-caption">Market Tax %<InfoTip label="About market tax">Sales tax: 4 % with Albion Premium, 8 % without.</InfoTip></div>
                <input
                  className="detail-input"
                  type="number"
                  min={0}
                  max={100}
                  step={0.1}
                  value={Number(transactionTaxPercent.toFixed(2))}
                  onChange={(e) => setTransactionTaxPercent(clampNumber(Number(e.target.value) || 0, 0, 100))}
                />
              </div>
            </div>
          </div>

          <div className="bento-card materials-card">
            <div className="cc-caption">Materials Required</div>
            {materialBreakdown.length === 0 && !artefactBreakdown ? (
              <div className="materials-empty">Select an item to see required materials.</div>
            ) : (
              <ul className="materials-list">
                {materialBreakdown.map((mat) => (
                  <li key={mat.name} className="materials-row">
                    <div className="materials-row-main">
                      <span className="materials-qty">x{mat.qty}</span>
                      <span className="materials-name">{mat.name}</span>
                    </div>
                    <div className="materials-row-meta">
                      <span className="materials-unit">{mat.unitPrice > 0 ? `@${formatNumber(Math.round(mat.unitPrice))}` : "@-"}</span>
                      <span className="materials-total">{mat.total > 0 ? formatNumber(Math.round(mat.total)) : "-"}</span>
                    </div>
                  </li>
                ))}
                {artefactBreakdown ? (
                  <li className="materials-row materials-row-artefact">
                    <div className="materials-row-main">
                      <span className="materials-qty">x{artefactBreakdown.qty}</span>
                      <span className="materials-name">{artefactBreakdown.name}</span>
                    </div>
                    <div className="materials-row-meta">
                      <span className="materials-unit">artefact</span>
                      <span className="materials-total">{artefactBreakdown.total > 0 ? formatNumber(Math.round(artefactBreakdown.total)) : "-"}</span>
                    </div>
                  </li>
                ) : null}
              </ul>
            )}
          </div>

          <div className="bento-card totals">
            <div><span>Gross Resource Cost</span><strong>{formatMaybeNumber(totals.canCalculate ? totals.grossResourceCost : null)}</strong></div>
            <div><span>Net Resource Cost (after RRR)<InfoTip label="About RRR">RRR = resource return rate: the materials minus the share that comes back after the craft.</InfoTip></span><strong>{formatMaybeNumber(totals.netResourceCost)}</strong></div>
            <div><span>Crafting Usage Fee</span><strong>{formatMaybeNumber(totals.craftingUsageFee)}</strong></div>
            <div><span>Market Setup + Tax</span><strong>{formatMaybeNumber(
              typeof totals.marketSetupFee === "number" && typeof totals.marketTransactionTax === "number"
                ? totals.marketSetupFee + totals.marketTransactionTax
                : null
            )}</strong></div>
            <div><span>Total Cost</span><strong>{formatMaybeNumber(totals.totalCost)}</strong></div>
            {typeof totals.journalProfit === "number" && totals.journalProfit > 0 ? (
              <div><span>Journal Profit</span><strong className="profit-cell">+{formatNumber(totals.journalProfit)}</strong></div>
            ) : null}
            <div>
              <span>Profit</span>
              <strong className={typeof totals.profit === "number" ? (totals.profit >= 0 ? "profit-cell" : "loss-cell") : ""}>
                {typeof totals.profit === "number" ? `${totals.profit >= 0 ? "+" : ""}${formatNumber(totals.profit)}` : "-"}
              </strong>
            </div>
            <div>
              <span>ROI</span>
              <strong className={typeof totals.roi === "number" ? (totals.roi >= 0 ? "profit-cell" : "loss-cell") : ""}>
                {typeof totals.roi === "number" ? `${totals.roi >= 0 ? "+" : ""}${totals.roi.toFixed(1)}%` : "-"}
              </strong>
            </div>
            <div>
              <span>Focus Cost<InfoTip label="About the focus cost">Focus one craft costs with your specs. It halves for every 10,000 focus efficiency.</InfoTip></span>
              <strong>{selectedFocusCost > 0 ? formatNumber(Math.round(selectedFocusCost)) : "-"}</strong>
            </div>
            <div>
              <span>Silver per Focus<InfoTip label="About silver per focus">Profit of one craft divided by its focus cost: where one focus point earns the most.</InfoTip></span>
              <strong className={typeof totals.silverPerFocus === "number" ? (totals.silverPerFocus >= 0 ? "profit-cell" : "loss-cell") : ""}>
                {typeof totals.silverPerFocus === "number" ? formatNumber(totals.silverPerFocus) : "-"}
              </strong>
            </div>
            <div>
              <span>Fame / Craft<InfoTip label="About fame per craft">Crafting fame one craft gives; it fills crafting journals.</InfoTip></span>
              <strong title="Crafting fame = total material count × tier factor × 2^enchant">
                {(() => {
                  const { tier, enchant } = parseTierEnchant(selectedRow.uid);
                  const totalMatQty = (Array.isArray(selectedItem?.materials) ? selectedItem.materials : [])
                    .reduce((sum, mat) => sum + (Number(mat?.qty) || 0), 0);
                  const factor = CRAFT_FAME_FACTOR_BY_TIER[tier] ?? 0;
                  const enchMult = [1, 2, 4, 8, 16][Math.max(0, Math.min(4, enchant))] ?? 1;
                  const fame = Math.round(totalMatQty * factor * enchMult);
                  return fame > 0 ? formatNumber(fame) : "-";
                })()}
              </strong>
            </div>
          </div>

        </aside>
        </ResponsiveFilters>
      </div>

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
      <ToolGuideLink slug="crafting-calculator" authService={authService} />

      {phoneDetail ? (
        <BottomSheet open={detailOpen} onClose={() => setDetailOpen(false)} label={phoneDetail.label} accent="var(--fx-accent)">
          <CraftRowDetail {...phoneDetail.props} />
        </BottomSheet>
      ) : null}

      <ItemPicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        items={allItems}
        categories={itemCategories}
        selectedId={selectedItem?.id ?? null}
        onPick={onSelectSearchItem}
        score={scoreSearchItem}
        isPhone={isPhone}
      />

      <SpecsModal
        open={showSpecsModal}
        progress={specsState.progress}
        items={allItems}
        highlightedSpecKey={activeSpecKey}
        pendingSync={specsState.pendingSync}
        readOnly={isGuest()}
        onChange={specsState.setSpecLevel}
        onMasteryChange={specsState.setMasteryLevel}
        onReset={specsState.resetAll}
        onClose={() => setShowSpecsModal(false)}
      />
    </div>
  );
}
