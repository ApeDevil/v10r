"""Velo's work with the pointer, and the short clips the browser plays; every clip begins and ends in a named stance so that they chain.

A clip is a function from frame to pose. Draw it from the pouch, swing it forward while it slides out, hold, point, draw, and all of it back.
"""
import math
import numpy as np
from mathutils import Quaternion, Vector
import pointer
import poses
from plan import unit

FPS = 24
STEP_TIME = 32
PALM = poses.HOLDING_PALM

# share of the swing, angle to the hand, lift off the palm, then how far the fingers I, II, III and the thumb are closed
SWING = np.array([
    (0.00, 138, 0.12, 0.60, 0.50, 0.60, 0.4),
    (0.15, 138, 0.17, 0.25, 0.20, 0.10, 0.2),
    (0.50, 104, 0.15, 0.30, 0.15, 0.00, 0.2),
    (0.80, 64, 0.09, 0.60, 0.50, 0.40, 0.3),
    (0.92, 56, 0.01, 0.90, 0.85, 0.80, 0.7),
    (1.00, 56, 0.00, 1.00, 1.00, 1.00, 1.0),
])

# the pane he draws on, at his left: middle, across, up
PANE, ACROSS, UP = np.array([-3.05, -4.95, 5.46]), np.array(unit((0.30, -0.95, 0.0))), np.array([0.0, 0.0, 1.0])
SHOULDER = np.array([-0.86, -1.22, 5.10])
WIDE, HIGH, ROUND = 0.72, 0.56, 0.16


def ease(t):
    t = min(1, max(0, t))
    return t * t * (3 - 2 * t)


def swung(state, k, extend, closed=1.0):
    """Puts the pointer into the left hand at a share of the swing from the pocket grip (0) to the writing grip (1); `closed` is how far the relaxed fingers have taken hold."""
    angle, lift, *fingers = (float(np.interp(k, SWING[:, 0], SWING[:, i])) for i in range(1, SWING.shape[1]))
    out = dict(state)
    out["Pointer"] = Vector((0, 0, lift)), Quaternion((0, 0, 1), math.radians(angle - pointer.HOLD_ANGLE)), dict(pocketed=0.0, extend=extend, light=ease((extend - 0.1) / 0.5))
    move, turn, props = out["HandLead.L"]
    more = dict(zip(("grip_I", "grip_II", "grip_III", "grip_T"), fingers))
    more |= {f"curl_{n}": 0.0 for n in ("I", "II", "III", "T")} | dict(spread_T=0.0)
    out["HandLead.L"] = move, turn, {**props, **{p: props.get(p, 0.0) + (v - props.get(p, 0.0)) * closed for p, v in more.items()}}
    return out


def merged(*parts):
    out = {}
    for part in parts:
        for bone, spec in part.items():
            out[bone] = out.get(bone, {}) | spec
    return out


def drawn_out():
    """The left hand beside the pouch, the pointer clear of the cloth."""
    at, way, palm = poses.RELAXED["HandLead.L"]["place"]
    return merged(poses.RELAXED, {"HandLead.L": dict(place=((at[0] - 0.26, at[1] - 0.80, at[2] + 0.36), way, palm)), "Head": dict(turn=(-8, 6, 10)), "Body": dict(turn=(1, 7, -8))})


def raised():
    """On the way up, in front of the shoulder and away from the chest."""
    return merged(poses.HOLDING, {"HandLead.L": poses.wand((-1.24, -1.62, 5.02), (-0.30, -0.50, 0.80), PALM), "Head": dict(turn=(-4, 6, 12))})


class Clips:
    def __init__(self, rig):
        self.rig = rig
        s = lambda pose: poses.resolved(rig, pose)
        self.point = s(poses.POINTING)
        self.strokes, self.pen = stroke()

    def at_tip(self, tip):
        """The stance that puts the light exactly on a place in space, whatever the body does under the arm."""
        way = unit(tip - SHOULDER)
        reach = pointer.TOP + 0.012 + pointer.TRAVEL * len(pointer.SECTIONS)
        palm = (0.35, 0.10, 0.93)
        at, along, normal = poses.wand((0, 0, 0), way, palm)["place"]
        wrist = tip - reach * way - pointer.PALM_AT[1] * np.array(along) - pointer.PALM_AT[2] * np.array(normal)
        x, z = (tip - PANE) @ ACROSS, (tip - PANE)[2]
        body = merged(poses.POINTING, {"Body": dict(turn=(-2 + 1.5 * z, 14 + 3 * x, -5)), "Head": dict(turn=(2 + 6 * z, 4, 13 + 5 * x), gape=0)})
        poses.apply(self.rig, poses.resolved(self.rig, body))
        carrier = self.rig.pose.bones["Body"]
        back = (carrier.matrix @ carrier.bone.matrix_local.inverted()).inverted()
        turned = back.to_3x3()
        place = tuple(back @ Vector(wrist)), tuple(turned @ Vector(along)), tuple(turned @ Vector(normal))
        return poses.resolved(self.rig, merged(body, {"HandLead.L": dict(place=place)}))

    def drawing(self, f):
        """Point to point: up to the corner, one line after the other, and back."""
        n = len(self.strokes)
        if f < DRAW_IN:
            return poses.blend(self.point, self.at_tip(self.strokes[0]), ease(f / DRAW_IN))
        if f < DRAW_IN + n:
            return self.at_tip(self.strokes[f - DRAW_IN])
        return poses.blend(self.at_tip(self.strokes[-1]), self.point, ease((f - DRAW_IN - n + 1) / DRAW_IN))


DRAW_IN = 14


def stroke():
    """Tip for every frame, and whether the line is on: a rounded card, then a rising line in it."""
    corner = [(sx * (WIDE - ROUND) + ROUND * math.cos(a), sz * (HIGH - ROUND) + ROUND * math.sin(a))
              for sx, sz, first in ((-1, 1, 90), (-1, -1, 180), (1, -1, 270), (1, 1, 360)) for a in np.radians(np.linspace(first, first + 90, 9))]
    card = np.array([(0.0, HIGH), *corner, (0.0, HIGH)])
    line = np.array([(-0.46, -0.26), (-0.16, 0.02), (0.08, -0.10), (0.46, 0.28)])
    rows, pen = [], []
    for path, frames, on in ((card, 70, True), (np.array([card[-1], line[0]]), 12, False), (line, 32, True)):
        far = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
        t = np.array([ease(k) if not on else 0.5 * k + 0.5 * ease(k) for k in np.linspace(0, 1, frames)]) * far[-1]
        rows.append(np.stack([np.interp(t, far, path[:, i]) for i in (0, 1)], 1))
        pen += [on] * frames
    flat = np.concatenate(rows)
    return PANE + flat[:, :1] * ACROSS + flat[:, 1:] * UP, pen


DRAW = 2 * DRAW_IN + len(stroke()[1])
