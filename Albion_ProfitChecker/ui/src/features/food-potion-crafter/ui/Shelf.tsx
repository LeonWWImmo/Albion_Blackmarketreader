// The best recipes of the list on a shelf, each with its price tag: a kitchen board for food, an
// apothecary's cupboard for potions.
import { CutOut, kindOf } from "@shared/paper/kit";
import "./shelf.css";

export type ShelfItem = { key: string; id: string; name: string; level: string; gain: string; note: string; sold: string; spare: string };

export function Shelf({ kind, items, waiting, picked, onPick }: { kind: "food" | "potion"; items: ShelfItem[]; /** the prices are on their way: the empty shelf keeps the place */ waiting: boolean; picked?: string | null; onPick: (item: ShelfItem) => void }) {
  if (!items.length) return waiting ? <div className={`sh is-${kind} is-waiting`} /> : null;
  return (
    <section className={`sh is-${kind}`} aria-label={kind === "food" ? "The best dishes now" : "The best potions now"}>
      <h3>Most silver a day right now</h3>
      <ul>
        {items.map((item) => (
          <li key={item.key}>
            <button type="button" className={item.key === picked ? "is-on" : ""} title={`${item.name} ${item.level}: open its calculator`} onClick={() => onPick(item)}>
              <CutOut key={kindOf(item.id)} id={item.id} spare={item.spare} eager />
              <span className="sh-tag">
                <strong>{item.gain} <i>a day</i></strong>
                <b>{item.name}</b>
                <small>{item.level} · {item.note}</small>
                <small>{item.sold}</small>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
