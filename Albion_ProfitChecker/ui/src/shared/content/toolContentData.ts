import contentData from "./toolContent.json";

/**
 * Shared types + lookups for the tool explainer copy.
 *
 * toolContent.json is the single source of truth: the compact ToolSummary block on each
 * tool page, the long-form guide pages, and the post-build SEO prerender all read it, so
 * the static HTML a crawler sees always matches what a visitor sees.
 */

export type ContentSection = {
  heading: string;
  paragraphs?: string[];
  list?: string[];
};

export type FaqItem = {
  q: string;
  a: string;
};

export type SummaryCard = {
  label: string;
  formula: string;
  text: string;
};

export type GuideMeta = {
  slug: string;
  h1: string;
  title: string;
  description: string;
  keywords: string;
  /** Display name of the tool this guide belongs to. */
  toolLabel: string;
  /** Where "Open the tool" goes, when it is not /<tool slug> (a guild tab guide opens /guild). */
  toolPath?: string;
  /** The guide this one is part of (each guild tab's guide belongs to "guild"). */
  parent?: string;
  /**
   * A premium tool that does this guide's job: once premium is visible (launch, or the preview flag)
   * the guide opens it instead of the free tool and says so in `note`. Hidden until then.
   */
  premiumTool?: { label: string; path: string; note: string };
  /** The guide of a premium tool: hidden (no list, no page, no prerender) until premium is visible. */
  premium?: boolean;
};

/** One picture step of a guide's quick start. Paths are relative to the site root. */
export type QuickStep = {
  title: string;
  text: string;
  image: string;
};

/** The part of a guide that is for beginners: everything above its folded details. */
export type QuickStart = {
  /** What the tool is good for, as the reader would say it: the big heading. */
  want: string;
  tagline: string;
  video: string;
  poster: string;
  steps: QuickStep[];
  /** A made-up case with numbers. */
  example: string;
  /** The words of the page to explain: keys of guideWords.json. */
  words: string[];
};

export type ToolContentEntry = {
  title: string;
  quick: QuickStart;
  guide: GuideMeta;
  summary: {
    intro: string;
    cards: SummaryCard[];
    tipsHeading: string;
    tips: string[];
  };
  sections: ContentSection[];
  faq: FaqItem[];
};

export const TOOL_CONTENT = contentData as unknown as Record<string, ToolContentEntry>;

/** Tool page slugs that have an explainer, e.g. "crafting-calculator". */
export type ToolSlug = keyof typeof contentData;

/** Every guide, in the order they appear in the content file. */
export const GUIDES = Object.entries(TOOL_CONTENT).map(([toolSlug, entry]) => ({
  toolSlug,
  ...entry.guide
}));

/** The guides that are part of `toolSlug`'s guide (the guild tabs' guides of the guild guide). */
export const childGuides = (toolSlug: string) => GUIDES.filter((g) => g.parent === toolSlug);

/** Looks up a guide (and its body) by its URL slug. */
export function findGuideBySlug(slug: string): { toolSlug: string; entry: ToolContentEntry } | null {
  for (const [toolSlug, entry] of Object.entries(TOOL_CONTENT)) {
    if (entry.guide.slug === slug) return { toolSlug, entry };
  }
  return null;
}
