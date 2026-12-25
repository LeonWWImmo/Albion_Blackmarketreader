import type { ReactNode } from "react";

/**
 * The side rail's icons: one set of 24px line icons. The parts with a class move a little when the
 * pointer is on the tool (toolRail.css, "i-..."), each the way its tool does.
 */
export const TOOL_ICONS: Record<string, ReactNode> = {
  "/dashboard": (
    <>
      <path d="M3.5 4v14a2 2 0 0 0 2 2h15" />
      <path className="i-draw" pathLength={1} d="m7.5 15 4-4.5 3 2.8L20 7" />
      <path d="M15.8 6.5h4.7v4.7" />
    </>
  ),
  "/city-flipper": (
    <>
      <path className="i-right" d="M4 8h15m-4-4 4 4-4 4" />
      <path className="i-left" d="M20 16H5m4 4-4-4 4-4" />
    </>
  ),
  "/enchant-flipper": (
    <>
      <path className="i-up" d="m6 10.5 6-6 6 6" />
      <path className="i-up i-late" d="m6 15.5 6-6 6 6" />
      <path d="M6 20h12" />
    </>
  ),
  "/bm-crafter": (
    <>
      <g className="i-hammer">
        <path d="m12.6 4.4 5.9 5.9-3 3-5.9-5.9z" />
        <path d="m11.6 9.4-7 7a1.9 1.9 0 0 0 2.7 2.7l7-7" />
      </g>
      <path d="M14.5 20h6" />
    </>
  ),
  "/crafting-calculator": (
    <>
      <rect x="5" y="3" width="14" height="18" rx="2.5" />
      <path d="M8.7 7.5h6.6" />
      <path className="i-dots" d="M8.7 12h.01M12 12h.01M15.3 12h.01M8.7 16.3h.01M12 16.3h.01M15.3 16.3h.01" />
    </>
  ),
  "/refining-calculator": (
    <>
      <path className="i-flame" d="M12.3 3c.6 3.6 5.2 5.4 5.2 10.6a5.5 5.5 0 0 1-11 0c0-1.9.9-3.3 2-4.4.2 1.4.8 2.2 1.7 2.6-.2-3.4.7-6.5 2.1-8.8Z" />
      <path d="M7 21.3h10" />
    </>
  ),
  "/food-potion-crafter": (
    <>
      <path d="M9 3h6m-5 0v6.2L5.2 18a2 2 0 0 0 1.8 3h10a2 2 0 0 0 1.8-3L14 9.2V3" />
      <path d="M7.4 14.5h9.2" />
      <path className="i-bubble" d="M10.7 17.6h.01M13.6 17.2h.01" />
    </>
  ),
  "/city-crafter": (
    <>
      <path d="M5 20.5V8h2.6V5.5h2V8h4.8V5.5h2V8H19v12.5zM3.2 20.5h17.6" />
      <path className="i-gate" d="M10 20.5V16a2 2 0 0 1 4 0v4.5" />
    </>
  ),
  "/focus-planner": (
    <>
      <circle cx="12" cy="12" r="8.7" />
      <circle className="i-pulse" cx="12" cy="12" r="4.7" />
      <path d="M12 12h.01" />
    </>
  ),
  "/prices": (
    <g className="i-tag">
      <path d="M4 5.5v5.8a2 2 0 0 0 .6 1.4l7.3 7.3a1.9 1.9 0 0 0 2.7 0l5.4-5.4a1.9 1.9 0 0 0 0-2.7l-7.3-7.3a2 2 0 0 0-1.4-.6H5.5A1.5 1.5 0 0 0 4 5.5Z" />
      <path d="M8.3 8.3h.01" />
    </g>
  ),
  "/gold-tracker": (
    <>
      <path d="M4.5 12v5.5c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3V12" />
      <path d="M4.5 12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3" />
      <g className="i-coin">
        <ellipse cx="12" cy="6.5" rx="7.5" ry="3" />
        <path d="M4.5 6.5V12m15-5.5V12" />
      </g>
    </>
  ),
  "/loot-split": (
    <>
      <path className="i-lid" d="M4 11a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5z" />
      <path d="M4 11h16v8.5H4zM12 11v3.2" />
    </>
  ),
  "/islands": (
    <>
      <path d="M12.6 9c-1.3 3-1.8 6-1.6 9.5" />
      <path
        className="i-palm"
        d="M12.6 9C10.8 6.2 8 5.6 5.5 7.3c2.6-.2 4.9.4 7.1 1.7Zm0 0c.1-3 2.4-5 5.4-4.5-2.2.8-4 2.3-5.4 4.5Zm0 0c2.9-.8 5.6.5 6.6 3.5-1.9-1.9-4.1-3-6.6-3.5Z"
      />
      <path d="M3.5 20.5c1.7-1.5 4.9-2 8.5-2s6.8.5 8.5 2" />
    </>
  ),
  "/guild": (
    <>
      <path d="m12 3 7.5 2.7v5.6c0 4.6-3 8-7.5 9.7-4.5-1.7-7.5-5.1-7.5-9.7V5.7z" />
      <path className="i-sword" d="M12 7.3v8.7m-2.7-3h5.4" />
    </>
  ),
  "/premium": (
    <>
      <path className="i-crown" d="m3.8 8 4.3 3.5L12 5l3.9 6.5L20.2 8l-1.6 9H5.4z" />
      <path d="M6 20.5h12" />
    </>
  )
};
