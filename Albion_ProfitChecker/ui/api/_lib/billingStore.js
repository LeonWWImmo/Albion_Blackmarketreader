// Where api/_lib/billing.js keeps subscriptions: public.subscriptions on Supabase (service role),
// or a Map for tests and `npm run dev`.

const fromDb = (r) =>
  r && {
    userId: r.user_id,
    subscriptionId: r.subscription_id,
    customerId: r.customer_id,
    variantId: r.variant_id,
    status: r.status,
    renewsAt: r.renews_at,
    endsAt: r.ends_at,
    testMode: r.test_mode,
    providerUpdatedAt: r.provider_updated_at,
    trialRemindedAt: r.trial_reminded_at ?? null
  };

function must({ data, error }) {
  if (error) throw new Error(error.message);
  return data;
}

export function createBillingStore(db) {
  const one = async (column, value) => fromDb(must(await db.from("subscriptions").select("*").eq(column, value).maybeSingle()));
  return {
    getByUser: (userId) => one("user_id", userId),
    getBySubscription: (subscriptionId) => one("subscription_id", subscriptionId),
    async save(row) {
      must(
        await db.from("subscriptions").upsert({
          user_id: row.userId,
          subscription_id: row.subscriptionId,
          customer_id: row.customerId,
          variant_id: row.variantId,
          status: row.status,
          renews_at: row.renewsAt,
          ends_at: row.endsAt,
          test_mode: row.testMode,
          provider_updated_at: row.providerUpdatedAt,
          updated_at: new Date().toISOString()
        })
      );
    },
    /** Claims a card for a free trial (public.trial_cards, key from paymentMethodKey); returns the player it belongs to. */
    async claimTrialCard(fingerprint, userId, subscriptionId) {
      must(await db.from("trial_cards").upsert({ fingerprint, user_id: userId, subscription_id: subscriptionId }, { onConflict: "fingerprint", ignoreDuplicates: true }));
      return must(await db.from("trial_cards").select("user_id").eq("fingerprint", fingerprint).maybeSingle())?.user_id ?? null;
    },
    /** Trials ending after `from` and by `until` whose reminder mail has not gone out. */
    async trialsToRemind(from, until, withTestMode) {
      let query = db
        .from("subscriptions")
        .select("*")
        .eq("status", "on_trial")
        .is("trial_reminded_at", null)
        .gt("renews_at", from.toISOString())
        .lte("renews_at", until.toISOString());
      if (!withTestMode) query = query.eq("test_mode", false);
      return must(await query).map(fromDb);
    },
    async markTrialReminded(subscriptionId, at) {
      must(await db.from("subscriptions").update({ trial_reminded_at: at ? at.toISOString() : null }).eq("subscription_id", subscriptionId));
    }
  };
}

export function createMemoryBillingStore() {
  const rows = new Map();
  const cards = new Map();
  return {
    rows,
    getByUser: async (userId) => rows.get(userId) ?? null,
    getBySubscription: async (subscriptionId) => [...rows.values()].find((r) => r.subscriptionId === subscriptionId) ?? null,
    async save(row) {
      // one subscription per player: a new one replaces the old, as the upsert on user_id does
      for (const [key, r] of rows) if (r.subscriptionId === row.subscriptionId) rows.delete(key);
      const was = rows.get(row.userId);
      rows.set(row.userId, { trialRemindedAt: was?.trialRemindedAt ?? null, ...row });
    },
    cards,
    async claimTrialCard(fingerprint, userId, subscriptionId) {
      if (!cards.has(fingerprint)) cards.set(fingerprint, { userId, subscriptionId });
      return cards.get(fingerprint).userId;
    },
    async trialsToRemind(from, until, withTestMode) {
      return [...rows.values()].filter(
        (r) => r.status === "on_trial" && !r.trialRemindedAt && (withTestMode || !r.testMode) && new Date(r.renewsAt) > from && new Date(r.renewsAt) <= until
      );
    },
    async markTrialReminded(subscriptionId, at) {
      for (const r of rows.values()) if (r.subscriptionId === subscriptionId) r.trialRemindedAt = at ? at.toISOString() : null;
    }
  };
}
