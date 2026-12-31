"""Cuts the hoodie and the shorts as single layers of even quads and lets them drape: cloth.py <folder>.

The cloth falls over a padded stand-in for the body (`mannequin`), because bare bones would not fill it.
"""
import pathlib
import pickle
import sys
import time
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from scipy.interpolate import PchipInterpolator
from skimage.measure import marching_cubes

sys.path[:0] = [str(pathlib.Path(__file__).parents[1])]
from plan import ARM, LEG, unit  # noqa: E402
from skeleton import WORLD, Q, tube  # noqa: E402
from solid import join  # noqa: E402

# height: half width, half depth, middle (x)
TORSO = {3.40: (.80, .62, .02), 3.70: (.86, .68, .00), 3.95: (.95, .76, -.03), 4.5: (.95, .76, -.02), 5.0: (.96, .73, .02), 5.4: (.97, .67, .05),
         5.68: (.90, .59, .09), 5.88: (.66, .48, .14), 6.03: (.42, .37, .19), 6.3: (.24, .26, .24)}
SLEEVE = [(0.06, 0.60, 5.45, 0.34), (0.06, 0.97, 5.28, 0.390), (0.09, 1.38, 4.78, 0.385), (-0.03, 1.71, 4.38, 0.370), (-0.080, 1.850, 4.15, 0.182), (-0.13, 1.98, 3.96, 0.160)]
HIPS = {2.9: (.80, .60, .07), 3.2: (.90, .66, .08), 3.45: (.84, .63, .08), 3.8: (.72, .55, .08), 4.1: (.70, .53, .08)}
LEGS = [(0.05, 0.42, 3.20, 0.46), (-0.02, 0.54, 2.85, 0.525), (-0.09, 0.65, 2.45, 0.575), (-0.14, 0.715, 2.0, 0.60)]
HEM, BAND = 3.42, 3.68
NECKLINE = np.array([0.18, 0, 5.90]), unit((-0.30, 0, 1.0))
CUFF_END, CUFF_TOP = 0.02, 0.30
TROUSER_HEM = np.array([-0.10, 0.62, 2.33]), unit(np.array(LEG["knee"]) - LEG["hip"] + (0, 0, -0.9))
WAIST = 3.78
TAIL_HOLE = np.array([0.68, 0, 3.255]), unit((1.0, 0, -0.80)), 0.275


def loft(p, table, grow=0.0, power=2.5):
    z = np.array(sorted(table))
    w, d, c = (PchipInterpolator(z, [table[k][i] for k in z])(np.clip(p[..., 2], z[0], z[-1])).astype(np.float32) for i in range(3))
    w, d = w + grow, d + grow
    r = (np.abs((p[..., 0] - c) / d) ** power + np.abs(p[..., 1] / w) ** power) ** (1 / power)
    return (r - 1) * np.minimum(w, d)


def both(p):
    return np.stack([p[..., 0], np.abs(p[..., 1]), p[..., 2]], -1)


def torso_field(p):
    return np.maximum(loft(p, TORSO), np.maximum(3.2 - p[..., 2], p[..., 2] - 6.25))


def sleeve_field(p):
    return tube(both(p), SLEEVE)


def hoodie_field(p):
    return join(torso_field(p), sleeve_field(p), 0.14)


def leg_field(p):
    return tube(both(p), LEGS, (1.12, 1, 1))


def shorts_field(p):
    top = np.maximum(loft(p, HIPS), np.maximum(3.0 - p[..., 2], p[..., 2] - 4.05))
    return join(top, leg_field(p), 0.10)


FOREARM = unit(np.array(ARM["wrist"]) - ARM["elbow"])


def beyond(kind, p):
    """Positive where the cloth ends; every row is one opening."""
    q = both(p)
    if kind == "Hoodie":
        return np.stack([HEM - p[:, 2], (p - NECKLINE[0]) @ NECKLINE[1], np.where(q[:, 1] > 1.2, (q - ARM["wrist"]) @ FOREARM + CUFF_END, -9.0)])
    rel = p - TAIL_HOLE[0]
    along = rel @ TAIL_HOLE[1]
    off = np.linalg.norm(rel - along[:, None] * TAIL_HOLE[1], axis=1)
    return np.stack([p[:, 2] - WAIST, (q - TROUSER_HEM[0]) @ TROUSER_HEM[1], np.where(p[:, 0] > 0.35, TAIL_HOLE[2] - off, -9.0)])


def trim(kind, v, faces):
    """Removes the faces past an opening and draws the rim onto it, so that the edge is a clean loop of quads."""
    f = np.array(faces)
    for row in range(3):
        for _ in range(2):
            b = beyond(kind, v)[row]
            keep = b[f].mean(1) < 0
            f = f[keep]
            e = np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 3]], f[:, [3, 0]]]), 1)
            u, n = np.unique(e, axis=0, return_counts=True)
            rim = np.unique(u[n == 1])
            rim = rim[np.abs(b[rim]) < 0.2]
            for _ in range(4):
                b = beyond(kind, v)[row]
                grad = np.stack([(beyond(kind, v[rim] + h)[row] - beyond(kind, v[rim] - h)[row]) / 2e-3 for h in np.eye(3) * 1e-3], 1)
                v[rim] -= grad * b[rim, None]
                for a in ring_order(u[n == 1], set(rim.tolist())):
                    v[a] = v[a] * 0.5 + (v[np.roll(a, 1)] + v[np.roll(a, -1)]) * 0.25
    near = np.abs(beyond(kind, v)).min(0) < 0.25
    fixed = np.zeros(len(v), bool)
    fixed[np.concatenate(rims(f))] = True
    for _ in range(8):
        v = np.where((near & ~fixed)[:, None], relaxed(v, f), v)
    used = np.unique(f)
    index = np.zeros(len(v), int)
    index[used] = np.arange(len(used))
    return v[used], index[f]


def relaxed(v, f, much=0.6):
    e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 3]], f[:, [3, 0]]])
    e = np.concatenate([e, e[:, ::-1]])
    total, count = np.zeros_like(v), np.bincount(e[:, 0], minlength=len(v))
    np.add.at(total, e[:, 0], v[e[:, 1]])
    return v + much * np.where(count[:, None] > 0, total / np.maximum(count, 1)[:, None] - v, 0)


def ring_order(edges, among=None):
    """Splits rim edges into closed loops of vertices in walking order."""
    near = {}
    for a, b in edges.tolist():
        if among is None or a in among and b in among:
            near.setdefault(a, []).append(b)
            near.setdefault(b, []).append(a)
    out, seen = [], set()
    for start in near:
        if start in seen or len(near[start]) != 2:
            continue
        walk, last, at = [start], None, start
        while True:
            step = [n for n in near[at] if n != last]
            if not step:
                break
            last, at = at, step[0]
            if at == start:
                out.append(np.array(walk))
                break
            if at in walk or len(near[at]) != 2:
                break
            walk.append(at)
        seen.update(walk)
    return out


def rims(f):
    e = np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 3]], f[:, [3, 0]]]), 1)
    u, n = np.unique(e, axis=0, return_counts=True)
    return ring_order(u[n == 1])


def cut_out(kind):
    import bpy
    field, lo, hi, faces = {"Hoodie": (hoodie_field, (-1.15, -2.45, 3.1), (1.05, 2.45, 6.45), 12000), "Shorts": (shorts_field, (-0.95, -1.45, 1.8), (1.05, 1.45, 4.2), 7000)}[kind]
    step = 0.03
    q = Q(WORLD, lo, hi, step)
    # WORLD looks along y; its axes only reorder the world's
    p = q.p @ WORLD.axes.astype(np.float32) + WORLD.at.astype(np.float32)
    d = np.pad(field(p), 1, constant_values=1.0)
    v, f, _, _ = marching_cubes(d, 0, spacing=(step,) * 3)
    v = (v + q.lo - step) @ WORLD.axes
    bpy.ops.wm.read_factory_settings(use_empty=True)
    me = bpy.data.meshes.new(kind)
    me.from_pydata((v * 100).tolist(), [], f.tolist())
    o = bpy.data.objects.new(kind, me)
    bpy.context.scene.collection.objects.link(o)
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    me.remesh_voxel_size = 2.4
    bpy.ops.object.voxel_remesh()
    bpy.ops.object.quadriflow_remesh(mode="FACES", target_faces=faces, use_mesh_symmetry=False, seed=1)
    v = np.zeros(len(o.data.vertices) * 3, "f")
    o.data.vertices.foreach_get("co", v)
    quads = [tuple(x.vertices) for x in o.data.polygons]
    assert all(len(x) == 4 for x in quads)
    v, f = trim(kind, v.reshape(-1, 3).astype(float) / 100, quads)
    a, b, c, _ = (v[f[:, i]] for i in range(4))
    middle = v[f].mean(1)
    inside = np.stack([middle[:, 0] * 0 + 0.05, middle[:, 1] * 0.55, middle[:, 2]], 1)
    if (np.einsum("ij,ij->i", np.cross(b - a, c - a), middle - inside) > 0).mean() < 0.5:
        f = f[:, ::-1]
    print(kind, len(v), "points", len(f), "quads, openings:", [len(r) for r in rims(f)], flush=True)
    return kind, v, f



def mannequin():
    """name -> (bone it moves with, solid, box)."""
    knee, hip = np.array(LEG["knee"]), np.array(LEG["hip"])
    slim = {k: (w - 0.10, d - 0.10, c) for k, (w, d, c) in TORSO.items()}
    hips = {k: (w - 0.09, d - 0.09, c) for k, (w, d, c) in HIPS.items()}
    out = {
        "Chest": ("Chest", lambda p: np.maximum(loft(p, slim), np.maximum(4.35 - p[..., 2], p[..., 2] - 5.98)), (-1, -1, 4.2), (1, 1, 6.1)),
        "Waist": ("Waist", lambda p: np.maximum(loft(p, slim, -0.02), np.maximum(3.75 - p[..., 2], p[..., 2] - 4.65)), (-1, -1, 3.6), (1, 1, 4.8)),
        "Hips": ("Hips", lambda p: np.maximum(loft(p, hips), np.maximum(3.05 - p[..., 2], p[..., 2] - 3.95)), (-1, -1, 2.9), (1, 1, 4.1)),
    }
    for s, side in ((1, "R"), (-1, "L")):
        m = np.array([1, s, 1])
        a, e, w = (np.array(ARM[k]) for k in ("shoulder", "elbow", "wrist"))
        t = unit(w - e)
        pts = lambda *q: [(*(np.array(c) * m), r) for c, r in q]
        out[f"UpperArm.{side}"] = f"UpperArm.{side}", (lambda p, q=pts((a, .20), (e, .19)): tube(p, q)), *box(m, a, e, .25)
        out[f"Forearm.{side}"] = f"Forearm.{side}", (lambda p, q=pts((e, .19), (e + t * .55, .165), (w - t * .02, .15)): tube(p, q)), *box(m, e, w, .25)
        out[f"Thigh.{side}"] = f"Thigh.{side}", (lambda p, q=pts((hip + (0, .05, -.1), .36), (hip * .3 + knee * .7, .34), (knee, .20)): tube(p, q)), *box(m, hip, knee, .45)
    return out


def box(m, a, b, r):
    p = np.stack([a * m, b * m])
    return p.min(0) - r, p.max(0) + r


def solid_mesh(field, lo, hi, step=0.05):
    ax = [np.arange(a, b + step, step) for a, b in zip(lo, hi)]
    p = np.stack(np.meshgrid(*ax, indexing="ij"), -1).astype(np.float32)
    v, f, _, _ = marching_cubes(np.pad(field(p), 1, constant_values=1.0), 0, spacing=(step,) * 3)
    v = v + np.array(lo, float) - step
    volume = np.einsum("ij,ij->i", v[f[:, 0]], np.cross(v[f[:, 1]], v[f[:, 2]])).sum()
    return v, f if volume > 0 else f[:, ::-1]



def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def hold(kind, v):
    """How firmly each point keeps its cut place: neckline, bands and openings are sewn, the rest is loose."""
    b = -beyond(kind, v)
    if kind == "Hoodie":
        return np.maximum.reduce([1 - smoothstep(0.05, 0.42, b[1]), 0.9 * (1 - smoothstep(0.20, 0.34, b[0])), 0.9 * (1 - smoothstep(0.20, 0.32, b[2]))])
    return np.maximum.reduce([1 - smoothstep(0.25, 0.42, b[0]), 0.9 * (1 - smoothstep(0.03, 0.22, b[2])), 0.55 * (1 - smoothstep(0.02, 0.10, b[1]))])


def loose(kind, v):
    """Extra cloth, so that it folds: most in the sleeves and above the hem."""
    q = both(v)
    if kind == "Hoodie":
        arm = smoothstep(0.0, 0.25, torso_field(v) - sleeve_field(v))
        return np.clip(0.30 + 0.70 * arm + 0.35 * (1 - smoothstep(3.75, 4.5, v[:, 2])), 0, 1)
    return 0.5 + 0 * q[:, 0]


def drape(job):
    import bpy
    kind, v, f = job
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    for name, (_, field, lo, hi) in mannequin().items():
        if kind == "Shorts" and name.split(".")[0] in ("Chest", "UpperArm", "Forearm", "Waist") or kind == "Hoodie" and name.startswith("Thigh"):
            continue
        p, t = solid_mesh(field, lo, hi)
        me = bpy.data.meshes.new(name)
        me.from_pydata(p.tolist(), [], t.tolist())
        o = bpy.data.objects.new(name, me)
        scene.collection.objects.link(o)
        c = o.modifiers.new("Collision", "COLLISION")
        o.collision.thickness_outer, o.collision.cloth_friction = 0.015, 12
    me = bpy.data.meshes.new(kind)
    me.from_pydata(v.tolist(), [], f.tolist())
    o = bpy.data.objects.new(kind, me)
    scene.collection.objects.link(o)
    for name, w in (("hold", hold(kind, v)), ("loose", loose(kind, v))):
        g = o.vertex_groups.new(name=name)
        for i, x in enumerate(w):
            g.add([i], float(x), "REPLACE")
    c = o.modifiers.new("Cloth", "CLOTH")
    s = c.settings
    s.quality, s.mass, s.air_damping = 5, 0.5, 3.0
    s.tension_stiffness = s.compression_stiffness = 28
    s.shear_stiffness, s.bending_stiffness = 12, 9.0 if kind == "Hoodie" else 12.0
    s.tension_damping = s.compression_damping = 18
    s.shear_damping, s.bending_damping = 12, 1.5
    s.vertex_group_mass, s.pin_stiffness = "hold", 6.0
    s.vertex_group_shrink, s.shrink_min, s.shrink_max = "loose", 0.0, -0.055 if kind == "Hoodie" else -0.03
    s.effector_weights.gravity = 0.55
    c.collision_settings.distance_min = 0.015
    c.collision_settings.collision_quality = 2
    c.collision_settings.use_self_collision = True
    c.collision_settings.self_distance_min = 0.02
    c.collision_settings.self_friction = 8
    last = 55
    c.point_cache.frame_end = last
    began = time.time()
    for i in range(1, last + 1):
        scene.frame_set(i)
        if i in (2, 10, 30):
            print(kind, "frame", i, f"{time.time() - began:.0f}s", flush=True)
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get())
    out = np.zeros(len(v) * 3, "f")
    e.data.vertices.foreach_get("co", out)
    out = out.reshape(-1, 3).astype(float)
    free = 1 - hold(kind, v)[:, None]
    for _ in range(5):
        out = out + free * (relaxed(out, f) - out)
        out = out + free * (relaxed(out, f, -0.62) - out)
    for _ in range(3):
        out = out + free * (relaxed(out, f) - out)
    print(kind, "moved", np.linalg.norm(out - v, axis=1).max().round(3), flush=True)
    return kind, dict(cut=v, points=out, faces=f)


if __name__ == "__main__":
    folder = pathlib.Path(sys.argv[1])
    with ProcessPoolExecutor(2) as pool:
        cuts = list(pool.map(cut_out, ("Hoodie", "Shorts")))
        pickle.dump({k: dict(cut=v, points=v, faces=f) for k, v, f in cuts}, open(folder / "cloth.pkl", "wb"))
        done = dict(pool.map(drape, cuts))
    pickle.dump(done, open(folder / "cloth.pkl", "wb"))
