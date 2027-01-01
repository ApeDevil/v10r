"""Cuts the hoodie and the cargo shorts as flat pattern pieces and sews them: the pattern a tailor would draw, in Velo's units.

A piece is a closed row of named edges. Edges that are sewn together get the same number of points, so a longer edge is eased into a
shorter one. The flat pieces are the cloth's rest shape: every fold on the figure comes from there being more cloth than body.
"""
import sys
import pathlib
from dataclasses import dataclass, field
import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.spatial import Delaunay, cKDTree

sys.path[:0] = [str(pathlib.Path(__file__).parents[1])]
from figure import HIPS, TORSO, smoothstep  # noqa: E402
from plan import ARM, LEG, unit  # noqa: E402

# weight per area against single fleece; how firmly it resists stretch along and across the grain and on the bias; bending; how unevenly washing shrank it
CLOTH = {
    "fleece": dict(weight=1.0, stretch=5200.0, bias=2600.0, bend=0.030, wash=0.022),
    "hood": dict(weight=1.5, stretch=7000.0, bias=2500.0, bend=0.040, wash=0.036),
    "pouch": dict(weight=1.0, stretch=5200.0, bias=2600.0, bend=0.030, wash=0.02),
    "rib": dict(weight=1.5, stretch=2600.0, bias=1500.0, bend=0.060, wash=0),
    "ripstop": dict(weight=0.62, stretch=8000.0, bias=1500.0, bend=0.012, wash=0.026),
    "double": dict(weight=1.25, stretch=9000.0, bias=3500.0, bend=0.085, wash=0.012),
}


@dataclass
class Piece:
    name: str
    cloth: str
    edges: dict
    place: object
    uv: np.ndarray = None
    faces: np.ndarray = None
    rim: dict = field(default_factory=dict)


def curve(*points, bow=None):
    """A smooth line through points."""
    p = np.array(points, float)
    if len(p) == 2:
        return p
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    t = np.linspace(0, s[-1], 60)
    return np.stack([PchipInterpolator(s, p[:, i])(t) for i in range(2)], 1)


def spaced(line, count):
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
    t = np.linspace(0, s[-1], count)
    return np.stack([np.interp(t, s, line[:, i]) for i in range(2)], 1)


def length(line):
    return np.linalg.norm(np.diff(line, axis=0), axis=1).sum()


def to_line(p, line):
    """Distance of flat places to a line."""
    out = np.full(len(p), 9.0)
    for a, b in zip(line[:-1], line[1:]):
        t = np.clip(((p - a) @ (b - a)) / max((b - a) @ (b - a), 1e-12), 0, 1)
        out = np.minimum(out, np.linalg.norm(p - a - t[:, None] * (b - a), axis=1))
    return out


def turned(a, b):
    return a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]


def inside(p, ring):
    a, b = ring, np.roll(ring, -1, 0)
    up = (a[None, :, 1] > p[:, None, 1]) != (b[None, :, 1] > p[:, None, 1])
    with np.errstate(divide="ignore", invalid="ignore"):
        x = a[None, :, 0] + (p[:, None, 1] - a[None, :, 1]) * (b[None, :, 0] - a[None, :, 0]) / (b[None, :, 1] - a[None, :, 1])
    return (np.where(up, x > p[:, None, 0], False).sum(1) % 2) == 1


def cut(piece, counts, gap, seed=0):
    """Fills a piece with an even weave of points and triangles; the weave runs along the grain."""
    ring, at = [], 0
    for name, line in piece.edges.items():
        pts = spaced(line, counts[piece.name, name])
        piece.rim[name] = at + np.arange(len(pts))
        ring.append(pts[:-1])
        at += len(pts) - 1
    ring = np.concatenate(ring)
    piece.rim = {k: v % len(ring) for k, v in piece.rim.items()}
    lo, hi = ring.min(0), ring.max(0)
    nx, ny = (np.ceil((hi - lo) / gap)).astype(int)
    x, y = np.meshgrid(np.linspace(lo[0], hi[0], nx + 1), np.linspace(lo[1], hi[1], ny + 1))
    grid = np.stack([x.ravel(), y.ravel()], 1)
    grid = grid[inside(grid, ring)]
    dense = np.concatenate([np.linspace(a, b, 5)[:-1] for a, b in zip(ring, np.roll(ring, -1, 0))])
    grid = grid[cKDTree(dense).query(grid)[0] > 0.62 * gap]
    p = np.concatenate([ring, grid])
    shaken = p + np.random.default_rng(seed).normal(0, 1e-4, p.shape) * (np.arange(len(p)) >= len(ring))[:, None]
    t = Delaunay(shaken).simplices
    middle = p[t].mean(1)
    area = turned(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]])
    t = t[inside(middle, ring) & (np.abs(area) > 1e-5)]
    area = turned(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]])
    t[area < 0] = t[area < 0][:, ::-1]
    piece.uv, piece.faces = p, t


# ---------------------------------------------------------------- hoodie

CHEST, NECK_WIDE, NECK_FRONT, NECK_BACK = 1.50, 0.44, 0.40, 0.10
SHOULDER, UNDERARM, BODY_LONG = (1.20, -0.30), -1.40, 2.74
SLEEVE_WIDE, SLEEVE_CAP, SLEEVE_LONG, SLEEVE_END = 1.10, 0.36, 2.02, 0.72
CUFF_LONG, CUFF_ROUND = 0.31, 0.94
BAND_LONG, BAND_ROUND = 0.30, 4.35
POUCH = dict(low=-BODY_LONG + 0.03, bend=-BODY_LONG + 0.32, top=-BODY_LONG + 1.42, wide=1.06, narrow=0.62)
SHOULDER_Z = 6.02


def loft_at(table, z):
    k = np.array(sorted(table))
    return [PchipInterpolator(k, [table[q][i] for q in k])(np.clip(z, k[0], k[-1])) for i in range(3)]


def around(w, d, c, angle, power=2.5):
    """A place on the rounded box of a body section; angle 0 looks ahead, a quarter turn to the right."""
    s, k = np.sin(angle), np.cos(angle)
    r = (np.abs(k / d) ** power + np.abs(s / w) ** power) ** (-1 / power)
    return c - r * k, r * s


def on_torso(sign):
    def place(uv):
        x, y = uv[:, 0], uv[:, 1]
        z = SHOULDER_Z + y * 0.75
        w, d, c = loft_at(TORSO, np.minimum(z, 5.55))
        a = np.clip(x / CHEST, -1, 1) * np.pi / 2
        px, py = around(w + 0.16, d + 0.16, c, a)
        drop = np.where(np.abs(x) < NECK_WIDE, 0.0, 0.30 * (np.abs(x) - NECK_WIDE) / (SHOULDER[0] - NECK_WIDE))
        seam = smoothstep(0, 0.95, -y - drop)
        top = np.sqrt(np.clip(seam, 0, 1))
        px = 0.10 * (1 - top) + px * top
        py = x * (1 - top) * 0.95 + py * top
        out = np.stack([px, py, z], 1)
        if sign < 0:
            out[:, 0] = 2 * (0.02 + 0.08 * (1 - top)) - out[:, 0]
        return out
    return place


def on_arm(side):
    a, e, w = (np.array(ARM[k]) for k in ("shoulder", "elbow", "wrist"))
    d1, d2 = unit(e - a), unit(w - e)
    l1 = np.linalg.norm(e - a)

    def place(uv, s0=0.12):
        x, s = uv[:, 0], s0 - uv[:, 1] * 0.74
        c = np.where((s < l1)[:, None], a + s[:, None] * d1, e + (s - l1)[:, None] * d2)
        ahead = np.array([-1.0, 0, 0])
        up = -np.cross(d1, ahead)
        up *= np.sign(up[2])
        wide = np.interp(-uv[:, 1], [0, SLEEVE_CAP, SLEEVE_LONG, SLEEVE_LONG + 0.02], [SLEEVE_WIDE, SLEEVE_WIDE, SLEEVE_END, CUFF_ROUND / 2])
        t = x / wide * np.pi
        r = wide / np.pi
        p = c + r[:, None] * (np.cos(t)[:, None] * up + np.sin(t)[:, None] * ahead)
        return p * [1, side, 1]
    return place


def hoodie(gap):
    n = lambda *lines: max(3, int(round(np.mean([length(x) for x in lines]) / gap)) + 1)
    pieces, counts, seams = {}, {}, []
    sx, sy = SHOULDER
    hip = CHEST - 0.03
    m = lambda line: np.array(line) * [-1, 1]

    def body(name, neck, sign):
        neck_l = curve((0, -neck), (NECK_WIDE * 0.55, -neck * 0.86), (NECK_WIDE * 0.93, -neck * 0.42), (NECK_WIDE, 0))
        hole = curve((sx, sy), (sx - 0.03, sy - 0.45), (sx + 0.08, UNDERARM + 0.25), (CHEST, UNDERARM))
        e = dict(
            neck_r=neck_l, shoulder_r=np.array([(NECK_WIDE, 0), (sx, sy)]), hole_r=hole, side_r=np.array([(CHEST, UNDERARM), (hip, -BODY_LONG)]),
            hem=np.array([(hip, -BODY_LONG), (-hip, -BODY_LONG)]),
            side_l=m([(hip, -BODY_LONG), (CHEST, UNDERARM)]), hole_l=m(hole)[::-1], shoulder_l=m([(sx, sy), (NECK_WIDE, 0)]), neck_l=m(neck_l)[::-1],
        )
        pieces[name] = Piece(name, "fleece", e, on_torso(sign))

    body("Front", NECK_FRONT, 1)
    body("Back", NECK_BACK, -1)
    f, b = pieces["Front"].edges, pieces["Back"].edges
    cap = curve((0, 0), (0.30, -0.03), (0.72, -0.24), (SLEEVE_WIDE, -SLEEVE_CAP))
    low = -SLEEVE_LONG
    for tag, side in (("R", 1), ("L", -1)):
        e = dict(
            cap_front=cap, under_front=np.array([(SLEEVE_WIDE, -SLEEVE_CAP), (SLEEVE_END, low)]), end=np.array([(SLEEVE_END, low), (-SLEEVE_END, low)]),
            under_back=m([(SLEEVE_END, low), (SLEEVE_WIDE, -SLEEVE_CAP)]), cap_back=m(cap)[::-1],
        )
        pieces[f"Sleeve.{tag}"] = Piece(f"Sleeve.{tag}", "fleece", e, on_arm(side))
        h = CUFF_ROUND / 2
        e = dict(top=np.array([(-h, low), (h, low)]), join_front=np.array([(h, low), (h, low - CUFF_LONG)]), edge=np.array([(h, low - CUFF_LONG), (-h, low - CUFF_LONG)]),
                 join_back=np.array([(-h, low - CUFF_LONG), (-h, low)]))
        pieces[f"Cuff.{tag}"] = Piece(f"Cuff.{tag}", "rib", e, on_arm(side))
    h = BAND_ROUND / 4

    def on_band(sign):
        def place(uv):
            y = uv[:, 1] + BODY_LONG
            w, d, c = loft_at(HIPS, 3.55 + 0 * y)
            px, py = around(w + 0.14, d + 0.14, c, uv[:, 0] / h * np.pi / 2)
            return np.stack([px if sign > 0 else 2 * c - px, py, 3.66 + y], 1)
        return place
    for name, sign in (("Front", 1), ("Back", -1)):
        e = dict(top=np.array([(-h, -BODY_LONG), (h, -BODY_LONG)]), side_r=np.array([(h, -BODY_LONG), (h, -BODY_LONG - BAND_LONG)]),
                 edge=np.array([(h, -BODY_LONG - BAND_LONG), (-h, -BODY_LONG - BAND_LONG)]), side_l=np.array([(-h, -BODY_LONG - BAND_LONG), (-h, -BODY_LONG)]))
        pieces[f"Band.{name}"] = Piece(f"Band.{name}", "rib", e, on_band(sign))
    bottom = length(f["neck_r"]) + length(b["neck_r"])
    back_part = length(b["neck_r"])
    base = curve((0, 0), (bottom * 0.5, -0.05), (bottom, -0.16))
    split = spaced(base, 200)
    k = int(200 * back_part / bottom)
    rise = curve((bottom + 0.02, 1.96), (bottom * 0.50, 1.95), (-0.02, 1.68), (-0.32, 1.10), (-0.24, 0.45), (0, 0))

    def on_neck(side):
        """Thrown back: the opening runs around the neck, the back of the hood hangs behind it as an open bag."""
        def place(uv):
            u, v = 1 - np.clip(uv[:, 0] / bottom, 0, 1), np.clip(uv[:, 1] / 1.96, 0, 1)
            turn = np.pi * (1 - (1 - u) * (1 - v))
            hang = 1.05 * u ** 0.8 * np.sin(np.pi * np.clip(v, 0, 1) ** 0.8) + 0.30 * u * v**4
            behind = (1 - np.cos(turn)) / 2
            r = 0.42 + 0.50 * np.minimum(hang, 1) + 0.24 * v
            z = 6.0 + 0.10 * (1 - np.cos(turn)) * (1 - v) + 0.40 * np.sqrt(v) - (hang + 0.35 * np.sqrt(v) * u) * behind
            return np.stack([0.17 - r * np.cos(turn), side * r * np.sin(turn), z], 1)
        return place
    for tag, side in (("R", 1), ("L", -1)):
        e = dict(neck_back=split[:k + 1], neck_front=split[k:], opening=np.array([split[-1], (bottom + 0.02, 1.96)]), crown=rise)
        pieces[f"Hood.{tag}"] = Piece(f"Hood.{tag}", "hood", e, on_neck(side))
    q = POUCH
    e = dict(low=np.array([(-q["wide"], q["low"]), (q["wide"], q["low"])]), side_r=np.array([(q["wide"], q["low"]), (q["wide"], q["bend"])]),
             mouth_r=curve((q["wide"], q["bend"]), (q["wide"] * 0.80, q["bend"] + 0.42), (q["narrow"], q["top"])), top=np.array([(q["narrow"], q["top"]), (-q["narrow"], q["top"])]),
             mouth_l=m(curve((q["wide"], q["bend"]), (q["wide"] * 0.80, q["bend"] + 0.42), (q["narrow"], q["top"])))[::-1], side_l=np.array([(-q["wide"], q["bend"]), (-q["wide"], q["low"])]))
    lift = on_torso(1)
    pieces["Pouch"] = Piece("Pouch", "pouch", e, lambda uv: lift(uv) - [0.05, 0, 0])

    S = lambda a, ea, b, eb: seams.append(((a, ea), (b, eb)))
    for s in "rl":
        S("Front", f"shoulder_{s}", "Back", f"shoulder_{s}")
        S("Front", f"side_{s}", "Back", f"side_{s}")
    S("Front", "hole_r", "Sleeve.R", "cap_front")
    S("Back", "hole_r", "Sleeve.R", "cap_back")
    S("Front", "hole_l", "Sleeve.L", "cap_front")
    S("Back", "hole_l", "Sleeve.L", "cap_back")
    for t in "RL":
        S(f"Sleeve.{t}", "under_front", f"Sleeve.{t}", "under_back")
        S(f"Sleeve.{t}", "end", f"Cuff.{t}", "top")
        S(f"Cuff.{t}", "join_front", f"Cuff.{t}", "join_back")
    for p in ("Front", "Back"):
        S(p, "hem", f"Band.{p}", "top")
    for s in ("side_r", "side_l"):
        S("Band.Front", s, "Band.Back", s)
    S("Hood.R", "neck_front", "Front", "neck_r")
    S("Hood.R", "neck_back", "Back", "neck_r")
    S("Hood.L", "neck_front", "Front", "neck_l")
    S("Hood.L", "neck_back", "Back", "neck_l")
    S("Hood.R", "crown", "Hood.L", "crown")
    return pieces, seams, gap


# ---------------------------------------------------------------- shorts

RISE, INSEAM, HIP, THIGH_FRONT, THIGH_BACK, HEM_HALF = 1.12, 0.62, 1.20, 0.30, 0.50, 1.62
TAIL_LOW, TAIL_HIGH, TAIL_DEEP = 0.24, 0.72, 0.24
WAIST_ROUND, WAIST_LONG = 3.75, 0.17
WAIST_Z = 3.80


def shorts(gap):
    """One piece per leg, wrapped from the front of the crotch around the outside to the back."""
    pieces, seams = {}, []
    front = curve((-HIP + 0.04, RISE), (-HIP, 0.45), (-HIP - 0.06, 0.18), (-HIP - THIGH_FRONT, 0.0))
    top_b, low_b = np.array([(HIP - 0.06, RISE + 0.08), (HIP - 0.02, TAIL_HIGH)]), curve((HIP + 0.0, TAIL_LOW), (HIP + 0.10, 0.14), (HIP + THIGH_BACK, -0.04))
    a = np.linspace(0, np.pi, 30)
    mid, half = (TAIL_HIGH + TAIL_LOW) / 2, (TAIL_HIGH - TAIL_LOW) / 2
    hole = np.stack([HIP - 0.01 - TAIL_DEEP * np.sin(a), mid - half * np.cos(a)], 1)
    hole[0], hole[-1] = low_b[0], top_b[-1]
    leg_axis = [(np.array([0.05, 0.42, 3.20]), 0.0), (np.array([-0.14, 0.70, 2.10]), -1.0)]

    def on_leg(side):
        def place(uv):
            x, y = uv[:, 0], uv[:, 1]
            t = np.clip(-y / 0.9, -0.2, 1.2)
            c = leg_axis[0][0] + t[:, None] * (leg_axis[1][0] - leg_axis[0][0])
            half_w = np.interp(-y, [0, 0.6], [(2 * HIP + THIGH_FRONT + THIGH_BACK) / 2, HEM_HALF])
            shift = np.interp(-y, [0, 0.6], [(THIGH_BACK - THIGH_FRONT) / 2, 0])
            phi = (x - shift) / half_w * np.pi
            r = half_w / np.pi
            z_low = 2.84 + y * 0.9
            leg = np.stack([c[:, 0] + r * np.sin(phi), c[:, 1] + r * np.cos(phi) * 0.92, z_low], 1)
            w, d, cx = loft_at(HIPS, 3.0 + y * 0.8)
            a2 = np.clip(x / HIP, -1, 1) * np.pi / 2
            hx, hy = around(w + 0.13, d + 0.13, cx, np.pi / 2 + a2)
            top = np.stack([hx, hy, 2.84 + y * 0.86], 1)
            k = smoothstep(0.02, 0.42, y)[:, None]
            return (leg * (1 - k) + top * k) * [1, side, 1]
        return place
    waist = np.array([(HIP - 0.06, RISE + 0.08), (-HIP + 0.04, RISE)])
    h = WAIST_ROUND / 4

    def on_waist(side):
        def place(uv):
            w, d, c = loft_at(HIPS, WAIST_Z + 0 * uv[:, 0])
            px, py = around(w + 0.03, d + 0.03, c, np.pi / 2 + uv[:, 0] / h * np.pi / 2)
            return np.stack([px, py * side, WAIST_Z + uv[:, 1] - RISE], 1)
        return place
    for tag, side in (("R", 1), ("L", -1)):
        e = dict(
            crotch_front=front, inseam_front=np.array([(-HIP - THIGH_FRONT, 0.0), (-HEM_HALF, -INSEAM)]), hem=curve((-HEM_HALF, -INSEAM), (0, -INSEAM - 0.02), (HEM_HALF, -INSEAM)),
            inseam_back=np.array([(HEM_HALF, -INSEAM), (HIP + THIGH_BACK, -0.04)]), crotch_low=low_b[::-1], tail=hole, crotch_top=top_b[::-1], waist=waist,
        )
        pieces[f"Leg.{tag}"] = Piece(f"Leg.{tag}", "ripstop", e, on_leg(side))
        e = dict(low=np.array([(-h, RISE), (h, RISE)]), back=np.array([(h, RISE), (h, RISE + WAIST_LONG)]), top=np.array([(h, RISE + WAIST_LONG), (-h, RISE + WAIST_LONG)]), front=np.array([(-h, RISE + WAIST_LONG), (-h, RISE)]))
        pieces[f"Waist.{tag}"] = Piece(f"Waist.{tag}", "rib", e, on_waist(side))
    S = lambda a, ea, b, eb: seams.append(((a, ea), (b, eb)))
    for t in "RL":
        S(f"Leg.{t}", "inseam_front", f"Leg.{t}", "inseam_back")
        S(f"Leg.{t}", "waist", f"Waist.{t}", "low")
    for e in ("crotch_front", "crotch_low", "crotch_top"):
        S("Leg.R", e, "Leg.L", e)
    for e in ("front", "back"):
        S("Waist.R", e, "Waist.L", e)
    for tag, side in (("R", 1), ("L", -1)):
        lift = pieces[f"Leg.{tag}"].place
        out = lambda uv, side=side, lift=lift, much=0.05: lift(uv) + np.array([0, side * much, 0])
        x0, x1, y0, y1 = CARGO
        pieces[f"Cargo.{tag}"] = Piece(f"Cargo.{tag}", "ripstop", box(x0 - CARGO_DEEP, x1 + CARGO_DEEP, y0 - CARGO_DEEP, y1), out)
        fx0, fx1, fy0, fy1 = FLAP
        pieces[f"Flap.{tag}"] = Piece(f"Flap.{tag}", "double", box(fx0, fx1, fy0, fy1), lambda uv, out=out: out(uv, much=0.10))
    return pieces, seams, gap


# left, right, low, high on the leg piece; the pocket is a box pocket, cut wider than its place by its depth
CARGO, CARGO_DEEP = (-0.44, 0.40, -0.40, 0.30), 0.075
FLAP = (-0.48, 0.44, 0.08, 0.38)


def box(x0, x1, y0, y1):
    c = [(x0, y0), (x1, y0), (x1, y1), (x0, y1), (x0, y0)]
    return {k: np.array(c[i:i + 2]) for i, k in enumerate(("low", "back", "top", "front"))}


# ---------------------------------------------------------------- sewing

@dataclass
class Garment:
    points: np.ndarray
    faces: np.ndarray
    uv: np.ndarray            # flat place of every face corner
    piece: np.ndarray         # piece of every face
    names: list
    rows: dict                # (piece, edge) -> welded points in order
    own: dict                 # piece -> welded index of each of its flat points
    pieces: dict


def sew(kind, gap):
    pieces, seams, gap = kind(gap)
    counts = {}
    for p in pieces.values():
        for e, line in p.edges.items():
            counts[p.name, e] = max(3, int(round(length(line) / gap)) + 1)
    for _ in range(4):
        for a, b in seams:
            m = max(counts[a], counts[b]) if "Cuff" not in b[0] and "Band" not in b[0] and "Waist" not in b[0] else counts[a]
            counts[a] = counts[b] = m
    for t in [k for k in pieces if k.startswith("Cuff")]:
        counts[t, "edge"] = counts[t, "top"]
    for t in [k for k in pieces if k.startswith(("Band", "Waist"))]:
        counts[t, "edge" if "Band" in t else "top"] = counts[t, "top" if "Band" in t else "low"]
    start, at = {}, 0
    for i, p in enumerate(pieces.values()):
        if p.name.startswith(("Cuff", "Band", "Waist")):
            lattice(p, counts, gap)
        else:
            cut(p, counts, gap, i)
        start[p.name] = at
        at += len(p.uv)
    root = np.arange(at)

    def find(i):
        while root[i] != i:
            root[i] = root[root[i]]
            i = root[i]
        return i
    spot = np.concatenate([p.place(p.uv) for p in pieces.values()])
    for (pa, ea), (pb, eb) in seams:
        a, b = start[pa] + pieces[pa].rim[ea], start[pb] + pieces[pb].rim[eb]
        off = [np.linalg.norm(spot[a] - spot[c], axis=1).sum() for c in (b, b[::-1])]
        for i, j in zip(a, b if off[0] <= off[1] else b[::-1]):
            i, j = find(i), find(j)
            if i != j:
                root[max(i, j)] = min(i, j)
    root = np.array([find(i) for i in range(at)])
    used, index = np.unique(root, return_inverse=True)
    points, n = np.zeros((len(used), 3)), np.bincount(index)
    np.add.at(points, index, spot)
    points /= n[:, None]
    for p in pieces.values():
        outwards(p)
    faces = np.concatenate([index[start[p.name] + p.faces] for p in pieces.values()])
    uv = np.concatenate([p.uv[p.faces] for p in pieces.values()])
    piece = np.concatenate([np.full(len(p.faces), i) for i, p in enumerate(pieces.values())])
    own = {p.name: index[start[p.name] + np.arange(len(p.uv))] for p in pieces.values()}
    rows = {(p.name, e): own[p.name][r] for p in pieces.values() for e, r in p.rim.items()}
    return Garment(points, faces, uv, piece, list(pieces), rows, own, pieces)


def outwards(piece):
    """Turns the faces of a piece so that they look away from the body part inside it."""
    v, side = piece.place(piece.uv), -1 if piece.name.endswith(".L") else 1
    m = v[piece.faces].mean(1)
    kind = piece.name.split(".")[0]
    if kind in ("Sleeve", "Cuff"):
        a, e, w = (np.array(ARM[k]) * [1, side, 1] for k in ("shoulder", "elbow", "wrist"))
        line = np.concatenate([np.linspace(a, e, 40), np.linspace(e, w, 40)])
        heart = line[cKDTree(line).query(m)[1]]
    else:
        heart = np.stack([0 * m[:, 0] + (0.2 if kind == "Hood" else 0.05), 0 * m[:, 1] + (0.5 * side if kind == "Leg" else 0), m[:, 2]], 1)
    n = np.cross(v[piece.faces[:, 1]] - v[piece.faces[:, 0]], v[piece.faces[:, 2]] - v[piece.faces[:, 0]])
    if ((m - heart) * n).sum() < 0:
        piece.faces = piece.faces[:, ::-1]


def lattice(piece, counts, gap):
    """Bands of rib knit: one column of cloth per point of the seam above."""
    names = list(piece.edges)
    wide = counts[piece.name, "top" if "top" in names[:1] else "low"]
    first, second, third, fourth = names
    tall = max(4, int(round(length(piece.edges[second]) / gap)) + 1)
    c = [piece.edges[n][0] for n in names]
    u, t = np.linspace(0, 1, wide), np.linspace(0, 1, tall)
    p = np.array([[(1 - b) * ((1 - a) * c[0] + a * c[1]) + b * ((1 - a) * c[3] + a * c[2]) for a in u] for b in t]).reshape(-1, 2)
    i = np.arange(wide * tall).reshape(tall, wide)
    f = []
    for a in range(tall - 1):
        for b in range(wide - 1):
            q = i[a, b], i[a, b + 1], i[a + 1, b + 1], i[a + 1, b]
            f += [(q[0], q[1], q[2]), (q[0], q[2], q[3])] if (a + b) % 2 else [(q[0], q[1], q[3]), (q[1], q[2], q[3])]
    f = np.array(f)
    area = turned(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]])
    f[area < 0] = f[area < 0][:, ::-1]
    piece.uv, piece.faces = p, f
    piece.rim = {first: i[0], second: i[:, -1], third: i[-1][::-1], fourth: i[::-1, 0]}


def bound(garment, uv, piece):
    """Where flat places of a piece are on the sewn cloth: three points and their shares."""
    own = np.nonzero(garment.piece == garment.names.index(piece))[0]
    t = garment.uv[own]
    centre = cKDTree(t.mean(1))
    corners, shares = np.zeros((len(uv), 3), int), np.zeros((len(uv), 3))
    near = centre.query(uv, k=12)[1]
    for i, p in enumerate(uv):
        best = -9
        for k in near[i]:
            a, b, c = t[k]
            m = np.linalg.solve(np.array([b - a, c - a]).T, p - a)
            s = np.array([1 - m.sum(), *m])
            if s.min() > best:
                best, corners[i], shares[i] = s.min(), garment.faces[own[k]], s
                if best >= 0:
                    break
    return corners, shares


if __name__ == "__main__":
    for kind in (hoodie, shorts):
        g = sew(kind, float(sys.argv[1]) if len(sys.argv) > 1 else 0.06)
        print(kind.__name__, len(g.points), "points", len(g.faces), "faces", {n: int((g.piece == i).sum()) for i, n in enumerate(g.names)})
        e = np.sort(np.concatenate([g.faces[:, [0, 1]], g.faces[:, [1, 2]], g.faces[:, [2, 0]]]), 1)
        u, n = np.unique(e, axis=0, return_counts=True)
        print("  open edges", (n == 1).sum(), "edges with three faces", (n > 2).sum())
