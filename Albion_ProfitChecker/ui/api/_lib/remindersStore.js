// The tables of the reminders and the Discord channels (supabase/migrations/*_reminders.sql and
// *_guild_channels.sql), service role only, and the same in
// memory for the tests and `npm run dev`.
const UNIQUE_VIOLATION = "23505";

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
