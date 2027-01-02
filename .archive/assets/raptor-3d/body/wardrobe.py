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


def place(t):
    """Where the cloth is on its sewing pattern; grain, ribs, weave and wear all run along it."""
    return node(t, "ShaderNodeAttribute", attribute_name="rest").outputs["Vector"]


def near(t, name, steps):
    """A ramp over the distance to the closest seam or fold, up to 0.2."""
    far = node(t, "ShaderNodeAttribute", attribute_name=name).outputs["Fac"]
    return ramp(t, math_node(t, "MINIMUM", math_node(t, "MULTIPLY", far, 5.0), 1.0), steps)


def washed(t, dark, light, scale=2.6, specks=0.8):
    """Garment-washed colour: worn a shade lighter on folds and seam edges, deeper in the creases."""
    at = place(t)
    c = ramp(t, noise(t, at, scale, 6, 0.62), [(0.32, dark), (0.70, light)])
    point = node(t, "ShaderNodeNewGeometry").outputs["Pointiness"]
    c = mix(t, "MULTIPLY", 0.75, c, ramp(t, point, [(0.44, (0.42,) * 3), (0.50, (1, 1, 1))]))
    c = mix(t, "MULTIPLY", 1.0, c, near(t, "seam", [(0.0, (0.40,) * 3), (0.035, (0.8,) * 3), (0.09, (1.22,) * 3), (0.35, (1, 1, 1))]))
    c = mix(t, "MULTIPLY", 1.0, c, near(t, "fold", [(0.0, (1.30,) * 3), (0.10, (1, 1, 1))]))
    fleck = ramp(t, noise(t, at, 62, 5, 0.80, (1.0, 0.45, 1.0)), [(0.34, (0.45,) * 3), (0.52, (1.0,) * 3), (0.68, (2.3,) * 3)])
    return at, mix(t, "MULTIPLY", specks, c, fleck)


def sewn(t, b, at, deep=0.011, pucker=0.012):
    """Relief of the sewing: a groove along every seam between two soft ridges, the step of the hems, small puckers beside both."""
    groove = near(t, "seam", [(0.0, (0, 0, 0)), (0.05, (0.55,) * 3), (0.12, (1, 1, 1)), (0.40, (0.78,) * 3), (1.0, (0.75,) * 3)])
    first = bump(t, b, groove, 1.0, deep)
    step = near(t, "fold", [(0.0, (1, 1, 1)), (0.47, (0.92,) * 3), (0.525, (0.55,) * 3), (0.57, (0.42,) * 3), (0.80, (0.5,) * 3)])
    second = bump(t, b, step, 1.0, deep, first)
    beside = math_node(t, "MAXIMUM", near(t, "seam", [(0.0, (1, 1, 1)), (0.75, (0, 0, 0))]), near(t, "fold", [(0.35, (0.6,) * 3), (0.95, (0, 0, 0))]))
    return bump(t, b, math_node(t, "MULTIPLY", noise(t, at, 11, 3, 0.5), beside), 1.0, pucker, second)


def fleece(name="Fleece", dark=(0.0085, 0.0110, 0.0163), light=(0.0170, 0.0221, 0.0318), seams=True):
    m, t, b = material(name)
    at, c = washed(t, dark, light)
    t.links.new(c, b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = 0.92
    b.inputs["Specular IOR Level"].default_value = 0.2
    b.inputs["Sheen Weight"].default_value = 0.22
    b.inputs["Sheen Roughness"].default_value = 0.45
    b.inputs["Sheen Tint"].default_value = (0.80, 0.86, 0.96, 1)
    seam = sewn(t, b, at) if seams else None
    soft = bump(t, b, noise(t, at, 20, 5, 0.65), 0.40, 0.016, seam)
    pile = bump(t, b, noise(t, at, 70, 4, 0.75), 0.75, 0.010, soft)
    bump(t, b, noise(t, at, 230, 2, 0.6, (1, 0.5, 1)), 0.5, 0.0035, pile)
    return m


def knit(pitch=0.0182):
    """Elastic rib: columns of knit that wander, swell and close up a little, as they do on a worn cuff."""
    m, t, b = material("Knit")
    at, c = washed(t, (0.0075, 0.0098, 0.0142), (0.0145, 0.0188, 0.0271))
    split = node(t, "ShaderNodeSeparateXYZ")
    t.links.new(at, split.inputs[0])
    wander = math_node(t, "MULTIPLY", math_node(t, "SUBTRACT", noise(t, at, 5.5, 2, 0.5, (1, 0.35, 1)), 0.5), 0.012)
    phase = math_node(t, "DIVIDE", math_node(t, "ADD", split.outputs[0], wander), pitch)
    wave = math_node(t, "ADD", math_node(t, "MULTIPLY", math_node(t, "SINE", math_node(t, "MULTIPLY", phase, 6.2831853)), 0.5), 0.5)
    lift = math_node(t, "MULTIPLY", wave, math_node(t, "ADD", 0.55, math_node(t, "MULTIPLY", noise(t, at, 9, 2, 0.5, (1, 0.4, 1)), 0.7)))
    loops = math_node(t, "PINGPONG", math_node(t, "ADD", split.outputs[1], math_node(t, "MULTIPLY", wave, 0.004)), 0.0052)
    t.links.new(mix(t, "MULTIPLY", 0.75, c, ramp(t, lift, [(0.0, (0.50,) * 3), (0.60, (1.08,) * 3)])), b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = 0.92
    b.inputs["Specular IOR Level"].default_value = 0.2
    b.inputs["Sheen Weight"].default_value = 0.18
    first = bump(t, b, lift, 1.0, 0.012, sewn(t, b, at, 0.008, 0.004))
    second = bump(t, b, math_node(t, "DIVIDE", loops, 0.0052), 0.35, 0.0022, first)
    bump(t, b, noise(t, at, 150, 2, 0.6), 0.35, 0.004, second)
    return m


def twill():
    """Olive ripstop: a fine weave with a stronger thread every few millimetres, and the sharp small creases of a crisp cotton."""
    m, t, b = material("Twill")
    at, c = washed(t, (0.052, 0.062, 0.026), (0.088, 0.100, 0.046), 2.0, 0.25)
    b.inputs["Roughness"].default_value = 0.86
    b.inputs["Specular IOR Level"].default_value = 0.25
    b.inputs["Sheen Weight"].default_value = 0.08
    grid, fine = weave(t, at, 0.052, 0.10), weave(t, at, 0.0085, 0.5)
    t.links.new(mix(t, "MULTIPLY", 1.0, mix(t, "MULTIPLY", 0.35, c, ramp(t, fine, [(0.0, (0.55,) * 3), (1.0, (1.25,) * 3)])), ramp(t, grid, [(0.0, (0.94,) * 3), (1.0, (1.24, 1.23, 1.18))])), b.inputs["Base Color"])
    ridge = math_node(t, "ABSOLUTE", math_node(t, "SUBTRACT", noise(t, at, 1.5, 2, 0.45, (1.0, 0.7, 1.0)), 0.5))
    crease = bump(t, b, ramp(t, ridge, [(0.0, (1, 1, 1)), (0.02, (0.5,) * 3), (0.10, (0, 0, 0))]), 0.6, 0.014, sewn(t, b, at, 0.010, 0.018))
    soft = bump(t, b, noise(t, at, 14, 5, 0.6), 0.25, 0.014, crease)
    woven = bump(t, b, fine, 0.35, 0.0025, soft)
    bump(t, b, grid, 0.6, 0.003, woven)
    return m


def weave(t, at, pitch, thick):
    """Threads across and along the cloth: 1 on a thread."""
    split = node(t, "ShaderNodeSeparateXYZ")
    t.links.new(at, split.inputs[0])

    def threads(x):
        saw = math_node(t, "PINGPONG", x, pitch / 2)
        return math_node(t, "SUBTRACT", 1.0, math_node(t, "MINIMUM", math_node(t, "DIVIDE", saw, pitch * thick), 1.0))
    return math_node(t, "MAXIMUM", threads(split.outputs[0]), threads(split.outputs[1]))


def embroidery():
    """Satin stitch: glossy cream threads side by side, slanting across every stroke."""
    m, t, b = material("CreamPrint")
    at = node(t, "ShaderNodeAttribute", attribute_name="rest").outputs["Vector"]
    split = node(t, "ShaderNodeSeparateXYZ")
    t.links.new(at, split.inputs[0])
    slant = math_node(t, "ADD", split.outputs[1], math_node(t, "MULTIPLY", split.outputs[0], 0.28))
    slant = math_node(t, "ADD", slant, math_node(t, "MULTIPLY", noise(t, at, 60, 2, 0.5), 0.0035))
    round_thread = math_node(t, "SQRT", math_node(t, "DIVIDE", math_node(t, "PINGPONG", slant, 0.0042), 0.0042))
    t.links.new(mix(t, "MULTIPLY", 0.9, (0.74, 0.62, 0.43, 1), ramp(t, round_thread, [(0.0, (0.30, 0.25, 0.19)), (0.6, (1, 1, 1))])), b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = 0.42
    b.inputs["Sheen Weight"].default_value = 0.25
    bump(t, b, round_thread, 0.9, 0.006)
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


def weathered(m):
    """Old bone up close: warmer, with pits in groups, fine pores and rust-brown specks."""
    t = m.node_tree
    b = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED")
    at = next(n for n in t.nodes if n.type == "TEX_COORD").outputs["Object"]
    colour, normal = (b.inputs[k].links[0].from_socket for k in ("Base Color", "Normal"))
    colour = mix(t, "MULTIPLY", 1.0, colour, (1.04, 0.94, 0.81, 1))
    wander = node(t, "ShaderNodeVectorMath", operation="ADD")
    t.links.new(at, wander.inputs[0])
    t.links.new(mix(t, "MULTIPLY", 1.0, node(t, "ShaderNodeTexNoise", {"Scale": 9.0}).outputs[1], (0.10, 0.10, 0.10, 1)), wander.inputs[1])
    dents = None
    for scale, wide, groups, deep, dark in ((7.5, 0.20, (0.52, 0.63), 0.026, (0.44, 0.28, 0.16)), (24.0, 0.24, (0.47, 0.61), 0.010, (0.56, 0.40, 0.25))):
        cells = node(t, "ShaderNodeTexVoronoi", {"Scale": scale, "Randomness": 1.0}, feature="F1")
        t.links.new(wander.outputs[0], cells.inputs["Vector"])
        hole = ramp(t, cells.outputs["Distance"], [(0.0, (1, 1, 1)), (wide * 0.55, (0.8,) * 3), (wide, (0, 0, 0))])
        hole = mix(t, "MULTIPLY", 1.0, hole, ramp(t, noise(t, at, scale * 0.22, 3), [(groups[0], (0, 0, 0)), (groups[1], (1, 1, 1))]))
        colour = mix(t, "MIX", mix(t, "MULTIPLY", 1.0, hole, (0.70, 0.70, 0.70, 1)), colour, (*dark, 1))
        n = node(t, "ShaderNodeBump", {"Strength": 0.9, "Distance": deep}, invert=True)
        t.links.new(hole, n.inputs["Height"])
        t.links.new(dents or normal, n.inputs["Normal"])
        dents = n.outputs["Normal"]
    specks = ramp(t, noise(t, at, 48, 2, 0.5), [(0.30, (0.62, 0.42, 0.25)), (0.40, (1, 1, 1))])
    t.links.new(mix(t, "MULTIPLY", 0.8, colour, specks), b.inputs["Base Color"])
    t.links.new(dents, b.inputs["Normal"])


def satin(m):
    """Black frames that hold a soft edge of light instead of a mirror's."""
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Roughness"].default_value, b.inputs["Coat Weight"].default_value, b.inputs["Coat Roughness"].default_value = 0.20, 0.55, 0.07


def hollows(m):
    """Deepens the eye sockets and the openings of the skull, so that no lit wall behind the glasses reads as an eye."""
    t = m.node_tree
    b = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED")
    colour = b.inputs["Base Color"].links[0].from_socket
    open_sky = node(t, "ShaderNodeAmbientOcclusion", {"Distance": 0.9}, samples=8, only_local=True)
    t.links.new(mix(t, "MULTIPLY", 1.0, colour, ramp(t, open_sky.outputs["AO"], [(0.38, (0.05, 0.035, 0.022)), (0.80, (1, 1, 1))])), b.inputs["Base Color"])


def dress():
    weathered(bpy.data.materials["IvoryBone"])
    satin(bpy.data.materials["BlackAcetate"])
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


def cloths():
    """The materials of the clothes by name."""
    return {
        "Fleece": fleece(), "Knit": knit(), "Ripstop": twill(),
        "Cord": plain("Cord", (0.026, 0.034, 0.048), 0.85)[0],
        "Aglet": plain("Aglet", (0.60, 0.57, 0.53), 0.24, 1.0)[0],
        "Print": embroidery(),
        "ThreadHoodie": plain("ThreadHoodie", (0.030, 0.038, 0.053), 0.6)[0],
        "ThreadShorts": plain("ThreadShorts", (0.150, 0.165, 0.080), 0.7)[0],
    }


def gray():
    """Plain clay for judging the shape of the cloth alone."""
    return plain("Clay", (0.40, 0.40, 0.40), 0.85)[0]
