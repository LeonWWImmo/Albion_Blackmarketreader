// /api/islands/<action> (vercel.json rewrites it to /api/islands?action=<action>): the Islands
// tool's server, see api/_lib/islandsApi.js.
import { createHash } from "node:crypto";
import { getIslandPrices, sendResult } from "./_lib/aodp.js";
import { getEvent } from "./_lib/gameinfo.js";
import { userFromToken } from "./_lib/guildStore.js";
import { handleIslands } from "./_lib/islandsApi.js";
import { liveIslandsStore } from "./_lib/islandsStore.js";
import { loadItemList } from "./_lib/itemList.js";
import { loadValues } from "./_lib/itemValue.js";
import { clientAddress, createRateLimiter } from "./_lib/rateLimit.js";

const limiter = createRateLimiter({ limit: 90, windowMs: 60_000 });
const writeLimiter = createRateLimiter({ limit: 60, windowMs: 60_000 });
/** Signs kills read from the killboard; made from a key only the server has. */
const secret = createHash("sha256").update(`islands:${process.env.SUPABASE_SERVICE_ROLE_KEY ?? ""}`).digest("hex");

function readBody(raw) {
  const text = Buffer.isBuffer(raw) ? raw.toString("utf8") : raw;
  if (typeof text !== "string") return raw ?? null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export default async function handler(req, res) {
  const live = liveIslandsStore();
  const { action, ...query } = req.query ?? {};
  const result = await handleIslands(
    String(action ?? ""),
    { method: req.method, query, body: readBody(req.body), token: String(req.headers.authorization ?? "").replace(/^Bearer\s+/i, "") || null, client: clientAddress(req) },
    {
      store: live?.store ?? null,
      userFromToken: (token) => userFromToken(live.db, token),
      now: () => new Date(),
      secret,
      prices: async (region) => (await getIslandPrices(region)).body.prices ?? null,
      killOf: getEvent,
      values: loadValues,
      itemList: loadItemList,
      limiter,
      writeLimiter
    }
  );
  sendResult(res, result, req);
}
