"""Measures clipping through the jaw's whole range and looks for loose parts: check.py <raptor.blend>."""
import sys
import bpy
import numpy as np
from mathutils.bvhtree import BVHTree

bpy.ops.wm.open_mainfile(filepath=sys.argv[1])
scene, data = bpy.context.scene, bpy.data
for o in data.objects:
    m = o.modifiers.get("Surface")
    if m:
        m.levels = m.total_levels
head = data.objects["Head"]
teeth = list(data.collections["Teeth"].objects)
upper, lower = ([o for o in teeth if o.name.startswith(k)] for k in ("Upper", "Lower"))
skull, jaw = data.objects["Cranium"], data.objects["Mandible"]
shades = list(data.collections["Sunglasses"].objects)
failed = []


def local(o):
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get())
    me = e.to_mesh()
    co = np.zeros(len(me.vertices) * 3, "f")
    me.vertices.foreach_get("co", co)
    return co.reshape(-1, 3), [tuple(p.vertices) for p in me.polygons]


shape = {o.name: local(o) for o in [skull, jaw, *teeth, *shades]}


def tree(o):
    m = np.array(o.matrix_world)
    v, f = shape[o.name]
    return BVHTree.FromPolygons((v @ m[:3, :3].T + m[:3, 3]).tolist(), f)


def verdict(text, good):
    print(("ok   " if good else "FAIL ") + text)
    if not good:
        failed.append(text)


def pieces(name):
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    v, f = shape[name]
    e = np.array([(p[i], p[i - 1]) for p in f for i in range(len(p))])
    return connected_components(coo_matrix((np.ones(len(e)), e.T), shape=(len(v),) * 2), directed=False)[0]


head["gape"] = 0.0
head.update_tag()
bpy.context.view_layer.update()
still = {o.name: tree(o) for o in [skull, *upper, *shades]}
worst = {}
for gape in range(0, 49, 3):
    head["gape"] = float(gape)
    head.update_tag()
    bpy.context.view_layer.update()
    moving = {o.name: tree(o) for o in [jaw, *lower]}
    for a in moving:
        for b in still:
            n = len(moving[a].overlap(still[b]))
            if n:
                worst.setdefault((a, b), []).append((gape, n))
                f, i = shape[b][1], moving[a].overlap(still[b])[0][1]
                worst[(a, b)][-1] += (np.round(shape[b][0][f[i][0]] * 100 + (205, 0, 40), 1).tolist(),)
for pair, hits in worst.items():
    print("     touching:", *pair, hits)
verdict("jaw 0 to 48 degrees: nothing on the jaw meets the skull, upper teeth or glasses", not worst)
for bone, row in ((skull, upper), (jaw, lower)):
    head["gape"] = 0.0
    host = tree(bone)
    loose = [t.name for t in row if not host.overlap(tree(t))]
    verdict(f"{len(row)} teeth rooted in the {bone.name} {loose or ''}", not loose)
for row in (upper, lower):
    built = [tree(t) for t in row]
    clash = [(row[i].name, row[j].name) for i in range(len(row)) for j in range(i) if built[i].overlap(built[j])]
    verdict(f"neighbouring teeth apart {clash or ''}", not clash)
for o in (skull, jaw, *(s for s in shades)):
    n = pieces(o.name)
    verdict(f"{o.name} is one connected piece ({n})", n == 1)
bone = still["Cranium"]
for s in shades:
    verdict(f"{s.name} does not cut the bone", not bone.overlap(still[s.name]))
    if not s.name.startswith("Lens"):
        v, _ = shape[s.name]
        m = np.array(s.matrix_world)
        p = v @ m[:3, :3].T + m[:3, 3]
        gap = min(bone.find_nearest(q)[3] for q in p[::3]) * 100
        verdict(f"{s.name} rests {gap:.2f} mm from the bone", gap < 1.3)
frame = still["Frame"]
for s in ("Temple.L", "Temple.R", "Lens.L", "Lens.R"):
    v, _ = shape[s]
    m = np.array(data.objects[s].matrix_world)
    gap = min(frame.find_nearest(q)[3] for q in v @ m[:3, :3].T + m[:3, 3]) * 100
    verdict(f"{s} meets the frame ({gap:.2f} mm)", gap < 0.4)
sys.exit(bool(failed))
