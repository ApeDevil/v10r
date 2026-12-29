"""Models every part and saves the raw surfaces for Blender: shape.py <folder> [step]."""
import pickle
import sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from scipy.interpolate import RegularGridInterpolator
from scipy.ndimage import distance_transform_edt
from skimage.measure import marching_cubes
import anatomy
import dentition
import eyewear
import velo


def surface(field, origin, step):
    v, f, _, _ = marching_cubes(field, 0, spacing=(step,) * 3)
    return v + np.array(origin), f


def biggest(v, f):
    """Drops loose crumbs left by the noise."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    e = np.concatenate([f[:, :2], f[:, 1:]])
    _, label = connected_components(coo_matrix((np.ones(len(e)), e.T), shape=(len(v),) * 2), directed=False)
    keep = label == np.bincount(label).argmax()
    index = np.cumsum(keep) - 1
    return v[keep], index[f[keep[f[:, 0]]]]


def solid_drawn(g, field, step=0.5):
    """The finished skull as distances in drawn millimetres, for everything that is fitted onto it."""
    ax = [np.arange(a, b, step, dtype=np.float32) for a, b in ((-4, 186), (0, 66), (-22, 88))]
    look = RegularGridInterpolator(g.ax, field, bounds_error=False, fill_value=12.0)
    out = np.concatenate([look(velo.measured(np.stack(np.meshgrid(a, *ax[1:], indexing="ij"), -1))) for a in np.array_split(ax[0], 24)])
    solid = out < 0
    return ax, ((distance_transform_edt(~solid) - distance_transform_edt(solid) + np.where(solid, 0.5, -0.5)) * step).astype(np.float32)


def half(kind, step, side):
    return getattr(anatomy, kind)(step, side)


def fit(name, ax, skull, step):
    """One pair of sunglasses on the finished skull, its front plate as a raw surface."""
    head = eyewear.Head(ax, skull)
    solids, parts, uvs = eyewear.fitted(name, head, step)
    fronts = {}
    for key, (g, f) in solids.items():
        v, t = biggest(*surface(anatomy.whole(f, f, g.step), (g.ax[0][0], -g.ax[1][-1], g.ax[2][0]), g.step))
        fronts[key] = (eyewear.seated(v), t, g.ax, f)
    return dict(solids=fronts, parts=parts, uvs=uvs)


if __name__ == "__main__":
    folder, step = sys.argv[1], float(sys.argv[2]) if len(sys.argv) > 2 else 0.5
    with ProcessPoolExecutor(4) as pool:
        jobs = {(k, s): pool.submit(half, k, step, s) for k in ("cranium", "mandible") for s in "LR"}
        done = {k: j.result() for k, j in jobs.items()}
        out = {}
        for k, name, seed in (("cranium", "Cranium", 1), ("mandible", "Mandible", 2)):
            (g, *left), (_, *right) = done[k, "L"], done[k, "R"]
            v, f = biggest(*surface(*anatomy.weathered(g, (left[0], right[0]), (left[-1], right[-1]), seed), step))
            out[name] = velo.drawn(v), f
            if k == "cranium":
                ax, skull = solid_drawn(g, np.minimum(left[1], right[1]))
        pairs = {n: pool.submit(fit, n, ax, skull, 0.3) for n in eyewear.DESIGNS}
        out["eyewear"] = {n: j.result() for n, j in pairs.items()}
    out["teeth"] = {
        "upper": [t for s in "LR" for t in dentition.planted(dentition.row("Upper", s, anatomy.UPPER_ARCH, anatomy.MARGIN), -1, 5.5)],
        "lower": [t for s in "LR" for t in dentition.planted(dentition.row("Lower", s, anatomy.LOWER_ARCH, anatomy.jaw_rim), 1, 5.5)]}
    pickle.dump(dict(ax=ax, skull=skull), open(f"{folder}/skull.pkl", "wb"))
    pickle.dump(out, open(f"{folder}/raw.pkl", "wb"))
    print({k: len(out[k][1]) for k in ("Cranium", "Mandible")})
