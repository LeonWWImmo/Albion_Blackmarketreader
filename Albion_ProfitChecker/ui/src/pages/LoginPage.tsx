import { useEffect, useMemo, useState } from "react";
import { assetUrl, createAuthService, enterGuest, exitGuest, parseRegion } from "@shared/index";
import type { AuthService } from "@shared/index";
import { sendPasswordLink } from "@shared/account/accountMail";
import { MailHint } from "@shared/account/MailHint";
import { REGION_IDS } from "@shared/region/regions";
import "./login.css";

type AuthMode = "login" | "register" | "forgot";

const ALLOWED_NEXT_PATHS = new Set([
  "/",
  "/dashboard",
  "/bm-crafter",
  "/crafting-calculator",
  "/refining-calculator",
  "/food-potion-crafter",
  "/gold-tracker",
  "/loot-split",
  "/prices",
  "/guild",
  "/community",
  "/legal",
  "/premium",
  "/city-flipper",
  "/enchant-flipper",
  "/city-crafter",
  "/focus-planner",
  "/islands"
]);
// pages below a tool, allowed as patterns: Price Checker items (/prices/adepts-bag) and guild pages
// (/guild/eu/angry-fuzzies, /guild/eu/angry-fuzzies/activity)
const ALLOWED_NEXT_PATTERNS = [
  /^\/prices\/[a-z0-9-]{1,160}$/,
  new RegExp(`^/guild/(${REGION_IDS.join("|")})/[a-z0-9-]{1,90}(/[a-z]{1,20})?$`)
];

function getSafeNextPath(value: string | null): string | null {
  if (!value) return null;
  const trimmed = String(value).trim();
  if (!trimmed.startsWith("/")) return null;
  if (trimmed.startsWith("//")) return null;
  if (trimmed.includes("://")) return null;
  if (trimmed === "/login") return null;

  try {
    const url = new URL(trimmed, window.location.origin);
    if (url.origin !== window.location.origin) return null;
    if (!ALLOWED_NEXT_PATHS.has(url.pathname) && !ALLOWED_NEXT_PATTERNS.some((pattern) => pattern.test(url.pathname))) return null;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return null;
  }
}

function navigateToInternalPath(path: string) {
  const safePath = getSafeNextPath(path) || "/dashboard";
  window.history.replaceState({}, "", safePath);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

export function LoginPage() {
  const [authService, setAuthService] = useState<AuthService | null>(null);
  // ?mode=register lets a "Create account" link elsewhere land on the right tab.
  const [authMode, setAuthMode] = useState<AuthMode>(() =>
    new URLSearchParams(window.location.search).get("mode") === "register" ? "register" : "login"
  );
  const [authError, setAuthError] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [regName, setRegName] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [forgotSent, setForgotSent] = useState("");
  const [forgotBusy, setForgotBusy] = useState(false);

  const nextPath = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return getSafeNextPath(params.get("next")) || "/dashboard";
  }, []);

  useEffect(() => {
    document.body.classList.add("login-body");
    document.body.classList.remove("dashboard-body", "landing-body", "bm-crafter", "panel-open");
    return () => {
      document.body.classList.remove("login-body");
    };
  }, []);

  useEffect(() => {
    const cfg = window.env;
    if (!cfg?.SUPABASE_URL || !cfg?.SUPABASE_ANON_KEY) {
      setCheckingSession(false);
      return;
    }
    setAuthService(createAuthService({ supabaseUrl: cfg.SUPABASE_URL, supabaseAnonKey: cfg.SUPABASE_ANON_KEY }));
  }, []);

  useEffect(() => {
    if (!authService) return;
    let cancelled = false;
    (async () => {
      const session = await authService.getSession().catch(() => null);
      if (cancelled) return;
      if (!session) {
        setCheckingSession(false);
        return;
      }
      const profile = await authService.getUserProfile().catch(() => {
        const user = session.user;
        if (!user) return null;
        const meta = (user.user_metadata || {}) as Record<string, unknown>;
        const region = parseRegion(meta.region);
        return {
          id: user.id,
          email: user.email || null,
          emailConfirmed: Boolean(user.email_confirmed_at),
          avatar: typeof meta.avatar === "string" ? meta.avatar : null,
          region
        };
      });
      if (cancelled) return;
      if (!profile?.emailConfirmed) {
        await authService.signOut().catch(() => undefined);
        setCheckingSession(false);
        return;
      }
      exitGuest(); // a real (incl. OAuth) session supersedes any guest flag
      navigateToInternalPath(nextPath);
    })();
    return () => {
      cancelled = true;
    };
  }, [authService, nextPath]);

  async function onLogin() {
    if (!authService) return;
    setAuthError("");
    try {
      await authService.signInWithPassword(authEmail.trim(), authPassword.trim());
      exitGuest(); // a real session supersedes any guest flag

      let sessionReady = false;
      for (let i = 0; i < 34; i += 1) {
        const session = await authService.getSession().catch(() => null);
        if (session) {
          sessionReady = true;
          break;
        }
        await sleep(150);
      }
      if (!sessionReady) {
        setAuthError("Login detected — the session needs a moment. Please try again.");
        return;
      }

      const profile = await authService.getUserProfile();
      if (!profile?.emailConfirmed) {
        await authService.signOut().catch(() => undefined);
        setAuthError("Please confirm your email first.");
        return;
      }

      if (sessionStorage.getItem("postRegisterReload") === "1") {
        sessionStorage.removeItem("postRegisterReload");
      }
      navigateToInternalPath(nextPath);
    } catch (error: any) {
      setAuthError(error?.message || "Login failed");
    }
  }

  async function onRegister() {
    if (!authService) return;
    setAuthError("");
    const displayName = regName.trim();
    const email = regEmail.trim();
    const password = regPassword.trim();

    if (!displayName || !email || !password) {
      setAuthError("Please fill in display name, email and password.");
      return;
    }

    try {
      const client = authService.client;
      try {
        const { data: existingName } = await client
          .from("profiles")
          .select("id")
          .eq("display_name", displayName)
          .limit(1);
        if (existingName && existingName.length > 0) {
          setAuthError("Display name is already taken.");
          return;
        }
      } catch {
        // table might not exist
      }

      const { data, error } = await client.auth.signUp({
        email,
        password,
        options: { data: { display_name: displayName } }
      });
      if (error) {
        const msg = String(error.message || "").toLowerCase();
        if (msg.includes("already") || msg.includes("exists") || msg.includes("registered")) {
          setAuthError("Account already exists. Please log in.");
          return;
        }
        if ((error as { status?: number }).status === 429) {
          setAuthError("Too many attempts. Please wait a moment and try again.");
          return;
        }
        throw error;
      }

      const userId = data?.user?.id;
      if (userId && displayName) {
        try {
          await client.from("profiles").upsert({ id: userId, display_name: displayName });
        } catch {
          // ignore
        }
      }

      sessionStorage.setItem("postRegisterReload", "1");
      setShowConfirmModal(true);
      await authService.signOut().catch(() => undefined);
      setAuthMode("login");
      setAuthError("");
    } catch (error: any) {
      setAuthError(error?.message || "Registration failed");
    }
  }

  async function onGoogle() {
    if (!authService) return;
    const nextParam = encodeURIComponent(nextPath);
    await authService.client.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/login?next=${nextParam}` }
    });
  }

  /** "Forgot password?": the same answer whether the address has an account or not. */
  async function onForgot() {
    if (!authService || forgotBusy) return;
    const email = authEmail.trim();
    setAuthError("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      setAuthError("Enter the email address of your account.");
      return;
    }
    setForgotBusy(true);
    const failed = await sendPasswordLink(authService.client, email, window.location.origin);
    setForgotBusy(false);
    if (failed) {
      setAuthError(failed);
      return;
    }
    setForgotSent(email);
  }

  function showMode(mode: AuthMode) {
    setAuthMode(mode);
    setAuthError("");
    setForgotSent("");
  }

  function onGuest() {
    enterGuest();
    navigateToInternalPath(nextPath);
  }

  return (
    <div className="login-page">
      <div className="login-bg" />
      <div className="auth-modal">
        <div className="auth-card">
          <div className="auth-header">
            <img src={assetUrl("apple-touch-icon.png")} className="auth-logo" alt="" />
            <h2>Blackmarket Reader</h2>
            <p>Albion Online market tools</p>
          </div>
          {checkingSession ? <div className="auth-hint">Checking session...</div> : null}
          <div className="auth-tabs">
            <button className={`tab ${authMode !== "register" ? "active" : ""}`} onClick={() => showMode("login")}>Login</button>
            <button className={`tab ${authMode === "register" ? "active" : ""}`} onClick={() => showMode("register")}>Register</button>
          </div>
          {authMode === "forgot" ? (
            forgotSent ? (
              <>
                <p className="auth-ok">If an account uses {forgotSent}, we sent it a link to set a new password. It can take a minute.</p>
                <MailHint className="auth-hint" />
                <button type="button" className="auth-guest-link" onClick={() => showMode("login")}>Back to login</button>
              </>
            ) : (
              <>
                <p className="auth-hint">Enter your account's email address. We send you a link to set a new password.</p>
                <input placeholder="Email" type="email" autoComplete="email" value={authEmail} onChange={(e) => setAuthEmail(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void onForgot(); } }} />
                <div className="auth-actions">
                  <button className="cta" onClick={() => void onForgot()} disabled={forgotBusy}>{forgotBusy ? "Sending…" : "Send link"}</button>
                </div>
                <button type="button" className="auth-guest-link" onClick={() => showMode("login")}>Back to login</button>
              </>
            )
          ) : authMode === "login" ? (
            <>
              <input placeholder="Email" value={authEmail} onChange={(e) => setAuthEmail(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void onLogin(); } }} />
              <input placeholder="Password" type="password" value={authPassword} onChange={(e) => setAuthPassword(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void onLogin(); } }} />
              <button type="button" className="auth-guest-link auth-forgot" onClick={() => showMode("forgot")}>Forgot password?</button>
              <div className="auth-actions">
                <button className="cta" onClick={onLogin}>Login</button>
                <button className="ghost btn-google" onClick={onGoogle}>
                  <img src={assetUrl("picture/Googleicon.png")} alt="Google Login" />
                </button>
              </div>
              <div className="auth-guest-row">
                <button type="button" className="auth-guest-link" onClick={onGuest}>Continue as guest</button>
                <span className="auth-guest-note">Test without an account · settings stay on this device only</span>
              </div>
            </>
          ) : (
            <>
              <input placeholder="Display Name" value={regName} onChange={(e) => setRegName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void onRegister(); } }} />
              <input placeholder="Email" value={regEmail} onChange={(e) => setRegEmail(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void onRegister(); } }} />
              <input placeholder="Password" type="password" value={regPassword} onChange={(e) => setRegPassword(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void onRegister(); } }} />
              <div className="auth-actions">
                <button className="cta" onClick={onRegister}>Register</button>
              </div>
              <p className="auth-hint">You will receive a confirmation email after registration. It can land in the spam folder.</p>
            </>
          )}
          <div className="auth-error">{authError || ""}</div>
          <div className="auth-footer">
            <a href="https://discord.gg/HF2Ctg73m5" target="_blank" rel="noreferrer">Need help? Join Discord</a>
          </div>
          <div className="auth-trust">Powered by Supabase Secure Authentication</div>
        </div>
      </div>

      {showConfirmModal ? (
        <div className="modal-overlay">
          <div className="modal-card">
            <h3>Check your email</h3>
            <p>We sent you a confirmation email. Please verify it before logging in.</p>
            <MailHint />
            <button className="cta" onClick={() => setShowConfirmModal(false)}>OK</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
