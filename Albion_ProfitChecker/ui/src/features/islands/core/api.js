// The browser side of /api/islands (api/_lib/islandsApi.js). Reading the ranking and public islands
// needs no account; everything else sends the player's token, set by the page.
let token = () => null;
/** `get` returns the signed-in player's access token or null. */
export function setToken(get) {
  token = get;
}
export const signedIn = () => !!token();

export class ApiError extends Error {
  constructor(message, status, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

const KEEPALIVE_MAX = 20000; // characters, so also well under 64 KB with other alphabets

async function call(action, { query = {}, body, open = false, from = "islands" } = {}) {
  const params = new URLSearchParams(query).toString();
  const headers = {};
  if (token() && !open) headers.Authorization = `Bearer ${token()}`;
  if (body) headers["Content-Type"] = "application/json";
  const text = body && JSON.stringify(body);
  let res;
  try {
    // keepalive: a save still arrives when the page closes right after it (browsers allow it up to 64 KB)
    res = await fetch(`/api/${from}/${action}${params ? `?${params}` : ""}`, { method: body ? "POST" : "GET", headers, body: text, keepalive: !!text && text.length < KEEPALIVE_MAX });
  } catch {
    throw new ApiError("No connection. Try again in a moment.", 0);
  }
  const answer = await res.json().catch(() => null);
  if (!res.ok || !answer) throw new ApiError(answer?.error || "That did not work. Try again in a moment.", res.status, answer);
  return answer;
}

export const api = {
  mine: (region, have) => call("mine", { query: { region, ...(have && { have }) } }),
  save: (body) => call("save", { body }),
  /** `days`: compared with so many days ago. */
  ranking: (region, scope, days) => call("ranking", { query: { region, scope, days } }),
  /** One player of the ranking day by day. */
  history: (id) => call("history", { query: { id }, open: true }),
  near: (region) => call("near", { query: { region }, open: true }),
  items: () => call("items", { open: true }),
  island: (id) => call("island", { query: { id } }),
  /** The linked character and its kills; `fresh` lets the server ask the killboard. */
  trophies: (region, fresh) => call("trophies", { query: { region, ...(fresh && { fresh: 1 }) } }),
  /** Who has this name on each server. */
  findFighter: (name) => call("fighter-find", { query: { name }, open: true }),
  /** "link", "verify" or "unlink" the player's character. */
  fighter: (action, body) => call(`fighter-${action}`, { body }),
  bestKills: (region, range) => call("kills-top", { query: { region, range }, open: true }),
  /** `have`: the version on screen; { same: true } while it is still the newest. */
  guild: (region, have) => call("guild", { query: { region, ...(have && { have }) } }),
  /** The member's last deaths on the killboard, or the one of a link. */
  deaths: (region, more = {}) => call("deaths", { query: { region, ...more } }),
  /** The guild pages' own data (api/_lib/guildApi.js); `mine` needs the account, the rest is public. */
  albion: (action, query, account = false) => call(action, { query, from: "guild", open: !account }),
  /** One kill, both sides in detail. */
  kill: (region, e) => call("kill", { query: { region, e }, open: true }),
  /** The guild's deaths in a fight. */
  fight: (region, battle) => call("fight", { query: { region, battle } }),
  guildDo: (body) => call("guild-do", { body }),
  /** What the reminders are connected to; and to change it: "save", "device", "code", "test", "leave". */
  reminders: () => call("remind"),
  remind: (action, body) => call(`remind-${action}`, { body }),
  /** The guild's Discord channel; and to change it: "code", "renew", "link", "unlink", "leave". */
  channel: (region) => call("channel", { query: { region } }),
  channelDo: (action, body) => call(`channel-${action}`, { body }),
  guildSave: (body) => call("guild-save", { body })
};
