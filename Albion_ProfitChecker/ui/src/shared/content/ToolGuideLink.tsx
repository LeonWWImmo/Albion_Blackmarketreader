import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { AuthService } from "@shared/auth/authService";
import { DiscordIcon } from "@shared/ui/DiscordIcon";
import guideLinks from "virtual:guide-links";
import type { ToolSlug } from "./toolContentData";
import { useGuideDismissal } from "./useGuideDismissal";
import "./toolGuideLink.css";

const Arrow = () => (
  <svg className="tool-foot-arrow" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d="M5 12h13M12 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/**
 * The foot of a tool page: the way to its guide and to our Discord, as one line of the page.
 *
 * Visitors can hide it per tool; the choice is saved to their account (or this device when signed
 * out). Both stay reachable: the guide beside the tool's name, Discord in the side rail and the menu.
 */
export function ToolGuideLink({ slug, authService }: { slug: ToolSlug; authService?: AuthService | null }) {
  const guide = guideLinks[slug];
  const { dismissed, dismiss } = useGuideDismissal(slug, authService ?? null);

  const foot = useRef<HTMLElement>(null);
  const [settled, setSettled] = useState(false);
  // While the list above is still loading the foot would stand in the middle of the screen and jump away: it
  // shows once the list has pushed it out of view, or after a moment on a page that stays short.
  useEffect(() => {
    if (!foot.current) return;
    const show = () => setSettled(true);
    const timer = window.setTimeout(show, 2500);
    const watch = new IntersectionObserver(([entry]) => !entry.isIntersecting && show());
    watch.observe(foot.current);
    return () => {
      window.clearTimeout(timer);
      watch.disconnect();
    };
  }, []);

  if (!guide || dismissed) return null;

  return (
    <footer className={`tool-foot${settled ? "" : " is-waiting"}`} ref={foot}>
      <Link className="tool-foot-link" to={`/guides/${guide.slug}`} reloadDocument={slug === "dashboard"}>
        <small>Tool Guide</small>
        <strong>{guide.h1}<Arrow /></strong>
        <span>{guide.description}</span>
      </Link>
      <Link className="tool-foot-link is-discord" to="/community" reloadDocument={slug === "dashboard"}>
        <small><DiscordIcon />Discord</small>
        <strong>Ask, or tell us an idea<Arrow /></strong>
        <span>Daily market news, price alerts and the people who build this.</span>
      </Link>
      <button type="button" className="tool-foot-hide" onClick={dismiss}>
        Hide this line
      </button>
    </footer>
  );
}
