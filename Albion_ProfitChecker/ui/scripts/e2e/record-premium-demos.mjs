// Records the media of the /premium page and the landing's Premium block: for every feature a
// picture and a walk-through clip of the real tool (src/pages/PremiumPage.tsx, MEDIA), with a title
// over each step, the part it is about lit up, and for alerts and the guild report the real Discord
// message the site sends drawn at the end. Locally only, against `npx vite --port 5199`:
// - the premium tools get a made-up session (it never reaches Supabase: the calls that would check
//   it are answered here) and the live snapshot from the dev server's cache
//   (node_modules/.cache/bmr-market-eu.json: open /city-crafter once on the dev server to make it);
// - the guild clip uses the public guild pages (the real killboard through the dev server).
//   node scripts/e2e/record-premium-demos.mjs [key ...]      (keys: market enchant alerts guild craft city focus)
// GUILD_REGION=us / PICK=<n> when Albion's killboard for Europe is down or the top guild had no fights.
// writes public/picture/premium/<key>.webp and public/video/premium/<key>.mp4 + <key>.jpg (needs ffmpeg).
import { chromium } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { zvzReport } from "../../api/_lib/guildDiscord.js";
import { LIVE_LOCATIONS } from "../../api/_lib/marketLive.js";
import { alertMessage } from "../../api/_lib/priceAlerts.js";

const BASE = (process.env.E2E_BASE || "http://localhost:5199").replace(/\/$/, "");
const VP = { width: 1600, height: 900 };
const TMP = ".demo-rec";
const PICS = "public/picture/premium";
const CLIPS = "public/video/premium";

const row = JSON.parse(readFileSync("node_modules/.cache/bmr-market-eu.json", "utf8"));
const SNAP = JSON.stringify({ region: "eu", locations: LIVE_LOCATIONS, ...row });

const USER = {
  id: "00000000-0000-0000-0000-000000000001",
  email: "demo@example.com",
  aud: "authenticated",
  role: "authenticated",
  email_confirmed_at: "2026-01-01T00:00:00Z",
  app_metadata: {},
  user_metadata: { region: "eu" }
};
const exp = Math.floor(Date.now() / 1000) + 6 * 3600;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const SESSION = JSON.stringify({
  access_token: `${b64({ alg: "HS256" })}.${b64({ sub: USER.id, exp, role: "authenticated" })}.demo`,
  refresh_token: "demo",
  token_type: "bearer",
  expires_in: 6 * 3600,
  expires_at: exp,
  user: USER
});

const alert = (id, itemId, itemName, slug, side, price, fired) => ({
  id, region: "eu", itemId, itemName, path: `/prices/${slug}`, quality: 1, market: side === "above" ? "Black Market" : "ANY",
  side, price, armed: !fired, firedAt: fired ? new Date(Date.now() - 4 * 60000).toISOString() : null, firedPrice: fired
});
const ALERTS = [
  alert("a1", "T4_BAG", "Adept's Bag", "adepts-bag", "below", 2200, null),
  alert("a2", "T8_MAIN_RAPIER_MORGANA", "Elder's Bloodletter", "elders-bloodletter", "above", 1300000, 1310000),
  alert("a3", "T6_2H_BOW", "Master's Bow", "masters-bow", "below", 41000, null)
];

const CURSOR = () => {
  addEventListener(
    "mousemove",
    (e) => {
      let c = document.getElementById("demo-cursor");
      if (!c) {
        c = document.createElement("div");
        c.id = "demo-cursor";
        c.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24"><path d="M4 2l16 9.5-7 1.6-3.6 6.9z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>';
        Object.assign(c.style, { position: "fixed", left: "0", top: "0", zIndex: "2147483647", pointerEvents: "none", filter: "drop-shadow(0 2px 3px rgba(0,0,0,.5))" });
        document.documentElement.appendChild(c);
      }
      c.style.transform = `translate(${e.clientX - 4}px,${e.clientY - 2}px)`;
    },
    true
  );
};

/** A browser context, signed in (made up) with premium and the cached live snapshot; `guest`: signed out. */
async function premiumContext(browser, { video = false, guest = false } = {}) {
  const ctx = await browser.newContext({ viewport: VP, ...(video ? { recordVideo: { dir: TMP, size: VP } } : {}) });
  await ctx.addInitScript((session) => {
    localStorage.setItem("region", "eu");
    localStorage.setItem("factionChosenV1", "1");
    localStorage.setItem("bmr-premium-preview", "1");
    localStorage.setItem("gd-welcome-v1", "1");
    if (session) localStorage.setItem("sb-wmfnwvedrhvqeodzzhkm-auth-token", session);
  }, guest ? null : SESSION);
  await ctx.addInitScript(CURSOR);
  const json = (body) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  await ctx.route("**/auth/v1/user*", (r) => r.fulfill(json(USER)));
  await ctx.route("**/rest/v1/**", (r) => r.fulfill(json([])));
  await ctx.route("**/api/market/live*", (r) => r.fulfill({ status: 200, contentType: "application/json", body: SNAP }));
  await ctx.route("**/api/billing/status*", (r) => r.fulfill(json({ premium: true, status: "active", renewsAt: null, endsAt: null, manage: false, open: true })));
  await ctx.route(/\/api\/market\/alert/, (r) => r.fulfill(json({ alerts: ALERTS, hook: { name: "price-alerts" }, limit: 25 })));
  return ctx;
}

let mx = 800;
let my = 450;
async function glide(p, locator, { click = true } = {}) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  const x = box.x + Math.min(box.width / 2, 60);
  const y = box.y + box.height / 2;
  await p.mouse.move(x, y, { steps: 26 });
  mx = x;
  my = y;
  await p.waitForTimeout(250);
  if (click) await p.mouse.click(x, y);
}
async function scrollBy(p, dy, ms = 1200) {
  await p.evaluate(
    ([dy, ms]) =>
      new Promise((done) => {
        const start = scrollY;
        const t0 = performance.now();
        const step = (t) => {
          const k = Math.min(1, (t - t0) / ms);
          scrollTo(0, start + dy * (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2));
          k < 1 ? requestAnimationFrame(step) : done();
        };
        requestAnimationFrame(step);
      }),
    [dy, ms]
  );
}
const bringUp = (p, locator, offset = 90) =>
  locator.evaluate((el, offset) => scrollTo({ top: el.getBoundingClientRect().top + scrollY - offset, behavior: "instant" }), offset);

/**
 * The clip's titles: a line at the bottom that says what the viewer sees (drawn into the page while
 * recording, never part of the site).
 */
async function caption(p, title, sub = "") {
  await p.evaluate(
    ([title, sub]) => {
      let el = document.getElementById("demo-cap");
      if (!el) {
        el = document.createElement("div");
        el.id = "demo-cap";
        Object.assign(el.style, {
          position: "fixed",
          left: "50%",
          bottom: "34px",
          zIndex: "2147483646",
          display: "grid",
          gap: "4px",
          justifyItems: "center",
          padding: "14px 26px 15px",
          borderRadius: "16px",
          border: "1px solid rgba(224,178,82,.6)",
          background: "rgba(8,8,10,.9)",
          boxShadow: "0 18px 50px rgba(0,0,0,.6), 0 0 40px rgba(224,178,82,.18)",
          backdropFilter: "blur(6px)",
          fontFamily: "'Space Grotesk', system-ui, sans-serif",
          textAlign: "center",
          pointerEvents: "none",
          opacity: "0",
          transform: "translate(-50%, 12px)",
          transition: "opacity 260ms ease, transform 260ms ease",
          maxWidth: "980px"
        });
        document.documentElement.appendChild(el);
      }
      el.style.opacity = "0";
      el.style.transform = "translate(-50%, 12px)";
      setTimeout(() => {
        el.innerHTML =
          `<b style="font-size:27px;font-weight:800;letter-spacing:-.01em;background:linear-gradient(100deg,#d9a441,#fff3cf 45%,#e9bd5c);-webkit-background-clip:text;background-clip:text;color:transparent">${title}</b>` +
          (sub ? `<span style="font-size:16px;color:rgba(246,241,228,.78)">${sub}</span>` : "");
        el.style.opacity = "1";
        el.style.transform = "translate(-50%, 0)";
      }, 280);
    },
    [title, sub]
  );
  await p.waitForTimeout(350);
}

/** A gold ring around what the clip is talking about, for `ms`. */
async function ring(p, locator, ms = 2200) {
  await locator.evaluate((el, ms) => {
    const r = el.getBoundingClientRect();
    const box = document.createElement("div");
    Object.assign(box.style, {
      position: "fixed",
      left: `${r.left - 8}px`,
      top: `${r.top - 8}px`,
      width: `${r.width + 16}px`,
      height: `${r.height + 16}px`,
      border: "2px solid #f2cd78",
      borderRadius: "16px",
      boxShadow: "0 0 0 9999px rgba(0,0,0,.38), 0 0 34px rgba(242,205,120,.55)",
      zIndex: "2147483645",
      pointerEvents: "none",
      opacity: "0",
      transition: "opacity 300ms ease"
    });
    document.documentElement.appendChild(box);
    requestAnimationFrame(() => (box.style.opacity = "1"));
    setTimeout(() => (box.style.opacity = "0"), ms - 300);
    setTimeout(() => box.remove(), ms);
  }, ms);
}

/**
 * A Discord message with one embed, drawn over the page the way Discord shows it (the real message
 * the site sends: zvzReport, alertMessage), sliding in from the right.
 */
async function showEmbed(p, embed, { width = 560 } = {}) {
  await p.evaluate(
    ([embed, width]) => {
      const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const when = (unix) =>
        new Date(unix * 1000).toLocaleString("en-GB", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
      const inline = (s) =>
        s
          .replace(/&lt;t:(\d+):\w&gt;/g, (_, t) => when(Number(t)))
          .replace(/\*\*(.+?)\*\*/g, '<b style="color:#f2f3f5">$1</b>')
          .replace(/\[(.+?)\]\((.+?)\)/g, '<span style="color:#00a8fc">$1</span>');
      const md = (text) => {
        const out = [];
        const parts = esc(text).split("```");
        parts.forEach((part, i) => {
          if (i % 2) {
            out.push(`<pre style="margin:4px 0;padding:8px;border-radius:4px;background:#2b2d31;border:1px solid #1e1f22;font:12.5px/1.35 Consolas,monospace;color:#dbdee1;white-space:pre">${part.replace(/^\n|\n$/g, "")}</pre>`);
            return;
          }
          for (const line of part.split("\n")) {
            if (!line) continue;
            if (line.startsWith("# ")) out.push(`<div style="font-size:26px;font-weight:800;color:#f2f3f5;line-height:1.2">${inline(line.slice(2))}</div>`);
            else if (line.startsWith("### ")) out.push(`<div style="font-size:17px;font-weight:700;color:#f2f3f5">${inline(line.slice(4))}</div>`);
            else if (line.startsWith("-# ")) out.push(`<div style="font-size:12px;color:#949ba4">${inline(line.slice(3))}</div>`);
            else out.push(`<div>${inline(line)}</div>`);
          }
        });
        return out.join("");
      };
      const color = `#${(embed.color ?? 0xe0b252).toString(16).padStart(6, "0")}`;
      const fields = [];
      let row = [];
      const flush = () => {
        if (row.length) fields.push(`<div style="display:grid;grid-template-columns:repeat(${row.length},minmax(0,1fr));gap:10px">${row.join("")}</div>`);
        row = [];
      };
      for (const f of embed.fields ?? []) {
        const cell = `<div style="min-width:0"><div style="font-size:13px;font-weight:700;color:#f2f3f5;margin-bottom:2px">${esc(f.name.trim() ? f.name : "")}</div><div style="font-size:13.5px;line-height:1.4">${md(f.value)}</div></div>`;
        if (f.inline) {
          row.push(cell);
          if (row.length === 3) flush();
        } else {
          flush();
          fields.push(cell);
        }
      }
      flush();
      const dim = document.createElement("div");
      Object.assign(dim.style, { position: "fixed", inset: "0", background: "rgba(0,0,0,.55)", zIndex: "2147483644", opacity: "0", transition: "opacity 400ms ease" });
      const box = document.createElement("div");
      Object.assign(box.style, {
        position: "fixed",
        top: "calc(50% - 50px)",
        left: "50%",
        width: `${width + 80}px`,
        zIndex: "2147483645",
        padding: "16px 18px",
        borderRadius: "10px",
        background: "#313338",
        boxShadow: "0 30px 80px rgba(0,0,0,.7)",
        fontFamily: "'Segoe UI',system-ui,sans-serif",
        fontStyle: "normal",
        color: "#dbdee1",
        display: "flex",
        gap: "14px",
        transform: "translate(60%, -50%)",
        opacity: "0",
        transition: "transform 520ms cubic-bezier(.2,.9,.3,1.1), opacity 400ms ease"
      });
      box.innerHTML =
        `<img src="/apple-touch-icon.png" width="40" height="40" style="border-radius:50%;flex:none">` +
        `<div style="min-width:0;flex:1;display:grid;gap:6px">` +
        `<span style="font-size:15px"><b style="color:#f2f3f5">Blackmarket Reader</b> <i style="font-style:normal;font-size:10px;font-weight:700;background:#5865f2;color:#fff;border-radius:3px;padding:1px 4px;vertical-align:2px">APP</i> <small style="color:#949ba4;font-size:12px">Today at ${new Date().toTimeString().slice(0, 5)}</small></span>` +
        `<div style="position:relative;display:grid;gap:8px;padding:10px 14px 14px;border-radius:4px;background:#2b2d31;border-left:4px solid ${color};font-size:14px;line-height:1.38">` +
        (embed.thumbnail ? `<img src="${embed.thumbnail.url}" width="72" height="72" style="position:absolute;right:12px;top:12px;border-radius:4px">` : "") +
        (embed.author ? `<div style="display:flex;align-items:center;gap:8px;font-size:13px;font-weight:600;color:#f2f3f5"><img src="/apple-touch-icon.png" width="22" height="22" style="border-radius:50%">${esc(embed.author.name)}</div>` : "") +
        (embed.title ? `<div style="font-size:16px;font-weight:700;color:#00a8fc;padding-right:80px">${esc(embed.title)}</div>` : "") +
        (embed.description ? `<div style="padding-right:80px">${md(embed.description)}</div>` : "") +
        fields.join("") +
        (embed.image ? `<img src="${embed.image.url.replace(/^https:\/\/blackmarketreader\.com/, "")}" style="width:100%;aspect-ratio:4/1;object-fit:cover;border-radius:4px;margin-top:4px">` : "") +
        (embed.footer ? `<div style="display:flex;align-items:center;gap:6px;font-size:12px;color:#949ba4"><img src="/apple-touch-icon.png" width="18" height="18" style="border-radius:50%">${esc(embed.footer.text)}</div>` : "") +
        `</div></div>`;
      document.documentElement.append(dim, box);
      // a tall report is shrunk to fit the frame above the title line
      const fit = Math.min(1, (innerHeight - 160) / box.offsetHeight);
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          dim.style.opacity = "1";
          box.style.opacity = "1";
          box.style.transform = `translate(-50%, -50%) scale(${fit})`;
        })
      );
    },
    [embed, width]
  );
}

/** Hides what is not the tool (the Discord tile, a guide card) for a clean frame. */
const tidy = (p) => p.addStyleTag({ content: ".rk-community-tile{display:none!important}" });

const button = (p, name) => p.getByRole("button", { name, exact: true }).first();

/** The battle with the most players in the list (the clip opens that report). */
async function biggestFight(p) {
  const rows = await p.locator(".gd-row-link").allInnerTexts();
  const players = rows.map((text) => Number(/(\d+) players/.exec(text)?.[1] ?? 0));
  return p.locator(".gd-row-link").nth(players.indexOf(Math.max(...players)));
}

/** Waits for a battle report; a big fight can time out at Albion's killboard at first: try again. */
async function reportReady(p) {
  for (let i = 0; i < 5; i++) {
    if (await p.getByText("Who fought", { exact: true }).first().waitFor({ timeout: 30000 }).then(() => true, () => false)) return;
    const again = p.getByRole("button", { name: "Try again" });
    if (await again.count()) await again.click();
  }
  throw new Error("the battle report did not load");
}

/**
 * Each feature: where it opens, what must be there before the clip starts, then what the clip shows:
 * about 25 seconds that walk through what the tool does, with a title for each step.
 */
const SCENES = {
  async market(p) {
    await p.goto(`${BASE}/city-flipper`, { waitUntil: "domcontentloaded" });
    await p.locator(".cc-item").first().waitFor({ timeout: 60000 });
    await tidy(p);
    await p.waitForTimeout(2200);
    return async () => {
      await caption(p, "Every flip in all 8 markets", "Every item, every city and the Black Market · live every 30 minutes");
      await p.waitForTimeout(1200);
      await ring(p, p.locator(".cf-hero-main").first(), 2600);
      await caption(p, "What the market pays today", "All flips added up, after tax and fees");
      await p.waitForTimeout(2600);
      await caption(p, "Start where you stand", "Each city with what its flips earn a day");
      for (const i of [1, 2, 3]) {
        await glide(p, p.locator(".cf-city").nth(i), { click: false });
        await p.waitForTimeout(450);
      }
      await glide(p, p.locator(".cf-city").nth(4));
      await p.waitForTimeout(1600);
      await bringUp(p, p.locator(".cc-results"), 80);
      await p.waitForTimeout(500);
      await caption(p, "Buy here, sell there", "Route, both prices with their age, profit after tax");
      await ring(p, p.locator(".cc-item").first(), 2400);
      await p.waitForTimeout(2400);
      await caption(p, "Sort by what really sells", "Profit, profit % or sold per day");
      await glide(p, button(p, "Sold / day"));
      await p.waitForTimeout(1500);
      await glide(p, button(p, "Profit"));
      await p.waitForTimeout(1300);
      await caption(p, "Open a flip", "The trip step by step and every market's price");
      await glide(p, p.locator(".cc-item button.cc-row").first());
      await p.waitForTimeout(2600);
      await scrollBy(p, 380, 1400);
      await p.waitForTimeout(1600);
    };
  },
  async enchant(p) {
    await p.goto(`${BASE}/enchant-flipper`, { waitUntil: "domcontentloaded" });
    await p.locator(".cc-item").first().waitFor({ timeout: 60000 });
    await tidy(p);
    await p.waitForTimeout(2200);
    return async () => {
      await caption(p, "Climb the ladder", "Buy at .0, put runes, souls or relics in, sell it higher");
      await p.waitForTimeout(1400);
      await ring(p, p.locator(".ef-ladder").first(), 2600);
      await caption(p, "Every step priced", "The item at each level and what enchanting it costs");
      await p.waitForTimeout(2600);
      await caption(p, "Pick a flip, the ladder follows");
      await glide(p, p.locator(".cc-item button.cc-row").nth(1));
      await p.waitForTimeout(1700);
      await glide(p, p.locator(".cc-item button.cc-row").nth(3));
      await p.waitForTimeout(1700);
      await caption(p, "Runes, souls, relics", "Bought where they are cheapest, the count for each step");
      await glide(p, p.locator(".ef-join.is-in").first(), { click: false });
      await p.waitForTimeout(2400);
      await caption(p, "The profit, before you pay a thing", "Per item, and per day from what the city sells");
      await ring(p, p.locator(".ef-result").first(), 2400);
      await p.waitForTimeout(2400);
      await caption(p, "Sorted your way", "Silver a day, profit or profit %");
      await glide(p, button(p, "Profit %"));
      await p.waitForTimeout(1500);
      await glide(p, button(p, "Silver / day"));
      await p.waitForTimeout(1400);
      await scrollBy(p, 420, 1400);
      await p.waitForTimeout(1500);
    };
  },
  async alerts(p) {
    await p.goto(`${BASE}/prices/adepts-bag`, { waitUntil: "domcontentloaded" });
    await p.locator(".pa-panel form").first().waitFor({ timeout: 60000 });
    await tidy(p);
    await p.waitForTimeout(1500);
    return async () => {
      await caption(p, "Every item, every market", "Prices, sales and history of any item · free");
      await p.waitForTimeout(2200);
      const panel = p.locator(".pa-panel").first();
      await scrollBy(p, await panel.evaluate((el) => el.getBoundingClientRect().top - 70), 1400);
      await caption(p, "Premium: name your price", "Any item, tier, enchant and quality · buy or sell");
      await ring(p, p.locator(".pa-panel form").first(), 2200);
      await p.waitForTimeout(2000);
      const input = p.locator(".pa-panel form input").first();
      await glide(p, input);
      await input.fill("");
      await input.pressSequentially("2100", { delay: 160 });
      await p.waitForTimeout(600);
      await caption(p, "Save it and go play", "Checked with every live snapshot, every 30 minutes");
      await glide(p, p.locator(".pa-panel button[type='submit']").first());
      await p.waitForTimeout(1600);
      await ring(p, p.locator(".pa-list").first(), 2200);
      await caption(p, "All your alerts in one place", "Up to 25, armed again when the price moves back");
      await p.waitForTimeout(2400);
      await caption(p, "Discord pings you the moment it hits", "In your own channel, with the market and the price");
      const ping = alertMessage(
        { item_id: "T4_BAG", item_name: "Adept's Bag", path: "/prices/adepts-bag", quality: 1, region: "eu", market: "ANY", side: "below", price: 2100 },
        { price: 2098, market: "Martlock", at: Date.now() - 3 * 60000 }
      );
      await showEmbed(p, ping.embeds[0], { width: 470 });
      await p.waitForTimeout(4200);
    };
  },
  async guild(p) {
    const region = process.env.GUILD_REGION || "eu";
    const top = await (await fetch(`${BASE}/api/guild/top?region=${region}&range=week`)).json();
    const slug = top.guilds[Number(process.env.PICK || 0)].slug;
    await p.goto(`${BASE}/guild/${region}/${slug}/battles`, { waitUntil: "domcontentloaded" });
    await p.locator(".gd-row-link").first().waitFor({ timeout: 60000 });
    await tidy(p);
    await p.waitForTimeout(1500);
    const guild = { ...top.guilds[Number(process.env.PICK || 0)], region };
    return async () => {
      await caption(p, "Every big fight of your guild", "Straight from Albion's killboard");
      await p.waitForTimeout(1600);
      const answer = p.waitForResponse((r) => r.url().includes("/api/guild/battle?") && r.ok(), { timeout: 120000 });
      await glide(p, await biggestFight(p));
      await reportReady(p);
      const battle = await (await answer).json();
      await p.waitForTimeout(800);
      await caption(p, "The ZvZ report", "Who won, kills and deaths, fame");
      await p.waitForTimeout(2400);
      await scrollBy(p, 520, 1600);
      await caption(p, "Best players, every player", "Kills, damage, heals, item power");
      await p.waitForTimeout(2400);
      await scrollBy(p, 520, 1600);
      await p.waitForTimeout(1400);
      await caption(p, "Guild Pro: the report in your Discord", "After every big fight · MVP, regear, the enemy · this fight's real report");
      await showEmbed(p, zvzReport(guild, battle).embeds[0]);
      await p.waitForTimeout(5200);
    };
  },
  async craft(p) {
    // a craft that sells every day (bags), so the clip shows profit
    await p.goto(`${BASE}/crafting-calculator?item=BAG&tier=4&enchant=2`, { waitUntil: "domcontentloaded" });
    await p.locator(".lv-switch").first().waitFor({ timeout: 60000 });
    await tidy(p);
    await p.waitForTimeout(2500);
    /** Opens a calculator and turns live prices on. */
    const visit = async (path, title, sub) => {
      await p.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded" });
      await p.locator(".lv-switch").first().waitFor({ timeout: 60000 });
      await tidy(p);
      await p.waitForTimeout(900);
      await caption(p, title, sub);
      await glide(p, p.locator(".lv-seg button").nth(2));
      await ring(p, p.locator(".lv-switch").first(), 1800);
      await p.waitForTimeout(2200);
    };
    return async () => {
      await caption(p, "Live prices in every calculator", "Daily averages are yesterday · live is the last 30 minutes");
      await p.waitForTimeout(1400);
      await ring(p, p.locator(".lv-switch").first(), 2200);
      await p.waitForTimeout(1600);
      const modes = p.locator(".lv-seg button");
      await caption(p, "Live", "Every price from the market's last snapshot");
      await glide(p, modes.nth(1));
      await p.waitForTimeout(2000);
      await caption(p, "Live + fill", "Live where there is a price, the daily average where not");
      await glide(p, modes.nth(2));
      await p.waitForTimeout(2000);
      await caption(p, "Every price marked", "Green dot: live · no dot: daily");
      await glide(p, p.locator(".lv-switch").first(), { click: false });
      await p.waitForTimeout(1800);
      await visit("/bm-crafter", "BM Crafter, live", "Black Market buy orders from the last 30 minutes");
      await visit("/refining-calculator", "Refining, live", "Raw and refined prices right now");
      await visit("/food-potion-crafter", "Food & Potion, live", "All four calculators, one switch");
    };
  },
  async city(p) {
    await p.goto(`${BASE}/city-crafter`, { waitUntil: "domcontentloaded" });
    await p.locator(".cc-item").first().waitFor({ timeout: 60000 });
    await tidy(p);
    await p.waitForTimeout(2000);
    return async () => {
      await caption(p, "Craft where you sell", "No transport, nothing to lose on the road");
      await p.waitForTimeout(1400);
      await caption(p, "Every city, ranked", "The taller the gold, the more its crafts earn a day");
      for (const i of [1, 2, 5]) {
        await glide(p, p.locator(".ccb").nth(i), { click: false });
        await p.waitForTimeout(500);
      }
      await glide(p, p.locator(".ccb").nth(6));
      await p.waitForTimeout(1600);
      await caption(p, "Your settings", "Focus, journals, buy orders, instant sell");
      await bringUp(p, p.locator(".cc-filters").first(), 80);
      await p.waitForTimeout(500);
      await glide(p, button(p, "Focus"));
      await p.waitForTimeout(1500);
      await bringUp(p, p.locator(".cc-results"), 80);
      await p.waitForTimeout(500);
      await caption(p, "Every craft priced", "Cost, sell price, profit and what sells a day");
      await ring(p, p.locator(".cc-item").first(), 2200);
      await p.waitForTimeout(2200);
      await caption(p, "Open it: the shopping list", "Every material, where it is cheapest, how many");
      await glide(p, p.locator(".cc-item button.cc-row").first());
      await p.waitForTimeout(3000);
      await scrollBy(p, 300, 1200);
      await p.waitForTimeout(1600);
    };
  },
  async focus(p) {
    await p.goto(`${BASE}/focus-planner`, { waitUntil: "domcontentloaded" });
    await p.locator(".fp-hero").first().waitFor({ timeout: 60000 });
    await tidy(p);
    await p.waitForTimeout(1500);
    return async () => {
      await caption(p, "Type your focus", "Get the day's plan: what to craft, where, how many");
      await p.waitForTimeout(1200);
      const focus = p.locator(".fp-focus input").first();
      await glide(p, focus);
      await focus.fill("");
      await focus.pressSequentially("30000", { delay: 160 });
      await p.waitForTimeout(900);
      await ring(p, p.locator(".fp-hero").first(), 2600);
      await caption(p, "Silver from today's focus", "Every craft ranked by silver per focus point");
      await p.waitForTimeout(2600);
      await bringUp(p, p.locator(".cc-results").first(), 80);
      await p.waitForTimeout(500);
      await caption(p, "Today's plan", "Never more than the city sells a day");
      await ring(p, p.locator(".cc-results").first(), 2400);
      await p.waitForTimeout(2400);
      await caption(p, "Open a craft", "Materials, focus cost and profit, with your specs");
      await glide(p, p.locator(".cc-item button.cc-row").first());
      await p.waitForTimeout(2600);
      await scrollBy(p, 420, 1400);
      await p.waitForTimeout(1600);
    };
  }
};

const ffmpeg = (...args) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...args], { stdio: "inherit" });

async function record(browser, key) {
  // the picture: the tool as it opens (the guild: its biggest fight)
  const guest = key === "guild";
  const still = await premiumContext(browser, { guest });
  const sp = await still.newPage();
  await SCENES[key](sp);
  if (key === "guild") {
    await (await biggestFight(sp)).click();
    await reportReady(sp);
    await sp.waitForTimeout(1500);
  }
  const png = path.join(TMP, `${key}.png`);
  await sp.screenshot({ path: png });
  // full size: the page shows it zoomed
  ffmpeg("-i", png, "-c:v", "libwebp", "-quality", "80", path.join(PICS, `${key}.webp`));
  await still.close();

  // the clip: from the moment the tool is ready
  const ctx = await premiumContext(browser, { video: true, guest });
  const t0 = Date.now();
  const p = await ctx.newPage();
  const run = await SCENES[key](p);
  await p.mouse.move(mx, my);
  const start = (Date.now() - t0) / 1000;
  await run();
  const video = p.video();
  await ctx.close();
  const webm = await video.path();
  const mp4 = path.join(CLIPS, `${key}.mp4`);
  ffmpeg("-ss", start.toFixed(2), "-i", webm, "-an", "-r", "30", "-vf", "scale=1280:-2", "-c:v", "libx264", "-profile:v", "high", "-preset", "slow", "-crf", "30", "-pix_fmt", "yuv420p", "-movflags", "+faststart", mp4);
  ffmpeg("-ss", "0.5", "-i", mp4, "-frames:v", "1", "-q:v", "5", path.join(CLIPS, `${key}.jpg`));
  rmSync(webm, { force: true });
  console.log(`${key}: done (clip from ${start.toFixed(1)} s)`);
}

mkdirSync(TMP, { recursive: true });
mkdirSync(PICS, { recursive: true });
mkdirSync(CLIPS, { recursive: true });
const keys = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SCENES);
const browser = await chromium.launch();
for (const key of keys) {
  try {
    await record(browser, key);
  } catch (err) {
    console.error(`${key}: failed:`, err instanceof Error ? err.message.split("\n")[0] : err);
  }
}
await browser.close();
