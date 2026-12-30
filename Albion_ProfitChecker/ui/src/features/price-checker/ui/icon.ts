import type { SyntheticEvent } from "react";
import { assetUrl } from "../../../shared/assets/assets";

const PLACEHOLDER = assetUrl("picture/item-unknown.svg");

/** Albion's image server has no picture for a few tradable items: show a plain item box, not a broken image. */
export function onIconError(event: SyntheticEvent<HTMLImageElement>) {
  const img = event.currentTarget;
  if (img.src.endsWith(PLACEHOLDER)) return;
  // a picture of ours the browser cannot show: the game's own
  const { spare } = img.dataset;
  if (spare && img.src !== spare) {
    img.src = spare;
    return;
  }
  img.removeAttribute("srcset");
  img.src = PLACEHOLDER;
}
