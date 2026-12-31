"""Pictures of the study in the character's own studio: shots.py <blend> <out folder> <shot,shot> [--size W H] [--samples N] [--day]."""
import argparse
import pathlib
import sys
import bpy

HERE = pathlib.Path(__file__).parent
sys.path[:0] = [str(HERE.parent / "body"), str(HERE.parent)]
import render  # noqa: E402, F401  (the body's, before the head's)
import poses  # noqa: E402
from render import MIDDLE, STILLS, WHOLE, Stage  # noqa: E402

HEAD = {**poses.RELAXED, "Hips": {}, "Body": dict(turn=(2, 0, 0)), "Neck": {}, "Head": dict(turn=(4, 10, 6))}
SHOWING_OFF = {
    **poses.TAIL_LIVELY,
    "Root": {},
    "Hips": dict(move=(-0.05, 0.05, -0.62), turn=(4, 0, -4)),
    "Body": dict(turn=(-6, -4, 6)),
    "Neck": dict(turn=(-4, 4, 4)),
    "Head": dict(turn=(2, 6, 4), gape=27),
    "Foot.L": dict(move=(0.62, -0.62, 0), turn=(0, 0, 26)),
    "Foot.R": dict(move=(-0.95, 0.42, 0), turn=(0, 0, -12)),
    "KneeLead.R": dict(move=(0, 0.35, 0)),
    "KneeLead.L": dict(move=(0, -0.6, 0)),
    "HandLead.R": dict(ik=1, place=((-1.55, 1.35, 5.30), (-0.88, 0.40, 0.16), (-0.12, -0.05, 0.98)), **poses.PALM_UP),
    "HandLead.L": dict(ik=1, place=((0.45, -2.35, 5.35), (0.10, -0.45, 0.88), (-0.55, 0.70, 0.10)), curl_I=18, curl_II=26, curl_III=34, curl_T=10, spread_I=6, spread_III=-6),
    "ElbowLead.R": dict(move=(0.2, 0.2, -1.4)),
    "ElbowLead.L": dict(move=(0.6, -0.8, -1.6)),
}
SHOTS = {
    **STILLS,
    "bones-front": dict(pose={}, around=90, up=3, look=MIDDLE, far=WHOLE, dressed=False),
    "bones-rear": dict(pose={}, around=-60, up=5, look=(0.6, 0, 4.02), far=WHOLE, dressed=False),
    "bones-present": dict(pose=poses.PRESENTING, around=62, up=3, look=(0.2, -0.2, 4.02), far=WHOLE, dressed=False),
    "bones-showing-off": dict(pose=SHOWING_OFF, around=46, up=3, look=(0.35, 0, 3.75), far=WHOLE - 1, dressed=False),
    "bones-inspect": dict(pose=poses.INSPECTING, around=62, up=3, look=(0.3, 0, 4.0), far=WHOLE + 1, dressed=False),
    "head-close": dict(pose=HEAD, around=66, up=2, look=(-0.55, 0.0, 7.0), far=6.2, lens=85),
    "head-bare": dict(pose=HEAD, around=40, up=4, look=(-0.45, 0.0, 7.0), far=6.4, lens=85, dressed=False),
    "head-side": dict(pose=HEAD, around=12, up=2, look=(-0.2, 0.0, 6.95), far=9.6, lens=85),
    "head-front": dict(pose=HEAD, around=88, up=0, look=(-0.35, 0.05, 6.85), far=9.6, lens=85),
    "chest": dict(pose={}, around=60, up=4, look=(0, 0, 5.1), far=9.5, dressed=False),
    "hips": dict(pose={}, around=48, up=4, look=(0.2, 0, 3.1), far=8.5, dressed=False),
    "leg": dict(pose={}, around=40, up=8, look=(-0.1, 0.1, 0.9), far=9, dressed=False),
    "hand": dict(pose=poses.PRESENTING, around=70, up=8, look=(-1.1, 1.55, 5.0), far=8.5, dressed=False),
    "elbow": dict(pose=poses.TOUCHING, around=40, up=6, look=(-0.35, 1.5, 5.2), far=6.5, dressed=False),
    "tail": dict(pose={}, around=-40, up=14, look=(2.6, 0, 3.0), far=11, dressed=False),
}


def day(scene):
    """The pale lilac paper of the second picture."""
    e = next(n for n in scene.world.node_tree.nodes if n.type == "VALTORGB").color_ramp.elements
    e[0].color, e[1].color = (0.80, 0.78, 0.93, 1), (0.70, 0.67, 0.88, 1)


if __name__ == "__main__":
    ask = argparse.ArgumentParser()
    ask.add_argument("blend")
    ask.add_argument("out")
    ask.add_argument("shots")
    ask.add_argument("--size", type=int, nargs=2, default=(1200, 1300))
    ask.add_argument("--samples", type=int, default=48)
    ask.add_argument("--day", action="store_true")
    a = ask.parse_args()
    bpy.ops.wm.open_mainfile(filepath=a.blend)
    stage = Stage(bpy.context.scene, a.size, a.samples)
    if a.day:
        day(bpy.context.scene)
    for name in a.shots.split(","):
        stage.show(**SHOTS[name])
        bpy.data.collections["Pointer"].hide_render = SHOTS[name].get("dressed") is False
        stage.shoot(f"{a.out}/{name}{'-day' if a.day else ''}.png")
