"""Studio, stills and motion: render.py <raptor.blend> <out folder> <job,job,...> [--size W H] [--samples N].

A job is a still name from STILLS, `turn:<first>:<last>` or `jaw:<first>:<last>` for motion frames.
"""
import argparse
import math
import bpy
from mathutils import Matrix, Vector

TURN_FRAMES, JAW_FRAMES = 96, 84
MID = 0.88
STRIPS = dict(Strip=70, Sliver=20)
LOGO = dict(around=62, up=2.5, gape=28, look=(0.80, -0.02, -0.02), far=6.2, lens=85)
STILLS = {}
for pair in (None, "Wayfarer"):
    tag = "shades" if pair else "bare"
    for gape, jaw in ((0, "closed"), (32, "open")):
        drop = 0 if gape == 0 else -0.27
        STILLS |= {
            f"side-{tag}-{jaw}": dict(around=0, up=2, gape=gape, pair=pair, look=(MID, 0, 0.19 + drop), far=7.0),
            f"front-{tag}-{jaw}": dict(around=90, up=2, gape=gape, pair=pair, look=(MID, 0, 0.19 + drop), far=7.0),
            f"quarter-{tag}-{jaw}": dict(around=48, up=10, gape=gape, pair=pair, look=(MID, 0, 0.19 + drop), far=7.0),
            f"logo-{tag}-{jaw}": LOGO | dict(pair=pair) | ({} if gape else dict(gape=0, look=(0.80, -0.02, 0.19))),
        }
STILLS |= {
    "hero": dict(around=56, up=5, gape=0, pair="Wayfarer", look=(0.80, -0.03, 0.19), far=4.0, lens=70),
    "hero-open": dict(around=58, up=3, gape=26, pair="Wayfarer", look=(0.80, -0.03, -0.08), far=5.1, lens=70),
    "sparkle": dict(around=56, up=5, gape=0, pair="Wayfarer", look=(0.80, -0.03, 0.19), far=4.0, lens=70, sparkle=0.45),
    "close-shades": dict(around=55, up=10, gape=0, pair="Wayfarer", look=(0.92, -0.10, 0.42), far=3.4),
    "alone-shades": dict(around=58, up=20, gape=0, pair="Wayfarer", look=(1.15, 0, 0.42), far=4.6, alone=True),
    "arm-shades": dict(around=20, up=8, gape=0, pair="Wayfarer", look=(1.12, -0.5, 0.44), far=2.6),
    "hinge-shades": dict(around=8, up=14, gape=0, pair="Wayfarer", look=(1.2, -0.45, 0.45), far=3.6),
    "back-shades": dict(around=-90, up=6, gape=0, pair="Wayfarer", look=(MID, 0, 0.19), far=7.0),
    "top-shades": dict(around=0, up=88, gape=0, pair="Wayfarer", look=(MID, 0, 0.1), far=7.0),
    "wire-quarter": dict(around=48, up=10, gape=32, look=(MID, 0, -0.08), far=7.0, style="wire"),
    "wire-logo": LOGO | dict(pair="Wayfarer", style="wire"),
    "wire-front": dict(around=90, up=2, gape=0, pair="Wayfarer", look=(MID, 0, 0.19), far=5.4, style="wire"),
    "clay-quarter": dict(around=48, up=10, gape=0, pair="Wayfarer", look=(MID, 0, 0.19), far=7.0, style="clay"),
    "detail-teeth": dict(around=30, up=2, gape=0, look=(0.42, -0.25, -0.02), far=2.6),
    "detail-snout": dict(around=66, up=8, gape=0, look=(0.12, -0.05, 0.14), far=2.8),
    "detail-face": dict(around=22, up=8, gape=12, look=(0.75, -0.3, 0.16), far=3.2),
    "detail-orbit": dict(around=28, up=10, gape=0, look=(1.35, -0.3, 0.30), far=4.0),
    "detail-joint": dict(around=-22, up=2, gape=32, look=(1.6, -0.4, 0.05), far=3.4),
    "detail-palate": dict(around=50, up=-38, gape=32, look=(0.75, 0, 0.0), far=5.0),
    "detail-occiput": dict(around=-90, up=6, gape=0, look=(1.7, 0, 0.22), far=4.8),
}


def flat(name, colour, rough):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*colour, 1)
    b.inputs["Roughness"].default_value = rough
    return m


def softbox(name, at, aim, size, watts, colour=(1, 1, 1)):
    light = bpy.data.lights.new(name, "AREA")
    light.shape, light.size, light.size_y, light.energy, light.color = "RECTANGLE", *size, watts, colour
    o = bpy.data.objects.new(name, light)
    bpy.context.scene.collection.objects.link(o)
    o.location = at
    o.rotation_euler = (Vector(aim) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    return o


class Studio:
    """Lights travel with the camera so that the lens reflections stay the same from every side."""

    def __init__(self, scene, size, samples):
        self.scene, d = scene, bpy.data.objects
        self.head, self.hinge = d["Head"], d["JawHinge"]
        self.rest = self.head.location.copy()
        self.pairs = {c.name: list(c.objects) for c in bpy.data.collections["Sunglasses"].children}
        self.shades = [o for p in self.pairs.values() for o in p]
        self.bones = list(bpy.data.collections["Bone"].objects)
        self.solid = {o: list(o.data.materials) for o in (*self.bones, *bpy.data.collections["Teeth"].objects, *self.shades)}
        self.wires = []
        cam = bpy.data.cameras.new("Camera")
        cam.lens = 95
        self.camera = bpy.data.objects.new("Camera", cam)
        scene.collection.objects.link(self.camera)
        scene.camera = self.camera
        self.stage = bpy.data.objects.new("Stage", None)
        scene.collection.objects.link(self.stage)
        for o in (
            softbox("Key", (-2.6, -4.2, 4.4), (1.1, 0, 0.2), (1.6, 2.2), 300, (1, 0.95, 0.87)),
            softbox("Strip", (-5.2, -0.6, 1.5), (1.1, 0, 0.6), (0.45, 2.8), STRIPS["Strip"]),
            softbox("Sliver", (-5.0, 0.35, 1.5), (1.1, 0, 0.6), (0.12, 2.8), STRIPS["Sliver"]),
            softbox("Rim", (4.6, 3.4, 3.4), (1.1, 0, 0.3), (1.2, 2.6), 330, (0.86, 0.93, 1)),
            softbox("Fill", (4.4, -4.6, 0.4), (1.1, 0, 0.1), (3, 3), 50, (0.92, 0.96, 1)),
            softbox("Under", (0.2, -2.4, -4.0), (1.1, 0, 0), (3, 2), 26, (1, 0.93, 0.84)),
        ):
            o.parent = self.stage
        self.windows = {side: self.pane_of_light(side) for side in "RL"}
        self.sky()
        r = scene.render
        r.engine, r.resolution_x, r.resolution_y, r.resolution_percentage = "CYCLES", *size, 100
        r.image_settings.file_format = "PNG"
        r.use_persistent_data = True
        c = scene.cycles
        c.samples, c.use_denoising, c.use_adaptive_sampling, c.adaptive_threshold = samples, True, True, 0.03
        c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transparent_max_bounces = 6, 3, 3, 6
        scene.view_settings.view_transform = "AgX"
        scene.view_settings.look = "AgX - Medium High Contrast"

    def pane_of_light(self, side, wide=0.8, tall=2.7):
        """A studio window that only shows up as a reflection: bright at the top, fading out downwards."""
        me = bpy.data.meshes.new(f"Window.{side}")
        me.from_pydata([(-wide / 2, -tall / 2, 0), (wide / 2, -tall / 2, 0), (wide / 2, tall / 2, 0), (-wide / 2, tall / 2, 0)], [], [(0, 1, 2, 3)])
        o = bpy.data.objects.new(f"Window.{side}", me)
        self.scene.collection.objects.link(o)
        o.visible_camera = o.visible_diffuse = o.visible_shadow = o.visible_transmission = False
        m = bpy.data.materials.new(f"Window.{side}")
        m.use_nodes = True
        t = m.node_tree
        t.nodes.clear()
        at, split, fade = (t.nodes.new(k) for k in ("ShaderNodeTexCoord", "ShaderNodeSeparateXYZ", "ShaderNodeValToRGB"))
        glow, clear, both, out = (t.nodes.new(f"ShaderNode{k}") for k in ("Emission", "BsdfTransparent", "AddShader", "OutputMaterial"))
        t.links.new(at.outputs["Generated"], split.inputs[0])
        t.links.new(split.outputs[1], fade.inputs[0])
        t.links.new(fade.outputs[0], glow.inputs[0])
        t.links.new(glow.outputs[0], both.inputs[0])
        t.links.new(clear.outputs[0], both.inputs[1])
        t.links.new(both.outputs[0], out.inputs[0])
        e = fade.color_ramp.elements
        e[0].position, e[0].color = 0.12, (0, 0, 0, 1)
        e[1].position, e[1].color = 0.92, (1, 1, 1, 1)
        fade.color_ramp.interpolation = "EASE"
        me.materials.append(m)
        return o

    def sky(self):
        """A soft backdrop seen by the camera, an even grey room for everything else."""
        w = bpy.data.worlds.new("Room")
        self.scene.world = w
        w.use_nodes = True
        t = w.node_tree
        n, link = t.nodes, t.links.new
        out = n["World Output"]
        room, wall = n["Background"], n.new("ShaderNodeBackground")
        room.inputs[0].default_value, room.inputs[1].default_value = (0.62, 0.68, 0.76, 1), 0.22
        at, away, shade = n.new("ShaderNodeTexCoord"), n.new("ShaderNodeVectorMath"), n.new("ShaderNodeValToRGB")
        away.operation = "DISTANCE"
        away.inputs[1].default_value = (0.5, 0.52, 0)
        link(at.outputs["Window"], away.inputs[0])
        link(away.outputs["Value"], shade.inputs[0])
        e = shade.color_ramp.elements
        e[0].position, e[0].color = 0.05, (0.075, 0.105, 0.165, 1)
        e[1].position, e[1].color = 0.75, (0.018, 0.026, 0.045, 1)
        link(shade.outputs[0], wall.inputs[0])
        path, pick = n.new("ShaderNodeLightPath"), n.new("ShaderNodeMixShader")
        link(path.outputs["Is Camera Ray"], pick.inputs[0])
        link(room.outputs[0], pick.inputs[1])
        link(wall.outputs[0], pick.inputs[2])
        link(pick.outputs[0], out.inputs[0])

    def pose(self, around=0, up=0, gape=0, pair=None, look=(MID, 0, 0.1), far=7.0, style="solid", lens=95, sparkle=0.0, alone=False):
        self.head["gape"] = float(gape)
        self.head["sparkle"] = float(sparkle)
        self.head.update_tag()
        worn = self.pairs.get(pair, [])
        for o in self.shades:
            o.hide_viewport = o.hide_render = o not in worn
        for o in self.solid:
            if o not in self.shades:
                o.hide_render = alone
        self.camera.data.lens = lens
        self.dress(style, worn)
        a, e, look = math.radians(around), math.radians(up), Vector(look)
        self.camera.location = look + far * Vector((-math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
        self.camera.rotation_euler = (look - self.camera.location).to_track_quat("-Z", "Y").to_euler()
        pivot = Vector((MID, 0, 0.05))
        turn = -(a - math.radians(40))
        self.stage.rotation_euler = (0, 0, turn)
        spun = pivot.copy()
        spun.rotate(self.stage.rotation_euler)
        self.stage.location = pivot - spun
        bpy.context.view_layer.update()
        facing = min(1, max(0, (math.sin(a) * math.cos(e) - 0.1) / 0.35)) if worn else 0
        self.gleam(pair, ease(facing))

    def gleam(self, pair, much, across=0.74, high=0.62, far=6.0):
        """Puts a window where the outer part of each lens mirrors it into the camera; it fades in as the face turns this way."""
        for name, watts in STRIPS.items():
            bpy.data.objects[name].data.energy = watts * (1 - much)
        for side, window in self.windows.items():
            window.hide_render = much == 0
            if window.hide_render:
                continue
            window.data.materials[0].node_tree.nodes["Emission"].inputs[1].default_value = 13 * much
            lens = bpy.data.objects[f"{pair}.Lens.{side}"]
            place, turn = lens.matrix_world, lens.matrix_world.to_3x3()
            spots = [v for v in lens.data.vertices if v.normal.x < -0.5]
            wide, tall = [abs((place @ v.co).y) for v in spots], [(place @ v.co).z for v in spots]
            y, z = min(wide) + across * (max(wide) - min(wide)), min(tall) + high * (max(tall) - min(tall))
            spot = spots[min(range(len(spots)), key=lambda i: (wide[i] - y) ** 2 + (tall[i] - z) ** 2)]
            at = place @ spot.co
            ray = (at - self.camera.location).normalized().reflect((turn @ spot.normal).normalized())
            window.matrix_world = Matrix.LocRotScale(at + far * ray, (-ray).to_track_quat("-Z", "Y"), None)
        bpy.context.view_layer.update()

    def dress(self, style, worn):
        for o in self.wires:
            bpy.data.objects.remove(o)
        self.wires = []
        clay = None if style == "solid" else bpy.data.materials.get("Clay") or flat("Clay", (0.42, 0.42, 0.43), 0.6)
        ink = bpy.data.materials.get("Ink") or flat("Ink", (0.004, 0.01, 0.03), 0.6)
        for o, own in self.solid.items():
            o.data.materials[0] = clay or own[0]
            if o in worn and style != "solid":
                o.data.materials[0] = own[0] if style == "clay" else clay
            multi = o.modifiers.get("Surface")
            if multi:
                multi.render_levels = 0 if style == "wire" else multi.total_levels
            if style == "wire" and (o in worn or o not in self.shades):
                w = bpy.data.objects.new(o.name + ".wire", o.data.copy())
                w.parent, w.matrix_parent_inverse = o.parent, o.matrix_parent_inverse.copy()
                self.scene.collection.objects.link(w)
                w.data.materials[0] = ink
                m = w.modifiers.new("Lines", "WIREFRAME")
                m.thickness, m.offset, m.use_even_offset = 0.0009, 0.6, False
                self.wires.append(w)

    def shoot(self, path):
        self.scene.render.filepath = path
        bpy.ops.render.render(write_still=True)


def ease(t):
    return t * t * (3 - 2 * t)


def gape_at(frame):
    """Slow test: hold shut, open fully, hold, close."""
    t = frame / JAW_FRAMES
    if t < 0.08:
        return 0.0
    if t < 0.46:
        return 40 * ease((t - 0.08) / 0.38)
    if t < 0.56:
        return 40.0
    if t < 0.94:
        return 40 * (1 - ease((t - 0.56) / 0.38))
    return 0.0


if __name__ == "__main__":
    ask = argparse.ArgumentParser()
    ask.add_argument("blend")
    ask.add_argument("out")
    ask.add_argument("jobs")
    ask.add_argument("--size", type=int, nargs=2, default=(1600, 1300))
    ask.add_argument("--samples", type=int, default=96)
    a = ask.parse_args()
    bpy.ops.wm.open_mainfile(filepath=a.blend)
    studio = Studio(bpy.context.scene, a.size, a.samples)
    for job in a.jobs.split(","):
        kind, *span = job.split(":")
        if not span:
            studio.pose(**STILLS[job])
            studio.shoot(f"{a.out}/{job}.png")
            continue
        for f in range(int(span[0]), int(span[1])):
            if kind == "turn":
                studio.pose(around=30 + 360 * f / TURN_FRAMES, up=7, gape=14, pair="Wayfarer", look=(MID, 0, 0.1), far=6.8)
            else:
                studio.pose(around=24, up=3, gape=gape_at(f), pair="Wayfarer", look=(MID, 0, -0.16), far=7.4)
            studio.shoot(f"{a.out}/{kind}-{f:04d}.png")
