import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *
import json
random.seed(5); k, level, podium = opt("k", 1.0), opt("level", 3), opt("podium", 0)
s = fresh(int(3200 * k), int(1240 * k), opt("spp", 48), opt("ev", 0.0))
WALL = stone("wall", "medieval_blocks_03", 3.4, (1, .93, .85), .9, (.35, 1), .5, .05)
BRICK = stone("brick", "medieval_blocks_05", 2.8, (1, .94, .88), .9, (.4, 1), .42, .05)
TRIM = stone("trim", "concrete_floor_worn_001", 2.4, (1, .95, .88), .6, (.35, .95), .6, .015)
FLOOR = stone("floor", "monastery_stone_floor", 3.0, (.95, .9, .86), .5, (.03, .5), .5, .02)
IRON = principled("iron", (.05, .045, .04), .42, .9)
mid = arch(0, 4.6, 2.3, .0)
wall("wall", -14, 14, 9, [mid, arch(-6.1, 2.3, 2.2, 0), arch(6.1, 2.3, 2.2, 0)], 2.6, 1.2, WALL); box("back", (28, .2, 9), (0, 4.4, 4), BRICK, 0)
for c, w, sp in ((0, 4.6, 2.3), (-6.1, 2.3, 2.2), (6.1, 2.3, 2.2)):
    trim("arch", arch(c, w + .24, sp, 0), 2.58, .28, .17, TRIM); box("key", (.36, .32, .52), (c, 2.48, sp + w / 2 + .17), TRIM, .03)
    for d in (-1, 1): box("imp", (.44, .32, .16), (c + d * (w / 2 + .12), 2.5, sp), TRIM, .02)
P = [(.42, 0), (.42, .22), (.38, .26), (.36, .3), (.38, .36), (.34, .42), (.285, .47), (.28, 2), (.27, 4.4), (.3, 4.44), (.3, 4.5), (.28, 4.53), (.36, 4.75), (.42, 4.85), (.42, 5.05)]
for x in (-3.75, 3.75): lathe("col", P, (x, 2.2, 0), TRIM, 64)
mesh("floor", [(-16, -12, 0), (16, -12, 0), (16, 5, 0), (-16, 5, 0)], [(0, 1, 2, 3)], FLOOR)
def lit(o):
    """Flames on the candles of a candlestick: on every highest point of its mesh."""
    bpy.context.view_layer.update(); tips = []
    for c in [o, *o.children_recursive]:
        if c.type != "MESH": continue
        pts = sorted((c.matrix_world @ v.co for v in c.data.vertices), key=lambda p: -p.z); top = pts[0].z; low = min(p.z for p in pts)
        for p in pts:
            if p.z < low + (top - low) * .72: break
            if all((p.xy - q.xy).length > .055 for q in tips): tips.append(p)
    for p in tips: flame((p.x, p.y, p.z - .012), .085, 1.6, .8)
# the plinths under the second and third most valuable thing
Q = [(.46, 0), (.46, .1), (.42, .13), (.36, .2), (.33, .26), (.33, .72), (.36, .78), (.42, .84), (.46, .88), (.46, .98), (.44, 1.0)]
for x in () if podium else (-3.05, 3.05): lathe("plinth", Q, (x, .15, 0), TRIM, 64)
# coins
def coin_mat(name, color, rough):
    m = principled(name, color, rough, 1.0); t = m.node_tree; b = t.nodes["Principled BSDF"]
    i = t.nodes.new("ShaderNodeTexImage"); i.image = bpy.data.images.load(f"{HERE}/tex/coin.png"); i.image.colorspace_settings.name = "Non-Color"
    bp = t.nodes.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = .9; bp.inputs["Distance"].default_value = .0035; t.links.new(i.outputs[0], bp.inputs["Height"]); t.links.new(bp.outputs[0], b.inputs["Normal"])
    inf = t.nodes.new("ShaderNodeObjectInfo"); mr = t.nodes.new("ShaderNodeMapRange"); mr.inputs["To Min"].default_value = rough * .75; mr.inputs["To Max"].default_value = rough * 1.6; t.links.new(inf.outputs["Random"], mr.inputs[0]); t.links.new(mr.outputs[0], b.inputs["Roughness"])
    rp = t.nodes.new("ShaderNodeMix"); rp.data_type = "RGBA"; rp.blend_type = "MULTIPLY"; rp.inputs["Factor"].default_value = 1; rp.inputs[6].default_value = (*color, 1)
    ao = t.nodes.new("ShaderNodeMapRange"); ao.inputs["To Min"].default_value = .45; ao.inputs["To Max"].default_value = 1.0; t.links.new(i.outputs[0], ao.inputs[0]); t.links.new(ao.outputs[0], rp.inputs[7]); t.links.new(rp.outputs[2], b.inputs["Base Color"])
    return m
SILVER, GOLD = coin_mat("silver", (.80, .78, .74), .24), coin_mat("gold", (1.0, .66, .24), .2)
def coin_mesh(mat):
    r, h, n = .062, .0065, 40; v, f, uv = [], [], []
    rings = [(0, h * .75), (r * .86, h * .75), (r * .9, h), (r * .97, h), (r, h * .6), (r, -h * .6), (r * .97, -h), (r * .9, -h), (r * .86, -h * .75), (0, -h * .75)]
    for a, z in rings:
        for i in range(n): t = 2 * math.pi * i / n; v.append((a * math.cos(t), a * math.sin(t), z))
    for q in range(len(rings) - 1):
        for i in range(n): j = (i + 1) % n; f.append((q * n + i, (q + 1) * n + i, (q + 1) * n + j, q * n + j)[::-1])
    m = bpy.data.meshes.new("coin"); m.from_pydata(v, [], f); m.materials.append(mat); l = m.uv_layers.new()
    for lp in m.loops: x, y, _ = m.vertices[lp.vertex_index].co; l.data[lp.index].uv = (.5 + x / r / 2, .5 + y / r / 2)
    m.shade_smooth(); return m
cs, cg = coin_mesh(SILVER), coin_mesh(GOLD)
def pour(name, at, scale=1.0, gold=.14):
    d = json.load(open(f"{HERE}/out/{name}.json")); R, H = d["hill"]; base = Matrix.Translation(at) @ Matrix.Scale(scale, 4)
    if H:
        v, f = [], []
        for q in range(25):
            r = R * (1 - q / 24); z = H * (math.cos(math.pi * (1 - q / 24)) + 1) / 2 - .012
            for i in range(48): a = 2 * math.pi * i / 48; w = r * (1 + .06 * math.sin(3 * a + 1) + .04 * math.sin(5 * a)); v.append((w * math.cos(a), w * .8 * math.sin(a), z))
        for q in range(24):
            for i in range(48): j = (i + 1) % 48; f.append((q * 48 + i, q * 48 + j, (q + 1) * 48 + j, (q + 1) * 48 + i))
        o = mesh("hill", v, f, principled("under", (.16, .13, .09), .5, .9), True); o.matrix_world = base
    for i, m in enumerate(d["coins"]):
        if abs(m[10]) < .35 and m[11] < .1: continue  # one that came to stand on its edge
        o = put(bpy.data.objects.new("c", cg if random.random() < gold else cs)); o.matrix_world = base @ Matrix([m[z * 4:z * 4 + 4] for z in range(4)])
def cover(name, at, gold=.14):
    # where the coins slid off the steep hill: more of them, lying on it like scales
    d = json.load(open(f"{HERE}/out/{name}.json")); R, H = d["hill"]
    if not H: return
    def z_at(x, y):
        a = math.atan2(y / .8, x); w = 1 + .06 * math.sin(3 * a + 1) + .04 * math.sin(5 * a); r = min(1, math.hypot(x, y / .8) / w / R); return H * (math.cos(math.pi * r) + 1) / 2
    cell, grid = .08, {}
    def key(p): return tuple(int(math.floor(c / cell)) for c in p)
    def near(p, r):
        q = key(p); return any((p - o).length < r for i in (-1, 0, 1) for j in (-1, 0, 1) for l in (-1, 0, 1) for o in grid.get((q[0] + i, q[1] + j, q[2] + l), ()))
    def add(p): grid.setdefault(key(p), []).append(p)
    for m in d["coins"]: add(Vector((m[3], m[7], m[11])))
    made = 0
    for lay, gap in ((0, .066), (1, .078), (2, .1)):
        if lay: grid.clear()
        for _ in range(26000):
            x, y = random.uniform(-R, R) * 1.02, random.uniform(-R, R) * .82; z = z_at(x, y)
            if z < .05: continue
            e = .01; nrm = Vector((-(z_at(x + e, y) - z_at(x - e, y)) / (2 * e), -(z_at(x, y + e) - z_at(x, y - e)) / (2 * e), 1)).normalized()
            p = Vector((x, y, z)) + nrm * (.006 + .014 * lay + random.uniform(0, .012))
            if near(p, gap): continue
            add(p); up = (nrm + Vector([random.uniform(-.3, .3) for _ in range(3)])).normalized()
            o = put(bpy.data.objects.new("c", cg if random.random() < gold else cs)); o.matrix_world = Matrix.Translation(Vector(at) + p) @ up.to_track_quat("Z", "Y").to_matrix().to_4x4() @ Matrix.Rotation(random.uniform(0, 6), 4, "Z"); made += 1
    print("COVER", made)
if level > 1 and not podium: cover(f"p{level}", (0, .3, 0))
if level and not podium: pour(f"p{level}", (0, .3, 0))
top = {0: 0, 1: .1, 2: .4, 3: .75, 4: 1.2, 5: 1.68}[level]
# what else a treasury holds
def coins_in(x, y, z, n, w, d):
    for _ in range(n):
        o = put(bpy.data.objects.new("c", cg if random.random() < .4 else cs)); a, b = random.uniform(-w, w), random.uniform(-d, d); o.location = (x + a, y + b, z + .1 * (1 - (a / w) ** 2) * (1 - (b / d) ** 2) + random.uniform(0, .03)); o.rotation_euler = (random.uniform(-.5, .5), random.uniform(-.5, .5), random.uniform(0, 6))
for sx in () if podium else (-1, 1):
    if level > 1: coins_in(sx * 4.55, .75, .42 + .05 * min(level, 4), 40 + 70 * level, .52, .24)
    e = model("treasure_chest", (sx * 4.55, .75, 0), .98, (0, 0, -sx * 14))
    for o in bpy.data.objects:
        if o.name.startswith("treasure_chest_lid") and not o.get("open"): o["open"] = 1; o.rotation_mode = "XYZ"; o.rotation_euler[0] += math.radians(-72)
if level > 1 and not podium:
    model("brass_goblets", (-1.62 - .12 * level, -.75, 0), .34, (0, 0, 30), only=["goblet_01"]); model("brass_goblets", (1.78 + .1 * level, -.62, 0), .36, (0, 0, 10), only=["goblet_02"])
if level > 2 and not podium: model("brass_vase_03", (2.15 + .06 * level, .95, 0), .8); model("brass_vase_01", (-2.2 - .05 * level, 1.05, 0), .74)
for x in (-2.0, 2.0): lit(model("brass_candleholders", (x, 1.9, 0), 1.25, only=["_03"]))
if podium:
    for x, w, z in ((0, 1.75, 1.42), (-2.15, 1.75, 1.0), (2.15, 1.75, .72)):
        box("block", (w, 1.3, z - .24), (x, .2, (z - .24) / 2 + .12), TRIM, .02); box("base", (w + .2, 1.5, .14), (x, .2, .07), TRIM, .03); box("cap", (w + .16, 1.46, .13), (x, .2, z - .065), TRIM, .03)
    model("treasure_chest", (0, .3, 1.42), .86, (0, 0, 0)); coins_in(0, .3, 1.42 + .52, 420, .5, .23); pour("p1", (-.1, -.28, 1.42), .55, .5)
    for o in bpy.data.objects:
        if o.name.startswith("treasure_chest_lid"): o.rotation_mode = "XYZ"; o.rotation_euler[0] += math.radians(-72)
    model("brass_vase_01", (-2.45, .25, 1.0), .82); model("brass_goblets", (-1.75, .12, 1.0), .4, (0, 0, 20), only=["goblet_01"]); pour("p1", (-2.05, -.1, 1.0), .62, .1)
    model("brass_goblets", (2.2, .15, .72), .56, (0, 0, 20), only=["goblet_02"]); pour("p1", (2.1, -.05, .72), .6, .05)
    for x in (-3.35, 3.35): model("gothic_statue", (x, 1.3, 0), 2.6, (0, 0, 14 if x < 0 else -14))
def stand(x, y, h):
    lathe("stand", [(.2, 0), (.19, .03), (.05, .06), (.022, .12), (.02, h * .5), (.035, h * .52), (.02, h * .54), (.02, h - .16), (.05, h - .12), (.17, h - .04), (.19, h), (.175, h), (.15, h - .03)], (x, y, 0), IRON, 40)
    for i in range(11): a = i * 2.4; r = .035 * math.sqrt(i); flame((x + r * math.cos(a), y + r * math.sin(a), h - .04), (.42 - .022 * i) * random.uniform(.8, 1.1), 0 if i else 75, .95, 3)
for x in (-3.75, 3.75): stand(x, 1.45, 1.9)
stand(-7.3, .6, 1.9); stand(7.3, .6, 1.9)
for x, y, h in ((-3.7, -.5, .3), (-3.55, -.62, .18), (-3.86, -.6, .13), (3.68, -.52, .22), (3.84, -.6, .34), (3.54, -.62, .12), (-5.6, -.2, .26), (-5.45, -.3, .14), (5.55, -.2, .3), (5.7, -.32, .16)): candle((x, y, 0), h, .04, 1.4)
spot((0, -2.6, 8.6), (0, .3, .5), 2600, 34, (1, .93, .82), .9, .3)
for x in (-3.05, 3.05): spot((x, -2.2, 7), (x, .15, 1.2), 520, 18, (.95, .96, 1), .9, .2)
for x in (-1.2, 1.2):
    g = bpy.data.lights.new("glow", "POINT"); g.energy = 110; g.color = (1, .7, .42); g.shadow_soft_size = .6; o = put(bpy.data.objects.new("glow", g)); o.location = (x, 3.5, .7)
area((0, -9, 6), (0, 0, 1.6), 9, 130, (.72, .84, 1)); area((-7, -5, 3), (0, 0, .8), 2, 120, (1, .78, .5)); area((7, -5, 3), (0, 0, .8), 2, 120, (.7, .82, 1))
if opt("fog", 1): haze(.014)
camera((0, -10.6, 2.75), (0, 0, 1.55), 37) if not podium else camera((0, -10.9, 2.9), (0, 0, 1.52), 35)
render(opt("name", f"vault{level}"))
