// The bar and the foot of the pages around the tools: homepage, premium, sign-in, account, legal.
import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { premiumVisible } from "@shared/premium/visible";
import { ThemeIcon, ThemePicker } from "@shared/theme/ThemePicker";
import { MobileNavBurger } from "./MobileNavBurger";
import { toolTabs } from "./toolTabs";
import "./siteBar.css";

type SiteBarProps = {
  /** where "Tools" leads, on the homepage itself its own section */
  tools?: string;
  /** instead of "Sign in": the account of a page that knows it, or null on the sign-in page */
  right?: ReactNode;
};

export function SiteBar({ tools = "/#platform-overview", right }: SiteBarProps) {
  const { pathname } = useLocation();
  return (
    <header className="sb">
      <MobileNavBurger />
      <Link className="sb-logo" to="/" aria-label="Blackmarket Reader, home">
        <img src="/picture/rail-logo.webp" alt="" width={34} height={34} />
        <span>Blackmarket Reader</span>
      </Link>
      <nav aria-label="Site">
        <a href={tools}>Tools</a>
        <Link to="/guides">Guides</Link>
        <Link to="/community">Discord</Link>
        {premiumVisible() ? <Link className="is-gold-link" to="/premium" aria-current={pathname === "/premium" ? "page" : undefined}>Premium</Link> : null}
      </nav>
      <LookButton />
      {right === undefined ? <Link className="sb-signin" to="/login">Sign in</Link> : right ? <div className="sb-right">{right}</div> : null}
    </header>
  );
}

const IN_FOOT = ["/dashboard", "/prices", "/gold-tracker", "/guild"];
export function SiteFoot() {
  return (
    <footer className="sb-foot">
      <nav aria-label="Footer">
        <div><b>Guides</b><Link to="/guides">All guides</Link><Link to="/guides/albion-crafting-profit">Crafting profit</Link><Link to="/guides/albion-refining-profit">Refining profit</Link><Link to="/guides/albion-black-market-flipping">Black Market flipping</Link></div>
        <div><b>Tools</b>{toolTabs().filter((tab) => IN_FOOT.includes(tab.to)).map((tab) => <Link key={tab.to} to={tab.to}>{tab.label}</Link>)}</div>
        <div><b>Legal</b><Link to="/legal#impressum">Impressum</Link><Link to="/legal#terms">Terms</Link><Link to="/legal#privacy">Privacy</Link></div>
        <div><b>Social</b><Link to="/community">Discord</Link></div>
      </nav>
      <p>Blackmarket Reader is made by Albion players. It is a fan-made tool and is not affiliated with, endorsed by, or sponsored by Sandbox Interactive GmbH or Albion Online.</p>
      <p>This site uses a database for sign-in and may process user data such as email addresses for login purposes. No personal data is sold or shared with third parties. &copy; {new Date().getFullYear()} Blackmarket Reader</p>
    </footer>
  );
}

/** Light, dark or a city (the tools have it in their rail, phones in the menu). */
function LookButton() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !(event.target as Element).closest(".sb-look")) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  return (
    <div className="sb-look">
      <button type="button" aria-expanded={open} aria-label="Look of the site" title="Look of the site" onClick={() => setOpen(!open)}><ThemeIcon /></button>
      {open ? <div className="sb-look-pop"><ThemePicker /></div> : null}
    </div>
  );
}
