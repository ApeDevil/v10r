"""Folds the simulated clothes into a light mesh with a few shared shapes: woven.py <body.npz> <sims> <mark.npz> <out.pickle> [--light].

The light mesh is cut from the same sewing pattern with fewer points. Every frame of every clip is read on it, freed from the turning of the
bones, and taken apart into the shapes that carry most of the movement; a clip then only stores how much of each shape it needs.
"""
import pathlib
import pickle
import sys
import numpy as np
from scipy.sparse import coo_matrix

sys.path[:0] = [str(pathlib.Path(__file__).parents[1])]
import tailor  # noqa: E402
from tailor import smoothstep  # noqa: E402
from trims import Finish, thread, thread_faces, unit, DIP  # noqa: E402
from wear import POUCH_PLACE, Body, Outfit  # noqa: E402

BONES = ["Hips", "Dorsal.03", "Chest", "UpperArm.R", "UpperArm.L", "Forearm.R", "Forearm.L", "Thigh.R", "Thigh.L"]
LIGHT = "--light" in sys.argv
GAPS = {"hoodie": 0.118, "shorts": 0.108} if LIGHT else {"hoodie": 0.081, "shorts": 0.074}
SHAPES = 18 if LIGHT else 28
# cords and print show a small error most, because they lie on the cloth; through the pouch a hand would show
CARE = dict(cords=5.0, tips=5.0, embroidery=2.0, Pouch=3.5)
# the pouch opens for a few frames only, so the frames with a hand on its way in or out count more
OPENING = 3.0
# the light cloth cuts the corners that a hand needs, so the pouch stands off a little, and this much while one passes
REST_PUFF, PUFF = 0.025, 0.08
APART = 7.0


def share_of(name, uv):
    """How much each bone leads a flat place of a piece."""
    kind, _, side = name.partition(".")
    w = np.zeros((len(uv), len(BONES)))
    k = BONES.index
    x, y = uv.T
    if kind in ("Front", "Back", "Pouch"):
        chest, hips = smoothstep(-1.75, -0.95, y), 1 - smoothstep(-2.6, -1.8, y)
        w[:, 0], w[:, 1], w[:, 2] = hips, 1 - chest - hips, chest
        out = 0.5 * smoothstep(1.0, 1.5, np.abs(x)) * smoothstep(-1.7, -1.2, y)
        w *= (1 - out)[:, None]
        w[:, k("UpperArm.R")], w[:, k("UpperArm.L")] = out * (x > 0), out * (x < 0)
    elif kind in ("Sleeve", "Cuff"):
        body = 0.5 * (1 - smoothstep(-0.45, 0.0, -y - 0.15 - 0.3 * np.abs(x)))
        fore = smoothstep(0.80, 1.25, -y)
        w[:, k("Chest")], w[:, k(f"UpperArm.{side}")], w[:, k(f"Forearm.{side}")] = body, (1 - body) * (1 - fore), (1 - body) * fore
    elif kind == "Hood":
        w[:, 2] = 1
    elif kind == "Band":
        w[:, 0] = 1
    else:
        thigh = 1 - smoothstep(-0.25, 0.55, y)
        w[:, 0], w[:, k(f"Thigh.{side}")] = 1 - thigh, thigh
    return w


def behind_pouch(flat):
    """How far a flat place of the front lies behind the pouch: nothing at its seams, all in the middle."""
    u, v = np.abs(flat[:, 0]), flat[:, 1]
    q = tailor.POUCH
    wide = np.interp(v, [q["bend"], q["top"]], [q["wide"], q["narrow"]])
    return smoothstep(q["low"], q["low"] + 0.25, v) * (1 - smoothstep(q["top"] - 0.25, q["top"], v)) * (1 - smoothstep(wide - 0.25, wide, u))


class Light:
    """The light clothes: points tied to places on the simulated cloth, split wherever the picture has an edge."""

    def __init__(self, finish, mark):
        self.f, self.groups = finish, {}
        for garment, gap in GAPS.items():
            self.cloth(garment, gap)
        self.details(mark)

    def cloth(self, garment, gap):
        g = tailor.sew(getattr(tailor, garment), gap)
        names = [n for n in g.names if not n.startswith("Waist")]
        spots, flat, share, faces, piece, weld, at = [], [], [], [], [], [], 0
        for i, n in enumerate(names):
            p = g.pieces[n]
            spots.append(self.f.spots(n, p.uv))
            flat.append(p.uv)
            share.append(share_of(n, p.uv))
            faces.append(p.faces + at)
            piece.append(np.full(len(p.uv), self.f.o.names.index(n)))
            weld.append(g.own[n])
            at += len(p.uv)
        flat, faces, weld, piece, w = np.concatenate(flat), np.concatenate(faces), np.concatenate(weld), np.concatenate(piece), np.concatenate(share)
        one = coo_matrix((np.ones(at), (weld, np.arange(at))), shape=(len(g.points), at)).tocsr()
        count = np.maximum(np.asarray(one.sum(1)).ravel(), 1)
        w = (one @ w) / count[:, None]
        e = np.concatenate([g.faces[:, [0, 1]], g.faces[:, [1, 2]], g.faces[:, [2, 0]]])
        near = coo_matrix((np.ones(2 * len(e)), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), shape=(len(g.points),) * 2).tocsr()
        near.data[:] = 1
        ring = np.maximum(np.asarray(near.sum(1)).ravel(), 1)[:, None]
        for _ in range(int(round(0.35 / gap))):
            w = 0.5 * w + 0.5 * (near @ w) / ring
        w = w[weld]
        i, s, top = (np.concatenate([q[k] for q in spots]) for k in range(3))
        # few shapes round off the folds: the waist stays under the band, the front under its pouch, the legs stay clear of the knees
        if garment == "shorts":
            tuck = (0.11 if LIGHT else 0.07) * smoothstep(0.70, 1.00, flat[:, 1]) - 0.05 * (1 - smoothstep(-0.30, 0.40, flat[:, 1]))
        else:
            band = np.isin(piece, [k for k, n in enumerate(self.f.o.names) if n.startswith("Band")])
            tuck = 0.07 * behind_pouch(flat) * (piece == self.f.o.names.index("Front")) - 0.05 * band
        first = (one.multiply(1 / count[:, None])).tocsr()
        n = at
        edge = weld[np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]])]
        own = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]])
        _, where, times = np.unique(np.sort(edge, 1), axis=0, return_index=True, return_counts=True)
        rim = own[where[times == 1]]
        lip = np.unique(rim)
        place = np.full(n, -1)
        place[lip] = np.arange(len(lip)) + n
        a, b = rim.T
        band = np.concatenate([np.stack([b, a, place[a]], 1), np.stack([b, place[a], place[b]], 1)])
        depth = 2 * (self.f.half[i[lip]] * s[lip]).sum(1)

        def make(x, v, normal):
            p, up = self.f.on((i, s, top - tuck), v, normal)
            p = (first @ p)[weld]
            up = unit((first @ up)[weld])
            return np.concatenate([p, p[lip] - depth[:, None] * up[lip]]), np.concatenate([up, up[lip]])
        self.groups[garment] = dict(face=np.concatenate([faces, band]), flat=np.concatenate([flat, flat[lip]]), piece=np.concatenate([piece, piece[lip]]), share=np.concatenate([w, w[lip]]), make=make)

    def details(self, mark):
        """Print, cords and metal; their points come from the finished parts, with fewer sides."""
        chest = np.eye(len(BONES))[2]
        spot = self.f.spots("Front", np.stack([-0.62 - mark["flat"][:, 0], -0.66 + mark["flat"][:, 1]], 1), 0.0)
        i, s, top = spot[0], spot[1], spot[2] + 0.003 + 0.014 * mark["flat"][:, 2]
        self.groups["embroidery"] = dict(face=mark["faces"], flat=None, piece=None, share=np.tile(chest, (len(top), 1)), make=lambda x, v, n: self.f.on((i, s, top), v, n))
        parts = {p.name: (p, m) for p, m in zip(self.f.parts, self.f.makers)}
        for group, names, step, sides in (("cords", ("Hoodie.String.R", "Hoodie.String.L"), 12 if LIGHT else 6, 14), ("tips", ("Hoodie.Aglet.R", "Hoodie.Aglet.L", "Hoodie.Eyelet.R", "Hoodie.Eyelet.L"), 1, None)):
            makers, keep, faces, at = [], [], [], 0
            for name in names:
                p, m = parts[name]
                n = int(p.faces.max()) + 1
                if sides:
                    rows = np.unique(np.r_[np.arange(0, n // sides, step), n // sides - 1])
                    pick = (rows[:, None] * sides + np.arange(0, sides, 2)).ravel()
                    j = np.arange(len(pick)).reshape(len(rows), -1)
                    k = np.roll(j, -1, 1)
                    f = np.concatenate([np.stack([j[:-1], k[1:], k[:-1]], -1).reshape(-1, 3), np.stack([j[:-1], j[1:], k[1:]], -1).reshape(-1, 3)])
                elif "Eyelet" in name:
                    idx = np.arange(n).reshape(24, 8)[::2, ::2]
                    pick = idx.ravel()
                    j = np.arange(len(pick)).reshape(idx.shape)
                    a, b = np.roll(j, -1, 0), np.roll(j, -1, 1)
                    c = np.roll(a, -1, 1)
                    f = np.concatenate([np.stack([j, a, c], -1).reshape(-1, 3), np.stack([j, c, b], -1).reshape(-1, 3)])
                else:
                    pick, f = np.arange(n), p.faces
                makers.append(m)
                keep.append(pick)
                faces.append(f + at)
                at += len(pick)
            faces = np.concatenate(faces)
            total = coo_matrix((np.ones(faces.size), (faces.ravel(), np.repeat(np.arange(len(faces)), 3))), shape=(at, len(faces))).tocsr()

            def make(x, v, n, makers=makers, keep=keep, faces=faces, total=total):
                p = np.concatenate([m(x, v, n)[k] for m, k in zip(makers, keep)])
                return p, unit(total @ np.cross(p[faces[:, 1]] - p[faces[:, 0]], p[faces[:, 2]] - p[faces[:, 0]]))
            self.groups[group] = dict(face=faces, flat=None, piece=None, share=np.tile(chest, (at, 1)), make=make)

    def frame(self, x):
        v, n = self.f.surface(np.asarray(x, float))
        made = [g["make"](x.astype(float), v, n) for g in self.groups.values()]
        return np.concatenate([m[0] for m in made]), np.concatenate([m[1] for m in made])


def opening(body, clip):
    """How much every frame is one with the right and with the left hand on its way into or out of the pouch."""
    m = body.clip(clip)
    chest, out = m[:, body.i["Chest"]], []
    for side, home in POUCH_PLACE.items():
        p = m[:, body.i[f"Hand.{side}"]]
        wrist = p[:, :, :3] @ (np.array(tailor.ARM["wrist"]) * [1, 1 if side == "R" else -1, 1]) + p[:, :, 3]
        far = np.linalg.norm(np.einsum("fji,fj->fi", chest[:, :, :3], wrist - chest[:, :, 3]) - home, axis=1)
        out.append(smoothstep(0.06, 0.18, far) * (1 - smoothstep(0.65, 0.85, far)))
    return np.stack(out, 1)


def standing_off(hoodie, pouch):
    """Where the pouch gives way to the right and to the left hand: most behind the mouth, nothing along its seams."""
    u, v = hoodie["flat"].T
    q = tailor.POUCH
    free = smoothstep(q["bend"] - 0.25, q["bend"] + 0.10, v) * (1 - smoothstep(q["top"] - 0.35, q["top"], v))
    return np.stack([free * smoothstep(-0.30, 0.40, k * u) * (hoodie["piece"] == pouch) for k in (1, -1)])


def folded(light, body, sims):
    """All frames as shapes and amounts."""
    share = np.concatenate([g["share"] for g in light.groups.values()])
    share /= share.sum(1)[:, None]
    top = np.argsort(-share, 1)[:, :4]
    w = np.take_along_axis(share, top, 1)
    w[w < 0.012] = 0
    w /= w.sum(1)[:, None]
    led = [body.i[b] for b in BONES]
    points, normals, frames = [], [], {}
    off = standing_off(light.groups["hoodie"], light.f.o.names.index("Pouch"))
    passing = {c: opening(body, c) for c in body.clips}
    for c in body.clips:
        run, places = np.load(sims / f"{c}.npy", mmap_mode="r"), body.clip(c)[:, led]
        at = len(points)
        for k in range(len(run)):
            p, n = light.frame(run[k])
            p[: off.shape[1]] -= (np.maximum(REST_PUFF, PUFF * passing[c][k]) @ off)[:, None] * places[k, BONES.index("Chest")][:, 0]
            m = (places[k][top] * w[..., None, None]).sum(1)
            back = np.linalg.inv(m[:, :, :3])
            points.append(np.einsum("nij,nj->ni", back, p - m[:, :, 3]).astype("f"))
            normals.append(unit(np.einsum("nji,nj->ni", m[:, :, :3], n)).astype("f"))
        frames[c] = slice(at, len(points))
    points, normals = np.array(points), np.array(normals)
    worst = lambda off: ", ".join(f"{c} {off[f].mean():.3f}" for c, f in sorted(frames.items(), key=lambda q: -off[q[1]].mean())[:5])
    base = points.mean(0)
    d = (points - base).reshape(len(points), -1)
    care = np.concatenate([np.full(len(g["share"]), CARE.get(k, 1.0)) for k, g in light.groups.items()])
    care[: len(light.groups["hoodie"]["piece"])][light.groups["hoodie"]["piece"] == light.f.o.names.index("Pouch")] = CARE["Pouch"]
    seen = d * np.repeat(care, 3)[None].astype("f")
    gram = (seen @ seen.T).astype(float)
    rare = 1 + (OPENING - 1) * np.concatenate([passing[c].max(1) for c in body.clips])
    busy = rare > (1 + OPENING) / 2
    for _ in range(2):
        val, vec = np.linalg.eigh(gram * rare[:, None] * rare)
        pick = np.argsort(-val)[:SHAPES]
        amount = vec[:, pick] / rare[:, None]
        left = np.sqrt(np.maximum(np.diag(gram) - 2 * np.einsum("ik,ij,jk->i", amount, gram * rare**2, amount, optimize=True) + np.einsum("ik,kl,il->i", amount, (amount * rare[:, None]**2).T @ gram @ (amount * rare[:, None]**2), amount, optimize=True), 0))
        rare *= np.clip(left / np.median(left), 1, 1.8)
    fit = amount * rare[:, None]
    shapes = np.linalg.lstsq(fit, d * rare[:, None], rcond=None)[0]
    middle = normals.mean(0)
    turned = np.linalg.lstsq(fit, (normals - middle).reshape(len(points), -1) * rare[:, None], rcond=None)[0]
    size = np.abs(amount).max(0)
    amount, shapes, turned = amount / size, shapes * size[:, None], turned * size[:, None]
    off = np.linalg.norm((amount @ shapes - d).reshape(points.shape), axis=2)
    print(f"{SHAPES} shapes hold {1 - (left**2).sum() / np.trace(gram):.2%}; off by {off.mean():.4f} on average, 95% {np.percentile(off, 95):.4f}, worst {off.max():.3f}")
    pouch = np.flatnonzero(care == CARE["Pouch"])
    print(f"pouch off by {off[:, pouch].mean():.4f}, while a hand goes in or out {off[busy][:, pouch].mean():.4f} ({busy.sum()} frames)")
    print("least like the simulation:", worst(off.mean(1)))
    at = 0
    for k, g in light.groups.items():
        n = len(g["share"])
        print(f"{k:12s} off by {off[:, at : at + n].mean():.4f}, 95% {np.percentile(off[:, at : at + n], 95):.4f}")
        at += n
    n = base.shape[0]
    return dict(base=base, normal=middle, shapes=shapes.reshape(-1, n, 3), turned=turned.reshape(-1, n, 3), amount={c: amount[s].astype("f") for c, s in frames.items()}, bones=BONES, joint=top, weight=w, off=off.mean(1))


def flat_parts(light):
    """The pattern laid out side by side, with its stitches, for reading the pictures of the cloth."""
    f = light.f
    out = {}
    for garment in ("Hoodie", "Shorts"):
        p, up, q = [], [], []
        for name, uv in f.sewn[garment]:
            i = f.o.names.index(name)
            t = uv.reshape(-1, 2)
            p.append(np.stack([t[:, 0] + APART * i, t[:, 1], 0 * t[:, 0] - 0.001 + np.tile(DIP, len(uv))], 1))
            up.append(np.tile([0.0, 0, 1], (len(t), 1)))
        v = thread(np.concatenate(p), np.concatenate(up))
        on = np.isin(f.piece, [i for i, n in enumerate(f.o.names) if n in f.o.parts[garment.lower()].pieces and not n.startswith("Waist")])
        q = f.flat[on].copy()
        turn = np.cross(np.c_[q[:, 1] - q[:, 0], np.zeros(len(q))], np.c_[q[:, 2] - q[:, 0], np.zeros(len(q))])[:, 2]
        out[garment.lower()] = dict(flat=q, piece=f.piece[on], seam=f.seam[on], fold=f.fold[on], turn=turn, thread=v, thread_faces=thread_faces(len(v) // 20), cloths=[f.o.cloths[i] for i in f.piece[on]])
    return out


if __name__ == "__main__":
    body, sims = Body(sys.argv[1]), pathlib.Path(sys.argv[2])
    light = Light(Finish(Outfit(), 1), np.load(sys.argv[3]))
    out = folded(light, body, sims)
    at = 0
    for g in light.groups.values():
        n = len(g["share"])
        g["rows"], at = slice(at, at + n), at + n
        del g["make"], g["share"]
    print({k: len(g["face"]) for k, g in light.groups.items()}, at, "points")
    pickle.dump(out | dict(groups=light.groups, pattern=flat_parts(light), names=light.f.o.names), open(sys.argv[4], "wb"))
