import { otherRegions, type RegionId } from "../region/regions";

/**
 * The "Switch region?" dialog behind a tool's Region pill: one button per other server. Uses the
 * tools' shared .modal-overlay / .modal-card / .modal-btn styles.
 */
export function RegionSwitchDialog({
  open,
  region,
  onPick,
  onCancel
}: {
  open: boolean;
  region: RegionId;
  onPick: (next: RegionId) => void;
  onCancel: () => void;
}) {
  return (
    <div className={`modal-overlay ${open ? "open" : ""}`} aria-hidden={open ? "false" : "true"}>
      <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="regionConfirmTitle">
        <h3 id="regionConfirmTitle">Switch region?</h3>
        <p>Pick the server whose prices you want to see.</p>
        <div className="modal-actions">
          <button type="button" className="modal-btn ghost" onClick={onCancel}>
            Cancel
          </button>
          {otherRegions(region).map((r) => (
            <button key={r.id} type="button" className="modal-btn primary" onClick={() => onPick(r.id)}>
              {r.name}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
