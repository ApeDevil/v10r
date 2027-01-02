"""Pictures and films of the whole figure: body/render.py <velo.blend> <sims> <out folder> <job,job,...> [--size W H] [--samples N] [--gray].

A job is a still from STILLS or a run of film frames: `clip:<name>:<first>:<last>[:<step>]`, `turn:<first>:<last>`, `rig:<first>:<last>`.
A step below 1 gives slow motion. Clothes come from the simulated clips in <sims>; what has no clip is shown without them.
"""
import argparse
import importlib.util
import math
import pathlib
import sys
import bpy
import numpy as np
from mathutils import Vector

HERE = pathlib.Path(__file__).parent
sys.path[:0] = [str(HERE.parent)]
import motion  # noqa: E402
import poses  # noqa: E402
import acting  # noqa: E402
from closet import Closet  # noqa: E402

spec = importlib.util.spec_from_file_location("head_render", HERE.parent / "render.py")
head_render = importlib.util.module_from_spec(spec)
spec.loader.exec_module(head_render)
softbox, ease = head_render.softbox, head_render.ease

TURN_FRAMES = 120
PORTRAIT = {**poses.RELAXED, "Hips": {}, "Body": dict(turn=(2, 0, 0)), "Neck": {}, "Head": {}}
MIDDLE, WHOLE = (0.0, 0.0, 4.02), 24.5
CLIP_CAMERA = dict(around=78, up=4, look=(0, -0.25, 4.1), far=24)
UPRIGHT = {"HandLead.L": poses.wand((-0.9, -1.8, 4.6), (0, 0, 1), (0.9, 0.3, 0))}
STILLS = {
    "neutral-front": dict(pose={}, around=90, up=3, look=MIDDLE, far=WHOLE, dressed=False),
    "neutral-profile": dict(pose={}, around=0, up=3, look=(0.95, 0, 4.02), far=WHOLE, dressed=False),
    "neutral-rear": dict(pose={}, around=-90, up=3, look=MIDDLE, far=WHOLE, dressed=False),
    "neutral-quarter": dict(pose={}, around=52, up=6, look=(0.35, 0, 4.02), far=WHOLE, dressed=False),
    "pose-relaxed": dict(clip=("idle", 0), around=80, up=3, look=(0, -0.55, 4.02), far=WHOLE),
    "pose-holding": dict(clip=("pointer_hold", 0), around=80, up=3, look=(0, -0.55, 4.25), far=WHOLE + 1),
    "pose-pointing": dict(clip=("pointer_draw", 0), around=98, up=3, look=(0, -1.9, 4.02), far=31),
    "pose-side": dict(clip=("idle", 0), around=22, up=3, look=(0.85, 0, 4.02), far=WHOLE),
    "pose-walking": dict(clip=("walk", 1), around=6, up=3, look=(0.85, 0, 4.0), far=WHOLE),
    "pose-explaining": dict(clip=("explain_open_palm", 40), around=80, up=3, look=(0, -0.2, 4.02), far=WHOLE),
    "act-overload": dict(clip=("carry", 0), around=118, up=3, look=(0.1, 0, 4.02), far=WHOLE),
    "act-question": dict(clip=("question", 20), around=80, up=3, look=(0, 0, 4.1), far=WHOLE),
    "act-touch": dict(clip=("resolve", 0), around=70, up=3, look=(-0.4, 0.35, 6.55), far=11, lens=85),
    "act-draw": dict(clip=("lunge_hold", 0), around=84, up=3, look=(0, -1.5, 3.9), far=29),
    "act-inspect": dict(clip=("inspect", 0), around=78, up=3, look=(0, 0, 3.9), far=WHOLE),
    "act-flick": dict(clip=("flick", 12), around=84, up=3, look=(0, -1.5, 3.9), far=31),
    "act-present": dict(clip=("present", 0), around=80, up=3, look=(0, -0.4, 4.05), far=WHOLE),
    "act-resolve": dict(clip=("resolve", 0), around=78, up=3, look=(0, 0, 4.05), far=WHOLE),
    "portrait": dict(pose=PORTRAIT, around=62, up=2.5, look=(-0.40, -0.06, 6.72), far=9.8, lens=85, dressed=False),
    "portrait-open": dict(pose={**PORTRAIT, "Head": dict(gape=28)}, around=62, up=2.5, look=(-0.40, -0.06, 6.72), far=9.8, lens=85, dressed=False),
    "bones-quarter": dict(pose={}, around=52, up=6, look=(0.35, 0, 4.02), far=WHOLE, dressed=False),
    "bones-profile": dict(pose={}, around=0, up=3, look=(0.95, 0, 4.02), far=WHOLE, dressed=False),
    "bones-explaining": dict(pose=poses.EXPLAINING, around=80, up=3, look=(0, -0.2, 4.02), far=WHOLE, dressed=False),
    "detail-pouch": dict(clip=("idle", 0), around=70, up=6, look=(-0.6, -0.1, 4.6), far=10),
    "detail-stored": dict(clip=("idle", 0), around=52, up=5, look=(-0.7, -0.75, 4.62), far=6),
    "detail-grip": dict(clip=("pointer_hold", 0), around=70, up=6, look=(-1.05, -1.72, 5.55), far=5.2),
    "detail-point": dict(clip=("pointer_draw", 0), around=98, up=8, look=(-1.3, -1.75, 5.15), far=5.6),
    "pointer-closed": dict(pose={**UPRIGHT, "Pointer": dict(extend=0, light=0.3)}, around=84, up=3, look=(-0.9, -1.8, 6.45), far=13.5, only="Pointer"),
    "pointer-open": dict(pose={**UPRIGHT, "Pointer": poses.HELD}, around=84, up=3, look=(-0.9, -1.8, 6.45), far=13.5, only="Pointer"),
    "detail-hand": dict(clip=("explain_open_palm", 40), around=80, up=6, look=(-0.9, 2.0, 5.5), far=7),
    "detail-foot": dict(clip=("idle", 0), around=40, up=12, look=(-0.4, 0.0, 0.5), far=9),
    "detail-tail": dict(pose={}, around=-55, up=12, look=(1.0, 0, 3.2), far=10, dressed=False),
}


class Stage(head_render.Studio):
    """The studio of the head, built around the whole figure. Lights turn with the camera."""

    def __init__(self, scene, size, samples):
        self.scene, d = scene, bpy.data.objects
        self.rig = d["VeloRig"]
        if self.rig.animation_data:
            self.rig.animation_data.action = None
        self.clothes = bpy.data.collections["Clothes"]
        cam = bpy.data.cameras.new("Camera")
        self.camera = d.new("Camera", cam)
        scene.collection.objects.link(self.camera)
        scene.camera = self.camera
        self.stage = d.new("Stage", None)
        scene.collection.objects.link(self.stage)
        aim, face = (0, 0, 4.2), (0, 0, 6.6)
        for o in (
            softbox("Key", (-7.0, -11.5, 13.0), aim, (4.5, 6.0), 2350, (1, 0.87, 0.70)),
            softbox("Strip", (-13.0, -1.5, 9.0), face, (1.2, 7.0), head_render.STRIPS["Strip"]),
            softbox("Sliver", (-12.5, 0.9, 9.0), face, (0.3, 7.0), head_render.STRIPS["Sliver"]),
            softbox("Rim", (10.5, 9.0, 10.5), aim, (4.0, 8.0), 3300, (1, 0.80, 0.58)),
            softbox("Edge", (9.0, -11.0, 7.0), aim, (3.0, 9.0), 1500, (0.86, 0.93, 1)),
            softbox("Fill", (-12.0, 9.0, 4.0), aim, (8, 8), 420, (0.92, 0.96, 1)),
        ):
            o.parent = self.stage
        self.windows = {side: self.pane_of_light(side) for side in "RL"}
        self.sky()
        self.night()
        self.floor()
        self.ink = None
        self.shown = {o: o.hide_render for o in bpy.data.objects if o.type == "MESH"}
        r = scene.render
        r.engine, r.resolution_x, r.resolution_y, r.resolution_percentage = "CYCLES", *size, 100
        r.image_settings.file_format = "PNG"
        r.use_persistent_data = True
        c = scene.cycles
        c.samples, c.use_denoising, c.use_adaptive_sampling, c.adaptive_threshold = samples, True, True, 0.03
        c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transparent_max_bounces = 5, 3, 3, 6
        scene.view_settings.view_transform = "AgX"
        scene.view_settings.look = "AgX - Medium High Contrast"

    def lighten(self):
        c = self.scene.cycles
        c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.denoising_prefilter = 3, 2, 2, "FAST"

    def fuzz(self, hairs=26000):
        """The nap of the fleece as short loose hairs; only for pictures of the full model."""
        m = bpy.data.materials.new("Nap")
        m.use_nodes = True
        b = m.node_tree.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value, b.inputs["Roughness"].default_value = (0.020, 0.026, 0.035, 1), 0.9
        for name, share, length in (("Hoodie", 1.0, 0.034), ("Hoodie.Pouch", 0.18, 0.030)):
            o = bpy.data.objects[name]
            o.data.materials.append(m)
            p = o.modifiers.new("Nap", "PARTICLE_SYSTEM").particle_system
            t = p.settings
            t.type, t.count, t.hair_step, t.render_step, t.display_step = "HAIR", int(hairs * share), 2, 2, 1
            t.hair_length, t.length_random, t.brownian_factor, t.normal_factor, t.factor_random = length, 0.6, 0.010, 0.012, 0.012
            t.child_type, t.rendered_child_count, t.child_percent, t.child_radius = "INTERPOLATED", 12, 1, 0.05
            t.roughness_1, t.roughness_1_size, t.roughness_2, t.roughness_endpoint = 0.012, 0.05, 0.012, 0.012
            t.root_radius, t.tip_radius, t.radius_scale = 0.9, 0.2, 0.0016
            t.material = len(o.data.materials)

    def night(self):
        """The dark navy of the reference pictures."""
        ramp = next(n for n in self.scene.world.node_tree.nodes if n.type == "VALTORGB").color_ramp.elements
        ramp[0].color, ramp[1].color = (0.026, 0.034, 0.064, 1), (0.0075, 0.0095, 0.021, 1)

    def draw(self, points, width=0.020):
        """The line of light the pointer has drawn so far: a list of strokes in space."""
        if self.ink:
            bpy.data.objects.remove(self.ink)
            self.ink = None
        points = [p for p in points if len(p) > 1]
        if not points:
            return
        c = bpy.data.curves.new("Ink", "CURVE")
        c.dimensions, c.bevel_depth, c.bevel_resolution = "3D", width, 3
        for row in points:
            s = c.splines.new("POLY")
            s.points.add(len(row) - 1)
            for q, p in zip(s.points, row):
                q.co = *p, 1
        m = bpy.data.materials.get("Ink") or bpy.data.materials.new("Ink")
        m.use_nodes = True
        b = m.node_tree.nodes["Principled BSDF"]
        b.inputs["Emission Color"].default_value, b.inputs["Emission Strength"].default_value = (0.05, 0.75, 1, 1), 3.0
        c.materials.append(m)
        self.ink = bpy.data.objects.new("Ink", c)
        self.scene.collection.objects.link(self.ink)

    def floor(self):
        me = bpy.data.meshes.new("Floor")
        me.from_pydata([(-40, -40, 0), (40, -40, 0), (40, 40, 0), (-40, 40, 0)], [], [(0, 1, 2, 3)])
        o = bpy.data.objects.new("Floor", me)
        o.is_shadow_catcher = True
        self.scene.collection.objects.link(o)

    def show(self, pose, around, up, look, far, lens=95, dressed=True, only=None):
        state = pose if isinstance(next(iter(pose.values()), None), tuple) else poses.resolved(self.rig, pose)
        poses.apply(self.rig, state)
        self.clothes.hide_render = not dressed
        for o, hidden in self.shown.items():
            o.hide_render = hidden or bool(only) and bpy.data.collections[only] not in o.users_collection
        a, e, look = math.radians(around), math.radians(up), Vector(look)
        self.camera.data.lens = lens
        self.camera.location = look + far * Vector((-math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
        self.camera.rotation_euler = (look - self.camera.location).to_track_quat("-Z", "Y").to_euler()
        self.stage.rotation_euler = (0, 0, -(a - math.radians(40)))
        bpy.context.view_layer.update()
        ahead = bpy.data.objects["Wayfarer.Lens.R"].matrix_world.to_3x3() @ Vector((-1, 0, 0))
        facing = ahead.normalized().dot((self.camera.location - look).normalized())
        self.gleam("Wayfarer", ease(min(1, max(0, (facing - 0.1) / 0.35))))


def between(states, at):
    """The figure at a frame of a clip; between frames it is mixed."""
    i = min(int(at), len(states) - 1)
    p, q, k = states[i], states[min(i + 1, len(states) - 1)], at - int(at)
    return p if k < 1e-6 else {n: (p[n][0].lerp(q[n][0], k), p[n][1].slerp(q[n][1], k), {m: v + (q[n][2].get(m, v) - v) * k for m, v in p[n][2].items()}) for n in p}


if __name__ == "__main__":
    ask = argparse.ArgumentParser()
    ask.add_argument("blend")
    ask.add_argument("sims")
    ask.add_argument("out")
    ask.add_argument("jobs")
    ask.add_argument("--size", type=int, nargs=2, default=(1400, 1500))
    ask.add_argument("--samples", type=int, default=64)
    ask.add_argument("--quick", action="store_true", help="for film frames: fewer bounces")
    ask.add_argument("--gray", action="store_true", help="clothes in plain clay")
    a = ask.parse_args()
    bpy.ops.wm.open_mainfile(filepath=a.blend)
    clips = acting.made(bpy.data.objects["VeloRig"])
    closet = Closet(a.sims, pathlib.Path(a.sims) / "mark.npz", clay=a.gray)
    stage = Stage(bpy.context.scene, a.size, a.samples)
    if a.quick:
        stage.lighten()

    def worn(clip, at):
        closet.frame(clip, at)
        return between(clips[clip][0], at)

    for job in a.jobs.split(","):
        kind, *span = job.split(":")
        if not span:
            still = dict(STILLS[job])
            if "clip" in still:
                still["pose"] = worn(*still.pop("clip"))
            stage.show(**still)
            stage.shoot(f"{a.out}/{job}.png")
            continue
        name = span.pop(0) if kind == "clip" else kind
        first, last, step = (*map(float, span), 1.0)[:3]
        tests = dict(motion.rig_test(stage.rig)) if kind == "rig" else {}
        for f in np.arange(first, last, step):
            path = f"{a.out}/{name}-{f:07.2f}.png"
            if pathlib.Path(path).exists():
                continue
            if kind == "turn":
                stage.show(worn("idle", 0), around=80 + 360 * f / TURN_FRAMES, up=5, look=(0.2, 0, 4.02), far=WHOLE + 1)
            elif kind == "clip":
                stage.show(worn(name, f), **CLIP_CAMERA)
            else:
                stage.show(tests[int(f)], around=48, up=6, look=(0.4, 0, 4.0), far=WHOLE, dressed=False)
            stage.shoot(path)
