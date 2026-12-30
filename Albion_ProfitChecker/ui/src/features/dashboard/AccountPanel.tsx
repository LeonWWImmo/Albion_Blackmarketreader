// The account panel. It is loaded when it is opened for the first time: most visits never do.
import { useEffect, useRef, useState, type RefObject } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AccountSecurity } from "@shared/account/AccountSecurity";
import { PriceCoverage } from "@shared/account/PriceCoverage";
import { isGuest } from "@shared/auth/guestMode";
import { PremiumSection } from "@shared/premium/PremiumSection";
import type { RegionId } from "@shared/region/regions";
import { crestPicture } from "@shared/theme/factions";
import { ThemePicker } from "@shared/theme/ThemePicker";
import { GuestSignInLink } from "@shared/ui/GuestSignInLink";
import { RegionSwitch } from "@shared/ui/RegionSwitch";
import "./accountPanel.css";

const AVATARS = [
  "/picture/Bridgewatch.png",
  "/picture/Carleon.png",
  "/picture/Martlockwappen.png",
  "/picture/Lymhurstwappen.png",
  "/picture/Thefortwappen.png",
  "/picture/Fortsterlingwappen.png"
];

type Props = {
  open: boolean;
  onClose: () => void;
  /** the header's button: a click on it is not one beside the panel */
  opener: RefObject<HTMLButtonElement>;
  user: { email: string | null; avatar: string };
  region: RegionId;
  /** null for guests */
  client: SupabaseClient | null;
  onAvatar: (path: string) => void;
  onRegion: (region: RegionId) => void;
  onLogout: () => void;
};

export function AccountPanel({ open: wanted, onClose, opener, user, region, client, onAvatar, onRegion, onLogout }: Props) {
  const root = useRef<HTMLElement>(null);
  // loaded just now: first closed, so that it slides in as every other time
  const [there, setThere] = useState(false);
  useEffect(() => {
    root.current?.getBoundingClientRect();
    setThere(true);
  }, []);
  const open = wanted && there;

  useEffect(() => {
    if (!open) return;
    document.body.classList.add("panel-open");
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key !== "Escape" : root.current?.contains(event.target as Node) || opener.current?.contains(event.target as Node)) return;
      onClose();
    };
    document.addEventListener("click", close);
    document.addEventListener("keydown", close);
    return () => {
      document.body.classList.remove("panel-open");
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", close);
    };
  }, [open, onClose, opener]);

  return (
    <section ref={root} className={`account-panel ${open ? "open" : ""}`} onClick={(event) => event.stopPropagation()}>
      <div className="account-header">
        <div className="avatar-ring">
          <img className="avatar-big" src={crestPicture(user.avatar)} alt="avatar" />
          <span className="status-dot" aria-hidden="true"></span>
        </div>
        <div className="user-info">
          {isGuest() ? (
            <GuestSignInLink />
          ) : (
            <>
              <span className="email">{user.email || "-"}</span>
              <span className="status">Logged in</span>
              <div className="badge-row">
                <span className="badge-chip">Active</span>
                <span className="badge-chip muted">Secure</span>
              </div>
            </>
          )}
        </div>
        <button className="close-btn" aria-label="Close" onClick={() => onClose()}>X</button>
      </div>

      <div className="panel-section">
        <h4>Look</h4>
        <ThemePicker />
      </div>

      <div className="panel-section">
        <h4>Select profile avatar</h4>
        <div className="avatar-grid">
          {AVATARS.map((src) => (
            <img
              key={src}
              src={crestPicture(src)}
              data-avatar={src}
              alt=""
              onClick={() => onAvatar(src)}
            />
          ))}
        </div>
      </div>

      <div className="panel-section">
        <h4>Data region</h4>
        <RegionSwitch value={region} onChange={onRegion} />
      </div>

      <div className="panel-section">
      <h4>Guides</h4>
      <a className="panel-guides-link" href="/guides">
        Albion Online guides
        <span aria-hidden="true"> &rsaquo;</span>
      </a>
    </div>

    <PriceCoverage region={region} open={open} />
    <PremiumSection open={open} />

    <div className="account-actions">
        {!isGuest() && (
          <AccountSecurity client={client} email={user.email} />
        )}
        <button className="btn danger" onClick={onLogout}>{isGuest() ? "Exit guest mode" : "Logout"}</button>
      </div>

      <div className="account-help">
        <span>Need help?</span>
        <a href="https://discord.gg/HF2Ctg73m5" target="_blank" rel="noopener noreferrer">Join Discord</a>
        <a href="mailto:blackmarketreader@gmail.com">blackmarketreader@gmail.com</a>
      </div>
    </section>
  );
}
