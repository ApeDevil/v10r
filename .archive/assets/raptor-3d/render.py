"""Studio, stills and motion: render.py <raptor.blend> <out folder> <job,job,...> [--size W H] [--samples N].

A job is a still name from STILLS, `turn:<first>:<last>` or `jaw:<first>:<last>` for motion frames.
"""
import argparse
import math
import bpy
from mathutils import Vector

TURN_FRAMES, JAW_FRAMES = 108, 100
LOGO = dict(around=41, up=-4, gape=41, pitch=9, look=(1.03, 0, -0.03), far=8.7)
FAR = 9.4
STILLS = {}
for shades, tag in ((False, "bare"), (True, "glasses")):
    for gape, jaw in ((0, "closed"), (34, "open")):
        drop = 0 if gape == 0 else -0.38
        STILLS[f"side-{tag}-{jaw}"] = dict(around=0, up=2, gape=gape, shades=shades, look=(1.1, 0, 0.25 + drop))
        STILLS[f"front-{tag}-{jaw}"] = dict(around=90, up=4, gape=gape, shades=shades, look=(1.1, 0, 0.27 + drop * 1.1), far=7.6 if gape == 0 else 9.4)
        STILLS[f"quarter-{tag}-{jaw}"] = dict(around=48, up=14, gape=gape, shades=shades, look=(1.1, 0, 0.27 + drop), far=9.2)
        STILLS[f"logo-{tag}-{jaw}"] = LOGO | dict(shades=shades) | ({} if gape else dict(gape=0, look=(1.03, 0, 0.18)))
STILLS |= {
    "wire-quarter-bare": dict(around=48, up=14, gape=34, shades=False, look=(1.1, 0, -0.11), far=9.2, style="wire"),
    "wire-logo-glasses": LOGO | dict(shades=True, style="wire"),
    "wire-side-bare": dict(around=0, up=2, gape=34, shades=False, look=(1.1, 0, -0.03), style="wire"),
    "clay-quarter-bare": dict(around=48, up=14, gape=34, shades=False, look=(1.1, 0, -0.11), far=9.2, style="clay"),
    "clay-side-bare": dict(around=0, up=2, gape=34, shades=False, look=(1.1, 0, -0.03), style="clay"),
    "clay-logo-glasses": LOGO | dict(shades=True, style="clay"),
    "wire-close-bare": dict(around=52, up=10, gape=20, shades=False, look=(0.75, -0.1, 0.22), far=4.6, style="wire"),
    "detail-chin": dict(around=80, up=2, gape=12, shades=False, look=(0.05, 0, 0.12), far=2.6),
    "detail-snout": dict(around=38, up=2, gape=26, shades=False, look=(0.42, -0.12, 0.08), far=3.6),
    "detail-hinge": dict(around=-8, up=4, gape=34, shades=False, look=(1.82, -0.3, 0.05), far=3.8),
    "detail-glasses": dict(around=58, up=14, gape=0, shades=True, look=(1.15, -0.05, 0.58), far=4.4),
    "detail-palate": dict(around=35, up=-42, gape=40, shades=False, look=(0.85, 0, 0.0), far=5.6),
    "back-glasses": dict(around=-135, up=16, gape=0, shades=True, look=(1.25, 0, 0.3), far=8.4),
    "top-glasses": dict(around=0, up=88, gape=0, shades=True, look=(1.1, 0, 0.3), far=9.4),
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
        self.shades = list(bpy.data.collections["Sunglasses"].objects)
        self.bones = list(bpy.data.collections["Bone"].objects)
        self.solid = {o: list(o.data.materials) for c in ("Bone", "Teeth", "Sunglasses") for o in bpy.data.collections[c].objects}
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
            softbox("Strip", (-5.2, -0.6, 1.5), (1.1, 0, 0.6), (0.45, 2.8), 70),
            softbox("Sliver", (-5.0, 0.35, 1.5), (1.1, 0, 0.6), (0.12, 2.8), 20),
            softbox("Rim", (4.6, 3.4, 3.4), (1.1, 0, 0.3), (1.2, 2.6), 330, (0.86, 0.93, 1)),
            softbox("Fill", (4.4, -4.6, 0.4), (1.1, 0, 0.1), (3, 3), 50, (0.92, 0.96, 1)),
            softbox("Under", (0.2, -2.4, -4.0), (1.1, 0, 0), (3, 2), 26, (1, 0.93, 0.84)),
        ):
            o.parent = self.stage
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
        e[0].position, e[0].color = 0.05, (0.150, 0.165, 0.185, 1)
        e[1].position, e[1].color = 0.75, (0.030, 0.034, 0.042, 1)
        link(shade.outputs[0], wall.inputs[0])
        path, pick = n.new("ShaderNodeLightPath"), n.new("ShaderNodeMixShader")
        link(path.outputs["Is Camera Ray"], pick.inputs[0])
        link(room.outputs[0], pick.inputs[1])
        link(wall.outputs[0], pick.inputs[2])
        link(pick.outputs[0], out.inputs[0])

    def pose(self, around=0, up=0, gape=0, shades=True, pitch=0, look=(1.1, 0, 0.2), far=FAR, style="solid"):
        self.head["gape"] = float(gape)
        self.head.rotation_euler = (0, math.radians(pitch), 0)
        self.head.update_tag()
        for o in self.shades:
            o.hide_render = not shades
        self.dress(style, shades)
        a, e, look = math.radians(around), math.radians(up), Vector(look)
        self.camera.location = look + far * Vector((-math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
        self.camera.rotation_euler = (look - self.camera.location).to_track_quat("-Z", "Y").to_euler()
        pivot = Vector((1.1, 0, 0))
        turn = -(a - math.radians(40))
        self.stage.rotation_euler = (0, 0, turn)
        spun = pivot.copy()
        spun.rotate(self.stage.rotation_euler)
        self.stage.location = pivot - spun
        bpy.context.view_layer.update()

    def dress(self, style, shades):
        for o in self.wires:
            bpy.data.objects.remove(o)
        self.wires = []
        clay = None if style == "solid" else bpy.data.materials.get("Clay") or flat("Clay", (0.42, 0.42, 0.43), 0.6)
        ink = bpy.data.materials.get("Ink") or flat("Ink", (0.004, 0.01, 0.03), 0.6)
        for o, own in self.solid.items():
            o.data.materials[0] = clay or own[0]
            multi = o.modifiers.get("Surface")
            if multi:
                multi.render_levels = 0 if style == "wire" else multi.total_levels
            if style == "wire" and (shades or o not in self.shades):
                w = bpy.data.objects.new(o.name + ".wire", o.data.copy())
                w.parent, w.matrix_parent_inverse = o.parent, o.matrix_parent_inverse.copy()
                self.scene.collection.objects.link(w)
                w.data.materials[0] = ink
                m = w.modifiers.new("Lines", "WIREFRAME")
                m.thickness, m.offset, m.use_even_offset = 0.0011, 0.6, False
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
        return 45 * ease((t - 0.08) / 0.38)
    if t < 0.56:
        return 45.0
    if t < 0.94:
        return 45 * (1 - ease((t - 0.56) / 0.38))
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
                studio.pose(around=30 + 360 * f / TURN_FRAMES, up=7, gape=16, look=(1.1, 0, 0.14), far=9.6)
            else:
                studio.pose(around=22, up=3, gape=gape_at(f), look=(1.1, 0, -0.1), far=9.9)
            studio.shoot(f"{a.out}/{kind}-{f:04d}.png")
