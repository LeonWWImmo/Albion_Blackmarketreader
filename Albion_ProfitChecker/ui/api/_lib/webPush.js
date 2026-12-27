// Web Push: a message to one browser, also while the site is closed. The text is encrypted for that
// browser (RFC 8291, aes128gcm) and the request signed with our key (VAPID, RFC 8292).
// Env (Vercel): VAPID_PRIVATE_KEY, base64url; the public half is worked out from it.
import { createCipheriv, createECDH, createHmac, createPrivateKey, randomBytes, sign } from "node:crypto";

const TIMEOUT_MS = 8000;
const TTL_S = 6 * 3600; // a browser that is off gets it later, but not half a day later
const CONTACT = "https://blackmarketreader.com";
/** The push services of Chrome / Edge / Opera, Firefox, Windows and Safari: the server calls nothing else for a player. */
const HOSTS = /^(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)+notify\.windows\.com|([a-z0-9-]+\.)*push\.apple\.com)$/;

const b64 = (data) => Buffer.from(data).toString("base64url");
const hmac = (key, ...parts) => createHmac("sha256", key).update(Buffer.concat(parts.map((p) => Buffer.from(p)))).digest();

function isPushEndpoint(value) {
  if (typeof value !== "string" || value.length > 1000) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.port && !url.username && HOSTS.test(url.hostname);
  } catch {
    return false;
  }
}

/** What a browser sent as its subscription, checked: { endpoint, p256dh, auth }, or null. */
export function readDevice(body) {
  const { endpoint, keys } = body ?? {};
  if (!isPushEndpoint(endpoint) || typeof keys?.p256dh !== "string" || typeof keys.auth !== "string") return null;
  const key = Buffer.from(keys.p256dh, "base64url");
  if (key.length !== 65 || key[0] !== 4 || Buffer.from(keys.auth, "base64url").length !== 16) return null;
  return { endpoint, p256dh: keys.p256dh, auth: keys.auth };
}

/** The key pair of VAPID_PRIVATE_KEY, or null without a usable one. */
export function pushKeys(privateKey) {
  const d = Buffer.from(String(privateKey ?? "").trim(), "base64url");
  if (d.length !== 32) return null;
  const pair = createECDH("prime256v1");
  pair.setPrivateKey(d);
  const pub = pair.getPublicKey();
  const jwk = { kty: "EC", crv: "P-256", d: b64(d), x: b64(pub.subarray(1, 33)), y: b64(pub.subarray(33)) };
  return { publicKey: b64(pub), signer: createPrivateKey({ key: jwk, format: "jwk" }) };
}

/** The message only this browser can read. */
export function encryptFor(device, text) {
  const theirs = Buffer.from(device.p256dh, "base64url");
  const pair = createECDH("prime256v1");
  const ours = pair.generateKeys();
  const salt = randomBytes(16);
  const secret = hmac(hmac(Buffer.from(device.auth, "base64url"), pair.computeSecret(theirs)), "WebPush: info\0", theirs, ours, [1]);
  const prk = hmac(salt, secret);
  const cipher = createCipheriv("aes-128-gcm", hmac(prk, "Content-Encoding: aes128gcm\0", [1]).subarray(0, 16), hmac(prk, "Content-Encoding: nonce\0", [1]).subarray(0, 12));
  const size = Buffer.alloc(5);
  size.writeUInt32BE(4096);
  size[4] = ours.length;
  return Buffer.concat([salt, size, ours, cipher.update(text), cipher.update(Buffer.from([2])), cipher.final(), cipher.getAuthTag()]);
}

function authorization(endpoint, keys, now) {
  const claims = { aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: CONTACT };
  const head = `${b64(JSON.stringify({ typ: "JWT", alg: "ES256" }))}.${b64(JSON.stringify(claims))}`;
  return `vapid t=${head}.${b64(sign("sha256", Buffer.from(head), { key: keys.signer, dsaEncoding: "ieee-p1363" }))}, k=${keys.publicKey}`;
}

/** Sends { title, body, url } to a device: "ok", "gone" (the browser no longer wants it) or "failed". */
export async function sendPush(device, message, keys, now = Date.now()) {
  if (!isPushEndpoint(device.endpoint)) return "gone";
  try {
    const res = await fetch(device.endpoint, {
      method: "POST",
      headers: { Authorization: authorization(device.endpoint, keys, now), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: String(TTL_S), Urgency: "high" },
      body: encryptFor(device, JSON.stringify(message)),
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    if (res.ok) return "ok";
    return res.status === 404 || res.status === 410 ? "gone" : "failed";
  } catch {
    return "failed";
  }
}
