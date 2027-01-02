"""Velo's body with designed bones: planes, crisp crests, collars at every joint and dark claws: bones.py <folder> [quality] [names].

Joints, lengths and the outer size come from the body's plan, so poses and clothes keep working. Every shape is new.
"""
import pathlib
import pickle
import sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np

HERE = pathlib.Path(__file__).parent
sys.path[:0] = [str(HERE.parent), str(HERE.parent / "body")]
import skeleton as old  # noqa: E402
from forms import blade, fin, most, polygon, prism, profile, rounded, surface  # noqa: E402
from plan import BROADER, DORSAL, FINGERS, NECK, TAIL, TOES  # noqa: E402
from skeleton import F, Q, ell, tube, wrist  # noqa: E402
from solid import cut, join  # noqa: E402

GAP = 0.019
CREASE = 0.016


def spool(p, y, half, r, z=0.0, track=0.80, dish=0.10):
    """A hinge turned on a lathe: two bevelled discs with a track between them, the same from every angle of the turn."""
    x = np.abs(p[..., 0]) / half
    out = profile({0.0: track, 0.12: track + 0.02, 0.36: 0.985, 0.50: 1.0, 0.78: 0.99, 0.94: 0.86, 1.0: 0.74})(x) * r
    ring = np.hypot(p[..., 1] - y, p[..., 2] - z)
    d = most([(ring - out) * 0.9, np.abs(p[..., 0]) - half], 0.05 * r)
    return cut(d, np.maximum(ring - 0.50 * r, half * (1 - dish) - np.abs(p[..., 0])), 0.05 * r) if dish else d


def knee(p):
    return spool(p, F["Thigh"].length, 0.215, 0.165)


def ankle(p):
    return spool(p, F["Shin"].length, 0.172, 0.135, track=0.84)


def elbow(p):
    return spool(p, F["UpperArm"].length, 0.126, 0.095, track=0.84)


def knuckle(p, n, r):
    return spool(p, n, r * 0.94, r * 0.91, track=0.84, dish=0)


def ball_of(name, p):
    d = TOES[name]
    at = F["Instep"].local(d["ball"])
    return spool(p - np.float32(at) + np.float32([0, 1, 0]), 1.0, d["r"] * 1.04, d["r"] * 1.10, track=0.86, dish=0)


def loft(p, n, radii, angles, cx=0.0, cz=0.0, k=0.014, wide=1.0):
    """A faceted shaft along y whose radius follows stations given as shares of the length."""
    s = p[..., 1] / n
    r = profile(radii)
    at = lambda c: profile(c)(s) if isinstance(c, dict) else c
    return prism((p[..., 0] - at(cx)) / wide, p[..., 2] - at(cz), s, [(a, lambda x, w=w: r(x) * w) for a, w in angles], k)


def span(p, a, b, k=0.02):
    return most([a - p[..., 1], p[..., 1] - b], k)


def carved(d, p, points, k=0.012):
    return cut(d, tube(p, points), k)


HEX = [(90, 1.0), (28, 1.0), (-32, 1.0), (-90, 0.95), (-148, 1.0), (152, 1.0)]
CREST = [(52, 0.98), (128, 0.98), (0, 0.95), (180, 0.95), (-60, 1.0), (-120, 1.0)]
OCT = [(a, 1.0) for a in range(0, 360, 45)]


def femur(q):
    p, n = q.p, F["Thigh"].length
    d = loft(p, n, {0.05: 0.10, 0.18: 0.108, 0.34: 0.094, 0.55: 0.080, 0.74: 0.094, 0.90: 0.136, 1.0: 0.14}, HEX, {0: 0.13, 0.25: 0.11, 0.6: 0.055, 1: 0.0}, {0: 0.02, 0.5: 0.035, 1: 0.0})
    d = most([d, span(p, -0.02, n - 0.02)], 0.03)
    d = join(d, most([ell(p, (0.17, 0.03, 0.0), (0.085, 0.14, 0.12)), p[..., 0] - 0.225], 0.02), 0.02)
    d = join(d, blade(p, [(0.02, 0.0, 0.0, 0.075), (0.10, 0.03, 0.01, 0.085), (0.15, 0.10, 0.02, 0.08)], (0, 0, 1), HEX), 0.02)
    d = join(d, ell(p, (0, 0, 0), (0.125,) * 3), 0.012)
    d = join(d, fin(p[..., 0] - 0.09, p[..., 1], p[..., 2], [(0.16, 0), (0.20, -0.115), (0.40, -0.125), (0.58, -0.02), (0.5, 0.02)], 0.026), 0.02)
    d = carved(d, p, [(0.05, n * 0.50, 0.125, 0.012), (0.012, n * 0.74, 0.155, 0.045), (0, n - 0.10, 0.215, 0.075)])
    d = carved(d, p, [(0.165, n * 0.36, 0.075, 0.018), (0.150, n * 0.60, 0.050, 0.040), (0.215, n - 0.14, 0.02, 0.050)])
    d = carved(d, p, [(0.0, n * 0.50, -0.055, 0.010), (0, n * 0.80, -0.14, 0.055), (0, n - 0.02, -0.215, 0.080)])
    return join(d, knee(p), CREASE)


def tibia(q):
    p, n = q.p, F["Shin"].length
    d = loft(p, n, {0.0: 0.185, 0.17: 0.175, 0.26: 0.125, 0.45: 0.092, 0.68: 0.080, 0.86: 0.108, 1.0: 0.115}, CREST, {0: -0.02, 0.6: -0.03, 1: 0}, {0: 0.0, 0.3: 0.01, 1: 0.0}, wide=1.06)
    d = most([d, span(p, 0.06, n - 0.02)], 0.022)
    d = join(d, fin(p[..., 0] + 0.02, p[..., 1], p[..., 2], [(0.10, 0), (0.12, 0.175), (0.20, 0.190), (0.34, 0.12), (0.56, 0.05), (0.5, 0)], 0.030), 0.02)
    d = carved(d, p, [(0.075, 0.20, 0.150, 0.030), (0.052, 0.40, 0.098, 0.030), (0.04, n * 0.62, 0.090, 0.010)])
    d = carved(d, p, [(-0.135, 0.20, 0.135, 0.036), (-0.115, 0.42, 0.080, 0.032), (-0.10, n * 0.64, 0.07, 0.010)])
    d = carved(d, p, [(0.0, n * 0.62, 0.085, 0.012), (0, n - 0.12, 0.150, 0.050)])
    d = join(d, ankle(p), CREASE)
    return cut(d, knee(q.seen_from(F["Thigh"])) - GAP, 0.008)


def fibula(q):
    p, n = q.p, F["Shin"].length
    d = blade(p, [(0.215, 0.10, -0.03, 0.085), (0.235, 0.24, -0.045, 0.080), (0.205, 0.46, -0.03, 0.054), (0.165, n * 0.66, 0.0, 0.040), (0.145, n - 0.15, 0, 0.062)], (1, 0, 0),
              [(0, 0.72), (180, 0.72), (60, 1.0), (-60, 1.0), (120, 1.0), (-120, 1.0)], 0.010)
    d = cut(d, knee(q.seen_from(F["Thigh"])) - GAP, 0.008)
    return cut(d, tibia(q) - 0.010, 0.006)


STRAP = [(90, 0.92), (30, 1.0), (150, 1.0), (-30, 1.0), (-150, 1.0), (-90, 0.92)]


def metatarsal_core(name, p):
    d = TOES[name]
    end, a = F["Instep"].local(d["ball"]), np.array(old.ROOTS[name])
    r = d["r"] * 0.88
    line = lambda t: a * (1 - t) + end * t
    f = blade(p, [(*line(-0.04), 0.112), (*line(0.10), 0.102), (*line(0.28), r * 0.80), (*line(0.55), r * 0.68), (*line(0.80), r * 0.86), (*(end - (0, 0.03, 0)), r * 1.10)], (0, 0, 1), [(0, 0.92), (60, 1), (-60, 1), (120, 1), (-120, 1), (180, 0.92)], 0.012)
    m, e = line(0.42) + (0, 0, r * 0.95), line(0.86) + (0, 0, r * 1.22)
    f = carved(f, p, [(*m, 0.008), (*e, r * 0.36)], 0.010)
    return join(f, ball_of(name, p), CREASE)


def metatarsal(name):
    def shape(q):
        p = q.p
        f = metatarsal_core(name, p)
        f = cut(f, ankle(q.seen_from(F["Shin"])) - GAP, 0.008)
        f = cut(f, old.bent_shin(q.seen_from(F["Shin"])) - GAP, 0.03)
        for other in list(old.ROOTS)[: list(old.ROOTS).index(name)]:
            f = cut(f, metatarsal_core(other, p) - 0.011, 0.008)
        return f
    return shape


def digit(kind, name, i, spec, socket):
    """A finger or toe bone: a waisted barrel with a collar at its foot. The last one is a cuff that holds a dark claw."""
    n, last = spec["bones"][i - 1], i == len(spec["bones"])
    r = spec["r"] * (1 - 0.07 * (i - 1))
    before = socket if i == 1 else lambda q: knuckle(q.seen_from(F[f"{kind}.{name}.{i - 1}"]), spec["bones"][i - 2], spec["r"] * (1 - 0.07 * (i - 2)))
    sickle = kind == "Toe" and name == "II"
    way = -1 if kind == "Toe" else 1

    def hollowed(d, q):
        return cut(cut(d, before(q) - GAP * 0.85, 0.008), q.p[..., 1] - r * 0.30, 0.010)

    def bone(q):
        p = q.p
        a = r / n
        barrel = {0.2 * a: 1.16 * r, 0.95 * a: 1.20 * r, 1.25 * a: 1.02 * r, 0.5 * (1 + 0.25 * a): 0.70 * r, 1 - 1.15 * a: 0.80 * r, 1 - 0.3 * a: 0.98 * r}
        d = loft(p, n, dict(sorted(barrel.items())) if a < 0.42 else {0.2 * a: 1.16 * r, 0.9 * a: 1.18 * r, 0.62: 0.80 * r, 1: 0.95 * r}, OCT, k=0.16 * r)
        d = most([d, span(p, r * 0.2, n)], 0.1 * r)
        d = join(d, knuckle(p, n, r), 0.12 * r)
        return hollowed(d, q)

    def claw(q):
        p = q.p
        bend, size = (2.35, 1.32) if sickle else (1.15, 1.14)
        thick = r * (0.94 if sickle else 0.84 if kind == "Toe" else 0.76)
        t = np.linspace(0, 1, 14)
        arc = n * size / bend
        y, z = arc * np.sin(bend * t) + r * 0.4, way * arc * (1 - np.cos(bend * t))
        if not sickle:
            z = z - way * n * 0.12 * np.sin(np.pi * t * 0.8)
        horn = blade(p, np.stack([0 * t, y, z, thick * (1 - t ** 1.7) ** 0.95 + 0.006], 1), (0, 0, -way), [(0, 0.98), (48, 0.80), (-48, 0.80), (112, 0.72), (-112, 0.72), (180, 1.05)], 0.16 * r, 2)
        end = r * (1.55 if sickle else 1.45)
        cuff = loft(p, n, dict([(0.2 * r / n, 1.12 * r), (0.9 * r / n, 1.18 * r), (1.2 * r / n, 1.04 * r), (end / n, 1.14 * r)]), OCT, k=0.16 * r)
        cuff = most([cuff, r * 0.2 - p[..., 1], p[..., 1] - end], 0.10 * r)
        cuff = cut(cuff, np.maximum(np.hypot(p[..., 0], p[..., 2]) - 1.02 * r, end - 0.16 * r - p[..., 1]), 0.06 * r)
        d = hollowed(np.minimum(cuff, horn), q)
        return d, (horn < cuff) & (p[..., 1] > end - 0.4 * r)

    return claw if last else bone


def humerus(q):
    p, n = q.p, F["UpperArm"].length
    d = loft(p, n, {0.0: 0.098, 0.12: 0.098, 0.30: 0.070, 0.55: 0.056, 0.76: 0.066, 0.92: 0.100, 1.0: 0.100}, HEX, 0.0, {0: 0, 0.3: 0.015, 1: 0}, k=0.012)
    d = most([d, span(p, -0.02, n - 0.02)], 0.02)
    d = join(d, ell(p, (0, 0, 0), (0.115,) * 3), 0.012)
    d = join(d, fin(p[..., 0] - 0.015, p[..., 1], p[..., 2], [(0.04, 0.0), (0.09, 0.118), (0.28, 0.128), (0.44, 0.05), (0.5, 0.0)], 0.024), 0.016)
    d = join(d, fin(p[..., 2], p[..., 1], p[..., 0], [(n - 0.30, 0), (n - 0.16, 0.112), (n - 0.05, 0.142), (n - 0.05, -0.142), (n - 0.16, -0.112), (n - 0.30, 0)], 0.045), 0.016)
    d = carved(d, p, [(0.0, n * 0.50, 0.078, 0.008), (0, n * 0.76, 0.092, 0.034), (0, n - 0.10, 0.130, 0.046)], 0.010)
    d = carved(d, p, [(0.0, n * 0.56, -0.072, 0.008), (0, n - 0.12, -0.120, 0.052)], 0.010)
    d = cut(d, most([0.046 - p[..., 2], n - 0.27 - p[..., 1] + 0.9 * (0.046 - p[..., 2])], 0.02), 0.02)
    return join(d, elbow(p), 0.012)


BENDS = (92, 104, 116)


def clear_of_the_bent_arm(d, p):
    """Takes from a forearm bone what the upper arm needs when the elbow is bent."""
    n = F["UpperArm"].length
    for a in np.radians(BENDS):
        turned = np.stack([p[..., 0], n + p[..., 1] * np.cos(a) - p[..., 2] * np.sin(a), p[..., 1] * np.sin(a) + p[..., 2] * np.cos(a)], -1).astype(np.float32)
        d = cut(d, humerus(old.Seen(turned)) - GAP * 0.8, 0.012)
    return d


FLAT = [(0, 0.82), (180, 0.82), (55, 1.0), (-55, 1.0), (125, 1.0), (-125, 1.0)]


def ulna(q):
    p, n = q.p, F["Forearm"].length
    d = blade(p, [(0.040, -0.06, -0.120, 0.052), (0.045, 0.08, -0.060, 0.088), (0.072, 0.28, -0.045, 0.054), (0.075, n * 0.60, -0.04, 0.043), (0.052, n - 0.13, -0.012, 0.060), (0.045, n - 0.05, 0, 0.066)], (1, 0, 0), FLAT, 0.010)
    d = carved(d, p, [(0.125, 0.12, -0.05, 0.022), (0.128, 0.34, -0.045, 0.020), (0.120, n * 0.62, -0.04, 0.006)], 0.008)
    d = join(d, old.wrist_half(p, 1), 0.014)
    return clear_of_the_bent_arm(cut(d, elbow(q.seen_from(F["UpperArm"])) - GAP, 0.007), p)


def radius(q):
    p, n = q.p, F["Forearm"].length
    d = blade(p, [(-0.050, 0.08, 0.02, 0.080), (-0.062, 0.18, 0.04, 0.060), (-0.068, 0.34, 0.05, 0.041), (-0.064, n * 0.6, 0.045, 0.038), (-0.050, n - 0.13, 0.010, 0.058), (-0.045, n - 0.05, 0, 0.064)], (-1, 0, 0), FLAT, 0.010)
    d = join(d, old.wrist_half(p, -1), 0.014)
    return clear_of_the_bent_arm(cut(cut(d, elbow(q.seen_from(F["UpperArm"])) - GAP, 0.007), ulna(q) - 0.011, 0.006), p)


def carpus(q):
    p = q.p
    d = most([np.abs(p[..., 0]) - 0.138 - 0.25 * (p[..., 1] - 0.09), np.abs(p[..., 2]) - 0.080, np.abs(p[..., 1] - 0.085) - 0.078,
              0.72 * np.abs(p[..., 0]) + 0.70 * np.abs(p[..., 2]) - 0.128], 0.016)
    d = cut(d, np.maximum(np.abs(p[..., 0] + 0.01) - 0.006, 0.05 - np.abs(p[..., 2])), 0.006)
    return cut(d, wrist(q.seen_from(F["Forearm"])) - GAP, 0.008)


def ray(name, p):
    """One hand bone, from the wrist to its knuckle."""
    d = FINGERS[name]
    end, r = np.array(d["at"], float), d["r"]
    a = np.array([end[0] * 0.66, 0.165, 0.0]) if name != "T" else np.array([0.050, 0.150, 0.0])
    line = lambda t: a * (1 - t) + end * t
    f = blade(p, [(*line(0.0), r * 1.10), (*line(0.16), r * 1.04), (*line(0.5), r * 0.74), (*line(0.82), r * 0.88), (*line(0.94), r * 1.0)], (0, 0, 1),
              [(0, 1.0), (52, 1.0), (-52, 1.0), (90, 1.05), (-90, 1.05), (128, 1), (-128, 1), (180, 1.0)], 0.010)
    return join(f, old.finger_knuckle(name, p), 0.010)


def palm(q):
    p = q.p
    d = None
    for name in ("II", "I", "III", "T"):
        one = ray(name, p)
        d = one if d is None else np.minimum(cut(d, one - 0.010, 0.006) if name == "T" else d, one if name == "T" else cut(one, d - 0.009, 0.006))
    web = ell(p, (0.0, 0.255, -0.004), (0.150, 0.115, 0.034))
    d = join(d, web, 0.006)
    return cut(d, carpus(q) - 0.012, 0.006)


COLLAR = {0.0: 1.02, 0.07: 1.06, 0.17: 1.0, 0.28: 0.84, 0.5: 0.78, 0.72: 0.84, 0.83: 1.0, 0.93: 1.06, 1.0: 1.02}


def vertebra(p, n, r, spine, wing, rib, hook, below, chevron, faces=OCT, plate=0.0):
    """y runs along the column, z towards the back. Fins sweep towards the tail end of the column."""
    x, z = p[..., 0], p[..., 2]
    y = p[..., 1] + chevron * np.abs(x) - chevron * r * 0.4
    s = y / n
    k = 0.10 * r + 0.002
    body = prism(x, z, s, [(a, lambda t, w=w: profile(COLLAR)(t) * r * w) for a, w in faces], k)
    d = most([body, np.abs(y - n / 2) - n / 2 + 0.008], k)
    d = join(d, ell(p, (0, n, 0), (r * 0.72, r * 0.30, r * 0.72)), 0.004)
    if plate:
        front = most([np.abs(x) - r * 0.80 + 0.35 * np.maximum(0, 0.4 * n - y), -z - r * (1.0 + plate) - 0.35 * (0.5 * n - y), z + r * 0.6, y - n * 0.93, n * 0.02 - y], k)
        d = join(d, front, 0.012)
    along = p[..., 1]
    d = join(d, most([np.abs(x) - r * 0.60, np.abs(along - n * 0.55) - n * 0.40, z - r * 1.42, r * 0.6 - z, 0.75 * np.abs(x) + 0.66 * z - r * 1.18], k), k)
    tip = n * (0.5 - hook)

    def hooked(across, out, reach, start, thick):
        return fin(across, along, out, [(n * 0.90, start), (n * 0.86, start + reach * 0.42), (n * 0.52, start + reach * 0.74), (tip, start + reach), (n * 0.16, start + reach * 0.52), (n * 0.10, start)], thick, edge=0.05 * r + 0.002, slope=0.5, k=0.05 * r + 0.001)
    if spine:
        d = join(d, hooked(x, z, spine + r * 0.6, r * 0.8, r * 0.26), 0.14 * r)
    if below:
        d = join(d, hooked(x, -z, below + r * 0.5, r * 0.6, r * 0.24), 0.14 * r)
    for side in (-1, 1):
        if wing:
            out = side * x
            d = join(d, hooked(z - r * 0.72 - 0.20 * (out - r), out, wing - r * 0.45, r * 0.45, r * 0.24), 0.14 * r)
        if rib:
            out = side * x
            d = join(d, hooked(z + r * 0.28 + 0.15 * (out - r), out, rib - r * 0.5, r * 0.5, r * 0.24), 0.14 * r)
    return d


BOX = [(90, 0.92), (-90, 0.92), (0, 1.0), (180, 1.0), (42, 1.10), (-42, 1.10), (138, 1.10), (-138, 1.10)]


def column(kind, i, p):
    n = F[f"{kind}.{i:02d}"].length
    if kind == "Cervical":
        t = (i - 1) / (NECK - 1)
        if i == NECK:
            return vertebra(p, n, 0.128, 0.05, 0.17, 0, 0.25, 0, 0.18)
        return vertebra(p, n, 0.148 - 0.020 * t, 0.165 + 0.045 * np.sin(np.pi * t), 0.235, 0.215 - 0.02 * t, 0.62, 0, 0.30, plate=0.10)
    if kind == "Dorsal":
        return vertebra(p, n, 0.138 - 0.0015 * i, 0.105, 0.205, 0, 0.25, 0, 0.0)
    t = (i - 1) / (TAIL - 1)
    q = p * np.float32([1, -1, 1]) + np.float32([0, n, 0])
    r, fade = 0.158 * (1 - t) ** 1.12 + 0.012, (1 - t) ** 0.95
    if i == TAIL:
        return prism(p[..., 0], p[..., 2], p[..., 1] / n, [(a, lambda s: r * 1.05 * np.clip(1.28 - s, 0, 1.1)) for a, _ in BOX], 0.004)
    return vertebra(q, n, r, (0.125 if i > 2 else 0.05) * fade, 0.19 * fade if i < 25 else 0, 0, 0.72, 0.090 * fade if i > 1 else 0, 0.25, BOX)


def spinal(kind, i):
    def shape(q):
        d = column(kind, i, q.p)
        below = {"Cervical": ("Cervical", i - 1) if i > 1 else ("Dorsal", DORSAL), "Dorsal": ("Dorsal", i - 1), "Caudal": ("Caudal", i - 1)}[kind]
        if kind in ("Dorsal", "Caudal") and i == 1:
            return cut(d, sacrum(q) - GAP, 0.008)
        frame = F[f"{below[0]}.{below[1]:02d}"]
        return cut(d, column(*below, q.seen_from(frame)) - (GAP if kind != "Caudal" else GAP * (1 - 0.6 * i / TAIL)), 0.006)
    return shape


def sacrum(q):
    p, n = q.seen_from(F["Sacrum"]), F["Sacrum"].length
    d = most([prism(p[..., 0], p[..., 2], p[..., 1] / n, [(a, lambda s: 0.128 + 0.012 * s) for a, _ in OCT], 0.014), span(p, 0.0, n + 0.02)], 0.014)
    d = join(d, fin(p[..., 0], p[..., 1], p[..., 2], [(0.02, 0), (0.03, 0.17), (n * 0.5, 0.20), (n - 0.04, 0.15), (n, 0)], 0.036), 0.02)
    for s in (-1, 1):
        for k in (0.14, 0.38, 0.62, 0.86):
            d = join(d, blade(p, [(0, n * k, 0.04, 0.052), (s * 0.14, n * k, 0.05, 0.038), (s * 0.262, n * k, 0.05, 0.056)], (0, 0, 1), HEX), 0.014)
    return d


def ilium(q):
    """A scooped shell with a raised rim, a ring around the hip and two blades running back and down."""
    w = q.p
    x, y, z = w[..., 0], w[..., 1], w[..., 2]
    skin = y - (0.292 + 0.085 * np.clip((z - 3.5) / 0.45, 0, 1) ** 1.6 - 0.10 * ((x - 0.16) / 0.42) ** 2)
    crest = [(-0.19, 3.50), (-0.225, 3.68), (-0.13, 3.83), (0.04, 3.93), (0.24, 3.95), (0.43, 3.86), (0.575, 3.70), (0.56, 3.58), (0.40, 3.52), (0.24, 3.36), (-0.06, 3.32)]
    edge = polygon(x, z, rounded(crest))
    shell = most([edge, np.abs(skin) - np.where(edge > -0.055, 0.036, 0.036 - 0.20 * np.clip(-0.055 - edge, 0, 0.085))], 0.010)
    keel = blade(w, [(0.10, 0.318, 3.44, 0.050), (0.14, 0.345, 3.66, 0.034), (0.17, 0.365, 3.90, 0.030)], (0, 1, 0), HEX)
    d = join(shell, keel, 0.022)
    d = join(d, most([np.hypot(x - 0.07, z - 3.36) - 0.195, np.abs(y - 0.295) - 0.080], 0.016), 0.020)
    d = join(d, blade(w, [(0.05, 0.285, 3.28, 0.070), (0.12, 0.215, 3.15, 0.046), (0.21, 0.125, 3.04, 0.042), (0.31, 0.055, 2.97, 0.062)], (0.7, 0, -0.7), FLAT), 0.020)
    d = join(d, blade(w, [(0.17, 0.285, 3.33, 0.066), (0.29, 0.225, 3.22, 0.040), (0.39, 0.140, 3.13, 0.038), (0.47, 0.075, 3.08, 0.050)], (0.7, 0, -0.7), FLAT), 0.020)
    d = cut(d, ell(q.seen_from(F["Thigh"]), (0, 0, 0), (0.125 + GAP,) * 3), 0.008)
    d = cut(d, femur(old.Seen(q.seen_from(F["Thigh"]))) - GAP * 1.3, 0.010)
    return cut(d, sacrum(q) - 0.006, 0.012)


def axes(origin, along, normal):
    along = np.array(along, float) / np.linalg.norm(along)
    normal = np.array(normal, float) - along * (np.array(normal, float) @ along)
    normal /= np.linalg.norm(normal)
    return np.array(origin, float), np.cross(normal, along), along, normal


def laid(w, frame):
    o, *e = frame
    rel = w - o.astype(np.float32)
    return [rel @ k.astype(np.float32) for k in e]


def scapula(q):
    w, b = q.p, BROADER
    top, low = np.array([0.10, 0.60 + b, 5.62]), np.array([0.43, 0.40 + b * 0.35, 4.76])
    u, v, off = laid(w, axes(top, low - top, (0.72, 0.62, 0.1)))
    n = np.linalg.norm(low - top)
    d = fin(off, u, v, [(-0.065, -0.06), (0.065, -0.06), (0.060, 0.24), (0.135, 0.56), (0.155, 0.80), (0.05, n + 0.02), (-0.09, n - 0.04), (-0.115, 0.66), (-0.055, 0.28)], 0.032, 0.010, 0.35)
    d = join(d, blade(w, [(0.10, 0.60 + b, 5.64, 0.062), (0.27, 0.54 + b * 0.75, 5.40, 0.040), (0.38, 0.475 + b * 0.5, 5.12, 0.026)], (0.72, 0.62, 0.1), HEX), 0.012)
    d = join(d, ell(w, (0.0, 0.56 + b, 5.64), (0.13, 0.10, 0.15)), 0.016)
    d = join(d, blade(w, [(-0.02, 0.55 + b, 5.61, 0.092), (-0.20, 0.43 + b * 0.7, 5.51, 0.070), (-0.36, 0.26 + b * 0.2, 5.36, 0.076)], (-0.5, 0.3, 0.8), [(0, 0.62), (180, 0.62), (58, 0.95), (-58, 0.95), (122, 0.95), (-122, 0.95)]), 0.014)
    u, v, off = laid(w, axes((0.05, 0.55 + b, 5.745), (-0.25, 0.9, 0.05), (0, 0.10, 1)))
    d = join(d, fin(off, u, v, [(-0.17, -0.16), (-0.13, 0.06), (-0.04, 0.12), (0.09, 0.08), (0.16, -0.08), (0.08, -0.20)], 0.030, 0.012, 0.35), 0.016)
    d = cut(d, ell(q.seen_from(F["UpperArm"]), (0, 0, 0), (0.115 + GAP,) * 3), 0.008)
    return cut(d, humerus(old.Seen(q.seen_from(F["UpperArm"]))) - GAP * 1.3, 0.008)


def furcula(q):
    p = np.stack([q.p[..., 0], np.abs(q.p[..., 1]), q.p[..., 2]], -1)
    b = BROADER
    return blade(p, [(-0.40, -0.01, 5.43, 0.050), (-0.365, 0.10, 5.52, 0.046), (-0.24, 0.30 + b * 0.5, 5.67, 0.036), (-0.13, 0.50 + b * 0.95, 5.74, 0.034)], (-0.8, 0, 0.6), FLAT)


def sternum(q):
    x, y, z = q.p[..., 0], np.abs(q.p[..., 1]), q.p[..., 2]
    middle = np.interp(z, [4.55, 4.72, 5.0, 5.26], [-0.480, -0.475, -0.455, -0.39]).astype(np.float32)
    d = fin(x - middle, y, z, [(-0.12, 5.34), (0.085, 5.34), (0.150, 5.24), (0.165, 5.06), (0.125, 4.82), (0.0, 4.545), (-0.12, 4.82)], 0.036, 0.012, 0.35)
    ridge_at = most([-(x - middle) - 0.062 + 0.75 * y, x - middle, np.abs(z - 4.95) - 0.36 + 0.5 * y], 0.008)
    return join(d, ridge_at, 0.010)


def rib_blade(i, w):
    pts = np.array(old.rib_line(i))
    share = np.linspace(0, 1, len(pts))
    if i < 5:
        pts[:, 3] = np.interp(share, [0, 0.12, 0.55, 1], [0.048, 0.040, 0.038, 0.012])
    else:
        pts[:, 3] = np.interp(share, [0, 0.12, 0.5, 0.86, 1], [0.048, 0.040, 0.042, 0.036, 0.042])
    middle = (pts[0, 0] + pts[:, 0].min()) / 2
    return blade(w, pts, lambda c: (c[0] - middle, c[1] * 0.9, 0.25), [(0, 0.62), (180, 0.50), (48, 0.90), (-48, 0.90), (90, 1.16), (-90, 1.16), (135, 0.95), (-135, 0.95)], 0.007, 4)


def rib(i):
    def shape(q):
        d = rib_blade(i, q.p)
        d = cut(d, column("Dorsal", i, q.seen_from(F[f"Dorsal.{i:02d}"])) - 0.009, 0.006)
        return cut(d, sternum(q) - 0.011, 0.006)
    return shape


SHAPES = {"Femur": femur, "Tibia": tibia, "Fibula": fibula, "Humerus": humerus, "Ulna": ulna, "Radius": radius, "Carpus": carpus, "Palm": palm, "Sacrum": sacrum,
          "Ilium": ilium, "Scapula": scapula, "Furcula": furcula, "Sternum": sternum}


def shape_of(name):
    kind, *rest = name.split(".")
    if kind in SHAPES:
        return SHAPES[kind]
    if kind == "Metatarsal":
        return metatarsal(rest[0])
    if kind == "Rib":
        return rib(int(rest[0]))
    if kind == "Toe":
        return digit(kind, rest[0], int(rest[1]), TOES[rest[0]], lambda q: ball_of(rest[0], q.seen_from(F["Instep"])))
    if kind == "Finger":
        return digit(kind, rest[0], int(rest[1]), FINGERS[rest[0]], lambda q: old.finger_knuckle(rest[0], q.seen_from(F["Hand"])))
    return spinal(kind, int(rest[0]))


ROOM = {"Ilium": 0.06, "Scapula": 0.08, "Sternum": 0.08, "Caudal": 0.09, "Femur": 0.02}


def carve(job):
    name, quality = job
    frame, _, lo, hi, step, _, pair = old.parts()[name]
    step = step * quality
    more = ROOM.get(name.split(".")[0], 0.02)
    lo, hi = np.array(lo, float) - more, np.array(hi, float) + more
    q = Q(frame, lo, hi, step)
    d = shape_of(name)(q)
    d, horn = d if isinstance(d, tuple) else (d, None)
    faces_of_box = min(float(np.take(d, k, a).min()) for a in range(3) for k in (0, -1))
    out = surface(d, q.lo, step, reach=min(0.024, 5 * step))
    if horn is not None:
        i = np.clip(np.round((out["points"] - q.lo) / step).astype(int), 0, np.array(q.shape) - 1)
        out["horn"] = horn[i[:, 0], i[:, 1], i[:, 2]]
    return name, frame, pair, out, faces_of_box


if __name__ == "__main__":
    folder, quality = pathlib.Path(sys.argv[1]), float(sys.argv[2]) if len(sys.argv) > 2 else 1.0
    only = sys.argv[3].split(",") if len(sys.argv) > 3 else None
    names = [n for n in old.parts() if only is None or any(n.startswith(k) for k in only)]
    store = folder / "designed.pkl"
    out = pickle.load(open(store, "rb")) if only and store.exists() else {}
    with ProcessPoolExecutor(4) as pool:
        for name, frame, pair, m, touch in pool.map(carve, [(n, quality) for n in names]):
            out[name] = dict(frame=frame, pair=pair, **m)
            if touch < 0:
                print(f"{name}: cut off by its box")
    pickle.dump(out, open(store, "wb"))
    print(len(out), "bones,", sum(len(b["faces"]) * (2 if b["pair"] else 1) for b in out.values()), "triangles")
