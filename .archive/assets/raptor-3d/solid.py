"""Solid-modelling kit: millimetre grids, spline profiles, blends and strokes."""
import numpy as np
from scipy.interpolate import PchipInterpolator, RegularGridInterpolator, splev, splprep
from matplotlib.path import Path
from scipy.ndimage import distance_transform_edt, gaussian_filter, zoom
from scipy.spatial import cKDTree

STEP = 0.5


class Half:
    """Grid over the animal's one half: x snout to neck, y midline outwards, z up."""

    def __init__(self, x, y, z, step=STEP):
        self.step = step
        self.ax = [np.arange(a, b + step / 2, step, dtype=np.float32) for a, b in (x, y, z)]
        self.X, self.Y, self.Z = np.meshgrid(*self.ax, indexing="ij", sparse=True)
        self.shape = tuple(len(a) for a in self.ax)

    def side(self, region):
        return region(self.ax[0], self.ax[2])[:, None, :]

    def above(self, region):
        return region(self.ax[0], self.ax[1])[:, :, None]


def along(points):
    xs, ys = zip(*sorted(points.items()))
    curve = PchipInterpolator(xs, ys, extrapolate=False)
    return lambda x: curve(np.clip(x, xs[0], xs[-1])).astype(np.float32)


def closed(points, count=500):
    p = np.array(points + points[:1], float).T
    tck, _ = splprep(p, s=0, per=True)
    return np.array(splev(np.linspace(0, 1, count), tck)).T


def oval(cx, cz, rx, rz, tilt=0, egg=0.0):
    a = np.linspace(0, 2 * np.pi, 200, endpoint=False)
    u, v = rx * np.cos(a), rz * np.sin(a) * (1 + egg * np.cos(a))
    t = np.radians(tilt)
    return np.stack([cx + u * np.cos(t) - v * np.sin(t), cz + u * np.sin(t) + v * np.cos(t)], 1)


def region(outline):
    """Signed distance to a drawn outline, negative inside."""
    p = np.concatenate([np.linspace(a, b, 12, endpoint=False) for a, b in zip(outline, np.roll(outline, -1, 0))])
    tree, path = cKDTree(p), Path(outline)

    def distance(u, v):
        q = np.stack(np.meshgrid(u, v, indexing="ij"), -1).reshape(-1, 2)
        d = tree.query(q, workers=-1)[0]
        return np.where(path.contains_points(q), -d, d).reshape(len(u), len(v)).astype(np.float32)

    return distance


def stroke(points, wiggle=0.0, seed=0, lo=(-30, -60), hi=(260, 110), step=0.25):
    """Distance to an open drawn line, optionally meandering like a bone suture."""
    p = np.array(points, float)
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    t = np.arange(0, s[-1], 0.1)
    q = np.stack([PchipInterpolator(s, p[:, i])(t) for i in (0, 1)], 1)
    if wiggle:
        rng = np.random.default_rng(seed)
        n = gaussian_filter(rng.standard_normal(len(t)), 9)
        d = np.gradient(q, axis=0)
        q += np.stack([-d[:, 1], d[:, 0]], 1) / np.hypot(*d.T)[:, None] * (n / n.std() * wiggle)[:, None]
    shape = tuple(int((h - l) / step) + 1 for l, h in zip(lo, hi))
    mask = np.ones(shape, bool)
    i = np.round((q - np.array(lo)) / step).astype(int)
    mask[i[:, 0], i[:, 1]] = False
    look = RegularGridInterpolator(
        [np.arange(n) * step + l for n, l in zip(shape, lo)], (distance_transform_edt(mask) * step).astype(np.float32),
        bounds_error=False, fill_value=99.0)
    return lambda u, v: look(np.stack(np.meshgrid(u, v, indexing="ij"), -1)).astype(np.float32)


def join(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def cut(a, b, k):
    """Keep a where it is outside b; k rounds the edge."""
    return -join(-a, b, k)


def meet(a, b, k):
    return -join(-a, -b, k)


def bar(g, points, flat=1.0, axis=None):
    """Tapered strut through (x, y, z, radius) points; flat squashes it along one axis."""
    P = np.array(points, float)
    s = np.linspace(0, 1, len(P))
    q = PchipInterpolator(s, P)(np.linspace(0, 1, (len(P) - 1) * 6 + 1)) if len(P) > 2 else P
    out = np.full(g.shape, 99.0, np.float32)
    k = np.ones(3)
    if axis is not None:
        k["xyz".index(axis)] = 1 / flat
    for a, b in zip(q[:-1], q[1:]):
        r = max(a[3], b[3]) + 9
        box = tuple(slice(*np.searchsorted(ax, [min(a[i], b[i]) - r, max(a[i], b[i]) + r])) for i, ax in enumerate(g.ax))
        if any(v.start == v.stop for v in box):
            continue
        c = [ax[v] for ax, v in zip(g.ax, box)]
        X, Y, Z = np.meshgrid(*c, indexing="ij", sparse=True)
        d = (b[:3] - a[:3]) * k
        rel = [(X - a[0]) * k[0], (Y - a[1]) * k[1], (Z - a[2]) * k[2]]
        t = np.clip(sum(e * f for e, f in zip(rel, d)) / max((d * d).sum(), 1e-9), 0, 1)
        dist = np.sqrt(sum((e - t * f) ** 2 for e, f in zip(rel, d))) - (a[3] + t * (b[3] - a[3]))
        out[box] = np.minimum(out[box], dist.astype(np.float32))
    return out


def ball(g, c, r):
    k = [((A - m) / s) ** 2 for A, m, s in zip((g.X, g.Y, g.Z), c, r)]
    return (np.sqrt(k[0] + k[1] + k[2]) - 1) * min(r)


def even(f, step):
    """Rescale a field so that its values read as millimetres near the surface."""
    g = np.gradient(f, step)
    n = np.sqrt(g[0] ** 2 + g[1] ** 2 + g[2] ** 2)
    return f / np.clip(gaussian_filter(n, 1.0), 0.35, 8)


def grain(shape, size, seed):
    """Smooth random relief with features about `size` voxels wide, unit deviation."""
    rng = np.random.default_rng(seed)
    small = tuple(int(np.ceil(n / size)) + 3 for n in shape)
    v = zoom(rng.standard_normal(small).astype(np.float32), size, order=2)[tuple(slice(0, n) for n in shape)]
    return v / v.std()


def mirrored(f):
    return np.concatenate([f[:, :0:-1], f], 1)


def ridge(d, width):
    return np.exp(-((d / width) ** 2))
