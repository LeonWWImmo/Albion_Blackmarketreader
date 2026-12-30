// One guide in a list: a small picture of the tool, its name and what it is good for.
import { Link } from "react-router-dom";
import { assetUrl } from "@shared/assets/assets";
import { premiumVisible } from "@shared/premium/visible";
import { TOOL_CONTENT, type GUIDES } from "@shared/content/toolContentData";

/** The guides by what a player wants to do. */
export const GROUPS: { title: string; text: string; tools: string[] }[] = [
  { title: "Buy and sell", text: "No crafting, no levels. Buy something here, sell it there.", tools: ["dashboard", "city-flipper", "enchant-flipper"] },
  { title: "Craft gear", text: "Make weapons, armor and bags, and know before if it pays.", tools: ["bm-crafter", "crafting-calculator", "city-crafter", "focus-planner"] },
  { title: "Refine and cook", text: "Turn raw things into something that sells every day.", tools: ["refining-calculator", "food-potion-crafter"] },
  { title: "Look up prices", text: "What does it cost, and is that a good price?", tools: ["prices", "gold-tracker"] },
  { title: "Play in a guild", text: "Share loot, see who plays, pay back lost gear.", tools: ["loot-split", "guild"] }
];

export function GuideRow({ guide }: { guide: (typeof GUIDES)[number] }) {
  return (
    <Link className="gu-row" to={`/guides/${guide.slug}`}>
      <img src={assetUrl(`video/${guide.toolSlug}-demo-s.webp`)} alt="" loading="lazy" decoding="async" width={480} height={270} />
      <span>
        <small>{guide.toolLabel}{guide.premium || (guide.premiumTool && premiumVisible()) ? <em>Premium</em> : null}</small>
        <b>{TOOL_CONTENT[guide.toolSlug].quick.want}</b>
      </span>
    </Link>
  );
}
