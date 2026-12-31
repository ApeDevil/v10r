"""Puts the new skull and bones onto the finished character without touching rig or clothes: dress.py <velo.blend> <folder> <out.blend> [warm|ash]."""
import pathlib
import pickle
import sys
import bpy
import numpy as np

sys.path[:0] = [str(pathlib.Path(__file__).parents[1]), str(pathlib.Path(__file__).parents[1] / "body")]
from fit import behind_the_sleeve  # noqa: E402
from surface import material, mix, node, noise, ramp  # noqa: E402

SCALE, CENTRE, JAW = 0.01, np.array([1.65, 0, 0.4]), np.array([1.6502, 0, -0.1104])
FINISH = {
    "warm": dict(bone=((0.60, 0.47, 0.32), (0.74, 0.62, 0.46)), edge=(0.90, 0.82, 0.68), deep=(0.060, 0.034, 0.030), horn=((0.012, 0.010, 0.012), (0.075, 0.060, 0.062))),
    "ash": dict(bone=((0.50, 0.44, 0.41), (0.66, 0.60, 0.56)), edge=(0.90, 0.86, 0.82), deep=(0.045, 0.024, 0.090), horn=((0.012, 0.010, 0.016), (0.080, 0.068, 0.082))),
}


def designed(tone):
    m, t, b = material("DesignedBone")
    at = node(t, "ShaderNodeTexCoord").outputs["Object"]
    read = lambda name: node(t, "ShaderNodeAttribute", attribute_name=name).outputs["Fac"]
    colour = ramp(t, noise(t, at, 3.0, 5), [(0.32, tone["bone"][0]), (0.68, tone["bone"][1])])
    colour = mix(t, "MULTIPLY", 0.30, colour, ramp(t, noise(t, at, 26, 4, 0.6), [(0.36, (0.72, 0.64, 0.56)), (0.54, (1, 1, 1))]))
    shift = lambda out, by, gain: math(t, "ADD", math(t, "MULTIPLY", out, gain), by)
    broad, tight = shift(read("broad"), 0.5, 0.5), shift(read("tight"), 0.5, 0.5)
    deep = ramp(t, broad, [(0.31, (1, 1, 1)), (0.50, (0, 0, 0))])
    colour = mix(t, "MIX", mix(t, "MULTIPLY", 1.0, deep, (0.80,) * 3 + (1,)), colour, (*tone["deep"], 1))
    line = ramp(t, tight, [(0.36, (1, 1, 1)), (0.475, (0, 0, 0))])
    colour = mix(t, "MIX", mix(t, "MULTIPLY", 1.0, line, (0.92,) * 3 + (1,)), colour, (*tone["deep"], 1))
    worn = ramp(t, broad, [(0.55, (0, 0, 0)), (0.72, (0.75,) * 3)])
    colour = mix(t, "MIX", worn, colour, (*tone["edge"], 1))
    sky = node(t, "ShaderNodeAmbientOcclusion", {"Distance": 0.45}, samples=8)
    colour = mix(t, "MULTIPLY", 1.0, colour, ramp(t, sky.outputs["AO"], [(0.18, tuple(0.05 + 1.5 * c for c in tone["deep"])), (0.82, (1, 1, 1))]))
    t.links.new(colour, b.inputs["Base Color"])
    t.links.new(ramp(t, noise(t, at, 9, 4), [(0.3, (0.40,) * 3), (0.7, (0.54,) * 3)]), b.inputs["Roughness"])
    b.inputs["Subsurface Weight"].default_value = 0.06
    b.inputs["Subsurface Radius"].default_value = (0.03, 0.018, 0.009)
    b.inputs["Subsurface Scale"].default_value = 0.5
    bump = node(t, "ShaderNodeBump", {"Strength": 0.12, "Distance": 0.004})
    t.links.new(noise(t, at, 40, 4, 0.55), bump.inputs["Height"])
    t.links.new(bump.outputs["Normal"], b.inputs["Normal"])
    return m


def math(t, kind, a, b):
    n = node(t, "ShaderNodeMath", operation=kind)
    for s, v in zip(n.inputs, (a, b)):
        t.links.new(v, s) if isinstance(v, bpy.types.NodeSocket) else setattr(s, "default_value", v)
    return n.outputs[0]


def horn(tone):
    m, t, b = material("DarkClaw")
    at = node(t, "ShaderNodeTexCoord").outputs["Object"]
    t.links.new(ramp(t, noise(t, at, 14, 4, 0.6, (1, 0.25, 1)), [(0.35, tone["horn"][0]), (0.75, tone["horn"][1])]), b.inputs["Base Color"])
    b.inputs["Roughness"].default_value, b.inputs["Coat Weight"].default_value, b.inputs["Coat Roughness"].default_value = 0.32, 0.45, 0.14
    return m


def mesh(name, v, part, flip=False, materials=()):
    f = part["faces"][:, ::-1] if flip else part["faces"]
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(v))
    me.vertices.foreach_set("co", np.asarray(v, "f").ravel())
    me.loops.add(f.size)
    me.loops.foreach_set("vertex_index", f.astype("i").ravel())
    me.polygons.add(len(f))
    me.polygons.foreach_set("loop_start", np.arange(0, f.size, 3))
    me.update(calc_edges=True)
    me.polygons.foreach_set("use_smooth", [True] * len(f))
    for key in ("tight", "broad"):
        me.attributes.new(key, "FLOAT", "POINT").data.foreach_set("value", part[key])
    for m in materials:
        me.materials.append(m)
    if "horn" in part:
        me.polygons.foreach_set("material_index", part["horn"][f].all(1).astype("i"))
    return me


def swap(o, me):
    old = o.data
    o.modifiers.clear()
    o.data = me
    bpy.data.meshes.remove(old)


def restyled(blend, folder, tone):
    bpy.ops.wm.open_mainfile(filepath=str(blend))
    folder, d = pathlib.Path(folder), bpy.data.objects
    bone, claw = designed(FINISH[tone]), horn(FINISH[tone])
    skull = pickle.load(open(folder / "skull.pkl", "rb"))
    for name, pivot in (("Cranium", CENTRE), ("Mandible", JAW)):
        part = dict(skull[name], faces=skull[name]["faces"])
        swap(d[name], mesh(name, part["points"] * SCALE - pivot, part, materials=[bone]))
    enamel = bpy.data.materials["Enamel"]
    home = next(o for o in d if o.name.startswith("UpperTooth")).users_collection[0]
    for o in [o for o in d if o.name.startswith(("UpperTooth", "LowerTooth"))]:
        bpy.data.objects.remove(o)
    for row, parent, pivot in (("upper", "Head", CENTRE), ("lower", "JawHinge", JAW)):
        for name, v, f, uv in skull["teeth"][row]:
            me = bpy.data.meshes.new(name)
            me.from_pydata((v * SCALE - pivot).tolist(), [], [tuple(map(int, q)) for q in f])
            me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
            corner = np.zeros(len(me.loops), "i")
            me.loops.foreach_get("vertex_index", corner)
            me.uv_layers.new(name="UVMap").data.foreach_set("uv", uv[corner].astype("f").ravel())
            me.materials.append(enamel)
            o = d.new(name, me)
            home.objects.link(o)
            o.parent = d[parent]
    for name, part in pickle.load(open(folder / "designed.pkl", "rb")).items():
        for side, s in (("R", 1), ("L", -1)) if part["pair"] else (("", 1),):
            o = d.get(f"{name}.{side}" if side else name)
            if o is None:
                continue
            at = np.array(o.matrix_basis.translation)
            swap(o, mesh(o.name, part["frame"].world(part["points"]) * (1, s, 1) - at, part, s < 0, [bone, claw]))
            o.vertex_groups.clear()
    behind_the_sleeve(d["VeloRig"])


if __name__ == "__main__":
    blend, folder, target = sys.argv[1:4]
    restyled(blend, folder, sys.argv[4] if len(sys.argv) > 4 else "warm")
    bpy.ops.wm.save_as_mainfile(filepath=target, compress=False)
