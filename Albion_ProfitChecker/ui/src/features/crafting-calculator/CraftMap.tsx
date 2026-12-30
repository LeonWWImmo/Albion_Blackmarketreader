// The item on the workbench and where crafting it pays: one field per tier and enchantment, greener the
// more it brings on its cost. A field picks its line of the table.
import type { CSSProperties, ReactNode } from "react";
import "./craftMap.css";

export type MapCell = { key: string; tier: number; enchant: number; gain: number | null; profit: string; suspect: boolean };

const ENCHANTS = [0, 1, 2, 3, 4];

export function CraftMap({ cells, picked, onPick, children }: { cells: MapCell[]; picked: string; onPick: (key: string) => void; children?: ReactNode }) {
  const tiers = [...new Set(cells.map((cell) => cell.tier))];
  const real = cells.filter((cell) => cell.gain !== null && !cell.suspect);
  const best = real.reduce<MapCell | null>((top, cell) => ((cell.gain ?? 0) > (top?.gain ?? 0) ? cell : top), null);
  return (
    <section className={`cm${children ? "" : " is-bare"}`} aria-label="Where it pays">
      {children}
      <div className="cm-map" role="group" aria-label="Gain by tier and enchantment">
        <span aria-hidden="true" />
        {ENCHANTS.map((enchant) => <span key={enchant} className="cm-head">.{enchant}</span>)}
        {tiers.map((tier) => [
          <span key={tier} className="cm-head">T{tier}</span>,
          ...ENCHANTS.map((enchant) => {
            const cell = cells.find((one) => one.tier === tier && one.enchant === enchant);
            if (!cell) return <span key={enchant} />;
            const { gain, suspect } = cell;
            const look = gain === null ? " is-empty" : suspect ? " is-suspect" : gain >= 0 ? " is-gain" : " is-loss";
            // 60% and more on the cost is as green as it gets
            const heat = gain === null ? 0 : Math.round(10 + Math.min(1, Math.abs(gain) / 60) * 42);
            return (
              <button
                key={enchant}
                type="button"
                className={`cm-cell${look}${cell.key === picked ? " is-on" : ""}${cell === best ? " is-best" : ""}`}
                style={{ "--heat": `${heat}%` } as CSSProperties}
                aria-pressed={cell.key === picked}
                title={gain === null ? `T${tier}.${enchant}: a price is missing` : suspect ? `T${tier}.${enchant}: check the price` : `T${tier}.${enchant}: ${cell.profit} silver${cell === best ? ", the best one" : ""}`}
                onClick={() => onPick(cell.key)}
              >
                {gain === null ? "–" : suspect ? "?" : `${gain > 0 ? "+" : ""}${Math.round(gain)}%`}
              </button>
            );
          })
        ])}
      </div>
    </section>
  );
}
