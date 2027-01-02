"""Velo's face: how the measured skull is stretched into the character.

anatomy.py draws the bones in the measured animal's millimetres ("measured"). This file moves every point to where it sits in
Velo ("drawn"): a shorter muzzle, a wider face and a taller brow. Around the jaw joint x and z scale alike, so the joint stays round.
"""
import numpy as np
from scipy.interpolate import PchipInterpolator

WIDE = 1.5
SOFT = 10.0
_X = (np.array([-10, 0, 50, 100, 125, 150, 175, 203.5, 240.0, 266.0]), np.array([-7, 0, 35, 71.5, 92.8, 115.8, 138.8, 165.02, 198.6, 222.0]))
_ahead, _measured = PchipInterpolator(*_X), PchipInterpolator(*_X[::-1])
_low = PchipInterpolator([-10, 0, 60, 110, 150, 185, 200, 266], [1.3, 1.3, 1.3, 1.2, 1.05, 0.92, 0.92, 0.92])
_high = PchipInterpolator([-10, 0, 40, 100, 130, 160, 200, 266], [1.3, 1.3, 1.32, 1.24, 1.35, 1.45, 1.42, 1.42])


def ahead(x):
    return _ahead(x)


def measured_x(x):
    return _measured(x)


def rise(x, z):
    """Height above the tooth line: below it one scale, above it a larger one that sets in softly."""
    low, z = _low(x), np.asarray(z, float)
    return low * z + (_high(x) - low) * np.where(z <= 0, 0, np.where(z < SOFT, z ** 2 / (2 * SOFT), z - SOFT / 2))


def drawn(p):
    p = np.asarray(p, float)
    return np.stack([ahead(p[..., 0]), p[..., 1] * WIDE, rise(p[..., 0], p[..., 2])], -1)


def measured(p):
    p = np.asarray(p, float)
    x = measured_x(p[..., 0])
    low, z = _low(x), p[..., 2]
    more = _high(x) - low
    bent = 2 * z / (low + np.sqrt(np.maximum(low ** 2 + 2 * more * np.maximum(z, 0) / SOFT, 0)))
    return np.stack([x, p[..., 1] / WIDE, np.where(z <= 0, z / low, np.where(bent < SOFT, bent, (z + more * SOFT / 2) / (low + more)))], -1)


class Arch:
    """The curve of a jaw seen from above, in drawn millimetres, walked from the midline backwards."""

    def __init__(self, half_width, inset, start=-0.5, end=150.0):
        x = np.concatenate([np.linspace(start, 24, 400), np.linspace(24, end, 400)[1:]])
        p = np.stack([ahead(x), WIDE * half_width(x)], 1)
        p[0, 1] = 0
        s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
        p = np.stack([np.interp(np.linspace(0, s[-1], 900), s, p[:, i]) for i in (0, 1)], 1)
        d = np.gradient(p, axis=0)
        d /= np.hypot(*d.T)[:, None]
        d[0] = 0, 1
        q = p + inset * np.stack([d[:, 1], -d[:, 0]], 1)
        q = q[q[:, 1] >= 0]
        q[0, 1] = 0
        self.points = q
        self.s = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]

    def at(self, s):
        """Place and heading at a distance along the curve."""
        look = lambda k: np.array([np.interp(k, self.s, self.points[:, i]) for i in (0, 1)])
        d = look(s + 0.8) - look(max(s - 0.8, 0))
        return *look(s), float(np.arctan2(d[1], d[0]))
