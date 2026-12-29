// The guild's private channel on our Discord, in the guild's drawer: the leader makes it with a
// one-time code, everybody else gets in with the channel's own code (api/_lib/guildChannel.js).
import { api, signedIn } from "../core/api.js";
import { esc } from "../core/format.js";
import { canEdit, guild } from "../core/guild.js";
import { ui } from "../core/state.js";
import { register } from "./actions.js";
import { renderIns } from "./app.js";
import { $, copyTxt, later, more, secI, toast } from "./kit.js";

const LOOK_MS = 5000;
const NONE = { of: "", info: null, error: "", code: null };
/** of: the guild it was asked for; info: what the server says; code: the leader's one-time code { code, until }. */
const now = { ...NONE };
let busy = false;
let onChange = () => {};
/** Calls back when the drawer has to be drawn again. */
export function watchChannel(fn) {
  onChange = fn;
}
export function resetChannel() {
  Object.assign(now, NONE);
}

const known = () => now.of === guild.info?.id;
/** The guild's channel, or null; asks the server the first time. */
export function channelOf() {
  if (!guild.info || guild.info.example || !signedIn()) return null;
  if (!known()) void look();
  return known() ? (now.info?.channel ?? null) : null;
}
/** Asks the server about the channel. */
export async function look() {
  const { id } = guild.info;
  if (now.of !== id) Object.assign(now, NONE, { of: id });
  const still = () => ui.root && guild.info?.id === id && now.of === id;
  try {
    const info = await api.channel(ui.region);
    if (!still()) return;
    const made = now.code && info.channel;
    Object.assign(now, { info, error: "", ...(info.channel && { code: null }) });
    if (made) toast("<b>Your guild has its channel.</b> Now copy the invitation and send it to everybody.", 8000);
  } catch (error) {
    if (!still()) return;
    now.error = error.message;
  }
  onChange();
  renderIns();
}
/** While the leader is on Discord with the code: is the channel there yet? */
function lookOn() {
  const { code } = now;
  later(async () => {
    if (!code || now.code !== code) return;
    if (document.hidden) return lookOn();
    const last = Date.now() > code.until;
    await look();
    if (!last) lookOn();
  }, LOOK_MS);
}

// ---- in the guild's drawer

const step = (title, text, button) => `<li><span><b>${title}</b><small>${text}</small></span>${button}</li>`;
const steps = (code, last) => `<ol class="dc9">
  ${step("Join our Discord", "Skip this if you are in already", `<a class="btn" href="${esc(now.info.invite)}" target="_blank" rel="noopener">Join</a>`)}
  ${step("Copy the code", last ? "Works once, for 15 minutes" : "The same for the whole guild", `<button class="btn cd9" data-click="copyThis('${esc(code)}',this)">${esc(code)}</button>`)}
  ${step("Click “Enter a guild code”", last ? "Paste the code there and the channel is made" : "Paste the code there and you are in", `<a class="btn" href="${esc(now.info.lobby)}" target="_blank" rel="noopener">Open</a>`)}
</ol>`;

/** What the leader sends to the guild. */
const invitation = () => {
  const { channel, invite, lobby } = now.info;
  return `${guild.info.name} has its own Discord channel.\n1. Join the server: ${invite}\n2. Open this and click "Enter a guild code": ${lobby}\n3. Paste this code: ${channel.code}`;
};

function bodyHTML() {
  const { info, error, code } = now;
  if (!info) return `<div class="sub8 ${error ? "wrn" : ""}">${error ? esc(error) : "Looking…"}</div>`;
  const leader = guild.info.role === "leader";
  const { channel } = info;
  if (channel) {
    const mine = canEdit()
      ? `<button class="btn primary wide" data-click="copyInvitation(this)">Copy the invitation for your guild</button><div class="sub8">Paste it into your guild chat. It tells everybody the three steps to get in.</div>`
      : "";
    const renew = canEdit() ? `<div class="sub8">Did the code get around? A new one stops the old one. Who is in stays in. To take somebody out, type /uninvite in the channel.</div><button class="btn wide" data-click="channelDo('renew')">Make a new code</button>` : "";
    return `<div class="nx"><div><b>${esc(`#${channel.name}`)}</b><small>Only your guild and our server team see it</small></div><a class="btn" href="${esc(channel.url)}" target="_blank" rel="noopener">Open</a></div>${mine}
      ${canEdit() ? "" : `<div class="sub8">Not in it yet? Three steps:</div>${steps(channel.code, false)}`}
      ${canEdit() ? more("Change it", `${renew}${leader ? '<button class="tl8 rm" data-click="channelDo(\'leave\')">Delete the channel</button>' : ""}`) : ""}`;
  }
  if (!leader) return '<div class="sub8">Your guild has none yet. Its leader can make one right here.</div>';
  if (!info.discord) return `<div class="sub8">${info.soon ? "A private channel for your whole guild. Coming soon." : import.meta.env.DEV ? "Only on the live site: Discord can't reach this computer." : "Not available right now."}</div>`;
  if (!code) return `<button class="btn wide" data-click="channelDo('code')">Make a channel for the guild</button><div class="sub8">Private, for free. Your guild gets in with one code, and you post the regears there with one click.</div>`;
  return `${steps(code.code, true)}<div class="sub8" role="status">${Date.now() < code.until ? "Waiting for your channel. This page notices it by itself." : '<button class="tl8" data-click="channelDo(\'code\')">The code ran out. Get a new one</button>'}</div>`;
}
/** The section in the guild's drawer. */
export function channelHTML() {
  if (guild.info.example) return "";
  channelOf();
  return `<div class="gch9">${secI("Discord channel")}${bodyHTML()}</div>`;
}

const ASK = { renew: "Make a new code? The old one stops working.", leave: "Delete the guild's Discord channel with everything in it, for everyone?" };
/** One request about the channel at a time; an error is said. */
async function act(action, data) {
  if (busy) return null;
  busy = true;
  const { id } = guild.info;
  try {
    const answer = await api.channelDo(action, { region: ui.region, ...data });
    return ui.root && guild.info?.id === id ? answer : null;
  } catch (error) {
    if (ui.root) toast(esc(error.message), 6000);
    if (error.status === 404 || error.status === 410) void look(); // it is gone: show that
    return null;
  } finally {
    busy = false;
  }
}

register({
  async channelDo(action) {
    if (ASK[action] && !confirm(ASK[action])) return;
    const answer = await act(action);
    if (!answer) return;
    if (action === "code") {
      now.code = answer;
      lookOn();
    } else now.info = answer;
    onChange();
    renderIns();
  },
  /** Posts one regear, or without a number all that wait. */
  async tellRegear(id, btn) {
    const text = btn.textContent;
    btn.disabled = true;
    const answer = await act("tell", id ? { id } : {});
    btn.disabled = false;
    if (!answer) return;
    btn.textContent = "Posted";
    later(() => (btn.textContent = text), 1600);
  },
  copyInvitation: (btn) => void copyTxt(invitation(), btn),
  copyThis: (text, btn) => void copyTxt(text, btn)
});

export const drawerOpen = () => !!$("#drawer.show .gch9");
