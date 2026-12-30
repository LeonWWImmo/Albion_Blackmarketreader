// A guild's banner on its pole. Albion gives out no crests, so the cloth's colour comes from the name:
// the same guild always flies the same one.
import type { CSSProperties } from "react";
import { shortPrice } from "../price-checker/ui/format";
import type { TopGuild } from "./api";
import "./banner.css";

export function clothOf(name: string): CSSProperties {
  let sum = 7;
  for (const letter of name) sum = (sum * 31 + letter.charCodeAt(0)) >>> 0;
  return { "--cloth": sum % 360 } as CSSProperties;
}

export function Banner({ guild, rank }: { guild: TopGuild; rank: number }) {
  return (
    <span className="bn" style={clothOf(guild.name)}>
      <span className="bn-cloth">
        <i>{rank}</i>
        <b className="gd-guild-name">{guild.name}</b>
        <small>{guild.allianceTag ? `[${guild.allianceTag}]` : "no alliance"}</small>
        <strong>{shortPrice(guild.killFame)}</strong>
        <small>kill fame</small>
        <small>{guild.kills.toLocaleString("en-US")} kills</small>
        <small>{guild.deaths.toLocaleString("en-US")} deaths</small>
      </span>
    </span>
  );
}
