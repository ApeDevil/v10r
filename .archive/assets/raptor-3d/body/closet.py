"""Puts the simulated clothes on the rigged figure in Blender: one mesh per part, moved by reading a frame of the cache.

closet.py <velo.blend> <sims> <out.blend> stores the figure as it stands in the first frame of `idle`.
"""
import pathlib
import sys
import bpy
import numpy as np

sys.path[:0] = [str(pathlib.Path(__file__).parents[1])]
import wardrobe  # noqa: E402
from trims import Finish, mark_shape  # noqa: E402
from wear import Outfit  # noqa: E402


class Closet:
    def __init__(self, sims, mark, levels=1, clay=False):
        self.sims, self.cache = pathlib.Path(sims), {}
        self.finish = Finish(Outfit(), levels, np.load(mark))
        home = bpy.data.collections["Clothes"]
        for o in list(home.all_objects):
            bpy.data.objects.remove(o)
        kinds = wardrobe.cloths()
        if clay:
            stone = wardrobe.gray()
            kinds = {k: stone for k in kinds}
        self.objects = []
        for p in self.finish.parts:
            me = bpy.data.meshes.new(p.name)
            n = int(p.faces.max()) + 1
            me.vertices.add(n)
            me.loops.add(3 * len(p.faces))
            me.polygons.add(len(p.faces))
            me.loops.foreach_set("vertex_index", p.faces.ravel().astype("i"))
            me.polygons.foreach_set("loop_start", np.arange(0, 3 * len(p.faces), 3, dtype="i"))
            me.update(calc_edges=True)
            if isinstance(p.material, str):
                me.materials.append(kinds[p.material])
            else:
                names = sorted(set(p.material))
                for k in names:
                    me.materials.append(kinds[k])
                me.polygons.foreach_set("material_index", np.array([names.index(k) for k in p.material], "i"))
            if p.flat is not None:
                shift = p.marks.get("piece", np.zeros(len(p.faces)))[:, None] * 7.0
                at = np.stack([p.flat[..., 0] + shift, p.flat[..., 1], 0 * p.flat[..., 0]], -1)
                me.attributes.new("rest", "FLOAT_VECTOR", "CORNER").data.foreach_set("vector", at.astype("f").ravel())
            for k in ("fold", "seam"):
                if k in p.marks:
                    me.attributes.new(k, "FLOAT", "CORNER").data.foreach_set("value", p.marks[k].astype("f").ravel())
            me.shade_smooth()
            o = bpy.data.objects.new(p.name, me)
            (home.children["Shorts"] if p.name.startswith("Shorts") else home.children["Hoodie"]).objects.link(o)
            self.objects.append(o)

    def clip(self, name):
        if name not in self.cache:
            self.cache[name] = np.load(self.sims / f"{name}.npy", mmap_mode="r")
        return self.cache[name]

    def wear(self, points):
        for o, v in zip(self.objects, self.finish.made(points)):
            o.data.vertices.foreach_set("co", v.astype("f").ravel())
            o.data.update()

    def frame(self, clip, at):
        """The clothes at a frame of a clip; between frames they are mixed."""
        run = self.clip(clip)
        at = float(np.clip(at, 0, len(run) - 1))
        i = int(at)
        x = np.asarray(run[i], float)
        if at > i:
            x = x + (at - i) * (run[i + 1] - x)
        self.wear(x)


if __name__ == "__main__":
    import acting
    import poses
    source, sims, target = sys.argv[1:4]
    bpy.ops.wm.open_mainfile(filepath=source)
    mark = pathlib.Path(sims) / "mark.npz"
    if not mark.exists():
        mark_shape(mark)
    rig = bpy.data.objects["VeloRig"]
    rig.animation_data.action = None
    poses.apply(rig, acting.made(rig)["idle"][0][0])
    Closet(sims, mark).frame("idle", 0)
    bpy.ops.wm.save_as_mainfile(filepath=target, compress=True)
    print("saved", target)
