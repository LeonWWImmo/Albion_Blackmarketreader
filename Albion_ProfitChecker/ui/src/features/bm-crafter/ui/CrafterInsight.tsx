import type { CSSProperties, ReactNode } from "react";
import { CutOut, kindOf } from "@shared/paper/kit";
import { itemIcon } from "@shared/assets/assets";
import type { PriceSource } from "@shared/live/liveData";
import { DailyBonusTag } from "../../../shared";
import { normalizeItemId } from "../domain";
import type { BmCrafterRow } from "../hooks";
import { formatNumber, formatPct, tierLabel } from "./format";
import "./blueprint.css";

export type MaterialLine = {
  itemId: string;
  qty: number;
  unit: number | null;
  total: number | null;
  /** premium live prices: where the unit price came from */
  source?: PriceSource;
};

type CrafterInsightProps = {
  row: BmCrafterRow | null;
  materials: MaterialLine[];
  artefactCost: number | null;
  /** premium live prices: where the BM price and the artefact price came from */
  sources?: { bm?: PriceSource; artefact?: PriceSource };
  /** beside the list: a click held this line */
  held?: boolean;
  /** beside the list: the way to the calculator (the phone's sheet has its own button) */
  onCalculator?: (itemId: string) => void;
};

const MATERIAL_NAMES: Record<string, string> = { METALBAR: "Metal bars", PLANKS: "Planks", CLOTH: "Cloth", LEATHER: "Leather", STONEBLOCK: "Stone blocks" };
const result = (value: number | null | undefined) => (typeof value === "number" && value < 0 ? "is-loss" : "is-gain");

/** The lines from each material down to the item: `count` starts across the top, one end in the middle. */
function Lines({ count }: { count: number }) {
  return (
    <svg className="bp-lines" viewBox="0 0 300 40" preserveAspectRatio="none" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => {
        const x = ((i + 0.5) * 300) / count;
        return <path key={i} d={`M${x} 0V18H150V40`} vectorEffect="non-scaling-stroke" />;
      })}
    </svg>
  );
}

/**
 * One craft as a blueprint: its materials on top, lines down to the item, and under it what the Black
 * Market's price is made of, to scale. Shared by the desktop panel and the phone sheet.
 */
export function CrafterInsight({ row, materials, artefactCost, sources, held, onCalculator }: CrafterInsightProps) {
  if (!row) return <div className="bp"><h2>Select an item</h2></div>;
  const { item, economics } = row;
  const tier = item.id.slice(0, 2);
  const artefact = row.recipe.artifactId;
  const parts = [
    ...materials.map((one) => ({ id: `${tier}_${kindOf(one.itemId)}`, name: MATERIAL_NAMES[kindOf(one.itemId)] ?? one.itemId, qty: one.qty, unit: one.unit, total: one.total, source: one.source })),
    ...(artefact ? [{ id: artefact.match(/^T\d_/) ? artefact : `${tier}_${artefact}`, name: "Artefact", qty: 1, unit: artefactCost, total: artefactCost, source: sources?.artefact }] : [])
  ];
  const journal = row.journalProfit ?? 0;
  // the craft cost has the station's fee in it already
  const costs = [(economics.craftCost ?? 0) - (economics.stationFee ?? 0), economics.stationFee, economics.salesTax].map((value) => Math.max(0, value ?? 0));
  // the whole width: the price, or what it costs when that is more
  const whole = Math.max(item.bm ?? 0, costs.reduce((a, b) => a + b, 0), 1);
  const [craft, fee, tax] = costs.map((value) => (value / whole) * 100);
  const line = (label: string, value: ReactNode, tone = "") => <div><dt>{label}</dt><dd className={tone}>{value}</dd></div>;

  return (
    <div className="bp">
      <p className="bp-top">
        <span>Plan for the Black Market</span>
        <b>{tierLabel(item.id)}</b>
      </p>
      <h2>{row.displayName}</h2>
      <DailyBonusTag percent={row.dailyBonusPercent ?? 0} />

      <div className="bp-plan">
        <ul className="bp-parts" style={{ "--n": parts.length } as CSSProperties}>
          {parts.map((part) => (
            <li key={part.id}>
              <CutOut id={part.id} spare={itemIcon(part.id)} eager />
              <b>{part.qty} × {part.name}</b>
              <strong data-src={part.source}>{formatNumber(part.total)}</strong>
              {part.qty > 1 ? <small>{formatNumber(part.unit)} each</small> : null}
            </li>
          ))}
        </ul>
        <Lines count={parts.length} />
        <div className="bp-item"><CutOut id={item.id} spare={itemIcon(`T4_${normalizeItemId(item.id)}`)} large eager /></div>
        <div className="bp-scale" aria-hidden="true">
          <i className="is-craft" style={{ width: `${craft}%` }} />
          <i className="is-fee" style={{ width: `${fee + tax}%` }} />
          <i className="is-left" />
        </div>
        <p className="bp-ends">
          <span>Craft cost<b>{formatNumber(economics.craftCost)}</b></span>
          <span>Black Market pays<b data-src={sources?.bm}>{formatNumber(item.bm)}</b></span>
        </p>
      </div>

      <p className={`bp-gain ${result(economics.profit)}`}>
        <strong>{(economics.profit ?? 0) > 0 ? "+" : ""}{formatNumber(economics.profit)}</strong>
        <span>{formatPct(economics.profitPct)}</span>
      </p>
      <dl className="bp-facts">
        {line("Sold a day", formatNumber(item.sold))}
        {line("Daily potential", formatNumber(economics.dailyPotential), result(economics.dailyPotential))}
        {line("Profit per focus", formatNumber(economics.profitPerFocus), result(economics.profitPerFocus))}
        {line("Station fee", formatNumber(economics.stationFee))}
        {line("Sales tax", formatNumber(economics.salesTax))}
        {journal > 0 ? line("Journals", `+${formatNumber(journal)}`, "is-gain") : null}
      </dl>
      {onCalculator ? (
        <div className="bp-more">
          <p>{held ? "Held: click its line again to let go." : "Click a line to hold it here."}</p>
          <button type="button" onClick={() => onCalculator(item.id)}>Open in the Crafting Calculator<span aria-hidden="true"> →</span></button>
        </div>
      ) : null}
      <p className="bp-id">{item.id}</p>
    </div>
  );
}
