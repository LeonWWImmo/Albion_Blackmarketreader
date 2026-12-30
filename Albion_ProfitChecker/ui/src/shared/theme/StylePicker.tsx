import { useEffect, useRef, useState } from "react";
import { crestImage } from "@shared/paper/kit";
import { FACTIONS, type Faction } from "./factions";
import { setTheme } from "./theme";
import { knowsOldLook } from "./useFactionTheme";
import { ThemePicker } from "./ThemePicker";
import "./stylePicker.css";

/**
 * The first visit's question: which look (theme.ts), and if somebody likes, which city they ride for.
 *
 * Picking a crest here is the same action as picking it in the account panel: the page that renders this
 * turns the choice into an avatar update, so there is only one place the faction is stored. It also puts
 * the city colours on.
 */
type Props = {
  onPick: (faction: Faction) => void;
  onSkip: () => void;
};

export function StylePicker({ onPick, onSkip }: Props) {
  // before the answer is written: it marks everybody as known
  const [old] = useState(knowsOldLook);
  const go = useRef<HTMLButtonElement>(null);
  useEffect(() => go.current?.focus({ preventScroll: true }), []);
  return (
    <div className="fx-picker-overlay" role="dialog" aria-modal="true" aria-label="Choose your look">
      <div className="fx-picker-card">
        <h3>{old ? "New design: choose your look" : "Choose your look"}</h3>
        <p>
          {old ? "Every tool you know is still here. " : ""}Click one to see it at once. You can change it any time:{" "}
          <span className="fx-picker-wide">at the foot of the side bar</span><span className="fx-picker-phone">in the menu</span>, or in your account.
        </p>
        <ThemePicker />
        <button type="button" className="fx-picker-go" ref={go} onClick={onSkip}>Continue</button>
        <p className="fx-picker-or">Or ride for a city: its colour, and its crest as your picture</p>
        <div className="fx-picker-grid">
          {FACTIONS.map((faction) => (
            <button
              key={faction.id}
              type="button"
              className="fx-picker-option"
              title={faction.tagline}
              onClick={() => {
                setTheme("city");
                onPick(faction);
              }}
            >
              <img src={crestImage(faction.name)} alt="" />
              {faction.name}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
