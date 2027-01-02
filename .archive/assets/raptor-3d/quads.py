"""Rebuilds the raw surfaces as even quads, one process per part and seed: quads.py <folder>."""
import pickle
import sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

FACES = {"Cranium": (72000, 0.65), "Mandible": (24000, 0.7)}
SEEDS = 1, 2, 3  # QuadriFlow sometimes drops a thin flange that another seed keeps


def biggest(p, quads):
    """Leaves out crumbs that the remeshing closed off inside the bone."""
    e = np.array([(q[i], q[i - 1]) for q in quads for i in range(len(q))])
    label = connected_components(coo_matrix((np.ones(len(e)), e.T), shape=(len(p),) * 2), directed=False)[1]
    keep = label == np.bincount(label).argmax()
    index = np.cumsum(keep) - 1
    return p[keep], [tuple(index[i] for i in q) for q in quads if keep[q[0]]]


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
    faces, voxel = FACES[name]
    me.remesh_voxel_size = voxel
    bpy.ops.object.voxel_remesh()
    if bpy.ops.object.quadriflow_remesh(mode="FACES", target_faces=faces, use_preserve_sharp=False, seed=seed) != {"FINISHED"}:
        return np.inf, None, None
    p = np.zeros(len(o.data.vertices) * 3, "f")
    o.data.vertices.foreach_get("co", p)
    p, q = biggest(p.reshape(-1, 3), [tuple(q.vertices) for q in o.data.polygons])
    return cKDTree(p).query(v)[0].max(), p, q


if __name__ == "__main__":
    raw = pickle.load(open(f"{sys.argv[1]}/raw.pkl", "rb"))
    todo = {n: raw[n] for n in FACES}
    with ProcessPoolExecutor(3, max_tasks_per_child=1) as pool:
        jobs = {(n, seed): pool.submit(requad, n, *m, seed) for seed in SEEDS for n, m in todo.items()}
        out = {}
        for n in todo:
            gap, p, q = min((j.result() for (m, _), j in jobs.items() if m == n), key=lambda r: r[0])
            print(f"{n}: farthest source point {gap:.2f} mm from the quads")
            out[n] = p, q
    pickle.dump(out, open(f"{sys.argv[1]}/quads.pkl", "wb"))
    print({n: len(q) for n, (_, q) in out.items()})
