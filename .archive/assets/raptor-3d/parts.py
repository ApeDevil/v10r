"""Teeth and sunglasses."""
import numpy as np
from scipy.interpolate import RegularGridInterpolator
from anatomy import (LOWER_AT, LOWER_CROWNS, MARGIN, UPPER_AT, UPPER_CROWNS, base, jaw_rim, lower_row, upper_row)
from solid import Half, ball, bar, closed, cut, join, meet, region


def tooth(height, root, seed, rings=22, around=28):
    """A bladed, back-curved crown on a root. Local axes: +x backwards, +y outwards, +z to the tip."""
    rng = np.random.default_rng(seed)
    a0, b0 = base(height)
    curve = rng.uniform(0.27, 0.36) * height
    wear = rng.uniform(0.0, 0.035)
    s = np.r_[np.linspace(-1, 0, 6, endpoint=False), 1 - np.linspace(1, wear, rings) ** 1.35]
    angle = np.linspace(0, 2 * np.pi, around, endpoint=False)
    verts = []
    for v in s:
        if v < 0:
            fade, z, back = 1 + 0.38 * v, v * root, -0.04 * root * v
            edge = 0.0
        else:
            fade, z, back = max(1 - v, 0.0) ** 0.78 * (1 + 0.10 * np.sin(np.pi * min(v * 2.2, 1))), v * height, curve * v ** 2.1
            edge = min(v * 4, 1)
        c, q = np.cos(angle), np.sin(angle)
        lens = np.sign(q) * np.abs(q) ** (1 + 0.45 * edge)
        verts.append(np.stack([back + a0 * fade * c, b0 * fade * lens, np.full(around, z)], 1))
    n = len(s)
    tip = np.array([[curve * (1 - wear / 2) ** 2, 0, height * (1 - wear / 3)]])
    faces = [(i * around + j, i * around + (j + 1) % around, (i + 1) * around + (j + 1) % around, (i + 1) * around + j)
             for i in range(n - 1) for j in range(around)]
    last = (n - 1) * around
    faces += [(last + j, last + (j + 1) % around, n * around) for j in range(around)]
    faces.append(tuple(range(around - 1, -1, -1)))
    return np.concatenate(verts + [tip]), faces


def placed(xs, heights, row, rim, way, root):
    """Teeth for both sides: name, vertices, faces."""
    out = []
    for i, (x, h) in enumerate(zip(xs, heights)):
        y, z = float(row(x)), float(rim(np.array(x)))
        slope = np.arctan2(float(row(x + 0.6) - row(max(x - 0.6, 0.2))), 1.2)
        for side in (-1, 1):
            rng = np.random.default_rng(1000 * (way + 2) + 10 * i + side)
            size = h * rng.uniform(0.94, 1.05)
            v, f = tooth(size, root, 500 * (way + 2) + 10 * i + side)
            v = v.copy()
            v[:, 2] *= way
            splay = np.radians(4.0 if way < 0 else 2.0 + 5 * np.exp(-((x - 10) / 9) ** 2)) + rng.normal(0, 0.014)
            v[:, 1] += np.abs(v[:, 2]) * np.sign(v[:, 2] * way) * np.tan(splay)
            c, s = np.cos(slope), np.sin(slope)
            w = np.stack([x + v[:, 0] * c - v[:, 1] * s, y + v[:, 0] * s + v[:, 1] * c, z + v[:, 2]], 1)
            w[:, 1] *= side
            if side * way < 0:
                f = [t[::-1] for t in f]
            out.append((f"{'Upper' if way < 0 else 'Lower'}Tooth.{'R' if side > 0 else 'L'}.{i + 1:02d}", w, f))
    return out


def teeth():
    return (placed(UPPER_AT, UPPER_CROWNS, upper_row, MARGIN, -1, 5.5),
            placed(LOWER_AT, LOWER_CROWNS, lower_row, jaw_rim, 1, 6.0))


def mirror_outline(points):
    return points + [(-y, z) for y, z in points[::-1] if abs(y) > 1e-6]


RIM = closed(mirror_outline([(0, 80), (10, 82), (21, 87.5), (43, 90.5), (66, 92), (78, 91), (82, 82), (81.5, 63), (77.5, 44),
                             (68, 30.5), (52, 26), (38.5, 29.5), (31.5, 41), (25.5, 52), (15.5, 62), (6, 66.5), (0, 67)]), 1600)
LENS = closed([(21, 80), (32, 83.5), (50, 85.5), (66, 86), (75, 81), (75.5, 64), (71.5, 47.5), (63.5, 36.5), (52, 32),
               (43, 35), (37, 44.5), (30, 56.5), (21.5, 70)], 900)


def front(y, z):
    """The plane of the glasses: wrapped around the head, lower edge tucked back."""
    return 108.0 + 0.0046 * y ** 2 - 0.12 * (z - 60)


def glasses(skull_grid, solid, step=0.5):
    g = Half((92, 232), (0, 88), (14, 100), step)
    X, Y, Z = g.X, g.Y, g.Z
    pts = np.stack(np.meshgrid(*g.ax, indexing="ij"), -1)
    look = RegularGridInterpolator(skull_grid.ax, solid, bounds_error=False, fill_value=20.0)
    skull = np.concatenate([look(p) for p in np.array_split(pts, 40)]).astype(np.float32)
    del pts
    rim = region(RIM)(g.ax[1], g.ax[2])[None]
    lens = region(LENS)(g.ax[1], g.ax[2])[None]
    wall = np.abs(X - front(Y, Z)) / np.sqrt(1 + (0.0092 * Y) ** 2)
    frame = meet(cut(rim, lens, 1.2), wall - 3.0, 2.2)
    groove = np.maximum(np.abs(X - front(Y, Z)) - 1.0, lens - 1.1)
    frame = cut(frame, groove, 0.2)
    end = float(front(78.5, 82))
    lug = bar(g, [(end + 1, 79, 82, 4.4), (end + 7, 79.5, 82, 4.4)], 0.62, "y")
    frame = join(frame, lug, 2.0)
    temple = bar(g, [(end + 7.6, 79.5, 82, 5.6), (158, 72.5, 80.5, 5.2), (174, 61, 76, 5.0), (190, 48.5, 68.5, 5.0),
                     (203, 42.5, 60.5, 5.2), (212, 41.5, 50, 5.4), (217, 42, 38, 5.0)], 0.42, "y")
    frame = cut(frame, np.maximum(lens, wall - 8), 1.2)
    pad = np.maximum(ball(g, (110.5, 20, 53), (5, 7, 9)), np.maximum(Y - 30, 0.6 - lens))
    frame = join(frame, pad, 2.5)
    frame = cut(frame, groove, 0.2)
    return g, cut(frame, skull - 0.55, 0.3), cut(temple, skull - 0.5, 0.6)


def lens_mesh(side, rings=40, thick=1.6, bulge=2.2):
    """A curved lens seated in the groove of the frame."""
    o = LENS[:-1:4]
    c = o.mean(0)
    d = o - c
    o = o + d / np.hypot(*d.T)[:, None] * 0.75
    n = len(o)
    verts, faces = [], []
    for face in (-1, 1):
        for r in np.linspace(0.02, 1, rings):
            p = c + (o - c) * r
            verts.append(np.stack([front(p[:, 0], p[:, 1]) + face * thick / 2 - bulge * (1 - r ** 2), side * p[:, 0], p[:, 1]], 1))
    flip = side > 0
    def quad(a, b, cc, dd):
        faces.append((a, b, cc, dd) if flip else (dd, cc, b, a))
    for i in range(rings - 1):
        for j in range(n):
            k = (j + 1) % n
            quad(i * n + k, i * n + j, (i + 1) * n + j, (i + 1) * n + k)
            m = rings * n
            quad(m + i * n + j, m + i * n + k, m + (i + 1) * n + k, m + (i + 1) * n + j)
    e, m = (rings - 1) * n, rings * n + (rings - 1) * n
    for j in range(n):
        k = (j + 1) % n
        quad(e + k, e + j, m + j, m + k)
    faces.append(tuple(range(n)) if flip else tuple(range(n - 1, -1, -1)))
    m = rings * n
    faces.append(tuple(range(m + n - 1, m - 1, -1)) if flip else tuple(range(m, m + n)))
    return np.concatenate(verts), faces
