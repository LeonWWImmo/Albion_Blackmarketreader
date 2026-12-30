// One big field that says which market it is, and a list with every market to choose from: crest, name and,
// where there is one, the number that says how much it is worth.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { CityMark } from "./kit";
import "./cityPick.css";

export type CityOption = { value: string; /** no market of its own: "every city" */ any?: boolean; text: string; note?: ReactNode; off?: string };

const Sign = ({ one }: { one: CityOption }) =>
  one.any ? (
    <i className="cp-any" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6L5.6 18.4" /></svg></i>
  ) : (
    <CityMark city={one.value} size={26} />
  );

export function CityPick({ label, value, options, onPick }: { label: string; value: string; options: CityOption[]; onPick: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    list.current?.querySelector<HTMLElement>("[aria-selected=true]")?.focus({ preventScroll: true });
    const onDown = (event: PointerEvent) => !root.current?.contains(event.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  const onKey = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") return close();
    const by = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (!by) return;
    event.preventDefault();
    const all = [...(list.current?.querySelectorAll<HTMLElement>("button:not(:disabled)") ?? [])];
    all[(all.indexOf(document.activeElement as HTMLElement) + by + all.length) % all.length]?.focus();
  };
  const now = options.find((one) => one.value === value) ?? options[0];
  return (
    <div className="cp" ref={root}>
      <button ref={button} type="button" className="cp-now" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Sign one={now} />
        <span><small>{label}</small><b>{now.text}</b></span>
        {now.note != null ? <em>{now.note}</em> : null}
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {open ? (
        <div className="cp-list" role="listbox" aria-label={label} ref={list} onKeyDown={onKey}>
          {options.map((one) => (
            <button
              key={one.value}
              type="button"
              role="option"
              aria-selected={one.value === value}
              disabled={Boolean(one.off)}
              title={one.off}
              onClick={() => {
                onPick(one.value);
                close();
              }}
            >
              <Sign one={one} />
              <b>{one.text}</b>
              {one.note != null ? <em>{one.note}</em> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
