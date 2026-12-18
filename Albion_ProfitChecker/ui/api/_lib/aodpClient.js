// The one way our data jobs ask the Albion Online Data Project (AODP) for data, so every job keeps
// to its rules (europe.albion-online-data.com/api-docs, read 2026-12-16):
// - at most 100 requests a minute and 300 in 5 minutes per IP address: we stay 20% below
//   (AODP_LIMITS), with a steady gap between requests instead of bursts;
// - gzip: without it AODP allows one request in 5 minutes;
// - a throttled request answers 429 with RateLimit-Reset (when we may ask again). Asking again
//   before that gets the address banned by AODP's firewall for 5 minutes, again for each repeat.
//   We wait until then (plus a margin), and after STRIKES 429s in a row we stop with AodpStop
//   instead of asking again: the job fails, its old data stays as it is.
//
// One client per job (process): its limiter counts every request of that job, all regions. The
// summary line at the end says how many requests were made and how often AODP throttled; on
// GitHub a throttled job also leaves a warning the health check shows.
//
// The website's own proxy (aodp.js) does not use this: it caches answers and never retries.

import { USER_AGENT } from "./aodp.js";

export const AODP_LIMITS = { perMinute: 80, perFiveMinutes: 250, minGapMs: 750 };
/** AODP asks to keep URLs below 4096 characters. */
export const MAX_URL_LENGTH = 3800;
/** 429s in a row after which a job stops. */
export const STRIKES = 3;
/** Waited after the time AODP names, in case our clock is a little behind. */
const MARGIN_MS = 2000;
/** A 429 without RateLimit-Reset or Retry-After: wait this long. */
const DEFAULT_WAIT_MS = 60_000;

const MINUTE = 60_000;
const FIVE_MINUTES = 5 * MINUTE;

/** Thrown when AODP keeps throttling: stop the job, do not ask again, keep the old data. */
export class AodpStop extends Error {
  constructor(message) {
    super(message);
    this.name = "AodpStop";
  }
}

/**
 * How long a 429 tells us to wait, in ms. RateLimit-Reset is the Unix time in seconds (AODP's
 * docs); a small number is read as seconds from now (the IETF draft's form). Retry-After as a
 * fallback, then DEFAULT_WAIT_MS. The margin is added in every case.
 */
export function waitAfter429(headers, nowMs) {
  const header = (name) => {
    const value = Number(headers?.get?.(name));
    return Number.isFinite(value) && value > 0 ? value : 0;
  };
  const reset = header("ratelimit-reset");
  if (reset) return Math.max(0, reset > 1e9 ? reset * 1000 - nowMs : reset * 1000) + MARGIN_MS;
  const retryAfter = header("retry-after");
  if (retryAfter) return retryAfter * 1000 + MARGIN_MS;
  return DEFAULT_WAIT_MS + MARGIN_MS;
}

/**
 * Splits ids into as few groups as fit one request each: urlFor(group) stays at most maxLength
 * characters (fewer requests than a fixed group size). An id too long for a request of its own
 * still gets one.
 */
export function packIds(ids, urlFor, maxLength = MAX_URL_LENGTH) {
  const groups = [];
  let group = [];
  for (const id of ids) {
    if (group.length && urlFor([...group, id]).length > maxLength) {
      groups.push(group);
      group = [];
    }
    group.push(id);
  }
  if (group.length) groups.push(group);
  return groups;
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * opts: fetchImpl, now (ms), sleep(ms), log, limits (AODP_LIMITS), strikes (STRIKES), retries
 * (network errors and 5xx, each waits 3 s more), maxWaitMs (a 429 asking for longer stops the job),
 * timeoutMs per request.
 */
export function createAodpClient({
  fetchImpl = fetch,
  now = Date.now,
  sleep = pause,
  log = console.log,
  limits = AODP_LIMITS,
  strikes = STRIKES,
  retries = 2,
  maxWaitMs = 6 * MINUTE,
  timeoutMs = 30_000
} = {}) {
  const sent = []; // times of the requests of the last 5 minutes
  const stats = { requests: 0, throttled: 0, waitedMs: 0 };
  let streak = 0; // 429s in a row
  let pausedUntil = 0; // after a 429 no request leaves before this
  let stopped = null; // the AodpStop that ended this client: nothing is asked any more
  let gate = Promise.resolve();

  async function wait(ms) {
    if (ms <= 0) return;
    stats.waitedMs += ms;
    await sleep(ms);
  }

  /** Waits until one more request keeps every limit, then counts it. */
  async function takeSlot() {
    for (;;) {
      const t = now();
      while (sent.length && sent[0] <= t - FIVE_MINUTES) sent.shift();
      const lastMinute = sent.filter((s) => s > t - MINUTE);
      const waits = [pausedUntil - t];
      if (sent.length) waits.push(sent[sent.length - 1] + limits.minGapMs - t);
      if (lastMinute.length >= limits.perMinute) waits.push(lastMinute[lastMinute.length - limits.perMinute] + MINUTE - t);
      if (sent.length >= limits.perFiveMinutes) waits.push(sent[sent.length - limits.perFiveMinutes] + FIVE_MINUTES - t);
      const ms = Math.max(...waits);
      if (ms <= 0) {
        sent.push(t);
        stats.requests += 1;
        return;
      }
      await wait(ms + 1);
    }
  }
  // one request at a time takes its slot, even when calls run side by side
  const slot = () => (gate = gate.then(takeSlot));

  /** GET an AODP url as JSON. Throws AodpStop when AODP keeps throttling, Error on other failures. */
  async function getJson(url) {
    let errors = 0;
    for (;;) {
      if (stopped) throw stopped;
      await slot();
      if (stopped) throw stopped;
      let response;
      try {
        response = await fetchImpl(url, {
          headers: { "User-Agent": USER_AGENT, "Accept-Encoding": "gzip, deflate", Accept: "application/json" },
          signal: AbortSignal.timeout(timeoutMs)
        });
      } catch (error) {
        errors += 1;
        if (errors > retries) throw new Error(`AODP request failed for ${url.slice(0, 120)}: ${error instanceof Error ? error.message : error}`);
        await wait(3000 * errors);
        continue;
      }
      if (response.status === 429) {
        stats.throttled += 1;
        streak += 1;
        if (streak >= strikes) throw (stopped = new AodpStop(`AODP throttled ${streak} times in a row: stopped, nothing more is asked (${url.slice(0, 120)})`));
        const ms = waitAfter429(response.headers, now());
        if (ms > maxWaitMs) throw (stopped = new AodpStop(`AODP asks us to wait ${Math.round(ms / 1000)} s: stopped (${url.slice(0, 120)})`));
        log(`AODP throttled (429): waiting ${Math.round(ms / 1000)} s as it asks`);
        pausedUntil = Math.max(pausedUntil, now() + ms);
        continue;
      }
      if (response.ok) {
        streak = 0;
        return response.json();
      }
      if (response.status >= 500 && errors < retries) {
        errors += 1;
        await wait(3000 * errors);
        continue;
      }
      throw new Error(`AODP ${response.status} for ${url.slice(0, 120)}`);
    }
  }

  /** The job's last line about AODP; on GitHub a throttled job also leaves a warning annotation. */
  function report(env = process.env) {
    const line = `AODP: ${stats.requests} requests, ${stats.throttled} throttled (429), waited ${Math.round(stats.waitedMs / 1000)} s`;
    log(line);
    if (stats.throttled && env.GITHUB_ACTIONS) log(`::warning title=AODP throttled::${line}`);
    return line;
  }

  return { getJson, report, stats };
}
