# lets coins fall on a mound and writes down where they lie: pile.py -- n=600 r=1.2 h=.5 out=p1
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *
import json
n, R, H, name = opt("n", 600), opt("r", 1.2), opt("h", .5), opt("out", "p1")
random.seed(n); bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene
bpy.ops.rigidbody.world_add(); s.rigidbody_world.substeps_per_frame = 6; s.rigidbody_world.solver_iterations = 12
def body(o, kind, shape, fr=.75):
    bpy.context.view_layer.objects.active = o; bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.ops.rigidbody.object_add(type=kind)
    b = o.rigid_body; b.collision_shape = shape; b.friction = fr; b.restitution = .05; b.use_margin = True; b.collision_margin = .001; return b
box("floor", (14, 14, 1), (0, 0, -.5), None or principled("m"), 0); body(bpy.context.object, "PASSIVE", "BOX", .9)
if H > 0:
    # the heap's inside: a rounded hill, so a few thousand coins make a big one
    prof = [(R * (i / 24), H * (math.cos(math.pi * (i / 24)) + 1) / 2) for i in range(24, -1, -1)]
    v, f = [], []
    for k, (r, z) in enumerate(prof):
        for i in range(48): a = 2 * math.pi * i / 48; q = r * (1 + .06 * math.sin(3 * a + 1) + .04 * math.sin(5 * a)); v.append((q * math.cos(a), q * .8 * math.sin(a), z))
    for k in range(24):
        for i in range(48): j = (i + 1) % 48; f.append((k * 48 + i, k * 48 + j, (k + 1) * 48 + j, (k + 1) * 48 + i))
    body(mesh("hill", v, f), "PASSIVE", "MESH", 1)
bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=.062, depth=.012); proto = bpy.context.object; coins = []
for i in range(n):
    a = random.uniform(0, 2 * math.pi); r = R * (.98 if H else .6) * math.sqrt(random.random()) ** 1.25; o = bpy.data.objects.new(f"c{i}", proto.data); put(o)
    o.location = (r * math.cos(a), r * .8 * math.sin(a), H + .25 + (i // 60) * .07 + random.uniform(0, .05)); o.rotation_euler = [random.uniform(-.7, .7), random.uniform(-.7, .7), random.uniform(0, 6)]; coins.append(o)
bpy.ops.object.select_all(action="DESELECT")
for o in coins: o.select_set(True)
bpy.context.view_layer.objects.active = coins[0]; bpy.ops.rigidbody.objects_add(type="ACTIVE")
for o in coins: b = o.rigid_body; b.collision_shape = "CONVEX_HULL"; b.friction = .75; b.restitution = .05; b.use_margin = True; b.collision_margin = .001; b.linear_damping = .12; b.angular_damping = .3
end = 70 + int((n / 60) * 2.3); s.rigidbody_world.point_cache.frame_end = end; s.frame_end = end
for f in range(1, end + 1): s.frame_set(f)
d = bpy.context.evaluated_depsgraph_get()
json.dump({"hill": [R, H], "coins": [[round(x, 4) for row in o.evaluated_get(d).matrix_world for x in row] for o in coins]}, open(f"{HERE}/out/{name}.json", "w")); print("DONE", name, len(coins), end)
