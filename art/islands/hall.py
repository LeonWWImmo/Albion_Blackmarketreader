import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *
random.seed(3)
k = opt("k", 1.0)
phone = opt("phone", 0)
s = fresh(int((1200 if phone else 3200) * k), int((1420 if phone else 1240) * k), opt("spp", 48), opt("ev", -.25))
WALL = stone("wall", "medieval_blocks_03", 3.2, (1, .94, .87), .9, (.35, 1), .55, .05)
DARK = stone("niche", "medieval_blocks_05", 2.6, (1, .95, .9), .9, (.4, 1), .4, .05)
TRIM = stone("trim", opt("trim", "concrete_floor_worn_001"), 2.4, (1, .95, .88), .6, (.35, .95), .62, .015)
FLOOR = stone("floor", "monastery_stone_floor", 3.0, (.9, .88, .86), .5, (.02, .55), .5, .02)
X, W, SPRING = 1.74 if phone else 3.35, 2.75, 2.75
UP = 1.95 if phone else 0
holes = [arch(-X, W, SPRING, .32), arch(X, W, SPRING, .32)]
wall("wall", -14, 14, 9, holes, 0, 1.3, WALL)
box("back", (28, .2, 9), (0, 1.5, 4), DARK, 0)
for c in (-X, X):
    trim("arch", arch(c, W + .22, SPRING, .32), -.02, .26, .16, TRIM)
    box("key", (.34, .3, .5), (c, -.12, SPRING + W / 2 + .16), TRIM, .03)
    box("sill", (W + .7, .5, .16), (c, -.12, .3), TRIM, .03)
    for d in (-1, 1): box("imp", (.42, .3, .15), (c + d * (W / 2 + .11), -.1, SPRING), TRIM, .02)
mesh("floor", [(-16, -12, 0), (16, -12, 0), (16, 2, 0), (-16, 2, 0)], [(0, 1, 2, 3)], FLOOR)
box("step", (30, .9, .16), (0, -.3, .08), TRIM, .03)
# engaged columns
P = [(.42, 0), (.42, .22), (.38, .26), (.36, .3), (.38, .36), (.34, .42), (.285, .47), (.28, 2), (.27, 4.4), (.3, 4.44), (.3, 4.5), (.28, 4.53), (.36, 4.75), (.42, 4.85), (.42, 5.05)]
for x in (-3.72, 3.72) if phone else (-5.55, -1.16, 1.16, 5.55): lathe("col", P, (x, -.3, .16), TRIM, 64)
box("frieze", (30, .7, .3), (0, -.15, 5.36 + 1.6 * phone), TRIM, .04)

# the honour in the middle: a shield over two crossed swords, a lion above
def turned(id, at, size, tilt, spin, axis=2):
    """Hung on the wall: spin turns it like the hand of a clock."""
    e = model(id, (0, 0, 0), size, (0, 0, 0), axis)
    p = put(bpy.data.objects.new("pin", None)); e.location = (0, 0, -size / 2); e.parent = p
    p.location = at; p.rotation_euler = (math.radians(tilt), math.radians(spin), 0); return p
for a in (-38, 38): turned("antique_estoc", (0, -.14 if a < 0 else -.2, 3.75 + UP), 2.3, 0, 180 + a)
turned("kite_shield", (0, -.34, 3.72 + UP), 1.28, 0, 0)
for x in (-1.16, 1.16):  # cloth would hide the stone: only iron and light here
    pass
# light: candles on the floor and on stands, fire bowls at the columns
def stand(x, y, h):
    IRON = bpy.data.materials.get("iron") or principled("iron", (.05, .045, .04), .42, .9)
    lathe("stand", [(.2, 0), (.19, .03), (.05, .06), (.022, .12), (.02, h * .5), (.035, h * .52), (.02, h * .54), (.02, h - .16), (.05, h - .12), (.17, h - .04), (.19, h), (.175, h), (.15, h - .03)], (x, y, 0), IRON, 40)
    lathe("coal", [(.15, h - .035), (.1, h - .01), (.01, h)], (x, y, 0), principled("coal", (.02, .015, .01), .9), 20)
    for i in range(11):
        a = i * 2.4; r = .035 * math.sqrt(i)
        flame((x + r * math.cos(a), y + r * math.sin(a), h - .04), (.42 - .022 * i) * random.uniform(.8, 1.1), 0 if i else 62, .95, 3)
for x in (-3.42, 3.42) if phone else (-1.72, 1.72, -5.05, 5.05): stand(x, -1.15, 1.75)
for cx in (-X, X):
    for i, (dx, h) in enumerate(((-1.12, .3), (-.98, .19), (-1.22, .14), (1.1, .24), (.95, .15), (1.22, .33))): candle((cx + dx, -.22 + .1 * (i % 2), .38), h, .036, 1.3)
for x, y, h in ((-.72, -.62, .3), (-.58, -.7, .18), (-.86, -.72, .13), (.7, -.64, .22), (.84, -.7, .34), (.56, -.74, .12)): candle((x, y, .16 if y > -.7 else 0), h, .04, 1.3)
# daylight from above falls on the two sets and on the shield
COOL = (.72, .84, 1.0)
for cx in (-X, X):
    spot((cx, -3.2, 8.6), (cx, .9, 1.7), 3600, 24, (.95, .96, 1), .9, .25)
    area((cx, .35, 4.3), (cx, 1.3, 1.6), .9, 46, (1, .86, .66), None, 150)
spot((0, -4.2, 8.4 + UP), (0, -.1, 3.6 + UP), 3000, 20, (.95, .97, 1), .9, .2)
area((0, -9, 7), (0, 0, 2.4), 9, 120, COOL)
if opt("fog", 1): haze(.016)
camera((0, -13.2, 2.9), (0, 0, 3.45), 50) if phone else camera((0, -13.2, 2.2), (0, 0, 2.3), 34)
render("hallp" if phone else "hall")
