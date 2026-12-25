import { RegionModal } from "./RegionPicker";
import type { RegionId } from "../region/regions";

/** The server switch behind a tool's Region button: the first visit's picker, with the current server marked. */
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
  if (!open) return null;
  return <RegionModal title="Switch server" lead="Every price and every tool follows the server you pick." current={region} onPick={onPick} onCancel={onCancel} />;
}
