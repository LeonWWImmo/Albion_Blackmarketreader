// Plays made-up recordings through the test build and compares what comes out, so the reader can be checked
// without the game and without anybody's real recording:
//   powershell -File build.ps1 -Test; node check.mjs
import { execFile, execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const EXE = join(dirname(fileURLToPath(import.meta.url)), "out", "reader-test.exe");

// ---- writing the game's messages (Photon, Protocol18), only as far as the checks need it

const varint = (n) => {
  const out = [];
  let v = BigInt(n);
  do out.push(Number(v & 127n) | (v > 127n ? 128 : 0));
  while ((v >>= 7n));
  return out;
};
const long = (n) => varint(n >= 0 ? BigInt(n) * 2n : BigInt(-n) * 2n - 1n);
const text = (s) => [...varint(Buffer.byteLength(s)), ...Buffer.from(s)];
const float = (n) => [...Buffer.from(new Float32Array([n]).buffer)];
function value(v) {
  if (v === null) return [8];
  if (typeof v === "string") return [7, ...text(v)];
  if (typeof v === "number" || typeof v === "bigint") return [10, ...long(v)];
  if (v instanceof Uint8Array) return [67, ...varint(v.length), ...v];
  if (v.float !== undefined) return [5, ...float(v.float)];
  if (v.floats) return [69, ...varint(v.floats.length), ...v.floats.flatMap(float)];
  if (typeof v[0] === "string") return [71, ...varint(v.length), ...v.flatMap(text)];
  return [74, ...varint(v.length), ...v.flatMap(long)];
}
const fields = (p) => [Object.keys(p).length, ...Object.entries(p).flatMap(([k, v]) => [+k, ...value(v)])];
const event = (code, p) => [0xf3, 4, 1, ...fields({ ...p, 252: code })];
const request = (code, p) => [0xf3, 2, 1, ...fields({ ...p, 253: code })];
const response = (code, p) => [0xf3, 3, 1, 0, 0, 8, ...fields({ ...p, 253: code })];

const int = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const packet = (command) => Buffer.from([0, 1, 0, 1, ...int(1000), ...int(77), ...command]).toString("hex");
/** One connection: every reliable command gets the next number; `again` sends the last one a second time, as the server does when it hears nothing back. */
function link() {
  const at = { in: 0, out: 0 };
  let last = null;
  return {
    say: (message, d = "in") => (last = [{ d, x: packet([6, 0, 1, 4, ...int(message.length + 12), ...int(++at[d]), ...message]) }]),
    /** A long message in pieces. */
    long(message, size = 40) {
      const first = at.in + 1;
      const total = Math.ceil(message.length / size);
      return (last = Array.from({ length: total }, (_, i) => {
        const piece = message.slice(i * size, (i + 1) * size);
        return { d: "in", x: packet([8, 0, 1, 4, ...int(piece.length + 32), ...int(++at.in), ...int(first), ...int(total), ...int(i), ...int(message.length), ...int(i * size), ...piece]) };
      }));
    },
    again: () => last
  };
}

// ---- the island everything happens on

const HOME = "@ISLAND@00000000-0000-0000-0000-000000000001";
const ME = "Somebody";
const zone = (place, map, owner) => response(41, map ? { 0: place, 1: map, 2: owner } : { 0: place });
const home = zone(HOME, "ISLAND-PLAYER-FOREST-0001f", ME);
const join_ = (place, more = {}) => response(2, { 0: 5, 2: ME, 8: place, ...more });
const thing = (id, type, x, z) => event(45, { 0: id, 3: type, 4: { floats: [x, z] } });
/** A time the way the game writes it, hours from a fixed day. */
const T = (hours) => 621355968000000000n + (1798000000000n + BigInt(hours) * 3600000n) * 10000n;
const guid = (n) => new Uint8Array(16).fill(n);

const CHECKS = [
  {
    name: "an island is read while the player is on it",
    lines(a, b) {
      return [a.say(home), b.say(join_(HOME)), b.say(thing(10, "T5_PLAYERHOUSE", 100, 90)), b.long(thing(11, "T1_FARMHOUSE", 120, 90))];
    },
    want: ["island mine", "obj T5_PLAYERHOUSE", "obj T1_FARMHOUSE"]
  },
  {
    name: "the way to the island is sent a second time after the player arrived",
    lines(a, b) {
      const go = a.say(home);
      return [go, b.say(join_(HOME)), b.say(thing(10, "T5_PLAYERHOUSE", 100, 90)), go, b.say(thing(11, "T1_FARMHOUSE", 120, 90))];
    },
    want: ["island mine", "obj T5_PLAYERHOUSE", "obj T1_FARMHOUSE"]
  },
  {
    name: "the same, under a new number",
    lines(a, b) {
      return [a.say(home), b.say(join_(HOME)), a.say(home), b.say(thing(11, "T1_FARMHOUSE", 120, 90))];
    },
    want: ["island mine", "obj T1_FARMHOUSE"]
  },
  {
    name: "leaving and coming back",
    lines(a, b) {
      return [a.say(home), b.say(join_(HOME)), b.say(thing(10, "T5_PLAYERHOUSE", 100, 90)), b.say(zone("0301")), a.say(join_("0301")), a.say(thing(12, "T1_FARMHOUSE", 1, 1)), a.say(home), b.say(join_(HOME)), b.say(thing(11, "T1_FARMHOUSE", 120, 90))];
    },
    want: ["island mine", "obj T5_PLAYERHOUSE", "leave", "island mine", "obj T1_FARMHOUSE"]
  },
  {
    name: "a packet from another server does not end it",
    lines(a, b) {
      return [a.say(home), b.say(join_(HOME)), [{ d: "in", r: "us", x: packet([6, 0, 1, 4, ...int(20), ...int(1), 0xf3, 4, 1, 1, 252, 10, ...long(3)]) }], b.say(thing(11, "T1_FARMHOUSE", 120, 90))];
    },
    want: ["island mine", "obj T1_FARMHOUSE"]
  },
  {
    name: "a stack put into a chest twice counts once",
    lines(a, b) {
      const item = event(32, { 0: 50, 1: 7, 2: 20 });
      return [a.say(home), b.say(join_(HOME)), b.say(thing(20, "PLAYER_FURNITUREITEM_CHEST_A", 100, 90)), b.say(item), b.again(), b.say(event(99, { 0: 20, 1: guid(1), 2: guid(2), 3: [50, 0] }))];
    },
    want: ["island mine", "obj PLAYER_FURNITUREITEM_CHEST_A", "chest 7x20"]
  },
  {
    name: "a laborer's job does not wipe out what the laborer says",
    lines(a, b) {
      return [a.say(home), b.say(join_(HOME)), b.say(thing(30, "T5_LABOURER_HUNTER", 100, 90)), b.say(event(56, { 0: 30, 7: T(1), 9: "T5_JOURNAL_HUNTER_FULL" })), b.say(event(57, { 0: 30, 2: T(2) }))];
    },
    want: ["island mine", "obj T5_LABOURER_HUNTER", "lab 7 T5_JOURNAL_HUNTER_FULL", "lab 7,1002 T5_JOURNAL_HUNTER_FULL"]
  },
  {
    name: "how much focus is left",
    lines(a, b) {
      return [a.say(home), b.say(join_(HOME, { 27: { float: 12345.6 }, 28: { float: 30000 } }))];
    },
    want: ["island mine", "focus 12346 of 30000"]
  },
  {
    name: "the player's own silver and gold, and nobody else's",
    lines(a, b) {
      const money = (id, silver) => event(81, { 0: id, 1: silver });
      return [a.say(home), b.say(join_(HOME, { 33: 48230118_0000, 34: 120_0000 })), b.say(money(5, 48230118_0000)), b.say(money(6, 99_0000)), b.say(money(5, 47000000_5000))];
    },
    want: ["island mine", "money 48230118 120", "money 47000000 120"]
  },
  {
    name: "somebody else's island: nothing is read",
    lines(a, b) {
      return [a.say(zone(HOME, "ISLAND-PLAYER-FOREST-0001f", "Another")), b.say(join_(HOME, { 33: 10_0000 })), b.say(event(81, { 0: 5, 1: 20_0000 })), b.say(thing(10, "T5_PLAYERHOUSE", 100, 90))];
    },
    want: ["island other"]
  }
];

/** The facts in short, so a check reads like a sentence. */
function short(line) {
  const f = JSON.parse(line);
  if (f.e === "island") return `island ${f.mine ? "mine" : "other"}`;
  if (f.e === "obj") return `obj ${f.type}`;
  if (f.e === "chest") return `chest ${f.items.map(([i, n]) => `${i}x${n}`).join(" ")}`;
  if (f.e === "lab") return `lab ${Object.keys(f.t)} ${f.j}`;
  if (f.e === "money") return `money ${f.silver} ${f.gold}`;
  if (f.e === "focus") return `focus ${f.now} of ${f.max}`;
  return f.e;
}

const folder = mkdtempSync(join(tmpdir(), "reader-check-"));
let bad = 0;
for (const { name, lines, want } of CHECKS) {
  const file = join(folder, "made-up.jsonl");
  const all = lines(link(), link()).flat();
  writeFileSync(file, all.map((l, i) => `{"t": ${i}.0, "d": "${l.d}"${l.r ? `, "r": "${l.r}"` : ""}, "x": "${l.x}"}`).join("\n"));
  const got = execFileSync(EXE, [file, "--print"], { encoding: "utf8" }).split(/\r?\n/).filter(Boolean);
  const facts = got.slice(0, got.indexOf("--- known")).map(short).filter((x) => x !== "hello");
  const ok = JSON.stringify(facts) === JSON.stringify(want);
  if (!ok) bad++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `\n     wanted ${want.join(", ")}\n     got    ${facts.join(", ")}`}`);
}

// ---- newer versions: only what is signed with our key gets in, and only a newer one

const DOWNLOAD = join(dirname(fileURLToPath(import.meta.url)), "..", "Albion_ProfitChecker", "ui", "public", "download");
const real = { list: readFileSync(join(DOWNLOAD, "version.json"), "utf8"), exe: readFileSync(join(DOWNLOAD, "blackmarketreader.exe")) };
const { version, sha256, signature } = JSON.parse(real.list);
const list = (o) => JSON.stringify({ version, sha256, signature, ...o }, null, 2);
const swapped = Buffer.from(real.exe);
swapped[2000] ^= 1;
const UPDATES = [
  { name: "a newer version takes the old one's place", own: version - 1, want: `installed ${version}` },
  { name: "the same version is no update", own: version, want: "none" },
  { name: "a version number nobody signed", own: version, list: list({ version: version + 1 }), want: "none" },
  { name: "a signature of somebody else", own: version - 1, list: list({ signature: Buffer.alloc(384, 7).toString("base64") }), want: "none" },
  { name: "another program under our signature", own: version - 1, exe: swapped, want: "The download is not complete. Try again later." },
  { name: "the website's error page", own: version - 1, list: "<!doctype html><title>Not found</title>", want: "none" }
];
const site = createServer((req, res) => {
  const [, at, file] = req.url.split("?")[0].split("/");
  res.end(file === "version.json" ? (UPDATES[at].list ?? real.list) : (UPDATES[at].exe ?? real.exe));
});
await new Promise((go) => site.listen(0, "127.0.0.1", go));
await Promise.all(
  UPDATES.map(async ({ name, own, want }, i) => {
    const file = join(folder, `program${i}.exe`);
    writeFileSync(file, "the old one");
    const got = await new Promise((go) => execFile(EXE, ["--update", `http://127.0.0.1:${site.address().port}/${i}/`, String(own), file], (e, out) => go(e ? String(e) : out.trim())));
    const now = readFileSync(file);
    const ok = got === want && (want.startsWith("installed") ? now.equals(real.exe) : now.toString() === "the old one");
    if (!ok) bad++;
    console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `\n     wanted ${want}\n     got    ${got}`}`);
  })
);
site.close();
rmSync(folder, { recursive: true });
process.exit(bad ? 1 : 0);
