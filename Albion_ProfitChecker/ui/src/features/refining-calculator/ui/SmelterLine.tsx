// One material's way from T2 to T8 as a line of crucibles: each is filled as high as its best variant
// pays, an empty one loses. Every tier is made of the one before it, so they hang on one pipe.
import type { CSSProperties } from "react";
import { CutOut } from "@shared/paper/kit";
import { MATERIAL_BY_KEY, MATERIAL_DEFINITIONS, TIERS } from "../data";
import type { MaterialKey } from "../core/types";
import "./smelterLine.css";

type Row = { rowKey: string; logic: "standard" | "stacking"; variant: { materialKey: MaterialKey; tier: number; enchant: number }; profit: number; profitPercent: number; grossMaterialCost: number; netRevenue: number };
type SmelterLineProps<R extends Row> = {
  rows: R[];
  material: MaterialKey;
  onMaterial: (material: MaterialKey) => void;
  picked: string | undefined;
  onPick: (row: R) => void;
  /** "43.50% comes back in Thetford" */
  note: string;
};

const TOKEN: Record<MaterialKey, [raw: string, refined: string]> = { metal: ["ORE", "METALBAR"], wood: ["WOOD", "PLANKS"], fiber: ["FIBER", "CLOTH"], hide: ["HIDE", "LEATHER"], stone: ["ROCK", "STONEBLOCK"] };
const short = (n: number) => (Math.abs(n) >= 1e6 ? `${(n / 1e6).toFixed(1)}m` : Math.abs(n) >= 1e4 ? `${Math.round(n / 1e3)}k` : Math.round(n).toLocaleString("de-DE"));

export function SmelterLine<R extends Row>({ rows, material, onMaterial, picked, onPick, note }: SmelterLineProps<R>) {
  // the best variant of each tier; a price that cannot be real does not count
  const best = TIERS.map((tier) =>
    rows.filter((row) => row.variant.materialKey === material && row.variant.tier === tier && row.grossMaterialCost > 0 && row.netRevenue < 10 * row.grossMaterialCost).sort((a, b) => b.profit - a.profit)[0]
  );
  const top = Math.max(1, ...best.map((row) => row?.profitPercent ?? 0));
  return (
    <section className="sm" data-material={material} aria-label="Refining line">
      <div className="sm-tabs" role="group" aria-label="Material">
        {MATERIAL_DEFINITIONS.map(({ key, rawLabel, refinedLabel }) => (
          <button key={key} type="button" data-material={key} className={key === material ? "is-on" : ""} aria-pressed={key === material} onClick={() => onMaterial(key)}>
            <CutOut id={`T4_${TOKEN[key][0]}`} eager />
            <span><b>{rawLabel}</b><small>to {refinedLabel.toLowerCase()}</small></span>
          </button>
        ))}
      </div>
      <div className="sm-line">
        <p className="sm-raw"><CutOut id={`T4_${TOKEN[material][0]}`} large eager /><b>{MATERIAL_BY_KEY[material].rawLabel}</b><small>{note}</small></p>
        <ol>
          {best.map((row, i) => {
            const tier = TIERS[i];
            if (!row) return <li key={tier}><span className="sm-pot is-empty" /><b>T{tier}</b><strong>–</strong></li>;
            const { enchant } = row.variant;
            const pays = row.profit > 0;
            return (
              <li key={tier}>
                <button type="button" aria-pressed={row.rowKey === picked} className={row.rowKey === picked ? "is-on" : ""} title={`The best of T${tier}: .${enchant}, ${row.logic === "stacking" ? "refined from the lower tiers yourself" : "lower tier bought"}`} onClick={() => onPick(row)}>
                  <span className={`sm-pot${pays ? "" : " is-empty"}`} style={{ "--fill": `${pays ? Math.max(12, Math.min(100, (row.profitPercent / top) * 100)) : 0}%` } as CSSProperties}>
                    <CutOut id={`T4_${TOKEN[material][1]}`} eager />
                  </span>
                  <b>T{tier}{tier > 3 ? `.${enchant}` : ""}</b>
                  <strong className={pays ? "is-gain" : "is-loss"}>{pays ? "+" : ""}{short(row.profit)}</strong>
                  <small>{Math.round(row.profitPercent)}%</small>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
