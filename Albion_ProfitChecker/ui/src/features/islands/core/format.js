// Small text and number helpers. fmt and its friends return HTML-safe text; everything a player typed goes
// through esc().
import { names } from "./data.js";

export const icon = (id, s = 64) => `https://render.albiononline.com/v1/item/${id}.png?size=${s}`;

export const fmtInt = (n) => Math.round(n).toLocaleString("en-US");

/** An item's name; enchanted ones end in .1 to .4. */
export function nm(id) {
  if (names[id]) return names[id];
  const [base, e] = id.split("@");
  return (names[base.replace(/_LEVEL\d$/, "")] || base.replace(/_/g, " ")) + (e ? ` .${e}` : "");
}

export function fmt(n, sign = false) {
  if (n == null || isNaN(n)) return "–";
  const a = Math.abs(n),
    sg = sign && n > 0 ? "+" : n < 0 ? "−" : "";
  const v =
    a >= 1e9
      ? (a / 1e9).toFixed(2) + "B"
      : a >= 999_500
        ? (a / 1e6).toFixed(a >= 1e8 ? 0 : 2) + "M"
        : a >= 1e4
          ? Math.round(a / 1e3) + "k"
          : a >= 1e3
            ? (a / 1e3).toFixed(1) + "k"
            : Math.round(a).toString();
  return sg + v;
}

export const dur = (ms) => {
  if (ms <= 0) return "Ready";
  const m = Math.ceil(ms / 60000),
    d = Math.floor(m / 1440),
    h = Math.floor((m % 1440) / 60),
    mm = m % 60;
  return d ? `${d}d ${h}h` : h ? `${h}h ${mm}m` : `${mm}m`;
};

export const pct = (p) => (p > 0.995 && p < 1 ? ">99 %" : p > 0 && p < 0.005 ? "<1 %" : Math.round(p * 100) + " %");

export const conv = (a, b) => {
  const r = Array(a.length + b.length - 1).fill(0);
  a.forEach((x, i) => {
    if (x) b.forEach((y, j) => (r[i + j] += x * y));
  });
  return r;
};

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

export function pn(v) {
  return v < 0 ? "neg" : v > 0 ? "pos" : "";
}

export function mny(v) {
  return `<span class="num ${pn(v)}">${fmt(v, true)}</span>`;
}

export function signed(v) {
  return `<b class="num ${pn(v)}">${fmt(v, true)}</b>`;
}

export function big(v, line) {
  return `<div class="big8"><b class="${pn(v)}">${fmt(v, true)}</b><span>a day</span></div>${line ? `<div class="sub8">${line}</div>` : ""}`;
}

export function ago(t) {
  const h = (Date.now() - t) / 3600e3;
  return h < 1 ? "just now" : h < 24 ? `${Math.floor(h)} h ago` : `${Math.floor(h / 24)} day${h < 48 ? "" : "s"} ago`;
}
