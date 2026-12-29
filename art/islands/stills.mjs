// Blender's pictures -> what the page loads
import { createRequire } from "module"; import fs from "fs";
const sharp = createRequire(new URL("../../Albion_ProfitChecker/ui/package.json", import.meta.url))("sharp");
const O = "out/", T = new URL("../../Albion_ProfitChecker/ui/public/picture/islands/", import.meta.url).pathname.replace(/^\/(\w:)/, "$1"); fs.mkdirSync(T, { recursive: true });
const has = (f) => fs.existsSync(O + f + ".png"); const only = process.argv.slice(2);
const room = async (from, to, w) => { if (!has(from) || (only.length && !only.includes(from))) return; if ((await sharp(O + from + ".png").metadata()).width < 1200) return console.log("small", from);
  const i = sharp(O + from + ".png").removeAlpha().resize(w); await i.clone().avif({ quality: 56, effort: 6 }).toFile(T + to + ".avif"); await i.clone().webp({ quality: 74 }).toFile(T + to + ".webp");
  if (has(from + "-fire-0001")) await sharp(O + from + "-fire-0001.png").removeAlpha().resize(Math.round(w / 2.4)).webp({ quality: 58 }).toFile(T + to + "-fire.webp"); };
await room("hall", "hall", 2560); await room("hallp", "hall-phone", 1200); await room("podium", "podium", 2560); for (let l = 0; l < 6; l++) await room("vault" + l, "vault" + l, 2560);
for (const [k, n] of [["swords", "medal"], ["crown", "league"]]) for (const m of ["legendary", "gold", "silver", "bronze", "iron"]) if (has(`${k}-${m}`)) await sharp(O + `${k}-${m}.png`).trim({ threshold: 1 }).resize(256, 256, { fit: "contain", background: "#0000" }).webp({ quality: 82 }).toFile(T + `${n}-${m}.webp`);
for (const f of fs.readdirSync(T)) console.log(f, Math.round(fs.statSync(T + f).size / 1024) + " KB");
