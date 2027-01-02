"""The padded body that the clothes are cut for and rest on: widths of trunk and hips by height, soft arms and thighs along the bones."""
import pathlib
import sys
import numpy as np
from scipy.interpolate import PchipInterpolator

sys.path[:0] = [str(pathlib.Path(__file__).parents[1])]
from plan import ARM, LEG, unit  # noqa: E402
from skeleton import tube  # noqa: E402

# height: half width, half depth, middle (x)
TORSO = {3.40: (.80, .62, .02), 3.70: (.86, .68, .00), 3.95: (.95, .76, -.03), 4.5: (.95, .76, -.02), 5.0: (.96, .73, .02), 5.4: (1.03, .67, .05),
         5.68: (1.00, .59, .09), 5.88: (.72, .48, .14), 6.03: (.42, .37, .19), 6.3: (.24, .26, .24)}
HIPS = {2.9: (.80, .60, .07), 3.2: (.90, .66, .08), 3.45: (.84, .63, .08), 3.8: (.72, .55, .08), 4.1: (.70, .53, .08)}


def loft(p, table, grow=0.0, power=2.5):
    z = np.array(sorted(table))
    w, d, c = (PchipInterpolator(z, [table[k][i] for k in z])(np.clip(p[..., 2], z[0], z[-1])).astype(np.float32) for i in range(3))
    w, d = w + grow, d + grow
    r = (np.abs((p[..., 0] - c) / d) ** power + np.abs(p[..., 1] / w) ** power) ** (1 / power)
    return (r - 1) * np.minimum(w, d)


def mannequin():
    """name -> (bone it moves with, solid, box)."""
    knee, hip = np.array(LEG["knee"]), np.array(LEG["hip"])
    slim = {k: (w - 0.10, d - 0.10, c) for k, (w, d, c) in TORSO.items()}
    hips = {k: (w - 0.09, d - 0.09, c) for k, (w, d, c) in HIPS.items()}
    out = {
        "Chest": ("Chest", lambda p: np.maximum(loft(p, slim), np.maximum(4.35 - p[..., 2], p[..., 2] - 5.98)), (-1, -1, 4.2), (1, 1, 6.1)),
        "Waist": ("Waist", lambda p: np.maximum(loft(p, slim, -0.02), np.maximum(3.75 - p[..., 2], p[..., 2] - 4.65)), (-1, -1, 3.6), (1, 1, 4.8)),
        "Hips": ("Hips", lambda p: np.maximum(loft(p, hips), np.maximum(3.05 - p[..., 2], p[..., 2] - 3.95)), (-1, -1, 2.9), (1, 1, 4.1)),
    }
    for s, side in ((1, "R"), (-1, "L")):
        m = np.array([1, s, 1])
        a, e, w = (np.array(ARM[k]) for k in ("shoulder", "elbow", "wrist"))
        t = unit(w - e)
        pts = lambda *q: [(*(np.array(c) * m), r) for c, r in q]
        out[f"UpperArm.{side}"] = f"UpperArm.{side}", (lambda p, q=pts((a, .20), (e, .19)): tube(p, q)), *box(m, a, e, .25)
        out[f"Forearm.{side}"] = f"Forearm.{side}", (lambda p, q=pts((e, .19), (e + t * .55, .165), (w - t * .02, .15)): tube(p, q)), *box(m, e, w, .25)
        out[f"Thigh.{side}"] = f"Thigh.{side}", (lambda p, q=pts((hip + (0, .05, -.1), .36), (hip * .3 + knee * .7, .34), (knee, .20)): tube(p, q)), *box(m, hip, knee, .45)
    return out


def box(m, a, b, r):
    p = np.stack([a * m, b * m])
    return p.min(0) - r, p.max(0) + r


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)
