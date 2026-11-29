// The account panel's "Change password" and "Change email" (every tool's panel shows this one).
// Both go by mail: the password link opens /account/password, the email change is confirmed by link.
import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { checkNewEmail, requestEmailChange, sendPasswordLink } from "./accountMail";
import { MailHint } from "./MailHint";
import "./accountSecurity.css";

export function AccountSecurity({ client, email }: { client: SupabaseClient | null; email: string | null }) {
  const [passwordNote, setPasswordNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [emailOpen, setEmailOpen] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [emailNote, setEmailNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function onPassword() {
    if (!client || !email || busy) return;
    setBusy(true);
    const error = await sendPasswordLink(client, email, window.location.origin);
    setBusy(false);
    setPasswordNote(error ? { ok: false, text: error } : { ok: true, text: `We sent a link to ${email}. Open it to set a new password.` });
  }

  async function onEmail() {
    if (!client || busy) return;
    const problem = checkNewEmail(newEmail, email);
    if (problem) return setEmailNote({ ok: false, text: problem });
    setBusy(true);
    const error = await requestEmailChange(client, newEmail, window.location.origin);
    setBusy(false);
    if (error) return setEmailNote({ ok: false, text: error });
    setEmailNote({ ok: true, text: `Almost done: open the link we sent to ${newEmail.trim()}${email ? ` and the one sent to ${email}` : ""}.` });
    setNewEmail("");
  }

  return (
    <div className="acc-sec">
      <button type="button" className="btn primary" onClick={() => void onPassword()} disabled={busy || !client}>
        Change password
      </button>
      {passwordNote ? <p className={`acc-sec-note ${passwordNote.ok ? "is-ok" : "is-bad"}`}>{passwordNote.text}</p> : null}
      {passwordNote?.ok ? <MailHint className="acc-sec-note" /> : null}

      <button
        type="button"
        className="btn acc-sec-ghost"
        aria-expanded={emailOpen}
        onClick={() => {
          setEmailOpen((open) => !open);
          setEmailNote(null);
        }}
      >
        Change email
      </button>
      {emailOpen ? (
        <form
          className="acc-sec-form"
          onSubmit={(event) => {
            event.preventDefault();
            void onEmail();
          }}
        >
          <input type="email" autoComplete="email" placeholder="New email address" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} />
          <button type="submit" className="btn primary" disabled={busy || !newEmail.trim()}>
            Send confirmation
          </button>
          {emailNote ? <p className={`acc-sec-note ${emailNote.ok ? "is-ok" : "is-bad"}`}>{emailNote.text}</p> : null}
          {emailNote?.ok ? <MailHint className="acc-sec-note" /> : null}
        </form>
      ) : null}
    </div>
  );
}
