// Which server region the visitors play on (table region_visits, migration 20261221120000).
//   POST /api/stats                {region, pick}: one page load of the live site (src/shared/region/regionStats.ts);
//                                  pick: true for a first-visit region choice. Only counts, nothing about the visitor.
//                                  Once a week a browser adds {look, own}: light, dark or city (table look_weeks,
//                                  migration 20270101120000; without the table the looks are just not counted).
//   GET  /api/stats/weekly         Vercel Cron, Monday: last week's numbers to the private Discord #📊-stats
//                                  channel (tools/discord/statschannel.mjs). ?dry=1 answers the message instead.
// Env: SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY, DISCORD_BOT_TOKEN, CRON_SECRET.
// The origin check and the per-address limit keep other sites and simple scripts out; a script that
// fakes the headers can still add counts (it learns nothing), and a Vercel firewall rule would stop it.
import { liveGuildStore } from "./_lib/guildStore.js";
import { clientAddress, createRateLimiter } from "./_lib/rateLimit.js";
import { isAutomated, readVisit, reportWeeks, weeklyReport } from "./_lib/regionStats.js";

const SITE = "https://blackmarketreader.com";
const STATS_CHANNEL = "1584293071045267547";
// a visitor loads a few pages a minute at most
const limiter = createRateLimiter({ limit: 30, windowMs: 10 * 60e3 });

function fromSite(req) {
  const origin = req.headers.origin;
  if (origin) return origin === SITE;
  return String(req.headers.referer ?? "").startsWith(`${SITE}/`);
}

function readJson(body) {
  if (Buffer.isBuffer(body)) body = body.toString("utf8");
  if (typeof body !== "string") return body ?? null;
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

async function count(req, res) {
  if (req.method !== "POST") return res.status(405).send("Method not allowed");
  if (!fromSite(req)) return res.status(403).send("Forbidden");
  const visit = readVisit(readJson(req.body));
  if (!visit) return res.status(400).send("Bad request");
  // bots and too many counts from one address are dropped without telling them
  if (isAutomated(req.headers["user-agent"]) || !limiter.take(clientAddress(req))) return res.status(204).end();
  const live = liveGuildStore();
  if (!live) return res.status(204).end();
  const { error } = await live.db.rpc("count_region_visit", { p_region: visit.region, p_pick: visit.pick });
  if (error) {
    console.error("region count failed:", error.message);
    return res.status(500).send("Not counted");
  }
  if (visit.look) {
    const counted = await live.db.rpc("count_look", { p_look: visit.look, p_own: visit.own });
    // PGRST202: the migration has not run yet
    if (counted.error && counted.error.code !== "PGRST202") console.error("look count failed:", counted.error.message);
  }
  return res.status(204).end();
}

async function weekly(req, res) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) return res.status(401).send("Unauthorized");
  const live = liveGuildStore();
  if (!live) return res.status(503).send("No database");
  const now = new Date();
  const weeks = reportWeeks(now);
  const { data, error } = await live.db.from("region_visits").select("day, region, visits, picks").gte("day", weeks.previousFrom).lte("day", weeks.to);
  if (error) return res.status(500).send(`Database: ${error.message}`);
  const looks = await live.db.from("look_weeks").select("week, look, people, own").gte("week", weeks.from).lte("week", weeks.to);
  const message = weeklyReport(data ?? [], now, looks.error ? [] : (looks.data ?? []));
  if (req.query?.dry === "1") return res.status(200).json(message);

  const discord = await fetch(`https://discord.com/api/v10/channels/${STATS_CHANNEL}/messages`, {
    method: "POST",
    headers: { Authorization: `Bot ${process.env.DISCORD_BOT_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(message),
    signal: AbortSignal.timeout(10_000)
  });
  if (!discord.ok) return res.status(502).send(`Discord answered ${discord.status}`);
  return res.status(200).json({ posted: true, ...weeks });
}

export default async function handler(req, res) {
  return String(req.query?.action ?? "") === "weekly" ? weekly(req, res) : count(req, res);
}
