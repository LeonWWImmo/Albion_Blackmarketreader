import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "./regionPicker.css";
import { REGIONS, isRegionId, type RegionId } from "../region/regions";
import { countRegionPick } from "../region/regionStats";

type PickerRegion = RegionId;

/**
 * True when the visitor has never chosen a server region: nothing stored on this device, none on
 * the account, and none in the shared link they arrived with (only Crafting Calculator links
 * carry one). Every tool asks once on the first visit, whichever page that visit starts on;
 * otherwise a player on the other server silently sees the wrong prices.
 */
export function needsRegionChoice(
  profileRegion?: string | null,
  /** Region carried by a shared link. Only the Crafting Calculator reads `?region=`, so only it
   *  passes one; elsewhere a `?region=` in the address must not skip the question. */
  linkRegion: string | null = null
): boolean {
  const valid = (value: string | null | undefined) => isRegionId(value);
  if (valid(profileRegion)) return false;
  try {
    if (valid((localStorage.getItem("region") || "").toLowerCase())) return false;
  } catch {
    // storage blocked: asking every visit is better than guessing
  }
  return !valid(linkRegion);
}

type RegionPickerProps = {
  /** Called with the chosen region; the page applies it the same way as its own region switch. */
  onPick: (region: PickerRegion) => void;
};

/** First-visit server-region picker. Sits above every other overlay: the region decides which data loads. */
export function RegionPicker({ onPick }: RegionPickerProps) {
  function pick(region: PickerRegion) {
    // Stored here as well: a region switch that matches the current default writes nothing, and a
    // guest has no account to keep it on, so the choice would be asked for again on the next visit.
    try {
      localStorage.setItem("region", region);
    } catch {
      // storage blocked: the page still switches, it just cannot remember it
    }
    countRegionPick(region);
    onPick(region);
  }
  return <RegionModal title="Choose your server" lead="Prices differ per server. Pick the one you play on, you can switch it at the top of every tool." onPick={pick} />;
}

type RegionModalProps = {
  title: string;
  lead: string;
  /** the server the tools show now: marked, and picking it only closes */
  current?: PickerRegion;
  onPick: (region: PickerRegion) => void;
  /** without it the question has to be answered */
  onCancel?: () => void;
};

/** How long the picked globe is shown before the page switches (regionPicker.css, "is-picked"). */
const PICK_MS = 480;

/** The three servers as globes: the first visit's question and the switch behind the Region button. */
export function RegionModal({ title, lead, current, onPick, onCancel }: RegionModalProps) {
  const start = useRef<HTMLButtonElement | null>(null);
  const [picked, setPicked] = useState<PickerRegion | null>(null);
  const cancel = useRef(onCancel);
  cancel.current = onCancel;
  const pick = useRef(onPick);
  pick.current = onPick;

  // A modal question: focus starts on it, and the page behind cannot be reached with Tab while
  // it is open (the picker is portalled outside #root, so it stays usable).
  useEffect(() => {
    const app = document.getElementById("root");
    const before = document.activeElement as HTMLElement | null;
    app?.setAttribute("inert", "");
    start.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") cancel.current?.();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      app?.removeAttribute("inert");
      before?.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    if (!picked) return;
    const timer = window.setTimeout(() => pick.current(picked), PICK_MS);
    return () => window.clearTimeout(timer);
  }, [picked]);

  return createPortal(
    <div
      className={`region-overlay${picked ? " is-leaving" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="region-picker-title"
      // the tools close their account panel on clicks outside of it: a click in here is not one
      onClick={(event) => {
        event.stopPropagation();
        if (event.target === event.currentTarget && !picked) onCancel?.();
      }}
    >
      <div className="region-card">
        {onCancel ? (
          <button type="button" className="region-close" aria-label="Close" onClick={onCancel}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="m6 6 12 12M18 6 6 18" />
            </svg>
          </button>
        ) : null}
        <h3 id="region-picker-title">{title}</h3>
        <p className="region-lead">{lead}</p>
        <div className="region-grid">
          {REGIONS.map((r, i) => {
            const here = r.id === current;
            return (
              <button
                key={r.id}
                ref={(current ? here : i === 0) ? start : undefined}
                type="button"
                className={`region-option${here ? " is-current" : ""}${picked === r.id ? " is-picked" : ""}`}
                aria-current={here ? "true" : undefined}
                disabled={picked !== null}
                onClick={() => (here ? onCancel?.() : setPicked(r.id))}
              >
                <Globe region={r.id} />
                <span className="region-name">{r.name}</span>
                <span className="region-sub">{here ? "You are here" : r.short}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>,
    document.body
  );
}

/** The side of the earth each server is named after, drawn into a circle of 64. */
const LAND: Record<PickerRegion, string> = {
  eu: "m21 23 3-8 7-6 10-1 11 6 4 8-9 3-7-3-3 5-4-5-5 3-6 1zM18 15l4-3 1 5-3 3zM20 33l10-4 12 2 5 6 5 2-6 8-3 9-5 4-4-8-1-7-9-2-4-5z",
  us: "m11 15 11-6 13 1 6 6-5 5-2 6-6 2-1 5 5 4-2 2-8-6-4-8-6-5zM31 39l9 2 7 6-4 8-6 7-3-1-1-10-4-6zM44 7l8 3-4 6-5-3z",
  asia: "m5 21 8-9 15-5 17 2 11 8-4 6-4 6-5 6-5-3-1 9-4-4-3-7-4 9-5-8-8-2zM53 25l3 1-3 7-2-1zM33 44l7 2 7-1 1 2-9 2-6-2zM40 52l7-3 8 3 1 5-6 4-10-2z"
};

function Globe({ region }: { region: PickerRegion }) {
  return (
    <span className="region-globe" aria-hidden="true">
      <svg viewBox="0 0 64 64">
        <defs>
          <clipPath id={`globe-${region}`}>
            <circle cx="32" cy="32" r="29" />
          </clipPath>
          <radialGradient id={`globe-sea-${region}`} cx="35%" cy="28%" r="80%">
            <stop offset="0" stopColor="#1d4a55" />
            <stop offset=".55" stopColor="#0d2530" />
            <stop offset="1" stopColor="#050b11" />
          </radialGradient>
        </defs>
        <circle cx="32" cy="32" r="29" fill={`url(#globe-sea-${region})`} />
        <g clipPath={`url(#globe-${region})`}>
          <path className="region-grid-lines" d="M3 32h58M7 18h50M7 46h50M32 3v58M32 3c-22 14-22 44 0 58M32 3c22 14 22 44 0 58" />
          <path className="region-land" d={LAND[region]} />
        </g>
        <circle className="region-rim" cx="32" cy="32" r="29" />
      </svg>
    </span>
  );
}
