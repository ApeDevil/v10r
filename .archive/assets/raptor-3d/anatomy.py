"""Skull and lower jaw of the raptor mascot, in millimetres.

x runs from the snout tip to the neck, z = 0 is the front of the upper tooth line, y is measured from the midline.
Outlines and openings follow the reconstruction of Barsbold & Osmolska 1999, figures 4, 5 and 8.
Each side is modelled on its own: `side` is "L" or "R" and changes every detail a little.
"""
import numpy as np
from scipy.ndimage import zoom
from dentition import row
from solid import (Half, STEP, along, ball, bar, closed, cut, even, grain, join, meet, oval,
                   region, ridge, stroke)

HINGE = (203.5, -12.0)
HINGE_Y = 25.5

TOP = along({-1: 9, 0: 12.5, 1.5: 17, 4.5: 21.5, 10.5: 26, 18: 29.4, 26: 31, 34: 31, 44: 29.8, 53: 29, 65: 29.3, 78: 30.8,
             92: 34, 109: 38, 125: 42.2, 141: 45.6, 160: 48.6, 175: 49.8, 188: 48.6, 198: 47.8, 207: 48.6, 212: 47})
MARGIN = along({-1: 3, 2: 0.8, 10: 0, 27: 0, 43: -2.4, 58: -5.6, 78: -7.8, 97: -8.3, 113: -7.6, 133: -9, 144: -11.3, 167: -10.5,
                191: -11.3, 212: -12})
CHEEK = along({-0.5: 0, 0: 2.2, 1.2: 4.8, 4: 7.8, 9: 10.2, 17: 11.5, 30: 12.5, 50: 13.5, 78: 15, 95: 17, 110: 20, 125: 24.5,
               145: 29.5, 165: 33.5, 185: 36.5, 200: 37.5, 212: 36.5})
ROOF = along({-0.5: 0, 0: 1.2, 1.2: 3, 4: 5, 9: 6.8, 20: 8.2, 50: 9.2, 78: 10.2, 95: 11.4, 110: 14.5, 124: 22.5, 132: 25.5, 139: 22.5,
              150: 15.2, 164: 15.6, 171: 21, 178: 31.5, 190: 36.5, 204: 37, 212: 35})

NARIS = oval(28.3, 20.6, 10.6, 6.2, 9, 0.12)
FOSSA = closed([(62, 10.5), (64, 17), (75, 22.5), (92, 27.5), (106, 34), (127, 37), (136, 36), (135, 22), (133, 4), (112, 0.5), (102, 3.5),
                (91, 4.5), (75, 5), (65, 6.5)])
TEARDROP = oval(78.4, 13.6, 5.6, 3.5, 14, -0.28)
PROMAXILLARY = [(65.0, 9.6, 1.5), (70.2, 8.0, 1.0)]
ANTORBITAL = closed([(91, 16), (94.5, 22.5), (102, 28.5), (112.5, 32), (122, 32.6), (128.5, 29.5), (130.2, 21), (130, 11), (128.6, 4.6),
                     (118, 2.6), (110, 2.8), (102, 5), (94, 9.6)])
ORBIT = closed([(134.6, 24), (138.8, 37), (150.5, 42.4), (164, 42), (174.5, 37.5), (179, 29.5), (178.4, 21), (174, 13), (165, 7),
                (152, 3.2), (141, 3.8), (135.4, 8)])
TEMPORAL = closed([(188, 26.6), (194, 27.4), (197, 23), (195.4, 16), (193, 9), (190.4, 1), (186, -4), (181.6, -1.6), (179.6, 5.4),
                   (182, 12), (186.6, 17), (184.6, 22.5)])
CHEEKHOLE = oval(197.4, 0.6, 2.1, 6.4, 8)
ROOFHOLE = oval(195, 23, 12.2, 10.6, 0, 0.06)

JAW_SIDE = closed([
    (6.6, -10), (10, -6.6), (24, -6.6), (40, -8.2), (57, -11.6), (78, -13.8), (97, -14.3), (113, -13.6), (130, -12.4), (145, -9.6),
    (158, -7.6), (170, -8.2), (182, -11.2), (193, -12.6), (203.5, -14), (211.5, -13), (219, -10.6), (222.6, -13.4), (217, -19), (205, -24),
    (188, -29), (165, -32.4), (142, -33.4), (115, -31), (80, -27), (45, -22.2), (22, -19.2), (11, -15.6)], 900)
JAW_OUTER = along({5: 2.6, 8: 4.4, 12: 5.6, 20: 6.6, 34: 7.5, 50: 8.3, 80: 10.0, 104: 13.6, 124: 18, 145: 23, 165: 27.5, 185: 31.5,
                   203: 35, 214: 33.5, 224: 30})
JAW_THICK = along({5: 4.6, 12: 6, 30: 6.2, 80: 6.4, 118: 6.2, 146: 4.8, 172: 5.2, 188: 8, 197: 14, 203: 18.5, 212: 13, 224: 6})
JAW_WINDOW = oval(149, -22.0, 14.0, 4.2, -8, 0.12)


def upper_row(x):
    return CHEEK(x) - np.interp(x, [0, 5, 12, 30], [2.7, 2.8, 3.0, 3.0])


def lower_row(x):
    return JAW_OUTER(x) - np.interp(x, [8, 20], [2.5, 2.8])


def jaw_rim(x):
    return np.interp(x, [7, 10, 24, 40, 57, 78, 97, 113], [-9.4, -6.6, -6.6, -8.2, -11.6, -13.8, -14.3, -13.6])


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
        if rng.random() > 0.12:
            r = size * rng.lognormal(0, 0.38)
            out.append((x, float(height(x)) + rng.normal(0, spread), r, rng.uniform(0, 1.2), rng.uniform(1.0, 1.9)))
            if rng.random() < 0.18:
                out.append((x + rng.uniform(1.6, 2.6), out[-1][1] + rng.uniform(-2.2, 2.2), r * 0.6, rng.uniform(0, 3), 1.2))
        x += step * rng.lognormal(0, 0.42)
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


def cranium(step=STEP, side="R"):
    rng = np.random.default_rng(700 + (side == "R"))
    odd = 100 * (side == "R")
    teeth = row("Upper", side)
    g = Half((-6, 228), (0, 44), (-24, 58), step)
    X, Y, Z = g.X, g.Y, g.Z
    top, foot = TOP(X), MARGIN(X)
    t = np.clip((Z - foot) / (top - foot), 0, 1.15)
    wide = CHEEK(X) + (ROOF(X) - CHEEK(X)) * t ** np.interp(X, [0, 60, 105, 125, 150, 180, 205], [2.2, 2.2, 1.5, 1.6, 1.3, 1.6, 2.4])
    arch = np.interp(X, [0, 100, 125, 150, 170, 180, 195, 212], [0.42, 0.34, 0.20, 0.16, 0.22, 0.30, 0.46, 0.60]).astype(np.float32)
    walls = meet(Y - wide, Z - (top - arch * Y ** 2 / np.maximum(ROOF(X), 1)),
                 np.interp(X, [0, 60, 105, 130, 150, 212], [6, 6.5, 5, 3, 3.5, 4.5]).astype(np.float32))
    walls = even(walls.astype(np.float32), step)

    holes = {n: g.side(region(varied(o, rng, k))) for n, (o, k) in dict(
        naris=(NARIS, 1), drop=(TEARDROP, 0.8), ant=(ANTORBITAL, 1), orbit=(ORBIT, 0.9), temporal=(TEMPORAL, 0.9), cheek=(CHEEKHOLE, 0.6)).items()}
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
    relief -= face * 1.0 * nose * np.clip((24 - Z) / 8, 0.2, 1)
    relief += face * 1.1 * ridge(holes["orbit"] - 1.6, 2.0) * np.clip((Z - 14) / 14, 0.3, 1)
    relief += face * 0.6 * ridge(holes["temporal"] - 1.4, 2)
    relief += 0.8 * ridge(roofhole - 1.4, 1.6) * (Z > 26)
    for pts, high, broad in [
        ([(140, -6), (155, -5), (168, -3), (178, 4)], 1.1, 3.4),
        ([(36, 3.5), (55, 0.5), (75, -1), (98, -1), (120, -1.5)], 0.7, 2.2),
        ([(183, 31), (195, 27.5), (207, 23.5)], 1.2, 2.6),
        ([(132.4, 34), (132.4, 20), (132, 4)], 0.8, 1.6),
        ([(181, 36), (182.4, 26), (180.4, 16)], 1.0, 2.4),
        ([(66, 25.2), (84, 28.4), (104, 34.4)], 0.8, 1.8),
    ]:
        relief += face * high * ridge(g.side(stroke(pts)), broad)
    boss = ball(g, (132.5, 24, 37), (9, 5, 4))
    for tooth in teeth:
        lift = np.sqrt((X - tooth.x + 0.10 * (Z - foot)) ** 2 + np.maximum(0, Z - foot - tooth.size * 0.55) ** 2)
        relief += face * rng.uniform(0.25, 0.7) * np.clip((tooth.x - 4) / 6, 0.2, 1) * ridge(lift, 2.3)
    nuchal = X - 206.5 + 0.0045 * Y ** 2
    relief += 1.8 * ridge(nuchal, 2.4) * np.clip((Z - 26) / 8, 0, 1)
    relief += 1.0 * ridge(Y, 1.3) * np.clip((X - 180) / 8, 0, 1) * (Z > 40)
    relief -= 0.9 * ridge(Y, 2.6) * ridge(X - 40, 9) * (Z > 20)
    outer = walls - relief

    line = 0.0
    for pts, seed in [
        ([(27, 0.4), (27.4, 6), (32, 11), (41, 16.5), (54, 19.4), (74, 22.6), (92, 27.5)], 1),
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

    dots = foramina(rng, 28, 112, lambda x: MARGIN(np.array(x)) + 5.6 - 0.012 * (x - 28), 6.2, 0.6, 0.62)
    dots += foramina(rng, 34, 70, lambda x: MARGIN(np.array(x)) + 11, 15, 1.6, 0.42)
    dots += [(x + rng.normal(0, 0.8), z + rng.normal(0, 0.8), 0.6 * rng.lognormal(0, 0.35), rng.uniform(0, 3), rng.uniform(1, 1.6))
             for x, z in [(4.6, 5), (5.5, 10.6), (6.4, 16.5), (9.6, 4.6), (12.4, 7.8), (16.6, 4.4), (21, 5.4)] if rng.random() < 0.85]
    dots += [(x + rng.normal(0, 1), z + rng.normal(0, 0.6), 0.6, 0.3, 1.8) for x, z in [(42, 24.6), (52, 24.4), (145, -3.4), (190, 30)]]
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
    bone = cut(bone, np.maximum(roofhole, 24 - Z), 1.6)

    bone = join(bone, inside(g, walls, hollow, top), 1.8)
    bone = sockets(g, bone, teeth, upper_row, MARGIN, -1, rng)
    bone = np.maximum(bone, -0.2 - X)
    calm = np.minimum.reduce([np.broadcast_to(np.abs(h), g.shape) for h in (*holes.values(), roofhole)])
    return g, bone, np.minimum(outer, bone), calm


def inside(g, walls, hollow, top):
    """Palate, braincase, back of the skull and the quadrates that carry the jaw."""
    X, Y, Z = g.X, g.Y, g.Z
    vault = np.interp(X, [0, 12, 30, 60, 110], [8, 8.4, 7.6, 5.4, 5.0])
    shelf = np.maximum(np.abs(Z - vault - 0.10 * np.maximum(0, 9 - Y)) - 1.1, np.maximum(hollow - 1.0, X - 112))
    choana = g.above(region(closed([(58, 3.6), (72, 2.4), (92, 2.6), (103, 5), (104, 9.4), (92, 10.4), (74, 8.6), (62, 7)])))
    out = cut(shelf, choana, 1.0)
    for pts, flat, axis in [
        ([(30, 0, 8, 1.5), (80, 0, 7.4, 1.4), (118, 0, 8.6, 1.2)], 2.0, "z"),
        ([(103, 4.6, 14.4, 0.9), (111, 5.4, 15.6, 1.5), (119, 7.6, 13.4, 2.1), (124, 11, 8, 2.5), (124, 15, 2.4, 2.6), (122, 20, -2.6, 2.4)], 1.0, None),
        ([(124, 12, 5, 2.2), (114, 14.6, -1, 1.8), (106, 15, -4, 1.6)], 1.0, None),
        ([(123, 9, 9, 2.2), (138, 6.4, 6.8, 1.8), (154, 7, 4.4, 2.2), (170, 9.4, 2.6, 2.4), (186, 15, 1.2, 2.2), (199, 21.5, 3, 2.4)], 1.7, "z"),
        ([(118, 1.4, 8.6, 1.2), (136, 2.6, 7, 1.4), (154, 6, 4.6, 1.8)], 1.6, "z"),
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
    brain = np.maximum(ball(g, (199, 0, 27), (13.5, 12.6, 17.5)), Z - top + 2)
    brain -= 0.9 * ridge(Z - 24 - 0.5 * (X - 190), 1.8) - 1.2 * ridge(Z - 17 - 0.4 * (X - 190), 1.6) + 1.0 * ridge(np.hypot(X - 190, Z - 13), 1.5)
    out = join(out, brain, 3.0)
    out = join(out, bar(g, [(180, 5, 41, 3.0), (187, 7.4, 33, 2.6), (191, 8, 24, 2.4)], 0.6, "y"), 2.5)
    plate = np.maximum(np.maximum(np.abs(X - 206.5) - 2.0, walls + 0.8), np.maximum(12 - Z, Y - 12 - np.maximum(0, Z - 14) * 2.0))
    plate = plate - 1.3 * ridge(Y, 1.5) * np.clip((Z - 27) / 4, 0, 1) - 0.8 * ridge(Y - 11 - 0.25 * (Z - 27), 1.6) + 1.1 * ridge(np.hypot(Y - 6.4, (Z - 30.5) * 0.45), 1.3)
    out = join(out, plate, 2.0)
    condyle = meet(np.hypot(X - HINGE[0], Z - HINGE[1]) - 4.5 - 0.45 * np.cos((Y - HINGE_Y) / 2.3), np.abs(Y - HINGE_Y) - 7.6, 2.4)
    out = join(out, condyle, 1.8)
    out = cut(out, np.hypot(np.hypot(Z - 20.4, Y), np.maximum(0, 199 - X)) - 4.9, 1.2)
    return join(out, ball(g, (211.6, 0, 11.4), (4.6, 4.4, 4.2)), 1.2)


def sockets(g, bone, teeth, line, rim, way, rng):
    """Every tooth stands in its own hole: a slightly raised, uneven lip, a dark gap and scalloped bone between."""
    X, Y, Z = g.X, g.Y, g.Z
    for tooth in teeth:
        a, b = tooth.base
        x = tooth.x
        y, z = float(line(x)), float(rim(np.array(x)))
        slope = np.arctan2(float(line(x + 0.6) - line(max(x - 0.6, 0.2))), 1.2) + tooth.twist
        u = (X - x) * np.cos(slope) + (Y - y) * np.sin(slope)
        v = -(X - x) * np.sin(slope) + (Y - y) * np.cos(slope)
        ring = (np.sqrt((u / a) ** 2 + (v / b) ** 2) - 1) * min(a, b)
        lip, high = rng.uniform(0.75, 1.15) if x > 12 else 0.6, rng.uniform(-0.2, 0.55)
        bone = join(bone, np.maximum(ring - lip, np.abs(Z - z - way * high) - 1.5), 1.5)
        bone = cut(bone, np.maximum(ring - rng.uniform(0.32, 0.5), np.abs(Z - z - way * 1.4) - 3.0), 0.4)
    return bone


def mandible(step=STEP, side="R"):
    rng = np.random.default_rng(800 + (side == "R"))
    odd = 100 * (side == "R")
    teeth = row("Lower", side)
    g = Half((0, 230), (0, 42), (-42, 0), step)
    X, Y, Z = g.X, g.Y, g.Z
    flank = g.side(region(JAW_SIDE))
    out, thick = JAW_OUTER(X), JAW_THICK(X)
    belly = np.clip((-Z - 10) / 20, 0, 1)
    middle = out - thick / 2 - 1.3 * belly ** 2 * np.clip((X - 20) / 40, 0, 1)
    window = g.side(region(varied(JAW_WINDOW, rng, 0.8)))
    relief = np.zeros(g.shape, np.float32)
    relief += 1.1 * ridge(g.side(stroke([(128, -14.5), (145, -13), (165, -12.5), (188, -16)])), 2.8)
    relief += 0.6 * ridge(g.side(stroke([(112, -29), (140, -30.6), (170, -29.6), (196, -23.6)])), 3.2)
    relief += 0.6 * ridge(window - 1.8, 1.8) - 0.7 * ridge(window, 6)
    for tooth in teeth:
        r = np.sqrt((X - tooth.x) ** 2 + np.minimum(0, Z - float(jaw_rim(tooth.x)) + tooth.size * 0.7) ** 2)
        relief += rng.uniform(0.15, 0.5) * ridge(r, 2.0)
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
    slab = np.abs(Y - middle) - thick / 2 - np.where(Y > middle, face, -1.0 * ridge(canal, 2.0))
    slope = np.sqrt(1 + np.gradient(out[:, 0, 0], step) ** 2)[:, None, None]
    bone = meet(slab / slope, flank, 2.6).astype(np.float32)
    bone = cut(bone, window, 1.2)
    bone = join(bone, bar(g, [(9, 0, -12.4, 3.0), (18, 0, -14.4, 3.2), (32, 1, -17.4, 2.0)], 1.5, "z"), 2.0)
    bone = join(bone, bar(g, [(203, 24, -20, 3.4), (207, 18, -19, 2.0)]), 2.4)
    bone = cut(bone, np.hypot(X - HINGE[0], Z - HINGE[1]) - 5.7, 1.0)
    bone = sockets(g, bone, teeth, lower_row, jaw_rim, 1, rng)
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
