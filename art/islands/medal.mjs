// the medals' relief as height pictures: a laurel wreath round crossed swords (kills) or a crown (wealth)
import { createRequire } from "module"; const { chromium } = createRequire(new URL("../../Albion_ProfitChecker/ui/package.json", import.meta.url))("playwright");
const b = await chromium.launch({ channel: "chrome" }); const p = await b.newPage({ viewport: { width: 1024, height: 1024 } });
for (const kind of ["swords", "crown"]) {
await p.setContent(`<body style="margin:0;background:#000"><canvas id=c width=1024 height=1024></canvas>`);
await p.evaluate((kind) => { const g = c.getContext("2d"), T = Math.PI * 2; g.translate(512, 512); const disc = (r, f) => { g.fillStyle = f; g.beginPath(); g.arc(0, 0, r, 0, T); g.fill(); };
  disc(512, "#707070"); g.filter = "blur(5px)"; disc(492, "#e8e8e8"); disc(452, "#4a4a4a"); g.filter = "blur(2px)"; g.strokeStyle = "#8a8a8a"; g.lineWidth = 7; g.beginPath(); g.arc(0, 0, 436, 0, T); g.stroke();
  // laurel: leaves along two arcs, each with a rib
  g.filter = "blur(1.5px)";
  for (const s of [-1, 1]) for (let i = 0; i < 15; i++) for (const o of [-1, 1]) { const a = Math.PI / 2 - s * (.16 + i * .175); const r = 352 + o * 27; g.save(); g.translate(Math.cos(a) * r, Math.sin(a) * r); g.rotate(a - s * Math.PI / 2 - s * o * .5); const w = g.createLinearGradient(0, -20, 0, 20); w.addColorStop(0, "#777"); w.addColorStop(.48, "#e2e2e2"); w.addColorStop(.5, "#a5a5a5"); w.addColorStop(.52, "#e2e2e2"); w.addColorStop(1, "#777"); g.fillStyle = w; g.beginPath(); g.moveTo(-46, 0); g.quadraticCurveTo(-6, -34, 48, 0); g.quadraticCurveTo(-6, 34, -46, 0); g.fill(); g.restore(); }
  g.filter = "blur(3px)";
  const ridge = (w) => { const q = g.createLinearGradient(-w, 0, w, 0); q.addColorStop(0, "#909090"); q.addColorStop(.5, "#fff"); q.addColorStop(1, "#909090"); return q; };
  if (kind === "swords") for (const s of [-1, 1]) { g.save(); g.rotate(s * .72); g.shadowColor = "#222"; g.shadowBlur = 16; g.fillStyle = ridge(26); g.beginPath(); g.moveTo(0, -300); g.lineTo(25, -248); g.lineTo(20, 120); g.lineTo(-20, 120); g.lineTo(-25, -248); g.closePath(); g.fill(); g.fillStyle = "#f2f2f2"; g.beginPath(); g.roundRect(-88, 116, 176, 28, 14); g.fill(); g.fillStyle = ridge(15); g.fillRect(-14, 142, 28, 96); g.fillStyle = "#fff"; g.beginPath(); g.arc(0, 256, 27, 0, T); g.fill(); g.restore(); }
  else { g.scale(.86, .86); g.fillStyle = "#e0e0e0"; g.shadowColor = "#222"; g.shadowBlur = 16; g.beginPath(); g.moveTo(-210, 120); g.lineTo(-255, -120); g.lineTo(-125, -10); g.lineTo(0, -215); g.lineTo(125, -10); g.lineTo(255, -120); g.lineTo(210, 120); g.closePath(); g.fill(); g.fillStyle = "#fff"; g.beginPath(); g.roundRect(-214, 136, 428, 62, 12); g.fill(); for (const [x, y] of [[-255, -146], [0, -246], [255, -146]]) { g.beginPath(); g.arc(x, y, 34, 0, T); g.fill(); } g.shadowBlur = 0; g.fillStyle = "#777"; for (const x of [-150, -50, 50, 150]) { g.beginPath(); g.arc(x, 167, 16, 0, T); g.fill(); } }
}, kind);
await p.screenshot({ path: `tex/${kind}.png` }); }
await b.close();
