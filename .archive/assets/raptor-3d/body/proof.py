"""Measures the simulated clothes of every clip: proof.py <body.npz> <folder> [clips]: stretch, bones in the cloth, trembling, seams of the loops."""
import pathlib
import sys
import numpy as np

sys.path[:0] = [str(pathlib.Path(__file__).parents[1])]
import wear  # noqa: E402


def depth(body, places, x):
    """How deep points are inside the hidden body, the worst part of each point."""
    out, who = np.zeros(len(x)), np.full(len(x), -1)
    for j in np.nonzero(body.use)[0]:
        m = places[j]
        p = ((x - m[:, 3]) @ m[:, :3] - body.origin[j]) / body.cell
        on = np.nonzero(((p >= 0) & (p < body.dims[j] - 1)).all(1))[0]
        if not len(on):
            continue
        i = np.floor(p[on]).astype(int)
        t = p[on] - i
        d = 0
        for c in np.ndindex(2, 2, 2):
            q = i + c
            at = body.starts[j] + (q[:, 0] * body.dims[j, 1] + q[:, 1]) * body.dims[j, 2] + q[:, 2]
            d = d + body.data[at] * np.prod(np.where(c, t, 1 - t), 1)
        worse = -d > out[on]
        out[on[worse]], who[on[worse]] = -d[worse], j
    return out, who


def proof(outfit, body, run, places):
    o = outfit
    cloth = np.arange(o.cloth_points)
    own = o.edges[(o.edges < o.cloth_points).all(1)]
    rest = o.rest[: len(own)]
    lab, worst = {}, 0
    stretch, deep = [], []
    for k in range(0, len(run), 3):
        x = run[k].astype(float)
        s = np.linalg.norm(x[own[:, 0]] - x[own[:, 1]], axis=1) / rest - 1
        stretch.append((np.percentile(s, 50), np.percentile(s, 99), (s > 0.5).mean()))
        d, who = depth(body, places[k], x[cloth])
        d[o.pinned] = 0
        deep.append(((d > 0.02).mean(), d.max(), body.names[who[d.argmax()]], k, (d > 0.02).sum()))
    v = np.diff(run, axis=0)
    turn = (v[1:] * v[:-1]).sum(-1) < 0
    size = np.minimum(np.linalg.norm(v[1:], axis=-1), np.linalg.norm(v[:-1], axis=-1)) * turn
    lab["stretch p50/p99"] = tuple(np.max(stretch, 0)[:2].round(3))
    lab["over half"] = f"{np.max(stretch, 0)[2]:.2%}"
    w = max(deep, key=lambda q: q[4])
    lab["in the body"] = f"{w[0]:.2%} deepest {max(q[1] for q in deep):.2f} ({w[2]} at {w[3]})"
    lab["tremble p99"] = float(np.percentile(size, 99.0).round(4))
    lab["fastest"] = float(np.linalg.norm(v, axis=-1).max().round(2))
    return lab


if __name__ == "__main__":
    body, folder = wear.Body(sys.argv[1]), pathlib.Path(sys.argv[2])
    outfit = wear.Outfit()
    for c in sys.argv[3].split(",") if len(sys.argv) > 3 else body.clips:
        if (folder / f"{c}.npy").exists():
            print(f"{c:18s}", *[f"{k} {v};" for k, v in proof(outfit, body, np.load(folder / f"{c}.npy"), body.clip(c)).items()], flush=True)
