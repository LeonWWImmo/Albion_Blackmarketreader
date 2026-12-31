// The homepage's map: the City Flipper's island (city-flipper/journey/island.js) as still pictures, by day and by night,
// with where every city stands and the road from each to the Black Market. Needs the dev server.
//   node scripts/home-map.mjs [http://localhost:5210]
// Writes public/picture/home/albion-<day|night>[-s].avif and src/pages/home/albion.json.
import fs from "node:fs";
import { chromium } from "@playwright/test";
import sharp from "sharp";

const base = process.argv[2] ?? "http://localhost:5210";
const FILE = "/src/features/city-flipper/journey/island.js";
const [W, H] = [1500, 1080];
const CITIES = ["Lymhurst", "Martlock", "Fort Sterling", "Thetford", "Bridgewatch", "Caerleon", "Brecilien"];

const LIGHT = {
  day: { hemi: 'new HemisphereLight("#eaf4ff","#a08a66",1.9)', sun: 'new DirectionalLight("#fff0d2",2.7)', halo: [116, 196, 200], lamps: 0 },
  night: { hemi: 'new HemisphereLight("#7f9fe0","#2b2440",1.05)', sun: 'new DirectionalLight("#a9c2ff",1.35)', halo: [70, 120, 160], lamps: 1 }
};

/** The island without its sea, cut at the water's edge, in another light. */
function change(code, { hemi, sun, lamps }) {
  const swap = (from, to) => {
    if (!code.includes(from)) throw new Error(`island.js has changed: ${from}`);
    code = code.replace(from, to);
  };
  swap('new HemisphereLight("#dff1ff","#8d7a5a",1.75)', hemi);
  swap('new DirectionalLight("#fff0d2",2.7)', sun);
  swap("s.add(sea);", "");
  swap("s.add(deep);", "");
  swap("r.outputColorSpace=SRGBColorSpace;", "r.outputColorSpace=SRGBColorSpace;r.clippingPlanes=[new __Plane(new Vector3(0,1,0),-.1)];");
  swap("alpha:true}", "alpha:true,preserveDrawingBuffer:true}");
  swap("onFrame?.(", "window.__road=c=>way(c,5).flatMap(([a,b])=>{const [k,rev]=road(a,b),q=k.getSpacedPoints(26);if(rev)q.reverse();return q.map(p=>{v.set(p.x,Math.max(height(p.x,p.z),.35)+.6,p.z).project(cam);return [(v.x+1)/2*W,(1-v.y)/2*H]})});onFrame?.(");
  if (lamps)
    swap("/* the ride */", `P.forEach(([x,z],i)=>{const l=new __Lamp("#ffb763",i===5?300:105,i===5?26:17,1.7);l.position.set(x,i===5?8:5.4,z);s.add(l);
      for(let k=0;k<(i===5?26:13);k++){const a=rnd()*6.283,q=(1+rnd()*2.6)*(i===5?1.5:1),m=new Mesh(new BoxGeometry(.26,.34,.26),new MeshBasicMaterial({color:"#ffd48a"}));m.position.set(x+Math.cos(a)*q,2.2+rnd()*1.3,z+Math.sin(a)*q);s.add(m)}});/* the ride */`);
  return code;
}

const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--ignore-gpu-blocklist"] });
fs.mkdirSync("public/picture/home", { recursive: true });
let facts;
for (const [name, light] of Object.entries(LIGHT)) {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
  await page.route(`**${FILE}*`, async (route) => {
    const answer = await route.fetch();
    const code = await answer.text();
    const three = code.match(/from "([^"]*three[^"]*)"/)[1];
    await route.fulfill({ response: answer, body: `import {Plane as __Plane,PointLight as __Lamp} from "${three}";\n${change(code, light)}` });
  });
  await page.route("**/__map", (route) => route.fulfill({ contentType: "text/html", body: `<style>*{margin:0}body{background:none}canvas{display:block;width:100vw;height:100vh}</style><canvas></canvas>` }));
  await page.goto(`${base}/__map`);
  facts = await page.evaluate(async (file) => {
    const { island } = await import(file);
    let spots;
    const model = island(document.querySelector("canvas"), { onFrame: (places) => (spots = places) });
    model.shift([0, -34], 1.6);
    await new Promise((done) => setTimeout(done, 3500));
    return { spots, roads: spots.map((_, i) => (i === 5 ? [] : window.__road(i))) };
  }, FILE);
  const shot = await page.screenshot({ omitBackground: true });
  await page.close();

  // shallow water: the island's own outline, blurred, behind it
  const { data, info } = await sharp(shot).extractChannel("alpha").raw().toBuffer({ resolveWithObject: true });
  const glow = await sharp(data, { raw: { width: info.width, height: info.height, channels: 1 } }).blur(34).linear(0.62, 0).extractChannel(0).raw().toBuffer();
  const halo = await sharp({ create: { width: info.width, height: info.height, channels: 3, background: { r: light.halo[0], g: light.halo[1], b: light.halo[2] } } })
    .joinChannel(glow, { raw: { width: info.width, height: info.height, channels: 1 } })
    .png()
    .toBuffer();
  const whole = await sharp(halo).composite([{ input: shot }]).png().toBuffer();
  for (const [end, width, quality] of [["", 2000, 52], ["-s", 1000, 50]]) {
    const out = await sharp(whole).resize({ width }).avif({ quality, effort: 8, tune: "ssim" }).toFile(`public/picture/home/albion-${name}${end}.avif`);
    console.log(name, width, Math.round(out.size / 1024), "KB");
  }
}
await browser.close();
const round = (list) => list.map(([x, y]) => [Math.round(x), Math.round(y)]);
const places = Object.fromEntries(CITIES.map((city, i) => [city, { at: round([facts.spots[i]])[0], road: round(facts.roads[i].filter((_, k) => k % 3 === 0 || k === facts.roads[i].length - 1)) }]));
fs.mkdirSync("src/pages/home", { recursive: true });
fs.writeFileSync("src/pages/home/albion.json", JSON.stringify({ size: [W, H], places }));
