// Which server region the visitors play on (api/stats.js, table region_visits): reading one count
// from the browser and the weekly report for the private Discord #📊-stats channel.
import { REGIONS, isRegionId } from "./regions.js";

/** { region, pick } from the browser's count, or null for anything else. */
export function readVisit(body) {
  if (!body || typeof body !== "object") return null;
  if (!isRegionId(body.region)) return null;
  return { region: body.region, pick: body.pick === true };
}

// crawlers and headless browsers (the same list as src/shared/errorReporter.ts)
export const isAutomated = (agent) => /HeadlessChrome|bot\b|crawl|spider|slurp|Lighthouse|Google-InspectionTool|PageSpeed/i.test(String(agent ?? ""));

const day = (date) => date.toISOString().slice(0, 10);
const addDays = (date, n) => new Date(date.getTime() + n * 864e5);

/**
 * The last full week (Monday to Sunday, UTC) before `now` and the week before it:
 * { from, to, previousFrom, previousTo } as "YYYY-MM-DD".
 */
export function reportWeeks(now) {
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const sinceMonday = (today.getUTCDay() + 6) % 7;
  const thisMonday = addDays(today, -sinceMonday);
  return {
    from: day(addDays(thisMonday, -7)),
    to: day(addDays(thisMonday, -1)),
    previousFrom: day(addDays(thisMonday, -14)),
    previousTo: day(addDays(thisMonday, -8))
  };
}

const number = (n) => n.toLocaleString("en-US");
const short = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

function change(now, before) {
  if (!before) return now ? "new" : "-";
  const percent = Math.round(((now - before) / before) * 100);
  return `${percent > 0 ? "+" : ""}${percent}%`;
}

/** The Discord message of the week: visits, share and new players per region, against the week before. */
export function weeklyReport(rows, now) {
  const weeks = reportWeeks(now);
  const sum = (region, from, to, field) =>
    rows.filter((r) => r.region === region && r.day >= from && r.day <= to).reduce((total, r) => total + (Number(r[field]) || 0), 0);
  const lines = REGIONS.map((r) => ({
    name: r.name,
    visits: sum(r.id, weeks.from, weeks.to, "visits"),
    picks: sum(r.id, weeks.from, weeks.to, "picks"),
    before: sum(r.id, weeks.previousFrom, weeks.previousTo, "visits")
  })).sort((a, b) => b.visits - a.visits);
  const total = lines.reduce((t, l) => ({ visits: t.visits + l.visits, picks: t.picks + l.picks, before: t.before + l.before }), { visits: 0, picks: 0, before: 0 });

  const row = (cells) => `${cells[0].padEnd(9)}${cells[1].padStart(8)}${cells[2].padStart(7)}${cells[3].padStart(6)}${cells[4].padStart(11)}`;
  const table = [
    row(["Server", "Visits", "Share", "New", "Last week"]),
    ...lines.map((l) => row([l.name, number(l.visits), total.visits ? `${Math.round((l.visits / total.visits) * 100)}%` : "-", number(l.picks), change(l.visits, l.before)])),
    row(["Total", number(total.visits), "", number(total.picks), change(total.visits, total.before)])
  ].join("\n");

  return {
    content: [
      `📊 **Players per server** · ${short(weeks.from)} – ${short(weeks.to)}`,
      "```",
      table,
      "```",
      "-# Visits: page loads of blackmarketreader.com, counted with the server picked in that browser (no bots, no tests). New: first-visit server choices. All days in Supabase: region_visits, region_stats_weekly."
    ].join("\n"),
    allowed_mentions: { parse: [] }
  };
}
