import { useEffect, useId, useRef } from "react";

type Props = {
  /** what it looks through, e.g. "Search recipes" */
  placeholder: string;
  value: string;
  onChange: (next: string) => void;
  suggestions?: ReadonlyArray<string>;
  /** Enter, or leaving the field: for a tool that opens the item instead of filtering a list */
  onCommit?: () => void;
};

/** "/" puts the cursor into the header's search from anywhere on the page. */
export function useSlashFocus(input: { current: HTMLInputElement | null }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.key !== "/" || target?.closest("input, textarea, select, [contenteditable]")) return;
      if (!input.current?.offsetWidth) return; // not shown at this width
      event.preventDefault();
      input.current.focus();
      input.current.select();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [input]);
}

/**
 * The search in a tool's header (toolNav.css, from 769px). A tool with a list of its own filters it
 * here; the others show ItemSearch (price-checker) in the same place. Phones keep the field in the
 * tool's filters, which wear the class "in-topbar" to disappear where this one shows.
 */
export function ToolSearch({ placeholder, value, onChange, suggestions, onCommit }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  useSlashFocus(input);
  return (
    <label className="tool-search">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="10.5" cy="10.5" r="6.5" />
        <path d="m15.5 15.5 5 5" />
      </svg>
      <input
        ref={input}
        type="search"
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        list={suggestions ? listId : undefined}
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onCommit}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          else if (event.key === "Escape" && !onCommit) onChange("");
        }}
      />
      <kbd aria-hidden="true">/</kbd>
      {suggestions ? (
        <datalist id={listId}>
          {suggestions.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      ) : null}
    </label>
  );
}
