// The price alert panel on an item's Price Checker page (premium, hidden until the launch), always
// open: "instant buy" (a sell order at or below the price) or "instant sell" (a buy order at or above
// it) for this item, see and delete its alerts, connect Discord.
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { iconUrl } from "../core/items";
import { MARKETS } from "../core/quotes";
import { ENCHANT_COLOR, QUALITIES } from "../ui/badges";
import { useAlerts, type NewAlert, type PriceAlert } from "./useAlerts";
import "./alerts.css";
import { islandsVisible } from "@shared/islands/visible";
import { TRIAL_CTA } from "@shared/premium/premium";
import { regionName } from "@shared/region/regions";

type Props = {
  /** everything of the new alert but the rule the player picks */
  base: Omit<NewAlert, "market" | "side" | "price">;
  /** prices to start the price field with */
  cheapest: number | null;
  bestSell: number | null;
};

const roundNice = (n: number) => {
  const step = n >= 1e6 ? 1000 : n >= 1e4 ? 100 : 10;
  return Math.max(step, Math.round(n / step) * step);
};

export function AlertPanel({ base, cheapest, bestSell }: Props) {
  const { state, busy, save, remove, connect, useOurChannel: ourChannel } = useAlerts(true);
  const [side, setSide] = useState<"below" | "above">("below");
  const [market, setMarket] = useState("ANY");
  const [price, setPrice] = useState(() => String(cheapest ? roundNice(cheapest * 0.9) : ""));
  const [url, setUrl] = useState("");
  const [changeHook, setChangeHook] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  // the prices load after the panel: suggest 10 % under the cheapest once they are there, unless typed already
  const suggested = useRef(Boolean(cheapest));
  useEffect(() => {
    if (suggested.current || !cheapest) return;
    suggested.current = true;
    setPrice((typed) => typed || String(roundNice(cheapest * 0.9)));
  }, [cheapest]);

  const pickSide = (next: "below" | "above") => {
    setSide(next);
    if (next === "below" && market === "Black Market") setMarket("ANY");
    const start = next === "below" ? cheapest && cheapest * 0.9 : bestSell && bestSell * 1.1;
    if (start) setPrice(String(roundNice(start)));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setDone("");
    const value = Number(price.replace(/[.\s,]/g, ""));
    if (!(value > 0)) return setError("Enter a price.");
    const failed = await save({ ...base, side, market, price: value });
    if (failed) setError(failed);
    else setDone("Alert set. It is checked every 30 minutes.");
  };

  const link = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    const failed = await connect(url.trim());
    if (failed) setError(failed);
    else {
      setUrl("");
      setChangeHook(false);
    }
  };

  const toOurs = async () => {
    setError("");
    const failed = await ourChannel();
    if (failed) setError(failed);
    else setChangeHook(false);
  };

  // a channel of one's own on our Discord is made on the Islands page
  const ownChannel = state.kind === "ok" && state.channels && islandsVisible();
  const mine =
    state.kind === "ok" ? state.alerts.filter((a) => a.itemId === base.itemId && a.region === base.region && a.quality === base.quality) : [];

  return (
    <section className="pc-card pa-panel" aria-labelledby="pa-title">
      <div className="pa-head">
        <div>
          <span className="pa-kicker">
            Price alert <b>Premium</b>
          </span>
          <h2 id="pa-title">Ping me in Discord when…</h2>
        </div>
      </div>

      {state.kind === "loading" ? <p className="pa-note">Loading your alerts…</p> : null}
      {state.kind === "error" ? <p className="pa-error">{state.message}</p> : null}
      {state.kind === "guest" ? (
        <div className="pa-gate">
          <p>Sign in to get a Discord ping when this item hits your price.</p>
          <a className="pa-cta" href={`/login?next=${encodeURIComponent(base.path)}`}>
            Sign in
          </a>
        </div>
      ) : null}
      {state.kind === "locked" ? (
        <div className="pa-gate">
          <p>Price alerts are part of Premium: up to 25 items, checked every 30 minutes, straight to your Discord.</p>
          <a className="pa-cta" href="/premium">
            {TRIAL_CTA}
          </a>
        </div>
      ) : null}

      {state.kind === "ok" && (!state.hook || changeHook) ? (
        <form className="pa-hook" onSubmit={link}>
          {ownChannel && !state.hook?.ours ? (
            <>
              <p>
                <b>Easiest: your own private channel on our Discord.</b> Only you and the friends you invite see it, next to our server team.
              </p>
              <div className="pa-row">
                <a className="pa-cta" href="/islands?reminders">
                  Create my channel
                </a>
                {state.hook ? (
                  <button type="button" className="pa-link" disabled={busy} onClick={() => void toOurs()}>
                    I have one, use it
                  </button>
                ) : null}
              </div>
            </>
          ) : null}
          <p>
            <b>{ownChannel ? "Or a channel on your own server." : "Where should the pings go?"}</b> In Discord: Server settings → Integrations → Webhooks → New Webhook → Copy Webhook URL. A private channel works best.
          </p>
          <div className="pa-row">
            <input type="url" required placeholder="https://discord.com/api/webhooks/…" value={url} onChange={(e) => setUrl(e.target.value)} />
            <button type="submit" className="pa-cta" disabled={busy}>
              {busy ? "Checking…" : "Connect"}
            </button>
          </div>
        </form>
      ) : null}

      {state.kind === "ok" && state.hook && !changeHook ? (
        <>
          <form className="pa-form" onSubmit={submit}>
            <div className="pa-seg" role="group" aria-label="What do you want to do?">
              <button type="button" className={side === "below" ? "is-on" : ""} aria-pressed={side === "below"} onClick={() => pickSide("below")}>
                <span className="pa-seg-tag">I want to buy</span>
                Instant buy
                <small>Ping when someone lists it at or below my price (cheapest sell order)</small>
              </button>
              <button type="button" className={side === "above" ? "is-on" : ""} aria-pressed={side === "above"} onClick={() => pickSide("above")}>
                <span className="pa-seg-tag">I want to sell</span>
                Instant sell
                <small>Ping when a buy order pays my price or more (best buy order)</small>
              </button>
            </div>
            <div className="pa-row">
              <label className="pa-field">
                <span>Market</span>
                <select value={market} onChange={(e) => setMarket(e.target.value)}>
                  <option value="ANY">{side === "below" ? "Any city" : "Any market"}</option>
                  {MARKETS.filter((m) => side === "above" || m !== "Black Market").map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </label>
              <label className="pa-field">
                <span>{side === "below" ? "Sell order at or below" : "Buy order at or above"}</span>
                <input inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="silver" />
              </label>
              <button type="submit" className="pa-cta" disabled={busy}>
                {busy ? "Saving…" : "Set alert"}
              </button>
            </div>
            <p className="pa-note">
              {side === "below" ? "Cheapest sell order" : "Best buy order"} now:{" "}
              <b>{(side === "below" ? cheapest : bestSell)?.toLocaleString("de-DE") ?? "no recent price"}</b> · pings go to <b>#{state.hook.name}</b>{" "}
              <button type="button" className="pa-link" onClick={() => setChangeHook(true)}>
                change
              </button>
            </p>
          </form>
          {mine.length ? (
            <ul className="pa-list">
              {mine.map((a) => (
                <AlertRow key={a.id} alert={a} busy={busy} onDelete={() => void remove(a.id).then((e) => setError(e ?? ""))} />
              ))}
            </ul>
          ) : null}
          <p className="pa-note">
            {state.alerts.length} of {state.limit} alerts used.{" "}
            <a className="pa-link" href="/prices#alerts">
              All your alerts
            </a>
          </p>
        </>
      ) : null}

      {error ? <p className="pa-error">{error}</p> : null}
      {done ? <p className="pa-done">{done}</p> : null}
    </section>
  );
}

/** "T6_BAG@2" → tier 6, enchant 2 (0 without @). */
export function tierOf(itemId: string): { tier: number; enchant: number } {
  const m = /^T(\d)_.*?(?:@(\d))?$/.exec(itemId);
  return { tier: m ? Number(m[1]) : 0, enchant: m?.[2] ? Number(m[2]) : 0 };
}

const ago = (iso: string | null) => {
  if (!iso) return "";
  const min = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (min < 60) return `${min} min ago`;
  if (min < 48 * 60) return `${Math.round(min / 60)} h ago`;
  return `${Math.round(min / 1440)} d ago`;
};

/** One alert: what item exactly (tier, enchantment, quality, server), what it watches and its state. */
export function AlertRow({ alert, busy, onDelete, showItem = false }: { alert: PriceAlert; busy: boolean; onDelete: () => void; showItem?: boolean }) {
  const { tier, enchant } = tierOf(alert.itemId);
  const quality = QUALITIES[alert.quality - 1] ?? QUALITIES[0];
  const buy = alert.side === "below";
  const name = alert.itemName.replace(/ \.\d$/, "");
  const where = alert.market === "ANY" ? (buy ? "any city" : "any market") : alert.market;
  return (
    <li className={`pa-item ${alert.armed ? "" : "is-fired"}`}>
      <img className="pa-icon" src={iconUrl(alert.itemId, alert.quality)} alt="" width={44} height={44} loading="lazy" />
      <span className="pa-item-main">
        {showItem ? (
          <a href={alert.path} className="pa-item-name">
            {name}
          </a>
        ) : (
          <b className="pa-item-name">{name}</b>
        )}
        <span className="pa-chips">
          {tier ? (
            <span className="pa-chip is-tier" style={{ "--chip": ENCHANT_COLOR[enchant] } as CSSProperties} title={`Tier ${tier}, enchantment ${enchant}`}>
              T{tier}.{enchant}
            </span>
          ) : null}
          <span className="pa-chip" style={{ "--chip": quality.color } as CSSProperties} title="Quality">
            {quality.label}
          </span>
          <span className="pa-chip is-plain">{regionName(alert.region)}</span>
          <span className={`pa-chip ${buy ? "is-buy" : "is-sell"}`}>{buy ? "Instant buy" : "Instant sell"}</span>
        </span>
        <span className="pa-rule">
          {buy ? "Sell order" : "Buy order"} <b>{buy ? "≤" : "≥"} {alert.price.toLocaleString("de-DE")}</b> in {where}
        </span>
      </span>
      <span className={`pa-status ${alert.armed ? "is-armed" : "is-fired"}`}>
        {alert.armed ? "Watching" : `Fired at ${alert.firedPrice?.toLocaleString("de-DE") ?? "?"}`}
        {!alert.armed && alert.firedAt ? <small>{ago(alert.firedAt)}</small> : null}
      </span>
      <button type="button" className="pa-del" onClick={onDelete} disabled={busy} aria-label={`Delete alert for ${alert.itemName}`}>
        Delete
      </button>
    </li>
  );
}
