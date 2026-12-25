import { useLocation } from "react-router-dom";
import { currentTool } from "./toolTabs";
import "./toolNav.css";

/** The tool's name in its header, in a typeface of its own (gold: a premium tool). */
export function ToolTitle() {
  const { pathname } = useLocation();
  const tool = currentTool(pathname);
  if (!tool) return null;
  return (
    <span key={tool.to} className={`tool-title${tool.premium ? " is-premium" : ""}`}>
      <span className="tool-title-name">{tool.label}</span>
    </span>
  );
}
