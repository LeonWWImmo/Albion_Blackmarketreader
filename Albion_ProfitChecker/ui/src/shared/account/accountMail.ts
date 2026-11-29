// Password and email changes of an account (Supabase Auth). The mails go out through Supabase's SMTP
// (Resend, mail.blackmarketreader.com); their links come back to /account/password and /account/email,
// which must be allowed under Supabase Auth -> URL Configuration -> Redirect URLs.
import type { SupabaseClient } from "@supabase/supabase-js";

export const PASSWORD_MIN = 8;
/** bcrypt, which Supabase uses, reads 72 bytes at most */
export const PASSWORD_MAX = 72;

export const passwordLinkTarget = (origin: string) => `${origin}/account/password`;
export const emailLinkTarget = (origin: string) => `${origin}/account/email`;

/** What is wrong with a new password and its repetition, or null when it can be used. */
export function checkNewPassword(password: string, repeat: string): string | null {
  if (password.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (new TextEncoder().encode(password).length > PASSWORD_MAX) return `Use at most ${PASSWORD_MAX} characters.`;
  if (password !== repeat) return "The two passwords are not the same.";
  return null;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** What is wrong with a new email address, or null when it can be used. */
export function checkNewEmail(next: string, current: string | null): string | null {
  const email = next.trim();
  if (!EMAIL.test(email)) return "Enter a valid email address.";
  if (current && email.toLowerCase() === current.toLowerCase()) return "That is already your email address.";
  return null;
}

/**
 * What a link from one of our mails says, read from the address before the Supabase client clears it:
 * a password reset, an email change step, or why the link did not work (expired, used).
 */
export type LinkState = { kind: "recovery"; token?: string } | { kind: "email" } | { kind: "message"; text: string } | { kind: "error"; text: string } | { kind: "none" };

export function readLink(hash: string, search: string): LinkState {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const query = new URLSearchParams(search);
  const error = params.get("error_description") || query.get("error_description");
  const code = params.get("error_code") || query.get("error_code");
  if (error || code) {
    const expired = code === "otp_expired" || /expired|invalid/i.test(error ?? "");
    return { kind: "error", text: expired ? "This link has expired or was used already. Ask for a new one." : (error ?? "The link did not work.").replace(/\+/g, " ") };
  }
  const message = params.get("message");
  if (message) return { kind: "message", text: message.replace(/\+/g, " ") };
  const type = params.get("type") || query.get("type");
  // the token lets the page check that the session really comes from this link
  const token = params.get("access_token");
  if (type === "recovery") return token ? { kind: "recovery", token } : { kind: "recovery" };
  if (type === "email_change") return { kind: "email" };
  return { kind: "none" };
}

/** Supabase answers 429 when mails are asked for too often. */
const tooOften = (error: { status?: number; message?: string }) => error.status === 429 || /rate limit|too many/i.test(error.message ?? "");

/** Sends the password link. Errors come back as text; "no such account" is never told apart. */
export async function sendPasswordLink(client: SupabaseClient, email: string, origin: string): Promise<string | null> {
  const { error } = await client.auth.resetPasswordForEmail(email.trim(), { redirectTo: passwordLinkTarget(origin) });
  if (!error) return null;
  if (tooOften(error)) return "Too many emails in a short time. Wait a few minutes and try again.";
  // any other answer gets one text: an error only for real accounts would tell them apart
  return "The email could not be sent. Try again in a few minutes, or ask us on Discord.";
}

export async function setNewPassword(client: SupabaseClient, password: string): Promise<string | null> {
  const { error } = await client.auth.updateUser({ password });
  if (!error) return null;
  if ((error as { code?: string }).code === "same_password") return "Choose a password you did not use before.";
  if ((error as { code?: string }).code === "weak_password") return "This password is too weak. Use a longer one.";
  return error.message || "The password could not be changed.";
}

/** Asks Supabase to change the address: the change counts once the links in the mails are opened. */
export async function requestEmailChange(client: SupabaseClient, email: string, origin: string): Promise<string | null> {
  const { error } = await client.auth.updateUser({ email: email.trim() }, { emailRedirectTo: emailLinkTarget(origin) });
  if (!error) return null;
  if (tooOften(error)) return "Too many emails in a short time. Wait a few minutes and try again.";
  if ((error as { code?: string }).code === "email_exists") return "This address cannot be used. Try another one.";
  return error.message || "The email address could not be changed.";
}
