// The islands store in memory: for the tests and `npm run dev` (no database key locally). Same
// methods and answers as islandsStore.js.
import { randomUUID } from "node:crypto";

export function createMemoryIslandsStore() {
  const islands = new Map();
  const guilds = new Map();
  let members = [];
  /** "id|day" -> { id, d, v, r } */
  const days = new Map();
  const key = (userId, region) => `${userId}|${region}`;
  const ranked = (region) => [...islands.values()].filter((r) => r.region === region && r.value > 0).sort((a, b) => b.value - a.value || a.id.localeCompare(b.id));
  const mine = (userId, region) => members.find((m) => m.user_id === userId && m.region === region);
  const addMember = async (guild, { user_id, name, role = "member" }) => {
    if (mine(user_id, guild.region)) return false;
    members.push({ user_id, region: guild.region, guild_id: guild.id, name, role });
    return true;
  };
  return {
    async getIsland(userId, region, have = 0) {
      const row = islands.get(key(userId, region));
      if (!row) return null;
      return structuredClone({ updated_at: row.updated_at, ...(Date.parse(row.updated_at) !== have && { data: row.data }) });
    },
    async islandById(id) {
      return structuredClone([...islands.values()].find((r) => r.id === id) ?? null);
    },
    async saveIsland(row, base) {
      const k = key(row.user_id, row.region);
      if (islands.has(k) && Date.parse(islands.get(k).updated_at) !== base) return false;
      islands.set(k, { id: randomUUID(), value: 0, ...islands.get(k), ...structuredClone(row) });
      return true;
    },
    async ranking(region, limit, userIds) {
      return ranked(region).filter((r) => !userIds || userIds.includes(r.user_id)).slice(0, limit);
    },
    async ownRank(userId, region) {
      const all = ranked(region);
      const row = all.find((r) => r.user_id === userId);
      return row ? { row, rank: 1 + all.filter((r) => r.value > row.value).length } : null;
    },
    async noteDays(day = new Date().toISOString().slice(0, 10)) {
      for (const region of new Set([...islands.values()].map((r) => r.region)))
        for (const row of ranked(region)) days.set(`${row.id}|${day}`, { id: row.id, d: day, v: row.value, r: 1 + ranked(region).filter((x) => x.value > row.value).length });
    },
    async stoodAt(ids, from, today) {
      const list = [...days.values()].filter((x) => ids.includes(x.id) && x.d >= from && x.d < today).sort((a, b) => a.d.localeCompare(b.d));
      return list.length ? { day: list[0].d, rows: list.filter((x) => x.d === list[0].d).map(({ id, v, r }) => ({ id, v, r })) } : null;
    },
    async daysOf(id) {
      return [...days.values()].filter((x) => x.id === id).sort((a, b) => a.d.localeCompare(b.d)).map(({ d, v, r }) => ({ d, v, r }));
    },
    async guildOf(userId, region, { plan = false } = {}) {
      const m = mine(userId, region);
      if (!m) return null;
      const { data, ...guild } = guilds.get(m.guild_id);
      return structuredClone({ guild: { ...guild, ...(plan && { data }) }, members: members.filter((x) => x.guild_id === m.guild_id) });
    },
    async guildById(id, { plan = false } = {}) {
      if (!guilds.has(id)) return null;
      const { data, ...guild } = guilds.get(id);
      return structuredClone({ guild: { ...guild, ...(plan && { data }) }, members: members.filter((x) => x.guild_id === id) });
    },
    async guildsWaiting(limit) {
      return [...guilds.values()].filter((g) => g.data?.rg?.some((r) => r.st === "open")).slice(0, limit).map((g) => g.id);
    },
    async guildNames(userIds, region) {
      return new Map(userIds.flatMap((id) => (mine(id, region) ? [[id, guilds.get(mine(id, region).guild_id).name]] : [])));
    },
    async guildByCode(code) {
      return [...guilds.values()].find((g) => code && g.code === code) ?? null;
    },
    async countMembers(guildId) {
      return members.filter((m) => m.guild_id === guildId).length;
    },
    async createGuild(row, leader) {
      const guild = { id: randomUUID(), data: null, v: 1, ...row };
      if (!(await addMember(guild, { ...leader, role: "leader" }))) return false;
      guilds.set(guild.id, guild);
      return true;
    },
    addMember,
    async removeMember(guildId, userId) {
      members = members.filter((m) => m.guild_id !== guildId || m.user_id !== userId);
    },
    async setRole(guildId, userId, role) {
      members.find((m) => m.guild_id === guildId && m.user_id === userId).role = role;
    },
    async setCode(guildId, code) {
      guilds.get(guildId).code = code;
    },
    async deleteGuild(guildId) {
      guilds.delete(guildId);
      members = members.filter((m) => m.guild_id !== guildId);
    },
    async saveGuildDoc(guildId, v, data) {
      const guild = guilds.get(guildId);
      if (!guild || guild.v !== v) return null;
      Object.assign(guild, { data: structuredClone(data), v: v + 1 });
      return guild.v;
    }
  };
}
