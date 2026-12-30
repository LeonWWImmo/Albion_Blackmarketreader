import { mkdirSync, writeFileSync, existsSync } from "fs"; import { dirname } from "path";
const UA = { headers: { "User-Agent": "Mozilla/5.0 (compatible; texture-fetch)" } };
const api = async (id) => (await fetch(`https://api.polyhaven.com/files/${id}`, UA)).json();
const save = async (url, file) => { if (existsSync(file)) return; mkdirSync(dirname(file), { recursive: true }); const r = await fetch(url, UA); if (!r.ok) throw new Error(url + r.status); writeFileSync(file, Buffer.from(await r.arrayBuffer())); };
const models = process.argv[2].split(",").filter(Boolean), tex = process.argv[3].split(",").filter(Boolean), hdr = (process.argv[4] ?? "").split(",").filter(Boolean);
await Promise.all([
  ...models.map(async (id) => { try { const g = (await api(id)).gltf["2k"].gltf; await save(g.url, `mod/${id}/${id}.gltf`); await Promise.all(Object.entries(g.include).map(([p, x]) => save(x.url, `mod/${id}/${p}`))); console.log("model", id); } catch (e) { console.log("FAIL", id, e.message); } }),
  ...tex.map(async (id) => { try { const f = await api(id); for (const [k, n] of [["Diffuse", "diff"], ["Rough", "rough"], ["nor_gl", "nor"], ["Displacement", "disp"]]) if (f[k]?.["2k"]?.jpg) await save(f[k]["2k"].jpg.url, `tex/${id}/${n}.jpg`); console.log("tex", id); } catch (e) { console.log("FAIL", id, e.message); } }),
  ...hdr.map(async (id) => { const f = await api(id); await save(f.hdri["1k"].hdr.url, `hdr/${id}.hdr`); console.log("hdr", id); })
]);
