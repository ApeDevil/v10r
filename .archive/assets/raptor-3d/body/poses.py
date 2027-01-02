"""Velo's poses and motion as plain numbers for the controls in rig.py.

Turns are degrees about the control's x, y, z. For the trunk +x leans back, +y turns to Velo's left, +z tilts to the left.
For the head +x looks up, +z turns left, +y tilts right. For arms and legs +x swings forwards.
A hand given as `place` is put where it says, with the arm following: position, direction of the hand, direction of the palm.
"""
import math
import bpy
from mathutils import Euler, Matrix, Vector
import pointer
from plan import unit

EASY = dict(curl_I=10, curl_II=14, curl_III=18, curl_T=6)
TAIL = {"Tail.1": dict(turn=(-4, 0, -16)), "Tail.2": dict(turn=(-4, 0, -22)), "Tail.3": dict(turn=(-10, 0, -18)), "Tail.4": dict(turn=(6, 0, -2)), "Tail.5": dict(turn=(26, 0, 16))}


def tail(lift, side):
    """The five stretches of the tail: +lift raises them, +side takes them to his right."""
    return {f"Tail.{k}": dict(turn=(a, 0, b)) for k, (a, b) in enumerate(zip(lift, side), 1)}


TAIL_OUT = tail((2, 4, 4, 2, 0), (-6, -6, -4, 0, 4))
TAIL_DROPPED = tail((-10, -12, -8, 4, 14), (-10, -14, -12, -4, 6))
TAIL_LIVELY = tail((12, 16, 18, 14, -10), (-12, -16, -12, -6, 0))
GRIP = dict(grip_I=1, grip_II=1, grip_III=1, grip_T=1)


def wand(at, way, palm, **more):
    """The left hand holding the pointer: wrist, direction of the pointer, direction of the palm."""
    a, u, n = math.radians(pointer.HOLD_ANGLE), Vector(unit(way)), Vector(palm)
    n = (n - u * n.dot(u)).normalized()
    return dict(ik=1, **GRIP, place=(at, tuple(math.cos(a) * u - math.sin(a) * n.cross(u)), tuple(n)), **more)


IN_POUCH = {s: ((-0.80, k * 0.69, 4.46), (-0.10, -k * 0.56, -0.80), (0.97, -k * 0.18, 0.05)) for s, k in (("R", 1), ("L", -1))}
IN_POCKET = dict(curl_I=40, curl_II=44, curl_III=48, curl_T=14, spread_T=-22)
STORED, HELD = dict(pocketed=1, extend=0), dict(pocketed=0, extend=1, light=1)

NEUTRAL = {}
STANCE = {
    "Hips": dict(move=(0, -0.20, -0.15), turn=(0, -5, 5)),
    "Foot.L": dict(move=(0.06, 0.12, 0), turn=(0, 0, 14)),
    "Foot.R": dict(move=(-0.34, -0.04, 0), turn=(0, 0, -22)),
    "Heel.R": dict(turn=(-29, 0, 0)),
    "KneeLead.R": dict(move=(0, 0.75, 0)),
    "KneeLead.L": dict(move=(0, -0.15, 0)),
    **TAIL,
}
RELAXED = {
    **STANCE,
    "Root": dict(Relaxed=1),
    "Body": dict(turn=(2, 5, -8)),
    "Neck": dict(turn=(-4, -5, 0)),
    "Head": dict(turn=(5, 9, -20), gape=0),
    "HandLead.R": dict(ik=1, **IN_POCKET, place=IN_POUCH["R"]),
    "HandLead.L": dict(ik=1, **IN_POCKET, place=IN_POUCH["L"]),
    "ElbowLead.R": dict(move=(0, 1.1, 0.1)),
    "ElbowLead.L": dict(move=(0, -1.1, 0.1)),
}
OPEN = {
    "Hips": dict(move=(-0.02, -0.04, -0.16), turn=(0, 3, 2)),
    "Foot.L": dict(move=(-0.20, -0.32, 0), turn=(0, 0, 24)),
    "Foot.R": dict(move=(0.10, 0.34, 0), turn=(0, 0, -26)),
    "Heel.R": dict(turn=(0, 0, 0)),
    "KneeLead.R": dict(move=(0, 0.75, 0)),
    "KneeLead.L": dict(move=(0, -0.60, 0)),
    **TAIL,
}
PALM_OVER = (0.35, 0.10, 0.93)
HOLDING_PALM = (-0.62, 0.72, 0.30)
HOLDING = {
    **RELAXED,
    **OPEN,
    "Root": dict(Hold=1),
    "Body": dict(turn=(5, 9, -3)),
    "Neck": dict(turn=(-1, 5, 0)),
    "Head": dict(turn=(9, -4, 16), gape=0),
    "HandLead.L": wand((-0.92, -1.52, 5.28), (-0.12, -0.50, 0.86), HOLDING_PALM),
    "ElbowLead.L": dict(move=(0, -0.6, -1.2)),
    "Pointer": {**HELD, "extend": 0.75},
}
POINTING = {
    **RELAXED,
    **OPEN,
    "Root": dict(Point=1),
    "Body": dict(turn=(-2, 14, -5)),
    "Neck": dict(turn=(-4, 6, 0)),
    "Head": dict(turn=(2, 4, 16), gape=0),
    "HandLead.L": wand((-1.02, -1.42, 5.02), (-0.60, -0.80, 0.06), PALM_OVER),
    "ElbowLead.L": dict(move=(0, -0.9, -0.8)),
    "Pointer": HELD,
}
EXPLAINING = {
    "Root": dict(Explaining=1),
    "Hips": dict(move=(0, -0.16, -0.08), turn=(0, 4, 4)),
    "Body": dict(turn=(4, -6, -6)),
    "Neck": dict(turn=(4, 6, 0)),
    "Head": dict(turn=(6, 9, 26), gape=24),
    "HandLead.R": dict(ik=1, place=((-0.66, 1.72, 5.72), (-0.34, 0.92, 0.08), (-0.36, -0.10, 0.92)), curl_I=-4, curl_II=2, curl_III=10, curl_T=-4, spread_I=8, spread_III=-6, spread_T=8),
    "HandLead.L": dict(ik=1, place=((-0.52, -1.20, 4.10), (-0.46, 0.34, -0.80), (0.50, 0.86, 0.06)), curl_I=6, curl_II=10, curl_III=14, curl_T=4, spread_I=6, spread_III=-4),
    "ElbowLead.R": dict(move=(0.2, 0.2, -1.6)),
    "ElbowLead.L": dict(move=(0.3, -1.6, 0.6)),
    "Foot.R": dict(move=(-0.40, 0.10, 0), turn=(0, 0, -24)),
    "Heel.R": dict(turn=(-18, 0, 0)),
    "Foot.L": dict(move=(0.05, 0.02, 0), turn=(0, 0, 16)),
    "KneeLead.R": dict(move=(0, 0.6, 0)),
    "KneeLead.L": dict(move=(0, -0.15, 0)),
    **TAIL,
}
PALM_UP = dict(curl_I=-4, curl_II=2, curl_III=8, curl_T=-4, spread_I=6, spread_III=-6, spread_T=6)
LOAD_AHEAD = 0.45
CARRYING = {
    **OPEN,
    "Root": dict(Carry=1),
    "Foot.L": dict(move=(-0.42, -0.52, 0), turn=(0, 0, 30)),
    "Foot.R": dict(move=(0.22, 0.50, 0), turn=(0, 0, -34)),
    "HandLead.R": dict(ik=1, place=((-1.28, 0.80, 3.92), (-0.88, -0.40, 0.10), (0.05, -0.05, 1.0)), curl_I=-21, curl_II=-21, curl_III=-18, curl_T=-18, spread_I=4, spread_III=-4),
    "HandLead.L": dict(ik=1, place=((-1.28, -0.80, 3.92), (-0.88, 0.40, 0.10), (0.05, 0.05, 1.0)), curl_I=-21, curl_II=-21, curl_III=-18, curl_T=-18, spread_I=4, spread_III=-4),
    "ElbowLead.R": dict(move=(0.2, 0.5, -0.4)),
    "ElbowLead.L": dict(move=(0.2, -0.5, -0.4)),
}
CARRYING_ALL = {
    **CARRYING,
    **TAIL_OUT,
    "Hips": dict(move=(-0.54, 0, -0.52), turn=(12, 0, 0)),
    "Body": dict(turn=(19, 0, 0)),
    "Neck": dict(turn=(-4, -20, 0)),
    "Head": dict(turn=(14, 4, -42), gape=16),
}
QUESTIONING = {
    **OPEN,
    **TAIL_DROPPED,
    "Root": dict(Question=1),
    "Hips": dict(move=(0, 0.04, -0.14), turn=(0, 0, -2)),
    "Body": dict(turn=(5, 3, 3)),
    "Neck": dict(turn=(-2, 4, 0)),
    "Head": dict(turn=(7, 15, 8), gape=3),
    "HandLead.R": dict(ik=1, place=((-0.78, 1.95, 5.20), (-0.42, 0.88, 0.20), (-0.30, -0.10, 0.95)), **PALM_UP),
    "HandLead.L": dict(ik=1, place=((-0.78, -1.95, 5.20), (-0.42, -0.88, 0.20), (-0.30, 0.10, 0.95)), **PALM_UP),
    "ElbowLead.R": dict(move=(0.2, 0.2, -1.4)),
    "ElbowLead.L": dict(move=(0.2, -0.2, -1.4)),
}
TOUCHING = {
    **OPEN,
    "Root": dict(Touch=1),
    "Body": dict(turn=(1, -3, 3)),
    "Neck": dict(turn=(-3, -3, 0)),
    "Head": dict(turn=(-3, 6, -8), gape=0),
    "HandLead.R": dict(ik=1, place=((-0.522, 1.365, 6.474), (0.554, -0.123, 0.821), (-0.621, -0.483, 0.603)), pinch=0.7, curl_II=26, curl_III=34),
    "HandLead.L": RELAXED["HandLead.L"],
    "ElbowLead.R": dict(move=(-0.3, 0.9, -1.2)),
    "ElbowLead.L": RELAXED["ElbowLead.L"],
}
LUNGING = {
    **TAIL_OUT,
    "Root": dict(Lunge=1),
    "Hips": dict(move=(-0.31, -0.46, -0.80), turn=(-7, 18, 7)),
    "Body": dict(turn=(-13, 16, 8)),
    "Neck": dict(turn=(4, 6, 0)),
    "Head": dict(turn=(14, 0, 12), gape=0),
    "Foot.L": dict(move=(-1.28, -1.17, 0), turn=(0, 0, 23)),
    "Foot.R": dict(move=(0.37, 0.11, 0), turn=(0, 0, -15)),
    "Heel.R": dict(turn=(-11, 0, 0)),
    "Heel.L": dict(turn=(-16, 0, 0)),
    "KneeLead.R": dict(move=(0, 0.08, 0)),
    "KneeLead.L": dict(move=(0, -0.63, 0)),
    "HandLead.R": dict(ik=1, place=((0.42, 2.05, 4.55), (0.00, 0.40, -0.90), (0.20, -0.85, -0.45)), curl_I=26, curl_II=30, curl_III=36, curl_T=12),
    "HandLead.L": wand((-1.30, -1.38, 5.34), (-0.80, -0.58, 0.36), (0.30, 0.10, 0.95)),
    "ElbowLead.R": dict(move=(0.6, 0.8, 0.2)),
    "ElbowLead.L": dict(move=(0, -0.9, -0.8)),
    "Pointer": HELD,
}
INSPECTING = {
    **OPEN,
    "Root": dict(Inspect=1),
    "Hips": dict(move=(0.10, 0.06, -0.26), turn=(-6, -8, -2)),
    "Body": dict(turn=(-14, -12, 2)),
    "Neck": dict(turn=(-8, -4, 0)),
    "Head": dict(turn=(-6, 6, -20), gape=0),
    "HandLead.R": dict(ik=1, place=((-1.30, 1.25, 4.80), (-0.90, 0.10, 0.10), (-0.05, -0.10, 1.0)), **PALM_UP),
    "HandLead.L": wand((-0.05, -1.85, 4.00), (-0.18, -0.42, -0.88), (0.10, 0.95, -0.25)),
    "ElbowLead.R": dict(move=(0.2, 0.6, -0.6)),
    "ElbowLead.L": dict(move=(0.4, -0.8, 0.4)),
    "Pointer": {**HELD, "extend": 0.55},
}
WINDING_UP = {
    **OPEN,
    "Root": dict(Hold=1),
    "Hips": dict(move=(0.14, 0.22, -0.30), turn=(2, -10, -4)),
    "Body": dict(turn=(7, -14, 6)),
    "Neck": dict(turn=(-2, 10, 0)),
    "Head": dict(turn=(2, 4, 26), gape=0),
    "HandLead.R": dict(ik=1, place=((-1.10, 1.25, 5.10), (-0.85, 0.10, 0.25), (-0.05, -0.10, 1.0)), **PALM_UP),
    "HandLead.L": wand((-1.45, -0.95, 5.40), (-0.60, 0.50, 0.62), PALM_OVER),
    "ElbowLead.R": dict(move=(0.6, 0.8, 0.2)),
    "ElbowLead.L": dict(move=(0.2, -1.0, -0.6)),
    "Pointer": {**HELD, "extend": 0.3},
}
STRIKING = {
    **WINDING_UP,
    "Root": dict(Flick=0.6, Hold=0.4),
    "Hips": dict(move=(-0.06, -0.12, -0.36), turn=(-2, 4, 2)),
    "Body": dict(turn=(-1, 4, 0)),
    "Neck": dict(turn=(0, 4, 0)),
    "Head": dict(turn=(4, 0, 4), gape=4),
    "HandLead.R": dict(ik=1, place=((-0.40, 1.95, 4.90), (-0.45, 0.85, 0.05), (-0.10, -0.20, 0.95)), **PALM_UP),
}
FLICKING = {
    **OPEN,
    "Root": dict(Flick=1),
    "Hips": dict(move=(-0.20, -0.40, -0.36), turn=(-2, 12, 6)),
    "Body": dict(turn=(-4, 20, -8)),
    "Neck": dict(turn=(0, 4, 0)),
    "Head": dict(turn=(8, 0, 18), gape=4),
    "HandLead.R": dict(ik=1, place=((0.40, 2.35, 4.85), (0.25, 0.92, -0.25), (-0.15, -0.30, -0.95)), curl_I=-6, curl_II=-2, curl_III=4, spread_I=10, spread_III=-10, spread_T=8),
    "HandLead.L": wand((-1.18, -2.10, 5.55), (-0.66, -0.74, 0.08), PALM_OVER),
    "ElbowLead.R": dict(move=(0.8, 0.6, 0.6)),
    "ElbowLead.L": dict(move=(0, -0.9, -0.8)),
    "Pointer": HELD,
}
PRESENTING = {
    **STANCE,
    "Root": dict(Present=1),
    "Body": dict(turn=(4, 10, -5)),
    "Neck": dict(turn=(-2, 6, 0)),
    "Head": dict(turn=(6, 6, 18), gape=6),
    "HandLead.R": RELAXED["HandLead.R"],
    "HandLead.L": dict(ik=1, place=((-0.98, -1.88, 5.40), (-0.52, -0.82, 0.22), (-0.25, 0.10, 0.96)), curl_I=2, curl_II=8, curl_III=16, curl_T=0, spread_I=5, spread_III=-5),
    "ElbowLead.R": RELAXED["ElbowLead.R"],
    "ElbowLead.L": dict(move=(0.2, -0.2, -1.4)),
}
RESOLVING = {
    "Root": dict(Resolve=1),
    "Hips": dict(move=(0.04, -0.45, -0.30), turn=(0, 13, 5)),
    "Body": dict(turn=(4, -3, -8)),
    "Neck": dict(turn=(-3, -3, 0)),
    "Head": dict(turn=(3, 8, -6), gape=0),
    "Foot.L": dict(move=(0.45, 0.31, 0), turn=(0, 0, 10)),
    "Foot.R": dict(move=(-0.96, -1.76, 0), turn=(0, 0, 14)),
    "Heel.R": dict(turn=(-15, 0, 0)),
    "KneeLead.R": dict(move=(-0.32, 0.24, 0)),
    "KneeLead.L": dict(move=(0, 0.23, 0)),
    **TAIL,
    "HandLead.R": {**TOUCHING["HandLead.R"], "place": ((-0.588, 1.266, 6.544), (0.625, -0.123, 0.769), (-0.572, -0.461, 0.665))},
    "HandLead.L": RELAXED["HandLead.L"],
    "ElbowLead.R": TOUCHING["ElbowLead.R"],
    "ElbowLead.L": RELAXED["ElbowLead.L"],
}
# the pointer stays with him, short and out of the way, while the right hand works
TUCKED = {**HELD, "extend": 0.25}
CALLING = {
    **OPEN,
    "Root": dict(Question=0.6),
    "Hips": dict(move=(-0.02, 0.16, -0.16), turn=(-2, -14, -4)),
    "Body": dict(turn=(-3, -16, -5)),
    "Neck": dict(turn=(-2, -10, 0)),
    "Head": dict(turn=(4, -5, -30), gape=2),
    "HandLead.R": dict(ik=1, place=((-1.00, 1.75, 5.22), (-0.62, 0.74, 0.22), (-0.12, -0.10, 0.98)), **PALM_UP),
    "HandLead.L": wand((-0.35, -1.80, 4.35), (-0.30, -0.45, -0.82), (0.10, 0.95, -0.25)),
    "ElbowLead.R": dict(move=(0.2, 0.3, -1.2)),
    "ElbowLead.L": dict(move=(0.4, -0.8, 0.4)),
    "Pointer": {**HELD, "extend": 0.4},
}
THROW_FEET = {
    "Foot.L": dict(move=(-0.55, -0.92, 0), turn=(0, 0, 58)),
    "Foot.R": dict(move=(0.22, 0.24, 0), turn=(0, 0, 8)),
    "KneeLead.L": dict(move=(0.35, -1.05, 0)),
    "KneeLead.R": dict(move=(0, -0.15, 0)),
}
LOADING = {
    **THROW_FEET,
    "Root": dict(Load=1),
    "Hips": dict(move=(0.12, 0.20, -0.48), turn=(3, 20, -7)),
    "Body": dict(turn=(4, -30, -9)),
    "Neck": dict(turn=(-3, 26, 0)),
    "Head": dict(turn=(4, 0, 52), gape=0),
    "HandLead.R": dict(ik=1, place=((0.10, 2.30, 5.74), (0.30, 0.94, 0.10), (-0.10, -0.12, 0.98)), **PALM_UP),
    "HandLead.L": wand((-1.42, -1.05, 4.92), (-0.30, -0.80, 0.52), (-0.35, 0.60, 0.72)),
    "ElbowLead.R": dict(move=(0.6, 0.5, -0.4)),
    "ElbowLead.L": dict(move=(0, -0.9, -0.8)),
    "Pointer": TUCKED,
    **{f"Tail.{k}": dict(turn=((-4, -6, -8, -6, 4)[k - 1], 0, (14, 16, 16, 14, 10)[k - 1])) for k in range(1, 6)},
}
THROWING = {
    **THROW_FEET,
    "Root": dict(Throw=1),
    "Foot.R": dict(move=(-0.06, -0.06, 0), turn=(0, 0, 30)),
    "Hips": dict(move=(-0.14, -0.40, -0.76), turn=(-6, 32, 2)),
    "Body": dict(turn=(-14, 44, 6)),
    "Neck": dict(turn=(6, 4, 0)),
    "Head": dict(turn=(12, 0, 6), gape=9),
    "HandLead.R": dict(ik=1, place=((-1.72, 0.58, 5.86), (-0.96, -0.12, 0.24), (-0.25, 0.10, -0.96)), curl_I=-6, curl_II=-4, curl_III=0, curl_T=-4, spread_I=8, spread_III=-8, spread_T=8),
    "HandLead.L": wand((0.62, -1.95, 4.62), (0.55, -0.62, -0.56), (0.70, 0.50, 0.20)),
    "ElbowLead.R": dict(move=(0.2, 0.6, -0.2)),
    "ElbowLead.L": dict(move=(0.8, -0.8, 0.4)),
    "Heel.R": dict(turn=(-44, 0, 0)),
    "Heel.L": dict(turn=(-14, 0, 0)),
    "Pointer": TUCKED,
    **{f"Tail.{k}": dict(turn=((6, 5, 3, 2, 4)[k - 1], 0, (18, 14, 8, 2, -4)[k - 1])) for k in range(1, 6)},
}
FOLLOWING = {
    **THROWING,
    "Hips": dict(move=(-0.16, -0.44, -0.82), turn=(-8, 36, 2)),
    "Body": dict(turn=(-18, 51, 9)),
    "Neck": dict(turn=(10, 0, 0)),
    "Head": dict(turn=(16, 0, -4), gape=5),
    "HandLead.R": dict(ik=1, place=((-1.52, -0.18, 5.02), (-0.66, -0.34, -0.67), (0.45, 0.10, -0.88)), curl_I=14, curl_II=18, curl_III=24, curl_T=6),
    **{f"Tail.{k}": dict(turn=((10, 12, 14, 14, 10)[k - 1], 0, (12, 6, -2, -8, -10)[k - 1])) for k in range(1, 6)},
}
PRESSING = {
    **OPEN,
    **TAIL_OUT,
    "Root": dict(Throw=0.8),
    "Hips": dict(move=(-0.16, -0.26, -0.24), turn=(-4, 24, 3)),
    "Body": dict(turn=(-7, 22, 2)),
    "Neck": dict(turn=(0, 8, 0)),
    "Head": dict(turn=(2, -5, 14), gape=0),
    "Foot.L": dict(move=(-0.56, -0.48, 0), turn=(0, 0, 44)),
    "HandLead.R": dict(ik=1, place=((-1.40, 0.26, 5.52), (-0.98, -0.12, 0.10), (-0.12, 0.05, -0.99)), curl_I=-4, curl_II=46, curl_III=52, curl_T=26, spread_T=-20),
    "HandLead.L": wand((-0.55, -1.75, 4.50), (-0.40, -0.40, 0.82), HOLDING_PALM),
    "ElbowLead.R": dict(move=(0.2, 0.7, -0.6)),
    "ElbowLead.L": dict(move=(0, -0.6, -1.2)),
    "Pointer": {**HELD, "extend": 0.5},
}
FINGER_UP = dict(curl_I=-5, curl_II=50, curl_III=56, curl_T=28, spread_T=-16)
BALANCING = {
    **STANCE,
    "Root": dict(Balance=1),
    "Hips": dict(move=(0, -0.20, -0.12), turn=(0, -8, 3)),
    "Body": dict(turn=(2, -9, -6)),
    "Neck": dict(turn=(-3, -9, 0)),
    "Head": dict(turn=(11, 12, -20), gape=0),
    "HandLead.R": dict(ik=1, place=((-0.95, 2.10, 4.65), (-0.08, 0.14, 0.98), (-0.55, -0.83, 0.05)), **FINGER_UP),
    "HandLead.L": RELAXED["HandLead.L"],
    "ElbowLead.R": dict(move=(0.2, 0.5, -1.2)),
    "ElbowLead.L": RELAXED["ElbowLead.L"],
}
CONDUCTING_FROM = {
    **OPEN,
    "Root": dict(Hold=1),
    "Hips": dict(move=(-0.04, 0.24, -0.22), turn=(-1, -12, -3)),
    "Body": dict(turn=(1, -22, -3)),
    "Neck": dict(turn=(-2, -8, 0)),
    "Head": dict(turn=(6, 0, -16), gape=0),
    "HandLead.R": RELAXED["HandLead.R"],
    "HandLead.L": wand((-1.62, -0.52, 5.36), (-0.80, 0.42, 0.42), (0.30, 0.25, 0.92)),
    "ElbowLead.R": RELAXED["ElbowLead.R"],
    "ElbowLead.L": dict(move=(0, -0.9, -0.8)),
    "Pointer": HELD,
}
CONDUCTING_TO = {
    **CONDUCTING_FROM,
    "Root": dict(Point=1),
    "Hips": dict(move=(-0.06, -0.30, -0.20), turn=(-1, 14, 4)),
    "Body": dict(turn=(-2, 20, -2)),
    "Neck": dict(turn=(-2, 8, 0)),
    "Head": dict(turn=(7, 0, 24), gape=6),
    "HandLead.L": wand((-0.85, -2.10, 5.72), (-0.36, -0.88, 0.30), PALM_OVER),
}
CURIOUS = {
    **RELAXED,
    **TAIL_LIVELY,
    "Root": dict(Relaxed=1),
    "Hips": dict(move=(-0.16, -0.10, -0.20), turn=(-8, 4, 3)),
    "Body": dict(turn=(-13, 4, 4)),
    "Neck": dict(turn=(-7, 2, 0)),
    "Head": dict(turn=(17, 19, 4), gape=0),
}
PONDERING = {
    **STANCE,
    "Root": dict(Touch=0.7),
    "Body": dict(turn=(5, -4, 4)),
    "Neck": dict(turn=(-2, -4, 0)),
    "Head": dict(turn=(-6, -8, -10), gape=0),
    "HandLead.R": dict(ik=1, place=((-1.60, 0.85, 5.70), (-0.42, -0.40, 0.81), (0.62, -0.70, 0.00)), curl_I=10, curl_II=40, curl_III=48, curl_T=4),
    "HandLead.L": RELAXED["HandLead.L"],
    "ElbowLead.R": dict(move=(-0.4, 0.4, -1.6)),
    "ElbowLead.L": RELAXED["ElbowLead.L"],
}
DISCOVERING = {
    **STANCE,
    **TAIL_LIVELY,
    "Root": dict(Question=0.8),
    "Hips": dict(move=(-0.08, -0.06, -0.08), turn=(3, 0, 1)),
    "Body": dict(turn=(9, 2, 2)),
    "Neck": dict(turn=(-5, 2, 0)),
    "Head": dict(turn=(13, -6, 4), gape=24),
    "HandLead.R": dict(ik=1, place=((-1.10, 1.42, 5.72), (-0.25, 0.34, 0.90), (-0.80, -0.52, 0.00)), curl_I=-6, curl_II=-6, curl_III=-4, curl_T=-4, spread_I=10, spread_III=-10, spread_T=10),
    "HandLead.L": dict(ik=1, place=((-1.05, -1.50, 5.48), (-0.28, -0.42, 0.86), (-0.80, 0.52, 0.00)), curl_I=-6, curl_II=-4, curl_III=0, curl_T=-4, spread_I=10, spread_III=-10, spread_T=10),
    "ElbowLead.R": dict(move=(0.2, 0.2, -1.4)),
    "ElbowLead.L": dict(move=(0.2, -0.2, -1.4)),
}
SATISFIED = {
    **RELAXED,
    **TAIL_LIVELY,
    "Hips": dict(move=(0.05, -0.26, -0.13), turn=(3, -4, 6)),
    "Body": dict(turn=(10, 4, -9)),
    "Neck": dict(turn=(-7, -3, 0)),
    "Head": dict(turn=(15, 13, -12), gape=2),
}
STRIDE, STAND = 1.20, 0.58


def step(phase):
    """One foot of the walk. Phase 0: heel comes down in front; the foot stands for STAND of the cycle and then swings."""
    t = phase % 1
    if t < STAND:
        k = t / STAND
        roll = max(0, (k - 0.55) / 0.45)
        return -STRIDE / 2 + STRIDE * k, 0.0, 0.0, -8 + 22 * roll ** 1.4 + 4 * k, 0.0
    k = (t - STAND) / (1 - STAND)
    e = k * k * (3 - 2 * k)
    lift = math.sin(math.pi * k)
    return STRIDE / 2 - STRIDE * e, 0.24 * lift, 4 * math.sin(math.pi * k) * (1 - 0.7 * k), 18 * (1 - e) - 8 * e - 13 * lift, -20 * lift


def walking(phase):
    """The walk at a phase between 0 and 1; one cycle is two steps. Phase 0: the left foot lands in front."""
    w = 2 * math.pi * phase
    near = [max(0.0, 1 - abs((phase * 4 - k + 2) % 4 - 2)) for k in range(4)]
    out = {
        "Root": {f"Walk.{k}": v for k, v in enumerate(near)},
        "Hips": dict(move=(0.02, 0.05 * -math.sin(w), -0.23 + 0.03 * math.cos(2 * w + 0.6)), turn=(-3, -7 * math.cos(w), 2.0 * math.sin(w))),
        "Body": dict(turn=(-6, 12 * math.cos(w), -3 * math.sin(w))),
        "Neck": dict(turn=(-7 + 1.5 * math.cos(2 * w), -5 * math.cos(w), 0)),
        "Head": dict(turn=(8 - 1.5 * math.cos(2 * w), 0, -2 * math.cos(w)), gape=0),
        **{f"Tail.{k}": dict(turn=((-4, -2, 0, 3, 8)[k - 1] + (1.6 + 0.5 * k) * math.cos(2 * w - 0.7 * k), 0, (5 + 1.2 * k) * math.sin(w - 0.75 * k + 0.35))) for k in range(1, 6)},
    }
    for side, s, at in (("L", -1, phase), ("R", 1, phase + 0.5)):
        x, z, pitch, heel, toes = step(at)
        out[f"Foot.{side}"] = dict(move=(x - 0.02, -s * 0.16, z), turn=(-pitch, 0, 0), toes=toes)
        out[f"Heel.{side}"] = dict(turn=(-heel, 0, 0))
        swing = -math.cos(2 * math.pi * at)
        out[f"UpperArm.{side}"] = dict(turn=(4 + 30 * swing, 0, s * 13))
        out[f"Forearm.{side}"] = dict(turn=(24 + 14 * swing, 0, 0))
        out[f"Hand.{side}"] = dict(turn=(0, 0, 0))
        out[f"HandLead.{side}"] = dict(ik=0, **EASY)
        out[f"Drawstring.{side}"] = dict(turn=(-6 + 3 * math.cos(2 * w - 1), 0, 0))
    return out


POSES = {"neutral": NEUTRAL, "relaxed": RELAXED, "holding": HOLDING, "pointing": POINTING, "walking": walking(0.02), "explaining": EXPLAINING, "carry": CARRYING, "question": QUESTIONING, "touch": TOUCHING, "lunge": LUNGING, "inspect": INSPECTING, "windup": WINDING_UP, "flick": FLICKING, "present": PRESENTING, "resolve": RESOLVING,
         "call": CALLING, "load": LOADING, "throw": THROWING, "follow": FOLLOWING, "press": PRESSING, "balance": BALANCING, "conduct_from": CONDUCTING_FROM, "conduct_to": CONDUCTING_TO,
         "curious": CURIOUS, "ponder": PONDERING, "discover": DISCOVERING, "satisfied": SATISFIED}
SHAPES = {"Relaxed": RELAXED, "Hold": HOLDING, "Point": POINTING, "Explaining": EXPLAINING, **{f"Walk.{k}": walking(k / 4) for k in range(4)},
          "Carry": CARRYING_ALL, "Question": QUESTIONING, "Touch": TOUCHING, "Lunge": LUNGING, "Inspect": INSPECTING, "Flick": FLICKING, "Present": PRESENTING, "Resolve": RESOLVING,
          "Load": LOADING, "Throw": THROWING, "Balance": BALANCING}
IN_THE_POUCH = {"Relaxed": ("R", "L", "Pointer"), "Hold": ("R",), "Point": ("R",), "Neutral": ("Pointer",), "Explaining": ("Pointer",), **{f"Walk.{k}": ("Pointer",) for k in range(4)},
                "Carry": ("Pointer",), "Question": ("Pointer",), "Touch": ("L", "Pointer"), "Lunge": (), "Inspect": (), "Flick": (), "Present": ("R", "Pointer"), "Resolve": ("L", "Pointer"),
                "Load": (), "Throw": (), "Balance": ("L", "Pointer")}


def resolved(rig, pose):
    """Turns a pose into plain channel values: bone -> (location, rotation as quaternion, properties)."""
    out = {}
    for p in rig.pose.bones:
        spec = pose.get(p.name, STORED if p.name == "Pointer" else {})
        rest = p.bone.matrix_local.to_3x3()
        move, spin = Vector((0, 0, 0)), Euler([math.radians(a) for a in spec.get("turn", (0, 0, 0))], "XYZ").to_quaternion()
        if "move" in spec:
            move = rest.inverted() @ Vector(spec["move"])
        if "place" in spec:
            at, way, palm = spec["place"]
            y = Vector(unit(way))
            z = Vector(palm)
            z = (z - y * z.dot(y)).normalized()
            goal = Matrix((y.cross(z), y, z)).transposed()
            move, spin = rest.inverted() @ (Vector(at) - p.bone.head_local), (rest.inverted() @ goal).to_quaternion()
        props = {k: float(spec.get(k, 0.0)) for k in p.keys() if isinstance(p[k], float)}
        if move.length or abs(spin.angle) > 1e-6 or props or spec:
            out[p.name] = move, spin, props
    return out


def blend(a, b, t):
    """Between two resolved poses."""
    out = {}
    for n in set(a) | set(b):
        ma, qa, pa = a.get(n, (Vector((0, 0, 0)), Euler((0, 0, 0)).to_quaternion(), {}))
        mb, qb, pb = b.get(n, (Vector((0, 0, 0)), Euler((0, 0, 0)).to_quaternion(), {}))
        out[n] = ma.lerp(mb, t), qa.slerp(qb, t), {k: pa.get(k, 0) * (1 - t) + pb.get(k, 0) * t for k in set(pa) | set(pb)}
    return out


def apply(rig, state):
    for p in rig.pose.bones:
        if p.name not in state:
            if p.rotation_euler[:] != (0, 0, 0) and not p.name.startswith(("Finger", "Toe")):
                p.rotation_euler = (0, 0, 0)
            p.location = (0, 0, 0)
            continue
        move, spin, props = state[p.name]
        p.location = move
        p.rotation_euler = spin.to_euler("XYZ")
        for k, v in props.items():
            p[k] = v
    rig.update_tag()
    head = bpy.data.objects["Head"]
    head.update_tag()
    bpy.context.view_layer.update()


def key(rig, state, frame):
    """Writes a resolved pose into the timeline."""
    apply(rig, state)
    for p in rig.pose.bones:
        spec = state.get(p.name)
        if spec is None:
            continue
        p.keyframe_insert("location", frame=frame)
        p.keyframe_insert("rotation_euler", frame=frame)
        for k in spec[2]:
            p.keyframe_insert(f'["{k}"]', frame=frame)
