"""Materials: ivory bone, enamel, acetate, titanium, steel, rubber and dark lenses. All procedural, no image files."""
import bpy


def material(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n = m.node_tree.nodes
    return m, m.node_tree, n["Principled BSDF"]


def node(tree, kind, inputs=None, **props):
    n = tree.nodes.new(kind)
    for k, v in props.items():
        setattr(n, k, v)
    for k, v in (inputs or {}).items():
        n.inputs[k].default_value = v
    return n


def ramp(tree, source, stops):
    r = node(tree, "ShaderNodeValToRGB")
    e = r.color_ramp.elements
    while len(e) < len(stops):
        e.new(0.5)
    for x, (at, colour) in zip(e, stops):
        x.position, x.color = at, (*colour, 1)
    tree.links.new(source, r.inputs["Fac"])
    return r.outputs["Color"]


def mix(tree, mode, fac, a, b):
    m = node(tree, "ShaderNodeMix", data_type="RGBA", blend_type=mode)
    sockets = [s for s in m.inputs if s.enabled]
    for s, v in zip(sockets, (fac, a, b)):
        tree.links.new(v, s) if isinstance(v, bpy.types.NodeSocket) else setattr(s, "default_value", v)
    return next(s for s in m.outputs if s.enabled)


def noise(tree, coords, scale, detail=5.0, rough=0.55, stretch=(1, 1, 1)):
    place = node(tree, "ShaderNodeMapping")
    place.inputs["Scale"].default_value = stretch
    tree.links.new(coords, place.inputs["Vector"])
    n = node(tree, "ShaderNodeTexNoise", {"Scale": scale, "Detail": detail, "Roughness": rough})
    tree.links.new(place.outputs["Vector"], n.inputs["Vector"])
    return n.outputs[0]


def bone():
    m, t, b = material("IvoryBone")
    at = node(t, "ShaderNodeTexCoord").outputs["Object"]
    tone = ramp(t, noise(t, at, 2.2, 6), [(0.3, (0.60, 0.47, 0.31)), (0.5, (0.74, 0.63, 0.46)), (0.72, (0.82, 0.74, 0.59))])
    stain = ramp(t, noise(t, at, 7.0, 8, 0.65), [(0.36, (0.66, 0.52, 0.36)), (0.55, (1, 1, 1))])
    colour = mix(t, "MULTIPLY", 0.55, tone, stain)
    fibres = ramp(t, noise(t, at, 16.0, 4, 0.6, (0.12, 1, 1)), [(0.34, (0.80, 0.70, 0.56)), (0.52, (1, 1, 1))])
    colour = mix(t, "MULTIPLY", 0.35, colour, fibres)
    point = node(t, "ShaderNodeNewGeometry").outputs["Pointiness"]
    creases = ramp(t, point, [(0.43, (0.22, 0.13, 0.07)), (0.492, (1, 1, 1))])
    colour = mix(t, "MULTIPLY", 0.85, colour, creases)
    edges = ramp(t, point, [(0.51, (0, 0, 0)), (0.60, (0.45, 0.45, 0.45))])
    colour = mix(t, "MIX", edges, colour, (0.90, 0.84, 0.72, 1))
    t.links.new(colour, b.inputs["Base Color"])
    t.links.new(ramp(t, noise(t, at, 9, 4), [(0.3, (0.44,) * 3), (0.7, (0.62,) * 3)]), b.inputs["Roughness"])
    b.inputs["Subsurface Weight"].default_value = 0.12
    b.inputs["Subsurface Radius"].default_value = (0.03, 0.018, 0.009)
    b.inputs["Subsurface Scale"].default_value = 0.6
    pores = node(t, "ShaderNodeTexVoronoi", {"Scale": 42.0}, feature="F1")
    t.links.new(at, pores.inputs["Vector"])
    first = node(t, "ShaderNodeBump", {"Strength": 0.16, "Distance": 0.006})
    t.links.new(ramp(t, pores.outputs["Distance"], [(0.05, (0, 0, 0)), (0.25, (1, 1, 1))]), first.inputs["Height"])
    second = node(t, "ShaderNodeBump", {"Strength": 0.35, "Distance": 0.007})
    t.links.new(noise(t, at, 30, 6, 0.6, (0.22, 1, 1)), second.inputs["Height"])
    t.links.new(first.outputs["Normal"], second.inputs["Normal"])
    t.links.new(second.outputs["Normal"], b.inputs["Normal"])
    return m


def enamel():
    """Crown and root on one mesh: v runs from -1 at the root end through 0 at the gum to 1 at the tip."""
    m, t, b = material("Enamel")
    at = node(t, "ShaderNodeTexCoord")
    height = node(t, "ShaderNodeSeparateXYZ")
    t.links.new(at.outputs["UV"], height.inputs[0])
    tall = ramp(t, height.outputs[1], [(0.0, (0.50, 0.36, 0.21)), (0.10, (0.68, 0.53, 0.35)), (0.35, (0.83, 0.73, 0.56)), (1.0, (0.90, 0.84, 0.72))])
    each = node(t, "ShaderNodeObjectInfo").outputs["Random"]
    tint = ramp(t, each, [(0.0, (0.80, 0.72, 0.60)), (0.5, (1, 1, 1)), (1.0, (0.93, 0.86, 0.76))])
    colour = mix(t, "MULTIPLY", 0.8, tall, tint)
    streaks = ramp(t, noise(t, at.outputs["Object"], 14, 5, 0.6, (1, 1, 0.16)), [(0.36, (0.70, 0.56, 0.40)), (0.52, (1, 1, 1))])
    colour = mix(t, "MULTIPLY", 0.40, colour, streaks)
    t.links.new(colour, b.inputs["Base Color"])
    t.links.new(ramp(t, height.outputs[1], [(0.0, (0.55,) * 3), (0.14, (0.24,) * 3)]), b.inputs["Roughness"])
    b.inputs["Subsurface Weight"].default_value = 0.18
    b.inputs["Subsurface Radius"].default_value = (0.02, 0.012, 0.006)
    b.inputs["Coat Weight"].default_value = 0.25
    b.inputs["Coat Roughness"].default_value = 0.12
    bump = node(t, "ShaderNodeBump", {"Strength": 0.14, "Distance": 0.003})
    t.links.new(noise(t, at.outputs["Object"], 60, 3, 0.5, (1, 1, 0.08)), bump.inputs["Height"])
    t.links.new(bump.outputs["Normal"], b.inputs["Normal"])
    return m


def plain(name, colour, rough, metal=0.0, coat=0.0):
    m, t, b = material(name)
    b.inputs["Base Color"].default_value = (*colour, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Coat Roughness"].default_value = 0.04
    return m, t, b


def titanium():
    """Dark brushed metal: fine lines along the part, soft highlights."""
    m, t, b = plain("Titanium", (0.115, 0.118, 0.128), 0.30, 1.0)
    at = node(t, "ShaderNodeTexCoord").outputs["Object"]
    t.links.new(ramp(t, noise(t, at, 60, 3, 0.6, (0.05, 1, 1)), [(0.3, (0.24,) * 3), (0.7, (0.38,) * 3)]), b.inputs["Roughness"])
    return m


def dark_lens(head):
    """Nearly black glass, a shade lighter at the bottom. `sparkle` on the Head runs a glint across it."""
    m, t, b = material("DarkLens")
    uv = node(t, "ShaderNodeSeparateXYZ")
    t.links.new(node(t, "ShaderNodeTexCoord").outputs["UV"], uv.inputs[0])
    t.links.new(ramp(t, uv.outputs[1], [(0.0, (0.016, 0.015, 0.014)), (0.7, (0.003, 0.0035, 0.005))]), b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = 0.02
    b.inputs["IOR"].default_value = 1.6
    t.links.new(ramp(t, uv.outputs[1], [(0.0, (0.90,) * 3), (0.6, (0.965,) * 3)]), b.inputs["Alpha"])
    b.inputs["Coat Weight"].default_value = 0.35
    b.inputs["Coat Tint"].default_value = (0.70, 0.82, 1.0, 1)
    b.inputs["Coat Roughness"].default_value = 0.02

    def sums(kind, first, second):
        n = node(t, "ShaderNodeMath", operation=kind)
        for s, v in zip(n.inputs, (first, second)):
            t.links.new(v, s) if isinstance(v, bpy.types.NodeSocket) else setattr(s, "default_value", v)
        return n.outputs[0]

    way = node(t, "ShaderNodeValue")
    way.name = way.label = "Sparkle"
    d = way.outputs[0].driver_add("default_value").driver
    d.type = "AVERAGE"
    v = d.variables.new()
    v.targets[0].id = head
    v.targets[0].data_path = '["sparkle"]'
    slant = sums("ADD", uv.outputs[0], sums("MULTIPLY", uv.outputs[1], 0.45))
    place = sums("ADD", sums("MULTIPLY", way.outputs[0], 2.05), -0.30)
    off = sums("ABSOLUTE", sums("SUBTRACT", slant, place), 0.0)
    band = ramp(t, off, [(0.0, (1, 1, 1)), (0.05, (0.55,) * 3), (0.17, (0, 0, 0))])
    t.links.new(band, b.inputs["Emission Color"])
    b.inputs["Emission Strength"].default_value = 1.6
    return m


def dress(bones, teeth, kinds, head):
    ivory, white = bone(), enamel()
    for o in bones.objects:
        o.data.materials.append(ivory)
    for o in teeth.objects:
        o.data.materials.append(white)
    worn = {
        "Acetate": plain("BlackAcetate", (0.0065, 0.006, 0.006), 0.17, coat=0.7)[0],
        "Titanium": titanium(),
        "Metal": plain("Steel", (0.62, 0.62, 0.64), 0.18, 1.0)[0],
        "Rubber": plain("Rubber", (0.011, 0.011, 0.012), 0.55)[0],
        "Lens": dark_lens(head),
    }
    for name, kind in kinds.items():
        bpy.data.objects[name].data.materials.append(worn[kind])
