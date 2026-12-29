// New looks of the tools beside the current one, to compare them on the real thing: every look works on
// the tool's own data, filters and actions. Only here (localhost) or with
// localStorage["bmr-looks-preview"] = "1"; ?look=wall opens one directly. "classic" is the tool as it is.
import { useCallback, useLayoutEffect, useState } from "react";

export type Look = "classic" | "wall" | "land" | "poster" | "journey";
export type LookChoice = readonly (readonly [Look, string])[];

export const FLIPPER_LOOKS: LookChoice = [["classic", "Today"], ["wall", "Wall"], ["land", "Landscape"], ["poster", "Poster"]];
export const CITY_FLIPPER_LOOKS: LookChoice = [["classic", "Today"], ["journey", "Journey"]];

export function looksVisible(): boolean {
  if (["localhost", "127.0.0.1"].includes(window.location.hostname)) return true;
  try {
    return localStorage.getItem("bmr-looks-preview") === "1";
  } catch {
    return false;
  }
}

function firstLook(key: string, choice: LookChoice): Look {
  if (!looksVisible()) return "classic";
  const known = (name: string | null) => choice.find(([look]) => look === name)?.[0];
  try {
    return known(new URLSearchParams(window.location.search).get("look")) ?? known(localStorage.getItem(key)) ?? "classic";
  } catch {
    return "classic";
  }
}

/** The look of one tool, remembered in this browser and put on <body data-look> for the styles. */
export function useLook(tool: string, choice: LookChoice): [Look, (look: Look) => void] {
  const key = `bmr-look:${tool}`;
  const [look, setLook] = useState<Look>(() => firstLook(key, choice));
  useLayoutEffect(() => {
    if (look === "classic") return;
    document.body.dataset.look = look;
    return () => {
      delete document.body.dataset.look;
    };
  }, [look]);
  const pick = useCallback(
    (next: Look) => {
      setLook(next);
      window.scrollTo({ top: 0 });
      try {
        localStorage.setItem(key, next);
      } catch {
        // private mode: it stays for this visit
      }
    },
    [key]
  );
  return [look, pick];
}
