"""Velo's classic black sunglasses, fitted to the finished face. Drawn millimetres (see velo.py).

Drawn at the size of a human pair; SCALE and SEAT bring the finished pair to where it rests on the snout.
Every part is laid out directly as quads, so that reflections run clean along the acetate.
"""
from dataclasses import dataclass
import numpy as np
from scipy.interpolate import PchipInterpolator, RegularGridInterpolator, splev, splprep
from scipy.ndimage import gaussian_filter1d, maximum_filter1d

FRONT_X, FRONT_Z = 103.5, 57.0
SCALE = 0.84
SEAT = np.array([76.0 - SCALE * FRONT_X, 0.0, 47.0 - SCALE * FRONT_Z])

REST, TIP = (158.0, 47.0), (177.0, 32.0)


def seated(v):
    """From eyewear coordinates to the skull."""
    return np.asarray(v, float) * SCALE + SEAT


def front(y, z):
    """The surface on which lenses and rims lie: wrapped around the face, gently domed, lower edge tucked in."""
    return FRONT_X + 0.0026 * y ** 2 + 0.0022 * (z - FRONT_Z) ** 2 - 0.11 * (z - FRONT_Z)


def evenly(p, count):
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    return np.stack([np.interp(np.linspace(0, s[-1], count), s, p[:, i]) for i in (0, 1)], 1)


def soft(points, count=720):
    """Closed smooth outline through (y, z) points."""
    p = np.array(points + points[:1], float).T
    tck, _ = splprep(p, s=0.6, per=True)
    return evenly(np.array(splev(np.linspace(0, 1, 3000), tck)).T, count + 1)[:-1]


def drawn_half(runs, blunt=0.55, step=0.05):
    """One half of a mirrored outline from the top of the bridge to its underside: smooth runs that meet in small round corners."""
    line = []
    for run in runs:
        p = np.array(run, float)
        s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
        tck, _ = splprep(p.T, u=s, s=0.04 * len(p), k=min(3, len(p) - 1))
        line.append(np.array(splev(np.linspace(0, s[-1], 400), tck)).T)
    p = np.concatenate(line)
    p = p[np.r_[True, np.hypot(*np.diff(p, axis=0).T) > 1e-6]]
    p = evenly(p, int(np.hypot(*np.diff(p, axis=0).T).sum() / step))
    whole = np.concatenate([p, p[-2:0:-1] * (-1, 1)])
    whole = gaussian_filter1d(whole, blunt / step, axis=0, mode="wrap")
    return whole[: len(p)] * np.where(np.arange(len(p)) % (len(p) - 1) == 0, 0, 1)[:, None] ** (1, 0)


@dataclass
class Design:
    lens: np.ndarray
    rim: np.ndarray
    depth: float
    hinge: tuple
    joint: float
    temple: list
    lens_thick: float = 2.0
    lens_ahead: float = 0.8


DESIGNS = {
    "Wayfarer": Design(
        soft([(17.8, 66.5), (21, 71.6), (29, 73.8), (40, 74.6), (50, 73.9), (58.6, 71.4), (62.6, 65.4), (62.8, 53.2), (59.8, 40.6), (52.4, 33.4),
              (40.4, 31.4), (29.2, 34.2), (22.2, 45), (18.4, 57.6)]),
        drawn_half([
            [(0, 73.4), (9, 73.8), (17, 76.2), (27, 78.8), (38, 80.2), (48, 80), (58.6, 78.4), (67.2, 76.2), (75.2, 73.8)],
            [(75.2, 73.8), (75.6, 69), (75.2, 63.4)],
            [(75.2, 63.4), (72.4, 61.2), (70.6, 57), (69.2, 50.6), (67.2, 43.6), (64.4, 36), (58.8, 30.2), (49.4, 27.4), (40.2, 26.8), (31.4, 29),
             (25, 34), (19.8, 41.4), (15.2, 50), (11, 57), (6.6, 61.2), (0, 62.6)]]),
        5.4, (73.2, 68.5), 8.4, [(0, 5.3, 2.2), (0.3, 5.2, 2.0), (0.6, 4.5, 1.8), (0.8, 4.3, 1.8), (0.92, 4.7, 1.9), (0.965, 4.5, 1.85), (0.985, 3.7, 1.7), (0.996, 2.5, 1.5), (1, 1.7, 1.3)]),
}


def outward(outline):
    d = np.roll(outline, -3, 0) - np.roll(outline, 3, 0)
    n = np.stack([d[:, 1], -d[:, 0]], 1) / np.hypot(*d.T)[:, None]
    q = np.roll(outline, -1, 0)
    return n * np.sign(np.sum(outline[:, 0] * q[:, 1] - outline[:, 1] * q[:, 0]))


def grown(outline, by):
    """An outline moved outwards by a distance."""
    return outline + outward(outline) * by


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


def pane(outline, thick, ahead, cells=44):
    """A lens as an even square grid pulled onto its outline, front, back and edge in one closed mesh."""
    o = grown(outline, 0.7)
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
    out = front(y, z) - ahead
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


def ledge(v, low, high):
    t = np.clip((v - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def behind(y, z):
    """How far the back of the front reaches towards the head: end pieces that carry the hinges, and moulded nose pads."""
    block = 5.0 * ledge(y, 65.6, 68.6) * ledge(z, 59.5, 62.5)
    pad = 3.4 * np.exp(-(((y - 17.5 - 0.42 * (50 - z)) / 3.4) ** 2) - ((z - 48) / 7.5) ** 2)
    return block + pad


def opening(design):
    """The space for the nose between the rims, in drawn millimetres and left open below the rims."""
    p = evenly(design.rim, 1400)
    p = p[int(np.argmin(p[:, 1])):]
    p = np.concatenate([[(120, -60), (120, p[0, 1] - 1.6), (p[0, 0] + 4, p[0, 1] - 1.6)], p])
    return np.concatenate([p, p[::-1] * (-1, 1)]) * SCALE + SEAT[1:]


def plate(design, around=300, bridge=16, bevel=1.25, layers=6, rows=7):
    """The acetate front: bands of quads follow every edge around its bevel, an even web fills the face between them."""
    half = evenly(design.rim, around)
    out = outward(np.concatenate([half, half[-2:0:-1] * (-1, 1)]))[:around]
    out[[0, -1], 0] = 0
    out /= np.hypot(*out.T)[:, None]
    deep = bevel * (1 - np.cos(np.linspace(0, np.pi / 2, layers)))
    edge = np.stack([half - out * d for d in deep], 1)
    core = edge[:, -1]
    middle = np.stack([np.zeros(bridge), np.linspace(core[-1, 1], core[0, 1], bridge + 2)[1:-1]], 1)
    ring = np.concatenate([core, middle])
    c = (design.lens.min(0) + design.lens.max(0)) / 2
    turn = lambda p: np.unwrap(np.arctan2(p[:, 1] - c[1], p[:, 0] - c[0]))
    want = turn(ring)
    lap = np.sign(want[-1] - want[0]) * 2 * np.pi
    drift = want - np.linspace(want[0], want[0] + lap, len(want), endpoint=False)
    want = want - drift + gaussian_filter1d(drift, 14, mode="wrap")
    lens = design.lens if np.sign(np.diff(turn(design.lens)).sum()) == np.sign(lap) else design.lens[::-1]
    spots, normal = turn(lens), outward(lens)
    pick = lambda v: np.stack([np.interp((np.sign(lap) * (want - spots[0])) % (2 * np.pi), np.r_[np.sign(lap) * (spots - spots[0]), 2 * np.pi],
                                         np.r_[v[:, i], v[0, i]]) for i in (0, 1)], 1)
    hole, away = pick(lens), pick(normal)
    away /= np.hypot(*away.T)[:, None]
    inner = np.stack([hole + away * d for d in deep], 1)
    t = np.linspace(0, 1, rows)[None, :, None]
    web = ring[:, None] * (1 - t) + inner[:, -1][:, None] * t
    lift = np.sqrt(np.maximum(bevel ** 2 - (bevel - deep) ** 2, 0)) - bevel
    full = np.zeros(rows)
    patches = []

    def sheet(p, sink, closed, back):
        y, z = p[..., 0], p[..., 1]
        x = front(y, z) + (design.depth / 2 + sink + behind(y, z) if back else -design.depth / 2 - sink)
        patches.append((np.stack([x, y, z], -1), closed))
        return patches[-1][0]

    for p, sink, closed in ((edge, lift, False), (web, full, True), (inner, lift, True)):
        for back in (False, True):
            sheet(p, sink[None], closed, back)
    for k, closed in ((0, False), (4, True)):
        a, b = patches[k][0][:, 0], patches[k + 1][0][:, 0]
        patches.append((a[:, None] + (b - a)[:, None] * np.linspace(0, 1, 7)[None, :, None], closed))
    v, f, n = [], [], 0
    for p, closed in patches:
        i, j = p.shape[:2]
        for way in (1, -1):
            v.append(p.reshape(-1, 3) * (1, way, 1))
            f += [(n + a * j + b, n + (a + 1) % i * j + b, n + (a + 1) % i * j + b + 1, n + a * j + b + 1)
                  for a in range(i if closed else i - 1) for b in range(j - 1)]
            n += i * j
    v = np.concatenate(v)
    _, first, index = np.unique(np.round(v, 4) + 0.0, axis=0, return_index=True, return_inverse=True)
    index = index.ravel()
    return v[first], [tuple(index[k] for k in q) for q in f]


def temple_path(design, head):
    """Straight arm from the hinge that settles on the side of the skull and drops behind it."""
    hy, hz = design.hinge
    start = float(front(hy, hz)) + design.joint
    low = PchipInterpolator(*zip(*[(k, h) for k, h, _ in design.temple]))
    thin = PchipInterpolator(*zip(*[(k, t) for k, _, t in design.temple]))
    s = np.r_[np.linspace(0, 0.95, 90), np.linspace(0.956, 1, 16)]
    (rest_x, rest_z), (tip_x, tip_z) = ((np.array(p) - SEAT[::2]) / SCALE for p in (REST, TIP))
    x = np.interp(s, [0, 0.80, 0.9, 1], [start, rest_x, (rest_x + tip_x) / 2, tip_x])
    bend = np.clip((s - 0.66) / 0.34, 0, 1)
    z = hz - (hz - rest_z) * np.clip(s / 0.80, 0, 1) - (rest_z - tip_z) * bend ** 2
    x, z = (gaussian_filter1d(k, 3, mode="nearest") for k in (x - 3.0 * bend ** 3, z))
    y = np.full_like(s, 0.0)
    for i, (px, pz) in enumerate(zip(x, z)):
        reach = np.arange(20, 75, 0.25)
        height = np.linspace(-1, 1, 7) * float(low(s[i]))
        clear = np.min([head.gap(np.stack([np.full_like(reach, px), reach, np.full_like(reach, pz + h)], -1)) for h in height], 0)
        blocked = np.nonzero(clear < 0.35)[0]
        y[i] = (reach[blocked[-1]] if len(blocked) else 0) + float(thin(s[i])) + 0.3
    path = np.stack([x, taut(s, np.r_[hy, y[1:]]), z], 1)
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
    x = float(front(hy, hz)) + design.joint
    y, r = hy - 2.9, 1.45
    tall = design.temple[0][1] * 0.72
    out = []
    edges = np.linspace(-tall, tall, 6)
    for a, b in zip(edges[:-1], edges[1:]):
        out.append(rod([(x, y, hz + a + 0.08), (x, y, hz + b - 0.08)], r, 24, (1, 0, 0)))
    out.append(rod([(x, y, hz - tall - 0.7), (x, y, hz + tall + 0.7)], r * 0.62, 24, (1, 0, 0)))
    for way in (-1, 1):
        out.append(loft(np.linspace((x + way * 0.9, y + 0.35, hz), (x + way * 5.4, y + 0.5, hz), 6), np.full(6, tall * 0.8), np.full(6, 0.55), (0, 0, 1), 5, 16))
    return out


def stud(at, out, along, size):
    """A slim oval metal inlay with a softly domed face."""
    at, out, along = (np.array(k, float) for k in (at, out, along))
    out /= np.linalg.norm(out)
    along -= out * (along @ out)
    along /= np.linalg.norm(along)
    across = np.cross(out, along)
    a = np.linspace(0, 2 * np.pi, 32, endpoint=False)
    rings = [(1, -0.6), (1, 0.10), (0.97, 0.20), (0.86, 0.32), (0.62, 0.44), (0.32, 0.51), (0.1, 0.53)]
    v = np.concatenate([at + out * h + k * (np.outer(np.cos(a) * size[0], along) + np.outer(np.sin(a) * size[1], across)) for k, h in rings])
    f = [(i * 32 + j, i * 32 + (j + 1) % 32, (i + 1) * 32 + (j + 1) % 32, (i + 1) * 32 + j) for i in range(len(rings) - 1) for j in range(32)]
    return v, f + [tuple(range(31, -1, -1)), tuple(range((len(rings) - 1) * 32, len(rings) * 32))]


def studs(design, path, thin):
    """One inlay on the end piece, a smaller one behind the joint."""
    y, z = 69.2, 70.2
    slope = np.array([-1, front(y + 0.5, z) - front(y - 0.5, z), front(y, z + 0.5) - front(y, z - 0.5)])
    ahead = stud((front(y, z) - design.depth / 2, y, z), slope, (0, 1, 0), (2.5, 1.25))
    k = int(np.argmin(np.abs(path[:, 0] - path[0, 0] - 7.5)))
    way = path[k + 1] - path[k - 1]
    side = np.cross((0, 0, 1), way)
    return [ahead, stud(path[k] + side / np.linalg.norm(side) * thin[k] + (0, 0, 0.8), side, way, (1.9, 0.95))]


def lettering(path, thin, start=15.0):
    """Where the wordmark lies on the outer face of an arm: places, directions along, up and out, one per path point."""
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
    way = np.gradient(path, axis=0)
    way /= np.linalg.norm(way, axis=1)[:, None]
    out = np.cross((0, 0, 1), way)
    out /= np.linalg.norm(out, axis=1)[:, None]
    return dict(s=(s - start) * SCALE, at=seated(path + out * thin[:, None]), along=way, up=np.cross(way, out), out=out)


def fused(meshes):
    v, f, k = [], [], 0
    for a, b in meshes:
        v.append(a)
        f += [tuple(i + k for i in q) for q in b]
        k += len(a)
    return np.concatenate(v), f


def flipped(v, f):
    return v * (1, -1, 1), [q[::-1] for q in f]


def fitted(name, head):
    """Everything one pair needs: finished quad parts with their material names, lens coordinates and the place of the wordmark."""
    d = DESIGNS[name]
    path, tall, thin = temple_path(d, head)
    arm_of = lambda p: loft(p, tall, thin, (0, 0, 1), 6.0, 48)
    path = settled(resting(settled(path, arm_of, head), arm_of, head), arm_of, head, 0.4)
    arm, joint, metal = arm_of(path), fused(hinge(d)), fused(studs(d, path, thin))
    v, f, uv = pane(d.lens, d.lens_thick, d.lens_ahead)
    parts, uvs = {"Front": (*plate(d), "Acetate")}, {}
    for side, turn in (("R", lambda *m: m), ("L", flipped)):
        parts[f"Rivets.{side}"] = (*turn(*metal), "Metal")
        parts[f"Temple.{side}"] = (*turn(*arm), "Acetate")
        parts[f"Hinge.{side}"] = (*turn(*joint), "Metal")
        parts[f"Lens.{side}"] = (*turn(v, f), "Lens")
        uvs[f"Lens.{side}"] = uv
    parts = {k: (seated(v), f, m) for k, (v, f, m) in parts.items()}
    return dict(parts=parts, uvs=uvs, wordmark=lettering(path, thin))
