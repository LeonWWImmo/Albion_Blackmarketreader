import type { CSSProperties } from "react";
import type { MarketName } from "../core/quotes";

/** Albion's tier colours, as the game paints the tier on an item. */
export const TIER_COLOR: Record<number, string> = {
  1: "oklch(var(--tl) 0.01 80)",
  2: "oklch(var(--tl) 0.01 80)",
  3: "oklch(var(--tl) 0.15 150)",
  4: "oklch(var(--tl) 0.14 255)",
  5: "oklch(var(--tl) 0.17 25)",
  6: "oklch(var(--tl) 0.15 52)",
  7: "oklch(var(--tl) 0.13 90)",
  8: "var(--t-ink)"
};

/** The game's enchantment glow per level. */
export const ENCHANT_COLOR = ["oklch(var(--tl) 0.02 80)", "oklch(var(--tl) 0.15 150)", "oklch(var(--tl) 0.14 255)", "oklch(var(--tl) 0.17 305)", "oklch(var(--tl) 0.13 82)"];

export const QUALITIES = [
  { value: 1, label: "Normal", color: "var(--t-ink)" },
  { value: 2, label: "Good", color: "oklch(var(--tl) 0.15 150)" },
  { value: 3, label: "Outstanding", color: "oklch(var(--tl) 0.14 255)" },
  { value: 4, label: "Excellent", color: "oklch(var(--tl) 0.17 305)" },
  { value: 5, label: "Masterpiece", color: "oklch(var(--tl) 0.13 82)" }
];

/** One colour per market, used for its row, its chart line and its legend chip. */
export const MARKET_COLOR: Record<MarketName, string> = {
  "Black Market": "var(--t-ink)",
  Caerleon: "oklch(var(--tf) 0.17 24)",
  Bridgewatch: "oklch(var(--tf) 0.14 72)",
  "Fort Sterling": "oklch(var(--tf) 0.02 240)",
  Lymhurst: "oklch(var(--tf) 0.14 152)",
  Martlock: "oklch(var(--tf) 0.13 250)",
  Thetford: "oklch(var(--tf) 0.15 312)",
  Brecilien: "oklch(var(--tf) 0.11 195)"
};

export function TierBadge({ tier, enchant = 0, dim = false }: { tier: number; enchant?: number; dim?: boolean }) {
  return (
    <span className={`pc-tier${dim ? " is-dim" : ""}`} style={{ "--tier": TIER_COLOR[tier] ?? "var(--t-soft)" } as CSSProperties}>
      T{tier}
      {enchant ? `.${enchant}` : ""}
    </span>
  );
}
