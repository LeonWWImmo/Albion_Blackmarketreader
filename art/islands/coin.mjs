// the coin's relief as a height picture: a rim of beads, a crown over a sword
import { createRequire } from "module"; const { chromium } = createRequire(new URL("../../Albion_ProfitChecker/ui/package.json", import.meta.url))("playwright");
const b = await chromium.launch({ channel: "chrome" }); const p = await b.newPage({ viewport: { width: 1024, height: 1024 } });
await p.setContent(`<body style="margin:0;background:#000"><canvas id=c width=1024 height=1024></canvas>`);
await p.evaluate(() => { const g = c.getContext("2d"), T = Math.PI * 2; g.translate(512, 512); const disc = (r, f) => { g.fillStyle = f; g.beginPath(); g.arc(0, 0, r, 0, T); g.fill(); };
  disc(512, "#c8c8c8"); g.filter = "blur(6px)"; disc(478, "#fff"); disc(446, "#5a5a5a"); g.filter = "blur(3px)";
  for (let i = 0; i < 72; i++) { g.fillStyle = "#d8d8d8"; g.beginPath(); g.arc(Math.cos(i / 72 * T) * 418, Math.sin(i / 72 * T) * 418, 13, 0, T); g.fill(); }
  g.strokeStyle = "#a0a0a0"; g.lineWidth = 8; g.beginPath(); g.arc(0, 0, 380, 0, T); g.stroke();
  g.filter = "blur(5px)"; g.fillStyle = "#e8e8e8"; // crown
  g.beginPath(); g.moveTo(-230, 60); g.lineTo(-260, -150); g.lineTo(-130, -40); g.lineTo(0, -230); g.lineTo(130, -40); g.lineTo(260, -150); g.lineTo(230, 60); g.closePath(); g.fill(); g.fillRect(-230, 90, 460, 62);
  for (const [x, y] of [[-260, -175], [0, -258], [260, -175]]) { g.beginPath(); g.arc(x, y, 34, 0, T); g.fill(); }
  g.fillStyle = "#777"; for (const x of [-150, -50, 50, 150]) { g.beginPath(); g.arc(x, 121, 17, 0, T); g.fill(); }
  g.fillStyle = "#c8c8c8"; for (let i = -3; i <= 3; i++) { g.save(); g.rotate(i * .16); g.fillRect(-6, 235, 12, 80); g.restore(); }
});
await p.screenshot({ path: "tex/coin.png" }); await b.close();
