import type { RegionId } from "../region/regions";

/** The server in a tool's header; a click opens the switch. Beside the side rail it shows only the code. */
export function RegionButton({ region, onClick }: { region: RegionId; onClick: () => void }) {
  const code = region.toUpperCase();
  return (
    <button className="bm-pill" type="button" title="Change server" aria-label={`Region: ${code}, change server`} onClick={onClick}>
      <span className="material-symbols-outlined">language</span>
      <span className="region-word">Region:</span>
      <span>{code}</span>
    </button>
  );
}
