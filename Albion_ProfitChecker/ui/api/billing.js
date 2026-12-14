// /api/billing/<action> (vercel.json rewrites it to /api/billing?action=<action>): premium
// subscriptions through Stripe, see api/_lib/billing.js. Env (Vercel):
// - STRIPE_SECRET_KEY: restricted key (checkout sessions, customer portal, subscriptions write;
//   payment methods, customers, products, prices read)
// - STRIPE_PRICE_ID: the monthly premium price; without it premium is not open yet
// - STRIPE_WEBHOOK_SECRET: signing secret of the webhook endpoint (whsec_...)
// - STRIPE_TEST_MODE=1: also accept test-mode subscriptions (while testing, never on launch)
// - STRIPE_MANAGED_PAYMENTS=1: Stripe as merchant of record (needs it on in the Stripe Dashboard)
// - SITE_URL: where Stripe sends players back (default https://blackmarketreader.com)
// - PREMIUM_LAUNCHED=1: premium open to everyone; until then only to PREMIUM_TESTERS
// - PREMIUM_TESTERS: comma-separated user ids that can buy and use premium before the launch
// - PREMIUM_FREE: comma-separated user ids with premium for free, before and after the launch
// - CRON_SECRET: Vercel Cron's secret, for the hourly trial-reminders job
// - RESEND_API_KEY: a sending-only Resend key, for the trial reminder mail
// - DISCORD_PREMIUM_WEBHOOK: webhook of the private #💎-premium channel, the log of every sale
import { sendResult } from "./_lib/aodp.js";
import { handleBilling, premiumEnv } from "./_lib/billing.js";
import { createBillingStore } from "./_lib/billingStore.js";
import { liveGuildStore, userFromToken } from "./_lib/guildStore.js";
import { createStripe } from "./_lib/stripeApi.js";

// the signature covers the exact bytes Stripe sent, so read them before anything parses the body
function readRaw(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function readJson(raw) {
  const text = Buffer.isBuffer(raw) ? raw.toString("utf8") : raw;
  if (typeof text !== "string") return raw ?? null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// a billing problem a person must fix goes to the private Discord #errors channel (as api/client-error.js)
const ERRORS_CHANNEL = "1567285839178764378";
async function notifyOwner(text) {
  if (!process.env.DISCORD_BOT_TOKEN) return;
  const discord = await fetch(`https://discord.com/api/v10/channels/${ERRORS_CHANNEL}/messages`, {
    method: "POST",
    headers: { Authorization: `Bot ${process.env.DISCORD_BOT_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ content: text.slice(0, 1900), allowed_mentions: { parse: [] } }),
    signal: AbortSignal.timeout(5000)
  });
  if (!discord.ok) throw new Error(`Discord answered ${discord.status}`);
}

// every purchase, trial, cancellation and failed payment goes to the private Discord #💎-premium
// channel (owner + bot) as one tile each: a log to see that billing works. Through the channel's
// webhook DISCORD_PREMIUM_WEBHOOK ("Premium log", tools/discord/premiumchannel.mjs): the bot itself
// may not post embeds.
const TONES = { good: 0x3ba55d, trial: 0xe0b252, warn: 0xed4245, off: 0x747f8d };
export function saleTile(row, { title, detail, tone }, name, at = new Date()) {
  const dashboard = `https://dashboard.stripe.com/${row.testMode ? "test/" : ""}subscriptions/${row.subscriptionId}`;
  return {
    title: row.testMode ? `🧪 ${title}` : title,
    description: detail,
    color: TONES[tone] ?? TONES.off,
    fields: [
      { name: "Player", value: name ? String(name).slice(0, 100) : "no name", inline: true },
      { name: "Account", value: `\`${row.userId.slice(0, 8)}\``, inline: true },
      { name: "Stripe", value: `[Open subscription](${dashboard})`, inline: true }
    ],
    footer: { text: row.testMode ? "Sandbox (test payment)" : "Live" },
    timestamp: at.toISOString()
  };
}
async function postSale(db, row, event) {
  const webhook = process.env.DISCORD_PREMIUM_WEBHOOK;
  if (!webhook || !/^https:\/\/discord\.com\/api\/webhooks\//.test(webhook)) return;
  let name = null;
  if (db) {
    const { data } = await db.auth.admin.getUserById(row.userId).catch(() => ({ data: null }));
    name = data?.user?.user_metadata?.display_name ?? null;
  }
  const discord = await fetch(webhook, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ embeds: [saleTile(row, event, name)], allowed_mentions: { parse: [] } }),
    signal: AbortSignal.timeout(5000)
  });
  if (!discord.ok) throw new Error(`Discord answered ${discord.status}`);
}

// the trial reminder: from the address Supabase's auth mails use (Resend, mail.blackmarketreader.com)
async function sendMail({ to, subject, text, html }) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: "Blackmarket Reader <support@mail.blackmarketreader.com>", to: [to], subject, text, html }),
    signal: AbortSignal.timeout(10_000)
  });
  if (!res.ok) throw new Error(`Resend answered ${res.status}`);
}

async function emailOf(db, id) {
  const { data, error } = await db.auth.admin.getUserById(id);
  if (error) throw new Error(error.message);
  return data?.user?.email ?? null;
}

let store = null;
const stripe = process.env.STRIPE_SECRET_KEY ? createStripe(process.env.STRIPE_SECRET_KEY) : null;

export default async function handler(req, res) {
  const live = liveGuildStore();
  if (live && !store) store = createBillingStore(live.db);
  const action = String(req.query?.action ?? "");
  const webhook = action === "webhook" && req.method === "POST";
  const result = await handleBilling(
    action,
    {
      method: req.method,
      rawBody: webhook ? await readRaw(req) : null,
      signature: req.headers["stripe-signature"] ?? null,
      token: (req.headers.authorization ?? "").replace(/^Bearer\s+/i, "") || null,
      body: webhook || req.method !== "POST" ? null : readJson(req.body)
    },
    {
      store: live ? store : null,
      userFromToken: (token) => (live ? userFromToken(live.db, token) : null),
      now: () => new Date(),
      notify: notifyOwner,
      sale: (row, event) => postSale(live?.db, row, event),
      sendMail: process.env.RESEND_API_KEY ? sendMail : null,
      userEmail: live ? (id) => emailOf(live.db, id) : null,
      env: {
        stripe,
        priceId: process.env.STRIPE_PRICE_ID,
        webhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
        allowTestMode: process.env.STRIPE_TEST_MODE === "1",
        managedPayments: process.env.STRIPE_MANAGED_PAYMENTS === "1",
        cronSecret: process.env.CRON_SECRET,
        ...premiumEnv(process.env),
        siteUrl: (process.env.SITE_URL || "https://blackmarketreader.com").replace(/\/+$/, "")
      }
    }
  );
  sendResult(res, result, req);
}
