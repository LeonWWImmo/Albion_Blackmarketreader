// Calls to Discord as our bot (DISCORD_BOT_TOKEN, only set for production).
const API = "https://discord.com/api/v10";
const TIMEOUT_MS = 8000;

/** discord(method, path, body?) for a token; throws with `status` and Discord's `code` on an error. */
export const discordClient = (token) => async (method, path, body, reason = "Player channel") => {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bot ${token}`, "X-Audit-Log-Reason": reason, ...(body && { "Content-Type": "application/json" }) },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  const answer = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error(`${method} ${path.replace(/webhooks\/.*/, "webhooks/…")} -> ${res.status}`), { status: res.status, code: answer?.code });
  return answer;
};
