"""Skull and lower jaw of Velo, in the measured millimetres of the fossil; velo.py stretches them into the character.

x runs from the snout tip to the neck, z = 0 is the front of the upper tooth line, y is measured from the midline.
Openings, bones and joints follow the reconstruction of Barsbold & Osmolska 1999, figures 4, 5 and 8;
the muzzle, tooth line, brow and cheeks are reshaped for Velo.
Each side is modelled on its own: `side` is "L" or "R" and changes every detail a little.
"""
import eyewear
import numpy as np
from scipy.ndimage import zoom
from dentition import row
from scipy.interpolate import PchipInterpolator, RegularGridInterpolator
from velo import WIDE, Arch, ahead, rise
from solid import (Half, STEP, along, ball, bar, closed, cut, even, grain, join, meet, oval,
                   region, ridge, stroke)

HINGE = (203.5, -12.0)
HINGE_Y = 25.5



def muzzle(x):
    """Blunt rounded front of the upper jaw, as half a width."""
    return 17.4 * (1 - (1 - np.clip(x, 0, 24) / 24) ** 2.5) ** 0.45


TOP = along({-1: 8, 0: 12, 1.5: 16.6, 4.5: 21.6, 10.5: 25.8, 18: 28.2, 26: 29.4, 34: 29.8, 44: 30.2, 53: 30.6, 65: 31.8, 78: 34, 92: 37.8,
             109: 42.6, 125: 47, 141: 50.6, 157: 52.8, 172: 53, 185: 51, 196: 48, 206: 44, 212: 41})
MARGIN = along({-1: -1.4, 0.3: -2.4, 1.6: -2.2, 4.5: -1.2, 10: -0.2, 24: 1.2, 43: 3.4, 58: 5.8, 78: 9.2, 97: 12.4, 110: 14.0, 119: 13.0, 128: 8.6, 138: 4.0, 150: 2.2, 164: 2.6,
                178: 4.6, 188: 6.0, 197: 1.0, 204: -9.0, 212: -12})
CHEEK = along({-0.5: 0} | {x: float(muzzle(x)) for x in (0.1, 0.5, 1.2, 2.5, 4.5, 7, 10, 14, 19, 24)} | {
    50: 19.4, 78: 22, 95: 25, 110: 28.6, 125: 33, 145: 36.4, 165: 39.2, 185: 39.6, 200: 38.6, 212: 37})
ROOF = along({-0.5: 0, 0.1: 1.6, 0.5: 2.8, 1.2: 3.4, 4: 4.6, 9: 5.4, 20: 6, 50: 7, 78: 7.8, 95: 8.6, 108: 9.2, 118: 10.6, 127: 18.5, 133: 24,
              139: 24.5, 150: 21.5, 164: 22, 171: 25, 178: 31.5, 190: 35.5, 204: 36, 212: 34})

NARIS = oval(14.6, 16.4, 5.4, 5.6, -16, 0.10)
NARIS_TURN = np.radians(58)
FOSSA = closed([(58, 14.5), (60, 20), (70, 24.5), (84, 28.5), (96, 32), (103, 29), (102, 22), (94, 19.6), (80, 17.4), (68, 15.4), (61, 14.2)])
TEARDROP = oval(76, 21.0, 5.6, 4.0, 18, -0.25)
PROMAXILLARY = [(62.4, 17.4, 2.0), (66.8, 16.8, 1.0)]
ANTORBITAL = oval(93, 25.4, 6.6, 4.9, 24, 0.12)
ORBIT = closed([(132.6, 25), (136.4, 34.6), (146.5, 41), (160, 42.4), (170.5, 38.6), (175, 31), (173.6, 22.4), (167, 15.4), (156, 11.6),
                (144, 11.8), (135.4, 16)])
EYE = (154, 27, 26.5), (25, 17, 19)
TEMPORAL = closed([(187.4, 27), (192, 27.4), (195, 23), (194.6, 15.6), (192, 8.4), (188, 4.6), (184, 6.4), (183, 13), (184, 20.6)])
CHEEKHOLE = oval(197.4, 0.6, 2.1, 6.4, 8)
ROOFHOLE = oval(195, 23, 12.2, 10.6, 0, 0.06)

UPPER_INSET, JAW_INSET, LOWER_INSET = 3.4, 7.2, 11.0
UPPER_ARCH = Arch(CHEEK, UPPER_INSET)
LOWER_ARCH = Arch(CHEEK, LOWER_INSET)
JAW_SIDE = closed([
    (3, -11.6), (12, -11.6), (24, -11.0), (40, -9.4), (57, -6.6), (78, -2.6), (97, 0.2), (110, 0.4), (121, 0.0), (131, -2.6), (141, -7.6), (153, -10.8),
    (165, -9.4), (178, -7.6), (187, -5.8), (193.4, -7.0), (197, -9), (203.5, -14), (211.5, -13), (219, -10.6), (222.6, -13.4), (217, -19.5), (206, -26),
    (189, -31.4), (165, -35.6), (142, -37.6), (115, -37.4), (80, -35), (45, -32), (22, -29.6), (8, -26.8), (0.8, -21.8), (-0.6, -13.8)], 900)
JAW_OUTER = along({118: 26.6, 130: 29.6, 145: 31.0, 165: 33.2, 185: 34, 203: 35.4, 214: 34, 224: 31, 240: 28})
JAW_THICK = along({0: 10, 30: 9.4, 80: 9.2, 118: 8.6, 146: 7.4, 172: 7.8, 188: 12, 197: 21, 203: 27, 212: 19.5, 224: 9})
JAW_WINDOW = oval(149, -22.0, 14.0, 4.6, -6, 0.12)


def jaw_plan():
    """Outline of the lower jaw from above, both sides, in drawn millimetres."""
    front = Arch(CHEEK, JAW_INSET).points
    front = front[front[:, 0] < ahead(100)]
    x = np.linspace(118, 240, 80)
    half = np.concatenate([front[::8], np.stack([ahead(x), WIDE * JAW_OUTER(x)], 1)])
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(half, axis=0).T))]
    half = PchipInterpolator(s, half)(np.linspace(0, s[-1], 500))
    return np.concatenate([half, half[:0:-1] * (1, -1)])


def jaw_rim(x):
    return np.interp(x, [3, 12, 24, 40, 57, 78, 97, 110], [-11.6, -11.6, -11.0, -9.4, -6.6, -2.6, 1.4, 4.4])


def varied(outline, rng, much=1.0):
    """The same opening as it would grow on another side: slightly moved, scaled and less even."""
    c = outline.mean(0)
    p = (outline - c) * (1 + rng.normal(0, 0.018 * much, 2)) + c + rng.normal(0, 0.35 * much, 2)
    a, size = np.arctan2(*(outline - c).T[::-1]), np.hypot(*(outline - c).T).mean()
    wave = sum(rng.normal(0, 0.028 * much * size / k) * np.sin(k * a + rng.uniform(0, 6.3)) for k in (2, 3, 4, 5))
    d = outline - c
    return p + d / np.hypot(*d.T)[:, None] * wave[:, None]


def foramina(rng, start, end, height, step, spread, size):
    """Nerve openings along a jaw: uneven gaps, uneven sizes, now and then a pair or none."""
    out, x = [], start + rng.uniform(0, step)
    while x < end:
        if rng.random() > 0.2:
            r = size * rng.lognormal(0, 0.38)
            out.append((x, float(height(x)) + rng.normal(0, spread), r, rng.uniform(0, 1.2), rng.uniform(1.0, 1.9)))
            if rng.random() < 0.18:
                out.append((x + rng.uniform(1.6, 2.6), out[-1][1] + rng.uniform(-2.2, 2.2), r * 0.6, rng.uniform(0, 3), 1.2))
        x += step * rng.lognormal(0, 0.62)
    return out


def pitted(g, holes):
    """Depth of small round or slanting openings; each runs out into a shallow groove."""
    out = np.zeros((g.shape[0], 1, g.shape[2]), np.float32)
    X, Z = g.X[:, :, :], g.Z[:, :, :]
    for x, z, r, a, long in holes:
        u, v = (X - x) * np.cos(a) + (Z - z) * np.sin(a), -(X - x) * np.sin(a) + (Z - z) * np.cos(a)
        deep = min(1.0, 0.45 + r * 0.55)
        out = np.maximum(out, deep * ridge(np.sqrt((u / long) ** 2 + v ** 2), r))
        out = np.maximum(out, 0.22 * deep * ridge(np.sqrt((np.clip(np.abs(u - 2.5 * r) - 2 * r, 0, None)) ** 2 + v ** 2), r * 0.8))
    return out


def saddle(g, room=1.4, long=12.0):
    """Where bone may stand so that the sunglasses rest on the bridge of the nose; ahead of and behind them it fades out."""
    pair = eyewear.DESIGNS["Wayfarer"]
    x, y, z = ahead(g.X), g.Y * WIDE, rise(g.X, g.Z)
    away = eyewear.SEAT[0] + eyewear.SCALE * eyewear.front(y / eyewear.SCALE, (z - eyewear.SEAT[2]) / eyewear.SCALE)
    outside = region(eyewear.opening(pair))
    grid = np.arange(0, 70, 0.4), np.arange(-40, 95, 0.4)
    look = RegularGridInterpolator(grid, outside(*grid), bounds_error=False, fill_value=0.0)
    y, z = np.broadcast_arrays(y, z)
    gap = look(np.stack([y, z], -1)).astype(np.float32)
    fade = np.maximum(0, np.abs(x - away - 0.8) - 3.6) / long
    return (gap + room - 22 * fade ** 1.7) / 1.4


def rounded_front(g, wide, reach=40):
    """Distance to the side walls that stays true around the blunt tip, where the width grows almost at once."""
    side = np.broadcast_to(g.Y - wide, g.shape).astype(np.float32)
    x, y = g.ax[0], g.ax[1]
    n = np.searchsorted(x, reach)
    w = np.maximum.accumulate(np.broadcast_to(wide, (len(x), 1, len(g.ax[2])))[:n, 0], 0) + 1e-4 * np.arange(n)[:, None]
    first = np.searchsorted(x, -0.5)
    tip = np.stack([np.interp(y, w[first:, k], x[first:n], right=reach) for k in range(w.shape[1])], 1)
    ahead_of = tip[None] - g.X
    near = np.abs(side) * np.abs(ahead_of) / np.sqrt(side ** 2 + ahead_of ** 2 + 1e-6)
    blend = np.clip((reach - 5 - g.X) / 15, 0, 1)
    return side + blend * (np.where(side > 0, near, -near) - side)


def turned(g, outline, angle):
    """Distance to an opening that looks forwards and outwards instead of straight to the side."""
    u, z = np.arange(-10, 262, 0.4), g.ax[2]
    look = RegularGridInterpolator((u, z), region(outline)(u, z))
    across = np.broadcast_to(g.X * np.cos(angle) + g.Y * np.sin(angle), g.shape)
    return look(np.stack([across, np.broadcast_to(g.Z, g.shape)], -1)).astype(np.float32)


def cranium(step=STEP, side="R"):
    rng = np.random.default_rng(700 + (side == "R"))
    odd = 100 * (side == "R")
    teeth = row("Upper", side, UPPER_ARCH, MARGIN)
    g = Half((-6, 262), (0, 46), (-24, 84), step)
    X, Y, Z = g.X, g.Y, g.Z
    top, foot = TOP(X), MARGIN(X)
    t = np.clip((Z - foot) / (top - foot), 0, 1.15)
    wide = CHEEK(X) + (ROOF(X) - CHEEK(X)) * np.clip((t - 0.2) / 0.8, 0, 1.2) ** np.interp(X, [0, 60, 105, 125, 150, 180, 205], [1.15, 1.15, 0.7, 0.95, 1.2, 1.6, 2.4])
    arch = np.interp(X, [0, 100, 125, 150, 170, 180, 195, 212], [0.42, 0.34, 0.34, 0.40, 0.42, 0.42, 0.50, 0.60]).astype(np.float32)
    walls = meet(rounded_front(g, wide), Z - (top - arch * Y ** 2 / np.maximum(ROOF(X), 5)),
                 np.interp(X, [0, 60, 105, 130, 150, 212], [8, 8, 5.5, 4.5, 5, 5.5]).astype(np.float32))
    walls = even(meet(walls, saddle(g), 3.0).astype(np.float32), step)

    holes = {n: g.side(region(varied(o, rng, k))) for n, (o, k) in dict(
        drop=(TEARDROP, 0.8), ant=(ANTORBITAL, 1), orbit=(ORBIT, 0.9), temporal=(TEMPORAL, 0.9), cheek=(CHEEKHOLE, 0.6)).items()}
    holes["naris"] = turned(g, varied(NARIS, rng), NARIS_TURN)
    for i, (x, z, r) in enumerate(PROMAXILLARY):
        holes[f"pro{i}"] = g.side(region(oval(x + rng.normal(0, 0.5), z + rng.normal(0, 0.4), r * 1.25, r, 30)))
    roofhole = g.above(region(varied(ROOFHOLE, rng, 0.8)))
    fossa = g.side(region(varied(FOSSA, rng)))
    face = np.clip((Y - 0.35 * wide) / 5, 0, 1)

    relief = np.zeros(g.shape, np.float32)
    sharp = 0.5 + 0.9 * np.clip((X - 80) / 30, 0, 1)
    sunk = face * 2.0 / (1 + np.exp(np.clip(fossa / sharp, -30, 30)))
    relief -= sunk
    relief += face * 0.55 * ridge(fossa - 1.5, 1.6) * np.clip((130 - X) / 10, 0, 1)
    nose = 1 / (1 + np.exp(np.clip((holes["naris"] - 3.0) / 0.8, -30, 30)))
    relief -= face * 2.2 * nose * np.clip((24 - Z) / 8, 0.2, 1)
    relief += face * 2.0 * ridge(holes["orbit"] - 2.2, 2.6) * np.clip((Z - 14) / 14, 0.3, 1)
    relief += face * 1.2 * ridge(holes["temporal"] - 1.6, 2.2)
    relief += 0.8 * ridge(roofhole - 1.4, 1.6) * (Z > 26)
    for pts, high, broad in [
        ([(140, -6), (155, -5), (168, -3), (178, 4)], 1.1, 3.4),
        ([(36, 3.5), (55, 0.5), (75, -1), (98, -1), (120, -1.5)], 0.7, 2.2),
        ([(183, 31), (195, 27.5), (207, 23.5)], 1.2, 2.6),
        ([(132.4, 34), (132.4, 20), (132, 4)], 0.8, 1.6),
        ([(178, 36), (179.4, 26), (177.4, 14)], 1.0, 2.4),
        ([(66, 25.2), (84, 28.4), (104, 34.4)], 0.8, 1.8),
    ]:
        relief += face * high * ridge(g.side(stroke(pts)), broad)
    boss = ball(g, (132.5, 24, 37), (9, 5, 4))
    for tooth in teeth:
        beside, inward, above = around(g, tooth)
        lift = np.sqrt((beside + 0.10 * above) ** 2 + np.maximum(0, above - tooth.size * 0.55) ** 2 + np.maximum(0, np.abs(inward) - 9) ** 2)
        relief += rng.uniform(0.3, 0.7) * ridge(lift, 0.26 * tooth.size)
    nuchal = X - 206.5 + 0.0045 * Y ** 2
    relief += 1.8 * ridge(nuchal, 2.4) * np.clip((Z - 26) / 8, 0, 1)
    relief += 1.0 * ridge(Y, 1.3) * np.clip((X - 180) / 8, 0, 1) * (Z > 40)
    relief -= 0.9 * ridge(Y, 2.6) * ridge(X - 40, 9) * (Z > 20)
    outer = walls - relief

    line = 0.0
    for pts, seed in [
        ([(31, 0.4), (31.4, 6), (34, 11), (41, 16.5), (54, 19.4), (74, 22.6), (92, 27.5)], 1),
        ([(110, 36.5), (118, 35.8), (128, 37.6)], 2),
        ([(114, 1.4), (124, -3), (134, -8.4)], 3),
        ([(176.5, 16), (182, 19), (186.5, 17.4)], 4),
        ([(168, -5.8), (178, -5), (188, -7.4)], 5),
        ([(184, 33), (192, 31), (199, 27), (206, 25.5)], 6),
        ([(190.6, 2), (193.4, 13), (196, 24)], 7),
    ]:
        line = np.maximum(line, face * ridge(g.side(stroke(pts, 0.45, seed + odd)), 0.42))
    roofward = np.clip((Z - top + 12) / 5, 0, 1)
    for pts, wig, seed in [
        ([(60, 7.0), (95, 8.2), (120, 9.4), (142, 9), (146, 4), (143, 0)], 0.35, 9),
        ([(191, 0), (190, 5), (192, 9), (191, 13)], 0.7, 10),
        ([(177, 16), (181, 21), (180, 27)], 0.5, 11),
    ]:
        line = np.maximum(line, roofward * ridge(g.above(stroke(pts, wig, seed + odd)), 0.45))
    line = np.maximum(line, roofward * ridge(Y, 0.4) * np.clip((X - 6) / 4, 0, 1) * np.clip((182 - X) / 6, 0, 1))
    outer = outer + 0.55 * line

    dots = foramina(rng, 28, 112, lambda x: MARGIN(np.array(x)) + 5.6 - 0.012 * (x - 28), 7.4, 1.1, 0.62)
    dots += foramina(rng, 34, 70, lambda x: MARGIN(np.array(x)) + 11, 15, 1.6, 0.42)
    dots += [(x + rng.normal(0, 0.8), z + rng.normal(0, 0.8), 0.6 * rng.lognormal(0, 0.35), rng.uniform(0, 3), rng.uniform(1, 1.6))
             for x, z in [(6.5, 9.6), (9.6, 6), (12.4, 9), (16.6, 7), (21, 8.4)] if rng.random() < 0.85]
    dots += [(x + rng.normal(0, 1), z + rng.normal(0, 0.6), 0.6, 0.3, 1.8) for x, z in [(42, 24.6), (52, 24.4), (145, -3.4), (150, 3), (171, 5), (190, 30)]]
    dots += [(150 + rng.normal(0, 1), -4.4, 1.1, 0.1, 2.0)]
    outer = outer + 2.1 * face * pitted(g, dots)

    thick = 2.7 + 2.6 * np.clip((9 - (Z - foot)) / 4, 0, 1) * np.clip((122 - X) / 12, 0, 1)
    thick = np.maximum(thick, 3.4 * np.clip((X - 128) / 12, 0, 1))
    hollow = walls + thick + sunk
    bone = cut(outer, hollow, 1.2)
    bone = join(bone, np.maximum(boss, walls - 1.6), 2.5)
    bone = meet(bone, foot - Z, 1.8)
    bone = meet(bone, X - np.interp(Z, [-14, 0, 12, 24, 34, 50], [203.5, 201, 204, 210, 209, 209]), 2)
    for name, k in dict(naris=1.2, drop=1.0, ant=1.0, orbit=1.4, temporal=1.4, cheek=1.0, pro0=0.6, pro1=0.6).items():
        bone = cut(bone, np.maximum(holes[name], 3.4 - Y), k)

    bone = join(bone, inside(g, walls, hollow, top), 1.8)
    bone = join(bone, meet(walls + 4.2, np.minimum(holes["temporal"], holes["cheek"]) - 3, 1.5), 1.6)
    bone = join(bone, dome(g, step), 9.0)
    bone = sockets(g, bone, teeth, -1, rng)
    bone = meet(bone, -1.8 - X, 1.6)
    calm = np.minimum.reduce([np.broadcast_to(np.abs(h), g.shape) for h in (*holes.values(), roofhole)])
    return g, bone, np.minimum(outer + 7.0, bone), calm


def dome(g, step):
    """The high round braincase, drawn for the character: it covers the openings of the roof and leaves a shallow temple."""
    x, y, z = ahead(g.X), g.Y * WIDE, rise(g.X, g.Z)
    long, tall = np.where(x > 136, 61, 66), np.where(z > 42, 45, 38)
    u, w, v = np.abs(x - 136) / long, np.abs(z - 42) / tall, np.abs(y) / (54 - 5 * np.clip((z - 42) / 45, 0, 1))
    skull = (((u ** 2.05 + w ** 2.05) + v ** 2.05) ** (1 / 2.05) - 1) * 48
    skull -= 0.5 * ridge(y, 6) * np.clip((x - 92) / 30, 0, 1) * np.clip((z - 60) / 15, 0, 1)
    skull -= 2.2 * ridge(np.hypot((x - 170) / 1.0, (z - 62) / 1.0) - 30, 5) * np.clip((y - 18) / 14, 0, 1) * np.clip((z - 48) / 12, 0, 1)
    skull += 3.4 * np.exp(-(((x - 165) / 20) ** 2 + ((z - 50) / 15) ** 2) ** 2) * np.clip((y - 20) / 10, 0, 1)
    socket = ball(g, (EYE[0][0], EYE[0][1] + 6, EYE[0][2] - 1), (22, 21, 17.5))
    pane = eyewear.SEAT[0] + eyewear.SCALE * eyewear.front(y / eyewear.SCALE, (z - eyewear.SEAT[2]) / eyewear.SCALE)
    skull = meet(skull, pane + 13.0 - x, 9.0)
    return cut(skull / 1.4, socket, 2.0).astype(np.float32)


def inside(g, walls, hollow, top):
    """Palate, braincase, back of the skull and the quadrates that carry the jaw."""
    X, Y, Z = g.X, g.Y, g.Z
    vault = np.interp(X, [0, 12, 30, 60, 90, 110], [9, 9.6, 9.8, 11, 15.5, 18.5])
    shelf = np.maximum(np.abs(Z - vault - 0.10 * np.maximum(0, 9 - Y)) - 1.1, np.maximum(hollow - 1.0, X - 112))
    choana = g.above(region(closed([(58, 3.6), (72, 2.4), (92, 2.6), (103, 5), (104, 9.4), (92, 10.4), (74, 8.6), (62, 7)])))
    out = cut(shelf, choana, 1.0)
    for pts, flat, axis in [
        ([(30, 0, 8, 1.5), (80, 0, 10.4, 1.4), (118, 0, 15.6, 1.2)], 2.0, "z"),
        ([(103, 4.6, 21, 0.9), (111, 5.4, 22, 1.5), (119, 7.6, 21, 2.1), (124, 11, 18, 2.5), (124, 16, 17, 2.6), (123, 23, 17, 2.6)], 1.0, None),
        ([(124, 12, 17, 2.2), (114, 14.6, 18, 1.8), (106, 15, 17.4, 1.6)], 1.0, None),
        ([(123, 9, 17, 2.2), (138, 6.4, 12, 1.8), (154, 7, 7.4, 2.2), (170, 9.4, 2.6, 2.4), (186, 15, 1.2, 2.2), (199, 21.5, 3, 2.4)], 1.7, "z"),
        ([(118, 1.4, 16, 1.2), (136, 2.6, 11, 1.4), (154, 6, 4.6, 1.8)], 1.6, "z"),
        ([(153, 8, 4, 2.4), (156, 16, 3.4, 2.2), (157, 23, 1, 2.0), (153, 28.6, -3.4, 2.2)], 1.0, None),
        ([(156, 16, 3, 2.4), (163, 17.6, -2.6, 2.2), (166, 16.4, -5.4, 1.5)], 1.0, None),
        ([(203.5, HINGE_Y, -11, 4.4), (201.6, 25.8, -3, 2.9), (202.4, 27, 9, 2.7), (206, 29, 22, 3.2)], 1.0, None),
        ([(202, 25, -2, 2.0), (198, 20, 4, 2.2), (199, 22, 12, 2.0), (204, 27, 18, 2.2)], 0.7, "x"),
        ([(206, 5, 18, 6.0), (210.6, 16, 17, 6.2), (215.6, 26, 15.4, 5.6), (221, 32, 13.4, 4.4)], 0.5, "x"),
        ([(203, 34, 26, 2.8), (211, 33.6, 22, 2.8), (219, 33, 17, 2.4)], 1.0, None),
        ([(208, 0, 9.6, 5.0), (197, 0, 8, 4.6), (184, 0, 6.6, 3.0), (164, 0, 5.4, 1.7), (140, 0, 8.4, 1.0)], 1.0, None),
        ([(200, 3, 7, 3.6), (194, 8, 1.6, 2.6), (191, 11.4, -4.4, 2.0)], 1.0, None),
        ([(207, 3.6, 7, 3.6), (208, 6.4, 2.4, 2.8)], 1.0, None),
    ]:
        out = join(out, bar(g, pts, flat, axis), 2.4)
    brain = np.maximum(ball(g, (198, 0, 29), (14.5, 14, 21)), Z - top + 2)
    brain -= 0.9 * ridge(Z - 24 - 0.5 * (X - 190), 1.8) - 1.2 * ridge(Z - 17 - 0.4 * (X - 190), 1.6) + 1.0 * ridge(np.hypot(X - 190, Z - 13), 1.5)
    out = join(out, brain, 3.0)
    out = join(out, bar(g, [(180, 5, 41, 3.0), (187, 7.4, 33, 2.6), (191, 8, 24, 2.4)], 0.6, "y"), 2.5)
    plate = np.maximum(np.maximum(np.abs(X - 206.5) - 2.0, walls + 0.8), np.maximum(12 - Z, Y - 12 - np.maximum(0, Z - 14) * 2.0))
    plate = plate - 1.3 * ridge(Y, 1.5) * np.clip((Z - 27) / 4, 0, 1) - 0.8 * ridge(Y - 11 - 0.25 * (Z - 27), 1.6) + 1.1 * ridge(np.hypot(Y - 6.4, (Z - 30.5) * 0.45), 1.3)
    out = join(out, plate, 2.0)
    condyle = meet(np.hypot(X - HINGE[0], Z - HINGE[1]) - 4.5 - 0.45 * np.cos((Y - HINGE_Y) / 2.3), np.abs(Y - HINGE_Y) - 7.6, 2.4)
    out = join(out, condyle, 1.8)
    socket = np.maximum(np.maximum(np.abs(ball(g, *EYE)) - 1.2, walls + 1.4), Z - top + 2)
    socket = cut(socket, np.maximum(np.hypot(X - 162, Z - 25) - 2.6, Y - 24), 0.8)
    out = join(out, socket, 2.0)
    out = cut(out, np.hypot(np.hypot(Z - 20.4, Y), np.maximum(0, 199 - X)) - 4.9, 1.2)
    return join(out, ball(g, (211.6, 0, 11.4), (4.6, 4.4, 4.2)), 1.2)


def around(g, tooth):
    """Drawn distances from a tooth: along its row, across it, and up."""
    X, Y, Z = ahead(g.X), g.Y * WIDE, rise(g.X, g.Z)
    c, s = np.cos(tooth.heading), np.sin(tooth.heading)
    return tuple(a.astype(np.float32) for a in ((X - tooth.x) * c + (Y - tooth.y) * s, -(X - tooth.x) * s + (Y - tooth.y) * c, Z - tooth.z))


def sockets(g, bone, teeth, way, rng):
    """Every tooth stands in its own hole: a slightly raised, uneven lip, a dark gap and scalloped bone between."""
    for tooth in teeth:
        a, b = tooth.base
        beside, inward, above = around(g, tooth)
        c, s = np.cos(tooth.twist), np.sin(tooth.twist)
        u, v = beside * c + inward * s, inward * c - beside * s
        ring = (np.sqrt((u / a) ** 2 + (v / b) ** 2) - 1) * min(a, b)
        lip, high = rng.uniform(0.8, 1.2), rng.uniform(-0.2, 0.6)
        bone = join(bone, np.maximum(ring - lip, np.abs(above - way * high) - 1.7), 1.6)
        bone = cut(bone, np.maximum(ring - rng.uniform(0.32, 0.5), np.abs(above - way * 1.4) - 3.2), 0.4)
    return bone


def mandible(step=STEP, side="R"):
    rng = np.random.default_rng(800 + (side == "R"))
    odd = 100 * (side == "R")
    teeth = row("Lower", side, LOWER_ARCH, jaw_rim)
    g = Half((0, 230), (0, 42), (-54, 10), step)
    X, Y, Z = g.X, g.Y, g.Z
    flank = g.side(region(JAW_SIDE))
    thick = JAW_THICK(X)
    low = np.clip((-rise(X, Z) - 14) / 27, 0, 1.15)
    plan = region(jaw_plan())(ahead(g.ax[0]), g.ax[1] * WIDE)[:, :, None] + np.interp(X, [20, 70, 110, 170], [6, 9, 17, 21]) * low ** np.interp(X, [10, 60, 120], [2.6, 2.2, 1.7])
    plan = plan - np.interp(X, [0, 14, 60, 100, 125], [1.0, 4.0, 5.0, 3.0, 0]) * np.sin(np.pi * np.clip(low, 0, 1)) ** 1.3
    thick = thick + 4.0 * low * np.clip((60 - X) / 40, 0, 1)
    window = g.side(region(varied(JAW_WINDOW, rng, 0.8)))
    relief = np.zeros(g.shape, np.float32)
    relief += 1.1 * ridge(g.side(stroke([(128, -14.5), (145, -13), (165, -12.5), (188, -16)])), 2.8)
    relief += 0.6 * ridge(g.side(stroke([(112, -29), (140, -30.6), (170, -29.6), (196, -23.6)])), 3.2)
    relief += 0.6 * ridge(window - 1.8, 1.8) - 0.7 * ridge(window, 6)
    for tooth in teeth:
        beside, inward, above = around(g, tooth)
        r = np.sqrt(beside ** 2 + np.minimum(0, above + tooth.size * 0.7) ** 2 + np.maximum(0, np.abs(inward) - 9) ** 2)
        relief = relief + rng.uniform(0.2, 0.5) * ridge(r, 0.24 * tooth.size)
    line = 0.0
    for pts, seed in [
        ([(118, -13.4), (125, -17.4), (134, -19.6)], 21), ([(136, -25.6), (126, -27.8), (113, -31.6)], 22),
        ([(164, -21), (176, -22.4), (190, -23), (200, -20.5)], 23), ([(191, -13), (195, -19), (191, -28)], 24),
    ]:
        line = np.maximum(line, ridge(g.side(stroke(pts, 0.45, seed + odd)), 0.42))
    dots = foramina(rng, 9, 112, lambda x: float(jaw_rim(x)) - 4.0 - 0.01 * x, 7.0, 0.55, 0.60)
    dots += foramina(rng, 8, 40, lambda x: -14.5 - 0.06 * x, 9, 1.2, 0.5)
    dots += [(181 + rng.normal(0, 0.8), -16.6, 1.9, 0.1, 1.6)]
    canal = g.side(stroke([(24, -16), (60, -19), (100, -23), (130, -23.4)]))
    lateral = g.side(stroke([(50, -17), (80, -20), (112, -21.4)]))
    face = relief - 0.55 * line - 2.0 * pitted(g, dots) - 0.6 * ridge(lateral, 1.0)
    slab = np.abs(plan + thick / 2) - thick / 2 - np.where(plan > -thick / 2, face, -1.0 * ridge(canal, 2.0))
    bone = meet(slab, flank, np.interp(X, [0, 20, 60, 110, 150], [9, 9, 7, 4.5, 3.2]).astype(np.float32)).astype(np.float32)
    bone = cut(bone, window, 1.2)
    bone = join(bone, bar(g, [(203, 24, -20, 3.4), (207, 18, -19, 2.0)]), 2.4)
    bone = cut(bone, np.hypot(X - HINGE[0], Z - HINGE[1]) - 5.7, 1.0)
    bone = sockets(g, bone, teeth, 1, rng)
    return g, bone, np.broadcast_to(np.abs(window), g.shape)


def whole(left, right, step):
    """Joins the two sides; within a few millimetres of the midline they share one surface."""
    y = np.arange(left.shape[1]) * step
    share = np.clip(y / 3, 0, 1)[None, :, None] * 0.5 + 0.5
    a, b = left * share + right * (1 - share), right * share + left * (1 - share)
    return np.concatenate([a[:, :0:-1], b], 1).astype(np.float32)


def weathered(g, sides, calms, seed):
    """Both halves together with a little warp and grain, quiet around the openings."""
    f = whole(*(even(b, g.step) for b in sides), g.step)
    n, mm = f.shape, 1 / g.step
    loud = np.clip(whole(*calms, g.step) / 4, 0.05, 1)
    fibre = zoom(grain((n[0] // 7 + 2, n[1], n[2]), 1.2 * mm, seed + 3), (7, 1, 1), order=2)[: n[0]]
    f += loud * (0.32 * grain(n, 17 * mm, seed) + 0.07 * grain(n, 6 * mm, seed + 1) + 0.035 * grain(n, 1.8 * mm, seed + 2) + 0.05 * fibre)
    return f, (g.ax[0][0], -g.ax[1][-1], g.ax[2][0])
