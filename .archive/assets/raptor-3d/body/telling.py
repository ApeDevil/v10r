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
RETRIEVE, POINT, LOWER, STORE = 64, 22, 20, 60
IDLE_LOOP, HOLD_LOOP = 96, 72
PALM = poses.HOLDING_PALM

# share of the swing, angle to the hand, lift off the palm, then the fingers: grip and curl of I, grip of II, grip, curl and spread of III
SWING = np.array([
    (0.00, 138, 0.12, 0.8, 0, 0.6, 1.0, 0, 0),
    (0.08, 138, 0.18, 0.3, -10, 0.6, 0.9, 0, 10),
    (0.20, 139, 0.18, 0.0, -25, 0.6, 0.3, 13, 12),
    (0.25, 138, 0.18, 0.0, -25, 0.6, 0.0, 13, 12),
    (0.30, 136, 0.18, 0.0, -25, 0.6, 0.0, -8, 12),
    (0.42, 120, 0.13, 0.0, -25, 0.7, 0.1, 0, 0),
    (0.52, 105, 0.12, 0.0, -25, 0.7, 0.33, 0, 0),
    (0.70, 70, 0.11, 0.0, -25, 0.7, 0.6, 0, 0),
    (0.84, 48, 0.08, 0.0, -25, 0.7, 0.75, 0, 0),
    (0.94, 48, 0.00, 0.0, -22, 0.92, 0.9, 0, 0),
    (1.00, 48, 0.00, 1.0, 0, 1.0, 1.0, 0, 0),
])

# the pane he draws on, at his left: middle, across, up
PANE, ACROSS, UP = np.array([-3.05, -4.95, 5.46]), np.array(unit((0.30, -0.95, 0.0))), np.array([0.0, 0.0, 1.0])
SHOULDER = np.array([-0.86, -1.22, 5.10])
WIDE, HIGH, ROUND = 0.72, 0.56, 0.16


def ease(t):
    t = min(1, max(0, t))
    return t * t * (3 - 2 * t)


def swung(state, k, extend):
    """Puts the pointer into the left hand at a share of the swing from the pocket grip (0) to the writing grip (1)."""
    angle, lift, *fingers = (float(np.interp(k, SWING[:, 0], SWING[:, i])) for i in range(1, SWING.shape[1]))
    out = dict(state)
    out["Pointer"] = Vector((0, 0, lift)), Quaternion((0, 0, 1), math.radians(angle - pointer.HOLD_ANGLE)), dict(pocketed=0.0, extend=extend, light=ease((extend - 0.1) / 0.5))
    move, turn, props = out["HandLead.L"]
    more = dict(zip(("grip_I", "curl_I", "grip_II", "grip_III", "curl_III", "spread_III"), fingers))
    out["HandLead.L"] = move, turn, {**props, **more}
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
        self.relaxed, self.out, self.up, self.hold, self.point = map(s, (poses.RELAXED, drawn_out(), raised(), poses.HOLDING, poses.POINTING))
        self.strokes, self.pen = stroke()

    def idle(self, f):
        w = 2 * math.pi * f / IDLE_LOOP
        return poses.resolved(self.rig, merged(poses.RELAXED, {
            "Head": dict(turn=(5 + 1.6 * math.sin(w), 9, -20 + 3 * math.sin(w))),
            "Neck": dict(turn=(-4 - 1.2 * math.sin(w), -5, 0)),
            "Tail.3": dict(turn=(-14, 0, -16 + 4 * math.sin(w))),
            "Tail.4": dict(turn=(-30, 0, -4 + 7 * math.sin(w))),
        }))

    def retrieve(self, f):
        """Idle to hold: out of the pouch, up with a swing of the pointer, one section after the other."""
        a, b, c = ease(f / 20), ease((f - 17) / 19), ease((f - 34) / 22)
        state = poses.blend(poses.blend(poses.blend(self.relaxed, self.out, a), self.up, b), self.hold, c)
        return swung(state, min(1, max(0, (f - 18) / 26)), 0.75 * ease((f - 36) / 22))

    def store(self, f):
        """Hold to idle."""
        return self.retrieve(RETRIEVE * (1 - f / STORE))

    def holding(self, f):
        w = 2 * math.pi * f / HOLD_LOOP
        at, _, _ = poses.HOLDING["HandLead.L"]["place"]
        swayed = poses.wand((at[0], at[1], at[2] + 0.03 * math.sin(w)), (-0.12 - 0.05 * math.sin(w), -0.50 - 0.06 * math.sin(w), 0.86), PALM)
        return poses.resolved(self.rig, merged(poses.HOLDING, {"HandLead.L": swayed, "Head": dict(turn=(4 + 1.5 * math.sin(w), 7, -8 - 3 * math.sin(w))), "Tail.4": dict(turn=(-30, 0, -4 + 7 * math.sin(w)))}))

    def pointing(self, f):
        """Hold to point, with a small tap at the end."""
        k = ease(f / (POINT - 6))
        tap = 0.05 * math.sin(math.pi * min(1, max(0, (f - POINT + 6) / 6)))
        state = poses.blend(self.hold, self.point, k + 0.03 * math.sin(math.pi * k))
        move, turn, props = state["HandLead.L"]
        state["HandLead.L"] = move + Vector((0, tap, 0)), turn, props
        return state

    def lowering(self, f):
        """Point to hold."""
        return poses.blend(self.point, self.hold, ease(f / LOWER))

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


def story(rig):
    """(frame, state) of the demonstration, and for every part its first frame."""
    c = Clips(rig)
    parts = (("stored", c.idle, 24), ("retrieve", c.retrieve, RETRIEVE), ("hold", c.holding, HOLD_LOOP), ("point", c.pointing, POINT + 14), ("draw", c.drawing, DRAW + 10), ("lower", c.lowering, LOWER), ("store", c.store, STORE), ("stored again", c.idle, 24))
    lengths = dict(point=POINT, draw=DRAW)
    out, marks, frame = [], [], 1
    for name, clip, n in parts:
        marks.append((name, frame))
        for f in range(n):
            state = clip(min(f, lengths.get(name, n)))
            if name == "stored":
                state = poses.blend(state, c.relaxed, ease((f - 12) / 12))
            out.append((frame, state))
            frame += 1
    return out, marks
