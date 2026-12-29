import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *
kind, metal, px = opt("kind", "swords"), opt("metal", "gold"), opt("px", 512)
s = fresh(px, px, opt("spp", 96), 0.75); s.render.film_transparent = True
C = {"legendary": ((.40, .22, .72), .17), "gold": ((1.0, .62, .20), .2), "silver": ((.80, .81, .83), .2), "bronze": ((.72, .36, .17), .27), "iron": ((.30, .30, .32), .36)}[metal]
m = principled("medal", C[0], C[1], 1.0); t = m.node_tree; b = t.nodes["Principled BSDF"]
i = t.nodes.new("ShaderNodeTexImage"); i.image = bpy.data.images.load(f"{HERE}/tex/{kind}.png"); i.image.colorspace_settings.name = "Non-Color"
n = t.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = 9; n.inputs["Detail"].default_value = 8; mr = t.nodes.new("ShaderNodeMapRange"); mr.inputs["To Min"].default_value = C[1] * .7; mr.inputs["To Max"].default_value = C[1] * 1.7; t.links.new(n.outputs[0], mr.inputs[0]); t.links.new(mr.outputs[0], b.inputs["Roughness"])
# old metal is dark in its hollows
mx = t.nodes.new("ShaderNodeMix"); mx.data_type = "RGBA"; mx.blend_type = "MULTIPLY"; mx.inputs["Factor"].default_value = 1; mx.inputs[6].default_value = (*C[0], 1)
rp = t.nodes.new("ShaderNodeMapRange"); rp.inputs["From Min"].default_value = .25; rp.inputs["From Max"].default_value = .7; rp.inputs["To Min"].default_value = .22; t.links.new(i.outputs[0], rp.inputs[0]); t.links.new(rp.outputs[0], mx.inputs[7]); t.links.new(mx.outputs[2], b.inputs["Base Color"])
# the disc: a fine grid lifted by the picture
R, N = 1.0, 360; v, f, uv = [], [], []
for q in range(N // 2 + 1):
    for a in range(N): r = R * q / (N // 2); x, y = r * math.cos(2 * math.pi * a / N), r * math.sin(2 * math.pi * a / N); v.append((x, y, 0)); uv.append((.5 + x / 2, .5 + y / 2))
for q in range(N // 2):
    for a in range(N): c = (a + 1) % N; f.append((q * N + a, (q + 1) * N + a, (q + 1) * N + c, q * N + c))
k = len(v) - N
for a in range(N): v.append((math.cos(2 * math.pi * a / N) * .985, math.sin(2 * math.pi * a / N) * .985, -.16)); uv.append(uv[k + a])
for a in range(N): c = (a + 1) % N; f.append((k + a, len(v) - N + a, len(v) - N + c, k + c))
o = mesh("disc", v, f, m, True); l = o.data.uv_layers.new()
for lp in o.data.loops: l.data[lp.index].uv = uv[lp.vertex_index]
tx = bpy.data.textures.new("h", "IMAGE"); tx.image = i.image; tx.extension = "EXTEND"; d = o.modifiers.new("d", "DISPLACE"); d.texture = tx; d.texture_coords = "UV"; d.strength = .15; d.mid_level = 0; d.direction = "Z"
o.rotation_euler = (math.radians(84), 0, math.radians(-7)); o.location = (0, 0, 0)
area((-2.6, -2.6, 3.2), (0, 0, 0), 1.6, 190, (1, .95, .88)); area((3, -1.6, .6), (0, 0, 0), .7, 60, (.8, .88, 1), None, 180, 3); area((0, -5, -2.4), (0, 0, 0), 3, 22, (1, .8, .6)); area((.5, -1.2, 3.6), (0, 0, .4), .5, 50)
w = bpy.data.worlds.new("w"); s.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (.16, .15, .15, 1)
camera((0, -8, 0), (0, 0, -.01), 112)
render(f"{kind}-{metal}", False)
