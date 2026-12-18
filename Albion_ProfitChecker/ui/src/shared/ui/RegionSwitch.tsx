import type { CSSProperties } from "react";
import "./regionSwitch.css";
import { REGIONS, type RegionId } from "../region/regions";

type SwitchRegion = RegionId;

/**
 * The server switch of the account panel: one side of the pill per server, the picked one lit up
 * with a thumb that slides over. Same choice as the old select, same `onChange`.
 */
export function RegionSwitch({ value, onChange }: { value: SwitchRegion; onChange: (next: SwitchRegion) => void }) {
  const index = Math.max(0, REGIONS.findIndex((r) => r.id === value));
  const picked = REGIONS[index];
  const track = { "--rs-count": REGIONS.length, "--rs-index": index } as CSSProperties;
  return (
    <div className="region-switch">
      <div className={`region-switch-track is-${value}`} role="radiogroup" aria-label="Server region" style={track}>
        <span className="region-switch-thumb" aria-hidden="true" />
        {REGIONS.map((r) => (
          <button
            key={r.id}
            type="button"
            role="radio"
            aria-checked={value === r.id}
            className={`region-switch-option${value === r.id ? " is-on" : ""}`}
            onClick={() => value !== r.id && onChange(r.id)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.6" />
              <ellipse cx="12" cy="12" rx="4.2" ry="9" fill="none" stroke="currentColor" strokeWidth="1.6" />
              <path d="M3.2 9h17.6M3.2 15h17.6" fill="none" stroke="currentColor" strokeWidth="1.6" />
            </svg>
            <span className="region-switch-text">
              <b>{r.short}</b>
              <small>{r.name}</small>
            </span>
          </button>
        ))}
      </div>
      <p className="region-switch-note">
        <span className="region-switch-dot" aria-hidden="true" />
        Prices and data of the {picked.name} server
      </p>
    </div>
  );
}
