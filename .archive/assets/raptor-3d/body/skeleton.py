"""Models every bone of the body as a solid and saves even quad meshes: skeleton.py <folder>.

A joint is a rounded end on the first bone and a matching hollow, cut a little wider, in the second. So the bones can turn
without touching.
"""
import pathlib
import pickle
import sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from scipy.interpolate import PchipInterpolator
from skimage.measure import marching_cubes

sys.path[:0] = [str(pathlib.Path(__file__).parents[1])]
from plan import BROADER, DORSAL, FINGERS, NECK, TAIL, TOES, Frame, frames  # noqa: E402
from solid import cut, grain, join, meet  # noqa: E402

GAP = 0.014
F = frames()


class Q:
    """Sample points of one bone's grid, readable in any segment's axes."""

    def __init__(self, frame, lo, hi, step):
        ax = [np.arange(a, b + step, step) for a, b in zip(lo, hi)]
        self.shape, self.lo, self.step, self.frame = tuple(map(len, ax)), np.array(lo, float), step, frame
        self.p = np.stack(np.meshgrid(*ax, indexing="ij"), -1).astype(np.float32)

    def seen_from(self, frame):
        r = frame.axes @ self.frame.axes.T
        t = (self.frame.at - frame.at) @ frame.axes.T
        return self.p @ r.T.astype(np.float32) + t.astype(np.float32)


def ell(p, c, r):
    r = np.asarray(r, np.float32)
    k = np.linalg.norm((p - np.asarray(c, np.float32)) / r, axis=-1)
    return (k - 1) * np.where(k > 1e-6, np.linalg.norm(p - np.asarray(c, np.float32), axis=-1) / np.maximum(k, 1e-6), r.min())


def tube(p, pts, squash=(1, 1, 1), fine=6):
    """Strut through (x, y, z, radius) points; squash thins it along an axis."""
    P, k = np.array(pts, float), 1 / np.asarray(squash, float)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P[:, :3], axis=0), axis=1))]
    q = PchipInterpolator(s, P)(np.linspace(0, s[-1], (len(P) - 1) * fine + 1)) if len(P) > 2 else P
    out = np.full(p.shape[:-1], 9.0, np.float32)
    for a, b in zip(q[:-1], q[1:]):
        d = ((b - a)[:3] * k).astype(np.float32)
        rel = (p - a[:3].astype(np.float32)) * k.astype(np.float32)
        t = np.clip(rel @ d / max(float(d @ d), 1e-12), 0, 1)
        out = np.minimum(out, np.linalg.norm(rel - t[..., None] * d, axis=-1) - (a[3] + t * (b[3] - a[3])))
    return out


def roller(p, y, wide, r, waist=0.72, z=0.0, flat=0.85):
    """Paired knuckles around the hinge (local x): the same from every angle of the turn."""
    d = join(ell(p, (-wide, y, z), (r * flat, r, r)), ell(p, (wide, y, z), (r * flat, r, r)), r * 0.35)
    return join(d, tube(p, [(-wide, y, z, r * waist), (wide, y, z, r * waist)]), r * 0.3)


def knee(p):
    return roller(p, F["Thigh"].length, 0.115, 0.165)


def ankle(p):
    return roller(p, F["Shin"].length, 0.095, 0.135, 0.78)


def elbow(p):
    return roller(p, F["UpperArm"].length, 0.062, 0.095, 0.78)


def wrist(p):
    return ell(p, (0, F["Forearm"].length - 0.02, 0), (0.115, 0.085, 0.085))


def femur(q):
    p, n = q.p, F["Thigh"].length
    d = ell(p, (0, 0, 0), (0.125,) * 3)
    d = join(d, tube(p, [(0, 0, 0, 0.075), (0.13, 0.05, 0, 0.09)]), 0.04)
    d = join(d, ell(p, (0.17, 0.04, -0.01), (0.075, 0.13, 0.11)), 0.05)
    d = join(d, tube(p, [(0.14, 0.12, 0, 0.09), (0.07, n * 0.5, 0.035, 0.083), (0, n - 0.14, 0, 0.11)]), 0.05)
    d = join(d, ell(p, (0, n - 0.10, 0.04), (0.13, 0.13, 0.09)), 0.06)
    return join(d, knee(p), 0.04)


def tibia(q):
    p, n = q.p, F["Shin"].length
    d = ell(p, (-0.02, 0.17, 0), (0.205, 0.125, 0.165))
    d = join(d, tube(p, [(-0.02, 0.17, 0.10, 0.06), (-0.02, 0.36, 0.05, 0.045)]), 0.06)
    d = join(d, tube(p, [(-0.03, 0.2, 0, 0.125), (-0.035, n * 0.5, 0.01, 0.096), (0, n - 0.12, 0, 0.105)]), 0.05)
    d = join(d, ankle(p), 0.05)
    return cut(d, knee(q.seen_from(F["Thigh"])) - GAP, 0.012)


def fibula(q):
    p, n = q.p, F["Shin"].length
    d = tube(p, [(0.205, 0.15, -0.03, 0.085), (0.180, 0.32, -0.02, 0.066), (0.150, n * 0.62, 0.0, 0.056), (0.140, n - 0.17, 0, 0.066)])
    d = join(d, ell(p, (0.215, 0.13, -0.03), (0.075, 0.09, 0.10)), 0.03)
    d = cut(d, knee(q.seen_from(F["Thigh"])) - GAP, 0.012)
    return cut(d, tibia(q) - 0.006, 0.01)


def ball_of(name, p):
    d = TOES[name]
    at = F["Instep"].local(d["ball"])
    return roller(p - np.float32(at) + np.float32([0, 1, 0]), 1.0, d["r"] * 0.42, d["r"] * 1.12)


ROOTS = dict(II=(-0.085, 0.10, 0.0), III=(0.0, 0.07, 0.04), IV=(0.085, 0.10, 0.0))


def bent_shin(p, degrees=45):
    """End of the shin as it stands over the foot when the ankle closes in a step."""
    n, a = F["Shin"].length, np.radians(degrees)
    y, z = p[..., 1] - n, p[..., 2]
    turned = np.stack([p[..., 0], y * np.cos(a) - z * np.sin(a) + n, z * np.cos(a) + y * np.sin(a)], -1)
    return tube(turned, [(-0.02, n * 0.6, 0.01, 0.096), (0, n - 0.12, 0, 0.108)])


def metatarsal(name):
    def shape(q):
        p, d = q.p, TOES[name]
        end = F["Instep"].local(d["ball"])
        a = np.array(ROOTS[name])
        m = a * 0.45 + end * 0.55
        r = d["r"] * 0.84
        f = tube(p, [(*a, 0.10), (*(a * 0.8 + end * 0.2), r * 0.95), (*m, r * 0.82), (*(end - (0, 0.10, 0)), r * 1.0)])
        f = join(f, ell(p, a + (0, 0.02, 0), (0.095, 0.10, 0.12)), 0.04)
        f = join(f, ball_of(name, p), 0.04)
        f = cut(f, ankle(q.seen_from(F["Shin"])) - GAP, 0.012)
        f = cut(f, bent_shin(q.seen_from(F["Shin"])) - GAP, 0.02)
        for other in list(ROOTS)[:list(ROOTS).index(name)]:
            f = cut(f, metatarsal_core(other, p) - 0.007, 0.01)
        return f
    return shape


def metatarsal_core(name, p):
    d = TOES[name]
    end, a = F["Instep"].local(d["ball"]), np.array(ROOTS[name])
    m, r = a * 0.45 + end * 0.55, d["r"] * 0.84
    f = tube(p, [(*a, 0.10), (*(a * 0.8 + end * 0.2), r * 0.95), (*m, r * 0.82), (*(end - (0, 0.10, 0)), r * 1.0)])
    f = join(f, ell(p, a + (0, 0.02, 0), (0.095, 0.10, 0.12)), 0.04)
    return join(f, ball_of(name, p), 0.04)


def knuckle(p, n, r):
    return roller(p, n, r * 0.46, r * 0.90, 0.88)


def digit(kind, name, i, spec, socket):
    """One free bone of a finger or toe; the last one is the claw."""
    n, last = spec["bones"][i - 1], i == len(spec["bones"])
    r = spec["r"] * (1 - 0.07 * (i - 1))
    before = socket if i == 1 else lambda q: knuckle(q.seen_from(F[f"{kind}.{name}.{i - 1}"]), spec["bones"][i - 2], spec["r"] * (1 - 0.07 * (i - 2)))
    sickle = kind == "Toe" and name == "II"

    def hollowed(d, q):
        return cut(cut(d, before(q) - GAP * 0.8, 0.014), q.p[..., 1] - r * 0.30, 0.02)

    def bone(q):
        p = q.p
        d = tube(p, [(0, r * 0.75, 0, r * 0.98), (0, n * 0.5, r * 0.08, r * 0.76), (0, n - r * 0.4, 0, r * 0.84)])
        d = join(d, ell(p, (0, r * 0.75, 0), (r * 1.14, r * 0.62, r * 1.08)), r * 0.4)
        return hollowed(join(d, knuckle(p, n, r), r * 0.3), q)

    def claw(q):
        p, way = q.p, -1 if kind == "Toe" else 1
        bend = 2.35 if sickle else 1.05
        thick = r * (1.05 if sickle else 0.98 if kind == "Toe" else 0.90)
        t = np.linspace(0, 1, 12)
        a = bend * t
        arc = n * 1.12 / bend if not sickle else n * 1.25 / bend
        y, z = arc * np.sin(a) + r * 0.4, way * arc * (1 - np.cos(a))
        if not sickle:
            z = z - way * n * 0.12 * np.sin(np.pi * t * 0.8)
        d = tube(p, np.stack([0 * t, y, z, thick * (1 - t ** 1.9) ** 0.95 * 0.98 + 0.013 * t], 1), (0.78, 1, 1), 2)
        d = join(d, ell(p, (0, r * 0.55, 0), (r * 0.98, r * 0.62, r * 1.08)), r * 0.35)
        d = join(d, ell(p, (0, r * 0.95, way * r * 0.62), (r * 0.55, r * 0.55, r * 0.45)), r * 0.3)
        return hollowed(d, q)

    return claw if last else bone


def humerus(q):
    p, n = q.p, F["UpperArm"].length
    d = ell(p, (0, 0, 0), (0.115,) * 3)
    d = join(d, tube(p, [(0, 0.02, 0, 0.09), (0.0, 0.2, 0.02, 0.078), (0, n * 0.55, 0.0, 0.062), (0, n - 0.12, 0, 0.075)]), 0.05)
    d = join(d, tube(p, [(0.03, 0.12, 0.08, 0.035), (0.02, 0.30, 0.085, 0.035), (0.0, 0.44, 0.03, 0.03)], (0.7, 1, 1)), 0.04)
    d = join(d, ell(p, (0, n - 0.06, 0), (0.13, 0.08, 0.06)), 0.04)
    return join(d, elbow(p), 0.03)


def ulna(q):
    p, n = q.p, F["Forearm"].length
    d = tube(p, [(0.045, 0.10, -0.03, 0.075), (0.075, 0.3, -0.05, 0.052), (0.075, n * 0.6, -0.04, 0.044), (0.045, n - 0.16, -0.01, 0.055)])
    d = join(d, ell(p, (0.03, 0.0, -0.125), (0.055, 0.10, 0.05)), 0.05)
    d = join(d, wrist_half(p, 1), 0.03)
    return cut(d, elbow(q.seen_from(F["UpperArm"])) - GAP, 0.01)


def radius(q):
    p, n = q.p, F["Forearm"].length
    d = tube(p, [(-0.055, 0.13, 0.03, 0.066), (-0.065, 0.3, 0.05, 0.042), (-0.06, n * 0.6, 0.045, 0.038), (-0.045, n - 0.16, 0.01, 0.052)])
    d = join(d, wrist_half(p, -1), 0.03)
    return cut(cut(d, elbow(q.seen_from(F["UpperArm"])) - GAP, 0.01), ulna(q) - 0.007, 0.008)


def wrist_half(p, side):
    return meet(wrist(p), 0.012 - side * p[..., 0], 0.012)


def carpus(q):
    p = q.p
    d = join(ell(p, (0.0, 0.09, 0), (0.150, 0.095, 0.095)), ell(p, (-0.06, 0.12, 0.01), (0.075, 0.06, 0.07)), 0.03)
    return cut(d, wrist(q.seen_from(F["Forearm"])) - GAP, 0.01)


def finger_knuckle(name, p):
    d = FINGERS[name]
    f = F[f"Finger.{name}.1"]
    at, axis = F["Hand"].local(f.at), f.axes[0] @ F["Hand"].axes.T
    side = axis * d["r"] * 0.45
    r = d["r"] * 1.02
    return join(ell(p, at - side, (r,) * 3), ell(p, at + side, (r,) * 3), r * 0.3)


def palm_ray(name, p):
    """One of the hand bones that are grown together into the palm."""
    d = FINGERS[name]
    end, r = np.array(d["at"], float), d["r"]
    a = np.array([end[0] * 0.62, 0.17, 0.0])
    f = tube(p, [(*a, r * 0.98), (*(a * 0.5 + end * 0.5), r * 0.80), (*(end - (0, r * 0.6, 0)), r * 0.86)], (1, 1, 1.12))
    return join(f, finger_knuckle(name, p), r * 0.4)


def palm(q):
    p = q.p
    rays = {n: palm_ray(n, p) for n in ("I", "II", "III")}
    d = join(join(rays["I"], rays["II"], 0.05), rays["III"], 0.05)
    web = ell(p, (0.0, 0.285, -0.006), (0.150, 0.150, 0.046))
    d = join(d, web, 0.045)
    seam = np.minimum(np.abs(rays["I"] - rays["II"]), np.abs(rays["II"] - rays["III"]))
    d = d + 0.011 * np.exp(-((seam / 0.012) ** 2)) * np.clip((p[..., 1] - 0.16) / 0.06, 0, 1)
    root = np.array(FINGERS["T"]["at"], float)
    d = join(d, tube(p, [(0.035, 0.155, 0.0, 0.070), (*(root * 0.80 + np.array([0.0, 0.03, 0.0])), 0.062)]), 0.04)
    d = join(d, finger_knuckle("T", p), 0.024)
    return cut(d, carpus(q) - 0.008, 0.008)


def vertebra(p, n, r, spine, wing, rib, hook=0.55, below=0.0, shield=0.0):
    """y runs along the column, z towards the back. Tips of all processes point to the tail end of the column."""
    y = p[..., 1] - n / 2
    ring = np.hypot(p[..., 0], p[..., 2])
    body = ring - r * (0.80 + 0.20 * np.minimum(np.abs(y) / (n / 2), 1) ** 2)
    d = meet(body, np.abs(y) - n / 2 + 0.004, 0.02)
    d = join(d, ell(p, (0, n, 0), (r * 0.80, r * 0.34, r * 0.80)), 0.02)
    d = join(d, ell(p, (0, 0.02, 0), (r * 0.98, r * 0.42, r * 0.98)), 0.015)
    d = join(d, ell(p, (0, n * 0.55, r * 1.12), (r * 0.62, n * 0.44, r * 0.62)), r * 0.3)
    if spine:
        d = join(d, tube(p, [(0, n * 0.62, r * 1.3, r * 0.42), (0, n * 0.40, r * 1.2 + spine * 0.6, r * 0.34), (0, n * 0.5 - hook * n, r * 1.2 + spine, r * 0.20)],
                         (1.0 + shield, 1, 1)), r * 0.35)
    for s in (-1, 1):
        if wing:
            d = join(d, tube(p, [(0, n * 0.6, r * 0.95, r * 0.40), (s * wing * 0.6, n * 0.42, r * 1.05, r * 0.34), (s * wing, n * 0.42 - hook * n, r * 0.92, r * 0.17)]), r * 0.32)
        if rib:
            d = join(d, tube(p, [(s * r * 0.6, n * 0.7, 0, r * 0.32), (s * rib * 0.85, n * 0.5, -r * 0.1, r * 0.26), (s * rib, n * 0.5 - hook * n * 1.2, -r * 0.25, r * 0.14)]), r * 0.28)
    if below:
        d = join(d, tube(p, [(0, n * 0.5, -r * 0.8, r * 0.36), (0, n * 0.25, -r - below * 0.6, r * 0.28), (0, n * 0.5 - hook * n, -r - below, r * 0.15)]), r * 0.3)
    return d


def column(kind, i, p):
    """Every vertebra's own measures; caudals run away from the hips, so their tips point along +y."""
    n = F[f"{kind}.{i:02d}"].length
    if kind == "Cervical":
        t = (i - 1) / (NECK - 1)
        if i == NECK:
            return vertebra(p, n, 0.125, 0.06, 0.17, 0, 0.30, shield=0.5)
        return vertebra(p, n, 0.150 - 0.022 * t, 0.175 + 0.045 * np.sin(np.pi * t), 0.235, 0.215 - 0.02 * t, 0.72, shield=0.45)
    if kind == "Dorsal":
        return vertebra(p, n, 0.135 - 0.0015 * i, 0.11, 0.20, 0, 0.25, shield=-0.45)
    t = (i - 1) / (TAIL - 1)
    q = p * np.float32([1, -1, 1]) + np.float32([0, n, 0])
    r = 0.156 * (1 - t) ** 1.12 + 0.012
    fade = (1 - t) ** 0.95
    d = vertebra(q, n, r, (0.125 if i > 2 else 0.05) * fade, 0.19 * fade if i < 25 else 0, 0, 0.85, 0.085 * fade if i > 1 else 0, 0.2)
    if i == TAIL:
        d = tube(p, [(0, 0.01, 0, r * 1.0), (0, n * 0.6, 0, r * 0.62), (0, n * 1.25, 0.0, 0.004)])
    return d


def spinal(kind, i):
    def shape(q):
        d = column(kind, i, q.p)
        below = {"Cervical": ("Cervical", i - 1) if i > 1 else ("Dorsal", DORSAL), "Dorsal": ("Dorsal", i - 1), "Caudal": ("Caudal", i - 1)}[kind]
        if kind == "Dorsal" and i == 1 or kind == "Caudal" and i == 1:
            return cut(d, sacrum_at(q) - GAP, 0.01)
        return cut(d, column(*below, q.seen_from(F[f"{below[0]}.{below[1]:02d}"])) - GAP * (1.15 if kind == "Cervical" else 1), 0.01)
    return shape


def sacrum_at(q):
    p, n = q.seen_from(F["Sacrum"]), F["Sacrum"].length
    d = tube(p, [(0, 0.03, 0, 0.128), (0, n * 0.5, 0.0, 0.125), (0, n - 0.05, 0, 0.140)])
    d = join(d, tube(p, [(0, 0.06, 0.14, 0.05), (0, n * 0.5, 0.13, 0.05), (0, n - 0.08, 0.11, 0.045)], (0.7, 1, 1)), 0.09)
    for s in (-1, 1):
        for k in (0.14, 0.38, 0.62, 0.86):
            d = join(d, tube(p, [(0, n * k, 0.04, 0.05), (s * 0.255, n * k, 0.05, 0.05)]), 0.05)
    return d


def ilium(q):
    """Side plate with the hip socket. Pubis and ischium run back and down, short enough for the shorts."""
    w = q.p
    d = ell(w, (0.20, 0.285, 3.66), (0.40, 0.042, 0.27))
    d = join(d, tube(w, [(-0.12, 0.30, 3.74, 0.05), (0.18, 0.31, 3.90, 0.05), (0.45, 0.24, 3.66, 0.045)]), 0.07)
    d = join(d, ell(w, (0.07, 0.30, 3.36), (0.19, 0.075, 0.19)), 0.08)
    d = join(d, tube(w, [(0.06, 0.27, 3.26, 0.065), (0.20, 0.16, 3.08, 0.045), (0.30, 0.055, 2.98, 0.045)]), 0.05)
    d = join(d, tube(w, [(0.18, 0.28, 3.32, 0.06), (0.36, 0.19, 3.18, 0.042), (0.46, 0.085, 3.10, 0.035)]), 0.05)
    d = cut(d, ell(q.seen_from(F["Thigh"]), (0, 0, 0), (0.125 + GAP,) * 3), 0.01)
    d = cut(d, femur(Seen(q.seen_from(F["Thigh"]))) - GAP * 1.5, 0.01)
    return cut(d, sacrum_at(q) - 0.004, 0.02)


class Seen:
    def __init__(self, p):
        self.p = p


def scapula(q):
    w, b = q.p, BROADER
    d = tube(w, [(0.08, 0.60 + b, 5.64, 0.075), (0.24, 0.55 + b * 0.75, 5.50, 0.05), (0.38, 0.47 + b * 0.45, 5.16, 0.055), (0.42, 0.40 + b * 0.35, 4.78, 0.075)], (1, 0.55, 1))
    d = join(d, ell(w, (0.0, 0.56 + b, 5.64), (0.13, 0.10, 0.15)), 0.06)
    d = join(d, tube(w, [(-0.02, 0.54 + b, 5.60, 0.075), (-0.22, 0.42 + b * 0.7, 5.50, 0.075), (-0.36, 0.26 + b * 0.2, 5.36, 0.06)], (1, 0.7, 1)), 0.06)
    d = join(d, tube(w, [(0.04, 0.57 + b, 5.70, 0.045), (-0.06, 0.59 + b, 5.74, 0.04)]), 0.04)
    d = cut(d, ell(q.seen_from(F["UpperArm"]), (0, 0, 0), (0.115 + GAP,) * 3), 0.01)
    return cut(d, humerus(Seen(q.seen_from(F["UpperArm"]))) - GAP * 1.5, 0.01)


def furcula(q):
    p = q.p * np.float32([1, 1, 1])
    p = np.stack([p[..., 0], np.abs(p[..., 1]), p[..., 2]], -1)
    return tube(p, [(-0.40, 0.0, 5.44, 0.045), (-0.36, 0.10, 5.52, 0.040), (-0.24, 0.30 + BROADER * 0.5, 5.67, 0.034), (-0.13, 0.50 + BROADER * 0.95, 5.74, 0.030)])


def sternum(q):
    p = np.stack([q.p[..., 0], np.abs(q.p[..., 1]), q.p[..., 2]], -1)
    d = tube(p, [(-0.39, 0.075, 5.26, 0.06), (-0.455, 0.095, 5.0, 0.085), (-0.475, 0.075, 4.72, 0.06)], (0.42, 1, 1))
    return join(d, tube(p, [(-0.40, 0.0, 5.27, 0.04), (-0.47, 0.0, 5.0, 0.045), (-0.485, 0, 4.68, 0.03)], (0.7, 1, 1)), 0.05)


def rib_line(i):
    """i counts dorsal vertebrae from the hips up; ribs 5 to 12 reach the breastbone."""
    f = F[f"Dorsal.{i:02d}"]
    top = f.world((0.19, f.length * 0.45, 0.10))
    t = (i - 1) / (DORSAL - 1)
    wide = 0.375 + 0.225 * np.sin(np.pi * (0.12 + 0.72 * t)) - 0.10 * max(0, t - 0.8) / 0.2
    front = -0.43 + 0.06 * max(0, t - 0.5) * 2
    reach = 1.0 if i >= 5 else (0.40, 0.50, 0.62, 0.78)[i - 1]
    back = top[0]
    pts = []
    for a in np.linspace(0, reach, 9):
        ang = np.pi * (0.10 + 0.86 * a)
        x = (back + front) / 2 + (back - front) / 2 * np.cos(ang)
        y = max(wide * np.sin(ang) ** 0.75, 0.13)
        z = top[2] - 0.30 * np.sin(np.pi * 0.5 * a) + (0.10 * max(0, a - 0.72) / 0.28 if i >= 5 else 0)
        r = 0.040 - 0.010 * a
        pts.append((x, y, z, r))
    pts[0] = (*top, 0.045)
    return pts


def rib(i):
    def shape(q):
        w = q.p
        d = tube(w, rib_line(i), fine=4)
        f = F[f"Dorsal.{i:02d}"]
        d = cut(d, column("Dorsal", i, q.seen_from(f)) - 0.006, 0.008)
        return cut(d, sternum(q) - 0.008, 0.008)
    return shape


WORLD = Frame((0, 0, 0), (0, 1, 0), (0, 0, 1))


def parts():
    """name -> (frame, shape, half size around the segment, step, quads, both sides?)."""
    out = {}

    def add(name, frame, shape, lo, hi, step, quads, pair):
        out[name] = frame, shape, lo, hi, step, quads, pair

    def limb(name, seg, shape, w, quads, before=0.22, after=0.22, step=0.0105):
        add(name, F[seg], shape, (-w, -before, -w), (w, F[seg].length + after, w), step, quads, True)

    limb("Femur", "Thigh", femur, 0.34, 2600)
    limb("Tibia", "Shin", tibia, 0.32, 2600)
    limb("Fibula", "Shin", fibula, 0.34, 1300)
    limb("Humerus", "UpperArm", humerus, 0.25, 2000)
    limb("Ulna", "Forearm", ulna, 0.24, 1700, 0.25)
    limb("Radius", "Forearm", radius, 0.24, 1500)
    for n in TOES:
        limb(f"Metatarsal.{n}", "Instep", metatarsal(n), 0.36, 1800, after=0.25)
        spec = TOES[n]
        for i, size in enumerate(spec["bones"], 1):
            last = i == len(spec["bones"])
            w = 0.62 if last and n == "II" else 0.30 if last else 0.17
            add(f"Toe.{n}.{i}", F[f"Toe.{n}.{i}"], digit("Toe", n, i, spec, lambda q, n=n: ball_of(n, q.seen_from(F["Instep"]))),
                (-0.17, -0.18, -w), (0.17, size + 0.22, w), 0.0055 if last else 0.007, 2400 if last else 1100, True)
    add("Carpus", F["Hand"], carpus, (-0.2, -0.1, -0.15), (0.2, 0.25, 0.15), 0.006, 900, True)
    add("Palm", F["Hand"], palm, (-0.32, 0.02, -0.17), (0.32, 0.60, 0.18), 0.0055, 2600, True)
    for n in FINGERS:
        spec = FINGERS[n]
        for i, size in enumerate(spec["bones"], 1):
            last = i == len(spec["bones"])
            add(f"Finger.{n}.{i}", F[f"Finger.{n}.{i}"], digit("Finger", n, i, spec, lambda q, n=n: finger_knuckle(n, q.seen_from(F["Hand"]))),
                (-0.11, -0.12, -0.2 if last else -0.11), (0.11, size + 0.13, 0.28 if last else 0.11), 0.0036 if last else 0.0045, 2000 if last else 900, True)
    for kind, count, w, quads in (("Cervical", NECK, 0.50, 2400), ("Dorsal", DORSAL, 0.44, 1500), ("Caudal", TAIL, 0.46, 1700)):
        for i in range(1, count + 1):
            n = F[f"{kind}.{i:02d}"].length
            s = 1.0 if kind != "Caudal" else 0.30 + 0.70 * (1 - (i - 1) / TAIL)
            add(f"{kind}.{i:02d}", F[f"{kind}.{i:02d}"], spinal(kind, i), (-w * s, -0.24 * s, -w * s), (w * s, n + 0.24 * s, w * s),
                0.0095 * (0.45 + 0.55 * s) if kind == "Caudal" else 0.009, int(quads * (0.5 + 0.5 * s)), False)
    add("Sacrum", F["Sacrum"], sacrum_at, (-0.36, -0.2, -0.2), (0.36, 0.85, 0.36), 0.01, 2200, False)
    add("Ilium", WORLD, ilium, (-0.32, 0.0, 2.86), (0.72, 0.50, 4.08), 0.0105, 3000, True)
    add("Scapula", WORLD, scapula, (-0.5, 0.12, 4.6), (0.65, 0.78 + BROADER, 5.95), 0.0105, 2400, True)
    add("Furcula", WORLD, furcula, (-0.5, -0.6 - BROADER, 5.3), (0.0, 0.6 + BROADER, 5.95), 0.009, 1200, False)
    add("Sternum", WORLD, sternum, (-0.66, -0.26, 4.5), (-0.3, 0.26, 5.4), 0.008, 1400, False)
    for i in range(1, DORSAL + 1):
        p = np.array(rib_line(i))
        add(f"Rib.{i:02d}", WORLD, rib(i), p[:, :3].min(0) - 0.07, p[:, :3].max(0) + 0.07, 0.0095, 1100, True)
    return out


def biggest(v, f):
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    e = np.concatenate([f[:, :2], f[:, 1:]])
    label = connected_components(coo_matrix((np.ones(len(e)), e.T), shape=(len(v),) * 2), directed=False)[1]
    keep = label == np.bincount(label).argmax()
    index = np.cumsum(keep) - 1
    return v[keep], index[f[keep[f[:, 0]]]]


def carve(name):
    """The finished solid with a little hand-made unevenness, as raw triangles in local axes."""
    frame, shape, lo, hi, step, quads, pair = parts()[name]
    q = Q(frame, lo, hi, step)
    d = shape(q).astype(np.float32)
    seed = sum(map(ord, name)) * 7 + len(name)
    rough = min(1, step / 0.0105)
    d = d + rough * (0.0022 * grain(d.shape, 9 / rough, seed) + 0.0012 * grain(d.shape, 4 / rough, seed + 1))
    d = np.pad(d, 1, constant_values=1.0)
    v, f, _, _ = marching_cubes(d, 0, spacing=(step,) * 3)
    return biggest(v + q.lo - step, f)


def requad(name):
    import bpy
    v, f = carve(name)
    frame, *_, step, quads, pair = parts()[name]
    best = None
    for seed in (1, 2, 3):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        me = bpy.data.meshes.new(name)
        me.from_pydata((v * 100).tolist(), [], f.tolist())
        o = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(o)
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        me.remesh_voxel_size = step * 75
        bpy.ops.object.voxel_remesh()
        bpy.ops.object.quadriflow_remesh(mode="FACES", target_faces=quads, use_preserve_sharp=False, seed=seed)
        source = bpy.data.objects.new("source", bpy.data.meshes.new("source"))
        source.data.from_pydata((v * 100).tolist(), [], f.tolist())
        bpy.context.scene.collection.objects.link(source)
        w = o.modifiers.new("fit", "SHRINKWRAP")
        w.target, w.wrap_method = source, "NEAREST_SURFACEPOINT"
        bpy.ops.object.modifier_apply(modifier="fit")
        p = np.zeros(len(o.data.vertices) * 3, "f")
        o.data.vertices.foreach_get("co", p)
        p = p.reshape(-1, 3) / 100
        faces = [tuple(x.vertices) for x in o.data.polygons]
        from scipy.spatial import cKDTree
        lost = float(cKDTree(p).query(v)[0].max())
        if best is None or lost < best[0]:
            best = lost, p, faces
        if lost < 0.05:
            break
    return name, frame, *best, pair


if __name__ == "__main__":
    folder = pathlib.Path(sys.argv[1])
    only = sys.argv[2].split(",") if len(sys.argv) > 2 else None
    names = [n for n in parts() if only is None or any(n.startswith(k) for k in only)]
    store = folder / "bones.pkl"
    out = pickle.load(open(store, "rb")) if only and store.exists() else {}
    with ProcessPoolExecutor(4) as pool:
        for name, frame, lost, p, faces, pair in pool.map(requad, names):
            out[name] = dict(frame=frame, points=p, faces=faces, pair=pair)
            if lost > 0.06:
                print(f"{name}: farthest source point {lost:.3f}")
    pickle.dump(out, open(store, "wb"))
    print(len(out), "bones,", sum(len(b["faces"]) * (2 if b["pair"] else 1) for b in out.values()), "faces")
