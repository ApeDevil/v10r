"""Models every part and saves the raw surfaces for Blender: shape.py <folder> [step]."""
import pickle
import sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from skimage.measure import marching_cubes
import anatomy
import parts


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


def upper(step):
    g, bone, solid, calm = anatomy.cranium(step)
    f, o = anatomy.weathered(g, bone, calm, 1)
    out = {"Cranium": biggest(*surface(f, o, step))}
    gg, frame, temple = parts.glasses(g, solid, step)
    o = (gg.ax[0][0], -gg.ax[1][-1], gg.ax[2][0])
    out["Frame"] = biggest(*surface(anatomy.mirrored(frame), o, step))
    v, t = biggest(*surface(temple, (gg.ax[0][0], 0, gg.ax[2][0]), step))
    out["Temple.R"] = (v, t)
    out["Temple.L"] = (v * (1, -1, 1), t[:, ::-1])
    return out


def lower(step):
    g, bone, calm = anatomy.mandible(step)
    f, o = anatomy.weathered(g, bone, calm, 2)
    return {"Mandible": biggest(*surface(f, o, step))}


if __name__ == "__main__":
    folder, step = sys.argv[1], float(sys.argv[2]) if len(sys.argv) > 2 else 0.5
    with ProcessPoolExecutor(2) as pool:
        jobs = [pool.submit(upper, step), pool.submit(lower, step)]
        out = {k: v for j in jobs for k, v in j.result().items()}
    top, bottom = parts.teeth()
    out["teeth"] = {"upper": top, "lower": bottom}
    out["Lens.R"], out["Lens.L"] = parts.lens_mesh(1), parts.lens_mesh(-1)
    pickle.dump(out, open(f"{folder}/raw.pkl", "wb"))
    print({k: len(v[1]) for k, v in out.items() if k != "teeth"})
