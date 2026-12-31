"""Measures the whole figure in motion: body/check.py <velo.blend> [first/of] [Acting] [-bare].

Bones and pointer against their neighbours and against each other, joints that open, anything that breaks through the clothes, feet on the ground,
and how far the light of the pointer is from the line it draws.
Depths are in units; the figure is about 8 units tall. `first/of` checks one share of the frames so that several can run side by side.
`Acting` looks at the clips of acting.py alone, `-bare` leaves the clothes out.
"""
import itertools
import pathlib
import sys
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from scipy.spatial import cKDTree

sys.path[:0] = [str(pathlib.Path(__file__).parents[1])]
import acting  # noqa: E402
import motion  # noqa: E402
import poses  # noqa: E402
import telling  # noqa: E402
from plan import DORSAL, FINGERS, NECK, TAIL, TOES  # noqa: E402

bpy.ops.wm.open_mainfile(filepath=sys.argv[1])
share, of = map(int, (sys.argv[2] if len(sys.argv) > 2 else "0/1").split("/"))
data = bpy.data
rig = data.objects["VeloRig"]
if rig.animation_data:
    rig.animation_data.action = None
for o in data.objects:
    for m in o.modifiers:
        if m.type == "SOLIDIFY":
            m.show_viewport = False
failed = []


def corners(o):
    v = np.empty(len(o.data.vertices) * 3, "f")
    o.data.vertices.foreach_get("co", v)
    return v.reshape(-1, 3).astype(float)


bones = {o.name: o for c in data.collections["Skeleton"].children_recursive for o in c.objects if o.type == "MESH"}
head = {n: data.objects[n] for n in ("Cranium", "Mandible")}
for c in data.collections["Sunglasses"].children:
    for o in c.objects:
        if o.name.split(".")[1] in ("Frame", "Arm", "Temple") or "Lens" in o.name:
            head[o.name] = o
stick = {o.name: o for o in data.collections["Pointer"].objects}
solid = {**bones, **head, **stick}
shape = {n: (corners(o), [tuple(p.vertices) for p in o.data.polygons]) for n, o in solid.items()}
slim = {n: v[:: max(1, len(v) // 500)] for n, (v, f) in shape.items()}


def placed(n, v):
    m = np.array(solid[n].matrix_world)
    return v @ m[:3, :3].T + m[:3, 3]


def neighbours():
    """Pairs that meet in a joint: they may come close but must neither cut into each other nor part."""
    chain = [f"Caudal.{i:02d}" for i in range(TAIL, 0, -1)] + ["Sacrum"] + [f"Dorsal.{i:02d}" for i in range(1, DORSAL + 1)] + [f"Cervical.{i:02d}" for i in range(1, NECK + 1)] + ["Cranium"]
    out = list(zip(chain, chain[1:]))
    for s in "RL":
        out += [(f"Ilium.{s}", f"Femur.{s}"), (f"Femur.{s}", f"Tibia.{s}"), (f"Scapula.{s}", f"Humerus.{s}"), (f"Humerus.{s}", f"Ulna.{s}"), (f"Ulna.{s}", f"Carpus.{s}")]
        out += [(f"Tibia.{s}", f"Metatarsal.{n}.{s}") for n in ("III",)]
        out += [(f"Carpus.{s}", f"Palm.{s}")]
        for kind, root, digits in (("Finger", "Palm", FINGERS), ("Toe", "Metatarsal.{}", TOES)):
            for n, d in digits.items():
                row = [f"{root.format(n)}.{s}"] + [f"{kind}.{n}.{i}.{s}" for i in range(1, len(d["bones"]) + 1)]
                out += list(zip(row, row[1:]))
    return [p for p in out if p[0] in solid and p[1] in solid]


def unhidden(n):
    """Which points of an arm bone belong inside the sleeve and are not masked there: the wrist looks out of the cuff."""
    bone = rig.pose.bones[solid[n].parent_bone]
    along = (placed(n, shape[n][0]) - np.array(bone.head)) @ np.array((bone.tail - bone.head).normalized()) / bone.length
    masked = np.array([bool(v.groups) for v in solid[n].data.vertices]) if "sleeved" in solid[n].vertex_groups else False
    return ~masked & (along < (0.8 if bone.name.startswith("Forearm") else 9))


def cloth_tree(name):
    e = data.objects[name].evaluated_get(bpy.context.evaluated_depsgraph_get())
    me = e.to_mesh()
    v = np.empty(len(me.vertices) * 3, "f")
    me.vertices.foreach_get("co", v)
    m = np.array(e.matrix_world)
    v = v.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]
    f = [tuple(p.vertices) for p in me.polygons]
    e.to_mesh_clear()
    return v, BVHTree.FromPolygons(v.tolist(), f)


RAYS = [Vector(d).normalized() for d in ((0.31, 0.87, 0.38), (-0.74, 0.21, 0.64), (0.52, -0.33, -0.79))]


def inside(p, tree):
    votes = 0
    for d in RAYS:
        at, hits = p, 0
        while hits < 40:
            hit = tree.ray_cast(at, d)[0]
            if hit is None:
                break
            at, hits = hit + d * 1e-5, hits + 1
        votes += hits % 2
    return votes >= 2


def depth(v, tree):
    """How far points lie inside a closed bone; a ray that leaves it crosses the surface an odd number of times."""
    worst = 0.0
    for p in v[:: max(1, len(v) // 160)]:
        p = Vector(p)
        if inside(p, tree):
            worst = max(worst, tree.find_nearest(p)[3])
    return worst


def cut_between(a, b, v, lo, hi, tree):
    near = lambda n, m: v[n][((v[n] > lo[m]) & (v[n] < hi[m])).all(1)]
    return max(depth(near(a, b), tree(b)), depth(near(b, a), tree(a)))


joints = neighbours()
joined = set(map(frozenset, joints))
relatives = lambda a, b: frozenset((a, b)) in joined
worst = {k: {} for k in ("joint cuts", "joint opens", "bones cross", "fingers at the stowed pointer", "through cloth", "stowed pointer in the pouch", "bone out of its clothes", "ground", "tip off the line")}


def note(kind, who, value, where):
    if value > worst[kind].get(who, (0, ""))[0]:
        worst[kind][who] = value, where


def rest_state():
    poses.apply(rig, poses.resolved(rig, poses.NEUTRAL))
    v = {n: placed(n, s[0]) for n, s in shape.items()}
    gap = {(a, b): cKDTree(v[a]).query(v[b])[0].min() for a, b in joints}
    trees = {n: BVHTree.FromPolygons(v[n].tolist(), shape[n][1]) for n in shape}
    lo, hi = {n: p.min(0) for n, p in v.items()}, {n: p.max(0) for n, p in v.items()}
    touch = {p: cut_between(*p, v, lo, hi, trees.get) for p in itertools.combinations(shape, 2) if trees[p[0]].overlap(trees[p[1]])}
    return gap, touch


COVERED = dict(Humerus="Hoodie", Ulna="Hoodie", Radius="Hoodie")
gaps, touching = rest_state()
if share == 0:
    print(f"neutral: {len(joints)} joints, widest gap {max(gaps.values()):.3f}; bones grown together at rest: {', '.join(f'{a} & {b} {d:.3f}' for (a, b), d in touching.items() if d > 0.005) or 'none'}")

clips = acting.made(rig)
frames = [(n, s, f) for n, (states, _, loop, _) in clips.items() for f, s in enumerate(states) if f % (24 if loop else 5) == 3]
if "Acting" not in sys.argv:
    frames += [("Performance", s, f) for f, s in motion.performance(clips) if f % 6 == 2] + [("RigTest", s, f) for f, s in motion.rig_test(rig) if f % 6 == 4]
story, marks = acting.story(rig, clips)
marks = dict(marks)
line = dict(enumerate(telling.stroke()[0], marks["draw"] + telling.DRAW_IN))
if "Acting" not in sys.argv:
    frames += [("Pointer", s, f) for f, s in story if (f % 3 == 1 if f < marks["hold"] or f >= marks["store"] and f % 2 else f % 12 == 5)]
for name, state, f in frames[share::of]:
    where = f"{name} {f}"
    poses.apply(rig, state)
    v = {n: placed(n, s[0]) for n, s in shape.items()}
    lo, hi = {n: p.min(0) for n, p in v.items()}, {n: p.max(0) for n, p in v.items()}
    trees = {}
    tree = lambda n: trees.get(n) or trees.setdefault(n, BVHTree.FromPolygons(v[n].tolist(), shape[n][1]))
    for a, b in joints:
        note("joint opens", f"{a} & {b}", cKDTree(v[a]).query(v[b])[0].min() - gaps[a, b], where)
    for a, b in itertools.combinations(shape, 2):
        if a in head and b in head or a in stick and b in stick or (lo[a] > hi[b]).any() or (lo[b] > hi[a]).any():
            continue
        if not tree(a).overlap(tree(b)):
            continue
        kind = "joint cuts" if relatives(a, b) or a.split(".")[0] == b.split(".")[0] else "bones cross"
        if a.startswith("Finger") and b in stick and state["Pointer"][2]["pocketed"] == 1:
            kind = "fingers at the stowed pointer"
        note(kind, f"{a} & {b}", cut_between(a, b, v, lo, hi, tree) - touching.get((a, b), 0), where)
    if name == "Performance" and "-feet" in sys.argv:
        print(f, {n: round(float(v[n][:, 2].min()), 2) for n in v if n.startswith("Toe") and n.split(".")[2] in "34"})
    sole = min(v[n][:, 2].min() for n in v if n.startswith("Toe"))
    note("ground", "below the floor", max(0, -sole), where)
    if name == "Pointer" and f in line:
        tip = np.array(rig.pose.bones["PointerTip"].matrix.translation)
        note("tip off the line", "light", float(np.linalg.norm(tip - line[f])), where)
    if name != "RigTest":
        note("ground", "both feet off the floor", max(0, sole - 0.03), where)
        for c in () if "-bare" in sys.argv else ("Hoodie", "Hoodie.Hood", "Hoodie.Pouch", "Shorts"):
            cv, ct = cloth_tree(c)
            clo, chi = cv.min(0), cv.max(0)
            for n in v:
                if (lo[n] > chi).any() or (hi[n] < clo).any():
                    continue
                if n.split(".")[0] in COVERED and unhidden(n).any():
                    seen = v[n][unhidden(n)]
                    apart = sorted((d if (Vector(p) - at).dot(normal) > 0 else 0) for p in seen[:: max(1, len(seen) // 120)] for at, normal, _, d in [ct.find_nearest(Vector(p))])
                    note("bone out of its clothes", f"{c} & {n}", apart[int(len(apart) * 0.95)] if c == COVERED[n.split(".")[0]] else 0, where)
                through = {q for _, q in ct.overlap(tree(n))}
                if through:
                    pts = v[n][np.unique([i for q in through for i in shape[n][1][q]])]
                    out = 0.0
                    for p in pts[:: max(1, len(pts) // 200)]:
                        at, normal, _, d = ct.find_nearest(Vector(p))
                        out = max(out, d if (Vector(p) - at).dot(normal) > 0 else 0)
                    note("stowed pointer in the pouch" if n in stick and state["Pointer"][2]["pocketed"] == 1 else "through cloth", f"{c} & {n}", out, where)

limits = {"joint cuts": 0.042, "fingers at the stowed pointer": 0.055, "joint opens": 0.05, "bones cross": 0.035, "through cloth": 0.035, "stowed pointer in the pouch": 0.075, "bone out of its clothes": 0.03, "ground": 0.04, "tip off the line": 0.002}
for kind, found in worst.items():
    rows = sorted(((k, *x) for k, x in found.items() if x[0] > limits[kind]), key=lambda r: -r[1])
    print(f"{'ok  ' if not rows else 'LOOK'} {kind}: {len(rows)} over {limits[kind]}, worst within {max([x[0] for x in found.values()] or [0]):.3f}")
    for who, value, where in rows[:14]:
        print(f"       {value:.3f}  {who}  ({where})")
