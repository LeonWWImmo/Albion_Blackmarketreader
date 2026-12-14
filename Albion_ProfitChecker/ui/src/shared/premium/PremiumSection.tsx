import { checkoutUrl, portalUrl, premiumVisible } from "./premium";
import { premiumDay as day, usePremium } from "./usePremium";
import "./premium.css";

/**
 * Account panel section: the player's premium (active until when, manage it) or the way to get it.
 * Renders nothing until premium opens (see premiumVisible). Loads when the panel opens.
 */
export function PremiumSection({ open }: { open: boolean }) {
  const visible = premiumVisible();
  const { state, busy, error, go } = usePremium(open && visible);

  if (!visible) return null;

  const login = `/login?next=${encodeURIComponent(window.location.pathname)}`;

  return (
    <div className="panel-section prem">
      {/* the gold card says it already when the player has premium */}
      {typeof state === "object" && state?.premium ? null : <h4>Premium</h4>}
      {state === null ? (
        <p className="prem-note">Loading…</p>
      ) : state === "failed" ? (
        <p className="prem-note">Could not load your premium right now.</p>
      ) : state === "guest" ? (
        <>
          <p className="prem-note">Guild reports, price alerts and more tools. Every tool stays free.</p>
          <a className="prem-btn" href={login}>
            Sign in to get premium
          </a>
          <More />
        </>
      ) : state.premium ? (
        <>
          <div className={`prem-card is-${state.status === "past_due" ? "due" : state.status === "cancelled" ? "ending" : "on"}`}>
            <Crown />
            <div className="prem-card-text">
              <b className="prem-card-title">Premium</b>
              <span className="prem-card-status">
                <i aria-hidden="true" />
                {state.status === "past_due"
                  ? "payment due"
                  : state.status === "on_trial" && state.renewsAt
                    ? `free trial · until ${day(state.renewsAt)}`
                    : state.status === "cancelled" && state.endsAt
                    ? `ends on ${day(state.endsAt)}`
                    : state.renewsAt
                      ? `active · renews ${day(state.renewsAt)}`
                      : "active"}
              </span>
            </div>
          </div>
          {state.status === "past_due" ? <p className="prem-note">Your last payment did not go through: update your card to keep premium.</p> : null}
          {state.manage ? (
            <button type="button" className="prem-btn" onClick={() => void go(portalUrl)} disabled={busy}>
              {busy ? "Opening…" : "Manage subscription"}
              <span aria-hidden="true"> &rsaquo;</span>
            </button>
          ) : null}
          {error ? (
            <p className="prem-error" role="alert">
              {error}
            </p>
          ) : null}
        </>
      ) : (state.status === "unpaid" || state.status === "past_due") && state.manage ? (
        <>
          <p className="prem-note">Your payment did not go through: update your card to get premium.</p>
          <button type="button" className="prem-btn" onClick={() => void go(portalUrl)} disabled={busy}>
            {busy ? "Opening…" : "Manage subscription"}
            <span aria-hidden="true"> &rsaquo;</span>
          </button>
          {error ? (
            <p className="prem-error" role="alert">
              {error}
            </p>
          ) : null}
        </>
      ) : state.open ? (
        <>
          <p className="prem-note">Guild reports, price alerts and more tools. Every tool stays free.</p>
          <button type="button" className="prem-btn" onClick={() => void go(checkoutUrl)} disabled={busy}>
            {busy ? "Opening checkout…" : state.trial ? "Start 3-day free trial" : "Get premium"}
          </button>
          {state.trial ? <p className="prem-note">Card needed, one free trial per card. Free for 3 days, then €4.99 / month. Cancel before it ends and you pay nothing.</p> : null}
          <More />
          {error ? (
            <p className="prem-error" role="alert">
              {error}
            </p>
          ) : null}
        </>
      ) : (
        <>
          <p className="prem-note">Premium is coming soon: guild reports, price alerts and more tools.</p>
          <More />
        </>
      )}
    </div>
  );
}

/** A small gold crown for the premium card. */
function Crown() {
  return (
    <svg className="prem-crown" viewBox="0 0 24 24" width="38" height="38" aria-hidden="true">
      <defs>
        <linearGradient id="prem-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffe7a8" />
          <stop offset="0.55" stopColor="#e0b252" />
          <stop offset="1" stopColor="#9a6b22" />
        </linearGradient>
      </defs>
      <path d="M3 8.5l4.6 3.6L12 4.5l4.4 7.6L21 8.5l-2 10H5z" fill="url(#prem-gold)" stroke="#5c3f12" strokeWidth="0.8" strokeLinejoin="round" />
      <rect x="5" y="19.6" width="14" height="2" rx="1" fill="url(#prem-gold)" />
    </svg>
  );
}

function More() {
  return (
    <a className="prem-more" href="/premium">
      What's in premium<span aria-hidden="true"> &rsaquo;</span>
    </a>
  );
}
