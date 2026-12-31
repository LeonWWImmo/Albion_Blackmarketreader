import { useEffect, useMemo, useState } from "react";
import "./factionTheme.css";
import { factionFromAvatar, type Faction } from "./factions";
import { keepLook, wasAskedForLook } from "./theme";

/**
 * The account's city (its crest), for a tool that shows it. The crest syncs across tabs through localStorage
 * plus the "rk-profile-sync" BroadcastChannel. It is only the picture: the look has a city of its own (theme.ts).
 */

const CHOSEN_KEY = "factionChosenV1";

function readStoredAvatar(): string | null {
  try {
    return localStorage.getItem("avatar");
  } catch {
    return null;
  }
}

/**
 * True once the player has answered the look picker, however they answered it. The look is newer than the
 * crests: who picked a crest before there were looks ("factionChosenV1") has not answered yet and is
 * asked once more, on the first visit after the new design. A new visitor is not asked: the page looks as the
 * browser is set, and the switch is at the foot of the side bar, in the phone's menu and in the account.
 */
export function hasChosenFaction(): boolean {
  if (!wasAskedForLook() && !knowsOldLook()) markFactionChosen();
  return wasAskedForLook();
}

/** Somebody who was here before the looks came: the picker then says what is new. */
export function knowsOldLook(): boolean {
  try {
    return localStorage.getItem(CHOSEN_KEY) === "1";
  } catch {
    return false;
  }
}

export function markFactionChosen(): void {
  keepLook(); // "Continue" without a pick is an answer, too
  try {
    localStorage.setItem(CHOSEN_KEY, "1");
  } catch {
    // ignore quota / private mode
  }
}

export function useFactionTheme(avatar?: string | null): Faction | null {
  // Seeded from storage so the theme is right on the first paint of a reload.
  const [storedAvatar, setStoredAvatar] = useState<string | null>(readStoredAvatar);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== "avatar") return;
      setStoredAvatar(event.newValue);
    };
    window.addEventListener("storage", onStorage);

    let channel: BroadcastChannel | null = null;
    if ("BroadcastChannel" in window) {
      channel = new BroadcastChannel("rk-profile-sync");
      channel.onmessage = (event: MessageEvent<{ type?: string; value?: string }>) => {
        if (event.data?.type !== "avatar" || !event.data.value) return;
        setStoredAvatar(event.data.value);
      };
    }

    return () => {
      window.removeEventListener("storage", onStorage);
      channel?.close();
    };
  }, []);

  // The page's own user state is the fresher source when it has one.
  return useMemo(() => factionFromAvatar(avatar ?? storedAvatar), [avatar, storedAvatar]);
}
