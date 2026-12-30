// A small "i" next to a label: hovering or focusing it shows a short explanation (what the value
// means, where it comes from, how old it is); a tap toggles it on touch screens, Escape closes it.
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import "./infoTip.css";

/** the phone breakpoint of infoTip.css, and the room kept to the screen's edge */
const PHONE = "(max-width: 640px)";
const EDGE = 8;

/** Whether a fixed or sticky element (not one the "i" sits in) lies over the top edge of the bubble. */
function coveredByBar(root: HTMLElement, box: DOMRect): boolean {
  const y = box.top + 4;
  return [box.left + 12, box.right - 12].some((x) =>
    document.elementsFromPoint(x, y).some((el) => !el.contains(root) && /fixed|sticky/.test(getComputedStyle(el).position))
  );
}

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

  // the bubble stays on screen: pushed left or right near an edge, below the "i" near the top or
  // where a fixed or sticky bar (a tool's tab navigation) would cover it (phones: CSS, fixed across)
  const place = () => {
    const el = root.current;
    const tip = el?.lastElementChild as HTMLElement | null;
    if (!el || !tip || window.matchMedia(PHONE).matches) return;
    el.style.removeProperty("--itip-shift");
    el.classList.remove("is-below");
    tip.style.display = "block"; // it may not be open yet
    const box = tip.getBoundingClientRect();
    const shift = box.right > window.innerWidth - EDGE ? window.innerWidth - EDGE - box.right : box.left < EDGE ? EDGE - box.left : 0;
    if (shift) el.style.setProperty("--itip-shift", `${Math.round(shift)}px`);
    if (box.top < EDGE || coveredByBar(el, box)) el.classList.add("is-below");
    tip.style.removeProperty("display");
  };

  return (
    <span ref={root} className={`itip${pinned ? " is-pinned" : ""}`} onMouseEnter={place} onFocus={place}>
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
          place();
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
