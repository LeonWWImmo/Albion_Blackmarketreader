// The round picture of a player with its ring, like the one in the game (core/avatar.js says what is on it).
import { avatarItem, ringLook } from "../core/avatar.js";
import { icon } from "../core/format.js";

/** `look`: { a: avatar, r: ring } from the killboard, or nothing for who linked no character. `small`: something in the corner. */
export const avatarHTML = (look, name, { cls = "", small = "" } = {}) =>
  `<span class="av9 ${ringLook(look?.r)} ${cls}"><i><img src="${icon(avatarItem(look?.a, name), 217)}" alt="" loading="lazy"></i>${small}</span>`;
