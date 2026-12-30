"""Pictures and films of the whole figure: body/render.py <velo.blend> <out folder> <job,job,...> [--size W H] [--samples N].

A job is a still from STILLS or a run of film frames: `turn:<first>:<last>`, `film:<first>:<last>`, `rig:<first>:<last>`.
"""
import argparse
import importlib.util
import math
import pathlib
import sys
import bpy
from mathutils import Vector

HERE = pathlib.Path(__file__).parent
sys.path[:0] = [str(HERE.parent)]
import motion  # noqa: E402
import poses  # noqa: E402

spec = importlib.util.spec_from_file_location("head_render", HERE.parent / "render.py")
head_render = importlib.util.module_from_spec(spec)
spec.loader.exec_module(head_render)
softbox, ease = head_render.softbox, head_render.ease

TURN_FRAMES = 120
PORTRAIT = {**poses.RELAXED, "Hips": {}, "Body": dict(turn=(2, 0, 0)), "Neck": {}, "Head": {}}
MIDDLE, WHOLE = (0.0, 0.0, 4.02), 24.5
STILLS = {
    "neutral-front": dict(pose={}, around=90, up=3, look=MIDDLE, far=WHOLE),
    "neutral-profile": dict(pose={}, around=0, up=3, look=(0.95, 0, 4.02), far=WHOLE),
    "neutral-rear": dict(pose={}, around=-90, up=3, look=MIDDLE, far=WHOLE),
    "neutral-quarter": dict(pose={}, around=52, up=6, look=(0.35, 0, 4.02), far=WHOLE),
    "pose-relaxed": dict(pose=poses.RELAXED, around=80, up=3, look=(0, -0.55, 4.02), far=WHOLE),
    "pose-walking": dict(pose=poses.walking(0.02), around=6, up=3, look=(0.85, 0, 4.0), far=WHOLE),
    "pose-explaining": dict(pose=poses.EXPLAINING, around=80, up=3, look=(0, -0.2, 4.02), far=WHOLE),
    "portrait": dict(pose=PORTRAIT, around=62, up=2.5, look=(-0.40, -0.06, 6.72), far=9.8, lens=85),
    "portrait-open": dict(pose={**PORTRAIT, "Head": dict(gape=28)}, around=62, up=2.5, look=(-0.40, -0.06, 6.72), far=9.8, lens=85),
    "bones-quarter": dict(pose={}, around=52, up=6, look=(0.35, 0, 4.02), far=WHOLE, dressed=False),
    "bones-profile": dict(pose={}, around=0, up=3, look=(0.95, 0, 4.02), far=WHOLE, dressed=False),
    "bones-explaining": dict(pose=poses.EXPLAINING, around=80, up=3, look=(0, -0.2, 4.02), far=WHOLE, dressed=False),
    "detail-pouch": dict(pose=poses.RELAXED, around=70, up=6, look=(-0.6, -0.1, 4.6), far=10),
    "detail-hand": dict(pose=poses.EXPLAINING, around=80, up=6, look=(-0.9, 2.0, 5.5), far=7),
    "detail-foot": dict(pose=poses.RELAXED, around=40, up=12, look=(-0.4, 0.0, 0.5), far=9),
    "detail-tail": dict(pose={}, around=-55, up=12, look=(1.0, 0, 3.2), far=10),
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
            softbox("Key", (-7.0, -11.5, 13.0), aim, (4.5, 6.0), 2150, (1, 0.95, 0.87)),
            softbox("Strip", (-13.0, -1.5, 9.0), face, (1.2, 7.0), head_render.STRIPS["Strip"]),
            softbox("Sliver", (-12.5, 0.9, 9.0), face, (0.3, 7.0), head_render.STRIPS["Sliver"]),
            softbox("Rim", (10.5, 9.0, 10.5), aim, (4.0, 8.0), 3600, (0.80, 0.90, 1)),
            softbox("Edge", (9.0, -11.0, 7.0), aim, (3.0, 9.0), 1500, (0.86, 0.93, 1)),
            softbox("Fill", (-12.0, 9.0, 4.0), aim, (8, 8), 420, (0.92, 0.96, 1)),
        ):
            o.parent = self.stage
        self.windows = {side: self.pane_of_light(side) for side in "RL"}
        self.sky()
        self.floor()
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
        for o in self.clothes.all_objects:
            for m in o.modifiers:
                if m.type == "SUBSURF":
                    m.show_render = False
        c = self.scene.cycles
        c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.denoising_prefilter = 3, 2, 2, "FAST"

    def floor(self):
        me = bpy.data.meshes.new("Floor")
        me.from_pydata([(-40, -40, 0), (40, -40, 0), (40, 40, 0), (-40, 40, 0)], [], [(0, 1, 2, 3)])
        o = bpy.data.objects.new("Floor", me)
        o.is_shadow_catcher = True
        self.scene.collection.objects.link(o)

    def show(self, pose, around, up, look, far, lens=95, dressed=True):
        state = pose if isinstance(next(iter(pose.values()), None), tuple) else poses.resolved(self.rig, pose)
        poses.apply(self.rig, state)
        self.clothes.hide_render = not dressed
        a, e, look = math.radians(around), math.radians(up), Vector(look)
        self.camera.data.lens = lens
        self.camera.location = look + far * Vector((-math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
        self.camera.rotation_euler = (look - self.camera.location).to_track_quat("-Z", "Y").to_euler()
        self.stage.rotation_euler = (0, 0, -(a - math.radians(40)))
        bpy.context.view_layer.update()
        ahead = bpy.data.objects["Wayfarer.Lens.R"].matrix_world.to_3x3() @ Vector((-1, 0, 0))
        facing = ahead.normalized().dot((self.camera.location - look).normalized())
        self.gleam("Wayfarer", ease(min(1, max(0, (facing - 0.1) / 0.35))))


def film_camera(f):
    """Front for the pouch, round to the side for the walk, back to the front for the talk."""
    side = ease((f - 88) / 26 if f < 114 else 1) * (1 - ease(max(0, f - 178) / 26 if f < 204 else 1)) if f > 88 else 0
    return dict(around=76 - 62 * side, up=3 + side, look=(0.55 * side, -0.35 * (1 - side), 4.02), far=WHOLE)


if __name__ == "__main__":
    ask = argparse.ArgumentParser()
    ask.add_argument("blend")
    ask.add_argument("out")
    ask.add_argument("jobs")
    ask.add_argument("--size", type=int, nargs=2, default=(1400, 1500))
    ask.add_argument("--samples", type=int, default=64)
    ask.add_argument("--every", type=int, default=1)
    ask.add_argument("--quick", action="store_true", help="for film frames: plain cloth mesh, fewer bounces")
    a = ask.parse_args()
    bpy.ops.wm.open_mainfile(filepath=a.blend)
    stage = Stage(bpy.context.scene, a.size, a.samples)
    if a.quick:
        stage.lighten()
    for job in a.jobs.split(","):
        kind, *span = job.split(":")
        if not span:
            stage.show(**STILLS[job])
            stage.shoot(f"{a.out}/{job}.png")
            continue
        states = dict(motion.performance(stage.rig) if kind == "film" else motion.rig_test(stage.rig) if kind == "rig" else ())
        for f in range(int(span[0]), int(span[1]), a.every):
            path = f"{a.out}/{kind}-{f:04d}.png"
            if pathlib.Path(path).exists():
                continue
            if kind == "turn":
                stage.show(poses.RELAXED, around=80 + 360 * f / TURN_FRAMES, up=5, look=(0.2, 0, 4.02), far=WHOLE + 1)
            elif kind == "film":
                stage.show(states[f], **film_camera(f))
            else:
                stage.show(states[f], around=48, up=6, look=(0.4, 0, 4.0), far=WHOLE, dressed=False)
            stage.shoot(path)
