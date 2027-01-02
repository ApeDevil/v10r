"""Velo's second face: a short, wide skull drawn around the sunglasses, cut with clean planes: skull.py <folder> [step].

Drawn millimetres of the head file: x from the snout to the neck, z = 0 at the front of the upper tooth line, y from the midline.
The jaw joint and the sunglasses stay where the rig has them.
"""
import pathlib
import pickle
import sys
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass
import numpy as np
from scipy.interpolate import RegularGridInterpolator
from scipy.ndimage import gaussian_filter

HERE = pathlib.Path(__file__).parent
sys.path[:0] = [str(HERE.parent)]
from dentition import Tooth, planted  # noqa: E402
from forms import surface  # noqa: E402
from solid import Half, along, ball, bar, closed, cut, even, grain, join, meet, oval, region, ridge, stroke  # noqa: E402

HINGE, HINGE_Y = (165.02, -11.04), 38.0
TIP = 11.0

LIP = along({TIP - 3: -4.4, TIP: -4.4, 16: -4.0, 26: -2.8, 40: 0.4, 55: 5.0, 70: 9.6, 84: 12.8, 96: 14.2, 108: 14.2, 122: 13, 140: 12, 180: 10})
WIDE = along({TIP - 3: 0, TIP: 0.5, 11.4: 6.0, 12.4: 11.5, 14.5: 17.5, 18: 23.0, 23: 27.8, 30: 32.2, 40: 36.6, 52: 40.6, 66: 45.2, 80: 50.4, 95: 55, 108: 57.4, 125: 57, 185: 50})
TOP = along({TIP - 3: 2, TIP: 7, 11.8: 13, 13.5: 18.5, 17: 24.5, 23: 30.5, 31: 35.6, 42: 40.4, 54: 44.2, 66: 47.6, 76: 50.4, 90: 54, 110: 60, 190: 60})
CREST = along({TIP - 3: 0, TIP: 0.5, 12: 5, 15: 9.0, 20: 11.6, 30: 13.4, 45: 13.0, 58: 9.5, 72: 7.0, 86: 7.0, 96: 10, 110: 20, 190: 24})
BOW = along({TIP: 1.0, 30: 0.92, 46: 0.76, 60: 0.50, 72: 0.30, 90: 0.27, 190: 0.27})
RIM = along({8: -17.6, 14: -17.8, 26: -16.8, 40: -13.6, 55: -8.6, 70: -3.2, 84: 1.6, 96: 5.0, 106: 6.6, 116: 6.2, 128: 3.0, 142: -2.0, 156: -5.2, 166: -4.4, 174: -6.4, 180: -12, 190: -16})
KEEL = along({8: -25.5, 11: -30, 16: -33.6, 26: -35.4, 40: -34.0, 56: -29.4, 72: -24.4, 90: -20.4, 110: -19.4, 130: -21.0, 148: -23.2, 162: -22.4, 174: -18.6, 184: -14})
ORBIT = [(88, 23, 42, 5.0), (93, 34, 25.5, 5.0), (105, 48, 20, 5.4), (120, 54, 26, 5.6), (126.5, 52.5, 42, 5.4), (119, 50, 57, 5.6), (104, 43, 63, 6.4), (91, 29, 58, 6.0)]
EYE, HOLLOW, LOOKS = (107, 40, 41.5), (21.5, 17.0, 18.0), 42
NARIS = oval(0, 0, 4.4, 6.6, -20, 0.10)
NARIS_AT, NARIS_TURN = np.array([23.0, 13.2, 27.2]), np.radians(48)


SHORTER, BRIDGE = 0.84, 76.0
MIDLINE = 0.2
PORE, PORE_DEEP = 0.62, 1.0
FLOW_AT, FLOW, MELT = (87, 40, 28), (27, 27, 33), 6.0
RIM_AT, RIM_ROOM = (83, 33, 25), 4.0
ROUND = 3.2


def ahead(x):
    """From the drawing to the face: everything in front of the sunglasses moves closer to them."""
    return np.where(x < BRIDGE, BRIDGE - (BRIDGE - x) * SHORTER, x)


def drawing(x):
    return np.where(x < BRIDGE, BRIDGE - (BRIDGE - x) / SHORTER, x)


def sheet(x, y, z, step):
    """A grid even on the face whose x reads in the drawing."""
    g = Half(x, y, z, step)
    g.ax[0] = drawing(g.ax[0]).astype(np.float32)
    g.X = g.ax[0][:, None, None]
    return g


def arch(wide, inset, start, end):
    """The curve of a tooth row from above, walked from the midline backwards: distance along it, then place and heading."""
    x = np.concatenate([np.linspace(TIP, TIP + 6, 500), np.linspace(TIP + 6, end, 500)[1:]])
    p = np.stack([ahead(x), wide(x)], 1)
    p[0, 1] = 0
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    p = np.stack([np.interp(np.linspace(0, s[-1], 900), s, p[:, i]) for i in (0, 1)], 1)
    d = np.gradient(p, axis=0)
    d /= np.hypot(*d.T)[:, None]
    q = p + inset * np.stack([d[:, 1], -d[:, 0]], 1)
    q = q[q[:, 1] >= 0]
    q[0, 1] = 0
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]
    look = lambda k: np.array([np.interp(k, s, q[:, i]) for i in (0, 1)])

    def at(k):
        d = look(k + 1.2) - look(max(k - 1.2, 0))
        return *look(k), float(np.arctan2(d[1], d[0]))
    return at


@dataclass
class Fang(Tooth):
    """A stouter crown than the animal's, so that the grin reads as one row."""

    @property
    def base(self):
        a = 0.128 * self.size + 1.02
        return a, 0.66 * a


UPPER = [11.4, 13.0, 14.2, 14.8, 14.8, 14.6, 14, 13.2, 12.2, 11, 9.8, 8.4, 7]
LOWER = [10, 11, 11.8, 12.2, 12.2, 11.8, 11.4, 10.8, 9.8, 8.8, 7.8, 6.7, 6]


def row(jaw, side):
    rng = np.random.default_rng({"Upper": 11, "Lower": 23}[jaw] + (side == "R"))
    sizes = np.array(UPPER if jaw == "Upper" else LOWER) * rng.uniform(0.95, 1.05, len(UPPER))
    at = arch(WIDE, 3.7 if jaw == "Upper" else 6.6, TIP, 118)
    height = LIP if jaw == "Upper" else RIM
    s, out = 0.45, []
    for k, size in enumerate(sizes):
        t = Fang(f"{jaw}Tooth.{side}.{k + 1:02d}", 0, 0, 0, 0, float(size), float(size), 0.06 + 0.05 * k / len(sizes), 0.0,
                 float(np.radians(rng.normal(0, 3))), float(np.radians(rng.normal(0, 1))), float(rng.uniform(0, 0.03)), int(rng.integers(1 << 30)))
        half = t.base[0]
        t.x, t.y, t.heading = at(s + half)
        t.z = float(height(drawing(np.array(t.x))))
        s += 2 * half + 0.75 * rng.uniform(0.7, 1.3)
        out.append(t)
    return out


def around(g, tooth):
    c, s = np.cos(tooth.heading), np.sin(tooth.heading)
    X, Y, Z = ahead(g.X), g.Y, g.Z
    return (X - tooth.x) * c + (Y - tooth.y) * s, -(X - tooth.x) * s + (Y - tooth.y) * c, Z - tooth.z


def sockets(g, bone, teeth, way):
    """Each crown stands in a crisp collar; between two collars the rim dips."""
    for t in teeth:
        a, b = t.base
        beside, inward, above = around(g, t)
        ring = (np.sqrt((beside / a) ** 2 + (inward / b) ** 2) - 1) * min(a, b)
        bone = join(bone, np.maximum(ring - 1.0, np.abs(above) - 1.5), 1.1)
        bone = cut(bone, np.maximum(ring - 0.30, np.abs(above - way * 1.4) - 3.0), 0.3)
    return bone


def muzzle(g):
    X, Y, Z = g.X, g.Y, g.Z
    lip, top = LIP(X), TOP(X)
    t = np.clip((Z - lip) / np.maximum(top - lip, 1), 0, 1.2)
    side = CREST(X) + (WIDE(X) - CREST(X)) * (1 - np.clip((t - 0.13) / 0.87, 0, 1.0) ** BOW(X))
    flat = np.broadcast_to(Y - side, g.shape).astype(np.float32)
    lid = Z - (top - 0.022 * Y ** 2)
    d = meet(even(flat, g.step), lid, 3.2)
    return meet(meet(d, TIP - X, 1.5), X - 112 - 0.004 * (Z - 22) ** 2, 9.0)


def dome(g):
    """One round vault with a brow over each lens; a fine line marks the middle."""
    X, Y, Z = g.X, g.Y, g.Z
    long, tall = np.where(X > 130, 51, 45), np.where(Z > 44, 46, 34)
    u, w, v = np.abs(X - 130) / long, np.abs(Z - 44) / tall, Y / 54
    d = (((u ** 2.2 + w ** 2.2) + v ** 2.2) ** (1 / 2.2) - 1) * 46
    d = d + MIDLINE * ridge(Y, 0.5) * np.clip((Z - 48) / 14, 0, 1)
    brow = bar(g, [(93, 8, 58, 6.5), (96, 25, 60.5, 6.8), (102, 40, 59, 7.0), (110, 49, 54, 5)])
    d = join(d, brow, 8.0)
    d = d + 1.3 * ridge(g.side(stroke([(92, 72), (108, 71), (124, 78), (142, 80), (160, 72)])), 1.8) * np.clip((Y - 14) / 8, 0, 1) * np.clip((46 - Y) / 8, 0, 1)
    return d.astype(np.float32)


def flowing(g, bone):
    """The ring of the eye runs out into snout and cheek: no groove in front of it, no slit under it,
    and room for the lower rim of the sunglasses."""
    X, Y, Z = g.X, g.Y, g.Z
    (x, y, z), (long, wide, tall) = FLOW_AT, FLOW
    near = np.sqrt(((X - x) / long) ** 2 + (np.minimum(Y - y, 0) / wide) ** 2 + ((Z - z) / tall) ** 2)
    share = np.clip((1 - near) / 0.45, 0, 1)
    share = (share * share * (3 - 2 * share)).astype(np.float32)
    soft = gaussian_filter(bone, [MELT / g.step] * 3, mode="nearest", truncate=2.5)
    (x, y, z), wide = RIM_AT, 17.0
    room = RIM_ROOM * np.exp(-(((X - x) / wide) ** 2 + ((Y - y) / wide) ** 2 + ((Z - z) / wide) ** 2)).astype(np.float32) * np.clip((Z - 11) / 8, 0, 1)
    return bone + share * (np.minimum(soft + room, bone + 1.8 + room) - bone), share


def bowl(g):
    """The eye socket: a smooth hollow that looks forwards and outwards, inside its ring of bone."""
    (x, y, z), (long, tall, deep), a = EYE, HOLLOW, np.radians(LOOKS)
    u, w = (g.X - x) * np.cos(a) + (g.Y - y) * np.sin(a), -(g.X - x) * np.sin(a) + (g.Y - y) * np.cos(a)
    return ((np.sqrt((u / long) ** 2 + (w / deep) ** 2 + ((g.Z - z) / tall) ** 2) - 1) * min(HOLLOW)).astype(np.float32)


def cranium(step, side):
    rng = np.random.default_rng(900 + (side == "R"))
    odd = 100 * (side == "R")
    g = sheet((13, 200), (0, 68), (-24, 98), step)
    X, Y, Z = g.X, g.Y, g.Z
    teeth = row("Upper", side)
    face = muzzle(g)
    shell = face
    bone = join(face, dome(g), 9.0)

    cheek = bar(g, [(70, 41, 14, 4.0), (84, 48, 13.0, 4.4), (96, 51.5, 14.0, 5.2), (108, 56, 20.5, 8.6), (117, 56, 22.5, 8.0)], 0.86, "y")
    cheek = join(cheek, bar(g, [(114, 57, 23, 7.4), (127, 55, 27, 7), (137, 51.5, 37, 7.0), (142, 50, 47, 6.5)], 0.8, "y"), 3.0)
    cheek = join(cheek, bar(g, [(128, 54.5, 25.5, 6), (142, 53, 22, 6.6), (155, 50, 19, 7.6), (164, 46.5, 21, 8.2), (166, 45, 33, 8.4), (160, 46, 45, 8)], 0.85, "y"), 2.4)
    bone = join(bone, cheek, 6.0)
    bone = join(bone, bar(g, [(164, 42, 16, 7.6), (166, 39.5, 4, 5.4), (HINGE[0], HINGE_Y, HINGE[1] + 5, 5.0)]), 3.0)
    bone = join(bone, bar(g, [(168, 34, 40, 9), (174, 26, 30, 9), (175, 12, 24, 9), (175, 0, 22, 9)]), 5.0)
    bone = join(bone, bar(g, [(176, 0, 16, 6.5), (182, 0, 13, 6.0)]), 2.0)

    bone = join(bone, bar(g, ORBIT + ORBIT[:1]), 3.5)
    bone, share = flowing(g, bone)
    bone = cut(bone, bowl(g), 1.6)
    share = share * np.clip((Z - 11) / 7, 0, 1)
    bone = bone + share * (gaussian_filter(bone, [ROUND / g.step] * 3, mode="nearest", truncate=2.5) - bone)
    bone = cut(bone, np.maximum(g.side(region(closed([(147, 45), (153, 43), (156.5, 36), (155, 29.5), (149, 28.5), (145, 33), (144.5, 40)]))), 33 - Y), 1.2)

    inner = join(shell + 9.0, np.maximum(ball(g, (118, 0, 4), (60, 42, 12)), Z - 14), 3.0)
    mouth = meet(inner, Z - (9.5 + 0.0009 * X ** 2 - 0.004 * Y ** 2), 2.0)
    bone = cut(bone, mouth, 1.2)
    under = np.maximum(LIP(X) - Z, X - 121)
    bone = meet(bone, np.where(X < 121, under, -99.0).astype(np.float32), 1.0)
    ahead = np.clip((X - 121) / 10, 0, 1)
    bone = np.where(X >= 121, cut(bone, np.maximum(Z - 14 + 8 * ahead, Y - 40) + 99 * (X > 150), 1.0), bone)

    c, s = np.cos(NARIS_TURN), np.sin(NARIS_TURN)
    u, z = np.arange(-40, 160, 0.4), g.ax[2] - NARIS_AT[2]
    look = RegularGridInterpolator((u, z), region(NARIS)(u, z), bounds_error=False, fill_value=50.0)
    across = np.broadcast_to((X - NARIS_AT[0]) * s * 1.0 + (Y - NARIS_AT[1]) * c, g.shape)
    deep = (X - NARIS_AT[0]) * c - (Y - NARIS_AT[1]) * s
    naris = look(np.stack([across, np.broadcast_to(Z - NARIS_AT[2], g.shape)], -1)).astype(np.float32)
    near = np.clip((15 - np.abs(deep)) / 5, 0, 1)
    bone = bone - 1.0 * near * ridge(naris - 1.9, 1.9)
    bone = cut(bone, np.maximum(np.maximum(naris, np.abs(deep) - 16), 2.8 - Y), 0.7)

    front = np.clip((84 - X) / 8, 0, 1)
    dimple = g.side(region(oval(48, 24.5, 8.6, 3.9, 24, -0.3)))
    relief = np.zeros(g.shape, np.float32)
    relief -= 2.4 / (1 + np.exp(np.clip(dimple / 0.45, -30, 30))) * (Y > 12)
    relief += 1.0 * front * ridge(g.side(stroke([(30, 33), (44, 32.5), (58, 33.5), (70, 32)])), 2.0) * (Y > 8)
    for t in teeth:
        beside, inward, above = around(g, t)
        lift = np.sqrt((beside + 0.06 * above) ** 2 + np.maximum(0, above - t.size * 0.5) ** 2 + np.maximum(0, np.abs(inward) - 9) ** 2)
        relief += 0.75 * ridge(lift, 0.24 * t.size)
    seam = MIDLINE / 0.75 * front * ridge(Y, 0.5) * (Z > 1)
    for pts, k in [([(36, 2), (37, 9), (41, 15), (43, 19)], 1), ([(122, 17), (125, 25), (123, 33)], 3), ([(150, 14), (150, 21), (147, 27)], 4)]:
        seam = np.maximum(seam, np.clip((Y - 12) / 4, 0, 1) * ridge(g.side(stroke(pts, 0.18, k + odd)), 0.42))
    pores = 0.0
    dots = [(17 + 7 * k + rng.normal(0, 0.9), 9 + 0.9 * k + rng.normal(0, 2.6), rng.uniform(0.5, 1.0)) for k in range(9)]
    dots += [(rng.uniform(24, 64), rng.uniform(14, 26), rng.uniform(0.5, 0.85)) for _ in range(5)] + [(99, 27, 0.8), (109, 24, 1.2), (134, 26, 0.9)]
    for x, h, r in dots:
        pores = np.maximum(pores, ridge(np.hypot((X - x) / 1.0, (Z - LIP(np.array(x)) - h) / 1.5), PORE * r))
    bone = bone - relief + 0.75 * seam + PORE_DEEP * pores * np.clip((Y - 6) / 3, 0, 1)

    condyle = meet(np.hypot(X - HINGE[0], Z - HINGE[1]) - 6.0, np.abs(Y - HINGE_Y) - 9.5, 1.6)
    bone = join(bone, condyle, 1.4)
    return g, sockets(g, bone, teeth, -1).astype(np.float32)


def mandible(step, side):
    rng = np.random.default_rng(950 + (side == "R"))
    g = sheet((13, 194), (0, 62), (-40, 18), step)
    X, Y, Z = g.X, g.Y, g.Z
    teeth = row("Lower", side)
    rim, keel = RIM(X), KEEL(X)
    low = np.clip((rim - Z) / np.maximum(rim - keel, 1), 0, 1)
    broad = along({4: 0, TIP + 0.5: 0, 12: 5, 13.4: 11, 16: 17, 20: 22, 26: 26.6, 34: 31, 46: 35.6, 60: 39.6, 76: 43.6, 92: 46.6, 108: 48, 124: 47.6, 140: 46.6, 156: 45.6, 166: 46.4, 176: 43, 190: 34})
    fall = np.interp(X, [10, 30, 70, 110, 150], [8, 9.5, 9, 7, 5])
    outer = Y - (broad(X) + np.interp(X, [10, 40, 90, 120], [1.2, 1.8, 1.4, 0.4]) * np.sin(np.pi * low) - fall * low ** 2.2)
    outer = even(np.broadcast_to(outer, g.shape).astype(np.float32), step)
    thick = np.interp(X, [12, 40, 90, 130, 155, 172], [11, 10, 9, 8, 13, 13])
    slab = meet(outer, -outer - thick, 1.5)
    flank = meet(Z - rim, keel - Z, 1.0)
    bone = meet(slab, np.broadcast_to(flank, g.shape), np.interp(X, [10, 60, 110, 150], [4.2, 3.4, 2.4, 2.0]).astype(np.float32))
    relief = np.zeros(g.shape, np.float32)
    relief += 1.5 * ridge(g.side(stroke([(78, -6), (98, -3.5), (120, -6), (142, -12), (160, -17)])), 2.2)
    relief -= 1.0 * ridge(g.side(stroke([(104, -11), (122, -13.5), (142, -18)])), 2.4)
    for t in teeth:
        beside, inward, above = around(g, t)
        r = np.sqrt(beside ** 2 + np.minimum(0, above + t.size * 0.6) ** 2 + np.maximum(0, np.abs(inward) - 9) ** 2)
        relief += 0.6 * ridge(r, 0.24 * t.size)
    seam = MIDLINE / 0.75 * ridge(Y, 0.5) * (X < 40)
    seam = np.maximum(seam, ridge(g.side(stroke([(90, 4), (92, -4), (88, -12), (92, -20)], 0.18, 7 + 100 * (side == "R"))), 0.42) * (Y > 20))
    pores = 0.0
    for k in range(13):
        x, z, r = 15 + 6 * k + rng.normal(0, 1.2), rng.choice([-5.5, -8.5, -12]) + rng.normal(0, 0.8), rng.uniform(0.55, 0.95)
        pores = np.maximum(pores, ridge(np.hypot(X - x, (Z - RIM(np.array(x)) - z) / 1.5), PORE * r))
    bone = bone + np.where(outer > -thick / 2, -relief + 0.75 * seam + PORE_DEEP * pores, 0)
    bone = meet(meet(bone, X - 177, 3.5), TIP - 0.3 - X, 1.5)
    bone = join(bone, meet(np.hypot(X - HINGE[0], Z - HINGE[1]) - 11.2, np.abs(Y - HINGE_Y) - 8.6, 1.6), 2.0)
    bone = cut(bone, np.hypot(X - HINGE[0], Z - HINGE[1]) - 7.7, 0.8)
    bone = cut(bone, np.maximum(HINGE[1] - 1.0 - Z, np.maximum(HINGE[0] - 9.6 - X, X - HINGE[0] - 11.2)), 1.0)
    return g, sockets(g, bone, teeth, 1).astype(np.float32)


def whole(left, right, g):
    y = g.ax[1]
    share = np.clip(y / 3, 0, 1)[None, :, None] * 0.5 + 0.5
    a, b = left * share + right * (1 - share), right * share + left * (1 - share)
    f = np.concatenate([a[:, :0:-1], b], 1)
    f = f + 0.10 * grain(f.shape, 15 / g.step, 5)
    return f, np.array([ahead(g.ax[0][0]), -y[-1], g.ax[2][0]])


KINDS = dict(Cranium=cranium, Mandible=mandible)


def side_of(job):
    kind, step, side = job
    return KINDS[kind](step, side)


if __name__ == "__main__":
    folder, step = pathlib.Path(sys.argv[1]), float(sys.argv[2]) if len(sys.argv) > 2 else 0.7
    folder.mkdir(exist_ok=True)
    with ProcessPoolExecutor(4) as pool:
        jobs = [(k, step, s) for k in KINDS for s in "LR"]
        done = dict(zip([(k, s) for k, _, s in jobs], pool.map(side_of, jobs)))
    out = {}
    for k in KINDS:
        f, at = whole(done[k, "L"][1], done[k, "R"][1], done[k, "L"][0])
        out[k] = surface(f, at, step, reach=2.2)
        print(k, len(out[k]["faces"]), "faces")
    out["teeth"] = dict(upper=[t for s in "LR" for t in planted(row("Upper", s), -1, 2.6)], lower=[t for s in "LR" for t in planted(row("Lower", s), 1, 2.6)])
    pickle.dump(out, open(folder / "skull.pkl", "wb"))
