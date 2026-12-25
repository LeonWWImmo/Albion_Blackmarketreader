import { useState } from "react";
import { loadItemIndex } from "../hooks/usePriceData";
import type { ItemIndex } from "../core/items";
import { SearchBox } from "./SearchBox";

/**
 * The header's search in the tools without a list of their own: any item, opened in the Price Checker.
 * The item list only loads once somebody clicks into the field.
 */
export function ItemSearch() {
  const [index, setIndex] = useState<ItemIndex | null>(null);
  const load = () => {
    if (!index) loadItemIndex().then(setIndex, () => undefined); // failed: the next focus tries again
  };
  return (
    <div className="tool-search is-items" onFocus={load}>
      <SearchBox index={index} size="bar" />
    </div>
  );
}
