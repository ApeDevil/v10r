"""Assembles the editable Blender file: build.py <folder with raw.pkl and quads.pkl> <out.blend>.

Bones become an even quad mesh carrying the fine surface as sculptable Multiresolution levels.
"""
import math
import pickle
import sys
import time
import bpy
import bmesh
import numpy as np
from anatomy import HINGE
from velo import drawn

SCALE = 0.01
CENTRE = (1.65, 0, 0.4)
folder, target = sys.argv[1:3]
FINE = {"Cranium": 2, "Mandible": 2}
CHOSEN = "Wayfarer"
MAX_GAPE = 48
WORDMARK, LETTERS = "v10r", 6.8
FONT = "/usr/share/fonts/opentype/inter/InterDisplay-BoldItalic.otf"


def log(*a):
    print(f"[{time.time() - start:6.1f}s]", *a, flush=True)


start = time.time()
raw = pickle.load(open(f"{folder}/raw.pkl", "rb"))
quads = pickle.load(open(f"{folder}/quads.pkl", "rb"))
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.scale_length = 0.1


def collection(name, home=None):
    c = bpy.data.collections.new(name)
    (home or scene.collection).children.link(c)
    return c


BONE, TEETH, SHADES, RIG = map(collection, ("Bone", "Teeth", "Sunglasses", "Rig"))


def empty(name, at, parent=None, size=0.12):
    o = bpy.data.objects.new(name, None)
    RIG.objects.link(o)
    o.empty_display_size = size
    o.location = at
    o.parent = parent
    return o


def mesh(name, v, f, home):
    me = bpy.data.meshes.new(name)
    v = np.asarray(v, float) * SCALE
    if isinstance(f, np.ndarray):
        me.vertices.add(len(v))
        me.vertices.foreach_set("co", v.astype("f").ravel())
        me.loops.add(f.size)
        me.loops.foreach_set("vertex_index", f.astype("i").ravel())
        me.polygons.add(len(f))
        me.polygons.foreach_set("loop_start", np.arange(0, f.size, 3))
        me.update(calc_edges=True)
    else:
        me.from_pydata(v.tolist(), [], [tuple(map(int, t)) for t in f])
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    o = bpy.data.objects.new(name, me)
    home.objects.link(o)
    return o


def active(o):
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o


def engrave(o, source):
    """Presses the finely detailed source surface into the quad mesh as multires levels."""
    name, levels = o.name, FINE[o.name]
    active(o)
    first = o.modifiers.new("fit", "SHRINKWRAP")
    first.target, first.wrap_method = source, "NEAREST_SURFACEPOINT"
    bpy.ops.object.modifier_apply(modifier="fit")
    multi = o.modifiers.new("Surface", "MULTIRES")
    for _ in range(levels):
        bpy.ops.object.multires_subdivide(modifier="Surface", mode="CATMULL_CLARK")
    multi.levels = multi.render_levels = multi.sculpt_levels = levels
    fine = bpy.data.objects.new("fine", bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())))
    scene.collection.objects.link(fine)
    fine.parent = o.parent
    bpy.context.view_layer.update()
    wrap = fine.modifiers.new("fit", "SHRINKWRAP")
    wrap.target, wrap.wrap_method = source, "NEAREST_SURFACEPOINT"
    active(o)
    fine.select_set(True)
    bpy.ops.object.multires_reshape(modifier="Surface")
    multi.levels = 1
    kinds = np.zeros(len(o.data.polygons), "i")
    o.data.polygons.foreach_get("loop_total", kinds)
    log(name, "base faces", len(kinds), "quads", int((kinds == 4).sum()), "render faces", len(fine.data.polygons))
    for x in (fine, source):
        bpy.data.objects.remove(x)


root = empty("Raptor", (0, 0, 0), size=0.3)
head = empty("Head", CENTRE, root, 0.2)
hinge_at = drawn([HINGE[0], 0, HINGE[1]])
hinge = empty("JawHinge", (hinge_at * SCALE - np.array(head.location)).tolist(), head)
shades = empty("SunglassesMount", (np.array([80, 0, 45]) * SCALE - np.array(head.location)).tolist(), head)
head["gape"] = 0.0
head.id_properties_ui("gape").update(min=0.0, max=float(MAX_GAPE), description="Jaw opening in degrees")
head["sparkle"] = 0.0
head.id_properties_ui("sparkle").update(min=0.0, max=1.0, description="Runs a glint across the lenses: 0 and 1 are dark")
link = hinge.driver_add("rotation_euler", 1).driver
link.type = "SCRIPTED"
value = link.variables.new()
value.name = "gape"
value.targets[0].id = head
value.targets[0].data_path = '["gape"]'
link.expression = f"-min(max(gape, 0), {MAX_GAPE}) * 0.01745329252"


def seat(o, parent):
    """Parents without moving, origin at the parent's pivot."""
    at = parent.location + (parent.parent.location if parent.parent else 0)
    o.data.transform(__import__("mathutils").Matrix.Translation(-at))
    o.parent = parent


def unwrap(o, uv):
    """Copies one uv per vertex onto the corners."""
    corner = np.zeros(len(o.data.loops), "i")
    o.data.loops.foreach_get("vertex_index", corner)
    o.data.uv_layers.new(name="UVMap").data.foreach_set("uv", uv[corner].astype("f").ravel())


for name, parent in (("Cranium", head), ("Mandible", hinge)):
    o = mesh(name, *quads[name], BONE)
    source = mesh(name + ".source", *raw[name], BONE)
    for x in (o, source):
        seat(x, parent)
    bpy.context.view_layer.update()
    engrave(o, source)
for row, parent in (("upper", head), ("lower", hinge)):
    for name, v, f, uv in raw["teeth"][row]:
        o = mesh(name, v, f, TEETH)
        seat(o, parent)
        unwrap(o, uv)


def facing_out(o):
    m = bmesh.new()
    m.from_mesh(o.data)
    bmesh.ops.recalc_face_normals(m, faces=m.faces)
    m.to_mesh(o.data)
    m.free()


def wordmark(name, spot, turned, home):
    """The lettering as slim raised metal that follows the arm. It reads the right way round on both sides."""
    text = bpy.data.curves.new(name, "FONT")
    text.body, text.font = WORDMARK, bpy.data.fonts.load(FONT, check_existing=True)
    text.size, text.extrude, text.bevel_depth, text.bevel_resolution, text.resolution_u = LETTERS, 0.12, 0.05, 1, 6
    text.align_y = "CENTER"
    flat = bpy.data.objects.new(name, text)
    scene.collection.objects.link(flat)
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(flat.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(flat)
    v = np.zeros(len(me.vertices) * 3, "f")
    me.vertices.foreach_get("co", v)
    v = v.reshape(-1, 3)
    u = v[:, 0] - v[:, 0].min()
    if turned:
        u = u.max() - u
    lay = lambda k: np.stack([np.interp(u, spot["s"], spot[k][:, i]) for i in range(3)], 1)
    up = v[:, 1] - (v[:, 1].min() + v[:, 1].max()) / 2
    p = lay("at") + lay("up") * up[:, None] + lay("out") * (v[:, 2:] + 0.06)
    if not turned:
        p[:, 1] *= -1
    me.vertices.foreach_set("co", (p * SCALE).astype("f").ravel())
    o = bpy.data.objects.new(name, me)
    home.objects.link(o)
    facing_out(o)
    seat(o, shades)
    o.data.set_sharp_from_angle(angle=math.radians(42))
    return o


kinds = {}
for design, pair in raw["eyewear"].items():
    home = collection(design, SHADES)
    parts = {k: (*m, pair["uvs"].get(k)) for k, m in pair["parts"].items()}
    for key, (v, f, kind, uv) in parts.items():
        o = mesh(f"{design}.{key}", v, f, home)
        seat(o, shades)
        if uv is not None:
            unwrap(o, uv)
        if key == "Front":
            facing_out(o)
        elif kind != "Lens":
            o.data.set_sharp_from_angle(angle=math.radians(42))
        if kind == "Acetate":
            o.modifiers.new("Smooth", "SUBSURF").render_levels = 1
        kinds[o.name] = kind
        o.hide_render = o.hide_viewport = design != CHOSEN
    for side in "RL":
        o = wordmark(f"{design}.Wordmark.{side}", pair["wordmark"], side == "R", home)
        kinds[o.name] = "Metal"
        o.hide_render = o.hide_viewport = design != CHOSEN
    for side, way in (("R", 1), ("L", -1)):
        lens = raw["eyewear"][design]["parts"][f"Lens.{side}"][0]
        at = np.array([lens[:, 0].min() - 0.5, way * np.quantile(np.abs(lens[:, 1]), 0.86), np.quantile(lens[:, 2], 0.86)])
        glint = empty(f"{design}.Sparkle.{side}", at * SCALE - np.array(head.location) - np.array(shades.location), shades, 0.05)
        glint.empty_display_type = "SPHERE"

import surface  # noqa: E402
surface.dress(BONE, TEETH, kinds, head)
bpy.ops.wm.save_as_mainfile(filepath=target, compress=True)
log("saved", target)
