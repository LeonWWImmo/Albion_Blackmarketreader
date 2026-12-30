// The choice of the site's look: light, dark or city colours (theme.ts), as three small pages.
import { THEMES, setTheme, useTheme } from "./theme";
import "./themePicker.css";

export function ThemePicker({ onPick }: { onPick?: () => void }) {
  const theme = useTheme();
  return (
    <div className="tp" role="group" aria-label="Look">
      {THEMES.map(({ id, name, note }) => (
        <button
          key={id}
          type="button"
          className={id === theme ? "is-on" : ""}
          aria-pressed={id === theme}
          title={note}
          onClick={() => {
            setTheme(id);
            onPick?.();
          }}
        >
          <i data-look={id} aria-hidden="true"><b /><b /><b /></i>
          {name}
        </button>
      ))}
    </div>
  );
}

/** The next look, for one button: light, dark, city, light. */
export function ThemeIcon() {
  const theme = useTheme();
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {theme === "light" ? (
        <path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 3v1.6M12 19.4V21M3 12h1.6M19.4 12H21M5.6 5.6l1.2 1.2M17.2 17.2l1.2 1.2M18.4 5.6l-1.2 1.2M6.8 17.2l-1.2 1.2" />
      ) : theme === "dark" ? (
        <path d="M19.5 14.2A8 8 0 0 1 9.8 4.5a8 8 0 1 0 9.7 9.7Z" />
      ) : (
        <path d="M12 3.5 5 6v5.5c0 4.2 2.9 7.2 7 9 4.1-1.8 7-4.8 7-9V6l-7-2.5ZM12 3.5v17" />
      )}
    </svg>
  );
}

export function useNextTheme() {
  const theme = useTheme();
  const at = THEMES.findIndex(({ id }) => id === theme);
  const next = THEMES[(at + 1) % THEMES.length];
  return { name: THEMES[at].name, next: next.name, go: () => setTheme(next.id) };
}
