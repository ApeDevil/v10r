"""Rebuilds the raw surfaces as even quads, one process per part and seed: quads.py <folder>."""
import pickle
import sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from scipy.interpolate import RegularGridInterpolator
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
import eyewear

FACES = {"Cranium": (72000, 0.65), "Mandible": (24000, 0.7), "Front": (None, 0.6)}  # an even voxel grid keeps the slim frame whole
SEEDED = ("Cranium", "Mandible")  # QuadriFlow sometimes drops a thin flange that another seed keeps


def biggest(p, quads):
    """Leaves out crumbs that the remeshing closed off inside the bone."""
    e = np.array([(q[i], q[i - 1]) for q in quads for i in range(len(q))])
    label = connected_components(coo_matrix((np.ones(len(e)), e.T), shape=(len(p),) * 2), directed=False)[1]
    keep = label == np.bincount(label).argmax()
    index = np.cumsum(keep) - 1
    return p[keep], [tuple(index[i] for i in q) for q in quads if keep[q[0]]]


def settled(p, quads, grid, field):
    """Moves every corner of a front plate onto the exact surface it was cut from, so that reflections run clean."""
    half = RegularGridInterpolator(grid, field, bounds_error=False, fill_value=9.0)
    look = lambda q: half(np.stack([q[:, 0], np.abs(q[:, 1]), q[:, 2]], 1))
    p = (p - eyewear.SEAT) / eyewear.SCALE
    e = np.array([(q[i], q[i - 1]) for q in quads for i in range(len(q))])
    links = coo_matrix((np.ones(2 * len(e)), np.concatenate([e, e[:, ::-1]]).T), shape=(len(p),) * 2).tocsr()
    links = links.multiply(1 / links.sum(1)).tocsr()
    for step in range(14):
        if step < 8:
            p = 0.5 * p + 0.5 * (links @ p)
        d = look(p)
        slope = np.stack([look(p + e) - look(p - e) for e in np.eye(3) * 0.35], 1) / 0.7
        p = p - np.clip(d / np.maximum((slope ** 2).sum(1), 0.25), -0.4, 0.4)[:, None] * slope
    return eyewear.seated(p)


def requad(name, v, f, seed):
    """Runs in millimetres: QuadriFlow refuses meshes whose edges are shorter than about 0.001 units."""
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True)
    me = bpy.data.meshes.new(name)
    me.from_pydata(v.tolist(), [], f.tolist())
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    faces, voxel = FACES[name.split(".")[0]]
    me.remesh_voxel_size = voxel
    bpy.ops.object.voxel_remesh()
    if faces and bpy.ops.object.quadriflow_remesh(mode="FACES", target_faces=faces, use_preserve_sharp=False, seed=seed) != {"FINISHED"}:
        return np.inf, None, None
    p = np.zeros(len(o.data.vertices) * 3, "f")
    o.data.vertices.foreach_get("co", p)
    p, q = biggest(p.reshape(-1, 3), [tuple(q.vertices) for q in o.data.polygons])
    return cKDTree(p).query(v)[0].max(), p, q


if __name__ == "__main__":
    raw = pickle.load(open(f"{sys.argv[1]}/raw.pkl", "rb"))
    todo = {n: raw[n] for n in ("Cranium", "Mandible")}
    todo |= {f"Front.{n}": e["solids"]["Front"][:2] for n, e in raw["eyewear"].items() if e["solids"]}
    with ProcessPoolExecutor(3, max_tasks_per_child=1) as pool:
        jobs = {(n, seed): pool.submit(requad, n, *m, seed) for seed in (1, 2, 3) for n, m in todo.items() if seed == 1 or n in SEEDED}
        out = {}
        for n in todo:
            gap, p, q = min((j.result() for (m, _), j in jobs.items() if m == n), key=lambda r: r[0])
            print(f"{n}: farthest source point {gap:.2f} mm from the quads")
            out[n] = p, q
    for n in out:
        if n.startswith("Front"):
            out[n] = settled(*out[n], *raw["eyewear"][n[6:]]["solids"]["Front"][2:]), out[n][1]
    pickle.dump(out, open(f"{sys.argv[1]}/quads.pkl", "wb"))
    print({n: len(q) for n, (_, q) in out.items()})
