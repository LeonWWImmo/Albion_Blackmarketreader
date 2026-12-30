import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useMediaQuery } from "@shared/hooks/useMediaQuery";
import { currentTool, leavesDashboard, sitePage, toolTabs } from "./toolTabs";
import { TOOL_ICONS } from "./toolIcons";
import { ThemeIcon, useNextTheme } from "@shared/theme/ThemePicker";
import { hasOwnLook } from "@shared/theme/theme";
import { DiscordIcon } from "./DiscordIcon";
import "./toolRail.css";
import "@shared/premium/premiumTool.css";

const PIN_KEY = "bmr-rail-open";
/** From here on the page has room beside the pinned rail (the same width in toolRail.css). */
const PIN_QUERY = "(min-width: 1440px)";

function readPinned(): boolean {
  try {
    return localStorage.getItem(PIN_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * The side rail with every tool (desktop and tablet; phones use MobileNavBurger). App renders it once
 * beside the routes, so it stays while the pages change and the marker slides to the next tool. Closed
 * it shows the icons, under the pointer it opens over the page, and pinned it stays open beside it.
 * Narrower touch screens have no pointer to open it: there the button at the foot opens it over the page.
 */
export function ToolRail({ onAim }: { onAim?: (path: string) => void }) {
  const look = useNextTheme();
  const aim = useRef(0);
  const { pathname } = useLocation();
  const active = currentTool(pathname);
  const beside = sitePage(pathname);
  const shown = Boolean(active || beside);
  const [pinned, setPinned] = useState(readPinned);
  const wide = useMediaQuery(PIN_QUERY);
  const [peek, setPeek] = useState(false);
  const rail = useRef<HTMLElement>(null);
  const [mark, setMark] = useState<{ top: number; height: number } | null>(null);
  const activeLink = useRef<HTMLAnchorElement>(null);

  // the page leaves room for the rail (toolRail.css)
  useLayoutEffect(() => {
    document.body.classList.toggle("with-rail", shown);
    document.body.classList.toggle("rail-pinned", shown && wide && pinned);
    return () => document.body.classList.remove("with-rail", "rail-pinned");
  }, [shown, wide, pinned]);

  // a premium tool wears gold (premiumTool.css)
  const gold = Boolean(active?.premium && active.group);
  useLayoutEffect(() => {
    document.body.classList.toggle("premium-tool", gold);
    return () => document.body.classList.remove("premium-tool");
  }, [gold]);

  useLayoutEffect(() => {
    const place = () => {
      const link = activeLink.current;
      setMark(link?.offsetHeight ? { top: link.offsetTop, height: link.offsetHeight } : null);
    };
    place();
    window.addEventListener("resize", place); // the rows follow the window's height
    return () => window.removeEventListener("resize", place);
  }, [active?.to]);

  // the header is one with the page until something scrolls under it (toolNav.css)
  useEffect(() => {
    const onScroll = () => document.body.classList.toggle("is-scrolled", shown && window.scrollY > 6);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      document.body.classList.remove("is-scrolled");
    };
  }, [shown]);

  // on a low window the list scrolls: keep the current tool in view
  // (braces: newer browsers return a promise here, which React would take for the effect's cleanup)
  useEffect(() => {
    activeLink.current?.scrollIntoView({ block: "nearest" });
  }, [active?.to]);

  useEffect(() => setPeek(false), [pathname, wide]);
  useEffect(() => {
    if (!peek) return;
    const onDown = (event: PointerEvent) => {
      if (!rail.current?.contains(event.target as Node)) setPeek(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [peek]);

  if (!shown) return null;

  const open = wide ? pinned : peek;
  const toggle = () => {
    if (!wide) return setPeek(!peek);
    const next = !pinned;
    setPinned(next);
    try {
      localStorage.setItem(PIN_KEY, next ? "1" : "0");
    } catch {
      // private mode: it stays open for this visit
    }
  };

  const tools = toolTabs().filter((tab) => tab.to !== "/");
  return (
    <aside ref={rail} className={`tool-rail${open ? " is-open" : ""}`}>
      <Link className="tool-rail-home" to="/" reloadDocument={leavesDashboard(pathname)} aria-label="Blackmarket Reader, home">
        <span className="tool-rail-icon">
          <img src="/picture/rail-logo.webp" alt="" width={36} height={36} />
        </span>
        <span className="tool-rail-label">Blackmarket Reader</span>
      </Link>
      <nav className="tool-rail-list" aria-label="Tools">
        {mark && active ? (
          <span
            className={`tool-rail-mark${active.to === "/premium" ? " is-premium" : ""}`}
            style={{ height: mark.height, transform: `translateY(${mark.top}px)` }}
            aria-hidden="true"
          />
        ) : null}
        {tools.map((tab, i) => {
          const on = tab.to === active?.to;
          return (
            <Fragment key={tab.to}>
              {tab.group !== tools[i - 1]?.group ? (
                <span className="tool-rail-group" aria-hidden="true">
                  <span>{tab.group}</span>
                </span>
              ) : null}
              <Link
                ref={on ? activeLink : undefined}
                className={`tool-rail-link${on ? " active" : ""}`}
                to={tab.to}
                reloadDocument={!on && leavesDashboard(pathname)}
                aria-current={on ? "page" : undefined}
                onPointerEnter={() => {
                  window.clearTimeout(aim.current);
                  // not for rows the pointer only passes; from the dashboard the page loads fresh anyway
                  if (!on) aim.current = window.setTimeout(() => onAim?.(tab.to), 90);
                }}
                onPointerLeave={() => window.clearTimeout(aim.current)}
              >
                <span className="tool-rail-icon">
                  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                    {TOOL_ICONS[tab.to]}
                  </svg>
                </span>
                <span className="tool-rail-label">{tab.label}</span>
                {tab.premium && tab.group ? (
                  <svg className="tool-rail-crown" viewBox="0 0 24 24" role="img" aria-label="Premium">
                    {TOOL_ICONS["/premium"]}
                  </svg>
                ) : null}
              </Link>
            </Fragment>
          );
        })}
      </nav>
      <Link className={`tool-rail-pin is-discord${beside?.to === "/community" ? " is-here" : ""}`} to="/community" aria-current={beside?.to === "/community" ? "page" : undefined} reloadDocument={leavesDashboard(pathname)} title="Our Discord">
        <span className="tool-rail-icon"><DiscordIcon /></span>
        <span className="tool-rail-label">Discord</span>
      </Link>
      {hasOwnLook(pathname) ? null : (
        <button type="button" className="tool-rail-pin is-look" aria-label={`Look: ${look.name}. Switch to ${look.next}`} title={`Switch to ${look.next}`} onClick={look.go}>
          <span className="tool-rail-icon"><ThemeIcon /></span>
          <span className="tool-rail-label">{look.name}</span>
        </button>
      )}
      <button type="button" className="tool-rail-pin" aria-expanded={open} onClick={toggle}>
        <span className="tool-rail-icon">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
            <path d="M9.5 4.5v15" />
            <path className="tool-rail-chevron" d="m13.5 9.5 2.5 2.5-2.5 2.5" />
          </svg>
        </span>
        <span className="tool-rail-label">{open ? "Collapse" : "Keep open"}</span>
      </button>
    </aside>
  );
}
