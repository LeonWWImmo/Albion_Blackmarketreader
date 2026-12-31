import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import { flipper } from "./vite.flipper";
import { dataVersions } from "./vite.dataVersions";
import { chunks } from "./vite.chunks";
import { pageHeads } from "./vite.pageHeads";
import { guideLinks } from "./vite.guideLinks";

const rootDir = fileURLToPath(new URL(".", import.meta.url));

/**
 * Premium on `npm run dev`: there is no database or Stripe key locally, so every signed-in player
 * counts as premium (Guild Pro, live market, alerts, billing status) to see and try those parts.
 * BMR_DEV_PREMIUM=0 shows them as a free player sees them.
 */
const DEV_PREMIUM = process.env.BMR_DEV_PREMIUM !== "0";

/** A request's body. A tab closed while it was sending must not take the dev server down. */
async function collect(req: AsyncIterable<unknown>, chunks: Buffer[]) {
  try {
    for await (const chunk of req) chunks.push(chunk as Buffer);
  } catch {
    chunks.length = 0;
  }
}

// `npm run dev` has no Vercel functions, so it answers /api/aodp/* and /api/guild/* with the same
// shared code the functions in api/ use. The guild data lives in memory here (there is no database
// key locally) and sign-ins are checked with the public Supabase key. Production never runs this.
function devApi(): Plugin {
  return {
    name: "dev-api",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/api/aodp", async (req, res, next) => {
        const url = new URL(req.url || "/", "http://localhost");
        const endpoint = url.pathname.replace(/^\/+/, "");
        const aodp = await import("./api/_lib/aodp.js");
        if (!Object.prototype.hasOwnProperty.call(aodp.AODP_ENDPOINTS, endpoint)) return next();
        aodp.sendResult(res, await aodp.handleAodp(endpoint, Object.fromEntries(url.searchParams)), req);
      });

      let guildDeps: Promise<Record<string, unknown>> | null = null;
      server.middlewares.use("/api/guild", async (req, res) => {
        guildDeps ??= (async () => {
          const [gameinfo, { createMemoryGuildStore }, { loadValues }, { createClient }, envJs] = await Promise.all([
            import("./api/_lib/gameinfo.js"),
            import("./api/_lib/guildMemoryStore.js"),
            import("./api/_lib/itemValue.js"),
            import("@supabase/supabase-js"),
            readFile(path.join(rootDir, "public/env.js"), "utf8")
          ]);
          const env = (name: string) => envJs.match(new RegExp(`${name}:\\s*"([^"]+)"`))?.[1] ?? "";
          const auth = createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), { auth: { persistSession: false } }).auth;
          return {
            store: createMemoryGuildStore(),
            gameinfo,
            userFromToken: async (token: string) => {
              const { data } = await auth.getUser(token);
              return data?.user?.email_confirmed_at ? { id: data.user.id } : null;
            },
            now: () => new Date(),
            cronSecret: "dev",
            actionsSecret: "dev",
            premium: async () => DEV_PREMIUM,
            values: loadValues
          };
        })();
        // a failed start (missing public/env.js, a broken import) is tried again on the next request
        guildDeps.catch(() => {
          guildDeps = null;
        });
        const url = new URL(req.url || "/", "http://localhost");
        const chunks: Buffer[] = [];
        await collect(req, chunks);
        let body: unknown = null;
        try {
          body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : null;
        } catch {
          body = null;
        }
        const authorization = req.headers.authorization ?? "";
        const [{ handleGuild }, { sendResult }] = await Promise.all([import("./api/_lib/guildApi.js"), import("./api/_lib/aodp.js")]);
        // Guild Pro: the job that keeps the fights runs on GitHub; locally it runs before the history is read
        if (url.pathname.replace(/^\/+/, "") === "fights-history") {
          await handleGuild("pro-fights", { method: "GET", query: {}, body: null, token: null, authorization: "Bearer dev" }, await guildDeps).catch(() => null);
        }
        const result = await handleGuild(
          url.pathname.replace(/^\/+/, ""),
          { method: req.method, query: Object.fromEntries(url.searchParams), body, token: authorization.replace(/^Bearer\s+/i, "") || null, authorization },
          await guildDeps
        );
        sendResult(res, result, req);
      });

      // islands: plans, ranking and guild islands in memory with a few made-up players, gone when the dev server stops
      const islandsStore = Promise.all([import("./api/_lib/islandsMemoryStore.js"), import("./api/_lib/islandsExamples.js"), import("./api/_lib/regions.js")]).then(async ([memory, examples, regions]) => {
        const store = memory.createMemoryIslandsStore();
        await examples.addExamplePlayers(store, regions.REGION_IDS);
        return store;
      });
      // reminders: in memory too. Messages to this browser are real (a new key per start); Discord is
      // only played: DEV_CHANNEL=1 connects the first code to a made-up channel, nothing is sent there
      const remindStore = import("./api/_lib/remindersStore.js").then((m) => m.memoryReminderStore());
      const valueOf = Promise.all([import("./api/_lib/storedValue.js"), import("./api/_lib/itemValue.js")]).then(([m, { loadValues }]) => m.createValuer(loadValues));
      const trophyStore = import("./api/_lib/trophiesStore.js").then((m) => m.memoryTrophyStore());
      // DEV_BOT=http://127.0.0.1:47701: a test bot of one's own (tools/discord/testbot.mjs) makes real channels and
      // messages on a Discord server of one's own and hands on its buttons, see /api/discord-test below
      const devBot = (async () => {
        const at = process.env.DEV_BOT;
        if (!at) return { testBot: null, devDiscord: process.env.DEV_CHANNEL ? async () => null : null };
        const testBot = (await (await fetch(at)).json()) as { guild: string; bot: string; invite: string; lobby: string };
        const devDiscord = async (method: string, route: string, body?: unknown) => {
          const answer = await (await fetch(at, { method: "POST", body: JSON.stringify({ method, path: route, body }) })).json();
          if (answer.error) throw Object.assign(new Error(answer.error), { status: answer.status, code: answer.code });
          return answer.body;
        };
        return { testBot, devDiscord };
      })();
      const regearHere = async () => {
        const [store, trophies, gameinfo, { itemKey }, { loadValues }, { postWebhook, webhookMessages }, { testBot }] = await Promise.all([remindStore, trophyStore, import("./api/_lib/gameinfo.js"), import("./api/_lib/itemNames.js"), import("./api/_lib/itemValue.js"), import("./api/_lib/guildDiscord.js"), devBot]);
        const played = (what: string) => async (_url: string, ...rest: unknown[]) => {
          console.log(`dev Discord ${what}`, JSON.stringify(rest));
          return { status: "ok", id: what === "send" ? String(10 ** 17 + Math.floor(Math.random() * 1e15)) : undefined };
        };
        // its links lead back here, through the test bot (Discord takes no localhost)
        const here = <T,>(payload: T): T => JSON.parse(JSON.stringify(payload).replaceAll("https://blackmarketreader.com/islands", `${process.env.DEV_BOT}/islands`));
        const real = { ...webhookMessages, send: (url: string, m: unknown) => webhookMessages.send(url, here(m)), edit: (url: string, id: string, m: unknown) => webhookMessages.edit(url, id, here(m)) };
        return {
          channels: store,
          fighterOf: (userId: string, region: string) => trophies.fighterOf(userId, region),
          findPlayer: gameinfo.findPlayer,
          playerDeaths: gameinfo.getPlayerDeaths,
          getKill: gameinfo.getKill,
          getBattleReport: gameinfo.getBattleReport,
          itemKey,
          values: loadValues,
          messages: testBot ? real : { send: played("send"), edit: played("edit"), cut: played("cut") },
          postOwn: testBot ? (url: string, m: unknown) => postWebhook(url, here(m)) : async () => "ok",
          push: null
        };
      };
      // the buttons, forms and commands the test bot got
      server.middlewares.use("/api/discord-test", async (req, res) => {
        const chunks: Buffer[] = [];
        for await (const chunk of req) chunks.push(chunk as Buffer);
        const interaction = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        const [{ handleChannelInteraction }, { handleRegearInteraction, isRegearInteraction }, { handleGuildInteraction, isGuildInteraction }, { devDiscord, testBot }] = await Promise.all([import("./api/_lib/discordChannels.js"), import("./api/_lib/regearButtons.js"), import("./api/_lib/guildButtons.js"), devBot]);
        const deps = { store: await remindStore, islands: await islandsStore, regear: await regearHere(), discord: devDiscord, place: testBot ?? undefined, now: () => new Date() };
        const answer = await (isRegearInteraction(interaction.data) ? handleRegearInteraction : isGuildInteraction(interaction.data) ? handleGuildInteraction : handleChannelInteraction)(interaction, deps);
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify(answer));
      });
      const devKeys = import("./api/_lib/webPush.js").then((m) => m.pushKeys(randomBytes(32).toString("base64url")));
      server.middlewares.use("/api/islands", async (req, res) => {
        const url = new URL(req.url || "/", "http://localhost");
        const [{ handleIslands }, { sendResult }, { findPlayer, getPlayerFame, getPlayerKillFame, getPlayerTopKills }, { loadValues }, { loadItemList }, { createClient }, envJs] = await Promise.all([
          import("./api/_lib/islandsApi.js"),
          import("./api/_lib/aodp.js"),
          import("./api/_lib/gameinfo.js"),
          import("./api/_lib/itemValue.js"),
          import("./api/_lib/itemList.js"),
          import("@supabase/supabase-js"),
          readFile(path.join(rootDir, "public/env.js"), "utf8")
        ]);
        const env = (name: string) => envJs.match(new RegExp(`${name}:\\s*"([^"]+)"`))?.[1] ?? "";
        const auth = createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), { auth: { persistSession: false } }).auth;
        const chunks: Buffer[] = [];
        await collect(req, chunks);
        let body: unknown = null;
        try {
          body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : null;
        } catch {
          body = null;
        }
        const action = url.pathname.replace(/^\/+/, "");
        if (action.startsWith("remind")) {
          const [{ handleReminders, runReminders }, { postWebhook }, { devDiscord, testBot }] = await Promise.all([import("./api/_lib/reminders.js"), import("./api/_lib/guildDiscord.js"), devBot]);
          const store = await remindStore;
          const deps = {
            store,
            userFromToken: async (token: string) => {
              const { data } = await auth.getUser(token);
              return data?.user?.email_confirmed_at ? { id: data.user.id } : null;
            },
            now: () => new Date(),
            keys: await devKeys,
            // Discord only talks to the live site, so it is offered here only when played
            discord: devDiscord,
            ...(testBot ? { place: testBot } : { lobby: "0" }),
            live: true,
            post: testBot ? postWebhook : async (_url: string, payload: unknown) => {
              console.log("dev Discord message", JSON.stringify(payload));
              return "ok";
            }
          };
          await runReminders(deps); // no cron here: what is due goes out with the next request
          const token = (req.headers.authorization ?? "").replace(/^Bearer\s+/i, "") || null;
          const answer = await handleReminders(action, { method: req.method, body, token }, deps);
          const player = action === "remind-code" && !testBot && process.env.DEV_CHANNEL && token ? await deps.userFromToken(token) : null;
          if (player) setTimeout(() => void store.addChannel({ user_id: player.id, discord_id: "1", channel_id: "1", webhook_url: "dev", name: "🔔-tester" }), 4000);
          sendResult(res, answer, req);
          return;
        }
        // the guild's Discord channel, played like the player's own
        const guildChannel = await import("./api/_lib/guildChannel.js");
        const userOf = async (token: string) => {
          const { data } = await auth.getUser(token);
          return data?.user?.email_confirmed_at ? { id: data.user.id } : null;
        };
        const { devDiscord, testBot } = await devBot;
        if (guildChannel.isChannelAction(action)) {
          const store = await remindStore;
          const islands = await islandsStore;
          const token = (req.headers.authorization ?? "").replace(/^Bearer\s+/i, "") || null;
          const answer: any = await guildChannel.handleGuildChannel(action, { method: req.method, query: Object.fromEntries(url.searchParams), body, token }, { store, islands, userFromToken: userOf, now: () => new Date(), discord: devDiscord, ...(testBot ? { place: testBot } : { lobby: "0" }), live: true });
          const user = !testBot && /^channel-(code|link)$/.test(action) && answer.status === 200 && token ? await userOf(token) : null;
          if (user && action === "channel-link") {
            setTimeout(() => void store.saveLink(user.id, "1"), 4000);
            return sendResult(res, answer, req);
          }
          const found = user && (await islands.guildOf(user.id, (body as { region: string }).region));
          if (found) setTimeout(() => void store.addGuildChannel({ guild_id: found.guild.id, owner_discord: "1", channel_id: "2", webhook_url: "dev", name: "🛡️-tester", code: "ABCD2345" }), 4000);
          sendResult(res, answer, req);
          return;
        }
        // battle trophies: Albion's real killboard, kept in memory
        const trophies = await import("./api/_lib/trophies.js");
        if (trophies.isTrophyAction(action)) {
          const answer = await trophies.handleTrophies(
            action,
            { method: req.method, query: Object.fromEntries(url.searchParams), body, token: (req.headers.authorization ?? "").replace(/^Bearer\s+/i, "") || null },
            {
              store: await trophyStore,
              userFromToken: async (token: string) => {
                const { data } = await auth.getUser(token);
                return data?.user?.email_confirmed_at ? { id: data.user.id } : null;
              },
              now: () => new Date(),
              findPlayer,
              playerFame: getPlayerFame,
              killFame: getPlayerKillFame,
              topKills: getPlayerTopKills,
              values: loadValues
            }
          );
          sendResult(res, { ...answer, maxAge: 0 }, req);
          return;
        }
        const result = await handleIslands(
          action,
          { method: req.method, query: Object.fromEntries(url.searchParams), body, token: (req.headers.authorization ?? "").replace(/^Bearer\s+/i, "") || null },
          {
            store: await islandsStore,
            userFromToken: async (token: string) => {
              const { data } = await auth.getUser(token);
              return data?.user?.email_confirmed_at ? { id: data.user.id } : null;
            },
            now: () => new Date(),
            valueOf: await valueOf,
            trophiesOf: async (userId: string, region: string) => (await import("./api/_lib/trophies.js")).trophiesOf(await trophyStore, userId, region),
            looksOf: async (userIds: string[], region: string) => (await trophyStore).looks(userIds, region),
            itemList: loadItemList,
            closeChannel: async (guildId: string) => guildChannel.closeGuildChannel(guildId, { store: await remindStore, discord: devDiscord }),
            regear: await regearHere()
          }
        );
        sendResult(res, result, req);
      });

      // premium: no database or Stripe key locally; with DEV_PREMIUM a signed-in player's status says premium
      server.middlewares.use("/api/billing", async (req, res) => {
        const url = new URL(req.url || "/", "http://localhost");
        const [{ handleBilling }, { createMemoryBillingStore }, { sendResult }, { createClient }, envJs] = await Promise.all([
          import("./api/_lib/billing.js"),
          import("./api/_lib/billingStore.js"),
          import("./api/_lib/aodp.js"),
          import("@supabase/supabase-js"),
          readFile(path.join(rootDir, "public/env.js"), "utf8")
        ]);
        const env = (name: string) => envJs.match(new RegExp(`${name}:\\s*"([^"]+)"`))?.[1] ?? "";
        const auth = createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), { auth: { persistSession: false } }).auth;
        const result = await handleBilling(
          url.pathname.replace(/^\/+/, ""),
          { method: req.method, rawBody: null, signature: null, token: (req.headers.authorization ?? "").replace(/^Bearer\s+/i, "") || null },
          {
            store: createMemoryBillingStore(),
            userFromToken: async (token: string) => {
              const { data } = await auth.getUser(token);
              return data?.user?.email_confirmed_at ? { id: data.user.id, email: data.user.email ?? null } : null;
            },
            now: () => new Date(),
            env: {}
          }
        );
        if (DEV_PREMIUM && url.pathname.replace(/^\/+/, "") === "status" && result.status === 200 && result.body && typeof result.body === "object") {
          Object.assign(result.body, { premium: true, status: "active", renewsAt: null, endsAt: null });
        }
        sendResult(res, result, req);
      });

      // live market (premium): production gets its snapshot from the GitHub job. Locally the first
      // visit per region takes one from AODP (prices first, ~15 s, 4 requests at a time) and keeps it in
      // node_modules/.cache for 30 minutes, so a restart of the dev server does not ask again. The sales
      // volume follows in the background: whenever it is missing (a restart in between, AODP busy) or
      // older than 6 hours, like the job does it.
      const marketStore = import("./api/_lib/marketLive.js").then((m) => m.createMemoryMarketStore());
      const cacheFile = (region: string) => path.join(rootDir, `node_modules/.cache/bmr-market-${region}.json`);
      const alertStore = import("./api/_lib/priceAlerts.js").then(async (m) => m.memoryAlertStore(await remindStore));
      const marketFetching = new Map<string, Promise<void>>();
      const volumeAsked = new Map<string, number>();
      // one AODP client for the dev server: every local fetch shares its limits (api/_lib/aodpClient.js)
      const devAodp = import("./api/_lib/aodpClient.js").then((m) => m.createAodpClient());
      server.middlewares.use("/api/market", async (req, res) => {
        const url = new URL(req.url || "/", "http://localhost");
        const [market, { sendResult }, { createClient }, envJs, aodp] = await Promise.all([
          import("./api/_lib/marketLive.js"),
          import("./api/_lib/aodp.js"),
          import("@supabase/supabase-js"),
          readFile(path.join(rootDir, "public/env.js"), "utf8"),
          devAodp
        ]);
        const action = url.pathname.replace(/^\/+/, "");
        const store = await marketStore;
        const region = url.searchParams.get("region") ?? "";
        if ((action === "live" || action === "teaser") && market.LIVE_REGIONS.includes(region)) {
          let row = await store.read(region);
          if (!row) {
            const cached = await readFile(cacheFile(region), "utf8").then(JSON.parse).catch(() => null);
            if (cached?.prices) await store.write(region, cached);
            row = await store.read(region);
          }
          const stale = !row?.pricesAt || Date.now() - Date.parse(row.pricesAt) > 30 * 60000;
          const noVolume = !row?.volumeAt || Date.now() - Date.parse(row.volumeAt) > 6 * 3600000;
          // a failed try waits 5 minutes: AODP's limits
          const askVolume = noVolume && Date.now() - (volumeAsked.get(region) ?? 0) > 5 * 60000;
          if ((stale && !marketFetching.has(region)) || askVolume) {
            const extra: string[] = [];
            for (const file of ["raw-materials-cities-eu.json", "food-prices-eu.json", "potion-prices-eu.json", "consumable-ingredient-prices-eu.json"]) {
              const data = JSON.parse(await readFile(path.join(rootDir, "public/data", file), "utf8").catch(() => "{}"));
              for (const item of data.items ?? []) if (item?.itemId) extra.push(String(item.itemId));
            }
            const ids = market.allLiveIds(
              JSON.parse(await readFile(path.join(rootDir, "../Data/ItemList.json"), "utf8")),
              JSON.parse(await readFile(path.join(rootDir, "public/items-categorized-crafting.json"), "utf8")),
              extra
            );
            const save = async () => {
              await mkdir(path.dirname(cacheFile(region)), { recursive: true });
              await writeFile(cacheFile(region), JSON.stringify(await store.read(region)));
            };
            const at = new Date().toISOString();
            if (stale && !marketFetching.has(region)) {
              const job = market
                .fetchLive(region, ids, "prices", { client: aodp })
                .then((prices) => store.write(region, { prices, pricesAt: at }))
                .then(save)
                .finally(() => marketFetching.delete(region));
              marketFetching.set(region, job);
            }
            // after the prices, without holding up the page
            if (askVolume) {
              volumeAsked.set(region, Date.now());
              void Promise.resolve(marketFetching.get(region))
                .then(() => market.fetchLive(region, ids, "volume", { client: aodp }))
                .then((volume) => store.write(region, { volume, volumeAt: new Date().toISOString() }))
                .then(save)
                .catch((err) => console.warn("dev live market volume", err instanceof Error ? err.message : err));
            }
          }
          if (!row?.prices) await marketFetching.get(region)?.catch((err) => console.warn("dev live market", err instanceof Error ? err.message : err));
        }
        const env = (name: string) => envJs.match(new RegExp(`${name}:\\s*"([^"]+)"`))?.[1] ?? "";
        const auth = createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), { auth: { persistSession: false } }).auth;
        // price alerts: also in memory; the real Discord webhook check and greeting run
        const chunks: Buffer[] = [];
        await collect(req, chunks);
        let body: unknown = null;
        try {
          body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : null;
        } catch {
          body = null;
        }
        const alerts = action.startsWith("alert");
        const handle = alerts ? (await import("./api/_lib/priceAlerts.js")).handleAlerts : market.handleMarket;
        const result = await handle(
          action,
          { method: req.method, query: Object.fromEntries(url.searchParams), token: (req.headers.authorization ?? "").replace(/^Bearer\s+/i, "") || null, body },
          {
            store: alerts ? await alertStore : store,
            actionsSecret: undefined,
            userFromToken: async (token: string) => {
              const { data } = await auth.getUser(token);
              return data?.user?.email_confirmed_at ? { id: data.user.id } : null;
            },
            premium: async () => DEV_PREMIUM,
            now: () => new Date()
          }
        );
        sendResult(res, result, req);
      });
    }
  };
}

/** The build writes env.js (the public address and key of the database) into the HTML: one request less that everything waits for. */
function inlineEnv(): Plugin {
  const tag = '<script src="/env.js"></script>';
  return {
    name: "inline-env",
    apply: "build",
    transformIndexHtml: async (html) => {
      const env = (await readFile(path.join(rootDir, "public/env.js"), "utf8")).replace(/^\uFEFF/, "").trim();
      if (!html.includes(tag) || /<\/script/i.test(env)) throw new Error("vite.config.ts: env.js cannot go into index.html");
      return html.replace(tag, () => `<script>${env}</script>`);
    }
  };
}

export default defineConfig({
  plugins: [react(), devApi(), guideLinks(), flipper(), dataVersions(), inlineEnv(), pageHeads()],
  build: {
    // a small font stays a file: written into the CSS our own rules (vercel.json, font-src) would block it
    assetsInlineLimit: (file: string) => (file.endsWith(".woff2") ? false : undefined),
    rollupOptions: { output: { manualChunks: chunks() } }
  },
  resolve: {
    alias: {
      "@shared": path.resolve(rootDir, "src/shared")
    }
  }
});
