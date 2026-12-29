"""Velo's classic black sunglasses, fitted to the finished face. Drawn millimetres (see velo.py).

Drawn at the size of a human pair; SCALE and SEAT bring the finished pair to where it rests on the snout.

The front plate is a solid cut from drawn outlines; temples, lenses and metal parts are lofted directly as quads.
"""
from dataclasses import dataclass
import numpy as np
from scipy.interpolate import PchipInterpolator, RegularGridInterpolator, splev, splprep
from scipy.ndimage import gaussian_filter1d, maximum_filter1d
from solid import Half, ball, cut, join, meet, region

FRONT_X, FRONT_Z = 103.5, 57.0
SCALE = 0.84
SEAT = np.array([76.0 - SCALE * FRONT_X, 0.0, 45.0 - SCALE * FRONT_Z])

REST, TIP = (158.0, 47.0), (177.0, 32.0)


def seated(v):
    """From eyewear coordinates to the skull."""
    return np.asarray(v, float) * SCALE + SEAT


def front(y, z):
    """The surface on which lenses and rims lie: wrapped around the face, gently domed, lower edge tucked in."""
    return FRONT_X + 0.0030 * y ** 2 + 0.0022 * (z - FRONT_Z) ** 2 - 0.11 * (z - FRONT_Z)


def rounded(corners, count=720):
    """Closed outline through straight sides and circular corners given as (y, z, radius)."""
    p = np.array([c[:2] for c in corners], float)
    out = []
    n = len(p)
    for i, (y, z, r) in enumerate(corners):
        a, b = p[i - 1] - p[i], p[(i + 1) % n] - p[i]
        a, b = a / np.hypot(*a), b / np.hypot(*b)
        half = np.arccos(np.clip(a @ b, -1, 1)) / 2
        reach = r / np.tan(half)
        mid = (a + b) / np.hypot(*(a + b))
        centre = p[i] + mid * r / np.sin(half)
        s, e = p[i] + a * reach - centre, p[i] + b * reach - centre
        t0, t1 = np.arctan2(s[1], s[0]), np.arctan2(e[1], e[0])
        d = (t1 - t0 + np.pi) % (2 * np.pi) - np.pi
        t = t0 + d * np.linspace(0, 1, 40)
        out.append(centre + r * np.stack([np.cos(t), np.sin(t)], 1))
    q = np.concatenate(out)
    q = np.concatenate([q, q[:1]])
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]
    keep = np.r_[True, np.diff(s) > 1e-6]
    t = np.linspace(0, s[-1], count, endpoint=False)
    q = np.stack([np.interp(t, s[keep], q[keep, i]) for i in (0, 1)], 1)
    w = np.hanning(15)
    w /= w.sum()
    return np.stack([np.convolve(np.r_[q[-7:, i], q[:, i], q[:7, i]], w, "valid") for i in (0, 1)], 1)


def both(points):
    return points + [(-y, *rest) for y, *rest in points[::-1] if abs(y) > 1e-6]


def soft(points, count=1500):
    p = np.array(points + points[:1], float).T
    tck, _ = splprep(p, s=0, per=True)
    return np.array(splev(np.linspace(0, 1, count), tck)).T


@dataclass
class Design:
    lens: np.ndarray
    rim: np.ndarray
    depth: float
    edge: float
    hinge: tuple
    temple: list
    lens_thick: float = 2.0


def grown(outline, by):
    """An outline moved outwards by a distance."""
    d = np.roll(outline, -3, 0) - np.roll(outline, 3, 0)
    n = np.stack([d[:, 1], -d[:, 0]], 1) / np.hypot(*d.T)[:, None]
    turn = np.sign(np.sum(outline[:, 0] * np.roll(outline[:, 1], -1) - outline[:, 1] * np.roll(outline[:, 0], -1)))
    return outline + n * by * turn


WAYFARER = rounded([(21.4, 75.2, 14), (69.6, 75.2, 16), (66, 32.6, 23), (32, 32.2, 21)])

DESIGNS = {
    "Wayfarer": Design(
        WAYFARER,
        soft(both([(0, 77.4), (10, 78.2), (21, 79.6), (36, 80.4), (54, 80.4), (66, 79.8), (73.6, 77.8), (76.2, 72.6), (75.4, 65), (73.4, 54),
                   (70.4, 42), (63.4, 31.6), (49, 27.6), (36, 29.4), (26, 38), (19.6, 50), (15.2, 60), (10, 66.4), (0, 68)])),
        5.6, 1.5, (70.8, 72.6), [(0, 5.8, 2.1), (0.2, 5.2, 1.9), (0.6, 3.9, 1.7), (0.82, 3.9, 1.8), (0.95, 4.2, 1.9), (1, 3.2, 1.6)]),
}


def loft(path, heights, widths, up, power=3.0, around=24, cap=5):
    """Quads swept along a path with a rounded-rectangle section and domed ends."""
    path, up = np.asarray(path, float), np.asarray(up, float)
    d = np.gradient(path, axis=0)
    d /= np.linalg.norm(d, axis=1)[:, None]
    side = np.cross(d, np.broadcast_to(up, d.shape))
    side /= np.linalg.norm(side, axis=1)[:, None]
    top = np.cross(side, d)
    a = np.linspace(0, 2 * np.pi, around, endpoint=False) + np.pi / around
    c, s = np.cos(a), np.sin(a)
    r = (np.abs(c) ** power + np.abs(s) ** power) ** (-1 / power)
    rings = []
    ends = np.sin(np.linspace(0, np.pi / 2, cap + 1))[1:-1]
    low = min(heights[0], widths[0]), min(heights[-1], widths[-1])
    for i in range(cap - 1):
        k = np.sqrt(1 - (1 - ends[i]) ** 2)
        rings.append((path[0] - d[0] * low[0] * (1 - ends[i]), side[0], top[0], heights[0] - low[0] * (1 - k), widths[0] - low[0] * (1 - k)))
    rings += [(path[i], side[i], top[i], heights[i], widths[i]) for i in range(len(path))]
    for i in range(cap - 1)[::-1]:
        k = np.sqrt(1 - (1 - ends[i]) ** 2)
        rings.append((path[-1] + d[-1] * low[1] * (1 - ends[i]), side[-1], top[-1], heights[-1] - low[1] * (1 - k), widths[-1] - low[1] * (1 - k)))
    v = np.concatenate([p + np.outer(r * c * w, sd) + np.outer(r * s * h, tp) for p, sd, tp, h, w in rings])
    n = len(rings)
    f = [(i * around + j, i * around + (j + 1) % around, (i + 1) * around + (j + 1) % around, (i + 1) * around + j)
         for i in range(n - 1) for j in range(around)]
    f += [tuple(range(around - 1, -1, -1)), tuple(range((n - 1) * around, n * around))]
    return v, f


def curve(points, count=60):
    p = np.array(points, float)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    return PchipInterpolator(s / s[-1], p)(np.linspace(0, 1, count))


def rod(points, radius, count=40, up=(0, 0, 1), squash=1.0):
    path = curve(points, count) if len(points) > 2 else np.linspace(*np.array(points, float), max(4, count // 6))
    n = len(path)
    return loft(path, np.full(n, radius), np.full(n, radius * squash), up, 2.0, 16)


def pane(outline, thick, inset=0.0, cells=44):
    """A lens as an even square grid pulled onto its outline, front, back and edge in one closed mesh."""
    o = grown(outline, -inset) if inset else outline
    c = (o.min(0) + o.max(0)) / 2
    angle = np.unwrap(np.arctan2(o[:, 1] - c[1], o[:, 0] - c[0]))
    if angle[-1] < angle[0]:
        o, angle = o[::-1], angle[::-1]
    size = np.hypot(*(o - c).T)
    u = np.linspace(-1, 1, cells + 1)
    a, b = np.meshgrid(u, u, indexing="ij")
    ring = np.maximum(np.abs(a), np.abs(b))
    t = np.arctan2(b * np.sqrt(1 - a * a / 2.0), a * np.sqrt(1 - b * b / 2.0))
    base = angle[0]
    reach = np.interp((t - base) % (2 * np.pi) + base, np.r_[angle, angle[0] + 2 * np.pi], np.r_[size, size[0]])
    y, z = c[0] + np.cos(t) * reach * ring, c[1] + np.sin(t) * reach * ring
    out = front(y, z)
    faces, n = [], cells + 1
    head = np.stack([out - thick / 2, y, z], -1).reshape(-1, 3)
    back = np.stack([out + thick / 2, y, z], -1).reshape(-1, 3)
    for i in range(cells):
        for j in range(cells):
            q = (i * n + j, (i + 1) * n + j, (i + 1) * n + j + 1, i * n + j + 1)
            faces += [q[::-1], tuple(k + n * n for k in q)]
    border = [i * n for i in range(n)] + [cells * n + j for j in range(1, n)] + [i * n + cells for i in range(cells - 1, -1, -1)] + list(range(cells - 1, 0, -1))
    for k, m in zip(border, border[1:] + border[:1]):
        faces.append((k, m, m + n * n, k + n * n))
    uv = np.stack([(y - o[:, 0].min()) / np.ptp(o[:, 0]), (z - o[:, 1].min()) / np.ptp(o[:, 1])], -1).reshape(-1, 2)
    return np.concatenate([head, back]), faces, np.concatenate([uv, uv])


class Head:
    """The solid skull as something eyewear can be fitted against."""

    def __init__(self, ax, solid):
        self.look = RegularGridInterpolator(ax, solid, bounds_error=False, fill_value=25.0)

    def gap(self, points):
        p = seated(points)
        p[..., 1] = np.abs(p[..., 1])
        return self.look(p) / SCALE

    def on(self, g):
        pts = np.stack(np.meshgrid(*g.ax, indexing="ij"), -1)
        return np.concatenate([self.gap(p) for p in np.array_split(pts, 40)]).astype(np.float32)


def plate(design, head, step):
    """The acetate front with its end pieces and moulded nose pads."""
    g = Half((90, 134), (0, 84), (22, 92), step)
    X, Y, Z = g.X, g.Y, g.Z
    rim = region(design.rim)(g.ax[1], g.ax[2])[None]
    lens = region(design.lens)(g.ax[1], g.ax[2])[None]
    tilt = np.sqrt(1 + (0.006 * Y) ** 2 + (0.11 - 0.0044 * (Z - FRONT_Z)) ** 2)
    w = (X - front(Y, Z)) / tilt
    deep = design.depth / 2 + 0.7 * np.clip((Z - 66) / 14, 0, 1)
    body = meet(cut(rim, lens, 0.9), np.abs(w + 0.2) - deep, design.edge)
    hy, hz = design.hinge
    end = float(front(hy, hz))
    lug = meet(meet(np.abs(Y - hy - 0.4) - 2.5, np.abs(Z - hz) - design.temple[0][1] - 0.2, 1.6), np.abs(X - end - 4.2) - 4.6, 0.6)
    body = join(body, lug, 1.8)
    body = cut(body, np.maximum(lens, -w - 9), 0.6)
    skull = head.on(g)
    pad = np.maximum(ball(g, (108.5, 17.2, 49.5), (5.4, 5.0, 9.5)), 0.8 - lens)
    body = join(body, pad, 3.0)
    return g, cut(body, skull - 0.7, 0.4).astype(np.float32)


def temple_path(design, head):
    """Straight arm from the hinge that settles on the side of the skull and drops behind it."""
    hy, hz = design.hinge
    start = float(front(hy, hz)) + 9.0
    low = PchipInterpolator(*zip(*[(k, h) for k, h, _ in design.temple]))
    thin = PchipInterpolator(*zip(*[(k, t) for k, _, t in design.temple]))
    s = np.linspace(0, 1, 90)
    (rest_x, rest_z), (tip_x, tip_z) = ((np.array(p) - SEAT[::2]) / SCALE for p in (REST, TIP))
    x = np.interp(s, [0, 0.80, 0.9, 1], [start, rest_x, (rest_x + tip_x) / 2, tip_x])
    bend = np.clip((s - 0.74) / 0.26, 0, 1)
    z = hz - (hz - rest_z) * np.clip(s / 0.80, 0, 1) - (rest_z - tip_z) * bend ** 1.7
    x = x - 3.0 * bend ** 3
    y = np.full_like(s, 0.0)
    for i, (px, pz) in enumerate(zip(x, z)):
        reach = np.arange(20, 75, 0.25)
        height = np.linspace(-1, 1, 7) * float(low(s[i]))
        clear = np.min([head.gap(np.stack([np.full_like(reach, px), reach, np.full_like(reach, pz + h)], -1)) for h in height], 0)
        blocked = np.nonzero(clear < 0.35)[0]
        y[i] = (reach[blocked[-1]] if len(blocked) else 0) + float(thin(s[i])) + 0.3
    path = np.stack([x, taut(s, np.r_[hy + 0.4, y[1:]]), z], 1)
    return path, low(s), thin(s)


def taut(s, y):
    """A springy arm bent around the head: straight to where it first touches, then along the widest points."""
    held = [0]
    for i in range(1, len(s)):
        while len(held) > 1 and (y[held[-1]] - y[held[-2]]) * (s[i] - s[held[-2]]) <= (y[i] - y[held[-2]]) * (s[held[-1]] - s[held[-2]]):
            held.pop()
        held.append(i)
    return gaussian_filter1d(np.interp(s, s[held], y[held]), 4, mode="nearest")


def settled(path, build, head, room=0.3):
    """Moves a path outwards until the part built on it clears the bone everywhere."""
    path, s = path.copy(), np.linspace(0, 1, len(path))
    for _ in range(12):
        v = np.asarray(build(path)[0])
        short = room - head.gap(v)
        if short.max() <= 0:
            break
        near = np.argmin(np.linalg.norm(v[:, None, ::2] - path[None, :, ::2], axis=2), 1)
        push = np.zeros(len(path))
        np.maximum.at(push, near, np.clip(short, 0, None))
        width = max(3, len(path) // 9)
        push = gaussian_filter1d(maximum_filter1d(push, width), width / 4, mode="nearest")
        path[1:, 1] = taut(s, path[:, 1] + push * 1.1 + 0.02 * (push > 0))[1:]
    return path


def resting(path, build, head, room=0.1):
    """Lets the rear of an arm swing in until it touches down."""
    v = np.asarray(build(path)[0])
    s = np.linspace(0, 1, len(path))
    near = s[np.argmin(np.linalg.norm(v[:, None, ::2] - path[None, :, ::2], axis=2), 1)]
    spare = max(0, head.gap(v[near > 0.6]).min() - room)
    path = path.copy()
    path[:, 1] -= spare * np.clip(s / 0.6, 0, 1) ** 2
    return path


def hinge(design):
    """Barrel hinge on the inner side of the joint, with its screw."""
    hy, hz = design.hinge
    x = float(front(hy, hz)) + 8.9
    y, r = hy - 2.6, 1.45
    tall = design.temple[0][1] * 0.72
    out = []
    edges = np.linspace(-tall, tall, 6)
    for a, b in zip(edges[:-1], edges[1:]):
        out.append(rod([(x, y, hz + a + 0.08), (x, y, hz + b - 0.08)], r, 24, (1, 0, 0)))
    out.append(rod([(x, y, hz - tall - 0.7), (x, y, hz + tall + 0.7)], r * 0.62, 24, (1, 0, 0)))
    for way in (-1, 1):
        out.append(loft(np.linspace((x + way * 0.9, y + 0.35, hz), (x + way * 5.4, y + 0.5, hz), 6), np.full(6, tall * 0.8), np.full(6, 0.55), (0, 0, 1), 5, 16))
    return out


def rivets(design):
    """One slim oval stud beside the hinge."""
    y, z = design.hinge[0] - 1.6, design.hinge[1] + 0.4
    x = float(front(y, z)) - design.depth / 2 - 0.62
    return [rod([(x + 0.55, y, z), (x - 0.16, y, z)], 0.85, 18, (0, 0, 1), 2.6)]


def fused(meshes):
    v, f, k = [], [], 0
    for a, b in meshes:
        v.append(a)
        f += [tuple(i + k for i in q) for q in b]
        k += len(a)
    return np.concatenate(v), f


def flipped(v, f):
    return v * (1, -1, 1), [q[::-1] for q in f]


def fitted(name, head, step=0.3):
    """Everything one pair needs: the front to turn into quads, and finished quad parts with their material names."""
    d = DESIGNS[name]
    path, tall, thin = temple_path(d, head)
    arm_of = lambda p: loft(p, tall, thin, (0, 0, 1), 3.4, 28)
    path = settled(resting(settled(path, arm_of, head), arm_of, head), arm_of, head, 0.1)
    arm, joint, studs = arm_of(path), fused(hinge(d)), fused(rivets(d))
    v, f, uv = pane(d.lens, d.lens_thick, -0.7)
    parts, uvs = {}, {}
    for side, turn in (("R", lambda *m: m), ("L", flipped)):
        parts[f"Rivets.{side}"] = (*turn(*studs), "Metal")
        parts[f"Temple.{side}"] = (*turn(*arm), "Acetate")
        parts[f"Hinge.{side}"] = (*turn(*joint), "Metal")
        parts[f"Lens.{side}"] = (*turn(v, f), "Lens")
        uvs[f"Lens.{side}"] = uv
    parts = {k: (seated(v), f, m) for k, (v, f, m) in parts.items()}
    return {"Front": plate(d, head, step)}, parts, uvs
