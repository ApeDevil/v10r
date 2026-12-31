"""Finishes the clothes on the draped cloth: folds, bands, hood, pouch, strings, pockets, seams: garments.py <folder>.

Every part is a mesh in the neutral stance with one weight row per point. Parts that lie on the cloth take their weights from it,
so they follow it in every pose.
"""
import pathlib
import pickle
import sys
import numpy as np
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from scipy.ndimage import map_coordinates
from scipy.spatial import cKDTree

sys.path[:0] = [str(pathlib.Path(__file__).parents[1])]
import cloth  # noqa: E402
from cloth import ARM, BAND, CUFF_TOP, FOREARM, HEM, TAIL_HOLE, both, rims, smoothstep  # noqa: E402
from plan import unit  # noqa: E402

BONES = ["Hips", "Dorsal.03", "Chest", "UpperArm.R", "UpperArm.L", "Forearm.R", "Forearm.L", "Thigh.R", "Thigh.L", "Drawstring.R", "Drawstring.L"]
FONT = "/usr/share/fonts/opentype/inter/InterDisplay-BoldItalic.otf"
parts = {}



def subdivided(v, f):
    """One Catmull-Clark step; rims stay on their curve."""
    e = np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 3]], f[:, [3, 0]]]), 1)
    u, back, n = np.unique(e, axis=0, return_inverse=True, return_counts=True)
    back = back.reshape(4, -1).T
    centre = v[f].mean(1)
    around = np.zeros((len(u), 3))
    np.add.at(around, back.ravel(), np.repeat(centre, 4, 0))
    middle = v[u].mean(1)
    edge = np.where((n == 2)[:, None], (middle * 2 + around) / 4, middle)
    deg = np.bincount(f.ravel(), minlength=len(v))
    face_sum, edge_sum, edge_n = np.zeros_like(v), np.zeros_like(v), np.bincount(u.ravel(), minlength=len(v))
    np.add.at(face_sum, f.ravel(), np.repeat(centre, 4, 0))
    np.add.at(edge_sum, u.ravel(), np.repeat(middle, 2, 0))
    k = deg[:, None]
    point = (face_sum / k + 2 * edge_sum / edge_n[:, None] + (k - 3) * v) / k
    rim = n == 1
    rim_sum, on = np.zeros_like(v), np.zeros(len(v), bool)
    np.add.at(rim_sum, u[rim].ravel(), np.repeat(middle[rim], 2, 0))
    on[u[rim].ravel()] = True
    point[on] = v[on] * 0.5 + rim_sum[on] * 0.25
    a, b = len(v), len(v) + len(u)
    quads = [np.stack([f[:, i], a + back[:, i], b + np.arange(len(f)), a + back[:, i - 1]], 1) for i in range(4)]
    return np.concatenate([point, edge, centre]), np.concatenate(quads)


def normals(v, f):
    f = np.asarray(f)
    n = np.cross(v[f[:, 2]] - v[f[:, 0]], v[f[:, -1]] - v[f[:, 1]])
    out = np.zeros_like(v)
    for i in range(f.shape[1]):
        np.add.at(out, f[:, i], n)
    return out / np.maximum(np.linalg.norm(out, axis=1), 1e-12)[:, None]


def grid_faces(rows, cols, closed=False):
    i = np.arange(rows * cols).reshape(rows, cols)
    if closed:
        i = np.concatenate([i, i[:, :1]], 1)
    return np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4)


_lattice = np.random.default_rng(634).standard_normal((3, 32, 32, 32))


def noise(q, seed=0):
    return map_coordinates(_lattice[seed % 3], (np.asarray(q, float) + 7.3 * seed).T, order=3, mode="grid-wrap")


def billow(q, seed=0):
    """Soft bulges between narrow creases, about 0 on average."""
    return np.minimum(np.abs(noise(q, seed)) ** 0.75, 1.6) - 0.72


class Surface:
    """A finished cloth: finds places on it and hands out its weights."""

    def __init__(self, v, f, w):
        self.v, self.f, self.w, self.n = v, f, w, normals(v, f)
        self.tree, self.near = BVHTree.FromPolygons(v.tolist(), f.tolist()), cKDTree(v)

    def ray(self, at, way):
        hit, n, _, _ = self.tree.ray_cast(Vector(at), Vector(way))
        assert hit is not None, (at, way)
        return np.array(hit)

    def smooth_normal(self, p):
        d, i = self.near.query(p, k=8)
        w = 1 / (d + 1e-3)
        return cloth.unit((self.n[i] * w[:, None]).sum(0))

    def weights(self, p):
        d, i = self.near.query(p, k=4)
        k = 1 / (d + 1e-4) ** 2
        return (self.w[i] * k[..., None]).sum(1) / k.sum(1)[:, None]


def add(name, garment, v, f, w, material, thick=0.0, smooth=1, uv=None, second=None):
    parts[name] = dict(garment=garment, points=np.asarray(v, float), faces=[tuple(map(int, q)) for q in f], weights=np.asarray(w, float),
                       material=material, thick=thick, smooth=smooth, uv=uv, second=second)


def tube_along(p, r, sides=8, ends=True):
    """A round cord through points."""
    p = np.asarray(p, float)
    r = np.broadcast_to(r, len(p))
    t = np.gradient(p, axis=0)
    t /= np.linalg.norm(t, axis=1)[:, None]
    a = np.cross(t, [0.31, 0.2, 0.93])
    a /= np.linalg.norm(a, axis=1)[:, None]
    b = np.cross(t, a)
    k = np.linspace(0, 2 * np.pi, sides, endpoint=False)
    v = p[:, None] + r[:, None, None] * (np.cos(k)[None, :, None] * a[:, None] + np.sin(k)[None, :, None] * b[:, None])
    f = [tuple(q) for q in grid_faces(len(p), sides, True)]
    if ends:
        f += [tuple(range(sides))[::-1], tuple(range((len(p) - 1) * sides, len(p) * sides))]
    return v.reshape(-1, 3), f


def braid(p, r=0.0225, sides=16, strands=4, pitch=0.105):
    """A braided cord: two families of strands that cross around it."""
    v, f = tube_along(p, r, sides)
    s = np.repeat(np.arange(len(p)) * np.linalg.norm(p[1] - p[0]), sides)
    k = np.tile(np.linspace(0, 2 * np.pi, sides, endpoint=False), len(p))
    a, b = (np.cos(strands * k + way * 2 * np.pi * s / pitch * strands / 2) for way in (1, -1))
    middle = np.repeat(p, sides, 0)
    return middle + (v - middle) * (1 + 0.22 * np.maximum(a, b) - 0.14)[:, None], f


def resampled(p, gap, closed=False):
    p = np.asarray(p, float)
    if closed:
        p = np.concatenate([p, p[:1]])
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    n = max(int(round(s[-1] / gap)), 2)
    at = np.linspace(0, s[-1], n + 1)
    return np.stack([np.interp(at, s, p[:, i]) for i in range(3)], 1)


threads = {}


def stitch(garment, surface, line, lift=0.002, shift=0.0, closed=False, size=0.028, gap=0.040, r=0.0042):
    """A row of thread along a line on the cloth; shift moves it sideways."""
    p = resampled(line, gap, closed)
    n = np.array([surface.smooth_normal(q) for q in p])
    t = np.gradient(p, axis=0)
    t /= np.linalg.norm(t, axis=1)[:, None]
    p = p + np.cross(n, t) * shift
    p = np.array([on_cloth(surface, q) for q in p]) + n * lift
    vs, fs = threads.setdefault(garment, ([], []))
    for a, way, up in zip(p[:-1], t, n):
        run = a + way * np.linspace(0, size, 4)[:, None] + up * np.array([-0.004, 0.002, 0.002, -0.004])[:, None]
        v, f = tube_along(run, r, 5)
        base = sum(map(len, vs))
        vs.append(v)
        fs += [tuple(i + base for i in q) for q in f]


def on_cloth(surface, p):
    q = surface.tree.find_nearest(Vector(p))[0]
    return np.array(q)


def seam(name, garment, surface, line, closed=False, r=0.011, material="Fleece"):
    """A narrow raised join of two pieces of cloth."""
    p = resampled(line, 0.04, closed)
    p = np.array([on_cloth(surface, q) + 0.002 * surface.smooth_normal(q) for q in p])
    v, f = tube_along(p, r, 6, not closed)
    add(name, garment, v, f, surface.weights(v), material)


def contour(v, f, value):
    """Lines where a value given at the points crosses zero, joined into chains."""
    hits = {}
    for q in f:
        s = value[q] > 0
        if s.all() or not s.any():
            continue
        cut = []
        for i in range(4):
            a, b = q[i], q[i - 1]
            if (value[a] > 0) != (value[b] > 0):
                cut.append((min(a, b), max(a, b)))
        if len(cut) == 2:
            hits.setdefault(cut[0], []).append(cut[1])
            hits.setdefault(cut[1], []).append(cut[0])
    place = lambda k: v[k[0]] + (v[k[1]] - v[k[0]]) * (value[k[0]] / (value[k[0]] - value[k[1]]))
    out, seen = [], set()
    for start in sorted(hits, key=lambda k: len(hits[k])):
        if start in seen:
            continue
        walk = [start]
        seen.add(start)
        while True:
            step = [n for n in hits[walk[-1]] if n not in seen]
            if not step:
                break
            walk.append(step[0])
            seen.add(step[0])
        if len(walk) > 6:
            line = np.array([place(k) for k in walk])
            for _ in range(6):
                line[1:-1] = line[1:-1] * 0.5 + (line[:-2] + line[2:]) * 0.25
            out.append((line, walk[0] in hits[walk[-1]] and len(walk) > 12))
    return out



def row(**k):
    return np.array([k.get(b.replace(".", "_"), 0.0) for b in BONES])


def settle(w, f, rounds):
    for _ in range(rounds):
        w = cloth.relaxed(w, f, 0.5)
    w = np.clip(w, 0, None)
    return w / w.sum(1)[:, None]


def torso_weights(z):
    chest, hips = smoothstep(4.15, 4.85, z), 1 - smoothstep(3.55, 4.25, z)
    return np.stack([hips, np.clip(1 - chest - hips, 0, 1), chest], 1)


def hoodie_weights(v, f):
    w = np.zeros((len(v), len(BONES)))
    w[:, :3] = torso_weights(v[:, 2])
    q = both(v)
    a, e = np.array(ARM["shoulder"]), np.array(ARM["elbow"])
    along = (q - a) @ unit(e - a)
    arm = smoothstep(-0.14, 0.20, cloth.torso_field(v) - cloth.sleeve_field(v)) * smoothstep(-0.22, 0.30, along)
    fore = smoothstep(-0.20, 0.20, (q - e) @ unit(unit(e - a) + FOREARM))
    right = v[:, 1] > 0
    w[:, :3] *= (1 - arm)[:, None]
    for upper, lower, side in ((3, 5, right), (4, 6, ~right)):
        w[side, upper] = (arm * (1 - fore))[side]
        w[side, lower] = (arm * fore)[side]
    return settle(w, f, 14)


def shorts_weights(v, f):
    w = np.zeros((len(v), len(BONES)))
    leg = smoothstep(0.02, 0.62, (3.38 - v[:, 2]) + 0.10 * (np.abs(v[:, 1]) - 0.4))
    r = smoothstep(-0.14, 0.14, v[:, 1])
    w[:, 0], w[:, 7], w[:, 8] = 1 - leg, leg * r, leg * (1 - r)
    return settle(w, f, 12)



def arm_place(v):
    """Distance along the arm from shoulder to wrist and the angle around it."""
    q = both(v)
    a, e, w = (np.array(ARM[k]) for k in ("shoulder", "elbow", "wrist"))
    d1, d2 = unit(e - a), unit(w - e)
    l1 = np.linalg.norm(e - a)
    s1, s2 = (q - a) @ d1, (q - e) @ d2
    second = (q - e) @ unit(d1 + d2) > 0
    s = np.where(second, l1 + s2, s1)
    c = np.where(second[:, None], e + s2[:, None] * d2, a + s1[:, None] * d1)
    way = q - c
    front, side = np.array([-1.0, 0, 0]), np.array([0, 0.8, 0.6])
    return s, np.arctan2(way @ side, way @ front)


def hoodie_folds(v, n):
    s, turn = arm_place(v)
    side = np.where(v[:, 1] > 0, 0.0, 11.0)
    arm = smoothstep(0.02, 0.22, cloth.torso_field(v) - cloth.sleeve_field(v))
    cuff = -cloth.beyond("Hoodie", v)[2]
    free_cuff = smoothstep(CUFF_TOP - 0.02, CUFF_TOP + 0.12, cuff)
    skew = s + 0.10 * np.sin(turn + side) + 0.05 * np.sin(2 * turn + 1.3)
    rings = billow(np.stack([skew / 0.155, 0.85 * np.cos(turn) + side, 0.85 * np.sin(turn)], 1), 0)
    fine = billow(np.stack([skew / 0.085, 1.5 * np.cos(turn), 1.5 * np.sin(turn) + side], 1), 1)
    much = 0.034 + 0.046 * smoothstep(0.75, 1.5, s) + 0.026 * np.exp(-((s - 1.05) / 0.2) ** 2)
    d = arm * free_cuff * (much * rings + 0.010 * fine)
    phi = np.arctan2(v[:, 1], -v[:, 0])
    z = v[:, 2]
    body = (1 - arm) * smoothstep(BAND + 0.02, BAND + 0.16, z) * smoothstep(0.05, 0.4, -cloth.beyond("Hoodie", v)[1])
    low = 1 - smoothstep(3.9, 4.7, z)
    swag = z + 0.34 * np.abs(v[:, 1]) + 0.05 * np.sin(3 * phi)
    d += body * (0.040 * low + 0.016) * billow(np.stack([swag / 0.24, 2.0 * np.cos(phi), 2.0 * np.sin(phi)], 1), 2)
    pull = np.exp(-(((np.abs(v[:, 1]) - 0.88) / 0.24) ** 2 + ((z - 5.05) / 0.42) ** 2))
    d += (1 - arm) * pull * 0.044 * billow(np.stack([(z + 0.9 * np.abs(v[:, 1])) / 0.20, 1.4 * v[:, 0], np.sign(v[:, 1])], 1), 4)
    d += body * 0.022 * low * billow(np.stack([phi * 3.2, z / 0.45, 0 * z], 1), 5)
    tight = np.exp(-(((z - BAND) / 0.028) ** 2)) * (1 - arm) + arm * np.exp(-(((cuff - CUFF_TOP) / 0.028) ** 2))
    return v + n * (d - 0.022 * tight)[:, None]


def wrapped(u):
    """Lets the angle run on within a face instead of jumping back at the seam."""
    return u + np.round(u[:, :1] - u)


def make_hoodie(raw):
    v, f = subdivided(raw["points"], raw["faces"])
    w = hoodie_weights(v, f)
    v = hoodie_folds(v, normals(v, f))
    v, f = subdivided(v, f)
    w = hoodie_weights(v, f)
    middle = v[f].mean(1)
    b = -cloth.beyond("Hoodie", middle)
    rib = (b[0] < BAND - HEM) | (b[2] < CUFF_TOP) & (np.abs(middle[:, 1]) > 1.2)
    _, turn = arm_place(v)
    hem = np.arctan2(v[:, 1], -v[:, 0] + 0.02)
    cuffs = np.abs(v[:, 1]) > 1.2
    u = np.where(cuffs, turn / (2 * np.pi) * 34, hem / (2 * np.pi) * 120)
    turns = np.where(cuffs, 34, 120)[f]
    uv = np.stack([wrapped(u[f] / turns) * turns, v[f][..., 2]], -1)
    add("Hoodie", "Hoodie", v, f, w, "Fleece", 0.034, 0, uv.reshape(-1, 2), ("Knit", rib))
    s = Surface(v, f, w)
    gap = cloth.torso_field(v) - cloth.sleeve_field(v)
    n = 0
    for line, closed in contour(v, f, np.where(np.abs(v[:, 1]) > 0.3, gap, -1.0)):
        if len(line) > 60:
            n += 1
            seam(f"Hoodie.Armhole.{n}", "Hoodie", s, line, closed)
            stitch("Hoodie", s, line, shift=0.035, closed=closed)
    for level, name in ((BAND, "Hem"),):
        for line, closed in contour(v, f, np.where(np.abs(v[:, 1]) < 1.15, v[:, 2] - level, 1.0)):
            stitch("Hoodie", s, line, shift=0.028, closed=closed)
            stitch("Hoodie", s, line, shift=0.052, closed=closed)
    b = -cloth.beyond("Hoodie", v)
    for line, closed in contour(v, f, np.where(np.abs(v[:, 1]) > 1.2, b[2] - CUFF_TOP, 1.0)):
        stitch("Hoodie", s, line, shift=0.028, closed=closed)
        stitch("Hoodie", s, line, shift=-0.028, closed=closed)
    return s


def body_axis(z):
    return np.array([0.0, 0.0, z])


def front_point(s, y, z, wide=1.0):
    """Where the cloth is, seen from inside the body towards the front at that side and height."""
    a = np.arcsin(np.clip(y / wide, -0.99, 0.99))
    return s.ray(body_axis(z), (-np.cos(a), np.sin(a), 0))


POUCH_LOW, POUCH_BEND, POUCH_TOP = 3.80, 4.06, 4.80


def pouch_half(z):
    t = np.clip((z - POUCH_BEND) / (POUCH_TOP - POUCH_BEND), 0, 1)
    return 0.87 - 0.31 * (t ** 0.85) - 0.03 * np.sin(np.pi * t)


def make_pouch(s):
    rows, cols = 34, 60
    zs, us = np.linspace(POUCH_LOW, POUCH_TOP, rows), np.linspace(-1, 1, cols)
    at = lambda u, z, lift: (lambda p: p + lift * s.smooth_normal(p))(front_point(s, u * pouch_half(z), z))
    p = np.zeros((rows, cols, 3))
    for i, z in enumerate(zs):
        for j, u in enumerate(us):
            open_edge = smoothstep(POUCH_BEND - 0.02, POUCH_BEND + 0.15, z) * (1 - smoothstep(0.90, 1.0, (z - POUCH_BEND) / (POUCH_TOP - POUCH_BEND)))
            sewn = min(smoothstep(0, 0.10, z - POUCH_LOW), smoothstep(0, 0.10, POUCH_TOP - z), max(smoothstep(0, 0.12, (1 - abs(u)) * 0.8), 0.9 * open_edge))
            p[i, j] = at(u, z, 0.024 + 0.062 * sewn)
    for _ in range(4):
        p[1:-1, 1:-1] = p[1:-1, 1:-1] * 0.5 + (p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]) * 0.125
    v, f = p.reshape(-1, 3), grid_faces(rows, cols)
    if (normals(v, f)[:, 0]).mean() > 0:
        f = f[:, ::-1]
    n = normals(v, f)
    k = np.stack([v[:, 2] / 0.24 + 0.4 * np.abs(v[:, 1]), v[:, 1] / 0.5, 0 * v[:, 0]], 1)
    v = v + n * (0.012 * billow(k, 7))[:, None]
    w = s.weights(v)
    add("Hoodie.Pouch", "Hoodie", v, f, w, "Fleece", 0.030, 1)
    own = Surface(v, f, w)
    p = v.reshape(rows, cols, 3)
    for k, twice in ((2, True), (cols - 3, True)):
        stitch("Hoodie", own, p[:, k])
        stitch("Hoodie", own, p[:, k + (2 if k < 9 else -2)])
    stitch("Hoodie", own, p[-2, 1:-1])
    stitch("Hoodie", own, p[1, 1:-1])


def make_hood(s, raw):
    """The hood lying on the back: a soft roll around the neck that grows into a hanging bag behind it."""
    loop = max((r for r in rims(np.array(parts["Hoodie"]["faces"]))), key=lambda r: s.v[r, 2].mean())
    ring = s.v[loop]
    centre = np.array([0.17, 0.0])
    ang = np.arctan2(ring[:, 1], -(ring[:, 0] - centre[0]))
    order = np.argsort(ang)
    ang, rad, high = ang[order], np.hypot(ring[order, 0] - centre[0], ring[order, 1]), ring[order, 2]
    n = 128
    th = np.linspace(-np.pi, np.pi, n, endpoint=False)
    rad = np.interp(th, ang, rad, period=2 * np.pi)
    high = np.interp(th, ang, high, period=2 * np.pi)
    a = np.abs(th)
    # front, half way to the side, side, half way to the back, back
    knots = np.radians([0, 40, 90, 135, 180])
    from scipy.interpolate import PchipInterpolator
    along = lambda *k: PchipInterpolator(knots, k)(a)
    rim_r, rim_z = rad + along(-0.03, 0.0, -0.03, 0.05, 0.14), 5.98 + 0.40 * np.clip(a / np.radians(85), 0, 1) ** 0.72 + along(0, 0, 0.0, 0.03, 0.05)
    far_r, far_z = rad + along(0.10, 0.15, 0.20, 0.32, 0.43), along(5.93, 6.05, 6.12, 6.13, 6.10)
    low_r, low_z = rad + along(0.09, 0.15, 0.24, 0.40, 0.36), along(5.78, 5.80, 5.81, 5.66, 5.30)
    foot_r, foot_z = rad + along(0.00, 0.02, 0.04, 0.10, 0.12), along(5.72, 5.76, 5.80, 5.60, 5.32)
    thick = 0.055
    rows = [
        (rad - 0.05, high - 0.03),
        ((rad - 0.05) * 0.5 + (rim_r - thick) * 0.5 + 0.01, high * 0.5 + rim_z * 0.5),
        (rim_r - thick * 0.95, rim_z - 0.07),
        (rim_r - thick * 0.45, rim_z - 0.005),
        (rim_r + thick * 0.45, rim_z),
        (rim_r + thick * 1.05, rim_z - 0.06),
        (rim_r * 0.42 + far_r * 0.58 + 0.03, rim_z * 0.45 + far_z * 0.55),
        (far_r, far_z),
        (far_r * 0.45 + low_r * 0.55 + 0.025, far_z * 0.45 + low_z * 0.55),
        (low_r, low_z),
        (low_r * 0.5 + foot_r * 0.5, low_z * 0.5 + foot_z * 0.5 - 0.035),
        (foot_r, foot_z + 0.03),
    ]
    from scipy.interpolate import CubicSpline
    key = np.array([[r, z] for r, z in rows])
    k = np.arange(len(rows))
    prof = CubicSpline(k, key, axis=0)(np.linspace(0, len(rows) - 1, 56))
    m = len(prof)
    x = centre[0] - prof[:, 0] * np.cos(th)
    y = prof[:, 0] * np.sin(th)
    behind = smoothstep(np.radians(100), np.radians(175), a)
    z = prof[:, 1]
    drop = np.clip((5.95 - z) / 0.6, 0, 1)
    y = y * (1 - 0.18 * drop * behind)
    v = np.stack([x, y, z], -1).reshape(-1, 3)
    f = grid_faces(m, n, True)
    if ((normals(v, f)[m // 2 * n:(m // 2 + 1) * n]) * (v[m // 2 * n:(m // 2 + 1) * n] - [centre[0], 0, 6.1])).sum() < 0:
        f = f[:, ::-1]
    nn = normals(v, f)
    row_at = np.repeat(np.linspace(0, len(rows) - 1, m), n)
    turn = np.tile(th, m)
    outer = smoothstep(5.2, 6.4, row_at) * (1 - smoothstep(10.2, 11, row_at))
    inner = 1 - smoothstep(1.2, 2.2, row_at)
    back = np.tile(behind, m)
    d = outer * (0.030 + 0.024 * back) * billow(np.stack([row_at / 1.5 + 1.2 * np.abs(np.sin(turn)), 1.8 * np.cos(turn), 1.8 * np.sin(turn)], 1), 8)
    d += outer * 0.014 * billow(np.stack([row_at / 4, 5 * turn / np.pi, 0 * turn], 1), 9) + inner * 0.012 * billow(np.stack([row_at, 4 * turn / np.pi, 0 * turn], 1), 10)
    d -= outer * back * 0.030 * np.exp(-((np.abs(np.abs(turn) - np.pi) / 0.035) ** 2))
    front_cut = np.exp(-((turn / 0.045) ** 2)) * smoothstep(1, 3, row_at)
    d -= 0.030 * front_cut
    v = v + nn * d[:, None]
    for i in np.nonzero(row_at > 6.0)[0]:
        q, qn, _, _ = s.tree.find_nearest(Vector(v[i]))
        off = (v[i] - np.array(q)) @ s.smooth_normal(np.array(q))
        if off < 0.03 and row_at[i] < 10.6:
            v[i] = np.array(q) + 0.03 * s.smooth_normal(np.array(q))
    w = np.tile(row(Chest=1.0), (len(v), 1))
    add("Hoodie.Hood", "Hoodie", v, f, w, "Fleece", 0.0, 1)
    own = Surface(v, f, w)
    grid = v.reshape(m, n, 3)
    line = lambda r: grid[int(round(r / (len(rows) - 1) * (m - 1)))]
    stitch("Hoodie", own, line(5.55), closed=True)
    stitch("Hoodie", own, line(5.95), closed=True)
    centre_line = grid[int(5.2 / 11 * m):int(9.6 / 11 * m), 0]
    for shift in (-0.032, 0.032):
        stitch("Hoodie", own, centre_line, shift=shift)
    return own


def make_strings(s, hood):
    for side, way in (("R", 1), ("L", -1)):
        top = None
        y = way * 0.215
        for z in np.linspace(6.06, 5.9, 9):
            hit = hood.tree.ray_cast(Vector((-3, y, z)), Vector((1, 0, 0)))[0]
            if hit is not None:
                top = np.array(hit)
                break
        zs = np.linspace(top[2], 5.18, 30)
        p = []
        for i, z in enumerate(zs):
            t = i / 29
            yy = y * (1 + 0.10 * np.sin(2.4 * t + way) * t)
            hits = [h[0].x for h in (x.tree.ray_cast(Vector((-3, yy, z)), Vector((1, 0, 0))) for x in (s, hood)) if h[0] is not None]
            p.append((min(hits) - 0.030, yy, z))
        p = np.array(p)
        for _ in range(5):
            p[1:-1, 0] = np.minimum(p[1:-1, 0], (p[:-2, 0] + p[2:, 0]) / 2)
        p = np.concatenate([[top + (0.05, 0, 0.012)], [top + (-0.012, 0, 0.008)], p[1:]])
        v, f = braid(resampled(p, 0.0075))
        w = np.zeros((len(v), len(BONES)))
        w[:, BONES.index(f"Drawstring.{side}")] = 1
        add(f"Hoodie.String.{side}", "Hoodie", v, f, w, "Cord", 0, 0)
        end = p[-1]
        t = unit(p[-1] - p[-3])
        run = end + t * np.array([-0.07, -0.065, 0.0, 0.085, 0.10, 0.105])[:, None]
        v, f = tube_along(run, np.array([0.024, 0.0285, 0.0285, 0.0285, 0.025, 0.012]), 14)
        w = np.zeros((len(v), len(BONES)))
        w[:, BONES.index(f"Drawstring.{side}")] = 1
        add(f"Hoodie.Aglet.{side}", "Hoodie", v, f, w, "Aglet")
        k = np.linspace(0, 2 * np.pi, 25)[:-1]
        n = hood.smooth_normal(top)
        a = unit(np.cross(n, (0, 0, 1)))
        b = np.cross(n, a)
        ring = top + n * 0.004 + 0.036 * (np.cos(k)[:, None] * a + np.sin(k)[:, None] * b)
        i, j = np.meshgrid(np.arange(24), np.arange(8), indexing="ij")
        q = np.linspace(0, 2 * np.pi, 9)[:-1]
        out = ring - top - n * 0.004
        out /= np.linalg.norm(out, axis=1)[:, None]
        v = (ring[:, None] + 0.011 * (np.cos(q)[None, :, None] * out[:, None] + np.sin(q)[None, :, None] * n)).reshape(-1, 3)
        idx = np.arange(24 * 8).reshape(24, 8)
        f = [(idx[x, y2], idx[(x + 1) % 24, y2], idx[(x + 1) % 24, (y2 + 1) % 8], idx[x, (y2 + 1) % 8]) for x in range(24) for y2 in range(8)]
        add(f"Hoodie.Eyelet.{side}", "Hoodie", v, f, np.tile(row(Chest=1.0), (len(v), 1)), "Aglet")
        parts[f"Hoodie.String.{side}"]["top"] = top


def make_print(s):
    """The cream v10r mark on the wearer's left chest, embroidered: every stroke swells towards its middle."""
    import bmesh
    bpy.ops.wm.read_factory_settings(use_empty=True)
    c = bpy.data.curves.new("mark", "FONT")
    c.body, c.font, c.size, c.resolution_u, c.align_x, c.align_y = "v10r", bpy.data.fonts.load(FONT), 0.215, 6, "CENTER", "CENTER"
    o = bpy.data.objects.new("mark", c)
    bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    b = bmesh.new()
    b.from_mesh(me)
    bmesh.ops.remove_doubles(b, verts=b.verts, dist=1e-5)
    for axis in (0, 1):
        for x in np.arange(-0.3, 0.3, 0.007):
            no = (1, 0, 0) if axis == 0 else (0, 1, 0)
            bmesh.ops.bisect_plane(b, geom=b.verts[:] + b.edges[:] + b.faces[:], plane_co=tuple(x * q for q in no), plane_no=no)
    b.verts.index_update()
    flat = np.array([x.co[:] for x in b.verts])
    f = [tuple(x.index for x in q.verts) for q in b.faces]
    rim = np.concatenate([np.linspace(a, c, 6) for a, c in (((e.verts[0].co[:2]), (e.verts[1].co[:2])) for e in b.edges if len(e.link_faces) == 1)])
    deep = np.clip(cKDTree(rim).query(flat[:, :2])[0] / 0.016, 0, 1)
    v = []
    for (x, y, _), k in zip(flat, deep):
        p = front_point(s, -0.64 - x, 5.62 + y, 0.95)
        v.append(p + (0.001 + 0.017 * np.sqrt(1 - (1 - k) ** 2)) * s.smooth_normal(p))
    v = np.array(v)
    if sum(np.cross(v[q[1]] - v[q[0]], v[q[2]] - v[q[0]])[0] for q in f) > 0:
        f = [k[::-1] for k in f]
    add("Hoodie.Mark", "Hoodie", v, f, s.weights(v), "Print")



def shorts_folds(v, n):
    z, side = v[:, 2], np.where(v[:, 1] > 0, 0.0, 9.0)
    q = both(v)
    b = -cloth.beyond("Shorts", v)
    c = q - np.array([-0.02, 0.52, 0])
    turn = np.arctan2(c[:, 1], -c[:, 0])
    leg = 1 - smoothstep(2.85, 3.25, z)
    free = smoothstep(0.10, 0.30, b[1]) * smoothstep(0.02, 0.2, b[2])
    d = leg * free * 0.040 * billow(np.stack([turn * 1.5 + side, z / 0.7 + 0.3 * np.sin(turn), 0 * z], 1), 12)
    crotch = np.exp(-(((q[:, 1]) / 0.42) ** 2 + ((z - 3.05) / 0.25) ** 2))
    d += crotch * free * 0.030 * billow(np.stack([(z - 0.8 * q[:, 1]) / 0.13, v[:, 0] * 1.2, np.sign(v[:, 1])], 1), 13)
    d += free * 0.010 * billow(v / 0.22, 14)
    return v + n * d[:, None]


def make_shorts(raw):
    v, f = subdivided(raw["points"], raw["faces"])
    v = shorts_folds(v, normals(v, f))
    v, f = subdivided(v, f)
    w = shorts_weights(v, f)
    add("Shorts", "Shorts", v, f, w, "Twill", 0.030, 0)
    s = Surface(v, f, w)
    for sign in (1, -1):
        on = v[:, 1] * sign > 0.02
        level = -cloth.beyond("Shorts", v)[1]
        for depth in (0.115, 0.135):
            for line, closed in contour(v, f, np.where(on, level - depth, 1.0)):
                if len(line) > 40:
                    stitch("Shorts", s, line, closed=closed)
        outer = np.array([s.ray((0.0, sign * 3, z), (0, -sign, 0)) for z in np.linspace(3.5, 2.52, 22)])
        seam(f"Shorts.Side.{'R' if sign > 0 else 'L'}", "Shorts", s, outer, material="Twill", r=0.009)
        slash = []
        for t in np.linspace(0, 1, 16):
            y = sign * (0.44 + 0.26 * t ** 1.5)
            z = 3.55 - 0.42 * t
            slash.append(s.ray((-3, y, z), (1, 0, 0)))
        seam(f"Shorts.Pocket.{'R' if sign > 0 else 'L'}", "Shorts", s, slash, material="Twill", r=0.013)
        stitch("Shorts", s, slash, shift=0.03 * sign)
    fly = np.array([s.ray((-3, 0.0, z), (1, 0, 0)) for z in np.linspace(3.6, 3.08, 14)])
    seam("Shorts.Fly", "Shorts", s, fly, material="Twill", r=0.011)
    stitch("Shorts", s, np.array([s.ray((-3, -0.09 * min(1, (z - 3.10) / 0.12), z), (1, 0, 0)) for z in np.linspace(3.6, 3.12, 14)]))
    make_tail_ring(s)
    for sign in (1, -1):
        make_cargo(s, sign)


def make_tail_ring(s):
    loop = min(rims(s.f), key=lambda r: np.linalg.norm(s.v[r].mean(0) - TAIL_HOLE[0]))
    p = resampled(s.v[loop], 0.045, True)[:-1]
    c = p.mean(0)
    n = np.array([s.smooth_normal(q) for q in p])
    out = p - c
    out -= n * np.einsum("ij,ij->i", out, n)[:, None]
    out /= np.linalg.norm(out, axis=1)[:, None]
    q = np.linspace(0, 2 * np.pi, 15)[:-1]
    v = (p[:, None] + 0.035 * out[:, None] + 0.062 * np.cos(q)[None, :, None] * out[:, None] + (0.034 * np.sin(q) + 0.012)[None, :, None] * n[:, None])
    m, k = len(p), len(q)
    i = np.arange(m * k).reshape(m, k)
    f = [(i[a, b], i[(a + 1) % m, b], i[(a + 1) % m, (b + 1) % k], i[a, (b + 1) % k]) for a in range(m) for b in range(k)]
    v = v.reshape(-1, 3)
    nn = normals(v, np.array(f))
    if ((v - np.repeat(p + 0.035 * out, k, 0)) * nn).sum() < 0:
        f = [x[::-1] for x in f]
    w = s.weights(v)
    add("Shorts.TailRing", "Shorts", v, f, w, "Twill")
    own = Surface(v, np.array(f), w)
    for wide in (0.012, 0.075):
        stitch("Shorts", own, p + out * wide + n * 0.05, closed=True)


def make_cargo(s, sign):
    """A box pocket with a flap on the outside of the thigh."""
    tag = "R" if sign > 0 else "L"
    a0, a1, z0, z1 = np.radians(-50), np.radians(22), 2.70, 3.24

    def bare(u, h):
        z, a = z0 + (z1 - z0) * h, a0 + (a1 - a0) * u
        return s.ray((-0.02 - 0.10 * (1 - h), sign * 0.50, z), (np.sin(a), sign * np.cos(a), 0))

    def spot(u, h, lift):
        p = bare(u, h)
        return p + lift * smooth[int(round(np.clip(u, 0, 1) * 20)), int(round(np.clip(h, 0, 1) * 20))]

    smooth = np.zeros((21, 21, 3))
    for i in range(21):
        for j in range(21):
            smooth[i, j] = s.smooth_normal(bare(i / 20, j / 20))
    for _ in range(8):
        smooth[1:-1, 1:-1] = smooth[1:-1, 1:-1] * 0.5 + (smooth[:-2, 1:-1] + smooth[2:, 1:-1] + smooth[1:-1, :-2] + smooth[1:-1, 2:]) * 0.125
    smooth /= np.linalg.norm(smooth, axis=-1)[..., None]

    def patch(name, us, hs, lift, thick):
        p = np.array([[spot(u, h, lift(u, h)) for u in us] for h in hs])
        for _ in range(2):
            p[1:-1, 1:-1] = p[1:-1, 1:-1] * 0.5 + (p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]) * 0.125
        v, f = p.reshape(-1, 3), grid_faces(len(hs), len(us))
        if normals(v, f)[:, 1].mean() * sign < 0:
            f = f[:, ::-1]
        w = s.weights(v)
        add(name, "Shorts", v, f, w, "Twill", thick, 1)
        return Surface(v, f, w), p

    side = lambda t: smoothstep(0, 0.055, t) * smoothstep(0, 0.055, 1 - t)
    pleat = lambda u: 0.014 * (smoothstep(0.36, 0.39, u) - smoothstep(0.61, 0.64, u))
    bag, p = patch(f"Shorts.Cargo.{tag}", np.linspace(0, 1, 44), np.linspace(0, 0.92, 34),
                   lambda u, h: 0.006 + 0.066 * side(u) * smoothstep(0, 0.06, h) + pleat(u) * smoothstep(0, 0.06, h), 0.012)
    for line in (p[3, 3:-3], p[3:-6, 3], p[3:-6, -4]):
        stitch("Shorts", bag, line)
    for k in (int(0.375 * 43), int(0.625 * 43) + 1):
        stitch("Shorts", bag, p[3:-8, k + (-1 if k < 20 else 1)])
    flap, p = patch(f"Shorts.Flap.{tag}", np.linspace(-0.045, 1.045, 40) .clip(-0.045, 1.045), np.linspace(0.66, 1.05, 16),
                    lambda u, h: 0.020 + 0.080 * smoothstep(0, 0.35, (1.05 - h)) , 0.024)
    for line in (p[1, 2:-2], p[1:-1, 2], p[1:-1, -3], p[-2, 2:-2]):
        stitch("Shorts", flap, line)
    c0, c1, r0, r1 = 16, 23, 4, 10
    box = lambda a, b: np.linspace(p[a], p[b], 8)
    for a, b in (((r0, c0), (r0, c1)), ((r1, c0), (r1, c1)), ((r0, c0), (r1, c0)), ((r0, c1), (r1, c1)), ((r0, c0), (r1, c1)), ((r1, c0), (r0, c1))):
        stitch("Shorts", flap, box(a, b), size=0.022, gap=0.032)


if __name__ == "__main__":
    folder = pathlib.Path(sys.argv[1])
    raw = pickle.load(open(folder / "cloth.pkl", "rb"))
    s = make_hoodie(raw["Hoodie"])
    make_pouch(s)
    hood = make_hood(s, raw["Hoodie"])
    make_strings(s, hood)
    make_print(s)
    make_shorts(raw["Shorts"])
    for garment, (vs, fs) in threads.items():
        v = np.concatenate(vs)
        hosts = [p for p in parts.values() if p["garment"] == garment and p["material"] in ("Fleece", "Twill")]
        pool, w = np.concatenate([p["points"] for p in hosts]), np.concatenate([p["weights"] for p in hosts])
        d, i = cKDTree(pool).query(v, k=3)
        k = 1 / (d + 1e-4) ** 2
        add(f"{garment}.Thread", garment, v, fs, (w[i] * k[..., None]).sum(1) / k.sum(1)[:, None], "Thread" + garment)
    pickle.dump(dict(bones=BONES, parts=parts), open(folder / "garments.pkl", "wb"))
    for n, p in parts.items():
        print(f"{n:24s}{len(p['points']):8d} points {len(p['faces']):8d} faces")
