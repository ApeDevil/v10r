"""Sews the finish onto the simulated cloth: smooth surface, thickness, seams, stitches, print, eyelets, cords and tips.

Everything is tied to flat places on the sewing pattern, so one frame of simulated points gives the whole finished outfit. `Finish.made(x)`
returns the points of every part for one frame; the faces and flat places never change.
"""
import pathlib
import sys
from dataclasses import dataclass
import numpy as np
from scipy.ndimage import map_coordinates
from scipy.sparse import coo_matrix, csr_matrix, eye
from scipy.spatial import cKDTree

sys.path[:0] = [str(pathlib.Path(__file__).parents[1])]
import tailor  # noqa: E402
from tailor import length, smoothstep, to_line  # noqa: E402

HALF = {"fleece": 0.0135, "hood": 0.0140, "pouch": 0.0130, "rib": 0.0150, "ripstop": 0.0060, "double": 0.0095}
RAISED = {"Pouch": 0.016, "Cargo": 0.010, "Flap": 0.014}
HEM = 0.105
# fine folds that the simulated points are too far apart to show: size of a fold, always there, more where the cloth is pushed together
CREASED = {"ripstop": (0.190, 0.0130, 0.110), "fleece": (0.300, 0.0040, 0.070), "hood": (0.300, 0.0050, 0.050), "pouch": (0.280, 0.0030, 0.050), "double": (0.160, 0.0030, 0.020), "rib": (0.200, 0.0, 0.0)}
FOLDED = {
    "Hood": ("opening",), "Pouch": ("mouth_r", "mouth_l"), "Leg": ("hem", "tail"), "Flap": ("low", "back", "front"), "Cargo": ("top",),
}
JOINED = {
    "Front": ("shoulder_r", "shoulder_l", "hole_r", "hole_l", "side_r", "side_l", "hem", "neck_r", "neck_l"), "Hood": ("neck_front", "neck_back", "crown"),
    "Sleeve": ("cap_front", "cap_back", "under_front", "under_back", "end"), "Cuff": ("top", "join_front", "join_back"), "Band": ("top", "side_r", "side_l"),
    "Leg": ("crotch_front", "crotch_low", "crotch_top", "inseam_front", "inseam_back"), "Pouch": ("low", "side_r", "side_l", "top"), "Cargo": ("low", "back", "front"),
    "Flap": ("top",),
}
JOINED["Back"] = JOINED["Front"]
POCKET = np.array([(-0.70, 1.10), (-0.22, 0.52), (-0.16, 0.44)])
OUTSEAM = np.array([(0.0, 1.12), (0.0, -0.64)])
STITCHED = (
    ("Front", ("shoulder_r", "shoulder_l"), (0.026,)), ("Back", ("shoulder_r", "shoulder_l"), (0.026,)),
    ("Front", ("hole_r", "hole_l"), (0.026, 0.056)), ("Back", ("hole_r", "hole_l"), (0.026, 0.056)),
    ("Front", ("neck_r", "neck_l"), (0.028,)), ("Back", ("neck_r", "neck_l"), (0.028,)), ("Front", ("hem",), (0.026,)), ("Back", ("hem",), (0.026,)),
    ("Sleeve", ("end",), (0.026,)), ("Hood", ("crown",), (0.024,)), ("Hood", ("opening",), (HEM,)), ("Pouch", ("top", "low", "side_r", "side_l"), (0.026,)),
    ("Pouch", ("mouth_r", "mouth_l"), (0.045, 0.075)), ("Leg", ("hem",), (HEM, HEM + 0.028)), ("Leg", ("inseam_front",), (0.024, 0.052)), ("Leg", ("tail",), (0.030, 0.060)),
    ("Leg", ("crotch_front", "crotch_top", "crotch_low"), (0.024,)), ("Flap", ("low", "back", "front"), (0.028,)), ("Flap", ("top",), (0.024, 0.052)),
    ("Cargo", ("low", "back", "front"), (tailor.CARGO_DEEP + 0.022,)), ("Cargo", ("top",), (0.09,)),
)


@dataclass
class Part:
    name: str
    faces: np.ndarray
    flat: np.ndarray
    marks: dict
    material: object


def loop(points, faces, still):
    """One step of smooth subdivision as a matrix, with the new triangles; rims stay curves, `still` points stay where they are."""
    e = np.sort(np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]]), 1)
    u, back, count = np.unique(e, axis=0, return_inverse=True, return_counts=True)
    back = back.reshape(3, -1).T
    far = np.zeros((len(u), 2), int)
    slot = np.zeros(len(u), int)
    for k in range(3):
        for f, edge in enumerate(back[:, k]):
            far[edge, slot[edge]] = faces[f, (k + 2) % 3]
            slot[edge] += 1
    inner = count == 2
    n, m = points, len(u)
    rim = np.zeros(n, bool)
    rim[u[~inner]] = True
    rows, cols, vals = [], [], []

    def put(r, c, v):
        rows.append(np.asarray(r).ravel())
        cols.append(np.asarray(c).ravel())
        vals.append(np.broadcast_to(v, np.shape(r)).ravel())
    i = np.arange(m) + n
    for k in (0, 1):
        put(i[inner], u[inner, k], 0.375)
        put(i[inner], far[inner, k], 0.125)
        put(i[~inner], u[~inner, k], 0.5)
    degree = np.bincount(u.ravel(), minlength=n)
    beta = np.where(degree == 3, 3 / 16, 3 / (8 * np.maximum(degree, 1)))
    free = ~rim & ~still
    for a, b in ((0, 1), (1, 0)):
        on = free[u[:, a]]
        put(u[on, a], u[on, b], beta[u[on, a]])
        on = (rim & ~still)[u[:, a]] & ~inner
        put(u[on, a], u[on, b], 0.125)
    ends = np.bincount(u[~inner].ravel(), minlength=n)
    who = np.arange(n)
    put(who, who, np.where(free, 1 - degree * beta, np.where(rim & ~still, 1 - 0.125 * ends, 1.0)))
    s = coo_matrix((np.concatenate(vals), (np.concatenate(rows), np.concatenate(cols))), shape=(n + m, n)).tocsr()
    a, b, c = faces.T
    x, y, z = (back + n).T
    return s, np.concatenate([np.stack(t, 1) for t in ((a, x, z), (x, b, y), (z, y, c), (x, y, z))])


def split_corners(q):
    """Flat places of the corners of the four new triangles of each triangle."""
    a, b, c = q[:, 0], q[:, 1], q[:, 2]
    x, y, z = (a + b) / 2, (b + c) / 2, (c + a) / 2
    return np.concatenate([np.stack(t, 1) for t in ((a, x, z), (x, b, y), (z, y, c), (x, y, z))])


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


DIP, THREAD, SIDES = np.array([-0.006, 0.0015, 0.0015, -0.006]), 0.0044, 5


def thread_faces(count):
    j = np.arange(4 * SIDES).reshape(4, SIDES)
    k = np.roll(j, -1, 1)
    one = np.concatenate([np.stack([j[:-1], k[:-1], k[1:]], -1).reshape(-1, 3), np.stack([j[:-1], k[1:], j[1:]], -1).reshape(-1, 3)])
    return (one[None] + np.arange(count)[:, None, None] * 4 * SIDES).reshape(-1, 3)


def thread(p, up):
    """Single stitches from four places each and where the cloth looks there."""
    k = np.arange(SIDES) * 2 * np.pi / SIDES
    p, up = p.reshape(-1, 4, 3), up.reshape(-1, 4, 3)
    t = unit(p[:, 3:] - p[:, :1])
    b = unit(np.cross(t, up))
    up = np.cross(b, t)
    wide = THREAD * np.array([0.55, 1, 1, 0.55])[None, :, None, None]
    return (p[:, :, None] + wide * (np.cos(k)[:, None] * b[:, :, None] + np.sin(k)[:, None] * up[:, :, None])).reshape(-1, 3)


class Finish:
    def __init__(self, outfit, levels=1, mark=None):
        o = self.o = outfit
        n = o.cloth_points
        f, q, piece = o.faces, o.uv, o.piece
        still = np.zeros(n, bool)
        for kind, g in o.parts.items():
            for name, p in g.pieces.items():
                if name.startswith(("Pouch", "Cargo", "Flap")):
                    still[o.at[kind] + g.own[name][[r[0] for r in p.rim.values()]]] = True
        smooth = eye(n, format="csr")
        for _ in range(levels):
            s, g = loop(smooth.shape[0], f, still)
            smooth, f, q, piece = s @ smooth, g, split_corners(q), np.tile(piece, 4)
            still = np.r_[still, np.zeros(smooth.shape[0] - len(still), bool)]
        self.smooth, self.faces, self.flat, self.piece = smooth, f, q, piece
        self.sum = csr_matrix((np.ones(3 * len(f)), (f.ravel(), np.repeat(np.arange(len(f)), 3))), shape=(smooth.shape[0], len(f)))
        self.kind = np.array([k.split(".")[0] for k in o.names])
        self.measure()
        self.crease()
        self.parts, self.makers = [], []
        self.shells()
        self.stitches()
        if mark is not None:
            self.print(mark)
        self.metal()

    def lines(self, piece, edges):
        g = next(g for g in self.o.parts.values() if piece in g.pieces)
        return [g.pieces[piece].edges[e] for e in edges]

    def measure(self):
        """How far every corner is from its folded edges and its seams, on the flat pattern; and by that the thickness."""
        shape = self.flat.shape[:2]
        self.fold, self.seam = np.full(shape, 9.0), np.full(shape, 9.0)
        half, raised = np.zeros(shape), np.zeros(shape)
        for i, name in enumerate(self.o.names):
            on, kind = self.piece == i, self.kind[i]
            p = self.flat[on].reshape(-1, 2)
            of = lambda lines: np.min([to_line(p, k) for k in lines] or [np.full(len(p), 9.0)], 0).reshape(-1, 3)
            self.fold[on] = of(self.lines(name, FOLDED.get(kind, ())))
            drawn = [POCKET, OUTSEAM] if kind == "Leg" else []
            self.seam[on] = of(self.lines(name, JOINED.get(kind, ())) + drawn)
            half[on] = HALF[self.o.cloths[i]]
            raised[on] = RAISED.get(kind, 0)
        half *= 1 + 0.55 * (1 - smoothstep(HEM - 0.02, HEM + 0.01, self.fold))
        n = self.smooth.shape[0]
        self.half, self.raised, self.hem_at = np.zeros(n), np.zeros(n), np.full(n, 9.0)
        np.maximum.at(self.half, self.faces, half)
        np.maximum.at(self.raised, self.faces, raised)
        np.minimum.at(self.hem_at, self.faces, self.fold)

    def crease(self):
        """A pattern of sharp ridges and soft hollows on the flat cloth, fading out at seams, and how the cloth's crowding is read."""
        o, n = self.o, self.smooth.shape[0]
        grid = np.random.default_rng(8).standard_normal((len(o.names), 48, 48))
        look = lambda i, p, seed=0: map_coordinates(np.roll(grid[i], 11 * seed, 0), (p + 20).T, order=3, mode="grid-wrap")
        ridge, always, more = np.zeros(n), np.zeros(n), np.zeros(n)
        for i, name in enumerate(o.names):
            on = self.piece == i
            size, a, b = CREASED[o.cloths[i]]
            q, at = self.flat[on].reshape(-1, 2), self.faces[on].ravel()
            slant = 0.75 if self.kind[i] == "Leg" else 0.45
            lean = np.sign(q[:, 0] + 1e-9) if self.kind[i] in ("Front", "Back") else 1.0
            p = np.stack([(q[:, 0] * lean * slant + q[:, 1]) / size, (q[:, 0] - slant * q[:, 1]) / (size * 2.6)], 1)
            p = p + 0.35 * np.stack([look(i, p * 0.6, 1), look(i, p * 0.6, 2)], 1)
            wave = 0.55 - np.abs(look(i, p)) + 0.4 * look(i, p * 1.9, 3) * (o.cloths[i] == "ripstop")
            ridge[at], always[at], more[at] = wave, a, b
        calm = np.full(n, 9.0)
        np.minimum.at(calm, self.faces, self.seam)
        ridge *= smoothstep(0.0, 0.10, calm)
        self.ridge, self.always, self.more = ridge, always, more
        e = o.uv[:, 1] - o.uv[:, 0], o.uv[:, 2] - o.uv[:, 0]
        self.flat_area = np.abs(e[0][:, 0] * e[1][:, 1] - e[0][:, 1] * e[1][:, 0])
        m, f = o.cloth_points, o.faces
        self.gather = csr_matrix((np.ones(3 * len(f)), (f.ravel(), np.repeat(np.arange(len(f)), 3))), shape=(m, len(f)))
        near = o.kin[:m, :m].astype(float)
        self.spread = csr_matrix((1 / np.maximum(np.asarray(near.sum(1)).ravel(), 1), (np.arange(m), np.arange(m))), shape=(m, m)) @ near

    def crowded(self, x):
        """0 where the cloth is flat or stretched, up to 0.25 where it is pushed together."""
        f = self.o.faces
        area = np.linalg.norm(np.cross(x[f[:, 1]] - x[f[:, 0]], x[f[:, 2]] - x[f[:, 0]]), axis=1)
        return self.smooth @ np.clip(self.spread @ (1 - (self.gather @ np.minimum(area, 1.3 * self.flat_area)) / (self.gather @ self.flat_area)), 0, 0.25)

    def surface(self, x):
        v, n = self.sides(self.smooth @ x[: self.o.cloth_points])
        return self.sides(v + n * (self.ridge * (self.always + self.more * self.crowded(x)))[:, None])

    def sides(self, v):
        n = np.cross(v[self.faces[:, 1]] - v[self.faces[:, 0]], v[self.faces[:, 2]] - v[self.faces[:, 0]])
        return v, unit(self.sum @ n)

    def add(self, name, faces, flat, material, maker, **marks):
        self.parts.append(Part(name, faces, flat, marks, material))
        self.makers.append(maker)

    # ------------------------------------------------------------ cloth with two sides

    def shells(self):
        groups = {"Hoodie": ("Front", "Back", "Sleeve", "Cuff", "Band", "Hood"), "Hoodie.Pouch": ("Pouch",), "Shorts": ("Leg", "Waist")}
        for t in "RL":
            groups |= {f"Shorts.Cargo.{t}": (f"Cargo.{t}",), f"Shorts.Flap.{t}": (f"Flap.{t}",)}
        for name, pieces in groups.items():
            on = np.isin(self.piece, [i for i, k in enumerate(self.o.names) if k.startswith(pieces)])
            self.shell(name, np.nonzero(on)[0])

    def shell(self, name, own):
        f = self.faces[own]
        used, back = np.unique(f, return_inverse=True)
        f = back.reshape(-1, 3)
        q = self.flat[own]
        k = len(used)
        e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
        code = np.sort(e, 1)
        _, first, count = np.unique(code, axis=0, return_index=True, return_counts=True)
        open_ = first[count == 1]
        edge, face, corner = e[open_], open_ % len(f), open_ // len(f)
        rim = np.unique(edge)
        place = np.full(k, -1)
        place[rim] = np.arange(len(rim))
        reach = np.minimum(self.hem_at[used], 9.0)
        near = np.full(k, True) if name != "Hoodie" else self.inner_side(used, own, rim, f, q)
        lining = near[f].all(1)
        r = len(rim)
        base = [k, k + k, k + k + r]
        bands, flats, tags = [f], [q], [np.zeros(len(f), int)]
        bands.append(f[lining][:, ::-1] + k)
        flats.append(q[lining][:, ::-1])
        tags.append(np.ones(lining.sum(), int))
        ring = [edge, place[edge] + 2 * k, place[edge] + 2 * k + r, place[edge] + 2 * k + 2 * r, edge + k]
        ends = q[face, corner], q[face, (corner + 1) % 3]
        for a, b in zip(ring[:-1], ring[1:]):
            bands += [np.stack([a[:, 1], a[:, 0], b[:, 0]], 1), np.stack([a[:, 1], b[:, 0], b[:, 1]], 1)]
            flats += [np.stack([ends[1], ends[0], ends[0]], 1), np.stack([ends[1], ends[0], ends[1]], 1)]
            tags += [np.full(len(edge), 2)] * 2
        faces, flat = np.concatenate(bands), np.concatenate(flats)
        kept, faces = np.unique(faces, return_inverse=True)
        faces = faces.reshape(-1, 3)
        owner = np.concatenate([own, own[lining], *[own[face]] * 8])
        piece = self.piece[owner]
        fold = np.concatenate([self.fold[own], self.fold[own][lining][:, ::-1], np.zeros((8 * len(edge), 3))])
        seam = np.concatenate([self.seam[own], np.full((lining.sum() + 8 * len(edge), 3), 9.0)])
        material = {i: "Knit" if c == "rib" and "Waist" not in self.o.names[i] else "Ripstop" if c in ("ripstop", "double", "rib") else "Fleece" for i, c in enumerate(self.o.cloths)}
        half, raised = self.half[used][:, None], self.raised[used][:, None]
        order = np.zeros((r, 2), int)
        order[place[edge[:, 0]], 0] = edge[:, 1]
        order[place[edge[:, 1]], 1] = edge[:, 0]

        def make(v, n):
            v, n = v[used], n[used]
            mid = v + n * raised
            out = unit(np.cross(v[order[:, 0]] - v[order[:, 1]], n[rim]))
            m, h, up = mid[rim], half[rim], n[rim]
            turn = [m + h * (np.cos(a) * up + np.sin(a) * out) for a in (np.pi / 4, np.pi / 2, 3 * np.pi / 4)]
            return np.concatenate([mid + half * n, mid - half * n, *turn])[kept]
        self.add(name, faces, flat, np.array([material[i] for i in piece]), lambda x, v, n: make(v, n), piece=piece, fold=fold, seam=seam, side=np.concatenate(tags))

    def inner_side(self, used, own, rim, f, q):
        """The inner side of the hoodie is seen only in the hood and close to its openings."""
        near = np.zeros(len(used), bool)
        hood = np.isin(self.kind[self.piece[own]], ["Hood"])
        near[f[hood]] = True
        rows, cols = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]).T
        g = csr_matrix((np.ones(len(rows)), (rows, cols)), shape=(len(used),) * 2)
        g = g + g.T
        at = np.zeros(len(used), bool)
        at[rim] = True
        for _ in range(12 if len(used) < 60000 else 24):
            at |= (g @ at) > 0
        return near | at

    # ------------------------------------------------------------ things sewn onto it

    def spots(self, piece, uv, lift=0.0):
        """Flat places on the finished outer side: three points and their shares."""
        own = np.nonzero(self.piece == self.o.names.index(piece))[0]
        t = self.flat[own]
        near = cKDTree(t.mean(1)).query(uv, k=10)[1]
        a, ab, ac = t[near][:, :, 0], t[near][:, :, 1] - t[near][:, :, 0], t[near][:, :, 2] - t[near][:, :, 0]
        d = uv[:, None] - a
        det = ab[..., 0] * ac[..., 1] - ab[..., 1] * ac[..., 0]
        s1 = (d[..., 0] * ac[..., 1] - d[..., 1] * ac[..., 0]) / det
        s2 = (ab[..., 0] * d[..., 1] - ab[..., 1] * d[..., 0]) / det
        s = np.stack([1 - s1 - s2, s1, s2], -1)
        best = s.min(-1).argmax(1)
        pick = np.arange(len(uv))
        i, s = self.faces[own[near[pick, best]]], s[pick, best]
        top = ((self.half + self.raised)[i] * s).sum(1) + lift
        return i, s, top

    @staticmethod
    def on(spot, v, n):
        i, s, top = spot
        up = unit((n[i] * s[..., None]).sum(1))
        return (v[i] * s[..., None]).sum(1) + top[:, None] * up, up

    def rows(self):
        """Every row of stitches as flat lines: piece and line."""
        for kind, edges, offs in STITCHED:
            for name in [k for k in self.o.names if k.split(".")[0] == kind]:
                g = next(g for g in self.o.parts.values() if name in g.pieces)
                p = g.pieces[name]
                heart = p.uv.mean(0)
                for e in edges:
                    line = tailor.spaced(p.edges[e], max(8, int(length(p.edges[e]) / 0.02)))
                    t = unit(np.gradient(line, axis=0))
                    side = np.stack([-t[:, 1], t[:, 0]], 1)
                    ring = np.concatenate([k[:-1] for k in p.edges.values()])
                    inwards = 1 if tailor.inside(line[len(line) // 2][None] + 0.01 * side[len(line) // 2], ring)[0] else -1
                    for off in offs:
                        moved = line + inwards * off * side
                        clear = np.min([to_line(moved, k) for j, k in p.edges.items() if j != e], 0) > min(off, 0.05) * 0.95
                        if clear.sum() > 3:
                            yield name, moved[clear]
        for t in "RL":
            for line, offs in ((POCKET, (0.026, 0.052)), (OUTSEAM, (0.022,))):
                d = unit(np.gradient(tailor.spaced(line, 60), axis=0))
                for off in offs:
                    yield f"Leg.{t}", tailor.spaced(line, 60) + off * np.stack([-d[:, 1], d[:, 0]], 1) * (1 if line is OUTSEAM else -1)
            x0, x1, y0, y1 = tailor.FLAP
            for x in (x0 + 0.13, x1 - 0.13):
                c = np.array([(x - 0.035, y0 + 0.05), (x + 0.035, y0 + 0.05), (x + 0.035, y0 + 0.12), (x - 0.035, y0 + 0.12), (x - 0.035, y0 + 0.05)])
                for a, b in ((0, 1), (1, 2), (2, 3), (3, 4), (0, 2), (1, 3)):
                    yield f"Flap.{t}", np.array([c[a], c[b]])

    def stitches(self, gap=0.040, size=0.028):
        rows, self.sewn = {"Hoodie": [], "Shorts": []}, {"Hoodie": [], "Shorts": []}
        for name, line in self.rows():
            tight = 0.72 if name.startswith("Flap") and len(line) == 2 else 1
            m = max(2, int(length(line) / (gap * tight)))
            s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
            a = (np.arange(m) + 0.15) * s[-1] / m
            at = a[:, None] + np.linspace(0, size * tight, 4)
            uv = np.stack([np.interp(at, s, line[:, k]) for k in (0, 1)], -1)
            spot = self.spots(name, uv.reshape(-1, 2), -0.0010)
            garment = "Hoodie" if name in self.o.parts["hoodie"].pieces else "Shorts"
            rows[garment].append(spot)
            self.sewn[garment].append((name, uv))
        for garment, spots in rows.items():
            i, s, top = (np.concatenate([p[k] for p in spots]) for k in range(3))
            top = top + np.tile(DIP, len(top) // 4)
            self.add(f"{garment}.Thread", thread_faces(len(top) // 4), None, f"Thread{garment}", lambda x, v, n, spot=(i, s, top): thread(*self.on(spot, v, n)))

    def print(self, mark):
        """The embroidered mark, lying on the wearer's left chest."""
        flat, faces = mark["flat"], mark["faces"]
        uv = np.stack([-0.62 - flat[:, 0], -0.66 + flat[:, 1]], 1)
        spot = self.spots("Front", uv, 0.0)
        i, s, top = spot[0], spot[1], spot[2] + 0.001 + 0.017 * flat[:, 2]
        self.add("Hoodie.Mark", faces, uv[faces], "Print", lambda x, v, n: self.on((i, s, top), v, n)[0])

    def metal(self):
        k = np.arange(24) * 2 * np.pi / 24
        q = np.arange(8) * 2 * np.pi / 8
        idx = np.arange(24 * 8).reshape(24, 8)
        a, b = np.roll(idx, -1, 0), np.roll(idx, -1, 1)
        c = np.roll(a, -1, 1)
        ring = np.concatenate([np.stack([idx, a, c], -1).reshape(-1, 3), np.stack([idx, c, b], -1).reshape(-1, 3)])
        for side in "RL":
            corner = self.o.parts["hoodie"].pieces[f"Hood.{side}"].edges["opening"][0]
            uv = corner + np.array([[-0.13, 0.13], [-0.10, 0.13]])
            spot = self.spots(f"Hood.{side}", uv, 0.002)

            def eyelet(x, v, n, spot=spot):
                p, up = self.on(spot, v, n)
                o, up = p[0], up[0]
                t = unit(p[1] - p[0])
                b = unit(np.cross(up, t))
                t = np.cross(b, up)
                out = np.cos(k)[:, None] * t + np.sin(k)[:, None] * b
                return (o + 0.036 * out[:, None] + 0.011 * (np.cos(q)[None, :, None] * out[:, None] + np.sin(q)[None, :, None] * up)).reshape(-1, 3)
            self.add(f"Hoodie.Eyelet.{side}", ring, None, "Aglet", eyelet)
            self.cord(side, spot)

    def cord(self, side, spot, gap=0.0085, r=0.0215, sides=14):
        i = self.o.cords[side]
        m = len(i)
        along = np.arange(m) * float(np.median(self.o.rest[np.isin(self.o.edges, i).all(1)][: m - 1]))
        tip = 0.105
        t = np.arange(0, along[-1] - tip, gap)
        turn = np.arange(sides) * 2 * np.pi / sides
        weave = np.stack([np.cos(2 * turn[None] + way * 2 * np.pi * t[:, None] / 0.052) for way in (1, -1)])
        thick = r * (1 + 0.22 * weave.max(0) - 0.14)
        tips = along[-1] - tip + np.array([-0.012, -0.006, 0.0, 0.078, 0.095, 0.103])
        shape = np.array([0.0225, 0.0265, 0.0272, 0.0272, 0.0235, 0.004])

        def grid(rows):
            j = np.arange(rows * sides).reshape(rows, sides)
            k = np.roll(j, -1, 1)
            return np.concatenate([np.stack([j[:-1], k[1:], k[:-1]], -1).reshape(-1, 3), np.stack([j[:-1], j[1:], k[1:]], -1).reshape(-1, 3)])

        def tube(x, v, n, at, wide):
            p = x[i].copy()
            hole, up = self.on(spot, v, n)
            p[0] = hole[0] - 0.012 * up[0]
            p[1] = 0.5 * p[1] + 0.5 * (hole[0] + 0.028 * up[0] + 0.6 * (p[1] - p[0]))
            for _ in range(2):
                p[1:-1] = 0.5 * p[1:-1] + 0.25 * (p[:-2] + p[2:])
            s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
            s *= along[-1] / s[-1]
            from scipy.interpolate import CubicSpline
            c = CubicSpline(s, p)
            o, t = c(np.minimum(at, along[-1] + 0.02)), unit(c(np.minimum(at, along[-1]), 1))
            a = unit(np.cross(t, [0.93, 0.30, 0.2]))
            b = np.cross(t, a)
            w = np.broadcast_to(np.asarray(wide).reshape(len(at), -1), (len(at), sides))
            return (o[:, None] + w[..., None] * (np.cos(turn)[None, :, None] * a[:, None] + np.sin(turn)[None, :, None] * b[:, None])).reshape(-1, 3)
        self.add(f"Hoodie.String.{side}", grid(len(t)), None, "Cord", lambda x, v, n: tube(x, v, n, t, thick))
        self.add(f"Hoodie.Aglet.{side}", grid(len(tips)), None, "Aglet", lambda x, v, n: tube(x, v, n, tips, shape))

    def made(self, x):
        x = np.asarray(x, float)
        v, n = self.surface(x)
        return [m(x, v, n) for m in self.makers]


def mark_shape(path, gap=0.007, font="/usr/share/fonts/opentype/inter/InterDisplay-BoldItalic.otf"):
    """The word v10r as a flat grid of small faces with the height of its embroidery."""
    import bpy
    import bmesh
    c = bpy.data.curves.new("mark", "FONT")
    c.body, c.font, c.size, c.resolution_u, c.align_x, c.align_y = "v10r", bpy.data.fonts.load(font), 0.215, 6, "CENTER", "CENTER"
    o = bpy.data.objects.new("mark", c)
    bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.update()
    b = bmesh.new()
    b.from_mesh(bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())))
    bmesh.ops.remove_doubles(b, verts=b.verts, dist=1e-5)
    for axis in (0, 1):
        for x in np.arange(-0.3, 0.3, gap):
            no = (1, 0, 0) if axis == 0 else (0, 1, 0)
            bmesh.ops.bisect_plane(b, geom=b.verts[:] + b.edges[:] + b.faces[:], plane_co=tuple(x * q for q in no), plane_no=no)
    bmesh.ops.triangulate(b, faces=b.faces[:])
    b.verts.index_update()
    flat = np.array([x.co[:2] for x in b.verts])
    faces = np.array([[x.index for x in q.verts] for q in b.faces])
    rim = np.concatenate([np.linspace(e.verts[0].co[:2], e.verts[1].co[:2], 6) for e in b.edges if len(e.link_faces) == 1])
    deep = np.clip(cKDTree(rim).query(flat)[0] / 0.016, 0, 1)
    d = flat[faces]
    turn = np.cross(np.c_[d[:, 1] - d[:, 0], np.zeros(len(d))], np.c_[d[:, 2] - d[:, 0], np.zeros(len(d))])[:, 2]
    faces[turn < 0] = faces[turn < 0][:, ::-1]
    np.savez(path, flat=np.c_[flat, np.sqrt(1 - (1 - deep) ** 2)], faces=faces)
    bpy.data.objects.remove(o)
