"""Lets the clothes settle in every pose and stores the difference as shape keys: fit.py <velo.blend> <folder> <out.blend> [--keep] [--again=Shape,Shape].

A key holds what the turning of the bones alone cannot do: cloth that sags, bunches at a bent elbow or makes room for a hand.
`--keep` reuses cloth that has settled before, `--again` names the poses that changed since.
"""
import pathlib
import pickle
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from scipy.ndimage import gaussian_filter, maximum_filter, minimum_filter
from scipy.sparse import csr_matrix, diags
from scipy.spatial import cKDTree

sys.path[:0] = [str(pathlib.Path(__file__).parents[1])]
import cloth  # noqa: E402
import garments  # noqa: E402
from rig import hang  # noqa: E402
import poses  # noqa: E402

SHAPES = poses.SHAPES
# nearly the same arm in two poses: the sleeve that settled better serves both
SAME_ARM = {"Touch": ("Resolve", 1)}


def skinning(rig, names):
    return np.array([np.array(rig.matrix_world @ rig.pose.bones[n].matrix @ rig.data.bones[n].matrix_local.inverted()) for n in names])


def posed(v, w, m):
    blend = np.einsum("ij,jkl->ikl", w, m)
    return np.einsum("ikl,il->ik", blend[:, :3, :3], v) + blend[:, :3, 3]


def unposed(x, w, m):
    blend = np.einsum("ij,jkl->ikl", w, m)
    return np.linalg.solve(blend[:, :3, :3], (x - blend[:, :3, 3])[..., None])[..., 0]


def settle(job):
    """Moves the draped cloth from the neutral stance into a pose over the stand-in body."""
    blend, folder, kind, shape = job
    raw = pickle.load(open(f"{folder}/cloth.pkl", "rb"))[kind]
    v, f = raw["points"], raw["faces"]
    w = (garments.hoodie_weights if kind == "Hoodie" else garments.shorts_weights)(v, f)
    bpy.ops.wm.open_mainfile(filepath=blend)
    rig, scene = bpy.data.objects["VeloRig"], bpy.context.scene
    keep = {rig}
    goal, start = poses.resolved(rig, SHAPES[shape]), poses.resolved(rig, poses.NEUTRAL)
    for o in list(bpy.data.objects):
        if o not in keep and o.name not in ("Head",):
            bpy.data.objects.remove(o)
    skip = ("Chest", "UpperArm", "Forearm", "Waist") if kind == "Shorts" else ("Thigh",)
    for name, (bone, field, lo, hi) in cloth.mannequin().items():
        if name.split(".")[0] in skip:
            continue
        p, t = cloth.solid_mesh(field, lo, hi, 0.06)
        me = bpy.data.meshes.new(name)
        me.from_pydata(p.tolist(), [], t.tolist())
        o = bpy.data.objects.new(name, me)
        scene.collection.objects.link(o)
        o.modifiers.new("Collision", "COLLISION")
        o.collision.thickness_outer, o.collision.cloth_friction = 0.015, 10
        hang(o, rig, "Dorsal.03" if bone == "Waist" else bone)
    me = bpy.data.meshes.new("Cage")
    me.from_pydata(v.tolist(), [], f.tolist())
    o = bpy.data.objects.new("Cage", me)
    scene.collection.objects.link(o)
    o.shape_key_add(name="Basis")
    for j, bone in enumerate(garments.BONES):
        g = o.vertex_groups.new(name=bone)
        for i in np.nonzero(w[:, j] > 1e-4)[0]:
            g.add([int(i)], float(w[i, j]), "REPLACE")
    o.modifiers.new("Rig", "ARMATURE").object = rig
    g = o.vertex_groups.new(name="hold")
    hold = np.maximum(cloth.hold(kind, v), 0.05)
    for i, x in enumerate(hold):
        g.add([i], float(x), "REPLACE")
    c = o.modifiers.new("Cloth", "CLOTH")
    s = c.settings
    s.quality, s.mass, s.air_damping = 5, 0.5, 4.0
    s.tension_stiffness = s.compression_stiffness = 25
    s.shear_stiffness, s.bending_stiffness = 10, 5.0 if kind == "Hoodie" else 8.0
    s.tension_damping = s.compression_damping = 18
    s.shear_damping, s.bending_damping = 10, 1.5
    s.vertex_group_mass, s.pin_stiffness = "hold", 5.0
    s.rest_shape_key = o.data.shape_keys.key_blocks["Basis"]
    s.effector_weights.gravity = 0.35
    q = c.collision_settings
    q.distance_min, q.collision_quality, q.use_self_collision, q.self_distance_min, q.self_friction = 0.015, 2, True, 0.02, 6
    move, last = 26, 44
    c.point_cache.frame_end = last
    began = time.time()
    for i in range(1, move + 2, 5):
        t = min(1, (i - 1) / move)
        poses.key(rig, poses.blend(start, goal, t * t * (3 - 2 * t)), i)
    poses.key(rig, goal, move + 1)
    for i in range(1, last + 1):
        scene.frame_set(i)
    m = skinning(rig, garments.BONES)
    out = np.zeros(len(v) * 3, "f")
    o.evaluated_get(bpy.context.evaluated_depsgraph_get()).data.vertices.foreach_get("co", out)
    out = out.reshape(-1, 3).astype(float)
    free = np.clip(1 - 1.2 * hold, 0, 1)[:, None]
    for _ in range(4):
        out = out + free * (cloth.relaxed(out, f, 0.5) - out)
        out = out + free * (cloth.relaxed(out, f, -0.52) - out)
    d = unposed(out, w, m) - v
    far = np.linalg.norm(out - posed(v, w, m), axis=1)
    print(f"{kind} {shape}: settled by up to {far.max():.2f} in {time.time() - began:.0f}s", flush=True)
    d *= np.minimum(1, 0.45 / np.maximum(np.linalg.norm(d, axis=1), 1e-9))[:, None]
    for _ in range(2):
        d = cloth.relaxed(d, f, 0.5)
    return kind, shape, d


def even_hem(v, d, f):
    """The leg openings swing as one piece."""
    at = 1 - cloth.smoothstep(2.62, 2.80, v[:, 2])
    for _ in range(14):
        d = d + at[:, None] * (cloth.relaxed(d, f, 0.6) - d)
    return d


def round_the_arm(points, d, weights, room=0.05):
    """A sleeve may sag and fold, but every ring of it stays around the arm: its middle leaves the bone by no more than `room`."""
    out = d.copy()
    s, _ = garments.arm_place(points)
    for side in "RL":
        arm = weights[:, [garments.BONES.index(f"{b}.{side}") for b in ("UpperArm", "Forearm")]].sum(1)
        on = arm > 0.05
        rings = np.linspace(s[on].min(), s[on].max(), 60)
        near = np.exp(-(((rings[:, None] - s[on]) / 0.07) ** 2)) * arm[on] ** 2
        middle = near @ d[on] / near.sum(1)[:, None]
        far = np.linalg.norm(middle, axis=1)
        too_far = middle * np.maximum(0, 1 - room / np.maximum(far, 1e-9))[:, None]
        out[on] -= np.stack([np.interp(s[on], rings, too_far[:, k]) for k in range(3)], 1) * arm[on][:, None]
    return out


def finer(d, f):
    """Carries a movement of the cut cloth over to the twice divided one."""
    d, f = garments.subdivided(d, f)
    return garments.subdivided(d, f)[0]


def room_in_pouch(rig, parts, keys, shape):
    """Opens room between belly and pouch for whatever is in it: hands, pointer or both."""
    held = poses.IN_THE_POUCH[shape]
    if not held:
        return carried(parts, "Hoodie.Pouch", "Hoodie", keys["Hoodie"][shape])
    poses.apply(rig, poses.resolved(rig, SHAPES.get(shape, poses.NEUTRAL)))
    m = skinning(rig, garments.BONES)
    front, pouch = parts["Hoodie"], parts["Hoodie.Pouch"]
    body = front["points"] + keys["Hoodie"][shape]
    near = cKDTree(posed(body, front["weights"], m))
    p = []
    for o in bpy.data.objects:
        kind = o.name.split(".")
        if kind[0] in ("Finger", "Metacarpal", "Carpus") and kind[-1] in held or kind[0] == "Pointer" in held and kind[1] != "Section":
            v = np.array([o.matrix_world @ x.co for x in o.data.vertices])
            p.append(np.concatenate([v] + [np.array([o.matrix_world @ q.center for q in o.data.polygons])]))
    p = np.concatenate(p)
    i = near.query(p)[1]
    p = unposed(p, front["weights"][i], m)
    step, y0, z0, size = 0.02, -1.2, 3.4, (121, 101)
    low, high = np.full(size, 9.0), np.full(size, -9.0)
    j = np.round((p[:, 1:] - (y0, z0)) / step).astype(int)
    ok = (j >= 0).all(1) & (j < size).all(1)
    np.minimum.at(low, tuple(j[ok].T), p[ok, 0])
    np.maximum.at(high, tuple(j[ok].T), p[ok, 0])
    low, high = minimum_filter(low, 5), maximum_filter(high, 5)

    def soft(need):
        """Smooth hill that is nowhere lower than what is needed."""
        wide = gaussian_filter(maximum_filter(need, 7), 4.0)
        return np.maximum(wide, gaussian_filter(maximum_filter(need, 3), 1.2))

    def field(points, facing, limit, sign, gap):
        """How far a sheet has to go along x at every place of the grid."""
        at = np.round((points[:, 1:] - (y0, z0)) / step).astype(int)
        inside = (at >= 0).all(1) & (at < size).all(1) & facing
        sheet = np.full(size, -9.0)
        np.maximum.at(sheet, tuple(at[inside].T), points[inside, 0] * -sign)
        sheet = maximum_filter(sheet, 5)
        here = np.abs(limit) < 5
        need = np.where(here & (sheet > -5), np.maximum(0, limit * sign + gap + sheet), 0)
        return np.minimum(soft(need), 0.55), at, inside

    move, at, inside = field(body, body[:, 0] < -0.25, high, 1, 0.030)
    keep = cloth.smoothstep(3.70, 3.86, body[:, 2]) * inside
    d = np.zeros_like(body)
    d[inside, 0] = move[tuple(at[inside].T)]
    base = pouch["points"] + carried(parts, "Hoodie.Pouch", "Hoodie", keys["Hoodie"][shape])
    keys["Hoodie"][shape] = keys["Hoodie"][shape] + d * keep[:, None]
    move, at, inside = field(base, np.ones(len(base), bool), low, -1, 0.040)
    d = np.zeros_like(base)
    d[inside, 0] = -move[tuple(at[inside].T)]
    print(f"{shape}: pouch opens by {-d[:, 0].min():.2f}", flush=True)
    return base + d - pouch["points"]


UNDER = ("Rib", "Dorsal", "Scapula", "Sacrum", "Ilium", "Sternum", "Furcula", "Femur")
SLEEVED = ("Humerus", "Ulna", "Radius")


def outward(v, f):
    a, b, c, d = (v[f[:, k]] for k in range(4))
    face = np.cross(c - a, d - b)
    n = np.zeros_like(v)
    for k in range(4):
        np.add.at(n, f[:, k], face)
    return n / np.maximum(np.linalg.norm(n, axis=1), 1e-12)[:, None]


def neighbours(f, n):
    """Matrix that gives every point the mean of the points around it."""
    e = np.concatenate([f[:, [k, (k + 1) % 4]] for k in range(4)])
    e = np.concatenate([e, e[:, ::-1]])
    m = csr_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(n, n))
    return diags(1 / np.maximum(np.asarray(m.sum(1)).ravel(), 1)) @ m


def even_lift(d, folded, around):
    """Where a sleeve folds in on itself, neighbours face opposite ways, so it is lifted as one soft bulge."""
    soft = d
    for _ in range(40):
        soft = 0.2 * soft + 0.8 * (around @ soft)
    size = np.linalg.norm(soft, axis=1)
    soft = soft * np.minimum(1, 0.04 / np.maximum(size, 1e-9))[:, None]
    return np.where(folded[:, None], soft, d)


def out_of(v, f, p):
    """How many of the points lie outside the cloth."""
    tree, p = BVHTree.FromPolygons(v.tolist(), f.tolist()), p[::12]
    return sum((Vector(q) - at).dot(n) > 0 for q in p for at, n, _, _ in [tree.find_nearest(Vector(q))])


def over_the_bones(rig, parts, keys):
    """Lifts the cloth wherever a bone would show through, in the neutral stance and in every pose."""
    worn = {n: np.concatenate([[[*c.co] for c in o.data.vertices]]) for n, o in bpy.data.objects.items() if n.split(".")[0] in UNDER + SLEEVED}
    arm = np.array([n.startswith(("UpperArm", "Forearm")) for n in garments.BONES])
    on_legs = np.concatenate([np.full(len(v), n.split(".")[0] in ("Ilium", "Femur")) for n, v in worn.items()])
    in_sleeve = np.concatenate([np.full(len(v), n.split(".")[0] in SLEEVED) for n, v in worn.items()])
    sides_of = np.concatenate([np.full(len(v), {"R": 1, "L": -1}.get(n[-1], 0)) for n, v in worn.items()])
    for shape, pose in {"Neutral": poses.NEUTRAL, **SHAPES}.items():
        poses.apply(rig, poses.resolved(rig, pose))
        m = skinning(rig, garments.BONES)
        p = np.concatenate([v @ (w := np.array(bpy.data.objects[n].matrix_world))[:3, :3].T + w[:3, 3] for n, v in worn.items()])
        for name in ("Hoodie", "Shorts"):
            part, f = parts[name], np.array(parts[name]["faces"])
            now = posed(part["points"] + keys[name][shape], part["weights"], m)
            sleeve = part["weights"][:, arm].sum(1)
            around = neighbours(f, len(now))
            e = np.sort(np.concatenate([f[:, [k, (k + 1) % 4]] for k in range(4)]), axis=1)
            sides, count = np.unique(e, axis=0, return_counts=True)
            edge = cKDTree(part["points"][np.unique(sides[count == 1])]).query(part["points"])[0] < 0.10
            lifted = 0.0
            for _ in range(4):
                n = outward(now, f)
                d, i = cKDTree(now).query(p, distance_upper_bound=0.12)
                hit = np.nonzero(np.isfinite(d))[0]
                hit = hit[np.where(in_sleeve[hit], sleeve[i[hit]] > 0.7, sleeve[i[hit]] < 0.3)]
                if name == "Shorts":
                    hit = hit[on_legs[hit] & ~edge[i[hit]]]
                rise = ((p[hit] - now[i[hit]]) * n[i[hit]]).sum(1)
                over = d[hit] ** 2 - rise**2 < 0.055**2
                need = np.zeros(len(now))
                np.maximum.at(need, i[hit[over]], rise[over] + 0.04)
                sore = np.nonzero(need > 0.002)[0]
                if not len(sore):
                    break
                far, k = cKDTree(now[sore]).query(now, k=min(24, len(sore)), distance_upper_bound=0.16)
                far, k = far.reshape(len(now), -1), k.reshape(len(now), -1)
                pull = np.where(np.isfinite(far), np.r_[need[sore], 0][k] * (1 - cloth.smoothstep(0.03, 0.16, np.minimum(far, 1))), 0).max(1)
                pull = np.maximum(cloth.relaxed(pull[:, None], f, 0.5)[:, 0], need)
                lifted = max(lifted, pull.max())
                lift = n * pull[:, None]
                better, plain = now + even_lift(lift, sleeve > 0.6, around), now + lift
                for s in (1, -1) if name == "Hoodie" else ():
                    mine, bone = (part["points"][:, 1] * s > 0) & (sleeve > 0.3), in_sleeve & (sides_of * s > 0)
                    best = min((now, better, plain), key=lambda v: out_of(v, f, p[bone]))
                    better[mine] = best[mine]
                now = better
            keys[name][shape] = unposed(now, part["weights"], m) - part["points"]
            print(f"{name} {shape}: lifted off the bones by up to {lifted:.3f}", flush=True)


def behind_the_sleeve(rig):
    """Leaves out what the sleeves always hide, so that a sharply bent elbow has no bone tip to show; `Sleeved` can be switched off."""
    for side in "RL":
        rest = rig.data.bones[f"Forearm.{side}"]
        elbow, way = rest.head_local, (rest.tail_local - rest.head_local).normalized()
        for name in (f"Humerus.{side}", f"Ulna.{side}", f"Radius.{side}"):
            o = bpy.data.objects[name]
            place = rig.data.bones[o.parent_bone].matrix_local @ rig.pose.bones[o.parent_bone].matrix.inverted() @ o.matrix_world if o.parent_bone else o.matrix_world
            hidden = [v.index for v in o.data.vertices if (place @ v.co - elbow).dot(way) < 0.45 * rest.length]
            o.vertex_groups.new(name="sleeved").add(hidden, 1.0, "REPLACE")
            m = o.modifiers.new("Sleeved", "MASK")
            m.vertex_group, m.invert_vertex_group = "sleeved", True


def round_the_neck(rig, parts, keys):
    """Moves the hood back wherever the neck would touch its inner side."""
    part = parts["Hoodie.Hood"]
    keys["Hoodie.Hood"] = {}
    neck = [o for o in bpy.data.objects if o.name.startswith(("Cervical", "Dorsal.13", "Dorsal.12"))]
    for shape, pose in {"Neutral": poses.NEUTRAL, **SHAPES}.items():
        poses.apply(rig, poses.resolved(rig, pose))
        m = skinning(rig, garments.BONES)
        p = np.array([o.matrix_world @ v.co for o in neck for v in o.data.vertices])
        now = posed(part["points"], part["weights"], m)
        spine = cKDTree(np.array([o.matrix_world.translation for o in neck]))
        moved = 0.0
        for _ in range(4):
            d, i = cKDTree(p).query(now)
            away = now - p[i]
            middle = now - spine.data[spine.query(now)[1]]
            middle /= np.linalg.norm(middle, axis=1)[:, None]
            buried = (away * middle).sum(1) < 0
            need = np.where(buried & (d < 0.12), d + 0.05, np.maximum(0, 0.05 - d))
            sore = np.nonzero(need > 0.002)[0]
            if not len(sore):
                break
            far, k = cKDTree(now[sore]).query(now, k=min(24, len(sore)))
            far, k = far.reshape(len(now), -1), k.reshape(len(now), -1)
            much = need[sore][k] * (1 - cloth.smoothstep(0.03, 0.30, far))
            best = much.argmax(1)
            row = np.arange(len(now))
            now = now + middle[sore][k[row, best]] * much[row, best][:, None]
            moved = max(moved, much.max())
        keys["Hoodie.Hood"][shape] = unposed(now, part["weights"], m) - part["points"]
        print(f"Hood {shape}: moved off the neck by up to {moved:.3f}", flush=True)


def tucked(rig, parts, keys):
    """Keeps the waist of the shorts under the hem of the hoodie, except for the tail ring, which lies over it."""
    over, under = parts["Hoodie"], parts["Shorts"]
    hem = np.nonzero((over["points"][:, 2] < 4.3) & (np.abs(over["points"][:, 1]) < 1.15))[0]
    waist = np.nonzero(under["points"][:, 2] > 3.45)[0]
    beside = cloth.smoothstep(0.015, 0.06, cKDTree(parts["Shorts.TailRing"]["points"]).query(under["points"])[0])
    for shape, pose in {"Neutral": poses.NEUTRAL, **SHAPES}.items():
        poses.apply(rig, poses.resolved(rig, pose))
        m = skinning(rig, garments.BONES)
        top = posed(over["points"] + keys["Hoodie"][shape], over["weights"], m)[hem]
        rest = under["points"] + keys["Shorts"][shape]
        low = posed(rest, under["weights"], m)
        axis = np.array(rig.pose.bones["Hips"].matrix.to_3x3() @ rig.data.bones["Hips"].matrix_local.to_3x3().inverted())
        middle = top.mean(0)
        flat = lambda p: ((p - middle) @ axis)
        a, b = flat(top), flat(low[waist])
        angle = lambda p: np.stack([np.cos(t := np.arctan2(p[:, 1], p[:, 0])) * 0.6, np.sin(t) * 0.6, p[:, 2]], 1)
        d, i = cKDTree(angle(a)).query(angle(b), k=6)
        room = np.hypot(*a[i][..., :2].transpose(2, 0, 1)).min(1) - 0.045
        wide = np.hypot(b[:, 0], b[:, 1])
        pull = np.where(d[:, 0] < 0.05, np.maximum(0, wide - room), 0)
        push = np.zeros(len(low))
        push[waist] = np.minimum(pull, 0.3)
        for _ in range(3):
            push = np.maximum(push, cloth.relaxed(push[:, None], np.array(under["faces"]), 0.5)[:, 0])
        way = np.zeros_like(low)
        way[waist, :2] = -b[:, :2] / wide[:, None]
        low = low + (way @ axis.T) * (push * beside)[:, None]
        keys["Shorts"][shape] = unposed(low, under["weights"], m) - under["points"]
        print(f"{shape}: waist tucked in by up to {push.max():.2f}", flush=True)


def out_of_the_legs(rig, parts, keys):
    """Pulls back to the hip what a raised thigh carries of the hoodie into the leg of the shorts, where the opening would show it."""
    over, under = parts["Hoodie"], parts["Shorts"]
    body = over["weights"][:, [n.startswith(("UpperArm", "Forearm")) for n in garments.BONES]].sum(1) < 0.3
    f, g = np.array(over["faces"]), np.array(under["faces"])
    for shape, pose in {"Neutral": poses.NEUTRAL, **SHAPES}.items():
        poses.apply(rig, poses.resolved(rig, pose))
        m = skinning(rig, garments.BONES)
        now = posed(over["points"] + keys["Hoodie"][shape], over["weights"], m)
        legs = posed(under["points"] + keys["Shorts"][shape], under["weights"], m)
        n, tree = outward(legs, g), cKDTree(legs)
        back = np.zeros_like(now)
        for side in "RL":
            thigh = rig.pose.bones[f"Thigh.{side}"]
            hip, way = np.array(rig.matrix_world @ thigh.head), np.array(thigh.tail - thigh.head)
            along = (now - hip) @ way / (way @ way)
            d, i = tree.query(now)
            inside = cloth.smoothstep(-0.02, 0.06, -((now - legs[i]) * n[i]).sum(1)) * (np.linalg.norm(now - hip - along[:, None] * way, axis=1) < 0.9)
            far = np.where(body & (along > 0.45), (along - 0.45) * inside, 0)
            back -= (far * 0.9)[:, None] * way
        for _ in range(3):
            back = cloth.relaxed(back, f, 0.5)
        keys["Hoodie"][shape] = unposed(now + back, over["weights"], m) - over["points"]
        print(f"{shape}: hoodie pulled out of the legs by up to {np.linalg.norm(back, axis=1).max():.2f}", flush=True)


def carried(parts, name, host, d):
    """Movement of a big cloth read at the points of a part that lies on it."""
    dist, i = cKDTree(parts[host]["points"]).query(parts[name]["points"], k=4)
    k = 1 / (dist + 1e-4) ** 2
    return (d[i] * (k / k.sum(1)[:, None])[..., None]).sum(1)


def movement(parts, keys, pouch, name, shape):
    if name in keys:
        return keys[name][shape]
    if name == "Hoodie.Pouch":
        return pouch[shape]
    d = carried(parts, name, parts[name]["garment"], keys[parts[name]["garment"]][shape])
    if name == "Hoodie.Thread":
        away = lambda host: cKDTree(parts[host]["points"]).query(parts[name]["points"])
        d = np.where((away("Hoodie.Hood")[0] < 0.03)[:, None], carried(parts, name, "Hoodie.Hood", keys["Hoodie.Hood"][shape]), d)
        on, i = away("Hoodie.Pouch")
        d = np.where((on < 0.03)[:, None], pouch[shape][i], d)
    return d


def apart(job):
    """Blender holds one scene per process, so every pose settles in its own."""
    out = f"{job[1]}/settled-{job[2]}-{job[3]}.pkl"
    subprocess.run([sys.executable, __file__, "--settle", *job, out], check=True, stderr=subprocess.DEVNULL)
    return pickle.load(open(out, "rb"))


if __name__ == "__main__" and sys.argv[1] == "--settle":
    pickle.dump(settle(tuple(sys.argv[2:6])), open(sys.argv[6], "wb"))
    sys.exit()

if __name__ == "__main__":
    blend, folder, target = sys.argv[1:4]
    store = pathlib.Path(folder) / "settled.pkl"
    again = next((a[8:].split(",") for a in sys.argv if a.startswith("--again=")), [])
    kept = [x for x in pickle.load(open(store, "rb")) if x[1] not in again] if "--keep" in sys.argv and store.exists() else []
    there = {x[:2] for x in kept}
    with ThreadPoolExecutor(4) as pool:
        done = kept + list(pool.map(apart, [(blend, folder, k, s) for k in ("Hoodie", "Shorts") for s in SHAPES if (k, s) not in there]))
    pickle.dump(done, open(store, "wb"))
    parts = pickle.load(open(f"{folder}/garments.pkl", "rb"))["parts"]
    raw = pickle.load(open(f"{folder}/cloth.pkl", "rb"))
    keys = {n: {"Neutral": np.zeros_like(parts[n]["points"])} for n in ("Hoodie", "Shorts")}
    settled = {x[:2]: x[2] for x in done}
    for kind, shape, d in done:
        if kind == "Hoodie" and shape in SAME_ARM:
            other, side = SAME_ARM[shape]
            on = cloth.smoothstep(0.55, 0.95, raw[kind]["points"][:, 1] * side)[:, None]
            d = d * (1 - on) + settled[kind, other] * on
        if kind == "Shorts":
            d = even_hem(raw[kind]["points"], d, raw[kind]["faces"])
        keys[kind][shape] = finer(d, raw[kind]["faces"])
        if kind == "Hoodie":
            keys[kind][shape] = round_the_arm(parts[kind]["points"], keys[kind][shape], parts[kind]["weights"])
    bpy.ops.wm.open_mainfile(filepath=blend)
    rig = bpy.data.objects["VeloRig"]
    over_the_bones(rig, parts, keys)
    round_the_neck(rig, parts, keys)
    tucked(rig, parts, keys)
    out_of_the_legs(rig, parts, keys)
    pouch = {shape: room_in_pouch(rig, parts, keys, shape) for shape in ("Neutral", *SHAPES)}
    poses.apply(rig, poses.resolved(rig, poses.NEUTRAL))
    for name, p in parts.items():
        o = bpy.data.objects[name]
        fixed = name.split(".")[-2] in ("String", "Aglet", "Eyelet") if "." in name else False
        for shape in ("Neutral", *SHAPES):
            d = 0 if fixed else movement(parts, keys, pouch, name, shape)
            if shape == "Neutral":
                o.data.vertices.foreach_set("co", (p["points"] + d).astype("f").ravel())
                o.shape_key_add(name="Basis")
                continue
            if fixed:
                break
            k = o.shape_key_add(name=shape)
            k.data.foreach_set("co", (p["points"] + d).astype("f").ravel())
            k.value = 0
            poses_link = k.driver_add("value").driver
            poses_link.type = "AVERAGE"
            x = poses_link.variables.new()
            x.targets[0].id = rig
            x.targets[0].data_path = f'pose.bones["Root"]["{shape}"]'
    behind_the_sleeve(rig)
    bpy.ops.wm.save_as_mainfile(filepath=target, compress=True)
    print("saved", target)
