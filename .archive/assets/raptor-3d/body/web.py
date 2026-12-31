"""Writes the light browser version of the figure: web.py <velo.blend> <velo.glb> [texture size, 0 for none] [--keep] [--only=clip,clip].

One skeleton with rest names in snake_case, one mesh per material, Y up, looking along +Z, feet on y = 0, 1.7 units tall.
Folds, stitches, grain and soft shadow of the full model are baked into two pictures per material. The clips come from telling.py and acting.py.
`--keep` takes meshes and pictures from the last run and writes only the movement anew.
"""
import pathlib
import pickle
import re
import sys
import tempfile
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from scipy.ndimage import binary_dilation
from scipy.spatial import cKDTree

sys.path[:0] = [str(pathlib.Path(__file__).parents[1])]
import acting  # noqa: E402
import glb  # noqa: E402
import pointer  # noqa: E402
import poses  # noqa: E402
import telling  # noqa: E402
from plan import DORSAL  # noqa: E402

# units of the file per unit of the figure; the top of the head was at 1.7 before the braincase grew
SIZE = 0.21965
UPRIGHT = np.array([[-1, 0, 0, 0], [0, 0, 1, 0], [0, 1, 0, 0], [0, 0, 0, 1]], float)
AXES = np.array([[0, -1, 0], [0, 0, 1], [-1, 0, 0]], float)
HIDDEN = ("Rib", "Sternum", "Furcula", "Scapula", "Sacrum", "Ilium", "Humerus") + tuple(f"Dorsal.{i:02d}" for i in range(1, DORSAL - 1))
RENAMED = {"Skull": "head", "Dorsal": "spine", "Cervical": "neck", "Caudal": "tail", "UpperArm": "upper_arm"}

# material: triangles, base colour (linear), roughness, metalness
SHARE = {
    "bone": (27000, (0.70, 0.52, 0.33), 0.62, 0.0),
    "hoodie": (11000, (0.017, 0.022, 0.032), 0.92, 0.0),
    "embroidery": (700, (0.80, 0.665, 0.45), 0.42, 0.0),
    "shorts": (5000, (0.078, 0.088, 0.040), 0.88, 0.0),
    "frame": (4200, (0.006, 0.006, 0.007), 0.30, 0.0),
    "lens": (900, (0.004, 0.005, 0.006), 0.04, 0.0),
    "trim": (1500, (0.60, 0.56, 0.50), 0.34, 1.0),
}
BAKED = ("bone", "hoodie", "shorts")
STEEL, GRAPHITE, LIGHT = ((0.62, 0.62, 0.64), 0.24, 1.0), ((0.016, 0.016, 0.018), 0.58, 0.0), ((0.02, 0.32, 0.36), 0.4, 0.0)
# the stowed pointer is this much shorter from the bottom, so that its foot stays behind the seam of the pouch
IN_POUCH = 0.92
MORPHS = {"relaxed": ("Relaxed",), "hold": ("Hold",), "point": ("Point",), "explain": ("Explaining",), "walk": tuple(f"Walk.{k}" for k in range(4)),
          "carry": ("Carry",), "question": ("Question",), "touch": ("Touch",), "lunge": ("Lunge",), "inspect": ("Inspect",), "flick": ("Flick",), "present": ("Present",), "resolve": ("Resolve",), "load": ("Load",), "throw": ("Throw",), "balance": ("Balance",)}
# what the hands offer to a scene: name, side
PALMS = {"palm_socket_L": "Hand.L", "palm_socket_R": "Hand.R"}


# how far a track may leave its frames when some of them are left out
ALLOWED = dict(rotation=0.0016, translation=0.0008, weights=0.02)


def web_name(bone):
    side = re.search(r"\.([RL])$", bone)
    core = bone[:-2] if side else bone
    head, *rest = core.split(".")
    return "_".join([RENAMED.get(head, re.sub(r"(?<!^)(?=[A-Z])", "_", head).lower()), *rest]) + (f"_{side[1]}" if side else "")


def wanted(b):
    n = b.name
    if n.startswith(("HeelTip", "InstepAim", "Pointer")) or n in ("Root", "Body", "Neck", "Head"):
        return False
    return b.use_deform and not n.startswith(("HandLead", "ElbowLead", "KneeLead", "Foot", "Heel", "Tail."))


class Joints:
    def __init__(self, rig, size):
        self.rig, self.size = rig, size
        self.names = [b.name for b in rig.data.bones if wanted(b)]
        self.index = {n: i for i, n in enumerate(self.names)}
        self.parent = [self.above(rig.data.bones[n]) for n in self.names]
        self.names.append("Jaw")
        self.index["Jaw"] = len(self.names) - 1
        self.parent.append(self.index["Skull"])
        order = []
        while len(order) < len(self.names):
            order += [i for i, p in enumerate(self.parent) if i not in order and (p is None or p in order)]
        self.order = order
        self.rest = self.world(rest=True)

    def above(self, b):
        if b.name.startswith("Toes"):
            return self.index[b.name.replace("Toes", "Instep")]
        b = b.parent
        while b and b.name not in self.index:
            b = b.parent
        return self.index[b.name] if b else None

    def turned(self, m):
        m = np.array(m)
        out = np.eye(4)
        r = m[:3, :3] / np.linalg.norm(m[:3, :3], axis=0)
        out[:3, :3], out[:3, 3] = AXES @ r, AXES @ m[:3, 3] * self.size
        return out

    def world(self, rest=False):
        bones = self.rig.data.bones if rest else self.rig.pose.bones
        out = [self.turned(self.rig.matrix_world @ (bones[n].matrix_local if rest else bones[n].matrix)) for n in self.names[:-1]]
        return np.array(out + [self.turned(bpy.data.objects["JawHinge"].matrix_world)])

    def local(self, world):
        return np.array([world[i] if p is None else np.linalg.inv(world[p]) @ world[i] for i, p in enumerate(self.parent)])


def corners(me):
    v = np.empty(len(me.vertices) * 3, "f")
    me.vertices.foreach_get("co", v)
    n = np.empty(len(me.vertices) * 3, "f")
    me.vertices.foreach_get("normal", n)
    return v.reshape(-1, 3).astype(float), n.reshape(-1, 3).astype(float)


def bare(o, keep=("MULTIRES", "MASK")):
    """The mesh at rest, without rig or thickness, in world axes."""
    shown = [(m, m.show_viewport) for m in o.modifiers]
    for m, _ in shown:
        m.show_viewport = m.type in keep
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get())
    me = bpy.data.meshes.new_from_object(e, depsgraph=bpy.context.evaluated_depsgraph_get())
    for m, was in shown:
        m.show_viewport = was
    if o.parent != bpy.data.objects["VeloRig"] or o.parent_type == "BONE":
        me.transform(o.matrix_world)
    me.update()
    return me


def thinned(me, triangles):
    """Fewer triangles; the normals still come from the full mesh."""
    o = bpy.data.objects.new("thin", me)
    bpy.context.scene.collection.objects.link(o)
    me.calc_loop_triangles()
    if triangles < len(me.loop_triangles):
        m = o.modifiers.new("Decimate", "DECIMATE")
        m.ratio, m.use_collapse_triangulate = triangles / len(me.loop_triangles), True
    bpy.context.view_layer.update()
    out = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(o)
    out.calc_loop_triangles()
    f = np.array([t.vertices[:] for t in out.loop_triangles])
    v = corners(out)[0]
    full, n = corners(me)
    d, i = cKDTree(full).query(v, k=4)
    k = 1 / (d + 1e-5) ** 2
    normal = (n[i] * k[..., None]).sum(1)
    return v, f, normal / np.maximum(np.linalg.norm(normal, axis=1), 1e-9)[:, None], (i, k / k.sum(1)[:, None])


def owner_of(o):
    while o:
        if o.name == "JawHinge":
            return "Jaw"
        if o.parent_type == "BONE" and o.parent:
            return o.parent_bone
        o = o.parent


def group_of(o):
    top = o.name.split(".")[0]
    if o.name.endswith(".Mark"):
        return "embroidery"
    if top in ("Hoodie", "Shorts"):
        return "trim" if "Aglet" in o.name or "Eyelet" in o.name else None if "Thread" in o.name else top.lower()
    if top == "Wayfarer":
        return "lens" if "Lens" in o.name else "frame" if "Front" in o.name or "Temple" in o.name else "trim"
    if o.name.startswith((*HIDDEN, "Pointer.")):
        return None
    return "bone"


def gathered(joints):
    """group -> list of objects with their share of the triangles by surface and closeness to the face."""
    groups = {}
    for o in bpy.data.objects:
        if o.type != "MESH" or not o.users_collection or o.name.startswith("Shape."):
            continue
        g = group_of(o)
        if g:
            me = bare(o)
            area = sum(p.area for p in me.polygons)
            detail = 3.0 if o.name.startswith(("Cranium", "Mandible")) else 2.2 if "Tooth" in o.name or o.name.startswith(("Finger", "Palm", "Carpus")) or ".String" in o.name else 1.3 if o.name.startswith("Cervical") else 1.0
            groups.setdefault(g, []).append((o, me, area**0.8 * detail))
    return groups


def skin_of(o, me, joints, near):
    """Joint numbers and weights of the thinned points."""
    count = len(near[0])
    host = owner_of(o)
    if host and o.parent != joints.rig or host:
        j = np.zeros((count, 4), int)
        j[:, 0] = joints.index[host]
        return j, np.tile([1.0, 0, 0, 0], (count, 1))
    full = np.zeros((len(o.data.vertices), len(o.vertex_groups)))
    for v in o.data.vertices:
        for g in v.groups:
            full[v.index, g.group] = g.weight * (o.vertex_groups[g.group].name in joints.index)
    w = (full[near[0]] * near[1][..., None]).sum(1)
    if w.shape[1] < 4:
        w = np.concatenate([w, np.zeros((count, 4 - w.shape[1]))], 1)
    names = [joints.index.get(g.name, 0) for g in o.vertex_groups] + [0] * 4
    top = np.argsort(-w, 1)[:, :4]
    pick = np.take_along_axis(w, top, 1)
    pick[pick < 0.01] = 0
    pick /= pick.sum(1)[:, None]
    return np.where(pick > 0, np.array(names)[top], 0), pick


def moved(o, near, joints):
    """How the settled shapes differ from the neutral cloth, at the thinned points: morph, point, xyz."""
    out = np.zeros((len(MORPHS), len(near[0]), 3))
    k = o.data.shape_keys
    if k and len(k.key_blocks) > 1:
        read = lambda b: np.array([x.co[:] for x in b.data])
        basis = read(k.key_blocks["Basis"])
        for i, names in enumerate(MORPHS.values()):
            d = np.mean([read(k.key_blocks[n]) for n in names if n in k.key_blocks] or [basis], axis=0) - basis
            out[i] = (d[near[0]] * near[1][..., None]).sum(1)
    return out @ AXES.T * joints.size


def collected(joints):
    """group -> arrays of one mesh, in the web's axes and size."""
    out = {}
    sources = {}
    for g, members in gathered(joints).items():
        sources[g] = [m[0] for m in members]
        total = sum(m[2] for m in members)
        rows = {k: [] for k in ("at", "normal", "face", "joint", "weight")}
        shapes, pouch = [], []
        base = 0
        for o, me, part in members:
            v, f, n, near = thinned(me, max(24, int(SHARE[g][0] * part / total)))
            j, w = skin_of(o, me, joints, near)
            for k, x in (("at", v @ AXES.T * joints.size), ("normal", n @ AXES.T), ("face", f + base), ("joint", j), ("weight", w)):
                rows[k].append(x)
            base += len(v)
            pouch.append(np.full(len(f), ".Pouch" in o.name))
            shapes.append(moved(o, near, joints))
        out[g] = {k: np.concatenate(x) for k, x in rows.items()} | dict(pouch=np.concatenate(pouch))
        if g in ("hoodie", "embroidery", "shorts"):
            out[g]["morph"] = np.concatenate(shapes, 1)
        print(f"{g:8s}{len(members):4d} parts {len(out[g]['at']):7d} points {len(out[g]['face']):7d} triangles", flush=True)
    return out, sources


def unwrapped(g, m, joints):
    """The light mesh as an object of its own, laid out flat; the head gets more of the picture than the rest."""
    me = bpy.data.meshes.new("web." + g)
    me.from_pydata((m["at"] / joints.size @ AXES).tolist(), [], m["face"].tolist())
    me.normals_split_custom_set_from_vertices((m["normal"] @ AXES).tolist())
    o = bpy.data.objects.new("web." + g, me)
    bpy.context.scene.collection.objects.link(o)
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=1.4, island_margin=0.0)
    bpy.ops.object.mode_set(mode="OBJECT")
    uv = np.empty(len(me.loops) * 2, "f")
    layer = me.uv_layers.active.data
    layer.foreach_get("uv", uv)
    uv = uv.reshape(-1, 3, 2)
    face = np.isin(m["joint"][m["face"][:, 0], 0], [joints.index["Skull"], joints.index["Jaw"]]) if g == "bone" else np.zeros(len(uv), bool)
    uv[face] *= 1.7
    layer.foreach_set("uv", uv.ravel())
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, margin_method="FRACTION", margin=0.0025, shape_method="AABB")
    bpy.ops.object.mode_set(mode="OBJECT")
    layer = me.uv_layers.active.data
    uv = np.empty(len(me.loops) * 2, "f")
    layer.foreach_get("uv", uv)
    return o, uv.reshape(-1, 2)


def full_model(g, sources):
    """The parts of the full model with one material as one object: baking works through its sources one by one."""
    heaps = {}
    for x in sources:
        own = x.name if x.name in ("Cranium", "Mandible") else ""
        heaps.setdefault((own, tuple(m.name for m in x.data.materials)), []).append(x)
    out = []
    for (own, _), heap in heaps.items():
        made = []
        for x in heap:
            me = bare(x, ("MULTIRES", "SOLIDIFY", "MASK"))
            o = bpy.data.objects.new(f"full.{g}", me)
            if own:
                me.transform(x.matrix_world.inverted())
                o.matrix_world = x.matrix_world
            bpy.context.scene.collection.objects.link(o)
            made.append(o)
        bpy.ops.object.select_all(action="DESELECT")
        for o in made:
            o.select_set(True)
        bpy.context.view_layer.objects.active = made[0]
        if len(made) > 1:
            bpy.ops.object.join()
        out.append(made[0])
    return out


def baked(o, sources, others, size):
    """Reads colour, soft shadow and surface of the full model into pictures for the light one."""
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    c = scene.cycles
    c.use_denoising = False
    if not scene.world:
        scene.world = bpy.data.worlds.new("Room")
    scene.world.light_settings.distance = 1.2
    m = bpy.data.materials.new(o.name)
    m.use_nodes = True
    o.data.materials.append(m)
    t = m.node_tree
    target = t.nodes.new("ShaderNodeTexImage")
    t.nodes.active = target
    bpy.ops.object.select_all(action="DESELECT")
    for x in sources:
        x.select_set(True)
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    out = {}
    for kind, samples, more in (("DIFFUSE", 4, dict(pass_filter={"COLOR"})), ("AO", 48, {}), ("NORMAL", 4, dict(normal_space="TANGENT"))):
        image = bpy.data.images.new(f"{o.name}.{kind}", size, size, float_buffer=True, is_data=True)
        target.image = image
        c.samples = samples
        for x in others:
            x.hide_render = kind != "AO"
        bpy.ops.object.bake(type=kind, use_selected_to_active=True, cage_extrusion=0.035, max_ray_distance=0.09, margin=6, **more)
        p = np.empty(size * size * 4, "f")
        image.pixels.foreach_get(p)
        out[kind] = p.reshape(size, size, 4)[:, :, :3]
    return out


def picture(pixels, quality, linear):
    """WebP bytes of a square picture; colours get the sRGB curve."""
    p = np.clip(pixels, 0, 1)
    if linear:
        p = np.where(p <= 0.0031308, p * 12.92, 1.055 * p ** (1 / 2.4) - 0.055)
    size = len(p)
    image = bpy.data.images.new("out", size, size, is_data=True)
    image.pixels.foreach_set(np.concatenate([p, np.ones((size, size, 1))], 2).astype("f").ravel())
    path = pathlib.Path(tempfile.mkdtemp()) / "out.webp"
    image.file_format = "WEBP"
    image.save(filepath=str(path), quality=quality)
    return path.read_bytes()


def flattened(m, uv):
    """Points that lie on a seam of the layout are split, one for every place they have in the picture."""
    corner = m["face"].ravel()
    key = np.concatenate([corner[:, None], np.round(uv * 65535).astype(int)], 1)
    rows, back = np.unique(key, axis=0, return_inverse=True)
    out = {k: m[k][rows[:, 0]] for k in ("at", "normal", "joint", "weight")}
    if "morph" in m:
        out["morph"] = m["morph"][:, rows[:, 0]]
    out["face"], out["uv"] = back.reshape(-1, 3), np.stack([rows[:, 1], 65535 - rows[:, 2]], 1)
    return out


def covered(size, triangles):
    """The pixels of a square picture that lie in these triangles of its layout."""
    out = np.zeros((size, size), bool)
    for a, b, c in triangles * size - 0.5:
        lo, hi = (np.clip(f, 0, size - 1).astype(int) for f in (np.min((a, b, c), 0) - 2, np.max((a, b, c), 0) + 3))
        x, y = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1))
        side = lambda p, q: (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0])
        turn = np.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) or 1
        near = np.min([turn * side(p, q) / max(np.hypot(*(q - p)), 1e-9) for p, q in ((a, b), (b, c), (c, a))], 0) > -1.5
        out[y[near], x[near]] = True
    return out


def calmed(surface, shade, pouch):
    """Takes out what the reading of a layered hoodie gets wrong: the cloth below shows through the pouch as slits, and seams turn their light around."""
    steep = 2 * surface[..., 2:] - 1
    flat = np.array([0.5, 0.5, 1.0])
    wrong = binary_dilation((steep[..., 0] < 0.72) & pouch, iterations=4) & pouch
    part = np.clip((0.80 - steep) / 0.35, 0, 1) * 0.85
    surface = np.where(wrong[..., None], flat, surface * (1 - part) + flat * part)
    return surface, np.where(pouch[..., None], np.maximum(shade, 0.80), np.maximum(shade, 0.35))


def with_pictures(groups, sources, joints, size):
    more = {g: [x for x in bpy.data.objects if x.name.startswith(g.capitalize() + ".Thread")] for g in BAKED}
    made = {g: unwrapped(g, groups[g], joints) for g in BAKED}
    full = {g: full_model(g, sources[g] + more[g]) for g in BAKED}
    ours = {x for heap in full.values() for x in heap}
    for x in bpy.data.objects:
        x.hide_render = x not in ours
    for g, (o, uv) in made.items():
        o.hide_render = False
        for x in full[g]:
            x.hide_render = False
        maps = baked(o, full[g], ours - {*full[g]}, size * 3 // 2 if g == "bone" else size)
        o.hide_render = True
        shade = np.clip(maps["AO"], 0, 1) ** 1.15
        if g == "hoodie":
            maps["NORMAL"], shade = calmed(maps["NORMAL"], shade, covered(len(shade), uv.reshape(-1, 3, 2)[groups[g]["pouch"]]))
        colour = np.clip(maps["DIFFUSE"], 0, 1) * (0.62 + 0.38 * shade)
        soft = shade.reshape(len(shade) // 2, 2, len(shade) // 2, 2, 3).mean((1, 3))
        groups[g] = flattened(groups[g], uv) | dict(colour=picture(colour, 74, True), surface=picture(maps["NORMAL"], 66, False), shade=picture(soft, 60, False))
        print(f"{g:8s}pictures {len(groups[g]['colour']) / 1e3:.0f} + {len(groups[g]['surface']) / 1e3:.0f} + {len(groups[g]['shade']) / 1e3:.0f} kB, {len(groups[g]['at'])} points", flush=True)


class Stick:
    """The pointer as plain nodes: one in the hand whose sections slide, one that stays in the pouch."""

    def __init__(self, b, joints):
        self.b, self.size, self.joints = b, joints.size, joints
        parts = pointer.solids(sides=16, longest=9)
        self.turn = np.eye(4)
        steel, graphite = (b.add("materials", name=n, pbrMetallicRoughness=dict(baseColorFactor=[*c, 1], roughnessFactor=r, metallicFactor=m)) for n, (c, r, m) in (("pointer_steel", STEEL), ("pointer_graphite", GRAPHITE)))
        light = b.add("materials", name="pointer_light", emissiveFactor=[0.05, 0.85, 1.0], extensions=dict(KHR_materials_emissive_strength=dict(emissiveStrength=3.0)), pbrMetallicRoughness=dict(baseColorFactor=[*LIGHT[0], 1], roughnessFactor=LIGHT[1], metallicFactor=0))
        b.doc["extensionsUsed"].append("KHR_materials_emissive_strength")
        solid = lambda name, *which: b.add("meshes", name=name, primitives=[self.primitive(*parts[n][2:], m) for n, m in which])
        grip = solid("pointer", ("Pointer.Grip", graphite), ("Pointer.Collar", graphite), ("Pointer.Foot", steel))
        glow = solid("pointer_light", ("Pointer.Light", light))
        n = len(pointer.SECTIONS)
        tip = b.add("nodes", name="pointer_tip", mesh=glow, translation=[0, 0.012 * self.size, 0])
        last = tip
        self.sections = []
        for i in range(n, 0, -1):
            mesh = solid(f"pointer_section_{i}", (f"Pointer.Section.{i}", steel))
            last = b.add("nodes", name=f"pointer_section_{i}", mesh=mesh, translation=[0, pointer.TOP * self.size if i == 1 else 0, 0], children=[last])
            self.sections.insert(0, last)
        at, turn = self.held(joints.rig.data.bones, "matrix_local")
        self.node = b.add("nodes", name="pointer", mesh=grip, translation=at, rotation=turn, children=[last])
        b.doc["nodes"][joints.index["Hand.L"]].setdefault("children", []).append(self.node)
        cap = b.add("nodes", name="pointer_stored_light", mesh=glow, translation=[0, (pointer.TOP + 0.012) * self.size, 0])
        bones = joints.rig.data.bones
        at, turn = self.split(np.linalg.inv(joints.turned(bones["Dorsal.03"].matrix_local)) @ joints.turned(bones["PointerPocket"].matrix_local))
        up = np.array(Quaternion((turn[3], *turn[:3])) @ Vector((0, 1, 0)))
        at = [float(x) for x in np.array(at) + up * (1 - IN_POUCH) * pointer.TOP * self.size]
        stored = b.add("nodes", name="pointer_stored", mesh=grip, translation=at, rotation=turn, scale=[1, IN_POUCH, 1], children=[cap])
        b.doc["nodes"][joints.index["Dorsal.03"]].setdefault("children", []).append(stored)

    def primitive(self, v, f, material):
        """Hard edges stay hard: every face strip of the turned part gets its own normals where the outline bends."""
        v = np.asarray(v) * self.size
        tri = np.array([(q[0], q[k], q[k + 1]) for q in f for k in range(1, len(q) - 1)])
        face = np.cross(v[tri[:, 1]] - v[tri[:, 0]], v[tri[:, 2]] - v[tri[:, 0]])
        face /= np.maximum(np.linalg.norm(face, axis=1), 1e-15)[:, None]
        rows, normals = {}, []
        out = []
        around = [[] for _ in v]
        for i, t in enumerate(tri):
            for c in t:
                around[c].append(i)
        for i, t in enumerate(tri):
            for c in t:
                near = [face[j] for j in around[c] if face[j] @ face[i] > 0.7]
                n = np.sum(near, axis=0)
                n = np.round(n / np.linalg.norm(n) * 40).astype(int)
                key = (int(c), *n)
                if key not in rows:
                    rows[key] = len(rows)
                    normals.append(n / np.linalg.norm(n))
                out.append(rows[key])
        at = v[[k[0] for k in rows]]
        b = self.b
        return dict(material=material, attributes=dict(POSITION=b.accessor(at, glb.FLOAT, glb.ARRAY, bounds=True), NORMAL=b.accessor(glb.signed(normals, 8), glb.BYTE, glb.ARRAY, True)), indices=b.accessor(np.array(out).reshape(-1, 1), glb.USHORT, glb.INDEX))

    def split(self, m):
        q = Matrix(m).to_quaternion()
        return m[:3, 3].round(6).tolist(), [round(x, 7) for x in (q.x, q.y, q.z, q.w)]

    def held(self, bones, kind="matrix"):
        read = lambda n: self.joints.turned(getattr(bones[n], kind))
        return self.split(np.linalg.inv(read("Hand.L")) @ read("Pointer"))


def coarse(whole, step):
    """Drops the last bits, which no eye sees and which make a file hard to pack."""
    return (np.round(np.asarray(whole) / step) * step).clip(-32767, 32767).astype(whole.dtype)


def sparse(values, allowed, turns):
    """The widest even spacing of keys that still gives every frame back."""
    last = len(values) - 1
    for step in (12, 8, 6, 4, 3, 2):
        keys = np.unique([*range(0, last, step), last])
        back = np.stack([np.interp(range(last + 1), keys, values[keys, i]) for i in range(values.shape[1])], 1)
        if turns:
            back /= np.linalg.norm(back, axis=1)[:, None]
        if np.abs(back - values).max() <= allowed:
            return keys
    return np.arange(last + 1)


def animated(b, joints, stick, cloths, load):
    rig = joints.rig
    rest = joints.local(joints.rest)
    asked = next((a[7:].split(",") for a in sys.argv if a.startswith("--only=")), None)
    for name, (states, where, loop, beats) in acting.made(rig).items():
        if asked and name not in asked:
            continue
        last = len(states) - 1
        frames = list(range(last + 1))
        turns, places, held, slides, morphs, loads = [], [], [], [], [], []
        for f in frames:
            s = states[f]
            poses.apply(rig, s)
            local = joints.local(joints.world())
            places.append(local[:, :3, 3])
            turns.append([Matrix(m).to_quaternion() for m in local])
            held.append(stick.held(rig.pose.bones))
            slides.append([rig.pose.bones[f"Pointer.{i}"].location.y for i in range(1, len(pointer.SECTIONS) + 1)])
            loads.append(stick.split(joints.turned(rig.matrix_world @ acting.load_frame(rig)) @ UPRIGHT))
            root = s.get("Root", (0, 0, {}))[2]
            morphs.append([sum(root.get(n, 0) for n in names) for names in MORPHS.values()])
        exact = name == "pointer_draw"
        channels, samplers = [], []

        def track(node, path, values, kind=glb.FLOAT):
            values = np.asarray(values, float)
            keys = sparse(values, 1e-4 if exact else ALLOWED[path], kind == glb.SHORT)
            time, values = b.accessor(keys[:, None] / telling.FPS, glb.FLOAT, bounds=True, pooled=True), values[keys]
            samplers.append(dict(input=time, output=b.accessor(coarse(glb.signed(values), 8) if kind == glb.SHORT else values.reshape(-1, 1) if path == "weights" else values, kind, normalized=kind == glb.SHORT, pooled=True), interpolation="LINEAR"))
            channels.append(dict(sampler=len(samplers) - 1, target=dict(node=node, path=path)))

        def smooth(rows):
            q = np.array(rows, float)
            for i in range(1, len(q)):
                q[i] *= -1 if q[i] @ q[i - 1] < 0 else 1
            return q

        places = np.array(places)
        for i, n in enumerate(joints.names):
            q = smooth([(t[i].x, t[i].y, t[i].z, t[i].w) for t in turns])
            r = Matrix(rest[i]).to_quaternion()
            if np.abs(q - q[0]).max() > 2e-4 or abs(q[0] @ (r.x, r.y, r.z, r.w)) < 1 - 1e-6:
                track(i, "rotation", q, glb.SHORT)
            drift = np.abs(places[:, i] - rest[i][:3, 3]).max()
            if drift > 0.0015:
                track(i, "translation", places[:, i])
                if n != "Hips":
                    print(f"{name}: {n} slides by {drift:.4f}")
        if where == "hand":
            track(stick.node, "translation", [h[0] for h in held])
            track(stick.node, "rotation", smooth([h[1] for h in held]), glb.SHORT)
            for i, node in enumerate(stick.sections):
                track(node, "translation", [(0, (row[i] + (pointer.TOP if i == 0 else 0)) * joints.size, 0) for row in slides])
        if name.startswith("carry"):
            track(load, "translation", [x[0] for x in loads])
            track(load, "rotation", smooth([x[1] for x in loads]), glb.SHORT)
        for node in cloths:
            track(node, "weights", np.array(morphs))
        b.add("animations", name=name, channels=channels, samplers=samplers, extras=dict(pointer=where, loop=loop, **(dict(beats=beats) if beats else {})))
        print(f"{name:20s}{last / telling.FPS:5.2f} s, {len(channels)} tracks", flush=True)
    poses.apply(rig, poses.resolved(rig, poses.NEUTRAL))


def seen_from_front(at):
    """Lays a picture over each lens as a viewer sees it: 0 to 1 from left to right and from top to bottom."""
    out = np.zeros((len(at), 2))
    for one in (at[:, 0] < 0, at[:, 0] >= 0):
        p = at[one][:, :2] * (1, -1)
        out[one] = (p - p.min(0)) / np.ptp(p, axis=0)
    return np.round(out * 65535).astype(int)


def fingertip(rig):
    """End of the claw of the right first finger, in the axes of its last bone."""
    bone, claw = rig.data.bones["Finger.I.3.R"], bpy.data.objects["Finger.I.3.R"]
    poses.apply(rig, poses.resolved(rig, poses.NEUTRAL))
    here = (rig.matrix_world @ rig.pose.bones[bone.name].matrix).inverted() @ claw.matrix_world
    return max((here @ v.co for v in claw.data.vertices), key=lambda p: p.y)


def write(joints, groups, path):
    b = glb.Glb("Velo, v10r")
    everything = np.concatenate([m["at"] for m in groups.values()])
    middle, reach = (everything.max(0) + everything.min(0)) / 2, float((everything.max(0) - everything.min(0)).max() / 2 * 1.001)
    local = joints.local(joints.rest)
    for i, n in enumerate(joints.names):
        q = Matrix(local[i]).to_quaternion()
        b.add("nodes", name=web_name(n), translation=local[i][:3, 3].round(6).tolist(), rotation=[round(x, 7) for x in (q.x, q.y, q.z, q.w)])
    for i, p in enumerate(joints.parent):
        if p is not None:
            b.doc["nodes"][p].setdefault("children", []).append(i)
    unpack = np.diag([reach, reach, reach, 1.0])
    unpack[:3, 3] = middle
    bind = np.array([(np.linalg.inv(m) @ unpack).T.ravel() for m in joints.rest])
    skin = b.add("skins", name="velo", joints=list(range(len(joints.names))), skeleton=joints.index["Hips"], inverseBindMatrices=b.accessor(bind, glb.FLOAT))
    root = b.add("nodes", name="velo", children=[joints.index["Hips"]])
    b.doc["scenes"][0]["nodes"] = [root]
    cloths = []
    for g, m in groups.items():
        _, colour, rough, metal = SHARE[g]
        look, more = dict(baseColorFactor=[*colour, 1], roughnessFactor=rough, metallicFactor=metal), {}
        if "colour" in m:
            look = dict(baseColorTexture=dict(index=b.image(f"{g}_colour", m["colour"], "image/webp")), roughnessFactor=rough, metallicFactor=metal)
            more = dict(normalTexture=dict(index=b.image(f"{g}_surface", m["surface"], "image/webp"), scale=1.0), occlusionTexture=dict(index=b.image(f"{g}_shade", m["shade"], "image/webp"), strength=1.0))
        if g == "hoodie":
            more["extensions"] = dict(KHR_materials_sheen=dict(sheenColorFactor=[0.055, 0.060, 0.070], sheenRoughnessFactor=0.55))
            b.doc["extensionsUsed"].append("KHR_materials_sheen")
        material = b.add("materials", name=g, doubleSided=g in ("hoodie", "shorts"), pbrMetallicRoughness=look, **more)
        if g == "lens":
            m = m | dict(uv=seen_from_front(m["at"]))
        points = dict(
            POSITION=b.accessor(glb.signed((m["at"] - middle) / reach), glb.SHORT, glb.ARRAY, True, True),
            NORMAL=b.accessor(glb.signed(m["normal"], 8), glb.BYTE, glb.ARRAY, True),
            JOINTS_0=b.accessor(m["joint"], glb.UBYTE, glb.ARRAY),
            WEIGHTS_0=b.accessor(glb.weights_to_bytes(m["weight"]), glb.UBYTE, glb.ARRAY, True))
        if "uv" in m:
            points["TEXCOORD_0"] = b.accessor(m["uv"], glb.USHORT, glb.ARRAY, True)
        faces = b.accessor(m["face"].reshape(-1, 1), glb.USHORT if len(m["at"]) < 65536 else glb.UINT, glb.INDEX)
        shape, more = dict(attributes=points, indices=faces, material=material), {}
        if "morph" in m:
            shape["targets"] = [dict(POSITION=b.sparse(coarse(glb.signed(d / reach), 16), glb.SHORT, 0.003 / reach * 32767)) for d in m["morph"]]
            more = dict(weights=[0.0] * len(MORPHS), extras=dict(targetNames=list(MORPHS)))
        mesh = b.add("meshes", name=g, primitives=[shape], **more)
        node = b.add("nodes", name=g, mesh=mesh, skin=skin)
        if "morph" in m:
            cloths.append(node)
        b.doc["nodes"][root]["children"].append(node)
    stick = Stick(b, joints)
    for name, hand in PALMS.items():
        at, turn = stick.split(np.array(Matrix.Translation(Vector((0, 0.40, 0.13)) * joints.size) @ Matrix(UPRIGHT)))
        b.doc["nodes"][joints.index[hand]].setdefault("children", []).append(b.add("nodes", name=name, translation=at, rotation=turn))
    at, turn = stick.split(np.array(Matrix.Translation(fingertip(joints.rig) * joints.size)))
    b.doc["nodes"][joints.index["Finger.I.3.R"]].setdefault("children", []).append(b.add("nodes", name="fingertip_socket_R", translation=at, rotation=turn))
    poses.apply(joints.rig, poses.resolved(joints.rig, poses.CARRYING))
    at, turn = stick.split(joints.turned(joints.rig.matrix_world @ acting.load_frame(joints.rig)) @ UPRIGHT)
    load = b.add("nodes", name="carry_socket", translation=at, rotation=turn)
    b.doc["nodes"][root]["children"].append(load)
    animated(b, joints, stick, cloths, load)
    b.doc["nodes"][root]["extras"] = measures(joints)
    size = b.save(path)
    print(f"{path}: {size / 1e6:.2f} MB, {len(joints.names)} joints, {sum(len(m['face']) for m in groups.values())} triangles")


def measures(joints):
    """What code that moves the arm itself has to know, in the units of the file."""
    long = lambda n: round(joints.rig.data.bones[n].length * joints.size, 5)
    u = joints.size
    return dict(upper_arm=long("UpperArm.L"), forearm=long("Forearm.L"), pointer_section_travel=round(pointer.TRAVEL * u, 5), pointer_grip_above_hand=round(pointer.TOP * u, 5),
                hand_to_tip=round((pointer.PALM_AT[1] ** 2 + pointer.PALM_AT[2] ** 2) ** 0.5 * u + (pointer.TOP + 0.012 + pointer.TRAVEL * len(pointer.SECTIONS)) * u, 4))


if __name__ == "__main__":
    source, target = sys.argv[1:3]
    size = int(sys.argv[3]) if len(sys.argv) > 3 and sys.argv[3].isdigit() else 1024
    bpy.ops.wm.open_mainfile(filepath=source)
    rig = bpy.data.objects["VeloRig"]
    if "--light" in sys.argv:
        SHARE = {k: (n // 2, *more) for k, (n, *more) in SHARE.items()}
    if rig.animation_data:
        rig.animation_data.action = None
    poses.apply(rig, poses.resolved(rig, poses.NEUTRAL))
    joints = Joints(rig, SIZE)
    kept = pathlib.Path(target).with_suffix(".parts")
    if "--keep" in sys.argv and kept.exists():
        groups = pickle.loads(kept.read_bytes())
    else:
        groups, sources = collected(joints)
        if size:
            with_pictures(groups, sources, joints, size)
        kept.write_bytes(pickle.dumps(groups))
    write(joints, groups, target)
