// What the demo recorders share (record-premium-demos.mjs, record-guide-demos.mjs): a drawn cursor,
// browser contexts (a guest, or a made-up premium session with the cached live snapshot), the moves
// (glide, scroll), the clip's titles and gold rings, a Discord message drawn over the page, and the
// ffmpeg steps. Locally only, against `npx vite --port 5199`.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { LIVE_LOCATIONS } from "../../api/_lib/marketLive.js";

export const BASE = (process.env.E2E_BASE || "http://localhost:5199").replace(/\/$/, "");
export const VP = { width: 1600, height: 900 };
export const TMP = ".demo-rec";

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

/** The live snapshot from the dev server's cache (open /city-crafter once on the dev server to make it). */
let snap = null;
const SNAP = () => {
  if (!snap) {
    const row = JSON.parse(readFileSync("node_modules/.cache/bmr-market-eu.json", "utf8"));
    snap = JSON.stringify({ region: "eu", locations: LIVE_LOCATIONS, ...row });
  }
  return snap;
};

const CURSOR = () => {
  const style = document.createElement("style");
  style.textContent = `
    .demo-ring{position:fixed;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;z-index:2147483646;pointer-events:none;
      border:2px solid rgba(245,196,81,.9);animation:demo-ring .5s ease-out forwards}
    @keyframes demo-ring{from{transform:scale(.3);opacity:1}to{transform:scale(1.4);opacity:0}}`;
  const ensure = () => {
    let c = document.getElementById("demo-cursor");
    if (!c) {
      if (!style.isConnected) document.documentElement.appendChild(style);
      c = document.createElement("div");
      c.id = "demo-cursor";
      c.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24"><path d="M4 2l16 9.5-7 1.6-3.6 6.9z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>';
      Object.assign(c.style, { position: "fixed", left: "0", top: "0", zIndex: "2147483647", pointerEvents: "none", filter: "drop-shadow(0 2px 3px rgba(0,0,0,.5))" });
      document.documentElement.appendChild(c);
    }
    return c;
  };
  addEventListener("mousemove", (e) => (ensure().style.transform = `translate(${e.clientX - 4}px,${e.clientY - 2}px)`), true);
  // a click shows as a ring, so the viewer sees what was pressed
  addEventListener(
    "mousedown",
    (e) => {
      ensure();
      const r = document.createElement("div");
      r.className = "demo-ring";
      r.style.left = `${e.clientX}px`;
      r.style.top = `${e.clientY}px`;
      document.documentElement.appendChild(r);
      setTimeout(() => r.remove(), 600);
    },
    true
  );
};

const json = (body) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });

/**
 * A browser context with the drawn cursor and EU picked. `premium`: signed in (made up, it never
 * reaches Supabase: the calls that would check it are answered here) with premium and the cached live
 * snapshot; otherwise a guest who sees the site as it is.
 */
export async function demoContext(browser, { video = false, premium = false } = {}) {
  const ctx = await browser.newContext({ viewport: VP, ...(video ? { recordVideo: { dir: TMP, size: VP } } : {}) });
  await ctx.addInitScript(
    ([session, premium]) => {
      localStorage.setItem("region", "eu");
      localStorage.setItem("factionChosenV1", "1");
      localStorage.setItem("gd-welcome-v1", "1");
      if (premium) localStorage.setItem("bmr-premium-preview", "1");
      if (session) localStorage.setItem("sb-wmfnwvedrhvqeodzzhkm-auth-token", session);
    },
    [premium ? SESSION : null, premium]
  );
  await ctx.addInitScript(CURSOR);
  await ctx.route(/googletagmanager|googlesyndication|vercel-scripts|vitals|doubleclick/, (r) => r.abort());
  if (premium) {
    await ctx.route("**/auth/v1/user*", (r) => r.fulfill(json(USER)));
    await ctx.route("**/rest/v1/**", (r) => r.fulfill(json([])));
    await ctx.route("**/api/market/live*", (r) => r.fulfill({ status: 200, contentType: "application/json", body: SNAP() }));
    await ctx.route("**/api/billing/status*", (r) => r.fulfill(json({ premium: true, status: "active", renewsAt: null, endsAt: null, manage: false, open: true })));
    await ctx.route(/\/api\/market\/alert/, (r) => r.fulfill(json({ alerts: ALERTS, hook: { name: "price-alerts" }, limit: 25 })));
  }
  return ctx;
}

let mx = 800;
let my = 450;
/** Moves the cursor to `locator` (scrolled into view) and clicks it, unless `click: false`. */
export async function glide(p, locator, { click = true, fx } = {}) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  const x = box.x + (fx === undefined ? Math.min(box.width / 2, 60) : box.width * fx);
  const y = box.y + box.height / 2;
  await p.mouse.move(x, y, { steps: 26 });
  mx = x;
  my = y;
  await p.waitForTimeout(250);
  if (click) await p.mouse.click(x, y);
}
/** Puts the drawn cursor back where the last glide left it (a new page starts without one). */
export const park = (p) => p.mouse.move(mx, my);

/** Types `text` into an input like a person, after clearing it. */
export async function typeInto(p, locator, text, delay = 150) {
  await glide(p, locator);
  await locator.fill("");
  await locator.pressSequentially(text, { delay });
}

export async function scrollBy(p, dy, ms = 1200) {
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
/** Scrolls smoothly until `locator` is `offset` px below the top. */
export async function scrollTo(p, locator, offset = 90, ms = 1200) {
  const dy = await locator.evaluate((el, offset) => el.getBoundingClientRect().top - offset, offset);
  await scrollBy(p, dy, ms);
}
export const bringUp = (p, locator, offset = 90) =>
  locator.evaluate((el, offset) => scrollTo({ top: el.getBoundingClientRect().top + scrollY - offset, behavior: "instant" }), offset);

/**
 * The clip's titles: a line at the bottom that says what the viewer sees (drawn into the page while
 * recording, never part of the site).
 */
export async function caption(p, title, sub = "") {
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
export async function ring(p, locator, ms = 2200) {
  await locator.evaluate((el, ms) => {
    const r = el.getBoundingClientRect();
    const box = document.createElement("div");
    box.className = "demo-mark";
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
export async function showEmbed(p, embed, { width = 560 } = {}) {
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
            else if (line.startsWith("## ")) out.push(`<div style="font-size:21px;font-weight:800;color:#f2f3f5;line-height:1.25">${inline(line.slice(3))}</div>`);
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
      dim.className = box.className = "demo-embed";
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

/** Takes the drawn Discord message (showEmbed) off the page again. */
export const hideEmbed = (p) => p.evaluate(() => document.querySelectorAll(".demo-embed").forEach((el) => el.remove()));

/** Hides what is not the tool (the Discord tile, the guide bar under a tool) for a clean frame. */
export const tidy = (p) => p.addStyleTag({ content: ".rk-community-tile,.tool-guide-link-bar{display:none!important}" });

export const button = (p, name) => p.getByRole("button", { name, exact: true }).first();

export const ffmpeg = (...args) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...args], { stdio: "inherit" });

/** The recorded .webm from `start` seconds on, as a small mp4 for the web, and its first frame as the poster. */
export function encodeClip(webm, start, mp4, jpg) {
  ffmpeg("-ss", start.toFixed(2), "-i", webm, "-an", "-r", "30", "-vf", "scale=1280:-2", "-c:v", "libx264", "-profile:v", "high", "-preset", "slow", "-crf", "30", "-pix_fmt", "yuv420p", "-movflags", "+faststart", mp4);
  ffmpeg("-ss", "0.5", "-i", mp4, "-frames:v", "1", "-q:v", "5", jpg);
}

/** The battle with the most players in the list (the clip opens that report). */
export async function biggestFight(p) {
  const rows = await p.locator(".gd-row-link").allInnerTexts();
  const players = rows.map((text) => Number(/(\d+) players/.exec(text)?.[1] ?? 0));
  return p.locator(".gd-row-link").nth(players.indexOf(Math.max(...players)));
}

/** Waits for a battle report; a big fight can time out at Albion's killboard at first: try again. */
export async function reportReady(p) {
  for (let i = 0; i < 5; i++) {
    if (await p.getByText("Who fought", { exact: true }).first().waitFor({ timeout: 30000 }).then(() => true, () => false)) return;
    const again = p.getByRole("button", { name: "Try again" });
    if (await again.count()) await again.click();
  }
  throw new Error("the battle report did not load");
}

