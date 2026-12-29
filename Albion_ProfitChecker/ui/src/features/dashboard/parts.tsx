// What the bar and the average profit's panel share.
import type { ReactNode } from "react";
import type { ProfitDay } from "./deals";

type PickProps<T extends string> = {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onPick: (value: T) => void;
  /** its explanation */
  children?: ReactNode;
};

export function Pick<T extends string>({ label, value, options, onPick, children }: PickProps<T>) {
  return (
    <div className="fl-pick" role="group" aria-label={label}>
      {options.map(([key, text]) => (
        <button key={key} type="button" className={key === value ? "is-on" : ""} aria-pressed={key === value} onClick={() => onPick(key)}>
          {text}
        </button>
      ))}
      {children}
    </div>
  );
}

/** the charts' own units: they stretch to their box */
export const W = 600;

/** The days as a line, in a box of W by `height`. */
export function line(days: ProfitDay[], span: number, height: number, pad: number) {
  const values = days.map((day) => day.value);
  const low = Math.min(...values);
  const room = Math.max(...values) - low || 1;
  const points = days.map(({ day, value }) => [(day / (span - 1)) * W, height - pad - ((value - low) / room) * (height - 2 * pad)] as const);
  return { points, path: points.map(([x, y], place) => `${place ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("") };
}
