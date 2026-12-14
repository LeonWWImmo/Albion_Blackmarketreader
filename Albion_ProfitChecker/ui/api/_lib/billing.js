// Premium subscriptions, sold through Stripe. /api/billing/<action>:
// - webhook  (POST, from Stripe): a subscription changed; signed with the endpoint's secret
// - status   (GET, signed in): does this player have premium, until when
// - checkout (POST, signed in): a Stripe Checkout for this player, created here so the
//   subscription carries their id (nobody can buy premium onto another account)
// - portal   (POST, signed in): Stripe's customer portal to change the card or cancel
// - trial-reminders (GET, Vercel Cron with CRON_SECRET, hourly): mails players whose free trial
//   ends within a day
// Pure logic with the store, Stripe client and env given in, like guildApi.js; api/billing.js wires
// it to Vercel.
import { createHmac, timingSafeEqual } from "node:crypto";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// how old a signed webhook may be (Stripe's own default): older ones could be replayed
const SIGNATURE_TOLERANCE_S = 300;
const SUBSCRIPTION_EVENTS = new Set(["customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted", "customer.subscription.paused", "customer.subscription.resumed"]);

const answer = (status, body) => ({ status, body, maxAge: 0 });

/**
 * The free trial: an account that never had a subscription gets this many days, card needed (Stripe
 * charges when they end unless the player cancels). One trial per card: see checkTrialCard.
 */
export const TRIAL_DAYS = 3;
/** The reminder mail goes out once the trial ends within this time (the job runs every hour). */
export const TRIAL_REMINDER_MS = 24 * 3_600_000;

/**
 * True when the Stripe-Signature header ("t=...,v1=...") signs "<t>.<raw body>" with the endpoint
 * secret (HMAC-SHA256) and is not older than five minutes.
 */
export function isValidSignature(secret, rawBody, header, now) {
  if (!secret || !rawBody || typeof header !== "string") return false;
  const parts = header.split(",").map((p) => p.split("="));
  const t = Number(parts.find(([k]) => k === "t")?.[1]);
  const signatures = parts.filter(([k, v]) => k === "v1" && /^[0-9a-f]{64}$/i.test(v ?? "")).map(([, v]) => Buffer.from(v, "hex"));
  if (!Number.isFinite(t) || !signatures.length || Math.abs(now.getTime() / 1000 - t) > SIGNATURE_TOLERANCE_S) return false;
  const expected = createHmac("sha256", secret).update(`${t}.`).update(rawBody).digest();
  return signatures.some((s) => s.length === expected.length && timingSafeEqual(s, expected));
}

/**
 * How long a failed renewal keeps premium: Stripe retries it for up to two weeks (its default). If
 * the Dashboard leaves the subscription past due after the last try, premium still ends.
 */
export const PAST_DUE_GRACE_MS = 14 * 86_400_000;

/**
 * Premium while on trial or active, past due for at most PAST_DUE_GRACE_MS since it fell due (Stripe
 * still retries the payment), or cancelled but paid until ends_at. public.is_premium() in the
 * database (no policy uses it) still counts past due without that limit.
 */
export function isPremium(row, now) {
  if (!row) return false;
  if (["on_trial", "active"].includes(row.status)) return true;
  if (row.status === "past_due") return now.getTime() - new Date(row.providerUpdatedAt ?? 0).getTime() < PAST_DUE_GRACE_MS;
  return row.status === "cancelled" && row.endsAt !== null && new Date(row.endsAt) > now;
}

/**
 * Premium is open to everyone after the launch (env.launched); before it only to the testers
 * (env.testers, user ids), so code on production can wait unseen and nobody buys it early.
 */
export function premiumOpenFor(env, userId) {
  return Boolean(env.launched) || (Array.isArray(env.testers) && env.testers.includes(userId));
}

const idList = (value) =>
  String(value ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);

/**
 * The launch switches from the environment: PREMIUM_LAUNCHED=1, PREMIUM_TESTERS (comma-separated
 * user ids), STRIPE_TEST_MODE=1 (test purchases count, only before the launch: after it a test card
 * must never buy premium). PREMIUM_FREE (comma-separated user ids): premium for free, before and
 * after the launch, without a subscription (the owner's testers).
 */
export function premiumEnv(env) {
  return {
    launched: env.PREMIUM_LAUNCHED === "1",
    allowTestMode: env.STRIPE_TEST_MODE === "1" && env.PREMIUM_LAUNCHED !== "1",
    testers: idList(env.PREMIUM_TESTERS),
    free: idList(env.PREMIUM_FREE)
  };
}

/** Premium for free (env.free): no subscription needed, never ends while the id is listed. */
const freePremium = (env, userId) => Array.isArray(env.free) && env.free.includes(userId);

/**
 * The one check for premium features: premium for free, or a paid subscription (a test purchase
 * only while testing) with premium open for this player.
 */
export function hasPremium(row, userId, env, now) {
  if (freePremium(env, userId)) return true;
  return premiumOpenFor(env, userId) && isPremium(row, now) && (!row.testMode || Boolean(env.allowTestMode));
}

/**
 * The player's stored subscription as far as it still counts: a test purchase is gone once testing
 * is off (the launch), so the player can buy for real and its sandbox customer never reaches the
 * live Stripe account.
 */
const counting = (row, env) => (row && row.testMode && !env.allowTestMode ? null : row);

const iso = (seconds) => (typeof seconds === "number" ? new Date(seconds * 1000).toISOString() : null);

/**
 * Stripe's subscription in the stored form. The statuses are the ones is_premium() knows:
 * on_trial, active, past_due, cancelled (still paid until ends_at), expired (over), and Stripe's
 * own for the rest (unpaid, incomplete, incomplete_expired, paused), which give no premium.
 */
/** The billing period right after a free trial (it starts when the trial ends): nothing was paid yet. */
function firstPeriodAfterTrial(sub) {
  const start = sub.current_period_start ?? sub.items?.data?.[0]?.current_period_start;
  return typeof sub.trial_end === "number" && typeof start === "number" && start <= sub.trial_end + 3600;
}

export function rowFromSubscription(sub, eventCreated) {
  // the period end moved from the subscription to its items in newer Stripe API versions
  const periodEnd = iso(sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end);
  const userId = sub.metadata?.user_id;
  let status = sub.status;
  let renewsAt = periodEnd;
  let endsAt = null;
  if (sub.status === "canceled") {
    status = "expired";
    renewsAt = null;
    endsAt = iso(sub.ended_at) ?? periodEnd;
  } else if ((sub.status === "active" || sub.status === "trialing") && (sub.cancel_at_period_end || sub.cancel_at)) {
    // a trial cancelled before its end stays premium until then and is never charged
    status = "cancelled";
    renewsAt = null;
    endsAt = iso(sub.cancel_at) ?? periodEnd;
  } else if (sub.status === "trialing") status = "on_trial";
  else if (sub.status === "past_due" && firstPeriodAfterTrial(sub)) {
    // the first payment after a free trial failed: no premium (no grace like a failed renewal, or a
    // card without money would get the trial plus two weeks); Stripe keeps retrying it
    status = "unpaid";
  }
  return {
    userId: typeof userId === "string" && UUID.test(userId) ? userId : null,
    subscriptionId: String(sub.id),
    customerId: typeof sub.customer === "string" ? sub.customer : (sub.customer?.id ?? null),
    variantId: sub.items?.data?.[0]?.price?.id ?? null,
    status,
    renewsAt,
    endsAt,
    testMode: sub.livemode === false,
    providerUpdatedAt: iso(eventCreated) ?? new Date(0).toISOString()
  };
}

const shortDay = (at) => (at ? new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "?");

/**
 * The tile for the private Discord #premium channel when a subscription changes (a log to see that
 * trials, purchases and cancellations work): null when nothing a person cares about happened.
 * prev: the stored state of the same subscription before this event (null for a new one).
 * tone: good (money in), trial, warn (payment failed), off (cancelled, ended).
 */
export function saleEvent(prev, next) {
  const was = prev?.status ?? null;
  const is = next.status;
  const ev = (title, detail, tone) => ({ title, detail, tone });
  if (is === was) {
    // the monthly payment went through: the period moved on
    if (is === "active" && prev.renewsAt && next.renewsAt && new Date(next.renewsAt) - new Date(prev.renewsAt) > 86_400_000) return ev("🔁 Renewed", `Paid until ${shortDay(next.renewsAt)}`, "good");
    return null;
  }
  if (is === "on_trial") return was === "cancelled" ? ev("↩️ Trial cancellation undone", `Trial until ${shortDay(next.renewsAt)}, then paid`, "trial") : ev("🆓 Free trial started", `Ends ${shortDay(next.renewsAt)}, then paid`, "trial");
  if (is === "active") {
    if (was === "on_trial") return ev("💰 Trial turned paid", `First payment done, renews ${shortDay(next.renewsAt)}`, "good");
    if (was === "past_due" || was === "unpaid") return ev("✅ Payment went through", `After all, renews ${shortDay(next.renewsAt)}`, "good");
    if (was === "cancelled") return ev("↩️ Cancellation undone", `Renews ${shortDay(next.renewsAt)}`, "good");
    return ev("💰 Premium bought", `Renews ${shortDay(next.renewsAt)}`, "good");
  }
  if (is === "cancelled") return was === "on_trial" ? ev("🚫 Trial cancelled", `Premium until ${shortDay(next.endsAt)}, nothing charged`, "off") : ev("🚫 Cancelled", `Premium until ${shortDay(next.endsAt)}`, "off");
  if (is === "unpaid") return ev("⚠️ First payment after the trial failed", "No premium until the card works", "warn");
  if (is === "past_due") return ev("⚠️ Payment failed", "Stripe retries, premium stays for now", "warn");
  if (is === "expired") return ev("⌛ Ended", was === "cancelled" ? "After the cancellation" : "Subscription over", "off");
  return null;
}

/** A failed payment Stripe still retries (the first two weeks): the player fixes the card, no new subscription. */
export function paymentDue(row, now) {
  return Boolean(row && ["past_due", "unpaid"].includes(row.status) && now.getTime() - new Date(row.providerUpdatedAt ?? 0).getTime() < PAST_DUE_GRACE_MS);
}

const STRIPE_ID = /^[a-z]+_[A-Za-z0-9]+$/;

/**
 * What identifies a payment method across accounts: Stripe's fingerprint (cards, bank accounts: the
 * same card gives the same one on every account), for Link and PayPal their account's email.
 */
export function paymentMethodKey(method) {
  const type = method?.type;
  const own = typeof type === "string" ? method[type] : null;
  if (typeof own?.fingerprint === "string" && own.fingerprint) return `${type}:${own.fingerprint}`;
  const email = type === "link" ? own?.email : type === "paypal" ? own?.payer_email : null;
  return typeof email === "string" && email ? `${type}:${email.trim().toLowerCase()}` : null;
}

/**
 * One free trial per card: the first trial with a card (or Link / PayPal account) claims it
 * (public.trial_cards); a trial of another account with it ends right away, so Stripe charges now.
 * Needs the key's Payment Methods read and Subscriptions write. A failure here never fails the
 * webhook (a webhook that keeps failing gets switched off by Stripe), it goes to Discord and the
 * trial runs.
 */
async function checkTrialCard(sub, row, { store, env, notify, sale }) {
  if (!env.stripe || !store.claimTrialCard || !STRIPE_ID.test(row.subscriptionId)) return;
  const pm = typeof sub.default_payment_method === "string" ? sub.default_payment_method : sub.default_payment_method?.id;
  try {
    if (!pm || !STRIPE_ID.test(pm)) throw new Error("the subscription has no payment method");
    const method = await env.stripe("GET", `payment_methods/${pm}`);
    const key = paymentMethodKey(method);
    if (!key) throw new Error(`no fingerprint for a ${method?.type} payment method`);
    const owner = await store.claimTrialCard(key, row.userId, row.subscriptionId);
    if (!owner || owner === row.userId) return;
    await env.stripe("POST", `subscriptions/${row.subscriptionId}`, { trial_end: "now" });
    await sale?.(row, { title: "🔒 No second trial", detail: `This card had a free trial on another account (\`${owner.slice(0, 8)}\`), Stripe charges now`, tone: "warn" });
  } catch (error) {
    console.error("billing trial card", error);
    await notify?.(`Billing: could not check the trial card of ${row.subscriptionId}: ${error.message}`).catch(() => {});
  }
}

async function webhook(req, { store, env, now, notify, sale }) {
  if (req.method !== "POST") return answer(405, { error: "POST only" });
  if (!isValidSignature(env.webhookSecret, req.rawBody, req.signature, now())) return answer(401, { error: "bad signature" });
  if (!store) return answer(503, { error: "no database" });
  let event;
  try {
    event = JSON.parse(req.rawBody.toString("utf8"));
  } catch {
    return answer(400, { error: "not JSON" });
  }
  // other events: nothing to store, but Stripe must not retry them
  if (!SUBSCRIPTION_EVENTS.has(event?.type) || event.data?.object?.object !== "subscription") return answer(200, { ok: true, ignored: "not a subscription event" });
  const next0 = rowFromSubscription(event.data.object, event.created);
  if (next0.testMode && !env.allowTestMode) return answer(200, { ok: true, ignored: "test mode" });
  const known = await store.getBySubscription(next0.subscriptionId);
  // the player: whoever this subscription already belongs to, else the id our checkout put on it
  const userId = known?.userId ?? next0.userId;
  // a subscription made outside our checkout (by hand in Stripe): nobody to give premium to
  if (!userId) return answer(200, { ok: true, ignored: "subscription without a player id" });
  const next = { ...next0, userId };
  const current = known ?? counting(await store.getByUser(userId), env);
  if (current && current.subscriptionId === next.subscriptionId) {
    // events can arrive out of order: keep the newest state of a subscription
    const was = new Date(current.providerUpdatedAt).getTime();
    const is = new Date(next.providerUpdatedAt).getTime();
    if (was > is) return answer(200, { ok: true, ignored: "older event" });
    // Stripe's times are whole seconds: "created" (incomplete) and "updated" (active) of a 3D Secure
    // payment can share one, so in a tie an unfinished payment never replaces a paid state
    if (was === is && next.status === "incomplete" && isPremium(current, new Date(is))) return answer(200, { ok: true, ignored: "older event" });
  } else if (current) {
    // a late (or resent) event of an older subscription: the stored one is newer
    if (new Date(current.providerUpdatedAt) > new Date(next.providerUpdatedAt)) return answer(200, { ok: true, ignored: "older event of another subscription" });
    // another subscription of the same player (they subscribed again): a late event of a dead one
    // must not replace a running one, and a test purchase never replaces a real one
    if (current.testMode === false && next.testMode) return answer(200, { ok: true, ignored: "test subscription next to a real one" });
    const at = new Date(next.providerUpdatedAt);
    // a second trial of a player who already has premium: two checkouts opened before the first
    // webhook (a trial is offered while the account has no subscription). It ends with its trial
    // and is never charged; the running one stays.
    const sub = event.data.object;
    if (isPremium(current, at) && sub.status === "trialing" && current.testMode === next.testMode) {
      if (!sub.cancel_at_period_end && env.stripe && STRIPE_ID.test(next.subscriptionId)) {
        try {
          await env.stripe("POST", `subscriptions/${next.subscriptionId}`, { cancel_at_period_end: true });
          await notify?.(`Billing: player ${userId} started a second trial (${next.subscriptionId}) next to ${current.subscriptionId}: it ends with its trial, nothing charged.`);
        } catch (error) {
          console.error("billing second trial", error);
          await notify?.(`Billing: player ${userId} has a second trial ${next.subscriptionId} next to ${current.subscriptionId}: could not cancel it (${error.message}), cancel it in Stripe.`).catch(() => {});
        }
      }
      return answer(200, { ok: true, ignored: "second trial next to a running subscription" });
    }
    if (isPremium(current, at) && !isPremium(next, at)) return answer(200, { ok: true, ignored: "ended subscription next to a running one" });
    // two running at once (two checkouts before the first webhook): both are charged, one must be
    // refunded and cancelled by hand in Stripe
    if (isPremium(current, at) && isPremium(next, at) && current.testMode === next.testMode && notify) {
      await notify(
        `Billing: player ${userId} has two running subscriptions${next.testMode ? " (test mode)" : ""}: ${current.subscriptionId} and ${next.subscriptionId}. Refund and cancel one in Stripe.`
      ).catch((error) => console.error("billing notify", error));
    }
  }
  await store.save(next);
  const logged = sale && ((row, tile) => sale(row, tile).catch((error) => console.error("billing sale", error)));
  const tile = saleEvent(known, next);
  if (tile && logged) await logged(next, tile);
  if (next.status === "on_trial") await checkTrialCard(event.data.object, next, { store, env, notify, sale: logged });
  return answer(200, { ok: true });
}

async function status(req, { store, userFromToken, now, env }) {
  const user = await userFromToken(req.token);
  if (!user) return answer(401, { error: "Sign in to see your premium." });
  const row = store ? counting(await store.getByUser(user.id), env) : null;
  return answer(200, {
    premium: hasPremium(row, user.id, env, now()),
    status: row?.status ?? null,
    renewsAt: row?.renewsAt ?? null,
    endsAt: row?.endsAt ?? null,
    open: Boolean(env.priceId && env.stripe && premiumOpenFor(env, user.id)),
    // the free trial is for an account that never had a subscription
    trial: !row && !freePremium(env, user.id),
    // the customer portal needs a Stripe customer, which only a checkout creates
    manage: Boolean(row?.customerId && env.stripe)
  });
}

/** Where Stripe sends the player back: a path on our own site only (no open redirect). */
const backTo = (env, path) => `${env.siteUrl}${typeof path === "string" && /^\/[A-Za-z0-9/_-]*$/.test(path) ? path : "/"}`;

async function checkout(req, { store, userFromToken, now, env }) {
  if (req.method !== "POST") return answer(405, { error: "POST only" });
  if (!env.priceId || !env.stripe) return answer(503, { error: "Premium is not open yet." });
  const user = await userFromToken(req.token);
  if (!user) return answer(401, { error: "Sign in to get premium." });
  if (!premiumOpenFor(env, user.id)) return answer(503, { error: "Premium is not open yet." });
  const row = store ? counting(await store.getByUser(user.id), env) : null;
  if (isPremium(row, now()) || freePremium(env, user.id)) return answer(409, { error: "You already have premium." });
  // a payment Stripe still retries: a new subscription would charge twice once the card works
  if (paymentDue(row, now())) return answer(409, { error: "Your last payment did not go through: update your card under Manage subscription." });
  const back = backTo(env, req.body?.path);
  // never had a subscription on this account: the free trial (one per card, see checkTrialCard)
  const trial = !row;
  const session = await env.stripe("POST", "checkout/sessions", {
    mode: "subscription",
    line_items: [{ price: env.priceId, quantity: 1 }],
    client_reference_id: user.id,
    // a returning player keeps their Stripe customer (and card), a new one is created
    ...(row?.customerId ? { customer: row.customerId } : user.email ? { customer_email: user.email } : {}),
    subscription_data: {
      metadata: { user_id: user.id },
      ...(trial ? { trial_period_days: TRIAL_DAYS, trial_settings: { end_behavior: { missing_payment_method: "cancel" } } } : {})
    },
    // the card is asked for also with a free trial
    payment_method_collection: "always",
    metadata: { user_id: user.id },
    allow_promotion_codes: true,
    // Stripe sells as merchant of record: it charges and pays the VAT/sales tax of every country
    ...(env.managedPayments ? { managed_payments: { enabled: true } } : {}),
    success_url: `${back}${back.includes("?") ? "&" : "?"}premium=welcome`,
    cancel_url: back
  });
  return answer(200, { url: session.url });
}

async function portal(req, { store, userFromToken, env }) {
  if (req.method !== "POST") return answer(405, { error: "POST only" });
  if (!env.stripe) return answer(503, { error: "Premium is not open yet." });
  const user = await userFromToken(req.token);
  if (!user) return answer(401, { error: "Sign in to manage premium." });
  const row = store ? counting(await store.getByUser(user.id), env) : null;
  if (!row?.customerId) return answer(404, { error: "No subscription to manage." });
  const session = await env.stripe("POST", "billing_portal/sessions", { customer: row.customerId, return_url: backTo(env, req.body?.path) });
  return answer(200, { url: session.url });
}

const day = (iso) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "UTC", timeZoneName: "short" });

/**
 * The mail a day before a free trial ends: what happens then and how to cancel. Same look as the
 * account mails (supabase/templates/): email-safe tables, inline styles, no images.
 */
export function trialReminderMail(endsAt, siteUrl) {
  const when = day(endsAt);
  const manage = `${siteUrl}/premium`;
  const subject = "Your Blackmarket Reader Premium trial ends tomorrow";
  const text = [
    "Your free trial ends tomorrow",
    "",
    `Your Blackmarket Reader Premium trial ends on ${when}. After that your subscription starts and renews every month at the price you saw at checkout.`,
    "",
    "Want to keep Premium? Nothing to do.",
    `Don't want it? Cancel before the trial ends and you pay nothing: ${manage}, then "Manage subscription".`,
    "",
    "Problems or questions? Ask us on Discord: https://discord.gg/HF2Ctg73m5 (replies to this email are not read)."
  ].join("\n");
  const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const p = (body, color = "#d7dce6", size = "15px") => `<p style="margin:0 0 12px;font-size:${size};line-height:1.6;color:${color};">${body}</p>`;
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark light">
<meta name="supported-color-schemes" content="dark light">
<title>${esc(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#0b0f17;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">Keep Premium or cancel before ${esc(when)}.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#0b0f17" style="background:#0b0f17;">
  <tr>
    <td align="center" style="padding:32px 16px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;">
        <tr>
          <td align="center" style="padding:0 0 20px;font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:bold;letter-spacing:4px;color:#e3b45a;text-transform:uppercase;">Blackmarket Reader</td>
        </tr>
        <tr>
          <td bgcolor="#141b2b" style="background:#141b2b;border:1px solid #273149;border-radius:14px;padding:32px 28px;font-family:Arial,Helvetica,sans-serif;color:#d7dce6;">
            <h1 style="margin:0 0 14px;font-size:21px;line-height:1.3;color:#ffffff;font-weight:bold;">Your free trial ends tomorrow</h1>
            ${p(`Your Premium trial ends on <b style="color:#ffffff;">${esc(when)}</b>. After that your subscription starts and renews every month at the price you saw at checkout.`)}
            ${p(`<b style="color:#ffffff;">Want to keep Premium?</b> Nothing to do.`)}
            ${p(`<b style="color:#ffffff;">Don't want it?</b> Cancel before the trial ends and you pay nothing.`)}
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 22px;">
              <tr>
                <td bgcolor="#e3b45a" style="border-radius:10px;background:#e3b45a;">
                  <a href="${esc(manage)}" style="display:inline-block;padding:13px 26px;font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:bold;color:#10141d;text-decoration:none;border-radius:10px;">Manage subscription</a>
                </td>
              </tr>
            </table>
            ${p(`The button opens the Premium page: sign in there and choose "Manage subscription" to cancel.`, "#8b93a7", "13px")}
          </td>
        </tr>
        <tr>
          <td align="center" style="padding:20px 8px 0;font-family:Arial,Helvetica,sans-serif;font-size:11.5px;line-height:1.6;color:#646d82;">
            You get this email because you started a free Premium trial at <a href="https://blackmarketreader.com" style="color:#8b93a7;">blackmarketreader.com</a>.<br>
            Blackmarket Reader is not affiliated with Sandbox Interactive.<br>
            Problems or questions? <a href="https://discord.gg/HF2Ctg73m5" style="color:#8b93a7;">Ask us on Discord</a>: replies to this email are not read.
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`;
  return { subject, text, html };
}

/**
 * Hourly (Vercel Cron, CRON_SECRET): the reminder mail to every trial that ends within a day, once
 * (subscriptions.trial_reminded_at). A failed mail is tried again the next hour.
 */
async function trialReminders(req, { store, env, now, sendMail, userEmail }) {
  if (!env.cronSecret || req.token !== env.cronSecret) return answer(401, { error: "Unauthorized" });
  if (!store || !sendMail || !userEmail) return answer(503, { error: "no database or mail" });
  const at = now();
  const due = await store.trialsToRemind(at, new Date(at.getTime() + TRIAL_REMINDER_MS), Boolean(env.allowTestMode));
  let sent = 0;
  const failed = [];
  for (const row of due) {
    try {
      const to = await userEmail(row.userId);
      // marked before sending, so a failed save can never send it again every hour; a failed
      // mail takes the mark back and is tried again the next hour
      await store.markTrialReminded(row.subscriptionId, at);
      if (to) {
        try {
          await sendMail({ to, ...trialReminderMail(row.renewsAt, env.siteUrl) });
        } catch (error) {
          await store.markTrialReminded(row.subscriptionId, null).catch(() => {});
          throw error;
        }
        sent++;
      }
    } catch (error) {
      console.error("billing trial reminder", row.subscriptionId, error);
      failed.push(row.subscriptionId);
    }
  }
  return answer(failed.length ? 500 : 200, { due: due.length, sent, failed });
}

const ACTIONS = { webhook, status, checkout, portal, "trial-reminders": trialReminders };

/** req: { method, rawBody (Buffer, webhook only), signature, token, body }. */
export async function handleBilling(action, req, deps) {
  const run = ACTIONS[action];
  if (!run) return answer(404, { error: "unknown action" });
  try {
    return await run(req, deps);
  } catch (error) {
    console.error("billing", action, error);
    return answer(500, { error: "Something went wrong, try again." });
  }
}
