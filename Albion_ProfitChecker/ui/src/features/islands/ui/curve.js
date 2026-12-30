// A number day by day as one line: under the pointer (or the arrow keys) stands the day and its value.
import { esc, fmt, fmtInt } from "../core/format.js";

const DAY = 86_400_000;
export const dayText = (d, year) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC", ...(year && { year: "numeric" }) });
/** How much something changed, with a sign, never by colour alone. */
export const delta = (n) => `<b class="${n > 0 ? "up" : ""}">${n > 0 ? "+" : n < 0 ? "−" : "±"}${fmt(Math.abs(n))}</b>`;
/** The change since `back` days ago (the last day noted until then, else the first one), or null. days: [{ d: "2026-12-30", v }]. */
export function since(days, back) {
  const last = days.at(-1);
  if (days.length < 2) return null;
  const then = Date.parse(last.d) - back * DAY;
  return Date.parse(days[0].d) > then ? null : last.v - days.findLast((x) => Date.parse(x.d) <= then).v;
}
/** "+2M since yesterday", "+9M in 7 days" as far as the days reach back. */
export const sinceHTML = (days) => [[1, "since yesterday"], [7, "in 7 days"], [30, "in 30 days"]].map(([n, words]) => [since(days, n), words]).filter(([n]) => n !== null).map(([n, words]) => `<span>${delta(n)} ${words}</span>`).join("");

/** Round steps so that three or four lines fit; `whole`: no halves (places). */
export function ticks(low, high, whole = false) {
  const raw = (high - low || Math.abs(high) || 1) / 3;
  const size = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(whole ? 1 : 0, [1, 2, whole ? 5 : 2.5, 5, 10].map((k) => k * size).find((x) => x >= raw));
  const out = [];
  for (let v = Math.floor(low / step) * step; out.length < 7; v += step) {
    out.push(v);
    if (v >= high) break;
  }
  return out;
}
/** A path; the page resets what attributes say (islands.css), so its form also stands in the style. */
const shape = (cls, d) => `<path class="${cls}" d="${d}" style="d:path('${d}')"/>`;

const W = 760;
const H = 230;
/** The curves drawn last, by their id, for the pointer. */
const curves = new Map();
/**
 * days: [{ d: "2026-12-30", v, note? }], the oldest first. `what`: what the line is, for who cannot see it.
 * `places`: the line is a place in the ranking, the first is on top.
 */
export function curveHTML(id, days, { what, places = false }) {
  const say = places ? (v) => `#${fmtInt(v)}` : fmt;
  const values = days.map((x) => x.v);
  let lines = ticks(Math.min(...values), Math.max(...values), places);
  if (places) lines = [...new Set(lines.map((v) => Math.max(1, v)))];
  const [low, high] = [lines[0], lines.at(-1)];
  const [from, to] = [Date.parse(days[0].d), Date.parse(days.at(-1).d)];
  const x = (day) => ((Date.parse(day.d) - from) / (to - from || 1)) * W;
  const y = (v) => {
    const up = high === low ? 0.5 : (v - low) / (high - low);
    return 12 + (places ? up : 1 - up) * (H - 20);
  };
  const path = days.map((d, i) => `${i ? "L" : "M"}${x(d).toFixed(1)} ${y(d.v).toFixed(1)}`).join("");
  curves.set(id, days.map((d) => ({ x: (x(d) / W) * 100, y: (y(d.v) / H) * 100, tip: `<small>${dayText(d.d, true)}</small><b>${places ? say(d.v) : fmtInt(d.v)}</b>${d.note ? `<span>${esc(d.note)}</span>` : ""}` })));
  const marks = [...new Set([from, (from + to) / 2, to].map((t) => dayText(t)))];
  const table = `<div class="cu-days">${[...days].reverse().map((d) => `<span>${dayText(d.d, true)}</span><span>${esc(d.note ?? "")}</span><b class="num">${places ? say(d.v) : fmtInt(d.v)}</b>`).join("")}</div>`;
  return `<div class="cu-plot"><div class="cu-y">${lines.map((v) => `<span style="top:${((y(v) / H) * 100).toFixed(1)}%">${say(v)}</span>`).join("")}</div>
    <div class="cu-c" data-curve="${id}" tabindex="0" role="img" aria-label="${esc(what)}, ${say(values[0])} on ${dayText(days[0].d)}, ${say(values.at(-1))} on ${dayText(days.at(-1).d)}">
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${lines.map((v) => shape("g", `M0 ${y(v).toFixed(1)}H${W}`)).join("")}${places ? "" : shape("a", `${path}L${W} ${H}L0 ${H}Z`)}${shape("l", path)}</svg>
      <i class="cu-x" hidden></i><i class="cu-p" hidden></i><div class="cu-tip" hidden></div></div>
    <div class="cu-d">${marks.map((m) => `<span>${m}</span>`).join("")}</div></div>
    <details class="more"><summary>The numbers day by day<span class="ms">expand_more</span></summary><div class="more-b">${table}</div></details>`;
}

/** Shows point `i` of a curve, or none. */
function pointAt(el, i) {
  const at = curves.get(el.dataset.curve)?.[i];
  const [line, dot, tip] = [".cu-x", ".cu-p", ".cu-tip"].map((s) => el.querySelector(s));
  for (const x of [line, dot, tip]) x.hidden = !at;
  if (!at) return;
  el.dataset.i = i;
  line.style.left = dot.style.left = `${at.x}%`;
  dot.style.top = `${at.y}%`;
  tip.innerHTML = at.tip;
  // beside the line, so that it never covers the point
  const right = at.x < 50;
  tip.style.left = right ? `calc(${at.x}% + 14px)` : "auto";
  tip.style.right = right ? "auto" : `calc(${100 - at.x}% + 14px)`;
}
/** Lets the curves inside `root` answer to the pointer and the arrow keys. */
export function bindCurves(root) {
  for (const el of root.querySelectorAll("[data-curve]")) {
    const points = curves.get(el.dataset.curve);
    const last = points.length - 1;
    el.onpointermove = (e) => {
      const box = el.getBoundingClientRect();
      const at = ((e.clientX - box.left) / box.width) * 100;
      pointAt(el, points.reduce((a, p, i) => (Math.abs(p.x - at) < Math.abs(points[a].x - at) ? i : a), 0));
    };
    el.onpointerleave = el.onblur = () => pointAt(el, -1);
    el.onfocus = () => pointAt(el, +(el.dataset.i ?? last));
    el.onkeydown = (e) => {
      const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!by) return;
      e.preventDefault();
      e.stopPropagation();
      pointAt(el, Math.max(0, Math.min(last, +(el.dataset.i ?? last) + by)));
    };
  }
}
