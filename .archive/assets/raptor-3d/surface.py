"""Materials: ivory bone, enamel, black acetate and dark lenses. All procedural, no image files."""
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
    m, t, b = material("Enamel")
    at = node(t, "ShaderNodeTexCoord").outputs["Object"]
    colour = ramp(t, noise(t, at, 9, 5, 0.6, (1, 1, 0.3)), [(0.3, (0.66, 0.51, 0.32)), (0.7, (0.86, 0.77, 0.60))])
    t.links.new(colour, b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = 0.26
    b.inputs["Subsurface Weight"].default_value = 0.15
    b.inputs["Subsurface Radius"].default_value = (0.02, 0.012, 0.006)
    b.inputs["Coat Weight"].default_value = 0.25
    b.inputs["Coat Roughness"].default_value = 0.15
    bump = node(t, "ShaderNodeBump", {"Strength": 0.12, "Distance": 0.004})
    t.links.new(noise(t, at, 40, 3, 0.5, (1, 1, 0.08)), bump.inputs["Height"])
    t.links.new(bump.outputs["Normal"], b.inputs["Normal"])
    return m


def acetate():
    m, _, b = material("BlackAcetate")
    b.inputs["Base Color"].default_value = (0.006, 0.006, 0.007, 1)
    b.inputs["Roughness"].default_value = 0.16
    b.inputs["Coat Weight"].default_value = 0.6
    b.inputs["Coat Roughness"].default_value = 0.05
    return m


def dark_lens():
    m, t, b = material("DarkLens")
    b.inputs["Base Color"].default_value = (0.004, 0.005, 0.007, 1)
    b.inputs["Roughness"].default_value = 0.03
    b.inputs["IOR"].default_value = 1.6
    b.inputs["Alpha"].default_value = 0.94
    return m


def dress(bones, teeth, shades):
    ivory, white, black, lens = bone(), enamel(), acetate(), dark_lens()
    for o in bones.objects:
        o.data.materials.append(ivory)
    for o in teeth.objects:
        o.data.materials.append(white)
    for o in shades.objects:
        o.data.materials.append(lens if o.name.startswith("Lens") else black)
