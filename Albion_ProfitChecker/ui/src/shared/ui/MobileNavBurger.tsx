import { Fragment, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation } from "react-router-dom";
import { isActiveTab, leavesDashboard, toolTabs } from "./toolTabs";
import { TOOL_ICONS } from "./toolIcons";
import { ThemePicker } from "@shared/theme/ThemePicker";
import { hasOwnLook } from "@shared/theme/theme";
import "./mobileNavBurger.css";

/**
 * Phone-only burger menu (top-left) that opens a drawer to switch between tools. Hidden on desktop
 * (the inline nav is shown there instead). Portalled to <body> so no ancestor can clip it.
 * `accent` tints the button + active item to the current tool's colour.
 */
export function MobileNavBurger({ accent }: { accent?: string }) {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const accentVar = accent ? ({ ["--tool-accent"]: accent } as CSSProperties) : undefined;

  return (
    <>
      <button type="button" className="mnav-burger" aria-label="Open menu" style={accentVar} onClick={() => setOpen(true)}>
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M3 6h18M3 12h18M3 18h18" />
        </svg>
      </button>

      {open
        ? createPortal(
            <div className="mnav-overlay" style={accentVar} onClick={() => setOpen(false)}>
              <nav className="mnav-drawer" onClick={(e) => e.stopPropagation()}>
                <div className="mnav-head">
                  <span>Tools</span>
                  <button type="button" className="mnav-close" aria-label="Close" onClick={() => setOpen(false)}>
                    ×
                  </button>
                </div>
                {toolTabs().map((tool, i, all) => (
                  <Fragment key={tool.to}>
                    {tool.group && tool.group !== all[i - 1]?.group ? <span className="mnav-group">{tool.group}</span> : null}
                    <Link
                      to={tool.to}
                      reloadDocument={leavesDashboard(pathname)}
                      className={`mnav-item ${isActiveTab(tool.to, pathname) ? "active" : ""}${tool.premium ? " is-premium" : ""}`}
                      onClick={() => setOpen(false)}
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                        {TOOL_ICONS[tool.to] ?? <path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z" />}
                      </svg>
                      {tool.label}
                      {tool.premium && tool.group ? (
                        <svg className="mnav-crown" viewBox="0 0 24 24" role="img" aria-label="Premium">
                          {TOOL_ICONS["/premium"]}
                        </svg>
                      ) : null}
                    </Link>
                  </Fragment>
                ))}
                {hasOwnLook(pathname) ? null : (
                  <>
                    <div className="mnav-divider" role="separator" />
                    <span className="mnav-group">Look</span>
                    <div className="mnav-look"><ThemePicker /></div>
                  </>
                )}
                {/* Tool pages hide the floating Discord tile on phones (it shares the corner with the
                    filter button), so the community link lives here instead. */}
                <div className="mnav-divider" role="separator" />
                <Link
                  to="/community"
                  className={`mnav-item mnav-item-community ${pathname === "/community" ? "active" : ""}`}
                  onClick={() => setOpen(false)}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                    <path d="M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5h-7L8 20v-3.5H5A1.5 1.5 0 0 1 3.5 15V7A1.5 1.5 0 0 1 5 5.5z" />
                  </svg>
                  Discord
                </Link>
              </nav>
            </div>,
            document.body
          )
        : null}
    </>
  );
}
