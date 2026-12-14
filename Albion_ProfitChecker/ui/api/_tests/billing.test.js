import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { handleBilling, hasPremium, isPremium, isValidSignature, premiumEnv, premiumOpenFor, paymentDue, paymentMethodKey, rowFromSubscription, saleEvent, TRIAL_DAYS, trialReminderMail } from "../_lib/billing.js";
import { createMemoryBillingStore } from "../_lib/billingStore.js";
import { saleTile } from "../billing.js";
import { formEncode } from "../_lib/stripeApi.js";

const SECRET = "whsec_test";
const NOW = new Date("2026-11-21T12:00:00Z");
const NOW_S = NOW.getTime() / 1000;
const ANN = "11111111-2222-4333-8444-555555555555";
const BO = "66666666-7777-4888-9999-000000000000";
const DAY = 86400;

const sign = (raw, t = NOW_S, secret = SECRET) => `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${raw}`).digest("hex")}`;

function subscription({ id = "sub_A", user = ANN, status = "active", cancelAtPeriodEnd = false, periodEnd = NOW_S + 30 * DAY, endedAt = null, livemode = true, customer = "cus_1" } = {}) {
  return {
    object: "subscription",
    id,
    customer,
    status,
    cancel_at_period_end: cancelAtPeriodEnd,
    cancel_at: null,
    ended_at: endedAt,
    livemode,
    metadata: user ? { user_id: user } : {},
    items: { data: [{ current_period_end: periodEnd, price: { id: "price_1" } }] }
  };
}

const event = (sub, { type = "customer.subscription.updated", created = NOW_S - 60 } = {}) => ({ id: "evt_1", type, created, data: { object: sub } });

function setup({ env = {} } = {}) {
  const store = createMemoryBillingStore();
  const users = { "token-ann": { id: ANN, email: "ann@example.com" }, "token-bo": { id: BO, email: null } };
  const stripe = vi.fn(async (method, path, params) => ({ url: `https://stripe.test/${path}`, params }));
  const deps = {
    store,
    userFromToken: async (token) => users[token] ?? null,
    now: () => NOW,
    notify: vi.fn(async () => {}),
    sale: vi.fn(async () => {}),
    env: { stripe, priceId: "price_1", webhookSecret: SECRET, allowTestMode: false, launched: true, siteUrl: "https://blackmarketreader.com", ...env }
  };
  const hook = (body, signature) => {
    const raw = Buffer.from(JSON.stringify(body));
    return handleBilling("webhook", { method: "POST", rawBody: raw, signature: signature === undefined ? sign(raw) : signature, token: null }, deps);
  };
  const call = (action, token, { method = "POST", body = null } = {}) => handleBilling(action, { method, rawBody: null, signature: null, token, body }, deps);
  return { store, stripe, deps, hook, call };
}

describe("isValidSignature", () => {
  const raw = Buffer.from('{"a":1}');
  it("accepts Stripe's signature of the exact body", () => {
    expect(isValidSignature(SECRET, raw, sign(raw), NOW)).toBe(true);
    expect(isValidSignature(SECRET, raw, `${sign(raw)},v1=${"0".repeat(64)}`, NOW)).toBe(true);
  });
  it("refuses a changed body, another secret, an old signature or garbage", () => {
    expect(isValidSignature(SECRET, Buffer.from('{"a": 1}'), sign(raw), NOW)).toBe(false);
    expect(isValidSignature(SECRET, raw, sign(raw, NOW_S, "whsec_other"), NOW)).toBe(false);
    expect(isValidSignature(SECRET, raw, sign(raw, NOW_S - 301), NOW)).toBe(false);
    expect(isValidSignature(SECRET, raw, "t=1,v1=zz", NOW)).toBe(false);
    expect(isValidSignature(SECRET, raw, null, NOW)).toBe(false);
    expect(isValidSignature(undefined, raw, sign(raw), NOW)).toBe(false);
  });
});

describe("isPremium", () => {
  const row = (status, endsAt = null, providerUpdatedAt = NOW.toISOString()) => ({ status, endsAt, providerUpdatedAt });
  it("knows the stored statuses", () => {
    expect(isPremium(null, NOW)).toBe(false);
    for (const s of ["on_trial", "active", "past_due"]) expect(isPremium(row(s), NOW)).toBe(true);
    for (const s of ["paused", "unpaid", "expired", "incomplete", "incomplete_expired"]) expect(isPremium(row(s), NOW)).toBe(false);
    expect(isPremium(row("cancelled", "2026-11-30T00:00:00Z"), NOW)).toBe(true);
    expect(isPremium(row("cancelled", "2026-11-20T00:00:00Z"), NOW)).toBe(false);
  });
  it("past due counts for two weeks after it fell due, not for ever", () => {
    const fellDue = (days) => row("past_due", null, new Date(NOW.getTime() - days * 86_400_000).toISOString());
    expect(isPremium(fellDue(13), NOW)).toBe(true);
    expect(isPremium(fellDue(15), NOW)).toBe(false);
    expect(isPremium(row("past_due", null, null), NOW)).toBe(false);
  });
});

describe("premiumOpenFor / hasPremium", () => {
  const paid = { status: "active", endsAt: null };
  it("is open to everyone after the launch, before it to the testers only", () => {
    expect(premiumOpenFor({ launched: true }, ANN)).toBe(true);
    expect(premiumOpenFor({ launched: false, testers: [BO] }, ANN)).toBe(false);
    expect(premiumOpenFor({ launched: false, testers: [BO] }, BO)).toBe(true);
    expect(premiumOpenFor({}, ANN)).toBe(false);
  });
  it("needs both a paid subscription and premium open for the player", () => {
    expect(hasPremium(paid, ANN, { launched: true }, NOW)).toBe(true);
    expect(hasPremium(paid, ANN, { testers: [BO] }, NOW)).toBe(false);
    expect(hasPremium(null, ANN, { launched: true }, NOW)).toBe(false);
    // a test purchase counts only while testing
    expect(hasPremium({ ...paid, testMode: true }, ANN, { launched: true }, NOW)).toBe(false);
    expect(hasPremium({ ...paid, testMode: true }, ANN, { launched: true, allowTestMode: true }, NOW)).toBe(true);
  });

  it("premium for free (PREMIUM_FREE): without a subscription, before and after the launch", () => {
    const env = premiumEnv({ PREMIUM_FREE: ` ${BO} ,` });
    expect(env.free).toEqual([BO]);
    expect(hasPremium(null, BO, env, NOW)).toBe(true);
    expect(hasPremium(null, BO, { ...env, launched: true }, NOW)).toBe(true);
    expect(hasPremium(null, ANN, env, NOW)).toBe(false);
  });

  it("premiumEnv: test purchases never count after the launch", () => {
    expect(premiumEnv({ STRIPE_TEST_MODE: "1" }).allowTestMode).toBe(true);
    expect(premiumEnv({ STRIPE_TEST_MODE: "1", PREMIUM_LAUNCHED: "1" }).allowTestMode).toBe(false);
    expect(premiumEnv({}).allowTestMode).toBe(false);
  });
});

describe("rowFromSubscription", () => {
  it("maps Stripe's statuses", () => {
    expect(rowFromSubscription(subscription(), NOW_S)).toMatchObject({ userId: ANN, subscriptionId: "sub_A", customerId: "cus_1", variantId: "price_1", status: "active", endsAt: null, testMode: false });
    expect(rowFromSubscription(subscription({ status: "trialing" }), NOW_S).status).toBe("on_trial");
    const cancelled = rowFromSubscription(subscription({ cancelAtPeriodEnd: true }), NOW_S);
    expect(cancelled).toMatchObject({ status: "cancelled", renewsAt: null, endsAt: new Date((NOW_S + 30 * DAY) * 1000).toISOString() });
    expect(rowFromSubscription(subscription({ status: "canceled", endedAt: NOW_S }), NOW_S)).toMatchObject({ status: "expired", endsAt: NOW.toISOString() });
    expect(rowFromSubscription(subscription({ status: "unpaid" }), NOW_S).status).toBe("unpaid");
  });
  it("reads the period end from older API versions too", () => {
    const old = { ...subscription(), current_period_end: NOW_S + DAY, items: { data: [{ price: { id: "price_1" } }] } };
    expect(rowFromSubscription(old, NOW_S).renewsAt).toBe(new Date((NOW_S + DAY) * 1000).toISOString());
  });
});

describe("webhook", () => {
  it("stores the subscription of the player our checkout put on it", async () => {
    const { store, hook, call } = setup();
    expect((await hook(event(subscription(), { type: "customer.subscription.created" }))).status).toBe(200);
    expect(store.rows.get(ANN)).toMatchObject({ subscriptionId: "sub_A", status: "active" });
    expect((await call("status", "token-ann", { method: "GET" })).body).toMatchObject({ premium: true, status: "active", open: true, manage: true });
  });

  it("refuses a missing or wrong signature and stores nothing", async () => {
    const { store, hook } = setup();
    expect((await hook(event(subscription()), `t=${NOW_S},v1=${"0".repeat(64)}`)).status).toBe(401);
    expect((await hook(event(subscription()), null)).status).toBe(401);
    expect(store.rows.size).toBe(0);
  });

  it("follows the subscription to its cancellation and end", async () => {
    const { store, hook, call } = setup();
    await hook(event(subscription(), { created: NOW_S - 300 }));
    await hook(event(subscription({ cancelAtPeriodEnd: true }), { created: NOW_S - 200 }));
    expect((await call("status", "token-ann", { method: "GET" })).body).toMatchObject({ premium: true, status: "cancelled" });
    await hook(event(subscription({ status: "canceled", endedAt: NOW_S - 100 }), { type: "customer.subscription.deleted", created: NOW_S - 100 }));
    expect(store.rows.get(ANN).status).toBe("expired");
    expect((await call("status", "token-ann", { method: "GET" })).body.premium).toBe(false);
  });

  it("keeps the newest state when events arrive out of order", async () => {
    const { store, hook } = setup();
    await hook(event(subscription({ status: "canceled", endedAt: NOW_S }), { created: NOW_S - 10 }));
    expect((await hook(event(subscription(), { created: NOW_S - 50 }))).body.ignored).toBe("older event");
    expect(store.rows.get(ANN).status).toBe("expired");
  });

  it("a player who subscribes again: the late end of the old subscription does not replace the new one", async () => {
    const { store, hook } = setup();
    await hook(event(subscription({ id: "sub_A" }), { created: NOW_S - 900 }));
    await hook(event(subscription({ id: "sub_B" }), { created: NOW_S - 600 }));
    const late = await hook(event(subscription({ id: "sub_A", status: "canceled", endedAt: NOW_S - 100 }), { created: NOW_S - 100 }));
    expect(late.body.ignored).toBe("ended subscription next to a running one");
    expect(store.rows.get(ANN)).toMatchObject({ subscriptionId: "sub_B", status: "active" });
  });

  it("two running subscriptions at once (two checkouts): the owner is told once, to refund one", async () => {
    const { hook, deps } = setup();
    await hook(event(subscription({ id: "sub_A" }), { created: NOW_S - 900 }));
    await hook(event(subscription({ id: "sub_B" }), { created: NOW_S - 600 }));
    await hook(event(subscription({ id: "sub_B" }), { created: NOW_S - 500 }));
    expect(deps.notify).toHaveBeenCalledTimes(1);
    expect(deps.notify.mock.calls[0][0]).toMatch(/two running subscriptions: sub_A and sub_B/);
    // a failed message never fails the webhook (Stripe would resend it)
    deps.notify.mockRejectedValueOnce(new Error("Discord down"));
    const again = setup();
    again.deps.notify = deps.notify;
    await again.hook(event(subscription({ id: "sub_C" }), { created: NOW_S - 900 }));
    expect((await again.hook(event(subscription({ id: "sub_D" }), { created: NOW_S - 600 }))).status).toBe(200);
  });

  it("a new subscription after the old one ended tells nobody", async () => {
    const { hook, deps } = setup();
    await hook(event(subscription({ id: "sub_A", status: "canceled", endedAt: NOW_S - 900 }), { created: NOW_S - 900 }));
    await hook(event(subscription({ id: "sub_B" }), { created: NOW_S - 60 }));
    expect(deps.notify).not.toHaveBeenCalled();
  });

  it("a resent old event of an earlier subscription does not replace the newer one (no premium forever)", async () => {
    const { store, hook } = setup();
    await hook(event(subscription({ id: "sub_A" }), { created: NOW_S - 900 }));
    await hook(event(subscription({ id: "sub_A", status: "canceled", endedAt: NOW_S - 800 }), { created: NOW_S - 800 }));
    await hook(event(subscription({ id: "sub_B" }), { created: NOW_S - 600 }));
    // Stripe resends A's first event (its "created" stays the old one)
    expect((await hook(event(subscription({ id: "sub_A" }), { created: NOW_S - 900 }))).body.ignored).toBe("older event of another subscription");
    expect(store.rows.get(ANN)).toMatchObject({ subscriptionId: "sub_B" });
    await hook(event(subscription({ id: "sub_B", status: "canceled", endedAt: NOW_S - 100 }), { created: NOW_S - 100 }));
    expect(store.rows.get(ANN)).toMatchObject({ subscriptionId: "sub_B", status: "expired" });
  });

  it("in a tie of seconds an unfinished payment does not replace the paid state", async () => {
    const { store, hook } = setup();
    await hook(event(subscription(), { created: NOW_S - 60 }));
    expect((await hook(event(subscription({ status: "incomplete" }), { created: NOW_S - 60 }))).body.ignored).toBe("older event");
    expect(store.rows.get(ANN).status).toBe("active");
    // a real change in the same second still counts
    await hook(event(subscription({ cancelAtPeriodEnd: true }), { created: NOW_S - 60 }));
    expect(store.rows.get(ANN).status).toBe("cancelled");
  });

  it("a new subscription replaces one that has ended", async () => {
    const { store, hook } = setup();
    await hook(event(subscription({ id: "sub_A", status: "canceled", endedAt: NOW_S - 900 }), { created: NOW_S - 900 }));
    await hook(event(subscription({ id: "sub_B" }), { created: NOW_S - 60 }));
    expect(store.rows.get(ANN)).toMatchObject({ subscriptionId: "sub_B", status: "active" });
  });

  it("test mode: ignored unless testing is on, and never over a real subscription", async () => {
    const off = setup();
    expect((await off.hook(event(subscription({ livemode: false })))).body.ignored).toBe("test mode");
    const on = setup({ env: { allowTestMode: true } });
    await on.hook(event(subscription({ id: "sub_real" }), { created: NOW_S - 300 }));
    expect((await on.hook(event(subscription({ id: "sub_test", livemode: false })))).body.ignored).toBe("test subscription next to a real one");
    expect(on.store.rows.get(ANN).subscriptionId).toBe("sub_real");
  });

  it("ignores other events and subscriptions made outside our checkout", async () => {
    const { store, hook } = setup();
    expect((await hook({ id: "evt", type: "invoice.paid", created: NOW_S, data: { object: { object: "invoice" } } })).body.ignored).toBe("not a subscription event");
    expect((await hook(event(subscription({ user: null })))).body.ignored).toBe("subscription without a player id");
    expect((await hook(event(subscription({ user: "not-a-uuid" })))).body.ignored).toBe("subscription without a player id");
    expect(store.rows.size).toBe(0);
  });

  it("only takes POST", async () => {
    const { call } = setup();
    expect((await call("webhook", null, { method: "GET" })).status).toBe(405);
  });
});

describe("status, checkout and portal", () => {
  it("need a signed-in player", async () => {
    const { call } = setup();
    expect((await call("status", null, { method: "GET" })).status).toBe(401);
    expect((await call("checkout", "nope")).status).toBe(401);
    expect((await call("portal", null)).status).toBe(401);
  });

  it("status without a subscription: free, nothing to manage", async () => {
    const { call } = setup();
    expect((await call("status", "token-bo", { method: "GET" })).body).toEqual({ premium: false, status: null, renewsAt: null, endsAt: null, open: true, trial: true, manage: false });
  });

  it("checkout is created by the server with the player's id on the subscription", async () => {
    const { call, stripe } = setup();
    const res = await call("checkout", "token-ann", { body: { path: "/gold-tracker" } });
    expect(res.body.url).toBe("https://stripe.test/checkout/sessions");
    const [method, path, params] = stripe.mock.calls[0];
    expect([method, path]).toEqual(["POST", "checkout/sessions"]);
    expect(params).toMatchObject({
      mode: "subscription",
      line_items: [{ price: "price_1", quantity: 1 }],
      client_reference_id: ANN,
      customer_email: "ann@example.com",
      subscription_data: { metadata: { user_id: ANN } },
      success_url: "https://blackmarketreader.com/gold-tracker?premium=welcome",
      cancel_url: "https://blackmarketreader.com/gold-tracker"
    });
  });

  it("checkout uses Managed Payments when it is switched on", async () => {
    const off = setup();
    await off.call("checkout", "token-ann");
    expect(off.stripe.mock.calls[0][2].managed_payments).toBeUndefined();
    const on = setup({ env: { managedPayments: true } });
    await on.call("checkout", "token-ann");
    expect(on.stripe.mock.calls[0][2].managed_payments).toEqual({ enabled: true });
  });

  it("checkout sends players back to our own site only", async () => {
    const { call, stripe } = setup();
    await call("checkout", "token-bo", { body: { path: "//evil.example/x" } });
    expect(stripe.mock.calls[0][2]).toMatchObject({ cancel_url: "https://blackmarketreader.com/" });
    expect(stripe.mock.calls[0][2].customer_email).toBeUndefined();
  });

  it("checkout refuses a second subscription and reuses the Stripe customer of an ended one", async () => {
    const { call, hook, stripe } = setup();
    await hook(event(subscription()));
    expect((await call("checkout", "token-ann")).status).toBe(409);
    await hook(event(subscription({ status: "canceled", endedAt: NOW_S }), { created: NOW_S }));
    await call("checkout", "token-ann");
    expect(stripe.mock.calls[0][2]).toMatchObject({ customer: "cus_1" });
  });

  it("status shows free premium; checkout refuses it (nothing to buy)", async () => {
    const { call, stripe } = setup({ env: { free: [BO] } });
    expect((await call("status", "token-bo", { method: "GET" })).body).toMatchObject({ premium: true, status: null, manage: false });
    expect((await call("checkout", "token-bo")).status).toBe(409);
    expect(stripe).not.toHaveBeenCalled();
  });

  it("portal opens Stripe's customer portal for the player's own customer", async () => {
    const { call, hook, stripe } = setup();
    expect((await call("portal", "token-ann")).status).toBe(404);
    await hook(event(subscription()));
    expect((await call("portal", "token-ann", { body: { path: "/dashboard" } })).status).toBe(200);
    expect(stripe.mock.calls.at(-1)).toEqual(["POST", "billing_portal/sessions", { customer: "cus_1", return_url: "https://blackmarketreader.com/dashboard" }]);
  });

  it("is closed without a price or Stripe key", async () => {
    const { call } = setup({ env: { priceId: undefined } });
    expect((await call("checkout", "token-ann")).status).toBe(503);
    expect((await call("status", "token-ann", { method: "GET" })).body.open).toBe(false);
  });

  it("before the launch only the testers can buy or use premium", async () => {
    const { call, hook, stripe } = setup({ env: { launched: false, testers: [BO] } });
    await hook(event(subscription()));
    expect((await call("status", "token-ann", { method: "GET" })).body).toMatchObject({ premium: false, open: false });
    expect((await call("checkout", "token-ann")).status).toBe(503);
    expect(stripe).not.toHaveBeenCalled();
    expect((await call("status", "token-bo", { method: "GET" })).body.open).toBe(true);
    expect((await call("checkout", "token-bo")).status).toBe(200);
  });

  it("after the launch a test purchase is gone: buy for real, no test customer, nothing to manage", async () => {
    const testing = setup({ env: { allowTestMode: true } });
    // a sandbox test clock can date its events ahead of real time
    await testing.hook(event(subscription({ id: "sub_test", livemode: false, customer: "cus_test" }), { created: NOW_S + 60 * DAY }));
    const launched = { ...testing.deps, env: { ...testing.deps.env, allowTestMode: false } };
    const call = (action, token, opts = {}) => handleBilling(action, { method: opts.method ?? "POST", rawBody: null, signature: null, token, body: null }, launched);
    expect((await call("status", "token-ann", { method: "GET" })).body).toMatchObject({ premium: false, status: null, renewsAt: null, manage: false });
    expect((await call("portal", "token-ann")).status).toBe(404);
    expect((await call("checkout", "token-ann")).status).toBe(200);
    expect(testing.stripe.mock.calls[0][2]).toMatchObject({ customer_email: "ann@example.com" });
    expect(testing.stripe.mock.calls[0][2].customer).toBeUndefined();
    const raw = Buffer.from(JSON.stringify(event(subscription({ id: "sub_real" }))));
    expect((await handleBilling("webhook", { method: "POST", rawBody: raw, signature: sign(raw), token: null }, launched)).body).toEqual({ ok: true });
    expect(testing.store.rows.get(ANN)).toMatchObject({ subscriptionId: "sub_real", testMode: false, status: "active" });
  });

  it("a Stripe failure is a plain 500, not a crash", async () => {
    const { call, stripe } = setup();
    stripe.mockRejectedValueOnce(new Error("Stripe POST checkout/sessions -> 500"));
    expect((await call("checkout", "token-ann")).status).toBe(500);
  });

  it("unknown actions are 404", async () => {
    const { call } = setup();
    expect((await call("refund", "token-ann")).status).toBe(404);
  });
});

describe("formEncode", () => {
  it("writes Stripe's nested form keys", () => {
    expect(decodeURIComponent(formEncode({ mode: "subscription", line_items: [{ price: "p", quantity: 1 }], meta: { a: "b" }, skip: undefined }).toString())).toBe(
      "mode=subscription&line_items[0][price]=p&line_items[0][quantity]=1&meta[a]=b"
    );
  });
});

const trialing = (opts = {}, pm = "pm_1") => ({ ...subscription({ status: "trialing", periodEnd: NOW_S + TRIAL_DAYS * DAY, ...opts }), default_payment_method: pm });
// Stripe: the card's fingerprint per payment method, every other call answered plainly
const withCards = (cards) =>
  vi.fn(async (method, path, params) => (path.startsWith("payment_methods/") ? { id: path.split("/")[1], type: "card", card: { fingerprint: cards[path.split("/")[1]] } } : { url: `https://stripe.test/${path}`, params }));

describe("free trial", () => {

  it("an account that never had a subscription gets the trial at checkout, card asked for", async () => {
    const { call, stripe } = setup();
    expect((await call("status", "token-ann", { method: "GET" })).body.trial).toBe(true);
    await call("checkout", "token-ann");
    expect(stripe.mock.calls[0][2]).toMatchObject({
      payment_method_collection: "always",
      subscription_data: { metadata: { user_id: ANN }, trial_period_days: 3, trial_settings: { end_behavior: { missing_payment_method: "cancel" } } }
    });
  });

  it("no second trial on the same account, also after the first ended or was cancelled", async () => {
    const { call, hook, stripe } = setup();
    await hook(event(trialing({ cancelAtPeriodEnd: true }), { created: NOW_S - 900 }));
    expect((await call("status", "token-ann", { method: "GET" })).body).toMatchObject({ premium: true, status: "cancelled", trial: false });
    await hook(event(trialing({ status: "canceled", endedAt: NOW_S - 100 }), { created: NOW_S - 100 }));
    stripe.mockClear();
    await call("checkout", "token-ann");
    const params = stripe.mock.calls.find(([, path]) => path === "checkout/sessions")[2];
    expect(params.subscription_data.trial_period_days).toBeUndefined();
    expect(params.payment_method_collection).toBe("always");
    // free premium: nothing to try
    const free = setup({ env: { free: [BO] } });
    expect((await free.call("status", "token-bo", { method: "GET" })).body.trial).toBe(false);
  });

  it("a trial is premium; cancelled during the trial it stays premium until the trial ends and renews nothing", async () => {
    const on = rowFromSubscription(trialing(), NOW_S);
    expect(on).toMatchObject({ status: "on_trial", renewsAt: new Date((NOW_S + 3 * DAY) * 1000).toISOString(), endsAt: null });
    const off = rowFromSubscription(trialing({ cancelAtPeriodEnd: true }), NOW_S);
    expect(off).toMatchObject({ status: "cancelled", renewsAt: null, endsAt: new Date((NOW_S + 3 * DAY) * 1000).toISOString() });
    expect(isPremium(off, NOW)).toBe(true);
    expect(isPremium(off, new Date((NOW_S + 3 * DAY + 1) * 1000))).toBe(false);
  });

  it("one trial per card: the same card on another account ends that trial at once (Stripe charges)", async () => {
    const stripe = withCards({ pm_ann: "fp_same", pm_bo: "fp_same", pm_new: "fp_other" });
    const { hook, store, deps } = setup({ env: { stripe } });
    await hook(event(trialing({ id: "sub_A" }, "pm_ann"), { type: "customer.subscription.created" }));
    // the same event again (Stripe resends): the card stays Ann's, nothing ended
    await hook(event(trialing({ id: "sub_A" }, "pm_ann"), { type: "customer.subscription.updated" }));
    expect(stripe.mock.calls.filter(([m]) => m === "POST")).toEqual([]);
    expect(store.cards.get("card:fp_same")).toEqual({ userId: ANN, subscriptionId: "sub_A" });
    await hook(event(trialing({ id: "sub_B", user: BO, customer: "cus_2" }, "pm_bo"), { type: "customer.subscription.created" }));
    expect(stripe).toHaveBeenCalledWith("POST", "subscriptions/sub_B", { trial_end: "now" });
    expect(deps.sale.mock.calls.at(-1)[1].title).toMatch(/No second trial/);
    expect(deps.notify).not.toHaveBeenCalled();
    // another card: a trial like any
    stripe.mockClear();
    const other = setup({ env: { stripe } });
    await other.hook(event(trialing({ id: "sub_C", user: BO }, "pm_new")));
    expect(stripe.mock.calls.filter(([m]) => m === "POST")).toEqual([]);
  });

  it("the card check never fails the webhook: no card, a paid subscription, or Stripe refusing (the owner is told)", async () => {
    const stripe = vi.fn(async () => {
      throw new Error("Stripe GET payment_methods/pm_1 -> 403 Permission denied");
    });
    const { hook, store, deps } = setup({ env: { stripe } });
    expect((await hook(event(trialing({}, null)))).status).toBe(200);
    expect(stripe).not.toHaveBeenCalled();
    expect(deps.notify.mock.calls[0][0]).toMatch(/could not check the trial card of sub_A: the subscription has no payment method/);
    expect((await hook(event(trialing(), { created: NOW_S - 30 }))).status).toBe(200);
    expect(store.rows.get(ANN).status).toBe("on_trial");
    expect(deps.notify.mock.calls[1][0]).toMatch(/could not check the trial card of sub_A: .*403/);
    stripe.mockClear();
    await hook(event({ ...subscription(), default_payment_method: "pm_1" }, { created: NOW_S - 10 }));
    expect(stripe).not.toHaveBeenCalled();
  });

  it("trial-reminders: once per trial, about a day before it ends, only with Vercel Cron's secret", async () => {
    const sendMail = vi.fn(async () => {});
    const { hook, store, deps, call } = setup({ env: { cronSecret: "cron-s" } });
    deps.sendMail = sendMail;
    deps.userEmail = async (id) => (id === ANN ? "ann@example.com" : null);
    const users = { [ANN]: "sub_A", [BO]: "sub_B" };
    // Ann's trial ends in 20 hours, Bo's in 2 days
    await hook(event(trialing({ id: users[ANN], periodEnd: NOW_S + 20 * 3600 }, null)));
    await hook(event(trialing({ id: users[BO], user: BO, customer: "cus_2", periodEnd: NOW_S + 2 * DAY }, null)));
    expect((await call("trial-reminders", null, { method: "GET" })).status).toBe(401);
    expect((await call("trial-reminders", "wrong", { method: "GET" })).status).toBe(401);
    const first = await call("trial-reminders", "cron-s", { method: "GET" });
    expect(first.body).toEqual({ due: 1, sent: 1, failed: [] });
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(sendMail.mock.calls[0][0]).toMatchObject({ to: "ann@example.com", subject: "Your Blackmarket Reader Premium trial ends tomorrow" });
    expect((await call("trial-reminders", "cron-s", { method: "GET" })).body).toEqual({ due: 0, sent: 0, failed: [] });
    // a cancelled trial gets no reminder
    expect(store.rows.get(BO).trialRemindedAt).toBeNull();
    await hook(event(trialing({ id: users[BO], user: BO, customer: "cus_2", periodEnd: NOW_S + 20 * 3600, cancelAtPeriodEnd: true }, null), { created: NOW_S - 10 }));
    expect((await call("trial-reminders", "cron-s", { method: "GET" })).body.due).toBe(0);
  });

  it("trial-reminders: a failed mail is tried again next hour", async () => {
    const sendMail = vi.fn().mockRejectedValueOnce(new Error("Resend answered 500")).mockResolvedValue(undefined);
    const { hook, deps, call } = setup({ env: { cronSecret: "cron-s" } });
    Object.assign(deps, { sendMail, userEmail: async () => "ann@example.com" });
    await hook(event(trialing({ periodEnd: NOW_S + 3600 }, null)));
    expect((await call("trial-reminders", "cron-s", { method: "GET" })).body).toEqual({ due: 1, sent: 0, failed: ["sub_A"] });
    expect((await call("trial-reminders", "cron-s", { method: "GET" })).body).toEqual({ due: 1, sent: 1, failed: [] });
  });

  it("the reminder mail says when, what happens then and how to cancel", () => {
    const mail = trialReminderMail("2026-11-24T12:00:00.000Z", "https://blackmarketreader.com");
    expect(mail.text).toContain("24 November");
    expect(mail.text).toContain("https://blackmarketreader.com/premium");
    expect(mail.text).toMatch(/pay nothing/);
    expect(mail.html).toContain("Manage subscription");
    expect(mail.html).toContain('href="https://blackmarketreader.com/premium"');
  });

  it("a failed first payment after the trial gives no premium (no two weeks of grace); a failed renewal later still does", async () => {
    const trialEnd = NOW_S - 3600;
    const first = { ...subscription({ status: "past_due", periodEnd: trialEnd + 30 * DAY }), trial_end: trialEnd, current_period_start: trialEnd };
    const row = rowFromSubscription(first, NOW_S);
    expect(row.status).toBe("unpaid");
    expect(isPremium(row, NOW)).toBe(false);
    const later = { ...subscription({ status: "past_due", periodEnd: trialEnd + 60 * DAY }), trial_end: trialEnd, current_period_start: trialEnd + 30 * DAY };
    expect(rowFromSubscription(later, NOW_S).status).toBe("past_due");
    // the trial ended early (repeat card): the period starts at that moment, same rule
    const early = { ...subscription({ status: "past_due" }), trial_end: NOW_S - 60, items: { data: [{ current_period_start: NOW_S - 60, current_period_end: NOW_S + 30 * DAY, price: { id: "price_1" } }] } };
    expect(rowFromSubscription(early, NOW_S).status).toBe("unpaid");
  });

  it("while Stripe retries a failed payment the player fixes the card: no second subscription", async () => {
    const { hook, call, stripe } = setup();
    const trialEnd = NOW_S - 3600;
    await hook(event({ ...subscription({ status: "past_due" }), trial_end: trialEnd, current_period_start: trialEnd }));
    expect((await call("status", "token-ann", { method: "GET" })).body).toMatchObject({ premium: false, status: "unpaid", trial: false, manage: true });
    const res = await call("checkout", "token-ann");
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/update your card/);
    expect(stripe).not.toHaveBeenCalled();
    expect(paymentDue({ status: "unpaid", providerUpdatedAt: new Date(NOW.getTime() - 15 * DAY * 1000).toISOString() }, NOW)).toBe(false);
  });

  it("paymentMethodKey: card fingerprint, Link / PayPal by their email, nothing for the rest", () => {
    expect(paymentMethodKey({ type: "card", card: { fingerprint: "AbC1" } })).toBe("card:AbC1");
    expect(paymentMethodKey({ type: "link", link: { email: " Ann@Example.com " } })).toBe("link:ann@example.com");
    expect(paymentMethodKey({ type: "paypal", paypal: { payer_email: "a@b.c" } })).toBe("paypal:a@b.c");
    expect(paymentMethodKey({ type: "sepa_debit", sepa_debit: { fingerprint: "S1" } })).toBe("sepa_debit:S1");
    expect(paymentMethodKey({ type: "klarna", klarna: {} })).toBeNull();
    expect(paymentMethodKey(null)).toBeNull();
  });

  it("a Link account counts like a card: one trial", async () => {
    const stripe = vi.fn(async (method, path) => (path.startsWith("payment_methods/") ? { type: "link", link: { email: "same@example.com" } } : {}));
    const { hook } = setup({ env: { stripe } });
    await hook(event(trialing({ id: "sub_A" }, "pm_a")));
    await hook(event(trialing({ id: "sub_B", user: BO, customer: "cus_2" }, "pm_b")));
    expect(stripe).toHaveBeenCalledWith("POST", "subscriptions/sub_B", { trial_end: "now" });
  });

  it("two checkouts opened before the first webhook: the second trial ends with its trial, never charged", async () => {
    const { hook, store, stripe, deps } = setup();
    await hook(event(trialing({ id: "sub_A" }, null), { created: NOW_S - 300 }));
    const second = await hook(event(trialing({ id: "sub_B" }, null), { created: NOW_S - 200 }));
    expect(second.body.ignored).toBe("second trial next to a running subscription");
    expect(stripe).toHaveBeenCalledWith("POST", "subscriptions/sub_B", { cancel_at_period_end: true });
    expect(deps.notify.mock.calls.at(-1)[0]).toMatch(/second trial \(sub_B\)/);
    expect(store.rows.get(ANN).subscriptionId).toBe("sub_A");
    // its next event (now cancelling) changes nothing and asks Stripe nothing more
    stripe.mockClear();
    await hook(event(trialing({ id: "sub_B", cancelAtPeriodEnd: true }, null), { created: NOW_S - 100 }));
    expect(stripe).not.toHaveBeenCalled();
    expect(store.rows.get(ANN)).toMatchObject({ subscriptionId: "sub_A", status: "on_trial" });
    // a trial next to a paid subscription too
    const paid = setup();
    await paid.hook(event(subscription({ id: "sub_P" }), { created: NOW_S - 300 }));
    await paid.hook(event(trialing({ id: "sub_T" }, null), { created: NOW_S - 200 }));
    expect(paid.store.rows.get(ANN).subscriptionId).toBe("sub_P");
  });

  it("trial-reminders: a mail that went out is never sent again, even if a later step fails", async () => {
    const sendMail = vi.fn(async () => {});
    const { hook, store, deps, call } = setup({ env: { cronSecret: "cron-s" } });
    Object.assign(deps, { sendMail, userEmail: async () => "ann@example.com" });
    await hook(event(trialing({ periodEnd: NOW_S + 3600 }, null)));
    // the mark is saved before the mail: a crash after sending leaves it marked
    const mark = store.markTrialReminded;
    store.markTrialReminded = vi.fn(async (id, at) => mark(id, at));
    await call("trial-reminders", "cron-s", { method: "GET" });
    expect(store.markTrialReminded.mock.invocationCallOrder[0]).toBeLessThan(sendMail.mock.invocationCallOrder[0]);
    await call("trial-reminders", "cron-s", { method: "GET" });
    expect(sendMail).toHaveBeenCalledTimes(1);
  });
});

describe("premium log (Discord #premium)", () => {
  const row = (status, extra = {}) => ({ status, renewsAt: "2027-01-14T10:00:00.000Z", endsAt: "2026-12-17T10:00:00.000Z", ...extra });
  const t = (prev, next) => {
    const e = saleEvent(prev, next);
    return e && `${e.title} | ${e.detail} | ${e.tone}`;
  };
  it("names what happened to a subscription, and nothing when nothing did", () => {
    expect(t(null, row("on_trial"))).toMatch(/Free trial started \| Ends 14 Jan 2027, then paid \| trial/);
    expect(t(null, row("active"))).toMatch(/Premium bought .*good/);
    expect(t(row("incomplete"), row("active"))).toMatch(/Premium bought/);
    expect(t(row("on_trial"), row("active"))).toMatch(/Trial turned paid .*good/);
    expect(t(row("on_trial"), row("cancelled"))).toMatch(/Trial cancelled \| Premium until 17 Dec 2026, nothing charged \| off/);
    expect(t(row("active"), row("cancelled"))).toMatch(/^🚫 Cancelled \|/);
    expect(t(row("cancelled"), row("active"))).toMatch(/Cancellation undone/);
    expect(t(row("on_trial"), row("unpaid"))).toMatch(/First payment after the trial failed .*warn/);
    expect(t(row("active"), row("past_due"))).toMatch(/Payment failed .*warn/);
    expect(t(row("past_due"), row("active"))).toMatch(/Payment went through/);
    expect(t(row("cancelled"), row("expired"))).toMatch(/Ended/);
    expect(t(row("active"), row("active", { renewsAt: "2027-02-14T10:00:00.000Z" }))).toMatch(/Renewed \| Paid until 14 Feb 2027/);
    expect(t(row("active"), row("active"))).toBeNull();
    expect(t(row("on_trial"), row("on_trial"))).toBeNull();
    expect(t(null, row("incomplete"))).toBeNull();
  });

  it("the webhook logs a trial once, then its first payment; a log failure never fails the webhook", async () => {
    const stripe = withCards({ pm_ann: "fp_1" });
    const { hook, deps } = setup({ env: { stripe } });
    await hook(event(trialing({ id: "sub_A" }, "pm_ann"), { type: "customer.subscription.created" }));
    await hook(event(trialing({ id: "sub_A" }, "pm_ann"), { type: "customer.subscription.updated", created: NOW_S - 30 }));
    expect(deps.sale.mock.calls.map(([, e]) => e.title)).toEqual(["🆓 Free trial started"]);
    expect(deps.sale.mock.calls[0][0]).toMatchObject({ userId: ANN, subscriptionId: "sub_A" });
    deps.sale.mockRejectedValueOnce(new Error("Discord down"));
    const res = await hook(event(subscription({ id: "sub_A" }), { created: NOW_S - 10 }));
    expect(res.status).toBe(200);
    expect(deps.sale.mock.calls.at(-1)[1].title).toMatch(/Trial turned paid/);
  });

  it("the tile: colour by tone, player, short account id, Stripe link (test links for the sandbox)", () => {
    const at = new Date("2026-12-14T20:00:00Z");
    const live = saleTile({ userId: ANN, subscriptionId: "sub_A", testMode: false }, { title: "💰 Premium bought", detail: "Renews 12 Jan 2027", tone: "good" }, "Romiii", at);
    expect(live).toMatchObject({ title: "💰 Premium bought", description: "Renews 12 Jan 2027", color: 0x3ba55d, footer: { text: "Live" }, timestamp: at.toISOString() });
    expect(live.fields.map((f) => f.value)).toEqual(["Romiii", `\`${ANN.slice(0, 8)}\``, "[Open subscription](https://dashboard.stripe.com/subscriptions/sub_A)"]);
    const test = saleTile({ userId: ANN, subscriptionId: "sub_B", testMode: true }, { title: "🆓 Free trial started", detail: "x", tone: "trial" }, null, at);
    expect(test.title).toBe("🧪 🆓 Free trial started");
    expect(test.fields[0].value).toBe("no name");
    expect(test.fields[2].value).toContain("dashboard.stripe.com/test/subscriptions/sub_B");
    expect(test.footer.text).toMatch(/Sandbox/);
  });
});
