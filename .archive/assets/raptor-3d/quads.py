"""Rebuilds the raw surfaces as even quads, one process per part: quads.py <folder>."""
import pickle
import sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from scipy.spatial import cKDTree

FACES = {"Cranium": (60000, 0.85), "Mandible": (20000, 0.8), "Frame": (9000, 0.7), "Temple.L": (2200, 0.7), "Temple.R": (2200, 0.7)}
LOST = 2.0  # millimetres: QuadriFlow sometimes drops a thin flange, another seed keeps it


def requad(name, v, f):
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
    even = me.copy()
    best = None
    for seed in range(1, 5):
        o.data = even.copy()
        if bpy.ops.object.quadriflow_remesh(mode="FACES", target_faces=faces, use_preserve_sharp=False, seed=seed) != {"FINISHED"}:
            raise RuntimeError(f"{name}: no quad mesh")
        p = np.zeros(len(o.data.vertices) * 3, "f")
        o.data.vertices.foreach_get("co", p)
        p = p.reshape(-1, 3)
        gap = cKDTree(p).query(v)[0].max()
        if best is None or gap < best[0]:
            best = gap, p, [tuple(q.vertices) for q in o.data.polygons]
        if gap < LOST:
            break
    print(f"{name}: farthest source point {best[0]:.2f} mm from the quads")
    return best[1:]


if __name__ == "__main__":
    raw = pickle.load(open(f"{sys.argv[1]}/raw.pkl", "rb"))
    with ProcessPoolExecutor(3, max_tasks_per_child=1) as pool:
        jobs = {n: pool.submit(requad, n, *raw[n]) for n in FACES}
        out = {n: j.result() for n, j in jobs.items()}
    pickle.dump(out, open(f"{sys.argv[1]}/quads.pkl", "wb"))
    print({n: len(q) for n, (_, q) in out.items()})
