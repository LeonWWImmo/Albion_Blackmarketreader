import { useEffect, useState } from "react";
import { crestPicture } from "@shared/theme/factions";

const AVATARS = [
  "/picture/Bridgewatch.png",
  "/picture/Carleon.png",
  "/picture/Martlockwappen.png",
  "/picture/Lymhurstwappen.png",
  "/picture/Thefortwappen.png",
  "/picture/Fortsterlingwappen.png"
];

/** The account pictures to pick from. They load with the first look into the panel, not with every page. */
export function CrestGrid({ open, onPick }: { open: boolean; onPick: (avatar: string) => void }) {
  const [seen, setSeen] = useState(open);
  useEffect(() => {
    if (open) setSeen(true);
  }, [open]);
  return (
    <div className="avatar-grid">
      {seen ? AVATARS.map((src) => <img key={src} src={crestPicture(src)} data-avatar={src} alt="" onClick={() => onPick(src)} />) : null}
    </div>
  );
}
