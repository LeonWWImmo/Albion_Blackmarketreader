import bpy, math, os, sys, random
from mathutils import Vector, Matrix, Euler
HERE = os.path.dirname(os.path.abspath(__file__))
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
def opt(name, default):
    for a in ARGS:
        if a.startswith(name + "="): return type(default)(a.split("=", 1)[1])
    return default

def fresh(w, h, samples, exposure=0.0, look="AgX - Medium High Contrast"):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    pr = bpy.context.preferences.addons["cycles"].preferences
    pr.compute_device_type = "OPTIX"; pr.get_devices()
    for d in pr.devices: d.use = d.type == "OPTIX"
    s.cycles.device = "GPU"; s.cycles.samples = samples; s.cycles.adaptive_threshold = 0.02
    s.cycles.use_denoising = True; s.cycles.denoiser = "OPENIMAGEDENOISE"; s.cycles.max_bounces = 7
    s.cycles.sample_clamp_indirect = 6; s.cycles.caustics_reflective = False; s.cycles.caustics_refractive = False
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = w, h, 100
    s.view_settings.view_transform = "AgX"; s.view_settings.look = look; s.view_settings.exposure = exposure
    s.world = bpy.data.worlds.new("w"); s.world.use_nodes = True
    s.world.node_tree.nodes["Background"].inputs[0].default_value = (0.004, 0.006, 0.011, 1)
    return s

def put(o):
    bpy.context.scene.collection.objects.link(o); return o
def mesh(name, verts, faces, mat=None, smooth=False):
    m = bpy.data.meshes.new(name); m.from_pydata(verts, [], faces); m.update()
    if smooth: m.shade_smooth()
    o = put(bpy.data.objects.new(name, m))
    if mat: m.materials.append(mat)
    return o

def principled(name, color=(.5, .5, .5), rough=.5, metal=0.0, **more):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1); b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal
    for k, v in more.items(): b.inputs[k.replace("_", " ")].default_value = v
    return m
def stone(name, tex, size=2.0, tint=(1, 1, 1), bump=0.6, rough=(0.0, 1.0), gain=1.0, dist=0.03):
    """A photographed surface laid on by box projection; size: metres one picture covers."""
    m = bpy.data.materials.new(name); m.use_nodes = True
    t = m.node_tree; n, l = t.nodes, t.links; b = n["Principled BSDF"]
    co = n.new("ShaderNodeTexCoord"); mp = n.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (1 / size,) * 3
    geo = n.new("ShaderNodeNewGeometry"); l.new(geo.outputs["Position"], mp.inputs["Vector"])
    def pic(kind, data):
        i = n.new("ShaderNodeTexImage"); i.image = bpy.data.images.load(f"{HERE}/tex/{tex}/{kind}.jpg", check_existing=True)
        i.projection = "BOX"; i.projection_blend = 0.25
        if data: i.image.colorspace_settings.name = "Non-Color"
        l.new(mp.outputs[0], i.inputs[0]); return i
    d = pic("diff", False)
    mul = n.new("ShaderNodeMix"); mul.data_type = "RGBA"; mul.blend_type = "MULTIPLY"; mul.inputs["Factor"].default_value = 1
    l.new(d.outputs[0], mul.inputs[6]); mul.inputs[7].default_value = (*[c * gain for c in tint], 1); l.new(mul.outputs[2], b.inputs["Base Color"])
    r = pic("rough", True); mr = n.new("ShaderNodeMapRange"); mr.inputs["To Min"].default_value, mr.inputs["To Max"].default_value = rough
    l.new(r.outputs[0], mr.inputs[0]); l.new(mr.outputs[0], b.inputs["Roughness"])
    h = pic("disp", True); bp = n.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = bump; bp.inputs["Distance"].default_value = dist
    l.new(h.outputs[0], bp.inputs["Height"]); l.new(bp.outputs[0], b.inputs["Normal"])
    return m

def lathe(name, profile, at, mat, steps=48):
    """profile: [(radius, height)]"""
    v, f = [], []
    for r, z in profile:
        for i in range(steps): a = 2 * math.pi * i / steps; v.append((r * math.cos(a), r * math.sin(a), z))
    for k in range(len(profile) - 1):
        for i in range(steps): j = (i + 1) % steps; f.append((k * steps + i, k * steps + j, (k + 1) * steps + j, (k + 1) * steps + i))
    f.append(tuple(range(steps))[::-1]); f.append(tuple((len(profile) - 1) * steps + i for i in range(steps)))
    o = mesh(name, v, f, mat, True); o.location = at
    e = o.modifiers.new("e", "EDGE_SPLIT"); e.split_angle = math.radians(35)
    return o
def box(name, size, at, mat, bevel=0.02, rot=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=at); o = bpy.context.object; o.name = name; o.scale = size; o.rotation_euler[2] = rot
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel: b = o.modifiers.new("b", "BEVEL"); b.width = bevel; b.segments = 3
    o.data.materials.append(mat); return o

def arch(cx, w, spring, base=0.0, steps=28):
    """The outline of an arched opening, bottom left up and over to bottom right."""
    r = w / 2; pts = [(cx - r, base)]
    pts += [(cx - r * math.cos(math.pi * i / steps), spring + r * math.sin(math.pi * i / steps)) for i in range(steps + 1)]
    return pts + [(cx + r, base)]
def wall(name, x0, x1, z1, holes, y, thick, mat):
    """A wall with openings, its front at y."""
    c = bpy.data.curves.new(name, "CURVE"); c.dimensions = "2D"; c.fill_mode = "BOTH"; c.extrude = thick / 2
    for pts in [[(x0, -0.5), (x1, -0.5), (x1, z1), (x0, z1)], *holes]:
        s = c.splines.new("POLY"); s.points.add(len(pts) - 1); s.use_cyclic_u = True
        for p, (x, z) in zip(s.points, pts): p.co = (x, z, 0, 1)
    o = put(bpy.data.objects.new(name, c))
    bpy.context.view_layer.update(); m = bpy.data.meshes.new_from_object(o); bpy.data.objects.remove(o)
    m.transform(Matrix.Translation((0, y + thick / 2, 0)) @ Matrix.Rotation(math.pi / 2, 4, "X")); m.materials.clear(); m.materials.append(mat)
    return put(bpy.data.objects.new(name, m))
def trim(name, pts, y, width, depth, mat):
    """A moulding along an outline (x, z), standing out of the wall at y."""
    shape = [(-.5, 0), (-.5, .55), (-.38, .8), (-.2, .8), (-.12, 1), (.12, 1), (.2, .8), (.38, .8), (.5, .55), (.5, 0)]
    P = [Vector((x, 0, z)) for x, z in pts]; v, f = [], []
    for i, p in enumerate(P):
        a, b = P[max(0, i - 1)], P[min(len(P) - 1, i + 1)]; d = (b - a).normalized(); n = Vector((-d.z, 0, d.x))
        for s, t in shape: q = p + n * s * width; v.append((q.x, y - t * depth, q.z))
    k = len(shape)
    for i in range(len(P) - 1):
        for j in range(k - 1): f.append((i * k + j, i * k + j + 1, (i + 1) * k + j + 1, (i + 1) * k + j))
    return mesh(name, v, f, mat)

def model(id, at, size, rot=(0, 0, 0), axis=2, only=None):
    """A scanned model standing on `at`, scaled so that it is `size` along `axis`."""
    had = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=f"{HERE}/mod/{id}/{id}.gltf")
    new = [o for o in bpy.data.objects if o not in had]
    if only:
        for o in [o for o in new if o.type == "MESH" and not any(k in o.name for k in only)]: new.remove(o); bpy.data.objects.remove(o)
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ Vector(c) for o in new if o.type == "MESH" for c in o.bound_box]
    lo = Vector([min(p[i] for p in pts) for i in range(3)]); hi = Vector([max(p[i] for p in pts) for i in range(3)])
    e = put(bpy.data.objects.new(id, None)); k = size / (hi - lo)[axis]
    mid = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))
    for o in new:
        if o.parent is None: o.parent = e; o.matrix_parent_inverse = Matrix.Translation(-mid)
    e.scale = (k,) * 3; e.location = at; e.rotation_euler = [math.radians(r) for r in rot]
    return e

def area(at, to, size, watts, color=(1, 1, 1), group=None, spread=180, size_y=None):
    l = bpy.data.lights.new("a", "AREA"); l.energy = watts; l.color = color; l.size = size; l.spread = math.radians(spread)
    if size_y: l.shape = "RECTANGLE"; l.size_y = size_y
    o = put(bpy.data.objects.new("a", l)); o.location = at; o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler(); o.visible_camera = False
    if group: o.lightgroup = group
    return o
def spot(at, to, watts, angle, color=(1, 1, 1), blend=.6, r=.08, group=None):
    l = bpy.data.lights.new("s", "SPOT"); l.energy = watts; l.color = color; l.spot_size = math.radians(angle); l.spot_blend = blend; l.shadow_soft_size = r
    o = put(bpy.data.objects.new("s", l)); o.location = at; o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    if group: o.lightgroup = group
    return o
FIRE = (1.0, .56, .27)
def flame(at, h=.16, watts=14, thin=1.0, glow=9):
    """A flame: hot and see-through low down, orange and thin at its tip, and the light it gives."""
    prof = [(.001, 0), (.1, .03), (.17, .1), (.2, .2), (.19, .32), (.145, .48), (.09, .65), (.04, .84), (.001, 1)]
    m = bpy.data.materials.get(f"flame{glow}")
    if not m:
        m = bpy.data.materials.new(f"flame{glow}"); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); N = t.nodes.new; L = t.links
        out, em, tr, mx = N("ShaderNodeOutputMaterial"), N("ShaderNodeEmission"), N("ShaderNodeBsdfTransparent"), N("ShaderNodeMixShader")
        co, sp, rp, lw, fade, mul = N("ShaderNodeTexCoord"), N("ShaderNodeSeparateXYZ"), N("ShaderNodeValToRGB"), N("ShaderNodeLayerWeight"), N("ShaderNodeValToRGB"), N("ShaderNodeMath")
        rp.color_ramp.elements[0].color = (.9, .42, .14, 1); rp.color_ramp.elements[1].color = (1, .17, .02, 1)
        for p, k in ((.22, (1, .66, .3, 1)), (.55, (1, .42, .1, 1))): rp.color_ramp.elements.new(p).color = k
        fade.color_ramp.elements[0].color = (.25,) * 3 + (1,); fade.color_ramp.elements[1].color = (.05,) * 3 + (1,)
        for p, k in ((.18, 1), (.6, .85)): fade.color_ramp.elements.new(p).color = (k, k, k, 1)
        lw.inputs[0].default_value = .5; inv = N("ShaderNodeMath"); inv.operation = "SUBTRACT"; inv.inputs[0].default_value = 1; mul.operation = "MULTIPLY"; em.inputs[1].default_value = glow
        L.new(co.outputs["Generated"], sp.inputs[0]); L.new(sp.outputs[2], rp.inputs[0]); L.new(sp.outputs[2], fade.inputs[0]); L.new(rp.outputs[0], em.inputs[0])
        L.new(lw.outputs["Facing"], inv.inputs[1]); L.new(inv.outputs[0], mul.inputs[0]); L.new(fade.outputs[0], mul.inputs[1]); L.new(mul.outputs[0], mx.inputs[0]); L.new(tr.outputs[0], mx.inputs[1]); L.new(em.outputs[0], mx.inputs[2]); L.new(mx.outputs[0], out.inputs[0])
    bx, by, ph = random.uniform(-.12, .12), random.uniform(-.1, .1), random.uniform(0, 6)
    o = lathe("flame", [(r * h * thin, z * h) for r, z in prof], at, m, 24); o.visible_shadow = False; o.lightgroup = "fire"; o.modifiers.clear()
    for v in o.data.vertices:  # it licks to one side
        z = v.co.z / h; v.co.x += h * (bx * z * z + .05 * z * math.sin(ph + 5 * z)); v.co.y += h * by * z * z
    if watts:
        g = bpy.data.lights.new("f", "POINT"); g.energy = watts; g.color = FIRE; g.shadow_soft_size = .05
        p = put(bpy.data.objects.new("f", g)); p.location = Vector(at) + Vector((0, -.04, h * .5)); p.lightgroup = "fire"
WAX = lambda: bpy.data.materials.get("wax") or principled("wax", (.82, .7, .5), .45, Subsurface_Weight=.6, Subsurface_Scale=.05)
def candle(at, h, r=.035, watts=5):
    lathe("candle", [(r * 1.02, 0), (r, h * .5), (r * .98, h - .01), (r * .8, h), (r * .3, h - .012)], at, WAX(), 24)
    flame(Vector(at) + Vector((0, 0, h)), .085, watts)

def camera(at, to, lens, shift_y=0.0, dof=None, stop=2.8):
    c = bpy.data.cameras.new("c"); c.lens = lens; c.shift_y = shift_y; o = put(bpy.data.objects.new("c", c)); o.location = at
    o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    if dof: c.dof.use_dof = True; c.dof.focus_distance = dof; c.dof.aperture_fstop = stop
    bpy.context.scene.camera = o; return o
def haze(density, at=(0, 0, 3), size=(30, 14, 12)):
    m = bpy.data.materials.new("haze"); m.use_nodes = True; t = m.node_tree; t.nodes.clear()
    o, v = t.nodes.new("ShaderNodeOutputMaterial"), t.nodes.new("ShaderNodeVolumePrincipled"); v.inputs["Density"].default_value = density; v.inputs["Anisotropy"].default_value = .35
    t.links.new(v.outputs[0], o.inputs["Volume"]); b = box("haze", size, at, m, 0); b.visible_shadow = False; return b
def render(name, glare=True):
    """The picture, and what the fire adds to it on its own (<name>-fire)."""
    s = bpy.context.scene; vl = s.view_layers[0]
    if opt("fire", 0): vl.lightgroups.add(name="fire")
    s.use_nodes = True; t = s.node_tree; t.nodes.clear(); rl = t.nodes.new("CompositorNodeRLayers"); out = t.nodes.new("CompositorNodeComposite"); g = t.nodes.new("CompositorNodeGlare")
    g.glare_type = "FOG_GLOW"; g.quality = "HIGH"
    for k, v in (("Threshold", 1.6), ("Strength", .22), ("Size", .45)):
        if k in g.inputs: g.inputs[k].default_value = v
    if glare: t.links.new(rl.outputs["Image"], g.inputs[0]); t.links.new(g.outputs[0], out.inputs[0])
    else: t.links.new(rl.outputs["Image"], out.inputs[0])
    if opt("fire", 0):
        f = t.nodes.new("CompositorNodeOutputFile"); f.base_path = f"{HERE}/out"; f.file_slots[0].path = name + "-fire-"; f.format.file_format = "PNG"; t.links.new(rl.outputs["Combined_fire"], f.inputs[0])
    s.render.image_settings.file_format = "PNG"; s.render.filepath = f"{HERE}/out/{name}.png"; bpy.ops.render.render(write_still=True)
