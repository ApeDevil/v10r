"""The clothes through one act of `performing.py` at 60 pictures a second: performance_cloth.py <inner.npz> <sims> <acts> <act> <out.npy>."""

import pathlib
import sys
import time

import numpy as np

sys.path[:0] = [str(pathlib.Path(__file__).parents[1])]
import wear  # noqa: E402
from tailor import smoothstep  # noqa: E402

FINER = 24 / 60
BEGIN = dict(arrive="idle", wonder="idle", doubt="idle", walk="walk", show="idle", leap="inspect", rest="pointer_hold")
wear.FPS, wear.STEPS = 60, 9
wear.CORD_LEAD *= FINER


def carried(self, path):
    """`Wearing.carried` with its thresholds kept per 24th of a second."""
    i = self.b.i["Chest"]
    first, last = path[0][i], path[-1][i]
    here = (self.x - first[:, 3]) @ first[:, :3]
    swing = (here @ last[:, :3].T + last[:, 3] - self.x) / (len(path) - 1)
    size = np.linalg.norm(swing, axis=1)[:, None] * self.steps / FINER
    lent = swing * wear.FPS * self.steps * wear.CARRIED * smoothstep(0.12, 0.40, size)
    lent[self.o.others] = 0
    self.v += lent - self.lent
    self.lent = lent


wear.Wearing.carried = carried


def worn(inner, sims, acts, act):
    body, outfit = wear.Body(inner), wear.Outfit()
    places = np.load(pathlib.Path(acts) / f"{act}-places.npy").astype(float)
    start = np.load(pathlib.Path(sims) / f"{BEGIN[act]}.npy")[0].astype(float)
    hips = body.i["Hips"]
    if act == "walk":
        start = start + [places[0][hips, 0, 3] - body.clip("walk")[0][hips, 0, 3], 0, 0]
    wearing = wear.Wearing(outfit, body, start)
    for _ in range(0 if act == "walk" else 40):
        wearing.frame(np.repeat(places[:1], 2, 0), 0)
    run, began = [wearing.x.astype(np.float32)], time.time()
    for k in range(len(places) - 1):
        wearing.frame(places, k)
        run.append(wearing.x.astype(np.float32))
        if k % 60 == 0:
            print(act, k, wearing.report(), f"{time.time() - began:.0f}s", flush=True)
    return np.array(run)


if __name__ == "__main__":
    np.save(sys.argv[5], worn(*sys.argv[1:5]))
