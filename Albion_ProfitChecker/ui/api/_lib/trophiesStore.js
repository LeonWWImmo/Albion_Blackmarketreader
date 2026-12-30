// The tables of the battle trophies (supabase/migrations/*_battle_trophies.sql), service role only,
// and the same in memory for the tests and `npm run dev`.
import { rowsOrNone } from "./islandsStore.js";
import { KEEP, lookOf } from "./trophies.js";

function must({ data, error }) {
  if (error) throw Object.assign(new Error(`database: ${error.message}`), { code: error.code });
  return data;
}

export function trophyStoreOn(db) {
  const fighters = () => db.from("island_fighters");
  const kills = () => db.from("island_kills");
  const fameDays = () => db.from("island_fame_days");
  return {
    async fighterOf(userId, region) {
      return must(await fighters().select("*").match({ user_id: userId, region }).maybeSingle());
    },
    async fighterBy(region, playerId) {
      return must(await fighters().select("*").match({ region, player_id: playerId }).maybeSingle());
    },
    /** Links a character; it keeps its trophies when it moves to another account, the player's old one goes. */
    async linkFighter(row) {
      const { user_id, region, player_id } = row;
      must(await fighters().delete().match({ user_id, region }).neq("player_id", player_id));
      must(await fighters().upsert(row, { onConflict: "region,player_id" }));
    },
    async unlinkFighter(userId, region) {
      must(await fighters().delete().match({ user_id: userId, region }));
    },
    async changeFighter({ region, player_id }, change) {
      must(await fighters().update(change).match({ region, player_id }));
    },
    /** The avatar and ring; an extra, left out until supabase/migrations/*_island_avatars.sql ran. */
    async changeLook({ region, player_id }, look) {
      await rowsOrNone(fighters().update(look).match({ region, player_id }));
    },
    /** Player -> { a: avatar, r: ring }, for those whose linked character is known. */
    async looks(userIds, region) {
      if (!userIds.length) return new Map();
      const rows = await rowsOrNone(fighters().select("user_id, avatar, ring").eq("region", region).in("user_id", userIds));
      return new Map(rows.filter(lookOf).map((f) => [f.user_id, lookOf(f)]));
    },
    /** Changes a row that is still the one read; false when somebody was faster. */
    async claimFighter({ region, player_id, tried_at }, change) {
      return must(await fighters().update(change).match({ region, player_id, tried_at }).select("player_id")).length > 0;
    },
    /** Characters not asked since `before` whose player was here after `seen`, the longest waiting first. */
    async waitingFighters(before, seen, limit) {
      return must(await fighters().select("*").lt("tried_at", before).gt("seen_at", seen).order("tried_at").limit(limit));
    },
    /** A character's kills, the best first. */
    async kills(region, playerId) {
      return must(await kills().select("*").match({ region, player_id: playerId }).order("fame", { ascending: false }).limit(2 * KEEP));
    },
    /** A character's whole kill fame day by day, the oldest first: [{ d, f }]. */
    async fameDays(region, playerId) {
      const rows = await rowsOrNone(fameDays().select("day, fame").match({ region, player_id: playerId }).order("day", { ascending: false }).limit(400));
      return rows.reverse().map((x) => ({ d: x.day, f: Number(x.fame) }));
    },
    async noteFame(row) {
      await rowsOrNone(fameDays().upsert(row, { onConflict: "region,player_id,day" }));
    },
    async addKills(rows) {
      must(await kills().upsert(rows, { onConflict: "region,event_id", ignoreDuplicates: true }));
    },
    async changeKill(region, id, data) {
      must(await kills().update({ data }).match({ region, event_id: id }));
    },
    async removeKills(region, ids) {
      must(await kills().delete().eq("region", region).in("event_id", ids));
    },
    /** `limit` of the best kills of a server from the `from`th on, since `since` (or ever), each with its fighter and, when open to everyone, the island. */
    async bestKills(region, since, from, limit) {
      let query = kills().select("*, fighter:island_fighters (user_id, name, verified_at)").eq("region", region);
      if (since) query = query.gte("at", since);
      const rows = must(await query.order("fame", { ascending: false }).order("event_id").range(from, from + limit - 1));
      const users = [...new Set(rows.map((r) => r.fighter.user_id))];
      const open = users.length ? must(await db.from("islands").select("id, user_id").eq("region", region).eq("look", "public").in("user_id", users)) : [];
      const isle = new Map(open.map((i) => [i.user_id, i.id]));
      return rows.map((r) => ({ ...r, island: isle.get(r.fighter.user_id) ?? null }));
    }
  };
}

/** `islandOf(userId, region)`: the id of a player's island that is open to everyone, or null. */
export function memoryTrophyStore(islandOf = async () => null) {
  let fighters = [];
  let kills = [];
  let days = [];
  const at = (f) => fighters.find((x) => x.region === f.region && x.player_id === f.player_id);
  const drop = (test) => {
    const other = (f) => (x) => x.region !== f.region || x.player_id !== f.player_id;
    for (const f of fighters.filter(test)) {
      kills = kills.filter(other(f));
      days = days.filter(other(f));
    }
    fighters = fighters.filter((f) => !test(f));
  };
  const best = (list) => structuredClone([...list].sort((a, b) => b.fame - a.fame));
  return {
    async fighterOf(userId, region) {
      return structuredClone(fighters.find((f) => f.user_id === userId && f.region === region) ?? null);
    },
    async fighterBy(region, playerId) {
      return structuredClone(at({ region, player_id: playerId }) ?? null);
    },
    async linkFighter(row) {
      drop((f) => f.user_id === row.user_id && f.region === row.region && f.player_id !== row.player_id);
      if (at(row)) Object.assign(at(row), row);
      else fighters.push({ checked_at: null, avatar: null, ring: null, ...row });
    },
    async unlinkFighter(userId, region) {
      drop((f) => f.user_id === userId && f.region === region);
    },
    async changeFighter(fighter, change) {
      Object.assign(at(fighter) ?? {}, change);
    },
    async changeLook(fighter, look) {
      Object.assign(at(fighter) ?? {}, look);
    },
    async looks(userIds, region) {
      return new Map(fighters.filter((f) => f.region === region && userIds.includes(f.user_id) && lookOf(f)).map((f) => [f.user_id, lookOf(f)]));
    },
    async claimFighter(fighter, change) {
      const now = at(fighter);
      if (now?.tried_at !== fighter.tried_at) return false;
      Object.assign(now, change);
      return true;
    },
    async waitingFighters(before, seen, limit) {
      return structuredClone(fighters.filter((f) => f.tried_at < before && f.seen_at > seen).slice(0, limit));
    },
    async kills(region, playerId) {
      return best(kills.filter((k) => k.region === region && k.player_id === playerId));
    },
    async fameDays(region, playerId) {
      return days.filter((x) => x.region === region && x.player_id === playerId).sort((a, b) => a.day.localeCompare(b.day)).map((x) => ({ d: x.day, f: x.fame }));
    },
    async noteFame(row) {
      days = [...days.filter((x) => x.region !== row.region || x.player_id !== row.player_id || x.day !== row.day), row];
    },
    async addKills(rows) {
      for (const row of rows) if (!kills.some((k) => k.region === row.region && k.event_id === row.event_id)) kills.push(structuredClone(row));
    },
    async changeKill(region, id, data) {
      const row = kills.find((k) => k.region === region && k.event_id === id);
      if (row) row.data = structuredClone(data);
    },
    async removeKills(region, ids) {
      kills = kills.filter((k) => k.region !== region || !ids.includes(k.event_id));
    },
    async bestKills(region, since, from, limit) {
      const rows = best(kills.filter((k) => k.region === region && (!since || k.at >= since))).slice(from, from + limit);
      return Promise.all(rows.map(async (r) => ({ ...r, fighter: at(r), island: await islandOf(at(r).user_id, region) })));
    }
  };
}
