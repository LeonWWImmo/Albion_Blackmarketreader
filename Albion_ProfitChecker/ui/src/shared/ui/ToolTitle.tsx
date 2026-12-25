import type { CSSProperties } from "react";
import { useLocation } from "react-router-dom";
import { currentTool } from "./toolTabs";
import { TOOL_ICONS } from "./toolIcons";
import "./toolNav.css";

/**
 * The tool's name in its header: its icon draws itself, the letters rise one after the other and a light
 * runs over them once. Desktop only: phones show the site's name between burger and account.
 */
export function ToolTitle() {
  const { pathname } = useLocation();
  const tool = currentTool(pathname);
  if (!tool) return null;
  let at = 0;
  return (
    <span className={`tool-title${tool.premium ? " is-premium" : ""}`} aria-label={tool.label}>
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        {TOOL_ICONS[tool.to]}
      </svg>
      <span className="tool-title-name" data-name={tool.label} aria-hidden="true">
        {tool.label.split(" ").map((word) => (
          <span key={word} className="tool-title-word">
            {[...word].map((letter) => (
              <i key={at} style={{ "--i": at++ } as CSSProperties}>
                {letter}
              </i>
            ))}
          </span>
        ))}
      </span>
    </span>
  );
}
