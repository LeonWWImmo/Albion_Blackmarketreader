// The tables of the reminders and the Discord channels (supabase/migrations/*_reminders.sql and
// *_guild_channels.sql, *_discord_links.sql), service role only, and the same in
// memory for the tests and `npm run dev`.
const UNIQUE_VIOLATION = "23505";
/** What the database says when a table is not there (yet): supabase/migrations/*_discord_links.sql. */
const MISSING = new Set(["42P01", "PGRST205"]);

function must({ data, error }) {
  if (error) throw Object.assign(new Error(`database: ${error.message}`), { code: error.code });
  return data;
}

export function reminderStoreOn(db) {
  const channels = () => db.from("player_channels");
  const codes = () => db.from("channel_codes");
  const devices = () => db.from("push_devices");
  const reminders = () => db.from("island_reminders");
  const guildChannels = () => db.from("guild_channels");
  const guildCodes = () => db.from("guild_channel_codes");
  const links = () => db.from("discord_links");
  return {
    /** A player's channel by { user_id }, { discord_id } or { channel_id }, or null. */
    async findChannel(by) {
      return must(await channels().select("*").match(by).maybeSingle());
    },
    /** False when the player or the Discord account has one already. */
    async addChannel(row) {
      const result = await channels().insert(row);
      if (result.error?.code === UNIQUE_VIOLATION) return false;
      must(result);
      return true;
    },
    async removeChannel(channelId) {
      must(await channels().delete().eq("channel_id", channelId));
    },
    async saveCode(row) {
      must(await codes().upsert(row, { onConflict: "user_id" }));
    },
    async findCode(code) {
      return must(await codes().select("user_id, expires_at").eq("code", code).maybeSingle());
    },
    async removeCode(userId) {
      must(await codes().delete().eq("user_id", userId));
    },
    /** A guild island's channel by { guild_id }, { channel_id } or { code }, or null. */
    async findGuildChannel(by) {
      return must(await guildChannels().select("*").match(by).maybeSingle());
    },
    /** False when the guild has one already. */
    async addGuildChannel(row) {
      const result = await guildChannels().insert(row);
      if (result.error?.code === UNIQUE_VIOLATION) return false;
      must(result);
      return true;
    },
    async setGuildCode(guildId, code) {
      must(await guildChannels().update({ code }).eq("guild_id", guildId));
    },
    async removeGuildChannel(channelId) {
      must(await guildChannels().delete().eq("channel_id", channelId));
    },
    /** The one-time code that makes a guild's channel. */
    async saveGuildCode(row) {
      must(await guildCodes().upsert(row, { onConflict: "guild_id" }));
    },
    async findGuildCode(code) {
      return must(await guildCodes().select("guild_id, name, expires_at").eq("code", code).maybeSingle());
    },
    async removeGuildCode(guildId) {
      must(await guildCodes().delete().eq("guild_id", guildId));
    },
    /**
     * Which accounts are who on Discord, by { user_id } or { discord_id }: null when unknown, undefined while the table is not
     * there. A player with a channel of their own is known by it.
     */
    async findLink(by) {
      const { data, error } = await links().select("user_id, discord_id").match(by).not("discord_id", "is", null).maybeSingle();
      if (error && !MISSING.has(error.code)) must({ error });
      if (data) return data;
      const channel = must(await channels().select("user_id, discord_id").match(by).maybeSingle());
      return channel ?? (error ? undefined : null);
    },
    /** The Discord accounts of these players: Map(user id -> discord id). */
    async discordOf(userIds) {
      if (!userIds.length) return new Map();
      const [own, linked] = await Promise.all([channels().select("user_id, discord_id").in("user_id", userIds), links().select("user_id, discord_id").in("user_id", userIds).not("discord_id", "is", null)]);
      return new Map([...must(own), ...(MISSING.has(linked.error?.code) ? [] : must(linked))].map((r) => [r.user_id, r.discord_id]));
    },
    /** The code that says who somebody is, for a while: { user_id, code, guild_id, expires_at }. */
    async saveLinkCode(row) {
      must(await links().upsert(row, { onConflict: "user_id" }));
    },
    async findLinkCode(code) {
      const { data, error } = await links().select("user_id, guild_id, expires_at").eq("code", code).maybeSingle();
      if (MISSING.has(error?.code)) return null;
      return must({ data, error });
    },
    /** A Discord account belongs to one player: the last one who showed a code from the site. */
    async saveLink(userId, discordId) {
      must(await links().update({ discord_id: null }).eq("discord_id", discordId).neq("user_id", userId));
      must(await links().upsert({ user_id: userId, discord_id: discordId, code: null, guild_id: null, expires_at: null }, { onConflict: "user_id" }));
    },
    async removeLink(userId) {
      const { error } = await links().delete().eq("user_id", userId);
      if (error && !MISSING.has(error.code)) must({ error });
    },
    /** The player's devices, newest first. */
    async listDevices(userId) {
      return must(await devices().select("*").eq("user_id", userId).order("created_at", { ascending: false }));
    },
    async saveDevice(row) {
      must(await devices().upsert(row, { onConflict: "endpoint" }));
    },
    async removeDevice(endpoint, userId) {
      must(await devices().delete().match({ endpoint, user_id: userId }));
    },
    async getReminder(userId, region) {
      return must(await reminders().select("*").match({ user_id: userId, region }).maybeSingle());
    },
    async saveReminder(row) {
      must(await reminders().upsert(row, { onConflict: "user_id,region" }));
    },
    /** What is due at `now` (ISO), the longest waiting first. */
    async dueReminders(now, limit) {
      return must(await reminders().select("*").lte("next_at", now).order("next_at").limit(limit));
    },
    /** Changes a row that is still the one read; false when the player or another run was faster. */
    async changeReminder(row, change) {
      return must(await reminders().update(change).match({ user_id: row.user_id, region: row.region, updated_at: row.updated_at }).select("user_id")).length > 0;
    }
  };
}

export function memoryReminderStore() {
  let channels = [];
  let guildChannels = [];
  const guildCodes = new Map();
  const links = new Map();
  const codes = new Map();
  const devices = new Map();
  const reminders = new Map();
  const key = (r) => `${r.user_id}|${r.region}`;
  const has = (row, by) => Object.entries(by).every(([k, v]) => row[k] === v);
  return {
    async findChannel(by) {
      return structuredClone(channels.find((c) => has(c, by)) ?? null);
    },
    async addChannel(row) {
      if (channels.some((c) => c.user_id === row.user_id || c.discord_id === row.discord_id)) return false;
      channels.push({ ...row });
      return true;
    },
    async removeChannel(channelId) {
      channels = channels.filter((c) => c.channel_id !== channelId);
    },
    async saveCode(row) {
      codes.set(row.user_id, { ...row });
    },
    async findCode(code) {
      return [...codes.values()].find((c) => c.code === code) ?? null;
    },
    async removeCode(userId) {
      codes.delete(userId);
    },
    async findGuildChannel(by) {
      return structuredClone(guildChannels.find((c) => has(c, by)) ?? null);
    },
    async addGuildChannel(row) {
      if (guildChannels.some((c) => c.guild_id === row.guild_id)) return false;
      guildChannels.push({ ...row });
      return true;
    },
    async setGuildCode(guildId, code) {
      for (const c of guildChannels) if (c.guild_id === guildId) c.code = code;
    },
    async removeGuildChannel(channelId) {
      guildChannels = guildChannels.filter((c) => c.channel_id !== channelId);
    },
    async saveGuildCode(row) {
      guildCodes.set(row.guild_id, { ...row });
    },
    async findGuildCode(code) {
      return [...guildCodes.values()].find((c) => c.code === code) ?? null;
    },
    async removeGuildCode(guildId) {
      guildCodes.delete(guildId);
    },
    async findLink(by) {
      const row = [...links.values()].find((l) => l.discord_id && has(l, by)) ?? channels.find((c) => has(c, by));
      return row ? { user_id: row.user_id, discord_id: row.discord_id } : null;
    },
    async discordOf(userIds) {
      return new Map([...channels, ...[...links.values()].filter((l) => l.discord_id)].filter((r) => userIds.includes(r.user_id)).map((r) => [r.user_id, r.discord_id]));
    },
    async saveLinkCode(row) {
      links.set(row.user_id, { ...links.get(row.user_id), ...row });
    },
    async findLinkCode(code) {
      return structuredClone([...links.values()].find((l) => l.code === code) ?? null);
    },
    async saveLink(userId, discordId) {
      for (const l of links.values()) if (l.discord_id === discordId) l.discord_id = null;
      links.set(userId, { user_id: userId, discord_id: discordId, code: null });
    },
    async removeLink(userId) {
      links.delete(userId);
    },
    async listDevices(userId) {
      return [...devices.values()].filter((d) => d.user_id === userId).reverse();
    },
    async saveDevice(row) {
      devices.set(row.endpoint, { ...row });
    },
    async removeDevice(endpoint, userId) {
      if (devices.get(endpoint)?.user_id === userId) devices.delete(endpoint);
    },
    async getReminder(userId, region) {
      return structuredClone(reminders.get(`${userId}|${region}`) ?? null);
    },
    async saveReminder(row) {
      reminders.set(key(row), structuredClone(row));
    },
    async dueReminders(now, limit) {
      return structuredClone([...reminders.values()].filter((r) => r.next_at && r.next_at <= now).slice(0, limit));
    },
    async changeReminder(row, change) {
      const at = reminders.get(key(row));
      if (!at || at.updated_at !== row.updated_at) return false;
      Object.assign(at, structuredClone(change));
      return true;
    }
  };
}
