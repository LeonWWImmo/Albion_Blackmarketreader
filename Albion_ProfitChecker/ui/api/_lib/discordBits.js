// Small pieces of Discord messages the buttons and forms share.
export const EPHEMERAL = 1 << 6;
export const NO_PINGS = { parse: [] };
export const row = (...components) => ({ type: 1, components });
export const button = (custom_id, label, style) => ({ type: 2, custom_id, label, style });
/** An answer only the one who pressed sees. */
export const say = (content, ...components) => ({ type: 4, data: { content, components, flags: EPHEMERAL, allowed_mentions: NO_PINGS } });
/** The form for a code from the site; discordChannels.js reads it. */
export const askCode = (title, label) => ({
  type: 9,
  data: {
    custom_id: "channel:code",
    title,
    components: [row({ type: 4, custom_id: "code", label, style: 1, min_length: 8, max_length: 12, placeholder: "ABCD-2345", required: true })]
  }
});
