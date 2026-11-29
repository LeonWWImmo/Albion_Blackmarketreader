// Where the links in the account mails lead (see src/shared/account/accountMail.ts):
// /account/password  sets a new password after a reset link, or sends such a link
// /account/email     says how far an email change got
// Both use the login page's card. The new-password form only opens from a reset link.
import { useEffect, useState, type ReactNode } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { assetUrl, createAuthService } from "@shared/index";
import { checkNewPassword, PASSWORD_MIN, readLink, sendPasswordLink, setNewPassword, type LinkState } from "@shared/account/accountMail";
import { MailHint } from "@shared/account/MailHint";
import "./login.css";

function useLoginCard() {
  useEffect(() => {
    document.body.classList.add("login-body");
    document.body.classList.remove("dashboard-body", "landing-body", "bm-crafter", "panel-open");
    return () => document.body.classList.remove("login-body");
  }, []);
}

/** The Supabase client; it reads the session out of the link while it starts. */
function useClient(): SupabaseClient | null | undefined {
  const [client, setClient] = useState<SupabaseClient | null | undefined>(undefined);
  useEffect(() => {
    const cfg = window.env;
    setClient(cfg?.SUPABASE_URL && cfg?.SUPABASE_ANON_KEY ? createAuthService({ supabaseUrl: cfg.SUPABASE_URL, supabaseAnonKey: cfg.SUPABASE_ANON_KEY }).client : null);
  }, []);
  return client;
}

/** The link's meaning, read once before the client clears the address. */
function useLink(): LinkState {
  const [link] = useState(() => readLink(window.location.hash, window.location.search));
  return link;
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="login-page">
      <div className="login-bg" />
      <div className="auth-modal">
        <div className="auth-card">
          <div className="auth-header">
            <img src={assetUrl("picture/testo ohne background.png")} className="auth-logo" alt="" />
            <h2>{title}</h2>
            <p>Blackmarket Reader account</p>
          </div>
          {children}
          <div className="auth-footer">
            <a href="https://discord.gg/HF2Ctg73m5" target="_blank" rel="noreferrer">
              Need help? Join Discord
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

type PasswordPhase = "checking" | "form" | "done" | "ask" | "sent" | "broken";

export function AccountPasswordPage() {
  useLoginCard();
  const client = useClient();
  const link = useLink();
  const [phase, setPhase] = useState<PasswordPhase>(link.kind === "error" ? "broken" : "checking");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState(link.kind === "error" ? link.text : "");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (client === undefined) return;
    if (!client) {
      setPhase("broken");
      setError("Sign-in is not available right now.");
      return;
    }
    let alive = true;
    const { data } = client.auth.onAuthStateChange((event) => {
      if (alive && event === "PASSWORD_RECOVERY") setPhase("form");
    });
    void client.auth.getSession().then(({ data: { session } }) => {
      if (!alive) return;
      if (session?.user?.email) setEmail(session.user.email);
      if (link.kind === "error") return;
      if (link.kind === "recovery") {
        // a session that was there before (signed in) is not the link's: a bad token must not open the form
        if (session && (!link.token || session.access_token === link.token)) setPhase("form");
        else {
          setPhase("broken");
          setError("This link has expired or was used already. Ask for a new one.");
        }
        return;
      }
      // opened without a reset link: send one (the form itself only opens from the mail)
      setPhase((now) => (now === "checking" ? "ask" : now));
    });
    return () => {
      alive = false;
      data.subscription.unsubscribe();
    };
  }, [client, link]);

  async function onSave() {
    if (!client || busy) return;
    const problem = checkNewPassword(password, repeat);
    if (problem) return setError(problem);
    setBusy(true);
    const failed = await setNewPassword(client, password);
    setBusy(false);
    if (failed) return setError(failed);
    setError("");
    setPhase("done");
  }

  async function onSend() {
    if (!client || busy) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) return setError("Enter the email address of your account.");
    setBusy(true);
    const failed = await sendPasswordLink(client, email, window.location.origin);
    setBusy(false);
    if (failed) return setError(failed);
    setError("");
    setPhase("sent");
  }

  if (phase === "form") {
    return (
      <Card title="Set a new password">
        <form
          className="auth-form"
          onSubmit={(event) => {
            event.preventDefault();
            void onSave();
          }}
        >
          {email ? <p className="auth-hint">For {email}</p> : null}
          <input type="password" autoComplete="new-password" placeholder={`New password (at least ${PASSWORD_MIN} characters)`} value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
          <input type="password" autoComplete="new-password" placeholder="Repeat the new password" value={repeat} onChange={(e) => setRepeat(e.target.value)} />
          <button type="submit" className="cta" disabled={busy}>
            {busy ? "Saving…" : "Save password"}
          </button>
        </form>
        <div className="auth-error">{error}</div>
      </Card>
    );
  }
  if (phase === "done") {
    return (
      <Card title="Password changed">
        <p className="auth-ok">Your new password is saved. You are signed in.</p>
        <a className="cta auth-link-btn" href="/dashboard">
          Continue
        </a>
      </Card>
    );
  }
  if (phase === "sent") {
    return (
      <Card title="Check your email">
        <p className="auth-ok">If an account uses {email.trim()}, we sent it a link. Open it to set a new password. It can take a minute.</p>
        <MailHint className="auth-hint" />
        <a className="auth-guest-link" href="/login">
          Back to login
        </a>
      </Card>
    );
  }
  if (phase === "ask" || phase === "broken") {
    return (
      <Card title="Reset your password">
        {phase === "broken" ? <div className="auth-error">{error}</div> : <p className="auth-hint">We send you a link to set a new password.</p>}
        <form
          className="auth-form"
          onSubmit={(event) => {
            event.preventDefault();
            void onSend();
          }}
        >
          <input type="email" autoComplete="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <button type="submit" className="cta" disabled={busy || !client}>
            {busy ? "Sending…" : "Send link"}
          </button>
        </form>
        {phase === "ask" ? <div className="auth-error">{error}</div> : null}
        <a className="auth-guest-link" href="/login">
          Back to login
        </a>
      </Card>
    );
  }
  return (
    <Card title="Reset your password">
      <div className="auth-hint">Checking the link…</div>
    </Card>
  );
}

export function AccountEmailPage() {
  useLoginCard();
  const client = useClient();
  const link = useLink();
  const [email, setEmail] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (client === undefined) return;
    if (!client) return setReady(true);
    let alive = true;
    void client.auth.getSession().then(({ data: { session } }) => {
      if (!alive) return;
      setEmail(session?.user?.email ?? null);
      setReady(true);
    });
    return () => {
      alive = false;
    };
  }, [client]);

  if (link.kind === "error") {
    return (
      <Card title="Email change">
        <div className="auth-error">{link.text}</div>
        <p className="auth-hint">Start the change again in your account panel.</p>
        <a className="cta auth-link-btn" href="/dashboard">
          Open the dashboard
        </a>
      </Card>
    );
  }
  if (link.kind === "message") {
    return (
      <Card title="One more step">
        <p className="auth-ok">The first link worked. Now open the link we sent to your other email address to finish the change.</p>
        <MailHint className="auth-hint" />
      </Card>
    );
  }
  if (!ready) {
    return (
      <Card title="Email change">
        <div className="auth-hint">Checking the link…</div>
      </Card>
    );
  }
  return (
    <Card title={link.kind === "email" ? "Email changed" : "Your email address"}>
      {email ? (
        <p className="auth-ok">
          {link.kind === "email" ? "Done. " : ""}Your account's email address is <b>{email}</b>.
        </p>
      ) : (
        <p className="auth-hint">Sign in to see your account's email address.</p>
      )}
      <a className="cta auth-link-btn" href={email ? "/dashboard" : "/login"}>
        {email ? "Continue" : "Login"}
      </a>
    </Card>
  );
}
