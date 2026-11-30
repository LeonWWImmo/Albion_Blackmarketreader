// A small "i" next to a label: hovering or focusing it shows a short explanation (what the value
// means, where it comes from, how old it is); a tap toggles it on touch screens, Escape closes it.
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import "./infoTip.css";

export function InfoTip({ children, label = "More about this" }: { children: ReactNode; label?: string }) {
  const id = useId();
  const [pinned, setPinned] = useState(false);
  const root = useRef<HTMLSpanElement>(null);

  // a pinned (tapped) explanation closes on a tap elsewhere or Escape
  useEffect(() => {
    if (!pinned) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !root.current?.contains(event.target as Node)) setPinned(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [pinned]);

  return (
    <span ref={root} className={`itip${pinned ? " is-pinned" : ""}`}>
      <button
        type="button"
        className="itip-btn"
        aria-label={label}
        aria-describedby={id}
        aria-expanded={pinned}
        onClick={(event) => {
          // inside a clickable row or label the tap is only for the explanation
          event.preventDefault();
          event.stopPropagation();
          setPinned((open) => !open);
        }}
      >
        i
      </button>
      <span role="tooltip" id={id} className="itip-text">
        {children}
      </span>
    </span>
  );
}
