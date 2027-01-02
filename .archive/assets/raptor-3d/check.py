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
pairs = {c.name: list(c.objects) for c in data.collections["Sunglasses"].children}
shades = [o for p in pairs.values() for o in p]
for o in shades:
    o.hide_viewport = False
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
                worst[(a, b)][-1] += (np.round(shape[b][0][f[i][0]] * 100 + (165, 0, 40), 1).tolist(),)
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
for o in (skull, jaw):
    n = pieces(o.name)
    verdict(f"{o.name} is one connected piece ({n})", n == 1)
bone = still["Cranium"]


def points(o):
    m = np.array(o.matrix_world)
    return shape[o.name][0] @ m[:3, :3].T + m[:3, 3]


def openings(name):
    """Holes through a closed surface; -1 if it is not closed."""
    v, f = shape[name]
    edges = {}
    for q in f:
        for i in range(len(q)):
            k = (min(q[i], q[i - 1]), max(q[i], q[i - 1]))
            edges[k] = edges.get(k, 0) + 1
    return 1 - (len(v) - len(edges) + len(f)) // 2 if set(edges.values()) == {2} else -1


def nearest(o, host):
    return min(host.find_nearest(q)[3] for q in points(o)[::2]) * 100


for design, parts in pairs.items():
    part = {o.name.split(".", 1)[1]: o for o in parts}
    cuts = [k for k, o in part.items() if bone.overlap(still[o.name])]
    verdict(f"{design}: nothing cuts the bone {cuts or ''}", not cuts)
    n = openings(part["Front"].name)
    verdict(f"{design}: Front is one solid plate with two lens openings ({n})", n == 2 and pieces(part["Front"].name) == 1)
    for k in ("Front", "Temple.L", "Temple.R"):
        gap = nearest(part[k], bone)
        verdict(f"{design}: {k} rests {gap:.2f} mm from the bone", gap < 0.8)
    for s in "LR":
        gap = nearest(part[f"Lens.{s}"], still[part["Front"].name])
        verdict(f"{design}: Lens.{s} sits in the front ({gap:.2f} mm)", gap < 0.4)
        gap = nearest(part[f"Hinge.{s}"], still[part[f"Temple.{s}"].name])
        verdict(f"{design}: Hinge.{s} holds the temple ({gap:.2f} mm)", gap < 0.4)
    clear = nearest(part["Lens.L"], bone), nearest(part["Lens.R"], bone)
    print(f"     {design}: lenses {clear[0]:.2f} and {clear[1]:.2f} mm from the bone")
sys.exit(bool(failed))
