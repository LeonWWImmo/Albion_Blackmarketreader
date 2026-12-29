// The switch between a tool's looks, at the lower edge of the window. The keys 1 to 4 do the same, so two
// looks can be compared back and forth without looking for the button.
import { useEffect } from "react";
import type { Look, LookChoice } from "./looks";
import "./lookSwitch.css";

export default function LookSwitch({ look, onLook, choice }: { look: Look; onLook: (look: Look) => void; choice: LookChoice }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || (event.target as HTMLElement).closest?.("input, select, textarea, [contenteditable]")) return;
      const hit = choice[Number(event.key) - 1];
      if (hit) onLook(hit[0]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [choice, onLook]);
  return (
    <div className="look-switch" role="group" aria-label="Look of this tool">
      {choice.map(([key, name], place) => (
        <button key={key} type="button" className={key === look ? "is-on" : ""} aria-pressed={key === look} title={`Key ${place + 1}`} onClick={() => onLook(key)}>
          {name}
        </button>
      ))}
    </div>
  );
}
