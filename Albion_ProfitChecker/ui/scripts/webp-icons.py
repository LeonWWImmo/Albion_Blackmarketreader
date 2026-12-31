"""WebP copies of our pictures, a sixth of the PNG's bytes at the same size. Run after adding an icon to
public/itemicons (src/shared/assets/itemIcons.test.ts notices a missing one): python scripts/webp-icons.py
Needs Pillow. The PNGs stay as the source."""
from pathlib import Path
from PIL import Image

PUBLIC = Path(__file__).resolve().parent.parent / "public"


def convert(source: Path, quality: int) -> None:
    target = source.with_suffix(".webp")
    if target.exists():
        return
    image = Image.open(source).convert("RGBA")
    image.save(target, "WEBP", quality=quality, method=6)


for icon in sorted((PUBLIC / "itemicons").glob("*.png")):
    convert(icon, 80)
