import { Link, useLocation } from "react-router-dom";
import guideLinks from "virtual:guide-links";
import { TOOL_ICONS } from "./toolIcons";
import { currentTool, leavesDashboard, sitePage } from "./toolTabs";
import "./toolNav.css";

/** The guide's name in toolContent.json where it is not the page's own. */
const GUIDE_OF: Record<string, string> = { prices: "price-checker" };

/** The tool's name in its header, gold for a premium tool, and the way to its guide. */
export function ToolTitle() {
  const { pathname } = useLocation();
  const tool = currentTool(pathname);
  if (!tool) {
    const page = sitePage(pathname);
    return page ? <span className="tool-title"><span className="tool-title-name">{page.label}</span></span> : null;
  }
  const page = tool.to.slice(1);
  const guide = (guideLinks as Record<string, { slug: string } | undefined>)[GUIDE_OF[page] ?? page];
  return (
    <span key={tool.to} className={`tool-title${tool.premium ? " is-premium" : ""}`}>
      {tool.premium && tool.group ? <svg className="tool-title-crown" viewBox="0 0 24 24" role="img" aria-label="Premium">{TOOL_ICONS["/premium"]}</svg> : null}
      <span className="tool-title-name">{tool.label}</span>
      {guide ? (
        <Link className="tool-title-guide" to={`/guides/${guide.slug}`} reloadDocument={leavesDashboard(pathname)} title={`How the ${tool.label} works`}>
          Tool Guide
        </Link>
      ) : null}
    </span>
  );
}
