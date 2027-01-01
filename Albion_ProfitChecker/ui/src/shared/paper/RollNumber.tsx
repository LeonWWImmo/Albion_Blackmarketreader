import type { CSSProperties } from "react";
import "./rollNumber.css";

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

/** A number whose digits are wheels that roll to their place, on the first value and on every new one. `gold`: struck in gold.
 * `steady`: every digit takes the same room, for a clock that would else tremble. */
export function RollNumber({ value, gold, steady, className = "" }: { value: string; gold?: boolean; steady?: boolean; className?: string }) {
  const signs = [...value];
  return (
    <strong className={`gn${gold ? " is-gold" : ""}${steady ? " is-steady" : ""} ${className}`}>
      <span className="sr-only">{value}</span>
      <span className="gn-row" aria-hidden="true">
        {signs.map((sign, i) => {
          const at = signs.length - i; // counted from the end: a new digit in front leaves the others in place
          return /\d/.test(sign) ? (
            <span key={at} className="gn-slot" style={{ "--d": sign, "--i": i } as CSSProperties}>
              <span className="gn-size">{sign}</span>
              <span className="gn-wheel">{DIGITS.map((digit) => <i key={digit}>{digit}</i>)}</span>
            </span>
          ) : (
            <i key={at} className="gn-dot">{sign}</i>
          );
        })}
      </span>
    </strong>
  );
}
