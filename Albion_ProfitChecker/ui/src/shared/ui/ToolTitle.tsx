import { useLocation } from "react-router-dom";
import { currentTool } from "./toolTabs";
import { TOOL_ICONS } from "./toolIcons";
import "./toolNav.css";

/** The tool's name in its header, with its icon from the side rail (gold: a premium tool). */
export function ToolTitle() {
  const { pathname } = useLocation();
  const tool = currentTool(pathname);
  if (!tool) return null;
  return (
    <span key={tool.to} className={`tool-title${tool.premium ? " is-premium" : ""}`}>
      <span className="tool-title-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" focusable="false">
          {TOOL_ICONS[tool.to]}
        </svg>
      </span>
      <span className="tool-title-name">{tool.label}</span>
    </span>
  );
}
