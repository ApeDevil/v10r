"""Every tooth as an individual: where it stands, how far it has grown, how it leans and how it is worn."""
from dataclasses import dataclass
import numpy as np

UPPER_AT = [4.5, 10.8, 17.6, 23.4, 31.2, 39.0, 47.4, 56.8, 66.4, 75.4, 84.2, 91.4, 98.0, 104.2, 109.4]
UPPER_SIZE = [12, 14, 12, 9.5, 14.5, 17.5, 14, 17, 15.5, 13.5, 13, 10.5, 11, 8, 6.5]
LOWER_AT = [10.2, 15.6, 21.8, 29.0, 36.4, 44.2, 52.0, 60.2, 68.0, 75.6, 83.0, 90.0, 96.8, 103.0]
LOWER_SIZE = [7.5, 9.5, 11, 11.5, 11, 11.5, 10.5, 11, 10, 9.5, 9, 8, 7, 6]
ERUPTING = {("Upper", "L"): {5: 0.66, 10: 0.58}, ("Upper", "R"): {2: 0.82, 7: 0.50, 12: 0.70},
            ("Lower", "L"): {4: 0.55, 9: 0.72}, ("Lower", "R"): {2: 0.70, 6: 0.48, 11: 0.66}}
BLUNT = {("Upper", "L"): {8}, ("Upper", "R"): {4}, ("Lower", "L"): {7}, ("Lower", "R"): {3}}
SERRATION = 0.62


@dataclass
class Tooth:
    name: str
    x: float
    size: float
    height: float
    curve: float
    rake: float
    twist: float
    splay: float
    wear: float
    seed: int

    @property
    def base(self):
        """Half length and half width where the crown leaves the bone."""
        a = 0.135 * self.size + 0.7
        return a, 0.50 * a


def row(jaw, side):
    """One side of one jaw; left and right share the plan, not the details."""
    rng = np.random.default_rng({"Upper": 40, "Lower": 60}[jaw] + (side == "R"))
    at, size = (UPPER_AT, UPPER_SIZE) if jaw == "Upper" else (LOWER_AT, LOWER_SIZE)
    out = []
    for k, (x, full) in enumerate(zip(at, np.array(size) * rng.uniform(0.92, 1.07, len(size)))):
        grown = ERUPTING[jaw, side].get(k, 1.0)
        out.append(Tooth(
            f"{jaw}Tooth.{side}.{k + 1:02d}", float(x + np.clip(rng.normal(0, 0.45), -0.8, 0.8)), float(full), float(full * grown),
            float(rng.uniform(1.0, 1.6) * (0.135 + 0.7 / full)), float(np.radians(rng.normal(3, 3.5))), float(np.radians(rng.normal(0, 5))),
            float(np.radians(rng.normal(0, 1.5))),
            0.13 if k in BLUNT[jaw, side] else float(rng.uniform(0.0, 0.04)) if grown == 1 else 0.0, int(rng.integers(1 << 30))))
    return out


def crown(t, root, around=28):
    """A flattened, back-curved blade with a serrated rear edge. Local axes: +x backwards, +y outwards, +z to the tip."""
    rng = np.random.default_rng(t.seed)
    h, (a0, b0) = t.height, t.base
    rings = max(12, int(h / (SERRATION / 2)))
    s = np.r_[np.linspace(-1, 0, 6, endpoint=False), np.linspace(0, 1 - t.wear, rings)]
    angle = np.linspace(0, 2 * np.pi, around, endpoint=False)
    c, q = np.cos(angle), np.sin(angle)
    bend, swell, lump = rng.uniform(1.45, 1.8), rng.uniform(0.04, 0.12), rng.uniform(0, 6.3, 3)
    verts, uv = [], []
    for i, v in enumerate(s):
        if v < 0:
            wide, z, back, sharp = 0.94 + 0.10 * np.sin(-np.pi * v) + 0.25 * v ** 3, v * root, 0.05 * root * v * v, 0.0
        else:
            wide = (1 - v ** 1.45) ** 0.80 * (0.94 + swell * np.sin(np.pi * min(v * 2.4, 1)) + 0.06 * min(v * 8, 1))
            z, back, sharp = v * h, t.curve * h * v ** bend, min(v * 5, 1)
        end = np.clip((v - (1 - t.wear - 0.05)) / 0.05, 0, 1) if t.wear > 0.1 else 0
        a, b = a0 * wide, b0 * wide * (1 - 0.22 * max(v, 0)) * (1 + 0.025 * np.sin(5 * v + lump[0]))
        side = np.sign(q) * np.abs(q) ** (1 + 0.55 * sharp) * np.where(q > 0, 1.08, 0.86)
        x = a * c * (1 - 0.35 * end)
        y = b * side * (1 - 0.35 * end) - 0.10 * b0 * sharp * np.where(c < 0, c * c, 0)
        if v > 0.04 and i < len(s) - 2:
            notch = 0.17 * (i % 2)
            x = x - notch * (c > 0.999) + 0.55 * notch * (c < -0.999) * (v > 0.45)
        x = x + 0.05 * np.sin(9 * v + lump[1])
        y = y + 0.05 * np.sin(7 * v + lump[2])
        verts.append(np.stack([back + x, y, np.full(around, z)], 1))
        uv.append(np.stack([angle / (2 * np.pi), np.full(around, v)], 1))
    n, last = len(s), 1 - t.wear
    verts.append([[t.curve * h * last ** bend, 0, h * (last + 0.004)]])
    uv.append([[0.5, last]])
    faces = [(i * around + j, i * around + (j + 1) % around, (i + 1) * around + (j + 1) % around, (i + 1) * around + j)
             for i in range(n - 1) for j in range(around)]
    faces += [((n - 1) * around + j, (n - 1) * around + (j + 1) % around, n * around) for j in range(around)]
    faces.append(tuple(range(around - 1, -1, -1)))
    return np.concatenate(verts), faces, np.concatenate(uv)


def turned(v, i, j, angle):
    c, s = np.cos(angle), np.sin(angle)
    v = v.copy()
    v[:, i], v[:, j] = v[:, i] * c - v[:, j] * s, v[:, i] * s + v[:, j] * c
    return v


def planted(teeth, line, rim, way, root):
    """Stands a row in its sockets: name, vertices, faces, uv."""
    out = []
    for t in teeth:
        side = 1 if ".R." in t.name else -1
        y, z = float(line(t.x)), float(rim(np.array(t.x)))
        along_row = np.arctan2(float(line(t.x + 0.6) - line(max(t.x - 0.6, 0.2))), 1.2)
        lean = np.radians(3.5 if way > 0 else 2.0 + 5 * np.exp(-((t.x - 10) / 9) ** 2)) + t.splay
        v, f, uv = crown(t, root)
        v = turned(v, 0, 1, t.twist)
        v = turned(v, 2, 0, t.rake)
        v = turned(v, 2, 1, lean)
        v[:, 2] *= way
        v = turned(v, 0, 1, along_row) + (t.x, y, z)
        v[:, 1] *= side
        out.append((t.name, v, [q[::-1] for q in f] if side * way < 0 else f, uv))
    return out
