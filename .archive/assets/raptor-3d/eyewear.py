"""Three pairs of sunglasses at human eyewear scale, fitted to the skull. Millimetres, same axes as anatomy.py.

Drawn at the size of a human pair; SCALE and SEAT bring the finished pair to where it rests on the snout.

Front plates are solids cut from drawn outlines; temples, lenses and metal parts are lofted directly as quads.
"""
from dataclasses import dataclass, field
import numpy as np
from scipy.interpolate import PchipInterpolator, RegularGridInterpolator, splev, splprep
from scipy.ndimage import gaussian_filter1d, maximum_filter1d
from solid import Half, ball, bar, cut, join, meet, region

FRONT_X, FRONT_Z = 103.5, 57.0
SCALE = 0.78
SEAT = np.array([115.0 - SCALE * FRONT_X, 0.0, 33.6 - SCALE * FRONT_Z])

REST, TIP = (199.0, 35.0), (217.0, 17.0)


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
    title: str
    lens: np.ndarray
    rim: np.ndarray | None
    depth: float
    edge: float
    hinge: tuple
    temple: list
    pads: str
    lens_thick: float = 2.0
    facet: float = 0.0
    parts: dict = field(default_factory=dict)


def grown(outline, by):
    """An outline moved outwards by a distance."""
    d = np.roll(outline, -3, 0) - np.roll(outline, 3, 0)
    n = np.stack([d[:, 1], -d[:, 0]], 1) / np.hypot(*d.T)[:, None]
    turn = np.sign(np.sum(outline[:, 0] * np.roll(outline[:, 1], -1) - outline[:, 1] * np.roll(outline[:, 0], -1)))
    return outline + n * by * turn


WAYFARER = rounded([(21.5, 75, 9), (67.8, 75.6, 10), (62.5, 37.5, 17), (30, 36.5, 17)])
RECTANGLE = rounded([(22, 72.5, 11), (68.5, 73, 11), (66.5, 38.6, 13), (25, 38.6, 13)])
NAVIGATOR = rounded([(20.5, 75, 5), (69.5, 76, 5), (69.5, 56, 26), (59, 37, 10), (33, 36, 11), (22.5, 52, 22)])

DESIGNS = {
    "Wayfarer": Design(
        "Classic", WAYFARER,
        soft(both([(0, 79.0), (10, 79.8), (21, 81.3), (36, 82.2), (54, 82.5), (66.5, 82.3), (73.4, 80.8), (75.0, 76.6), (73.8, 71), (71.2, 58),
                   (67.6, 43), (59, 33.4), (45, 31.6), (31, 32.6), (23.5, 39.5), (19, 50), (15.6, 60), (10, 66.8), (0, 68.6)])),
        5.6, 1.5, (71.0, 76.0), [(0, 6.6, 2.2), (0.25, 6.6, 2.0), (0.6, 5.0, 1.8), (0.82, 4.6, 1.9), (0.95, 4.4, 2.0), (1, 3.2, 1.6)], "acetate"),
    "Rectangle": Design(
        "Rounded", RECTANGLE,
        soft(both([(0, 72.2), (9, 72.8), (18, 74.8), (30, 76.6), (48, 77.2), (64, 76.8), (71.2, 73.4), (73, 66), (72, 50),
                   (68.8, 39.4), (60, 34.6), (45, 34), (31, 34.6), (22.8, 39.4), (19.2, 48), (16.6, 57.6), (10, 63), (0, 64.6)])),
        4.4, 1.9, (70.4, 68.0), [(0, 5.0, 1.9), (0.3, 4.2, 1.7), (0.7, 3.6, 1.6), (0.85, 4.0, 1.9), (0.95, 4.0, 2.0), (1, 2.8, 1.5)], "acetate"),
    "Navigator": Design(
        "Technical", NAVIGATOR, None, 2.4, 0.7, (71.5, 74.5),
        [(0, 3.6, 1.1), (0.3, 2.9, 0.95), (0.7, 2.5, 0.95), (0.8, 3.2, 1.7), (1, 3.6, 2.0)], "wire", 2.6, 1.6),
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


def pane(outline, thick, facet, inset=0.0, cells=44):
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
    step = np.clip((ring - 0.9) / 0.1, 0, 1)
    out = front(y, z)
    faces, n = [], cells + 1
    head = np.stack([out - thick / 2 + facet * step, y, z], -1).reshape(-1, 3)
    back = np.stack([out + thick / 2 + 0 * step, y, z], -1).reshape(-1, 3)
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
    """The acetate front with its lens grooves, end pieces and moulded nose pads."""
    g = Half((90, 134), (0, 82), (28, 92), step)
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
    body = cut(body, np.maximum(lens - 1.0, np.abs(w) - design.lens_thick / 2 - 0.05), 0.15)
    skull = head.on(g)
    pad = np.maximum(ball(g, (108.5, 17.2, 49.5), (5.4, 5.0, 9.5)), 0.8 - lens)
    body = join(body, pad, 3.0)
    return g, cut(body, skull - 0.35, 0.4).astype(np.float32)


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
    touch = 0.70
    held = np.max(y[(s > 0.62) & (s < 0.9)])
    line = np.where(s < touch, hy + 0.4 + (held - hy - 0.4) * (3 * (s / touch) ** 2 - 2 * (s / touch) ** 3) * 0.55
                    + (held - hy - 0.4) * (s / touch) * 0.45, held)
    line = np.maximum(line, y)
    for _ in range(12):
        line = np.maximum(np.r_[line[0], (line[:-2] + 2 * line[1:-1] + line[2:]) / 4, line[-1]], y)
    line = line - 1.2 * np.clip((s - 0.9) / 0.1, 0, 1) ** 2 * (y < line - 1.5)
    path = np.stack([x, line, z], 1)
    return path, low(s), thin(s)


def settled(path, build, head, room=0.3):
    """Moves a path outwards until the part built on it clears the bone everywhere."""
    path = path.copy()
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
        path[:, 1] += push * 1.1 + 0.02 * (push > 0)
    return path


def hinge(design):
    """Barrel hinge on the inner side of the joint, with its screw."""
    hy, hz = design.hinge
    x = float(front(hy, hz)) + 8.9
    y = hy - 2.6 if design.pads == "acetate" else hy - 1.2
    r = 1.45 if design.pads == "acetate" else 1.1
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
    hy, hz = design.hinge
    out = []
    for dy, dz in ((-0.6, 1.7), (-0.6, -1.7)):
        y, z = hy + dy, hz + dz
        x = float(front(y, z)) - design.depth / 2 - 0.62
        out.append(rod([(x + 0.55, y, z), (x - 0.12, y, z)], 0.95, 18, (0, 0, 1), 1.5))
    return out


def fused(meshes):
    v, f, k = [], [], 0
    for a, b in meshes:
        v.append(a)
        f += [tuple(i + k for i in q) for q in b]
        k += len(a)
    return np.concatenate(v), f


def flipped(v, f):
    return v * (1, -1, 1), [q[::-1] for q in f]


def wire_front(design, head):
    """Titanium brow bar, bridge, end pieces and adjustable nose pads for the half-rim design."""
    top = grown(design.lens, 0.55)
    hy, hz = design.hinge
    c = design.lens.mean(0)
    a = np.arctan2(top[:, 1] - c[1], top[:, 0] - c[0])
    arc = top[(a > np.radians(8)) & (a < np.radians(168))]
    arc = arc[np.argsort(arc[:, 0])]
    keep = arc[(arc[:, 1] > 63)]
    order = np.argsort(np.unwrap(np.arctan2(keep[:, 1] - c[1], keep[:, 0] - c[0])))[::-1]
    keep = keep[order][::6]
    path = np.stack([front(keep[:, 0], keep[:, 1]), keep[:, 0], keep[:, 1]], 1)
    s = np.linspace(0, 1, len(path))
    tall = 0.9 + 0.75 * np.sin(np.pi * s) ** 0.7
    bar_mesh = loft(path, np.full(len(path), 1.55), tall, (-1, 0, 0), 4, 20)
    metal = []
    for z0, lift, r in ((72.6, 2.0, 1.25), (64.4, 2.6, 0.95)):
        y0 = 19.6 if z0 > 70 else 21.4
        pts = [(float(front(y, z)) - 0.2, y, z) for y, z in ((-y0, z0), (-y0 * 0.55, z0 + lift * 0.8), (0, z0 + lift), (y0 * 0.55, z0 + lift * 0.8), (y0, z0))]
        metal.append(rod(pts, r, 48, (-1, 0, 0), 1.35))
    x1 = float(front(hy - 3.5, hz))
    corner = curve([(x1 - 0.1, hy - 4.5, hz), (float(front(hy, hz)) + 0.2, hy - 0.4, hz), (float(front(hy, hz)) + 3.0, hy + 0.7, hz), (float(front(hy, hz)) + 8.2, hy + 0.7, hz)], 28)
    half = [bar_mesh, loft(corner, np.linspace(2.6, 3.4, 28), np.full(28, 1.05), (0, 0, 1), 4, 20)]
    seat = None
    for z in (50.0,):
        y = np.arange(8, 40, 0.1)
        gap = head.gap(np.stack([np.full_like(y, 110.5), y, np.full_like(y, z)], -1))
        seat = float(y[np.nonzero(gap > 0.45)[0][0]]) + 1.0
    lens_y = 23.0
    half.append(rod([(float(front(lens_y, 60)) + 0.6, lens_y, 60.0), (float(front(lens_y, 58)) + 3.6, lens_y + 0.4, 58.5), (108.6, seat + 2.6, 54.0), (110.0, seat + 1.4, 51.0)], 0.62, 30, (0, 1, 0)))
    zs = np.linspace(44.6, 55.4, 14)
    line = []
    for z in zs:
        y = np.arange(6, 40, 0.1)
        gap = head.gap(np.stack([np.full_like(y, 110.5), y, np.full_like(y, z)], -1))
        line.append(float(y[np.nonzero(gap > 0.4)[0][0]]) + 1.25)
    line = np.polyval(np.polyfit(zs, line, 1), zs)
    pad_of = lambda p: loft(p, 2.9 * np.sin(np.linspace(0.55, np.pi - 0.55, 14)) ** 0.6, np.full(14, 0.95), (1, 0, 0), 2.4, 20)
    pad = pad_of(settled(np.stack([np.full(14, 110.5), line, zs], 1), pad_of, head, 0.15))
    screws = [rod([(float(front(y, z)) - 1.9 + 0.2, y, z), (float(front(y, z)) - 2.35, y, z)], 0.9, 18, (0, 0, 1)) for y, z in ((66.0, hz - 0.2),)]
    return metal, half, pad, screws


def fitted(name, head, step=0.3):
    """Everything one design needs: solids to turn into quads, and finished quad parts with their material names."""
    d = DESIGNS[name]
    solids, parts, uvs = {}, {}, {}
    if d.rim is not None:
        solids["Front"] = plate(d, head, step)
        for side, flip in (("R", False), ("L", True)):
            studs = fused(rivets(d))
            parts[f"Rivets.{side}"] = (*(flipped(*studs) if flip else studs), "Metal")
    else:
        metal, half, pad, screws = wire_front(d, head)
        whole = fused(metal + half + [flipped(*m) for m in half])
        parts["Front"] = (*whole, "Titanium")
        for side, flip in (("R", False), ("L", True)):
            parts[f"Pad.{side}"] = (*(flipped(*pad) if flip else pad), "Rubber")
            studs = fused(screws)
            parts[f"Rivets.{side}"] = (*(flipped(*studs) if flip else studs), "Metal")
    path, tall, thin = temple_path(d, head)
    snug = 0.0 if d.rim is not None else 0.35
    arm_of = lambda p, more=0.0: loft(p, tall + more, thin + more, (0, 0, 1), 3.4 if d.rim is not None else 4.5, 28)
    path = settled(path, lambda p: arm_of(p, snug), head)
    arm = arm_of(path)
    joint = fused(hinge(d))
    v, f, uv = pane(d.lens, d.lens_thick, d.facet, -0.7 if d.rim is not None else 0.0)
    for side, flip in (("R", False), ("L", True)):
        parts[f"Temple.{side}"] = (*(flipped(*arm) if flip else arm), "Acetate" if d.rim is not None else "Titanium")
        parts[f"Hinge.{side}"] = (*(flipped(*joint) if flip else joint), "Metal")
        parts[f"Lens.{side}"] = (*(flipped(v, f) if flip else (v, f)), "Lens")
        uvs[f"Lens.{side}"] = uv
        if d.rim is None:
            cut_at = int(0.78 * len(path))
            tip = loft(path[cut_at:] , tall[cut_at:] + 0.35, thin[cut_at:] + 0.35, (0, 0, 1), 3, 24)
            parts[f"Tip.{side}"] = (*(flipped(*tip) if flip else tip), "Rubber")
    parts = {k: (seated(v), f, m) for k, (v, f, m) in parts.items()}
    return solids, parts, uvs
