import { useEffect, useRef, useState } from "react";
import { knowsOldLook } from "./useFactionTheme";
import { ThemePicker } from "./ThemePicker";
import "./stylePicker.css";
import "../ui/dialogs.css";

/**
 * The first visit's question: which look (theme.ts). What is on screen before a pick is what the browser is set to;
 * "Continue" without a pick leaves it at that.
 */
export function StylePicker({ onDone }: { onDone: () => void }) {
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
        <button type="button" className="fx-picker-go" ref={go} onClick={onDone}>Continue</button>
      </div>
    </div>
  );
}
