import type { SyntheticEvent } from "react";

export const ASSET_BASE = "/";

export function assetUrl(path: string): string {
  const clean = String(path || "").replace(/^\/+/, "");
  return `${ASSET_BASE}${clean}`;
}

export const assets = {
  logo: assetUrl("picture/testo ohne background.png"),
  avatarFallback: assetUrl("picture/accountsymbol.png"),
  bmCrafterPreview: assetUrl("picture/bm-crafter-table.webp"),
  craftingCalcPreview: assetUrl("picture/crafting-calc-preview.webp"),
  refiningCalcPreview: assetUrl("picture/refining-calc-preview.webp"),
  foodPotionCrafterPreview: assetUrl("picture/food-potion-crafter-preview.webp"),
  favicon: assetUrl("favicon.ico")
};

/** A tool preview's smaller copy (800 px, a third of the bytes) beside the full one, which the zoom opens. */
export const previewSrcSet = (webp: string) => `${webp.replace(/\.webp$/, "-800.webp")} 800w, ${webp} 1600w`;

/** One of our own item icons: 168 px WebP, made from the PNG beside it (scripts/webp-icons.py). */
export const itemIcon = (id: string) => `/itemicons/${id}.webp`;

/** The same for a list, 96 px AVIF: 3 KB instead of 7 (scripts/small-pictures.mjs, in the build). Needs onItemIconError. */
export const smallIcon = (id: string) => `/itemicons/s/${id}.avif`;

/** A guide's picture as the page shows it (800 px AVIF, same script); a missing one shows the large file. */
export const smallGuidePicture = (webp: string) => assetUrl(webp).replace(/([^/]+)\.webp$/, "s/$1.avif");
export function onSmallGuideError(event: SyntheticEvent<HTMLImageElement>): void {
  const img = event.currentTarget;
  const large = img.src.replace(/\/s\/([^/]+)\.avif$/, "/$1.webp");
  if (large !== img.src) img.src = large;
}

const ALBION_CDN_BASE = "https://render.albiononline.com/v1/item";

/**
 * onError handler for item icons:
 * a small copy that is missing → our larger one
 * 1st failure → try Albion's official CDN (covers tools / gather gear missing locally)
 * 2nd failure → swap to a neutral placeholder so a broken image never renders.
 */
export function onItemIconError(event: SyntheticEvent<HTMLImageElement>): void {
  const img = event.currentTarget;
  const small = img.src.match(/\/itemicons\/s\/([^/?#]+)\.avif/);
  if (small) {
    img.src = `/itemicons/${small[1]}.webp`;
    return;
  }
  if (img.dataset.iconFallback === "cdn") {
    img.dataset.iconFallback = "placeholder";
    img.src = assetUrl("picture/accountsymbol.png");
    return;
  }
  if (img.dataset.iconFallback === "placeholder") return;
  const match = img.src.match(/\/itemicons\/([^/?#]+)\.webp/);
  if (!match) {
    img.dataset.iconFallback = "placeholder";
    img.src = assetUrl("picture/accountsymbol.png");
    return;
  }
  img.dataset.iconFallback = "cdn";
  img.src = `${ALBION_CDN_BASE}/${match[1]}.png?size=128`;
}

