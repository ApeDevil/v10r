"""Cloth, print and body-bone materials, all procedural."""
import pathlib
import sys
import bpy

sys.path[:0] = [str(pathlib.Path(__file__).parents[1])]
from surface import material, mix, node, noise, plain, ramp  # noqa: E402


def bump(t, b, height, strength, distance, before=None):
    n = node(t, "ShaderNodeBump", {"Strength": strength, "Distance": distance})
    t.links.new(height, n.inputs["Height"])
    if before:
        t.links.new(before, n.inputs["Normal"])
    t.links.new(n.outputs["Normal"], b.inputs["Normal"])
    return n.outputs["Normal"]


def math_node(t, op, a, b=0.0):
    n = node(t, "ShaderNodeMath", operation=op)
    for s, v in zip(n.inputs, (a, b)):
        t.links.new(v, s) if isinstance(v, bpy.types.NodeSocket) else setattr(s, "default_value", v)
    return n.outputs[0]


def washed(t, dark, light, scale=2.6):
    """Garment-washed colour: worn a shade lighter on the folds and deeper in the creases."""
    at = node(t, "ShaderNodeTexCoord").outputs["Object"]
    c = ramp(t, noise(t, at, scale, 6, 0.62), [(0.32, dark), (0.70, light)])
    point = node(t, "ShaderNodeNewGeometry").outputs["Pointiness"]
    c = mix(t, "MULTIPLY", 0.75, c, ramp(t, point, [(0.44, (0.42,) * 3), (0.50, (1, 1, 1))]))
    fleck = ramp(t, noise(t, at, 90, 3, 0.7), [(0.36, (0.70,) * 3), (0.62, (1.25,) * 3)])
    return at, mix(t, "MULTIPLY", 0.8, c, fleck)


def fleece(name="Fleece", dark=(0.022, 0.022, 0.025), light=(0.044, 0.044, 0.049)):
    m, t, b = material(name)
    at, c = washed(t, dark, light)
    t.links.new(c, b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = 0.92
    b.inputs["Specular IOR Level"].default_value = 0.2
    b.inputs["Sheen Weight"].default_value = 0.22
    b.inputs["Sheen Roughness"].default_value = 0.45
    b.inputs["Sheen Tint"].default_value = (0.75, 0.78, 0.85, 1)
    soft = bump(t, b, noise(t, at, 26, 5, 0.65), 0.22, 0.012)
    bump(t, b, noise(t, at, 150, 2, 0.6), 0.35, 0.004, soft)
    return m


def knit():
    """Ribbed bands: the u of the UV map counts ribs."""
    m, t, b = material("Knit")
    at, c = washed(t, (0.020, 0.020, 0.023), (0.036, 0.036, 0.040))
    split = node(t, "ShaderNodeSeparateXYZ")
    t.links.new(node(t, "ShaderNodeTexCoord").outputs["UV"], split.inputs[0])
    wave = math_node(t, "SINE", math_node(t, "MULTIPLY", split.outputs[0], 6.2831853))
    lift = math_node(t, "ADD", math_node(t, "MULTIPLY", wave, 0.5), 0.5)
    t.links.new(mix(t, "MULTIPLY", 0.8, c, ramp(t, lift, [(0.0, (0.35,) * 3), (0.55, (1.1,) * 3)])), b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = 0.92
    b.inputs["Specular IOR Level"].default_value = 0.2
    b.inputs["Sheen Weight"].default_value = 0.15
    first = bump(t, b, lift, 0.9, 0.020)
    bump(t, b, noise(t, at, 120, 2, 0.6), 0.25, 0.004, first)
    return m


def twill():
    m, t, b = material("Twill")
    at, c = washed(t, (0.052, 0.062, 0.026), (0.088, 0.100, 0.046), 2.0)
    t.links.new(c, b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = 0.86
    b.inputs["Specular IOR Level"].default_value = 0.25
    b.inputs["Sheen Weight"].default_value = 0.08
    w = node(t, "ShaderNodeTexWave", {"Scale": 17.0, "Distortion": 0.6, "Detail": 1.0}, wave_type="BANDS", bands_direction="DIAGONAL")
    t.links.new(at, w.inputs["Vector"])
    soft = bump(t, b, noise(t, at, 14, 5, 0.6), 0.20, 0.014)
    bump(t, b, w.outputs[1], 0.30, 0.004, soft)
    return m


def body_ivory():
    """The head's own bone material; every bone reads it from another place, so that no two are stained alike."""
    m = bpy.data.materials["IvoryBone"].copy()
    m.name = "IvoryBody"
    t = m.node_tree
    at = next(n for n in t.nodes if n.type == "TEX_COORD")
    shift = node(t, "ShaderNodeVectorMath", operation="ADD")
    spread = node(t, "ShaderNodeVectorMath", operation="SCALE")
    spread.inputs["Scale"].default_value = 37.0
    links = [l for l in t.links if l.from_node == at and l.from_socket.name == "Object"]
    ends = [l.to_socket for l in links]
    t.links.new(at.outputs["Object"], shift.inputs[0])
    t.links.new(node(t, "ShaderNodeObjectInfo").outputs["Random"], spread.inputs[0])
    t.links.new(spread.outputs[0], shift.inputs[1])
    for e in ends:
        t.links.new(shift.outputs[0], e)
    return m


def hollows(m):
    """Deepens the eye sockets and the openings of the skull, so that no lit wall behind the glasses reads as an eye."""
    t = m.node_tree
    b = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED")
    colour = b.inputs["Base Color"].links[0].from_socket
    open_sky = node(t, "ShaderNodeAmbientOcclusion", {"Distance": 0.9}, samples=8, only_local=True)
    t.links.new(mix(t, "MULTIPLY", 1.0, colour, ramp(t, open_sky.outputs["AO"], [(0.38, (0.05, 0.035, 0.022)), (0.80, (1, 1, 1))])), b.inputs["Base Color"])


def dress():
    ivory = body_ivory()
    hollows(bpy.data.materials["IvoryBone"])
    for c in bpy.data.collections["Skeleton"].children:
        for o in c.objects:
            o.data.materials.append(ivory)
    tip, t, b = material("PointerLight")
    glow = node(t, "ShaderNodeAttribute", attribute_type="OBJECT", attribute_name="light")
    b.inputs["Base Color"].default_value = (0.02, 0.32, 0.36, 1)
    b.inputs["Emission Color"].default_value = (0.0, 0.62, 0.95, 1)
    t.links.new(math_node(t, "ADD", 0.9, math_node(t, "MULTIPLY", glow.outputs["Fac"], 4.5)), b.inputs["Emission Strength"])
    metal = {
        "Graphite": plain("Graphite", (0.016, 0.016, 0.018), 0.58)[0], "GraphiteRing": plain("GraphiteRing", (0.010, 0.010, 0.011), 0.32)[0],
        "PointerSteel": plain("PointerSteel", (0.62, 0.62, 0.64), 0.24, 1.0)[0], "PointerLight": tip,
    }
    for o in bpy.data.collections["Pointer"].objects:
        o.data.materials.append(metal[o["pointer"]])
    kinds = {
        "Fleece": fleece(), "Knit": knit(), "Twill": twill(),
        "Cord": fleece("Cord", (0.050, 0.050, 0.055), (0.085, 0.085, 0.092)),
        "Aglet": plain("Aglet", (0.70, 0.66, 0.60), 0.30, 1.0)[0],
        "Print": plain("CreamPrint", (0.72, 0.58, 0.38), 0.75)[0],
        "ThreadHoodie": plain("ThreadHoodie", (0.105, 0.105, 0.115), 0.7)[0],
        "ThreadShorts": plain("ThreadShorts", (0.150, 0.165, 0.080), 0.7)[0],
    }
    for c in bpy.data.collections["Clothes"].children:
        for o in c.objects:
            o.data.materials.append(kinds[o["cloth"]])
            if o.get("second"):
                o.data.materials.append(kinds[o["second"]])
