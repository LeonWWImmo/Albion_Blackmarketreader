import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useNavigationType, useParams } from "react-router-dom";
import { childGuides, findGuideBySlug, GUIDES, TOOL_CONTENT } from "@shared/content/toolContentData";
import { assetUrl, onSmallGuideError, smallGuidePicture } from "@shared/assets/assets";
import words from "@shared/content/guideWords.json";
import { SiteShell } from "@shared/ui/SiteShell";
import { useSeo } from "../shared/seo/useSeo";
import { premiumVisible } from "../shared/premium/visible";
import { GuideClip } from "./GuideClip";
import { GROUPS, GuideRow } from "./GuideRow";
import "./guides.css";

const SITE = "https://blackmarketreader.com";
const WORDS = words as unknown as Record<string, [string, string]>;

/** Turns a heading into a stable anchor id, so old links to a section still land on it. */
function anchorId(heading: string): string {
  return heading
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * A guide picture full size over the page: closed by Escape, the button or a click anywhere. The
 * keyboard stays on its close button while it is open and goes back to the picture after.
 */
function ZoomedImage({ src, title, onClose }: { src: string; title: string; onClose: () => void }) {
  const close = useRef<HTMLButtonElement | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeRef.current();
      else if (e.key === "Tab") {
        // the close button is the only thing to reach in here
        e.preventDefault();
        close.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    close.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      opener?.focus({ preventScroll: true });
    };
  }, []);
  return (
    <div className="guide-zoom" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <button ref={close} type="button" className="guide-zoom-close" aria-label="Close" onClick={onClose}>
        ×
      </button>
      <figure onClick={onClose}>
        <img src={src} alt={title} />
        <figcaption>{title}</figcaption>
      </figure>
    </div>
  );
}

/**
 * A guide for somebody who has never seen the tool: what it is good for in one sentence, a clip, three
 * steps with pictures, an example with numbers and the words of the page in plain language. Folded away
 * below: the full explanation with the formulas and the FAQ (still in the page for search engines).
 */
export function GuidePage() {
  const { slug = "" } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const found = findGuideBySlug(slug);
  const [zoom, setZoom] = useState<{ src: string; title: string } | null>(null);

  /**
   * Back arrow. Returns to wherever the reader came from, but a visitor who landed here
   * straight from search has no in-app history — react-router marks that first entry with
   * key "default" — so fall back to the tool this guide covers rather than stepping out
   * of the site.
   */
  function goBack(toolPath: string) {
    if (location.key && location.key !== "default") navigate(-1);
    else navigate(toolPath);
  }

  // a guide opens at its top (also from the list), so the reader sees the page changed, and without the last one's
  // picture open. Back and forward keep the browser's place; a link to a section scrolls there below.
  const navigationType = useNavigationType();
  const shownSlug = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (shownSlug.current === slug) return;
    shownSlug.current = slug;
    setZoom(null);
    if (!location.hash && navigationType !== "POP") window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [slug]);

  // a link to a place on the page goes there (the browser looked before it was drawn), a folded one opens
  useEffect(() => {
    let id = "";
    try {
      id = decodeURIComponent(location.hash.slice(1));
    } catch {
      return; // a broken hash like "#100%" is not one of our anchors
    }
    const target = id ? document.getElementById(id) : null;
    if (target instanceof HTMLDetailsElement) target.open = true;
    target?.scrollIntoView({ block: "start", behavior: "instant" });
  }, [location.hash, slug]);

  // Hooks must run unconditionally, so SEO falls back to the index when the slug is unknown.
  const guide = found?.entry.guide;
  useSeo({
    title: guide?.title || "Albion Online Guides | Blackmarket Reader",
    description: guide?.description || "Free Albion Online crafting, refining and Black Market guides.",
    keywords: guide?.keywords,
    canonical: `${SITE}/guides/${guide?.slug || ""}`
  });

  // a premium tool's guide stays hidden until premium is visible
  if (!found || (found.entry.guide.premium && !premiumVisible())) return <Navigate to="/guides" replace />;

  const { toolSlug, entry } = found;
  const { sections, faq, quick } = entry;
  const premiumTool = premiumVisible() ? entry.guide.premiumTool : undefined;
  const toolLabel = premiumTool?.label ?? entry.guide.toolLabel;
  const toolPath = premiumTool?.path ?? entry.guide.toolPath ?? `/${toolSlug}`;
  // a guide with a guide per part (the guild tools and their tabs): all of them, on each of them
  const family = entry.guide.parent ?? toolSlug;
  const parts = childGuides(family);

  const others = GUIDES.filter((g) => g.slug !== entry.guide.slug && !g.parent && g.toolSlug !== family && (!g.premium || premiumVisible()));
  // the guides of the same kind first
  const kind = GROUPS.find((group) => group.tools.includes(family))?.tools ?? [];
  const next = [...others.filter((g) => kind.includes(g.toolSlug)), ...others.filter((g) => !kind.includes(g.toolSlug))].slice(0, 3);
  const open = (
    <Link className="gu-open" to={toolPath}>
      Open the {toolLabel}
      <span aria-hidden="true"> &rarr;</span>
    </Link>
  );

  return (
    <SiteShell right={open}>
      <main className="gu">
        <nav className="gu-crumbs" aria-label="Breadcrumb">
          <button type="button" onClick={() => goBack(toolPath)} aria-label={`Back to the ${toolLabel}`} title={`Back to the ${toolLabel}`}>
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M19 12H5M12 19l-7-7 7-7" /></svg>
          </button>
          <Link to="/guides">All guides</Link>
          <span aria-hidden="true">/</span>
          <b>{toolLabel}</b>
        </nav>

        <header className="gu-head">
          <h1>
            <small>{entry.guide.h1}</small>
            {quick.want}
          </h1>
          <p>{quick.tagline}</p>
          {premiumTool ? <p className="gu-note">{premiumTool.note}</p> : null}
        </header>

        <GuideClip key={slug} tool={toolSlug} src={quick.video} poster={quick.poster} label={`The ${toolLabel} in use`} />

        <section aria-labelledby="guide-steps-title">
          <h2 id="guide-steps-title">Do it yourself, in 3 steps</h2>
          <ol className="gu-steps">
            {quick.steps.map((step, i) => (
              <li key={step.title}>
                <div>
                  <i aria-hidden="true">{i + 1}</i>
                  <h3>{step.title}</h3>
                  <p>{step.text}</p>
                </div>
                {/* a click shows the picture big, to read what is on it */}
                <button type="button" onClick={() => setZoom({ src: assetUrl(step.image), title: step.title })} aria-label={`Show bigger: ${step.title}`}>
                  <img src={smallGuidePicture(step.image)} onError={onSmallGuideError} alt="" loading="lazy" decoding="async" width={1200} height={675} />
                </button>
              </li>
            ))}
          </ol>
          <div className="gu-go">{open}</div>
        </section>

        <div className="gu-pair">
          <section className="gu-example" aria-labelledby="guide-example-title">
            <h2 id="guide-example-title">An example</h2>
            <p>{quick.example.split(/(\+?\d[\d.]*\d%?|\d+%)/).map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part))}</p>
          </section>
          <section className="gu-words" aria-labelledby="guide-words-title">
            <h2 id="guide-words-title">What the words mean</h2>
            <dl>
              {quick.words.map((word) => (
                <div key={word}>
                  <dt>{WORDS[word][0]}</dt>
                  <dd>{WORDS[word][1]}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>

        {parts.length ? (
          <section aria-labelledby="guide-parts-title">
            <h2 id="guide-parts-title">{entry.guide.parent ? `More ${TOOL_CONTENT[family]?.guide.toolLabel ?? ""} guides` : "A guide for each tab"}</h2>
            <ul className="gu-list">
              {[...(entry.guide.parent ? [{ toolSlug: family, ...TOOL_CONTENT[family].guide }] : []), ...parts]
                .filter((g) => g.slug !== entry.guide.slug)
                .map((g) => <li key={g.slug}><GuideRow guide={g} /></li>)}
            </ul>
          </section>
        ) : null}

        <section className="gu-more" aria-labelledby="guide-details-title">
          <h2 id="guide-details-title">Want to know it exactly?</h2>
          <p className="gu-hint">You do not need this to start. Open what you are curious about.</p>
          <details className="site-fold" id="the-sums">
            <summary><h3>The sums behind the numbers</h3></summary>
            <div className="gu-sums">
              {entry.summary.cards.map((card) => (
                <article key={card.label}>
                  <h4>{card.label}</h4>
                  <code>{card.formula}</code>
                  <p>{card.text}</p>
                </article>
              ))}
            </div>
          </details>
          {sections.map((section) => (
            <details className="site-fold" key={section.heading} id={anchorId(section.heading)}>
              <summary><h3>{section.heading}</h3></summary>
              <div className="gu-text">
                {section.paragraphs?.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
                {section.list ? <ul>{section.list.map((item) => <li key={item}>{item}</li>)}</ul> : null}
              </div>
            </details>
          ))}
        </section>

        <section className="gu-more" aria-labelledby="faq">
          <h2 id="faq">Questions players ask</h2>
          {faq.map((item) => (
            <details className="site-fold" key={item.q}>
              <summary><h3>{item.q}</h3></summary>
              <div className="gu-text"><p>{item.a}</p></div>
            </details>
          ))}
        </section>

        <section aria-labelledby="guide-next-title">
          <h2 id="guide-next-title">Read next</h2>
          <ul className="gu-list">
            {next.map((g) => <li key={g.slug}><GuideRow guide={g} /></li>)}
          </ul>
          <p className="gu-all"><Link to="/guides">All guides</Link></p>
        </section>

        {zoom ? <ZoomedImage src={zoom.src} title={zoom.title} onClose={() => setZoom(null)} /> : null}
      </main>
    </SiteShell>
  );
}
