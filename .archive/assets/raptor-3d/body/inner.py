"""The hidden body under the clothes: inner.py <fitted.blend> <body.npz>.

Bones alone would let cloth fall through, so soft volumes that are never drawn give it shoulders, arms, hips and thighs to rest on. Every
moving part is a grid of distances to its bones and volumes; the file also holds where each part is in every frame of every clip.
"""
import pathlib
import sys
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from scipy.ndimage import distance_transform_edt, label

sys.path[:0] = [str(pathlib.Path(__file__).parents[1])]
import acting  # noqa: E402
import figure  # noqa: E402
import poses  # noqa: E402
from plan import ARM  # noqa: E402
from skeleton import tube  # noqa: E402

GAP, FAR = 0.04, 0.24
NECK_PAD = [(0.15, 0, 5.90, 0.34), (0.17, 0, 6.29, 0.235), (0.30, 0, 6.58, 0.20)]


def waist(p):
    """Slimmer than the chest, so that the hoodie hangs free above its band."""
    slim = {k: (w - 0.26, d - 0.20, c) for k, (w, d, c) in figure.TORSO.items()}
    return np.maximum(figure.loft(p, slim), np.maximum(3.75 - p[..., 2], p[..., 2] - 4.75))


def volumes():
    out = {k: (bone, field, lo, hi) for k, (bone, field, lo, hi) in figure.mannequin().items()}
    soft = {}
    for bone, f, lo, hi in out.values():
        if bone == "Waist":
            f = waist
        soft.setdefault("Dorsal.03" if bone == "Waist" else bone, []).append((f, np.array(lo, float), np.array(hi, float)))
    s = np.array(ARM["shoulder"])
    for side, tag in ((1, "R"), (-1, "L")):
        c = (s + (0.02, -0.06, -0.06)) * [1, side, 1]
        soft["Chest"].append((lambda p, c=c: np.linalg.norm(p - c, axis=-1) - 0.27, c - 0.3, c + 0.3))
    for bone, (a, b) in {"Cervical.01": NECK_PAD[:2], "Cervical.03": NECK_PAD[1:]}.items():
        lo, hi = np.minimum(a[:3], b[:3]) - 0.35, np.maximum(a[:3], b[:3]) + 0.35
        soft.setdefault(bone, []).append((lambda p, q=[(a[:3], a[3]), (b[:3], b[3])]: tube(p, [(*c, r) for c, r in q]), lo, hi))
    return soft


def bone_meshes(rig):
    """bone -> triangles of everything hard that moves with it, in the resting figure."""
    out = {}
    for name in ("Neck and back", "Ribs and girdles", "Arms", "Legs", "Tail", "Pointer"):
        for o in bpy.data.collections[name].objects:
            if o.type != "MESH" or not o.parent_bone or o.name.startswith(("Toe", "Rib.")):
                continue
            me = o.data
            bone = rig.data.bones[o.parent_bone]
            tail = bone.matrix_local.copy()
            tail.translation = bone.tail_local
            m = np.array(tail @ o.matrix_parent_inverse @ o.matrix_basis)
            v = np.zeros(len(me.vertices) * 3, "f")
            me.vertices.foreach_get("co", v)
            v = v.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]
            me.calc_loop_triangles()
            t = np.zeros(len(me.loop_triangles) * 3, "i")
            me.loop_triangles.foreach_get("vertices", t)
            out.setdefault(o.parent_bone, []).append((v, t.reshape(-1, 3)))
    return out


def distances(tree, p):
    """Signed distances on a block of places. Beside sharp edges the nearest face can look the wrong way, so its side counts only next to the bone;
    further away a place is outside when open space leads from it to the rim of the block."""
    far, front = np.zeros(p.shape[:3]), np.zeros(p.shape[:3], bool)
    for i in np.ndindex(*p.shape[:3]):
        q, n, _, far[i] = tree.find_nearest(Vector(p[i]))
        front[i] = (Vector(p[i]) - q).dot(n) > 0
    room, _ = label(np.pad(far > GAP, 1, constant_values=True))
    open_ = room[1:-1, 1:-1, 1:-1] == room[0, 0, 0]
    return np.where(np.where(far > GAP, open_, front), far, -far)


def filled(d, reach=0.11):
    """Closes the slits between the bones of a palm, so that cloth cannot slip through the hand."""
    near = np.pad(d < reach, 4)
    back = distance_transform_edt(near)[4:-4, 4:-4, 4:-4] * GAP
    return np.minimum(d, np.where(d < reach, reach - back, 9.0))


def grids(rig):
    soft, hard = volumes(), bone_meshes(rig)
    names, dims, origin, data = [], [], [], []
    for bone in sorted(set(soft) | set(hard)):
        lo = [v.min(0) for v, _ in hard.get(bone, [])] + [l for _, l, _ in soft.get(bone, [])]
        hi = [v.max(0) for v, _ in hard.get(bone, [])] + [h for _, _, h in soft.get(bone, [])]
        lo, hi = np.min(lo, 0) - FAR, np.max(hi, 0) + FAR
        n = np.ceil((hi - lo) / GAP).astype(int) + 1
        p = np.stack(np.meshgrid(*(lo[i] + GAP * np.arange(n[i]) for i in range(3)), indexing="ij"), -1)
        d = np.full(tuple(n), 9.0, np.float32)
        for f, _, _ in soft.get(bone, []):
            d = np.minimum(d, f(p.astype(np.float32)))
        for v, t in hard.get(bone, []):
            tree = BVHTree.FromPolygons(v.tolist(), t.tolist())
            block = np.ix_(*(np.nonzero((lo[i] + GAP * np.arange(n[i]) > v[:, i].min() - FAR) & (lo[i] + GAP * np.arange(n[i]) < v[:, i].max() + FAR))[0] for i in range(3)))
            d[block] = np.minimum(d[block], distances(tree, p[block]))
        if bone.startswith("Hand."):
            d = filled(d)
        names.append(bone)
        dims.append(n)
        origin.append(lo)
        data.append(np.minimum(d, 1.0).astype(np.float32).ravel())
        print(bone, n, flush=True)
    return names, np.array(dims), np.array(origin), data


def places(rig, names):
    return np.array([rig.pose.bones[b].matrix @ rig.data.bones[b].matrix_local.inverted() for b in names])[:, :3]


def dressing(rig, names):
    """From the neutral stance over hands beside the pouch to the relaxed stance."""
    still = poses.resolved(rig, {})
    out = {f"HandLead.{s}": {**poses.RELAXED[f"HandLead.{s}"], **acting.beside_pouch(s)} for s in "RL"}
    beside, relaxed = poses.resolved(rig, {**poses.RELAXED, **out}), poses.resolved(rig, poses.RELAXED)
    rows = []
    for a, b, n in ((still, beside, 36), (beside, relaxed, 30)):
        for k in range(n):
            t = (k + 1) / n
            poses.apply(rig, poses.blend(a, b, t * t * (3 - 2 * t)))
            rows.append(places(rig, names))
    return np.array(rows)


if __name__ == "__main__":
    blend, target = sys.argv[1:3]
    bpy.ops.wm.open_mainfile(filepath=blend)
    rig = bpy.data.objects["VeloRig"]
    if rig.animation_data:
        rig.animation_data.action = None
    names, dims, origin, data = grids(rig)
    keep = dict(names=names, dims=dims, origin=origin, data=np.concatenate(data), gap=GAP)
    if "--grids" in sys.argv:
        before = np.load(target)
        assert list(before["names"]) == names
        np.savez(target, **{**{k: before[k] for k in before.files}, **keep, "dressing": dressing(rig, names)})
        sys.exit()
    clips = acting.made(rig)
    keep["dressing"] = dressing(rig, names)
    poses.apply(rig, poses.resolved(rig, {}))
    keep["still"] = places(rig, names)
    for clip, (states, kind, loop, _) in clips.items():
        rows, shapes = [], []
        for s in states:
            poses.apply(rig, s)
            rows.append(places(rig, names))
            shapes.append([float(rig.pose.bones["Root"].get(k, 0)) for k in ("Relaxed", "Touch", "Resolve", "Balance", "Present")])
        keep[f"clip:{clip}"], keep[f"mix:{clip}"], keep[f"loop:{clip}"] = np.array(rows), np.array(shapes), loop
        print(clip, len(rows), kind, loop, flush=True)
    np.savez(target, **keep)
