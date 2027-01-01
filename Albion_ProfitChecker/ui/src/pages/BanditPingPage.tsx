import { useEffect, useState, type CSSProperties } from "react";
import { RollNumber } from "@shared/paper/RollNumber";
import { DiscordIcon } from "@shared/ui/DiscordIcon";
import { SiteBar, SiteFoot } from "@shared/ui/SiteBar";
import "@shared/ui/siteShell.css";
import "./discord.css";
import "./bandit.css";

const INVITE = "https://discord.gg/HF2Ctg73m5";
const ROTATE_MS = 5000;
const MIN = 60_000;
// A Bandit Assault can start on every odd UTC hour except 09:00. The game announces it 15 min
// before (that is when the ping comes); the fight then runs 60 min.
const LEAD = 15 * MIN;
const FIGHT = 60 * MIN;
const WINDOWS = [1, 3, 5, 7, 11, 13, 15, 17, 19, 21, 23];

/** The next full odd UTC hour whose assault could still start (its start, H - 15 min, not passed yet). */
function nextWindow(now: number): number {
  const hour = new Date(now);
  hour.setUTCMinutes(0, 0, 0);
  for (let i = 0; i < 48; i++) {
    const at = hour.getTime() + i * 60 * MIN;
    if (WINDOWS.includes(new Date(at).getUTCHours()) && at - LEAD > now) return at;
  }
  return now;
}

const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/** "1:04:09" */
function countdown(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  return `${Math.floor(s / 3600)}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}`;
}

const JoinButton = () => <a className="dc-join" href={INVITE} target="_blank" rel="noopener noreferrer"><DiscordIcon />Get the Bandit Ping</a>;

type Stage = {
  readonly id: string;
  readonly label: string;
  readonly color: string;
  readonly title: string;
  /** minutes after the announcement this example is shown at */
  readonly at: number;
};

// The one Discord message of an assault edits itself through these.
const STAGES: ReadonlyArray<Stage> = [
  { id: "p1", label: "⚠️ Incoming", color: "#e0453a", title: "⚠️ Bandit Assault incoming", at: 2 },
  { id: "p2", label: "⚔️ Running", color: "#f08c2e", title: "⚔️ Bandit Assault running", at: 17 },
  { id: "p3", label: "⏳ Last phase", color: "#8b5cf6", title: "⏳ Bandit Assault · last phase", at: 62 }
];

const relative = (ms: number) => {
  const m = Math.round(Math.abs(ms) / MIN);
  return ms >= 0 ? `in ${m} minutes` : `${m} minutes ago`;
};

/** The ping as it looks in Discord, for the next possible window in the reader's own time. */
function PingCard({ stage, hour }: { stage: number; hour: number }) {
  const s = STAGES[stage];
  const begin = hour - LEAD;
  const now = begin + s.at * MIN;
  const ends = [hour, hour + 45 * MIN, hour + FIGHT];
  const lines = ["🔴 Warning · fight starts", "🟠 Fight · last phase", "🟣 Last phase · ends"];
  return (
    <div className="dc-msg">
      <span className="dc-face" aria-hidden="true">⚔</span>
      <div>
        <p className="dc-who"><b>Bandit Ping</b><i>APP</i><small>Today at {clock(now)}</small></p>
        <div className="dc-card" style={{ "--tone": s.color } as CSSProperties}>
          <b>{s.title}</b>
          <p className="dc-big">
            {stage === 0 ? `Starts ${relative(hour - now)}` : stage === 1 ? `Running since ${clock(hour)}, last phase ${relative(ends[1] - now)}` : `Ends ${relative(ends[2] - now)}`}
          </p>
          <p>🇪🇺 Europe, starts at {clock(hour)} your time</p>
          {lines.slice(0, stage + 1).map((line, i) => (
            <p key={line}>{i === stage ? <b>{line} {clock(ends[i])}</b> : <>{line} {clock(ends[i])}</>}</p>
          ))}
        </div>
      </div>
    </div>
  );
}

export function BanditPingPage() {
  const [now, setNow] = useState(() => Date.now());
  const [stage, setStage] = useState(0);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    document.title = "Bandit Assault Ping for Albion Online · Blackmarket Reader";
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // the preview walks through the stages by itself until someone clicks one
  useEffect(() => {
    if (touched || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setStage((i) => (i + 1) % STAGES.length), ROTATE_MS);
    return () => window.clearInterval(timer);
  }, [touched]);

  const hour = nextWindow(now);
  const upcoming = [0, 1, 2, 3].map((i) => {
    let at = hour;
    for (let n = 0; n < i; n++) at = nextWindow(at - LEAD + MIN);
    return at;
  });

  return (
    <div className="site bp">
      <SiteBar />
      <main className="dc">
        <section className="bp-top">
          <div>
            <h1>Bandit Assault?<br />Get pinged before it starts.</h1>
            <p>
              Europe and the Americas. One ping the moment the game announces a Bandit Assault, about 15 minutes before
              the fight. The message updates itself until it is over.
            </p>
            <JoinButton />
          </div>
          <div className="bp-next">
            <p>Next possible assault</p>
            <RollNumber steady value={countdown(hour - now)} />
            <p>at <b>{clock(hour)}</b> your time. The ping comes about 15 minutes earlier. Not every window has one.</p>
            <ul aria-label="Next possible starts">{upcoming.map((t) => <li key={t}>{clock(t)}</li>)}</ul>
          </div>
        </section>

        <h2>15 minutes warning, 60 minutes fight</h2>
        <div className="bp-bar" role="img" aria-label="Warning 15 minutes, fight 45 minutes, last phase 15 minutes">
          <span style={{ flex: 15 }}><b>Warning</b>15 min</span>
          <span style={{ flex: 45 }}><b>Fight</b>45 min</span>
          <span style={{ flex: 15 }}><b>Last phase</b>15 min</span>
          <i aria-hidden="true">ping</i>
        </div>
        <p className="bp-note">The ping arrives 1 to 4 minutes after the announcement, so you have about 10 minutes to get there.</p>

        <h2>What you get</h2>
        <div className="dc-window">
          <div className="dc-side" role="tablist" aria-label="Stages of an assault">
            <p className="dc-server">Blackmarket Reader</p>
            <small>Bandit</small>
            {STAGES.map((s, i) => (
              <button key={s.id} type="button" role="tab" aria-selected={i === stage} className={i === stage ? "is-on" : ""} onClick={() => { setTouched(true); setStage(i); }}>{s.label}</button>
            ))}
          </div>
          <div className="dc-main" role="tabpanel">
            <p className="dc-head"># bandit-ping<small>example, next window in your time</small></p>
            <div className="dc-feed" key={STAGES[stage].id}><PingCard stage={stage} hour={hour} /></div>
            {touched ? null : <i className="dc-time" key={stage} style={{ animationDuration: `${ROTATE_MS}ms` }} aria-hidden="true" />}
          </div>
        </div>

        <h2>How it works</h2>
        <ol className="bp-steps">
          <li><b>Players report it</b><p>Players running the Albion Data Client send the assault to the Albion Online Data Project.</p></li>
          <li><b>We watch every window</b><p>Europe and the Americas, around every time an assault can start, day and night.</p></li>
          <li><b>Discord pings you</b><p>One message per assault in #bandit-ping. It edits itself through the phases, no spam.</p></li>
        </ol>

        <section className="dc-know" aria-labelledby="bp-know">
          <h2 id="bp-know">Good to know</h2>
          <div>
        <details className="site-fold">
          <summary>How early is the ping?</summary>
          <p>
            The game announces an assault 15 minutes before the fight starts. The ping comes as soon as enough players
            have seen that announcement, usually within one to four minutes, so you have about ten minutes to get ready.
          </p>
        </details>
        <details className="site-fold">
          <summary>How do I get notified?</summary>
          <p>
            Join the Discord, open #bandit-ping and set its notifications to &ldquo;All Messages&rdquo;. Each assault
            is one message, so your phone buzzes once per assault.
          </p>
        </details>
        <details className="site-fold">
          <summary>Which servers?</summary>
          <p>Europe and the Americas. Asia is not covered yet.</p>
        </details>
        <details className="site-fold">
          <summary>Does it cost anything?</summary>
          <p>
            No. The Bandit Ping is free, like the Discord. It works because players share game data: if you run the{" "}
            <a href="https://www.albion-online-data.com/" target="_blank" rel="noopener noreferrer">
              Albion Data Client
            </a>
            , you help it, and every price tool here.
          </p>
        </details>
          </div>
        </section>
      </main>
      <SiteFoot />
    </div>
  );
}
