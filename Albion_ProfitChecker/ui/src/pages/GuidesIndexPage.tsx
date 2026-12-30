import { childGuides, GUIDES, TOOL_CONTENT } from "@shared/content/toolContentData";
import { assetUrl } from "@shared/assets/assets";
import { SiteShell } from "@shared/ui/SiteShell";
import { Link } from "react-router-dom";
import { premiumVisible } from "../shared/premium/visible";
import { useSeo } from "../shared/seo/useSeo";
import { GROUPS, GuideRow } from "./GuideRow";
import "./guides.css";

const START = "dashboard";

export function GuidesIndexPage() {
  useSeo({
    title: "Albion Online Crafting & Market Guides | Blackmarket Reader",
    description:
      "Free Albion Online guides on crafting profit, refining, cooking and alchemy, Black Market crafting and flipping and the gold price, with the exact formulas the tools use.",
    keywords: "Albion Online guides, Albion crafting guide, Albion refining guide, Albion black market guide",
    canonical: "https://blackmarketreader.com/guides"
  });

  const shown = GUIDES.filter((guide) => !guide.parent && (!guide.premium || premiumVisible()));
  // a guide that is in no group shows under the last one
  const placed = new Set(GROUPS.flatMap((group) => group.tools));
  const start = TOOL_CONTENT[START];

  return (
    <SiteShell>
      <main className="gu is-index">
        <header className="gu-head">
          <h1><small>Albion Online guides</small>What do you want to do?</h1>
          <p>Every guide: a short clip, three steps with pictures, and the words explained.</p>
        </header>

        <Link className="gu-start" to={`/guides/${start.guide.slug}`}>
          <span>
            <small>New here? Start with this one</small>
            <b>{start.quick.want}</b>
            <span>{start.quick.tagline}</span>
            <strong>Show me how <i aria-hidden="true">&rarr;</i></strong>
          </span>
          <img src={assetUrl(start.quick.poster)} alt="" decoding="async" width={1280} height={720} />
        </Link>

        {GROUPS.map((group, i) => {
          const guides = [
            ...group.tools.flatMap((tool) => shown.filter((g) => g.toolSlug === tool)),
            ...(i === GROUPS.length - 1 ? shown.filter((g) => !placed.has(g.toolSlug)) : [])
          ];
          return (
            <section key={group.title} className="gu-group" aria-label={group.title}>
              <div>
                <h2>{group.title}</h2>
                <p>{group.text}</p>
              </div>
              <ul className="gu-list">
                {guides.map((guide) => {
                  const tabs = childGuides(guide.toolSlug);
                  return (
                    <li key={guide.slug}>
                      <GuideRow guide={guide} />
                      {/* a guide for each tab of the guild tools */}
                      {tabs.length ? (
                        <ul className="gu-tabs">
                          {tabs.map((g) => <li key={g.slug}><Link to={`/guides/${g.slug}`}>{g.toolLabel.replace(/^Guild /, "")}</Link></li>)}
                        </ul>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </main>
    </SiteShell>
  );
}
