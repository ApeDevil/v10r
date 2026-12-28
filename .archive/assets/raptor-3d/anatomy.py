"""Skull and lower jaw of the raptor mascot, in millimetres.

x runs from the snout tip to the neck, z = 0 is the upper tooth line, y is measured from the midline.
"""
import numpy as np
from scipy.ndimage import zoom
from solid import (Half, STEP, along, ball, bar, closed, cut, even, grain, join, meet, mirrored, oval,
                   region, ridge, stroke)

HINGE = (206.0, -11.0)

TOP = along({-1: 11, 0: 16, 2: 22, 6: 29, 13: 34, 24: 39.5, 40: 41.5, 58: 41, 78: 42.5, 98: 47, 114: 54, 128: 62,
             143: 68.5, 160: 72, 178: 71.5, 194: 68.5, 206: 66, 216: 62})
MARGIN = along({-1: 4, 2: 1.6, 10: 0, 24: 0, 34: 1.4, 44: 0, 62: -2.2, 84: -1.5, 106: 1, 130: 2.5, 155: 1, 175: -2.5, 192: -7,
                206: -9, 216: -9})
CHEEK = along({-0.5: 0, 0: 2.5, 1.2: 5.5, 4: 9, 9: 12.4, 17: 15, 30: 17.2, 50: 19.5, 78: 23, 104: 28.5, 124: 34.5, 145: 40.5,
               165: 45, 185: 47, 200: 46, 216: 43})
ROOF = along({-0.5: 0, 0: 1.5, 1.2: 3.5, 4: 5.5, 9: 7.5, 20: 9, 50: 9.5, 78: 11, 98: 14.5, 114: 22, 124: 27.5, 142: 24.5,
              156: 29, 167: 38, 184: 41, 200: 38, 216: 33})

NARIS = oval(21.5, 25, 11.5, 6.6, 20, 0.12)
FOSSA = closed([(43, 16), (47, 28), (58, 34), (80, 36.5), (103, 39), (110, 30), (108, 14), (90, 9.5), (62, 9)])
SLIT = oval(50, 20.5, 2.0, 4.6, -12)
TEARDROP = oval(62, 23, 6.2, 4.4, 18, -0.25)
ANTORBITAL = closed([(76, 21), (79, 30), (90, 34), (103, 36), (106, 28), (104, 16), (93, 12), (80, 13)])
ORBIT = oval(141.5, 43, 20, 18.6, 8, 0.05)
TEMPORAL = closed([(163, 11), (176, 9), (184, 18), (190, 34), (196, 50), (193, 58), (186, 55), (179, 42), (169, 24)])
CHEEKHOLE = oval(196.5, 15, 1.7, 5.0, 14)
ROOFHOLE = oval(187, 23, 11.5, 11.5)

UPPER_CROWNS = [15, 18, 16, 13.5, 15, 19, 22, 21, 19, 17.5, 15.5, 13.5, 11.5, 9.5, 8]
UPPER_AT = [2.4, 7.2, 14.0, 21.5, 37.0, 44.0, 51.2, 58.4, 65.4, 72.2, 78.8, 85.0, 90.8, 96.2, 101.0]
LOWER_CROWNS = [8.5, 11.5, 14, 14.5, 14.5, 14, 13.5, 13, 12, 11.2, 10.2, 9.2, 8.2, 7.2]
LOWER_AT = [10.6, 16.2, 23.0, 30.4, 37.8, 45.2, 52.5, 59.6, 66.6, 73.4, 80.0, 86.4, 92.4, 98.0]

JAW_SIDE = closed([
    (7, -8), (10, -5.6), (24, -5.4), (60, -7.6), (96, -6.4), (118, -3.5), (140, 0), (158, 2.5), (174, 1), (188, -6), (196, -11),
    (206, -13), (214, -12), (223, -8.5), (227, -11), (222, -17), (208, -24), (190, -30), (165, -34), (142, -33), (115, -29.5),
    (80, -26.5), (45, -24.5), (22, -22.5), (11, -17)], 900)
JAW_OUTER = along({6: 3.5, 8: 6.2, 12: 7.5, 20: 9.1, 34: 10.9, 50: 13.0, 80: 16.9, 104: 22.6, 124: 28, 145: 33, 165: 36.5,
                   185: 38, 206: 39.5, 218: 37, 228: 33})
JAW_THICK = along({6: 6, 12: 8.4, 30: 9, 80: 8.8, 118: 8.4, 146: 6, 175: 6.5, 194: 10, 206: 13.5, 218: 9, 228: 5})
JAW_WINDOW = oval(143, -17.5, 9.5, 4.3, 12, 0.15)


def dents(xs, heights, foot):
    return list(zip(xs, heights, foot))


def upper_row(x):
    return CHEEK(x) - np.interp(x, [0, 4, 15, 40], [3.2, 3.0, 2.9, 2.9])


def lower_row(x):
    return JAW_OUTER(x) - np.interp(x, [8, 20], [2.9, 3.2])


def jaw_rim(x):
    return np.interp(x, [7, 10, 24, 60, 96, 118], [-8, -5.6, -5.4, -7.6, -6.4, -3.5])


def cranium(step=STEP):
    g = Half((-8, 226), (0, 56), (-24, 84), step)
    X, Y, Z = g.X, g.Y, g.Z
    top, foot = TOP(X), MARGIN(X)
    t = np.clip((Z - foot) / (top - foot), 0, 1.15)
    wide = CHEEK(X) + (ROOF(X) - CHEEK(X)) * t ** np.interp(X, [0, 60, 120, 170], [2.3, 2.3, 1.7, 2.6])
    arch = np.interp(X, [0, 100, 130, 170, 216], [0.34, 0.32, 0.30, 0.27, 0.30]).astype(np.float32)
    dip = 2.6 * ridge(Y, 9) * ridge(X - 118, 15)
    walls = meet(Y - wide, Z - (top - arch * Y ** 2 / np.maximum(ROOF(X), 1) * 1.0 - dip),
                 np.interp(X, [0, 60, 120, 216], [7, 8, 6, 6]).astype(np.float32))
    walls = even(walls.astype(np.float32), step)

    holes = {n: g.side(region(o)) for n, o in dict(naris=NARIS, slit=SLIT, drop=TEARDROP, ant=ANTORBITAL, orbit=ORBIT,
                                                    temporal=TEMPORAL, cheek=CHEEKHOLE).items()}
    roofhole = g.above(region(ROOFHOLE))
    fossa = g.side(region(FOSSA))
    side = np.clip((Y - 0.35 * wide) / 6, 0, 1)

    relief = np.zeros(g.shape, np.float32)
    sunk = side * 3.4 / (1 + np.exp(np.clip(fossa / 0.8, -30, 30)))
    relief -= sunk
    relief += side * 0.9 * ridge(fossa - 2.2, 2.6)
    nose = 1 / (1 + np.exp(np.clip((holes["naris"] - 3.4) / 0.8, -30, 30)))
    relief += side * -1.3 * nose
    relief += side * (2.0 * ridge(holes["orbit"] - 2.5, 3.2) * np.clip((Z - 30) / 20, 0.25, 1))
    relief += side * 1.0 * ridge(holes["temporal"] - 2, 3)
    relief += 1.2 * ridge(roofhole - 2, 2.4) * (Z > 48)
    cheekline = g.side(stroke([(112, 9), (135, 13), (156, 13), (170, 5), (190, 0), (204, -1)]))
    relief += side * 1.5 * ridge(cheekline, 4.5)
    shelf = g.side(stroke([(40, 12.5), (62, 10), (90, 9), (112, 11)]))
    relief += side * 0.8 * ridge(shelf, 2.0)
    pillar = g.side(stroke([(110, 47), (112, 36), (113, 22), (117, 12)]))
    relief += side * 1.7 * ridge(pillar, 3.5)
    brow = g.side(stroke([(112, 52), (124, 61), (133, 65)]))
    relief += side * 2.4 * ridge(brow, 4.0)
    horn = g.side(stroke([(166, 58), (171, 48), (169, 32)]))
    relief += side * 1.3 * ridge(horn, 5.0)
    for x, h in zip(UPPER_AT, UPPER_CROWNS):
        lean = 0.12
        root = np.sqrt((X - x + lean * (Z - foot)) ** 2 + np.maximum(0, Z - foot - h * 0.75) ** 2)
        relief += side * 0.85 * np.clip((x - 5) / 6, 0, 1) * ridge(root, 2.3)
    crest = 2.6 * ridge(X - 206 + 0.006 * Y ** 2, 4.5) * np.clip((Z - 50) / 8, 0, 1)
    relief += crest + 1.4 * ridge(Y, 1.6) * np.clip((X - 172) / 10, 0, 1) * (Z > 55)
    outer = walls - relief

    line = 0.0
    for pts, seed in [
        ([(31, 1), (28, 9), (31, 17), (39, 25), (47, 34), (56, 39)], 1),
        ([(35, 33), (52, 36.5), (80, 38.5), (100, 42), (112, 49)], 2),
        ([(104, 10), (112, 13), (120, 17)], 3),
        ([(159, 15), (166, 27), (173, 34)], 4),
        ([(176, 6), (184, 1), (193, -1)], 5),
        ([(180, 63), (187, 62), (193, 63)], 6),
        ([(191, 6), (196, 24), (200, 34), (204, 40)], 7),
    ]:
        line = np.maximum(line, side * ridge(g.side(stroke(pts, 0.5, seed)), 0.45))
    roofward = np.clip((Z - top + 14) / 6, 0, 1)
    for pts, wig, seed in [
        ([(26, 0.0), (120, 0.0), (172, 0.0)], 0.0, 8),
        ([(118, 0), (124, 5), (119, 11), (126, 18)], 0.5, 9),
        ([(173, 0), (170, 8), (175, 14), (171, 24)], 0.8, 10),
    ]:
        line = np.maximum(line, roofward * ridge(g.above(stroke(pts, wig, seed)), 0.5))
    outer = outer + 0.6 * line

    pits = 0.0
    for i, x in enumerate([9.5, 14, 19.5, 26, 40, 47.5, 55, 61.5, 69, 75.5, 82, 88.5, 95, 104]):
        z = float(MARGIN(np.array(x))) + 6.2 + 0.8 * np.sin(i * 2.4)
        pits = np.maximum(pits, side * ridge(np.sqrt((X - x) ** 2 + ((Z - z) * 1.35) ** 2), 0.85))
    for x, z in [(126, 12.5), (133, 10), (47, 9.5), (112, 27), (152, 8.5)]:
        pits = np.maximum(pits, side * ridge(np.sqrt((X - x) ** 2 + (Z - z) ** 2), 1.0))
    outer = outer + 2.2 * pits

    thick = 3.4 + 3.2 * np.clip((10 - (Z - foot)) / 5, 0, 1) * np.clip((120 - X) / 15, 0, 1)
    thick = np.maximum(thick, 4.6 * np.clip((X - 118) / 12, 0, 1))
    hollow = walls + thick + sunk
    bone = cut(outer, hollow, 1.6)
    bone = meet(bone, foot - Z, 2.6)
    bone = meet(bone, (X - (205.5 + 4.0 * np.clip((Z - 40) / 20, 0, 1) - 1.5 * ridge(Z - 26, 12))), 3)
    for name, k in dict(naris=1.8, slit=1.0, drop=1.4, ant=1.6, orbit=2.6, temporal=2.6, cheek=1.6).items():
        bone = cut(bone, np.maximum(holes[name], 4.0 - Y), k)
    bone = cut(bone, np.maximum(roofhole, 47 - Z), 2.4)

    inside = np.maximum(hollow - 1.2, -90)
    vault = np.interp(X, [0, 20, 60, 110, 130], [11, 13, 14.5, 17, 19])
    plate = np.maximum(np.abs(Z - vault - 0.05 * np.maximum(0, 12 - Y) - 1.0) - 1.3, inside)
    plate = np.maximum(plate, X - 122)
    nostril = g.above(region(closed([(40, 4), (62, 2.6), (84, 3), (90, 7), (80, 10), (58, 9), (43, 7)])))
    behind = g.above(region(closed([(100, 11), (112, 9), (126, 12), (126, 22), (112, 21), (101, 17)])))
    plate = cut(cut(plate, nostril, 1.2), behind, 1.2)
    bone = join(bone, plate, 2.0)
    for pts, flat, axis in [
        ([(30, 0, 14, 1.8), (90, 0, 17, 1.8), (120, 2, 20, 2)], 1.6, "z"),
        ([(104, 9, 17, 3), (135, 9, 18, 2.8), (160, 14, 18, 3), (182, 24, 14, 3.2), (203, 30, 12, 3.5)], 1.8, "z"),
        ([(122, 15, 17, 2.4), (134, 24, 10, 2.6), (142, 37, 9, 2.8)], 1.0, None),
        ([(206, 32, -6, 5.0), (203, 31, 8, 3.8), (201, 32, 28, 3.6), (202, 33, 48, 4.2), (201, 34, 58, 4.5)], 1.0, None),
        ([(205, 6, 46, 6.5), (208, 20, 44, 5.8), (211, 32, 40, 5.4), (212, 37, 37, 4.6)], 0.55, "x"),
        ([(208, 0, 35, 7), (190, 0, 27, 7), (170, 0, 21, 4.5), (150, 0, 22, 1.8)], 1.0, None),
        ([(183, 3, 24, 5), (174, 11, 17, 3.6)], 1.0, None),
        ([(199, 6, 34, 5), (196, 11, 24, 3.0)], 1.0, None),
        ([(150, 0, 62, 5), (156, 0, 48, 4), (166, 0, 32, 4)], 0.5, "y"),
    ]:
        bone = join(bone, bar(g, pts, flat, axis), 3.2)
    brain = np.maximum(ball(g, (184, 0, 50), (26, 13.5, 20)), Z - top + 2)
    bone = join(bone, brain, 4.0)
    plateback = np.maximum(np.maximum(np.abs(X - 206) - 2.4, Y - 30 + np.maximum(0, 48 - Z) * 0.5), np.maximum(36 - Z, walls + 1))
    bone = join(bone, plateback, 3.0)
    condyle = meet(np.hypot(X - HINGE[0], Z - HINGE[1]) - 5.4 - 0.5 * np.cos((Y - 33) / 2.6), np.abs(Y - 33) - 6.6, 3.0)
    bone = join(bone, condyle, 2.4)
    bone = cut(bone, np.hypot(np.hypot((Z - 45) * 0.9, Y), np.maximum(0, 196 - X)) - 5.2, 1.6)
    bone = join(bone, ball(g, (213, 0, 34), (5.2, 5.6, 5.0)), 1.4)

    bone = collars(g, bone, UPPER_AT, UPPER_CROWNS, upper_row, MARGIN, -1)
    calm = np.minimum.reduce([np.broadcast_to(np.abs(h), g.shape) for h in (*holes.values(), roofhole)])
    return g, bone, np.minimum(outer, bone), calm


def collars(g, bone, xs, heights, row, rim, way):
    """A raised lip and a narrow gap around every tooth."""
    X, Y, Z = g.X, g.Y, g.Z
    for x, h in zip(xs, heights):
        a, b = base(h)
        y, z = float(row(x)), float(rim(np.array(x)))
        slope = np.arctan2(float(row(x + 0.6) - row(max(x - 0.6, 0.2))), 1.2)
        u = (X - x) * np.cos(slope) + (Y - y) * np.sin(slope)
        v = -(X - x) * np.sin(slope) + (Y - y) * np.cos(slope)
        ring = (np.sqrt((u / a) ** 2 + (v / b) ** 2) - 1) * min(a, b)
        depth = np.abs(Z - z - way * 0.2) - 1.6
        bone = join(bone, np.maximum(ring - (1.25 if x > 10 else 0.7), depth), 1.6)
        bone = cut(bone, np.maximum(ring - 0.42, np.abs(Z - z - way * 2.0) - 2.6), 0.5)
    return bone


def base(height):
    """Half length and half width of a crown where it leaves the bone."""
    return 0.095 * height + 1.3, 0.066 * height + 0.8


def mandible(step=STEP):
    g = Half((0, 234), (0, 48), (-42, 14), step)
    X, Y, Z = g.X, g.Y, g.Z
    side = g.side(region(JAW_SIDE))
    out, thick = JAW_OUTER(X), JAW_THICK(X)
    belly = np.clip((-Z - 5) / 22, 0, 1)
    middle = out - thick / 2 - 1.6 * belly ** 2 * np.clip((X - 20) / 40, 0, 1)
    relief = np.zeros(g.shape, np.float32)
    ledge = g.side(stroke([(118, -4), (140, -4.5), (165, -5), (190, -11)]))
    relief += 1.4 * ridge(ledge, 3.4)
    lower = g.side(stroke([(110, -25), (140, -29), (170, -29), (198, -22)]))
    relief += 0.8 * ridge(lower, 4)
    window = g.side(region(JAW_WINDOW))
    relief += 0.8 * ridge(window - 2.4, 2.4) - 0.8 * ridge(window, 8)
    for x, h in zip(LOWER_AT, LOWER_CROWNS):
        r = np.sqrt((X - x) ** 2 + np.minimum(0, Z + 5 + h * 0.8) ** 2)
        relief += 0.55 * ridge(r, 2.2)
    line = 0.0
    for pts, seed in [
        ([(116, -4), (122, -10), (131, -13)], 21), ([(134, -20), (122, -23), (112, -27.5)], 22),
        ([(152, -18), (170, -19), (188, -20), (200, -18)], 23), ([(192, -10), (196, -20), (192, -28)], 24),
    ]:
        line = np.maximum(line, ridge(g.side(stroke(pts, 0.5, seed)), 0.45))
    pits = 0.0
    for i, x in enumerate([11, 15, 21, 28, 36, 44.5, 53, 62, 71, 80, 89, 98, 107]):
        z = -9.5 - 1.2 * np.sin(i * 1.9) - 0.01 * x
        pits = np.maximum(pits, ridge(np.sqrt((X - x) ** 2 + ((Z - z) * 1.4) ** 2), 0.85))
    pits = np.maximum(pits, ridge(np.hypot(X - 177, Z + 9), 1.7))
    groove = g.side(stroke([(24, -17), (60, -18), (100, -18.5), (128, -19)]))
    face = relief - 0.6 * line - 2.2 * pits - 0.6 * ridge(g.side(stroke([(60, -12), (90, -12), (112, -11)])), 1.0)
    outward = Y > middle
    slab = np.abs(Y - middle) - thick / 2 - np.where(outward, face, -1.0 * ridge(groove, 2.4))
    slope = np.sqrt(1 + np.gradient(out[:, 0, 0], step) ** 2)[:, None, None]
    bone = meet(slab / slope, side, 3.6).astype(np.float32)
    bone = cut(bone, window, 1.6)
    chin = bar(g, [(10, 0, -11.5, 4.6), (18, 0, -14.5, 4.6), (28, 2, -16.5, 2.4)], 1.5, "z")
    bone = join(bone, chin, 3.0)
    bone = join(bone, bar(g, [(203, 30, -20, 4.0), (208, 24, -19, 2.6)]), 3.0)
    socket = np.maximum(np.hypot(X - HINGE[0], Z - HINGE[1]) - 6.6, -Z - 60)
    bone = cut(bone, socket, 1.2)
    bone = collars(g, bone, LOWER_AT, LOWER_CROWNS, lower_row, jaw_rim, 1)
    return g, bone, np.broadcast_to(np.abs(window), g.shape)


def weathered(g, bone, calm, seed):
    """Both halves together, with the small differences between left and right; quiet around the openings."""
    f = mirrored(even(bone, g.step))
    n = f.shape
    mm = 1 / g.step
    loud = mirrored(np.clip(calm / 5, 0.12, 1).astype(np.float32))
    fibre = grain((n[0] // 7 + 2, n[1], n[2]), 1.3 * mm, seed + 3)
    f += loud * (0.30 * grain(n, 15 * mm, seed) + 0.09 * grain(n, 5 * mm, seed + 1) + 0.045 * grain(n, 1.8 * mm, seed + 2))
    f += loud * 0.05 * zoom(fibre, (7, 1, 1), order=2)[: n[0]]
    return f, (g.ax[0][0], -g.ax[1][-1], g.ax[2][0])
