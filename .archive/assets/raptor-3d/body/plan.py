"""Where everything sits: joints, the curve of the spine and the frames of every segment, in the neutral stance.

Units are those of the head file (1 unit = 100 drawn mm). Velo looks along -x, z is up, y > 0 is Velo's right.
"""
import numpy as np
from scipy.interpolate import CubicSpline

HEAD_AT, HEAD_SIZE = np.array([-1.42, 0.0, 7.22]), 0.963
NECK, DORSAL, TAIL = 10, 13, 32
SPINE = [(0.52, 3.46), (0.40, 3.70), (0.33, 4.0), (0.33, 4.5), (0.34, 5.0), (0.29, 5.5), (0.15, 5.98), (0.17, 6.29), (0.30, 6.58), (0.445, 6.83), (0.46, 7.01), (0.345, 7.12)]
HEAD_JOINT = np.array([0.365, 0.0, 7.385])
TAIL_LINE = [(0.52, 3.46), (0.70, 3.24), (1.08, 2.93), (1.60, 2.74), (2.24, 2.73), (2.94, 2.88), (3.64, 3.06), (4.34, 3.12), (5.04, 3.00), (5.68, 2.68)]
TAIL_JOINTS = (1, 7, 13, 19, 26)
SACRUM_TOP, NECK_BASE = (0.33, 4.0), (0.15, 5.98)

LEG = dict(hip=(0.06, 0.36, 3.34), knee=(-0.24, 0.60, 2.40), ankle=(0.14, 0.62, 1.40), ball=(-0.10, 0.62, 0.36))
ARM = dict(shoulder=(0.02, 0.924, 5.64), elbow=(0.10, 1.514, 4.78), wrist=(-0.10, 2.004, 4.04))
BROADER = ARM["shoulder"][1] - 0.66
HAND_AIM = (-0.16, 0.24, -1.0)
PALM = (0.60, -0.80, 0.0)
FRONT = (-1.0, 0.0, 0.0)

# starts at the knuckle, lengths of the free bones (claw last), spread and rest curl in degrees, thickness;
# `at` is the knuckle in the hand's own axes, `face` turns the side to which a digit closes: the thumb closes towards the fingers
FINGERS = {
    "I": dict(at=(0.132, 0.430, 0.0), bones=(0.320, 0.230, 0.240), spread=9, curl=(6, 14, 14), r=0.064, face=0),
    "II": dict(at=(0.0, 0.465, -0.012), bones=(0.345, 0.245, 0.245), spread=0, curl=(8, 14, 14), r=0.066, face=0),
    "III": dict(at=(-0.128, 0.415, -0.004), bones=(0.295, 0.210, 0.230), spread=-10, curl=(10, 14, 14), r=0.060, face=0),
    "T": dict(at=(0.128, 0.165, 0.040), bones=(0.245, 0.215, 0.215), spread=50, curl=(10, 14, 12), r=0.064, face=58),
}
TOES = {
    "II": dict(ball=(-0.13, 0.62, 0.42), bones=(0.21, 0.19, 0.50), turn=-10, slope=(34, 78, 60), r=0.090),
    "III": dict(ball=(-0.17, 0.62, 0.33), bones=(0.28, 0.23, 0.19, 0.42), turn=0, slope=(-38, -14, 0, 14), r=0.118),
    "IV": dict(ball=(-0.12, 0.785, 0.33), bones=(0.22, 0.18, 0.15, 0.13, 0.38), turn=26, slope=(-42, -20, -4, 0, 12), r=0.104),
}


def unit(v):
    v = np.asarray(v, float)
    return v / np.linalg.norm(v)


class Frame:
    """Local axes of a segment: y runs along it, z to its front (or palm, or back of the animal), x is the hinge."""

    def __init__(self, at, to, front):
        self.at, self.to = np.asarray(at, float), np.asarray(to, float)
        self.length = float(np.linalg.norm(self.to - self.at))
        y = unit(self.to - self.at)
        z = np.asarray(front, float)
        z = unit(z - y * (z @ y))
        self.axes = np.stack([np.cross(y, z), y, z])

    def world(self, p):
        return np.asarray(p, float) @ self.axes + self.at

    def local(self, p):
        return (np.asarray(p, float) - self.at) @ self.axes.T


def curve(points, start=None, end=None, pieces=1):
    p = np.array(points, float)
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    fine = np.linspace(0, s[-1], 2000)
    q = CubicSpline(s, p)(fine)
    near = lambda a: int(np.argmin(np.hypot(*(q - np.array(a)).T)))
    q = q[near(start) if start else 0:(near(end) if end else len(q) - 1) + 1]
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]
    return q, s


def cut_evenly(points, start, end, pieces, taper=1.0):
    """Joints along a curve; with taper < 1 every piece is that much shorter than the one before."""
    q, s = curve(points, start, end)
    w = np.r_[0, np.cumsum(taper ** np.arange(pieces))]
    at = w / w[-1] * s[-1]
    x, z = (np.interp(at, s, q[:, i]) for i in (0, 1))
    return np.stack([x, np.zeros_like(x), z], 1)


def chain(points, back):
    """Frames whose z looks to the animal's back, given roughly by `back`."""
    out = []
    for a, b in zip(points[:-1], points[1:]):
        t = unit(b - a)
        across = np.array([t[2], 0, -t[0]])
        out.append(Frame(a, b, across * np.sign(across @ np.array(back))))
    return out


def turn(v, axis, degrees):
    a, k = np.radians(degrees), unit(axis)
    v = np.asarray(v, float)
    return v * np.cos(a) + np.cross(k, v) * np.sin(a) + k * (k @ v) * (1 - np.cos(a))


def frames():
    f = {}
    for i, g in enumerate(chain(cut_evenly(SPINE, SACRUM_TOP, NECK_BASE, DORSAL), (1, 0, 0)), 1):
        f[f"Dorsal.{i:02d}"] = g
    for i, g in enumerate(chain(cut_evenly(SPINE, NECK_BASE, None, NECK, 0.975), (1, 0, 0)), 1):
        f[f"Cervical.{i:02d}"] = g
    f["Sacrum"] = Frame((0.33, 0, 4.0), (0.52, 0, 3.46), (1, 0, 0))
    for i, g in enumerate(chain(cut_evenly(TAIL_LINE, None, None, TAIL, 0.968), (0.3, 0, 1)), 1):
        f[f"Caudal.{i:02d}"] = g
    f["Thigh"] = Frame(LEG["hip"], LEG["knee"], FRONT)
    f["Shin"] = Frame(LEG["knee"], LEG["ankle"], FRONT)
    f["Instep"] = Frame(LEG["ankle"], LEG["ball"], FRONT)
    f["UpperArm"] = Frame(ARM["shoulder"], ARM["elbow"], FRONT)
    f["Forearm"] = Frame(ARM["elbow"], ARM["wrist"], FRONT)
    aim = unit(HAND_AIM)
    f["Hand"] = hand = Frame(ARM["wrist"], np.array(ARM["wrist"]) + 0.42 * aim, PALM)
    for name, d in FINGERS.items():
        way = turn(hand.axes[1], hand.axes[2], -d["spread"])
        at = hand.world(d["at"])
        hinge = np.cross(way, turn(hand.axes[2], way, -d["face"]))
        for i, (size, bend) in enumerate(zip(d["bones"], d["curl"]), 1):
            way = turn(way, hinge, bend)
            f[f"Finger.{name}.{i}"] = Frame(at, at + size * way, np.cross(hinge, way))
            at = at + size * way
    for name, d in TOES.items():
        at, flat = np.array(d["ball"], float), turn(FRONT, (0, 0, 1), -d["turn"])
        hinge = np.cross(flat, (0, 0, 1))
        for i, (size, lift) in enumerate(zip(d["bones"], d["slope"]), 1):
            way = turn(flat, hinge, lift)
            f[f"Toe.{name}.{i}"] = Frame(at, at + size * way, np.cross(hinge, way))
            at = at + size * way
    return f
