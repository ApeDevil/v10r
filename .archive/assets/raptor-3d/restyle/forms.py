"""Hard-surface kit: faceted prisms, bevelled fins and swept blades as distance fields, and their surfaces with wear and shade."""
import numpy as np
from scipy.interpolate import PchipInterpolator, RegularGridInterpolator
from scipy.ndimage import gaussian_filter
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from skimage.measure import marching_cubes


def most(fields, k):
    """Largest of several distances; where two meet, the edge is broken by a bevel about k wide."""
    out = fields[0]
    for f in fields[1:]:
        h = np.clip(0.5 + 0.5 * (f - out) / k, 0, 1)
        out = out + (f - out) * h + k * h * (1 - h)
    return out


def profile(points):
    """A measure along the bone, smooth between the given stations and constant beyond."""
    xs, ys = zip(*sorted(points.items()))
    curve = PchipInterpolator(xs, ys)
    return lambda x: curve(np.clip(x, xs[0], xs[-1])).astype(np.float32)


def prism(u, v, s, faces, k=0.012):
    """A bone with planes: every face looks to its angle and stands off the axis by its own profile."""
    return most([u * np.cos(np.radians(a)) + v * np.sin(np.radians(a)) - r(s) for a, r in faces], k)


def polygon(u, v, points):
    """Distance to a straight-edged outline."""
    p = np.array(points, np.float32)
    d = np.full(np.broadcast(u, v).shape, 1e9, np.float32)
    inside = np.zeros(d.shape, bool)
    for a, b in zip(p, np.roll(p, -1, 0)):
        if np.allclose(a, b):
            continue
        e = b - a
        wu, wv = u - a[0], v - a[1]
        t = np.clip((wu * e[0] + wv * e[1]) / (e @ e), 0, 1)
        d = np.minimum(d, (wu - e[0] * t) ** 2 + (wv - e[1] * t) ** 2)
        cross = ((a[1] > v) != (b[1] > v)) & (u < (b[0] - a[0]) * (v - a[1]) / np.where(b[1] == a[1], 1e-9, b[1] - a[1]) + a[0])
        inside ^= cross
    return np.where(inside, -1, 1) * np.sqrt(d)


def rounded(points, turns=2):
    """Softens an outline's corners without losing its straight runs."""
    p = np.array(points, float)
    for _ in range(turns):
        q = np.roll(p, -1, 0)
        p = np.stack([p * 0.8 + q * 0.2, p * 0.2 + q * 0.8], 1).reshape(-1, 2)
    return p


def fin(across, u, v, outline, thick, edge=0.006, slope=0.45, k=0.008):
    """A blade cut from a plate: flat in the middle, ground down to a thin edge all round."""
    d = polygon(u, v, rounded(outline))
    return most([d, np.abs(across) - np.minimum(thick, edge - d * slope)], k)


def sweep(p, points, out, fine=5):
    """Coordinates along a curve: offset towards `out`, offset across, share of the length, distance beyond the ends."""
    P = np.array(points, float)[:, :3]
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    look = PchipInterpolator(s, P)
    q = look(np.linspace(0, s[-1], (len(P) - 1) * fine + 1))
    N = np.array([out(c) if callable(out) else out for c in q], float)
    best = np.full(p.shape[:-1], 1e9, np.float32)
    u, v, t, over = (np.zeros(p.shape[:-1], np.float32) for _ in range(4))
    total = len(q) - 1
    for i, (a, b) in enumerate(zip(q[:-1], q[1:])):
        d = b - a
        n = np.linalg.norm(d)
        d = d / n
        rel = p - a.astype(np.float32)
        h = rel @ d.astype(np.float32)
        c = np.clip(h, 0, n)
        near = np.linalg.norm(rel - c[..., None] * d.astype(np.float32), axis=-1)
        w = near < best
        f = N[i] + (N[i + 1] - N[i]) * 0.5
        f = f - d * (f @ d)
        f /= np.linalg.norm(f)
        g = np.cross(d, f)
        best[w] = near[w]
        u[w], v[w] = (rel @ f.astype(np.float32))[w], (rel @ g.astype(np.float32))[w]
        t[w] = ((i + c / n) / total)[w]
        over[w] = np.maximum(-h, h - n)[w] if total == 1 else np.where(i == 0, -h, np.where(i == total - 1, h - n, -1e9))[w]
    return u, v, t, over


def blade(p, points, out, faces, k=0.008, fine=5):
    """A faceted strut along a curve; the last number of every point scales its section."""
    size = profile(dict(zip(np.linspace(0, 1, len(points)), [q[3] for q in points])))
    u, v, t, over = sweep(p, points, out, fine)
    r = size(t)
    return most([most([u * np.cos(np.radians(a)) + v * np.sin(np.radians(a)) - w * r for a, w in faces], k), over - 0.35 * r], k)


def largest(v, f):
    e = np.concatenate([f[:, :2], f[:, 1:]])
    label = connected_components(coo_matrix((np.ones(len(e)), e.T), shape=(len(v),) * 2), directed=False)[1]
    keep = label == np.bincount(label).argmax()
    index = np.cumsum(keep) - 1
    return keep, index[f[keep[f[:, 0]]]]


def surface(field, origin, step, reach):
    """Triangles with how proud (+) or sunken (-) each point is; `reach` is the size of the edges that show wear."""
    field = np.pad(field.astype(np.float32), 1, constant_values=reach)
    v, f, _, _ = marching_cubes(field, 0, spacing=(step,) * 3)
    keep, f = largest(v, f)
    v = v[keep]
    look = lambda a: RegularGridInterpolator([np.arange(n) * step for n in a.shape], a, bounds_error=False, fill_value=None)(v).astype(np.float32)
    level = np.clip(field, -2 * reach, 2 * reach)
    tight, broad = (look(gaussian_filter(level, reach * w / step)) / (reach * w) for w in (0.35, 1.0))
    return dict(points=v + np.asarray(origin) - step, faces=f, tight=tight, broad=broad)
