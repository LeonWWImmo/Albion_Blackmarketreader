/** The guide bar's texts, one entry per tool of toolContent.json (vite.config.ts, guideLinks). */
declare module "virtual:guide-links" {
  const links: Record<string, { slug: string; h1: string; description: string }>;
  export default links;
}
