"""Velo's telescopic pointer: its measures, its mesh parts and the fingers that close around it.

Lengths are in the figure's units. The pointer runs along +y of its own frame; its origin is the place where the hand holds it.
"""
import numpy as np
from scipy.optimize import minimize
from plan import FINGERS, frames, turn

GRIP, HELD_AT, THICK = 1.0, 0.40, 0.054
F = frames()
SECTIONS = (0.041, 0.032, 0.0235, 0.0155)
TRAVEL, SECTION = 0.75, 0.90
TIP = 0.037
TOP = GRIP - HELD_AT
REACH = TOP + TRAVEL * len(SECTIONS) + 0.02

# the place in the palm, and how far the pointer leans from the direction of the hand towards the first finger;
# in the pouch it is held the other way round and further off the palm, so that it clears the cuff
PALM_AT, HOLD_ANGLE = (0.0, 0.40, 0.128), 48
POCKET_ANGLE, POCKET_LIFT = 138, 0.12


def lathe(profile, sides=32, longest=9.0):
    """Closed solid of revolution around y from (radius, y) points, with rings no further apart than `longest`."""
    profile = [(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) for a, b in zip(profile, profile[1:]) for t in np.arange(0, 1, 1 / max(1, np.ceil(abs(b[1] - a[1]) / longest)))] + [profile[-1]]
    k = np.linspace(0, 2 * np.pi, sides, endpoint=False)
    p = np.array(profile, float)
    v = np.stack([p[:, :1] * np.cos(k), np.repeat(p[:, 1:], sides, 1), p[:, :1] * -np.sin(k)], -1).reshape(-1, 3)
    i = np.arange(len(p) * sides).reshape(len(p), sides)
    f = [(int(i[a, b]), int(i[a, (b + 1) % sides]), int(i[a + 1, (b + 1) % sides]), int(i[a + 1, b])) for a in range(len(p) - 1) for b in range(sides)]
    return v, f + [tuple(map(int, i[0][::-1])), tuple(map(int, i[-1]))]


def solids(sides=32, longest=0.06):
    """name -> (bone, material, points, faces); points in the frame of the bone."""
    t, low = THICK, -HELD_AT
    out = {
        "Pointer.Grip": ("Pointer", "Graphite", *lathe([(t * 0.90, low + 0.075), (t, low + 0.080), (t, low + 0.085), (t, TOP - 0.080), (t * 0.97, TOP - 0.074), (t * 0.90, TOP - 0.074)], sides, longest)),
        "Pointer.Foot": ("Pointer", "PointerSteel", *lathe([(t * 0.72, low), (t * 0.92, low + 0.008), (t * 0.97, low + 0.022), (t * 0.97, low + 0.074), (t * 0.90, low + 0.080)], sides)),
        "Pointer.Collar": ("Pointer", "GraphiteRing", *lathe([(t * 0.93, TOP - 0.080), (t * 0.96, TOP - 0.070), (t * 0.96, TOP - 0.018), (t * 0.88, TOP), (SECTIONS[0] + 0.002, TOP + 0.001), (SECTIONS[0] + 0.002, TOP - 0.03)], sides)),
    }
    for i, r in enumerate(SECTIONS, 1):
        inner = SECTIONS[i] + 0.0015 if i < len(SECTIONS) else 0.004
        end = [(r, -0.035), (r * 1.07, -0.030), (r * 1.07, -0.004), (r * 0.96, 0.0), (inner, 0.0)]
        out[f"Pointer.Section.{i}"] = f"Pointer.{i}", "PointerSteel", *lathe([(r * 0.9, -SECTION), (r, -SECTION + 0.01), *end], sides * 3 // 4, longest)
    a = np.linspace(-0.45, 0.5, 14) * np.pi
    out["Pointer.Light"] = "PointerTip", "PointerLight", *lathe([(max(TIP * np.cos(x), 1e-4), TIP * 0.9 * np.sin(x)) for x in a], sides * 3 // 4)
    return out


def slid(i, extend):
    """How far section i (from 1) is out; the thick ones come first."""
    return TRAVEL * float(np.clip(extend * len(SECTIONS) - (i - 1), 0, 1))


def lean(angle):
    """Direction of the pointer in the axes of the right hand; the first finger lies on the +x side."""
    a = np.radians(angle)
    return np.array([np.sin(a), np.cos(a), 0.0])


def bone_points(name, i):
    """Middle line and thickness of one free finger bone in its own frame."""
    d = FINGERS[name]
    n, r = d["bones"][i - 1], d["r"] * (1 - 0.07 * (i - 1))
    if i < len(d["bones"]):
        t = np.linspace(0, 1, 9)
        return np.stack([0 * t, n * t, 0 * t], 1), np.interp(t, [0, 0.15, 0.5, 0.85, 1], np.array([0.95, 1.05, 0.85, 0.9, 0.95]) * r)
    bend, thick = 0.85, r * 0.98
    t = np.linspace(0, 1, 12)
    a, arc = bend * t, n * 1.12 / bend
    return np.stack([0 * t, arc * np.sin(a) + r * 0.4, arc * (1 - np.cos(a)) - n * 0.12 * np.sin(np.pi * t * 0.8)], 1), thick * (1 - t**1.9) ** 0.95 * 0.98 + 0.013 * t


def finger(name, angles):
    """Points of a finger in the axes of the right hand after bending: spread, roll, then one curl per bone."""
    spread, roll, *curls = angles
    axes, at = None, None
    points, radii = [], []
    for i, curl in enumerate(curls, 1):
        g = F[f"Finger.{name}.{i}"]
        if axes is None:
            rest, at = g.axes, g.at
            m = np.eye(3)
        else:
            before = F[f"Finger.{name}.{i - 1}"]
            m = g.axes @ before.axes.T
            rest, at = m @ axes, at + before.length * axes[1]
        now = rest
        if i == 1:
            now = np.array([turn(v, rest[2], spread) for v in now])
            now = np.array([turn(v, now[1], roll) for v in now])
        now = np.array([turn(v, now[0], curl) for v in now])
        axes = now
        p, r = bone_points(name, i)
        points.append(p @ axes + at)
        radii.append(r)
    return F["Hand"].local(np.concatenate(points)), np.concatenate(radii)


def closed():
    """Angles that lay every finger around the pointer without pressing into it or into another finger."""
    way, place = lean(HOLD_ANGLE), np.array(PALM_AT)
    done, taken = {}, []
    start = {"II": (4, 0, 60, 70, 60), "III": (-6, 0, 60, 55, 50, 50), "I": (14, -55, 25, 45)}
    for name, first in start.items():
        def cost(x, name=name):
            p, r = finger(name, x)
            rel = p - place
            along = rel @ way
            off = np.linalg.norm(rel - along[:, None] * way, axis=1) - r - THICK
            pressed = np.minimum(off - 0.004, 0)
            total = 4000 * (pressed**2).sum() + 12 * np.mean(np.maximum(off - 0.01, 0)[4:] ** 2)
            total += 4000 * (np.minimum(p[6:, 2] - r[6:] + 0.03, 0) ** 2).sum() * (name != "I")
            for q, s in taken:
                gap = np.linalg.norm(p[:, None] - q[None], axis=2) - r[:, None] - s[None]
                total += 4000 * (np.minimum(gap - 0.004, 0) ** 2).sum()
            x = np.asarray(x)
            return total + 2e-5 * ((x - first) ** 2).sum() + 0.05 * (np.minimum(x[2:] - 4, 0) ** 2).sum() + 0.05 * (np.maximum(x[2:] - 88, 0) ** 2).sum() + 0.02 * (np.maximum(abs(x[0]) - 26, 0)) ** 2 + 0.02 * np.maximum(abs(x[1]) - (75 if name == "I" else 12), 0) ** 2
        best = min((minimize(cost, np.array(first, float) * k, method="Powell", options=dict(maxiter=60, xtol=0.05, ftol=1e-6)) for k in (1.0, 0.75, 1.2)), key=lambda s: s.fun)
        done[name] = [round(float(a), 1) for a in best.x]
        taken.append(finger(name, best.x))
    return done


if __name__ == "__main__":
    for n, a in closed().items():
        p, r = finger(n, a)
        rel = p - np.array(PALM_AT)
        off = np.linalg.norm(rel - (rel @ lean(HOLD_ANGLE))[:, None] * lean(HOLD_ANGLE), axis=1) - r - THICK
        print(n, a, "gaps", off.round(3))
