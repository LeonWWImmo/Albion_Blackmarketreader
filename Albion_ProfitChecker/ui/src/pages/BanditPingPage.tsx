import { useEffect, useState } from "react";
import "./community.css";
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
    if (WINDOWS.includes(new Date(at).getUTCHours()) && at - LEAD > now)
      return at;
  }
  return now;
}

const clock = (t: number) =>
  new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

function countdown(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h > 0 ? `${h}h ` : ""}${String(m).padStart(h > 0 ? 2 : 1, "0")}m ${String(sec).padStart(2, "0")}s`;
}

function DiscordLogo() {
  return (
    <svg className="cm-discord-logo" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="currentColor"
        d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z"
      />
    </svg>
  );
}

function JoinButton() {
  return (
    <a
      className="cm-join"
      href={INVITE}
      target="_blank"
      rel="noopener noreferrer"
    >
      <DiscordLogo />
      <span>Get the Bandit Ping</span>
      <span className="material-symbols-outlined" aria-hidden="true">
        north_east
      </span>
    </a>
  );
}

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
  {
    id: "p1",
    label: "⚠️ Incoming",
    color: "#e0453a",
    title: "⚠️ Bandit Assault incoming",
    at: 2,
  },
  {
    id: "p2",
    label: "⚔️ Running",
    color: "#f08c2e",
    title: "⚔️ Bandit Assault running",
    at: 17,
  },
  {
    id: "p3",
    label: "⏳ Last phase",
    color: "#8b5cf6",
    title: "⏳ Bandit Assault · last phase",
    at: 62,
  },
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
  const lines = [
    "🔴 Warning · fight starts",
    "🟠 Fight · last phase",
    "🟣 Last phase · ends",
  ];
  return (
    <div className="cm-msg">
      <div className="cm-avatar cm-avatar-bot bp-avatar" aria-hidden="true">
        ⚔
      </div>
      <div className="cm-msg-body">
        <div className="cm-msg-head">
          <b>Bandit Ping</b>
          <span className="cm-app">APP</span>
          <span className="cm-time">Today at {clock(now)}</span>
        </div>
        <div
          className="cm-card bp-card"
          style={{ ["--accent" as string]: s.color }}
        >
          <p className="cm-kicker">BANDIT PING · EU</p>
          <p className="bp-card-title">{s.title}</p>
          {stage === 0 && (
            <>
              <p className="cm-big">Starts {relative(hour - now)}</p>
              <p className="cm-line">
                At <b>{clock(hour)}</b> your time · get ready.
              </p>
            </>
          )}
          {stage === 1 && (
            <p className="cm-big">
              Running since {clock(hour)} · last phase {relative(ends[1] - now)}
            </p>
          )}
          {stage === 2 && (
            <p className="cm-big">Ends {relative(ends[2] - now)}</p>
          )}
          <div className="bp-fields">
            <p>
              <small>Server</small>🇪🇺 Europe
            </p>
            <p>
              <small>Starts</small>
              {clock(hour)}
            </p>
          </div>
          <p className="cm-muted">Timeline</p>
          {lines.slice(0, stage + 1).map((line, i) => (
            <p key={line} className={`cm-line${i === stage ? " bp-now" : ""}`}>
              {line} {clock(ends[i])}
            </p>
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
    document.title =
      "Bandit Assault Ping for Albion Online · Blackmarket Reader";
    document.body.classList.add("community-page");
    document.body.classList.remove(
      "landing-body",
      "dashboard-body",
      "bm-crafter",
      "panel-open",
    );
    return () => {
      document.body.classList.remove("community-page");
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // the preview walks through the stages by itself until someone clicks one
  useEffect(() => {
    if (
      touched ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const timer = window.setInterval(
      () => setStage((i) => (i + 1) % STAGES.length),
      ROTATE_MS,
    );
    return () => window.clearInterval(timer);
  }, [touched]);

  const hour = nextWindow(now);
  const upcoming = [0, 1, 2, 3].map((i) => {
    let at = hour;
    for (let n = 0; n < i; n++) at = nextWindow(at - LEAD + MIN);
    return at;
  });

  return (
    <>
      <div className="aurora-blob aurora-emerald" aria-hidden="true" />
      <div className="aurora-blob aurora-purple" aria-hidden="true" />

      <header className="community-header">
        <a className="brand" href="/">
          <span className="brand-name">RomulusKings Reader</span>
        </a>
        <nav className="community-nav">
          <a className="nav-link" href="/community">
            Community
          </a>
          <a
            className="nav-link"
            href={INVITE}
            target="_blank"
            rel="noopener noreferrer"
          >
            Discord
          </a>
        </nav>
      </header>

      <main className="cm-hero bp-hero" id="top">
        <p className="cm-eyebrow bp-eyebrow">ALBION ONLINE · FREE ON DISCORD</p>
        <h1 className="cm-title">
          Bandit Assault?
          <br />
          <span className="bp-title-hot">Get pinged before it starts.</span>
        </h1>
        <p className="cm-sub">
          Europe and the Americas. One ping the moment the game announces a
          Bandit Assault, about 15 minutes before the fight. The message updates
          itself until it is over.
        </p>
        <div className="bp-next" aria-live="off">
          <p className="bp-next-label">Next possible assault</p>
          <p className="bp-next-time">{countdown(hour - now)}</p>
          <p className="bp-next-sub">
            at <b>{clock(hour)}</b> your time · ping ~15 min earlier · not every
            window has one
          </p>
          <ul className="bp-windows" aria-label="Next possible starts">
            {upcoming.map((t, i) => (
              <li key={t} className={i === 0 ? "is-next" : undefined}>
                {clock(t)}
              </li>
            ))}
          </ul>
        </div>
        <div className="cm-cta bp-cta">
          <JoinButton />
        </div>
      </main>

      <section className="cm-preview" aria-label="What the ping looks like">
        <h2 className="cm-h2">What you get</h2>
        <div className="cm-window">
          <div
            className="cm-side"
            role="tablist"
            aria-label="Stages of an assault"
          >
            <p className="cm-server">Blackmarket Reader</p>
            <p className="cm-cat">🏴‍☠️ BANDIT</p>
            {STAGES.map((s, i) => (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={i === stage}
                className={`cm-chan${i === stage ? " is-active" : ""}`}
                onClick={() => {
                  setTouched(true);
                  setStage(i);
                }}
              >
                {s.label}
              </button>
            ))}
          </div>
          <div className="cm-main" role="tabpanel">
            <p className="cm-main-head">
              # bandit-ping
              <small>example, next window in your time</small>
            </p>
            <div className="cm-feed" key={STAGES[stage].id}>
              <PingCard stage={stage} hour={hour} />
            </div>
            {!touched && (
              <div className="cm-progress" aria-hidden="true">
                <span key={stage} />
              </div>
            )}
          </div>
        </div>
      </section>

      <section
        className="cm-preview bp-phases"
        aria-label="How an assault runs"
      >
        <h2 className="cm-h2">15 minutes warning, 60 minutes fight</h2>
        <div
          className="bp-bar"
          role="img"
          aria-label="Warning 15 minutes, fight 45 minutes, last phase 15 minutes"
        >
          <span className="bp-seg bp-seg-1" style={{ flex: 15 }}>
            <b>Warning</b>
            <small>15 min</small>
          </span>
          <span className="bp-seg bp-seg-2" style={{ flex: 45 }}>
            <b>Fight</b>
            <small>45 min</small>
          </span>
          <span className="bp-seg bp-seg-3" style={{ flex: 15 }}>
            <b>Last phase</b>
            <small>15 min</small>
          </span>
          <span className="bp-marker" aria-hidden="true">
            <i />
            ping
          </span>
        </div>
        <p className="bp-bar-note">
          The ping arrives 1 to 4 minutes after the announcement, so you have
          about 10 minutes to get there.
        </p>
      </section>

      <section className="cm-preview" aria-label="How it works">
        <h2 className="cm-h2">How it works</h2>
        <ol className="bp-steps">
          <li>
            <span aria-hidden="true">🛰️</span>
            <b>Players report it</b>
            <p>
              Players running the Albion Data Client send the assault to the
              Albion Online Data Project.
            </p>
          </li>
          <li>
            <span aria-hidden="true">👁️</span>
            <b>We watch every window</b>
            <p>
              Europe and the Americas, around every time an assault can start,
              day and night.
            </p>
          </li>
          <li>
            <span aria-hidden="true">🔔</span>
            <b>Discord pings you</b>
            <p>
              One message per assault in #bandit-ping. It edits itself through
              the phases, no spam.
            </p>
          </li>
        </ol>
      </section>

      <section className="cm-faq" aria-label="Good to know">
        <h2 className="cm-h2">Good to know</h2>
        <details>
          <summary>How early is the ping?</summary>
          <p>
            The game announces an assault 15 minutes before the fight starts.
            The ping comes as soon as enough players have seen that
            announcement, usually within one to four minutes, so you have about
            ten minutes to get ready.
          </p>
        </details>
        <details>
          <summary>How do I get notified?</summary>
          <p>
            Join the Discord, open #bandit-ping and set its notifications to
            &ldquo;All Messages&rdquo;. Each assault is one message, so your
            phone buzzes once per assault.
          </p>
        </details>
        <details>
          <summary>Which servers?</summary>
          <p>Europe and the Americas. Asia is not covered yet.</p>
        </details>
        <details>
          <summary>Does it cost anything?</summary>
          <p>
            No. The Bandit Ping is free, like the Discord. It works because
            players share game data: if you run the{" "}
            <a
              href="https://www.albion-online-data.com/"
              target="_blank"
              rel="noopener noreferrer"
            >
              Albion Data Client
            </a>
            , you help it, and every price tool here.
          </p>
        </details>
      </section>

      <section className="cm-preview bp-bottom">
        <div className="cm-cta">
          <JoinButton />
        </div>
      </section>

      <footer className="community-footer">
        <p className="metallic-text">
          RomulusKings Marketreader &copy; {new Date().getFullYear()}
        </p>
      </footer>
    </>
  );
}
