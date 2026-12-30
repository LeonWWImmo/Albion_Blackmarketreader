// A guide's clip with what happens in it beside it: a click on a line jumps there. It loads only when played.
import { useRef, useState } from "react";
import { assetUrl } from "@shared/assets/assets";
import clips from "@shared/content/guideClips.json";

type Mark = { at: number; title: string; step?: number };
const CLIPS = clips as Record<string, { seconds: number; marks: Mark[] }>;

export function GuideClip({ tool, src, poster, label }: { tool: string; src: string; poster: string; label: string }) {
  const video = useRef<HTMLVideoElement | null>(null);
  const [now, setNow] = useState(-1);
  const clip = CLIPS[tool];
  if (!clip) return null;

  const { marks, seconds } = clip;
  const playFrom = (at: number) => {
    const el = video.current;
    if (!el) return;
    // the first title starts with the clip, the others a moment before they show
    el.currentTime = Math.max(0, at - 0.1);
    void el.play().catch(() => undefined);
  };
  const started = now >= 0;
  const current = marks.filter((m) => m.at <= now + 0.15).length - 1;

  return (
    <section className="gu-watch" aria-label={label}>
      <div className="gu-film">
        <video
          ref={video}
          // its length as version: the browser keeps clips for a week, and the titles belong to this one
          src={`${assetUrl(src)}?v=${seconds}`}
          poster={assetUrl(poster)}
          width={1280}
          height={720}
          muted
          playsInline
          preload="none"
          controls={started}
          aria-label={label}
          onPlay={() => setNow((t) => Math.max(t, 0))}
          onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)}
        />
        {started ? null : (
          <button type="button" className="gu-play" onClick={() => playFrom(0)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
            <span>Watch it<small>{Math.round(seconds)} seconds, no sound</small></span>
          </button>
        )}
      </div>
      <ol className="gu-marks" aria-label="In this clip">
        {marks.map((m, i) => (
          <li key={m.at} className={m.step && m.step !== marks[i - 1]?.step ? "is-step" : undefined}>
            <button type="button" aria-current={started && i === current ? "true" : undefined} onClick={() => playFrom(m.at)}>
              <i>{m.step && m.step !== marks[i - 1]?.step ? m.step : ""}</i>
              <span>{m.title}</span>
              <time>{`0:${String(Math.floor(m.at)).padStart(2, "0")}`}</time>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
