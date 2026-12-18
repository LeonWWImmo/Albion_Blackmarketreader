import type { Region } from "@shared/types";
import { otherRegions } from "@shared/region/regions";
import { GuildApiError } from "../api";

/** An error as the page shows it; `down` is set when Albion's killboard of that server is down. */
export type ShownError = { text: string; down: Region | null };

export const shownError = (err: unknown, fallback: string): ShownError =>
  err instanceof GuildApiError ? { text: err.message, down: err.down } : { text: fallback, down: null };

/** The error text; when one server's killboard is down, a button to each other server. */
export function ErrorNote({ error, setRegion }: { error: ShownError; setRegion?: (next: Region) => void }) {
  return (
    <div className="gd-error" role="alert">
      <p>{error.text}</p>
      {error.down && setRegion
        ? otherRegions(error.down).map((other) => (
            <button key={other.id} type="button" className="gd-btn gd-error-switch" onClick={() => setRegion(other.id)}>
              Switch to {other.name}
            </button>
          ))
        : null}
    </div>
  );
}
