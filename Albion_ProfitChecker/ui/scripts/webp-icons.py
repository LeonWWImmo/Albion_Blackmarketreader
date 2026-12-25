"""WebP copies of our pictures, a sixth of the PNG's bytes at the same size. Run after adding an icon to
public/itemicons (src/shared/assets/itemIcons.test.ts notices a missing one): python scripts/webp-icons.py
Needs Pillow. The PNGs stay as the source."""
from pathlib import Path
from PIL import Image

PUBLIC = Path(__file__).resolve().parent.parent / "public"
PICTURES = ["food-potion-crafter-preview.png", "hero-forge.jpg", "hero-forge-1280.jpg", "hero-forge-768.jpg"]
MAX_WIDTH = 1880  # like the other tool previews
PREVIEWS = ["bm-crafter-table", "crafting-calc-preview", "refining-calc-preview", "food-potion-crafter-preview", "Profit-Dashboard", "Silver-dashboard"]


def convert(source: Path, quality: int, max_width: int = MAX_WIDTH, suffix: str = "") -> None:
    target = source.with_name(f"{source.stem}{suffix}.webp")
    if target.exists():
        return
    image = Image.open(source)
    image = image.convert("RGBA" if source.suffix == ".png" else "RGB")
    if image.width > max_width:
        image = image.resize((max_width, round(image.height * max_width / image.width)), Image.LANCZOS)
    image.save(target, "WEBP", quality=quality, method=6)


for icon in sorted((PUBLIC / "itemicons").glob("*.png")):
    convert(icon, 80)
for name in PICTURES:
    convert(PUBLIC / "picture" / name, 78)
for name in PREVIEWS:
    convert(PUBLIC / "picture" / f"{name}.png", 78, 800, "-800")  # assets.ts, previewSrcSet
