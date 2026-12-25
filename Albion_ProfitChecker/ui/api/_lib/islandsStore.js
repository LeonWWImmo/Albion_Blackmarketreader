// The islands tables in Supabase (supabase/migrations/*_islands.sql), read and written with the
// service role key: RLS gives the browser no access, everything goes through api/islands.js.
import { createClient } from "@supabase/supabase-js";

const UNIQUE_VIOLATION = "23505";
const RANK_FIELDS = "id, user_id, name, look, value";

/** Throws on a Supabase error, returns the data otherwise. */
function must({ data, error }) {
  if (error) throw Object.assign(new Error(`database: ${error.message}`), { code: error.code });
  return data;
}
async function count(query) {
  const { count: n, error } = await query;
  if (error) throw new Error(`database: ${error.message}`);
  return n ?? 0;
}

export function createIslandsStore(db) {
  const islands = () => db.from("islands");
  const guilds = () => db.from("island_guilds");
  const members = () => db.from("island_guild_members");
  /** False when the player is on a guild island of this server already (the primary key). */
  const addMember = async (guild, { user_id, name, role = "member" }) => {
    const result = await members().insert({ user_id, region: guild.region, guild_id: guild.id, name, role });
    if (result.error?.code === UNIQUE_VIOLATION) return false;
    must(result);
    return true;
  };
  return {
    /** A player's plan; without its data when it is still the one saved at `have` (ms). */
    async getIsland(userId, region, have = 0) {
      const find = (fields) => islands().select(fields).eq("user_id", userId).eq("region", region).maybeSingle();
      if (have) {
        const row = must(await find("updated_at"));
        if (!row || Date.parse(row.updated_at) === have) return row;
      }
      return must(await find("data, updated_at"));
    },
    async islandById(id) {
      return must(await islands().select("user_id, region, name, look, data").eq("id", id).maybeSingle());
    },
    /** Saves over the plan of `base` (ms), or a first one; false when another one was saved since. */
    async saveIsland(row, base) {
      if (base) {
        const over = await islands().update(row).eq("user_id", row.user_id).eq("region", row.region).eq("updated_at", new Date(base).toISOString()).select("id");
        if (must(over).length) return true;
      }
      const first = await islands().insert(row);
      if (first.error?.code === UNIQUE_VIOLATION) return false;
      must(first);
      return true;
    },
    /** The most valuable islands, of everyone or of these players. */
    async ranking(region, limit, userIds) {
      let query = islands().select(RANK_FIELDS).eq("region", region).gt("value", 0);
      if (userIds) query = query.in("user_id", userIds);
      return must(await query.order("value", { ascending: false }).order("id").limit(limit));
    },
    async ownRank(userId, region) {
      const row = must(await islands().select(RANK_FIELDS).eq("user_id", userId).eq("region", region).gt("value", 0).maybeSingle());
      if (!row) return null;
      return { row, rank: 1 + (await count(islands().select("id", { count: "exact", head: true }).eq("region", region).gt("value", row.value))) };
    },

    /** The guild island this player is on, with everyone on it, or null. Its plan (`data`) only on request: it can be big. */
    async guildOf(userId, region, { plan = false } = {}) {
      const mine = must(await members().select(`guild:island_guilds (id, region, name, city, code, v${plan ? ", data" : ""})`).eq("user_id", userId).eq("region", region).maybeSingle());
      if (!mine) return null;
      return { guild: mine.guild, members: must(await members().select("user_id, name, role").eq("guild_id", mine.guild.id)) };
    },
    /** Player -> name of their guild island. */
    async guildNames(userIds, region) {
      if (!userIds.length) return new Map();
      const rows = must(await members().select("user_id, guild:island_guilds (name)").eq("region", region).in("user_id", userIds));
      return new Map(rows.map((r) => [r.user_id, r.guild.name]));
    },
    async guildByCode(code) {
      return code ? must(await guilds().select("id, region").eq("code", code).maybeSingle()) : null;
    },
    async countMembers(guildId) {
      return count(members().select("user_id", { count: "exact", head: true }).eq("guild_id", guildId));
    },
    async createGuild(row, leader) {
      const guild = must(await guilds().insert(row).select("id, region").single());
      if (await addMember(guild, { ...leader, role: "leader" })) return true;
      must(await guilds().delete().eq("id", guild.id));
      return false;
    },
    addMember,
    async removeMember(guildId, userId) {
      must(await members().delete().eq("guild_id", guildId).eq("user_id", userId));
    },
    async setRole(guildId, userId, role) {
      must(await members().update({ role }).eq("guild_id", guildId).eq("user_id", userId));
    },
    async setCode(guildId, code) {
      must(await guilds().update({ code }).eq("id", guildId));
    },
    async deleteGuild(guildId) {
      must(await guilds().delete().eq("id", guildId));
    },
    /** Saves the shared plan when it is still at version `v`; the new version, or null. */
    async saveGuildDoc(guildId, v, data) {
      if (!Number.isInteger(v)) return null;
      const rows = must(await guilds().update({ data, v: v + 1, updated_at: new Date().toISOString() }).eq("id", guildId).eq("v", v).select("v"));
      return rows.length ? rows[0].v : null;
    }
  };
}

let shared = null;
/** The live store, or null without the server's Supabase key. */
export function liveIslandsStore() {
  const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key } = process.env;
  if (!shared && url && key) {
    const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    shared = { db, store: createIslandsStore(db) };
  }
  return shared;
}
