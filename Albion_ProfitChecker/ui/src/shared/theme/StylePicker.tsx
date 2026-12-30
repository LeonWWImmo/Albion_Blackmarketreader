import { FACTIONS, crestPicture, type Faction } from "./factions";
import { setTheme } from "./theme";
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
  return (
    <div className="fx-picker-overlay" role="dialog" aria-modal="true" aria-label="Choose your look">
      <div className="fx-picker-card">
        <h3>Choose your look</h3>
        <p>You can change it any time: at the foot of the side bar, or in your account.</p>
        <ThemePicker />
        <button type="button" className="fx-picker-go" onClick={onSkip}>Continue</button>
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
              <img src={crestPicture(faction.crest)} alt="" />
              {faction.name}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
