"""Dresses the hidden body and lets the clothes live through the clips: wear.py <body.npz> <folder> dress | settle | <clip,clip,...>.

The outfit is one system of points: hoodie, shorts and two cords. `dress` puts it on, once. Every clip starts from the clothes at rest in its
first stance and is stored as <clip>.npy, one row of points per frame, so that a picture, a film or a browser file only reads it back.
"""
import pathlib
import sys
import time
import numpy as np
from scipy.ndimage import map_coordinates
from scipy.sparse import coo_matrix
from scipy.spatial import cKDTree

sys.path[:0] = [str(pathlib.Path(__file__).parents[1])]
import tailor  # noqa: E402
import weave  # noqa: E402
from tailor import CLOTH, bound, smoothstep, to_line  # noqa: E402

GAPS = {"hoodie": 0.050, "shorts": 0.047}
FPS, STEPS, STRIDE, GRAVITY = 24, 22, 0.035, 44.6
CARRIED, CORD_LEAD = 0.85, 200.0
THICK, KEEP_OFF, ARM_LIFT = 0.030, 0.044, 0.034
FRONT, BACK = np.array([-1.0, 0, 0]), np.array([1.0, 0, 0])
HANDS = ("Hand", "Finger", "Forearm", "Pointer")
YOKE, BAND_AT, BAND_GRIP, CUFF_GRIP = 0.56, 3.70, 700.0, 600.0
WORN_OUT = 1.07
COLLAR, COLLAR_GRIP = 0.80, 500.0
CORD_GAP, CORD_LONG = 0.046, 1.02


def snug(p):
    """The top of the shorts as the elastic holds it on the hips."""
    w, d, c = tailor.loft_at(tailor.HIPS, p[:, 2])
    a = np.arctan2(p[:, 1] / w, (c - p[:, 0]) / d)
    x, y = tailor.around(w - 0.045, d - 0.045, c, a)
    return np.stack([x, y, p[:, 2]], 1)


class Outfit:
    def __init__(self, gaps=GAPS):
        self.parts, self.at = {}, {}
        points, faces, uv, piece, names, at = [], [], [], [], [], 0
        for kind, gap in gaps.items():
            g = tailor.sew(getattr(tailor, kind), gap)
            self.parts[kind], self.at[kind] = g, at
            points.append(g.points)
            faces.append(g.faces + at)
            uv.append(g.uv)
            piece.append(g.piece + len(names))
            names += g.names
            at += len(g.points)
        self.points, self.faces, self.uv, self.piece, self.names = np.concatenate(points), np.concatenate(faces), np.concatenate(uv), np.concatenate(piece), names
        self.cloth_points = at
        self.cloths = [p.cloth for g in self.parts.values() for p in g.pieces.values()]
        self.weigh()
        self.thread()
        self.tie()
        self.string()
        self.finish()

    def of(self, *names):
        """Points of some pieces."""
        on = np.isin(self.piece, [i for i, n in enumerate(self.names) if n.startswith(names)])
        return np.unique(self.faces[on])

    def faces_of(self, *names):
        return np.nonzero(np.isin(self.piece, [i for i, n in enumerate(self.names) if n.startswith(names)]))[0]

    def flat(self, name):
        """Flat place of every point of a piece, by point."""
        out = np.full((len(self.points), 2), np.nan)
        for f in self.faces_of(name):
            out[self.faces[f]] = self.uv[f]
        return out

    def row(self, kind, piece, edge):
        return self.at[kind] + self.parts[kind].rows[piece, edge]

    def leash(self, body):
        """How elastic holds on: the hem to its height on the hips, the cuffs to the wrists, and the foot of the hood stands up as a collar; all soft enough to give."""
        who, part, spot, way = [], [], [], []
        hem = self.points[self.band]
        who.append(self.band)
        part.append(np.full(len(hem), body.i["Hips"]))
        spot.append(hem + [0, 0, BAND_AT - hem[:, 2].max()])
        way.append(np.tile([0, 0, 1.0], (len(hem), 1)))
        for tag, side in (("R", 1), ("L", -1)):
            i = self.of(f"Cuff.{tag}")
            e, w = (np.array(tailor.ARM[k]) * [1, side, 1] for k in ("elbow", "wrist"))
            t = (w - e) / np.linalg.norm(w - e)
            along = self.flat(f"Cuff.{tag}")[i, 1]
            who.append(i)
            part.append(np.full(len(i), body.i[f"Forearm.{tag}"]))
            spot.append(w - 0.03 * t + (along.min() - along)[:, None] * t)
            way.append(np.tile(t, (len(i), 1)))
        firm = [np.full(len(hem), BAND_GRIP), np.full(sum(map(len, who[1:])), CUFF_GRIP)]
        for tag, side in (("R", 1), ("L", -1)):
            i, flat = self.of(f"Hood.{tag}"), self.flat(f"Hood.{tag}")
            i = i[flat[i, 1] < COLLAR]
            at, up = np.pi * np.clip(flat[i, 0] / np.nanmax(flat[:, 0]), 0, 1), np.maximum(flat[i, 1], 0)
            out = np.stack([np.cos(at), side * np.sin(at), 0 * at], 1)
            front = (1 - np.cos(at)) / 2
            wide = 0.46 + 1.0 * np.minimum(up, 0.5)
            place = [0.17, 0, 6.03] + wide[:, None] * out + np.outer(0.70 * np.sin(np.pi * np.minimum(up / 0.8, 1)) * 0.55 - 0.26 * front**2, [0, 0, 1.0])
            for w in (out, np.tile([0, 0, 1.0], (len(i), 1))):
                who.append(i)
                part.append(np.full(len(i), body.i["Chest"]))
                spot.append(place)
                way.append(w)
                firm.append(COLLAR_GRIP * (1 - smoothstep(0.6 * COLLAR, COLLAR, up)) * (1 - smoothstep(0.60, 0.90, front)))
        firm = np.concatenate(firm)
        return np.concatenate(who), np.concatenate(part), np.concatenate(spot), np.concatenate(way), firm

    def weigh(self):
        e1, e2 = self.uv[:, 1] - self.uv[:, 0], self.uv[:, 2] - self.uv[:, 0]
        self.area = np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]) / 2
        w = self.area * np.array([CLOTH[c]["weight"] for c in self.cloths])[self.piece]
        self.mass = np.zeros(len(self.points))
        np.add.at(self.mass, self.faces, np.repeat(w[:, None] / 3, 3, 1))

    def thread(self):
        """Edges with rest length and firmness, hinges with their bending weights."""
        f, uv = self.faces, self.uv
        rows = {}
        for a, b in ((0, 1), (1, 2), (2, 0)):
            d = uv[:, b] - uv[:, a]
            long = np.linalg.norm(d, axis=1)
            bias = 4 * (d[:, 0] * d[:, 1] / long**2) ** 2
            for k in range(len(f)):
                i, j = f[k, a], f[k, b]
                rows.setdefault((min(i, j), max(i, j)), []).append((long[k], bias[k], k, f[k, 3 - a - b]))
        edges, rest, firm, quads, weights, soft = [], [], [], [], [], []
        for (i, j), hits in rows.items():
            c = [CLOTH[self.cloths[self.piece[h[2]]]] for h in hits]
            edges.append((i, j))
            rest.append(np.mean([h[0] for h in hits]))
            firm.append(np.mean([(1 - h[1]) * k["stretch"] + h[1] * k["bias"] for h, k in zip(hits, c)]) * 0.6)
            if len(hits) != 2:
                continue
            (l0, _, t0, p), (l1, _, t1, q) = hits
            at = lambda t, v: uv[t][list(f[t]).index(v)]
            cots = []
            for t, o in ((t0, p), (t1, q)):
                for a, b in ((i, j), (j, i)):
                    u, w = at(t, b) - at(t, a), at(t, o) - at(t, a)
                    cots.append(u @ w / max(abs(u[0] * w[1] - u[1] * w[0]), 1e-9))
            c01, c03, c02, c04 = cots
            k = np.array([c03 + c04, c01 + c02, -c01 - c03, -c02 - c04])
            quads.append((i, j, p, q))
            weights.append(k * np.sqrt(3 / (self.area[t0] + self.area[t1])))
            soft.append(1 / np.mean([x["bend"] * x["weight"] for x in c]))
        rest = np.array(rest) * self.washed(np.array(edges))
        rest[np.isin(edges, self.of("Pouch")).all(1)] *= WORN_OUT
        self.edges, self.rest, self.firm = np.array(edges), np.array(rest), np.array(firm)
        self.quads, self.bends, self.bend_soft = np.array(quads), np.array(weights), np.array(soft)

    def washed(self, edges):
        """Uneven shrinking in soft patches: cloth that no longer lies quite flat, as after many washes."""
        out = np.ones(len(edges))
        patches = np.random.default_rng(634).standard_normal((len(self.names), 40, 40))
        for i, name in enumerate(self.names):
            flat, much = self.flat(name), CLOTH[self.cloths[i]]["wash"]
            on = np.isfinite(flat[edges]).all((1, 2))
            if much:
                p = (flat[edges[on]].mean(1) + 5) / 0.17
                out[on] += much * np.clip(map_coordinates(patches[i], p.T, order=3, mode="grid-wrap"), -1.6, 1.6)
        return out

    def tie(self):
        """Sews the patch pieces onto the cloth below them."""
        who, to, share = [], [], []

        def sewn(kind, patch, edges, onto):
            g, at = self.parts[kind], self.at[kind]
            for e in edges:
                rim = g.pieces[patch].rim[e]
                c, s = bound(g, flat_on(patch, g.pieces[patch].uv[rim]), onto)
                who.extend(at + g.own[patch][rim])
                to.extend(at + c)
                share.extend(s)

        def flat_on(patch, uv):
            if patch.startswith("Cargo"):
                x0, x1, y0, y1 = tailor.CARGO
                return np.clip(uv, [x0, y0], [x1, y1])
            return uv
        sewn("hoodie", "Pouch", ("low", "side_r", "side_l", "top"), "Front")
        for t in "RL":
            sewn("shorts", f"Cargo.{t}", ("low", "back", "front"), f"Leg.{t}")
            sewn("shorts", f"Flap.{t}", ("top",), f"Leg.{t}")
        who, first = np.unique(np.array(who), return_index=True)
        self.tied = who, np.array(to)[first], np.array(share)[first]

    def string(self):
        """Two cords with metal tips, each hung from its eyelet in the hood."""
        g, at = self.parts["hoodie"], self.at["hoodie"]
        self.cords, self.eyelets = {}, {}
        for side, long in (("R", 1.0), ("L", 0.94)):
            p = g.pieces[f"Hood.{side}"]
            corner = p.edges["opening"][0]
            c, s = bound(g, (corner + [[-0.13, 0.13]]), f"Hood.{side}")
            hang = (g.points[c[0]] * s[0][:, None]).sum(0)
            n = int(round(CORD_LONG * long / CORD_GAP))
            line = hang + np.arange(n)[:, None] * CORD_GAP * np.array([-0.90, 0.0, -0.436]) - [0.05, 0, 0]
            i = np.arange(n) + len(self.points)
            self.points = np.concatenate([self.points, line])
            m = np.full(n, 0.0016)
            m[-2:] = 0.012
            self.mass = np.concatenate([self.mass, m])
            self.edges = np.concatenate([self.edges, np.stack([i[:-1], i[1:]], 1), np.stack([i[:-2], i[2:]], 1)])
            self.rest = np.r_[self.rest, np.full(n - 1, CORD_GAP), np.full(n - 2, 2 * CORD_GAP)]
            self.firm = np.r_[self.firm, np.full(n - 1, 9000.0), np.r_[np.full(n - 4, 9.0 if side == "R" else 12.0), 900.0, 9000.0]]
            self.tied = np.r_[self.tied[0], i[0]], np.concatenate([self.tied[1], at + c]), np.concatenate([self.tied[2], s])
            self.cords[side], self.eyelets[side] = i, (at + c[0], s[0])

    def finish(self):
        n = len(self.points)
        yoke = [np.nonzero(self.flat(f"Leg.{s}")[:, 1] > YOKE)[0] for s in "RL"]
        self.pinned = np.unique(np.concatenate([self.of("Waist"), *yoke]))
        self.below = np.isin(np.arange(len(self.points)), self.of("Leg", "Waist", "Cargo", "Flap"))
        self.others = self.of("Sleeve", "Cuff", "Leg", "Waist", "Cargo", "Flap")
        self.points[self.pinned] = snug(self.points[self.pinned])
        self.w = 1 / self.mass
        self.w[self.pinned] = 0
        e = self.edges
        self.count = np.bincount(e.ravel(), minlength=n).astype(float)
        near = coo_matrix((np.ones(2 * len(e)), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), shape=(n, n)).tocsr()
        near = near + near @ near
        self.kin = (near + near @ near).tocsr()
        self.kin.data[:] = 1
        cord = np.arange(self.cloth_points, n)
        self.band = self.of("Band")
        rib = np.concatenate([self.of("Cuff"), self.of("Band")])
        self.ribbed = np.isin(e, rib).all(1).astype(float)
        self.grip = np.full(n, 0.45)
        self.grip[rib] = 0.9
        self.grip[self.of("Hood")] = 0.9
        self.much = np.full(n, 0.022)
        self.much[self.of("Leg", "Cargo", "Flap")] = 0.016
        self.much[self.of("Hood")] = 0.030
        self.much[cord] = 0.004
        self.drag = np.full(n, 1.1)
        self.drag[cord] = 0.5
        self.slack = np.ones(len(e))
        self.thick = np.full(n, THICK)
        front, sleeve, body = self.flat("Front"), {s: self.flat(f"Sleeve.{s}") for s in "RL"}, {n: self.flat(n) for n in ("Front", "Back")}
        low = lambda f, y: np.nonzero(f[:, 1] < y)[0]
        bag = np.unique(np.concatenate([np.nonzero(self.flat(f"Hood.{s}")[:, 1] > 0.62)[0] for s in "RL"]))
        low_front, low_back = low(body["Front"], -1.95), low(body["Back"], -1.95)
        on = lambda pts, *names: np.array([k for k in self.faces_of(*names) if np.isin(self.faces[k], pts).all()])
        hem = np.unique(np.concatenate([self.of("Band"), low_front, low_back]))
        leg = {s: self.flat(f"Leg.{s}") for s in "RL"}
        high = np.setdiff1d(np.unique(np.concatenate([np.nonzero(leg[s][:, 1] > 0.15)[0] for s in "RL"])), self.pinned)
        q = tailor.POUCH
        inside = (np.abs(front[:, 0]) < q["wide"]) & (front[:, 1] > q["low"]) & (front[:, 1] < q["top"] + 0.05)
        self.under_pouch = np.nonzero(inside)[0]
        self.pouch = np.setdiff1d(self.of("Pouch"), [])
        self.thick[hem] = 0.085
        self.wrists = {k: np.union1d(low(sleeve[k], -1.70), self.of(f"Cuff.{k}")) for k in "RL"}
        rim = lambda piece, edges, pts, flat: np.min([to_line(flat[pts], self.parts["hoodie"].pieces[piece].edges[e]) for e in edges], 0)
        sewn = ("low", "side_r", "side_l", "top")
        over = 0.002 + 0.028 * smoothstep(0.02, 0.10, rim("Pouch", sewn, self.pouch, self.flat("Pouch")))
        below = 0.002 + 0.028 * smoothstep(0.02, 0.10, rim("Pouch", sewn, self.under_pouch, front))
        self.left = np.array([int(n.endswith(".L")) for n in self.names])[self.piece]
        self.rules = [
            (self.pouch, self.faces_of("Front", "Band.Front"), over, 0.40, 0.4, "ahead"),
            (bag, self.faces_of("Back", "Sleeve"), 0.036, 0.12, 0.6, "around"),
            (self.under_pouch, self.faces_of("Pouch"), -below, 0.40, 0.4, "ahead"),
            (high, on(hem, "Band", "Front", "Back"), -0.032, 0.12, 0.5),
            (np.unique(np.concatenate([low(sleeve["R"], -0.75), low(sleeve["L"], -0.75), self.of("Cuff")])), self.faces_of("Front", "Back", "Pouch", "Band"), ARM_LIFT, 0.10, 0.4, "around"),
            (self.of("Cargo"), self.faces_of("Leg"), 0.022, 0.30, 0.4, "aside"),
            (np.setdiff1d(self.of("Cargo"), self.tied[0]), self.faces_of("Flap"), -0.024, 0.20, 0.4, "aside"),
            (self.of("Flap"), self.faces_of("Cargo", "Leg"), 0.024, 0.30, 0.4, "aside"),
            (cord, self.faces_of("Front", "Hood", "Pouch"), 0.030, 0.14, 0.5),
        ]


class Body:
    def __init__(self, path):
        d = np.load(path)
        self.d, self.names = d, [str(n) for n in d["names"]]
        self.dims, self.origin, self.data, self.cell = d["dims"].astype(np.int64), d["origin"], d["data"], float(d["gap"])
        self.starts = np.r_[0, np.cumsum(self.dims.prod(1))[:-1]].astype(np.int64)
        self.clips = [k[5:] for k in d.files if k.startswith("clip:")]
        self.use = np.array([not n.startswith(("Pointer.", "PointerTip", "Instep", "Caudal.1", "Caudal.2", "Caudal.3", "Cervical.07", "Cervical.08", "Cervical.09", "Cervical.10")) for n in self.names])
        self.i = {n: k for k, n in enumerate(self.names)}

    def clip(self, name):
        return self.d["still"][None] if name == "still" else self.d[f"clip:{name}"]

    def loops(self, name):
        return bool(self.d[f"loop:{name}"])


def between(rows, k, steps):
    """The places of all parts at the small steps from frame k to k + 1, on a smooth path through the frames around them."""
    last = len(rows) - 1
    a, b, c, d = (rows[np.clip(k + i, 0, last)] for i in (-1, 0, 1, 2))
    t = np.linspace(0, 1, steps + 1)[:, None, None, None]
    m = 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2 + (3 * b - a - 3 * c + d) * t**3)
    r = m[..., :3]
    x = r[..., 0] / np.linalg.norm(r[..., 0], axis=-1, keepdims=True)
    y = r[..., 1] - (r[..., 1] * x).sum(-1, keepdims=True) * x
    y /= np.linalg.norm(y, axis=-1, keepdims=True)
    return np.stack([x, y, np.cross(x, y), m[..., 3]], -1)


class Wearing:
    def __init__(self, outfit, body, x=None, v=None):
        self.o, self.b = outfit, body
        self.x = outfit.points.copy() if x is None else x.copy()
        self.v = np.zeros_like(self.x) if v is None else v.copy()
        self.ease, self.push, self.shrink, self.gravity, self.calmer = 0.0, None, 0.0, GRAVITY, 1.0
        o = outfit
        self.lent = np.zeros_like(self.x)
        self.seat = o.points[o.pinned]
        self.hands = np.array([n.startswith(HANDS) for n in body.names])
        self.pouch_place = {s: np.array([-0.80, k * 0.69, 4.46]) for s, k in (("R", 1), ("L", -1))}

    def in_pouch(self, m):
        """Which hands are in the pouch: seen from the trunk, the wrist is where the pouch wants it."""
        b = self.b
        out = {}
        for s, home in self.pouch_place.items():
            wrist = b.d["still"][b.i[f"Hand.{s}"]]
            joint = np.array(tailor.ARM["wrist"]) * [1, 1 if s == "R" else -1, 1]
            p = m[b.i[f"Hand.{s}"]]
            now = p[:, :3] @ joint + p[:, 3]
            t = m[b.i["Chest"]]
            seen = t[:, :3].T @ (now - t[:, 3])
            out[s] = np.linalg.norm(seen - home) < 0.85
        return out

    def frame(self, rows, k):
        """One picture's time. What moves far in it is followed in shorter steps and looked for again on the way, or it would pass through the cloth."""
        b = self.b
        middle = np.einsum("fnij,nj->fni", rows[k:k + 2, :, :, :3], b.origin + b.dims * b.cell / 2) + rows[k:k + 2, :, :, 3]
        far = np.linalg.norm(middle[1] - middle[0], axis=1)[b.use].max()
        self.steps = max(STEPS, int(np.ceil(far / STRIDE)))
        path = between(rows, k, self.steps)
        for part in np.array_split(np.arange(self.steps), max(1, int(np.ceil(far / 0.5)))):
            self.along(path[part[0]:part[-1] + 2])

    def carried(self, path):
        """What the trunk's own swing lends to the loose cloth, so that a violent turn does not throw the hood over the head."""
        i = self.b.i["Chest"]
        first, last = path[0][i], path[-1][i]
        here = (self.x - first[:, 3]) @ first[:, :3]
        swing = (here @ last[:, :3].T + last[:, 3] - self.x) / (len(path) - 1)
        size = np.linalg.norm(swing, axis=1)[:, None] * self.steps
        lent = swing * FPS * self.steps * CARRIED * smoothstep(0.12, 0.40, size)
        lent[self.o.others] = 0
        self.v += lent - self.lent
        self.lent = lent

    def along(self, path):
        o, b = self.o, self.b
        self.carried(path)
        m = path[-1]
        found = weave.near_parts(self.x, path[len(path) // 2], b.dims, b.origin, b.cell, 0.10, b.use)
        pairs = np.array(found, np.int64).reshape(-1, 2)
        mode = np.zeros(len(pairs), np.int64)
        pocketed = self.in_pouch(m)
        self.pocketed = pocketed
        hand = self.hands[pairs[:, 1]]
        side = np.array([n[-1] if n[-1] in "RL" else "L" for n in b.names])[pairs[:, 1]]
        inside = hand & np.where(side == "R", pocketed["R"], pocketed["L"])
        outer, under = np.isin(pairs[:, 0], o.pouch), np.isin(pairs[:, 0], o.under_pouch)
        mode[inside & outer], mode[inside & under & ~outer] = 1, 2
        t = m[b.i["Dorsal.03"]][:, :3]
        away = np.stack([t @ FRONT, t @ BACK])
        thigh = [m[b.i[f"Thigh.{k}"]][:, 1] * s for k, s in (("R", 1), ("L", -1))]
        self.ways = dict(ahead=np.stack([away[0]] * 2), aside=np.stack(thigh))
        self.trunk = m[b.i["Dorsal.03"]]
        stowed = np.array([n.startswith("Pointer") for n in b.names]) & pocketed["L"]
        pairs, mode = pairs[~stowed[pairs[:, 1]]], mode[~stowed[pairs[:, 1]]]
        self.pairs = np.concatenate([pairs, mode[:, None]], 1)
        self.free_cords(away[0])
        lay = self.layers()
        apart = self.apart()
        h = 1 / FPS / self.steps
        soft = 1 / o.firm
        body = (self.pairs, b.data, b.starts, b.dims, b.origin, b.cell, o.thick, o.grip, away)
        leash = o.leash(b)
        pull = (o.pinned, np.full(len(o.pinned), b.i["Hips"]), self.seat)
        if self.push is not None:
            self.v += self.push * h * (len(path) - 1)
        tied = (*o.tied, np.full(len(o.tied[0]), 1e-6))
        self.hits = weave.advance(self.x, self.v, o.w, path, h, self.gravity, o.drag * self.calmer, np.minimum(o.much * self.calmer, 0.5), o.count, (o.edges, o.rest * (1 + self.ease * o.ribbed), soft, o.slack), (o.quads, o.bends, o.bend_soft), tied, body, lay, apart, pull, leash, self.shrink)
        assert np.isfinite(self.x).all(), "the cloth blew up"

    def hang_cords(self):
        """Holds the cords out in front, so that none falls into the hood while it settles."""
        for i in self.o.cords.values():
            self.x[i] = self.x[i[0]] + np.arange(len(i))[:, None] * CORD_GAP * np.array([-0.60, 0, -0.80])
            self.v[i] = 0

    def outside(self, way, f, faces):
        """Which way is out for the faces of a layer: ahead of the trunk, to the side of the thigh, or all around the spine and up at the neck."""
        if way != "around":
            return self.ways[way][self.o.left[faces]]
        t = self.trunk
        p = (self.x[f].mean(1) - t[:, 3]) @ t[:, :3]
        out = np.stack([p[:, 0] - 0.05, p[:, 1], 0.9 * smoothstep(5.2, 5.9, p[:, 2]) * np.hypot(p[:, 0], p[:, 1])], 1)
        return out / np.linalg.norm(out, axis=1)[:, None] @ t[:, :3].T

    def free_cords(self, ahead):
        """A cord that swings back over the neckline is led out again, or it would lie in the hood for good."""
        for i in self.o.cords.values():
            back = (self.x[i[0]] - self.x[i[1:]]) @ ahead
            self.v[i[1:]] += np.clip(back, 0, 0.10)[:, None] * CORD_LEAD * ahead

    def layers(self):
        o, x = self.o, self.x
        who, to, lift, depth, rub = [], [], [], [], []
        for points, faces, up, deep, much, *way in o.rules:
            way = way and way[0]
            if up is ARM_LIFT:
                free = ~np.isin(points, np.concatenate([o.wrists[k] for k in 'RL' if self.pocketed[k]] or [[]]))
                points = points[free]
            f = o.faces[faces]
            if way:
                # a fold can turn a layer over; its turned faces say nothing about what lies outside
                n = np.cross(x[f[:, 1]] - x[f[:, 0]], x[f[:, 2]] - x[f[:, 0]])
                f = f[(n * self.outside(way, f, faces)).sum(1) > 0.35 * np.linalg.norm(n, axis=1)]
            d, i = cKDTree(x[f].mean(1)).query(x[points], k=7, distance_upper_bound=deep + 0.10)
            t = np.full((len(points), 7, 3), -1)
            ok = np.isfinite(d)
            t[ok] = f[i[ok]]
            own = (t == points[:, None, None]).any(-1)
            t[own] = -1
            order = np.argsort(t[..., 0] < 0, axis=1, kind="stable")
            t = np.take_along_axis(t, order[..., None], 1)
            keep = (t[:, 0, 0] >= 0) & ~own.any(1)
            who.append(points[keep])
            to.append(t[keep])
            rub.append(np.full(keep.sum(), much))
            lift.append(np.broadcast_to(up, len(points))[keep])
            depth.append(np.full(keep.sum(), deep))
        return np.concatenate(who), np.concatenate(to).astype(np.int64), np.concatenate(lift), np.concatenate(depth), np.concatenate(rub)

    def apart(self):
        o = self.o
        p = cKDTree(self.x).query_pairs(KEEP_OFF + 0.03, output_type="ndarray")
        kin = np.asarray(o.kin[p[:, 0], p[:, 1]]).ravel() > 0
        p = p[~kin].astype(np.int64)
        return p, np.full(len(p), KEEP_OFF), 0.05

    def report(self):
        o, e = self.o, self.strain()
        lab = {}
        for name in dict.fromkeys(n.split(".")[0] for n in o.names):
            on = np.isin(o.edges, o.of(name)).all(1)
            lab[name] = (np.percentile(e[on], 99).round(2), e[on].max().round(2))
        return " ".join(f"{k} {a}/{b}" for k, (a, b) in lab.items())

    def strain(self):
        e = self.o.edges[:, 0], self.o.edges[:, 1]
        return np.linalg.norm(self.x[e[0]] - self.x[e[1]], axis=1) / self.o.rest - 1


def dress(outfit, body, folder, say=print):
    """Puts the clothes on in the neutral stance, drops the hood onto the back, then takes the first stance of a clip that ends relaxed."""
    s = Wearing(outfit, body)
    still = body.clip("still")
    kept = {}
    for k in range(110):
        s.shrink = 0.12 * max(0, 1 - k / 25)
        s.calmer = 10.0 if k < 50 else 2.0
        s.gravity = GRAVITY * min(1, max(0, k - 20) / 30)
        s.ease = 0.25 * (1 - smoothstep(25, 60, k))
        s.frame(np.repeat(still, 2, 0), 0)
        if k < 60:
            s.hang_cords()
        if k in (0, 10, 25, 45, 109):
            kept[f"dress{k}"] = s.x.copy()
            say(k, s.report(), "speed", np.abs(s.v).max().round(2), flush=True)
    s.push, s.calmer, s.ease = None, 1.0, 0.0
    rows = np.concatenate([still, body.d["dressing"]])
    rows = np.concatenate([rows, np.repeat(rows[-1:], 60, 0)])
    for k in range(len(rows) - 1):
        s.frame(rows, k)
        if k % 20 == 0:
            say("to relaxed", k, s.report(), "speed", np.abs(s.v).max().round(2), flush=True)
            kept[f"walk{k}"] = s.x.copy()
    np.savez(folder / "dressed.npz", relaxed=s.x, **kept)
    return s.x


REST, CLOSE, MEET, FAR = 40, 12, 8, 0.17


def stances(body):
    """clip -> (stance it starts in, stance it ends in), stances numbered by first use."""
    seen, out = [], {}

    def number(row):
        k = [body.i[n] for n in ("Hips", "Chest", "Hand.R", "Hand.L", "Thigh.R", "Thigh.L")]
        for i, r in enumerate(seen):
            if np.abs(r[k] - row[k]).max() < 0.05:
                return i
        seen.append(row)
        return len(seen) - 1
    number(body.clip("skeptic")[-1])
    for c in body.clips:
        rows = body.clip(c)
        out[c] = number(rows[0]), number(rows[-1])
    return out, seen


def lived(outfit, body, rows, x, v=None):
    """The clothes through a row of body places; returns every frame, the last speeds and the worst numbers seen."""
    s = Wearing(outfit, body, x, v)
    out, speed = [s.x.astype(np.float32)], []
    for k in range(len(rows) - 1):
        s.frame(rows, k)
        out.append(s.x.astype(np.float32))
        speed.append(np.abs(s.v).max())
    return np.array(out), s.v.copy(), dict(report=s.report(), speed=float(max(speed, default=0)))


def closed(run, target, body, rows, below):
    """Leads the last frames to where the next clip takes over; the way there turns with the trunk, below the belt with the hips."""
    n = min(CLOSE, len(run) - 1)
    t = smoothstep(0, 1, np.arange(1, n + 1) / n)
    way = target - run[-1]
    for part, here in (("Chest", ~below), ("Hips", below)):
        turn = rows[-n:, body.i[part], :, :3]
        run[-n:, here] += np.einsum("f,fij,kj,nk->fni", t, turn, turn[-1], way[here]).astype(run.dtype)
    return run


def met(run, target, body, rows, outfit):
    """For a clip that ends far from where the next one takes over: played back from there, the clothes meet the clip on its last frames."""
    back = lived(outfit, body, rows[::-1][:CLOSE + 1], target)[0][::-1]
    t = smoothstep(0, 1, np.arange(MEET + 1) / MEET)[:, None, None]
    run[-MEET - 1:] = (1 - t) * run[-MEET - 1:] + t * back[-MEET - 1:]
    return run


def cleared(run, outfit, body, rows):
    """Lets the led frames of a clip give way to the body again; the last one stays as the next clip wants it."""
    s = Wearing(outfit, body)
    s.gravity, s.steps = 0.0, STEPS
    n = min(CLOSE, len(run) - 1)
    for k in range(len(run) - n, len(run) - 1):
        s.x, s.v[:], s.lent[:] = run[k].astype(float), 0, 0
        for _ in range(2):
            s.along(np.repeat(rows[k:k + 1], 5, 0))
            s.v[:] = 0
        run[k] += (s.x - run[k]) * min(1.0, (len(run) - 1 - k) / 3)
    return run


def settle(job):
    """One clip on the way to the stances it leads to."""
    clip, path, folder, x = job
    outfit, body = Outfit(), Body(path)
    rows = body.clip(clip)
    if body.loops(clip):
        run, v, _ = lived(outfit, body, np.concatenate([rows[:-1], rows[:-1], rows]), x)
        n = len(rows) - 1
        ring = closed(run[2 * n:].copy(), run[2 * n], body, rows, outfit.below)
        np.save(folder / f"{clip}.npy", ring)
        return clip, ring[0]
    run, v, _ = lived(outfit, body, np.concatenate([rows, np.repeat(rows[-1:], REST, 0)]), x)
    return clip, run[-1]


def led_by(name):
    """The part a part hangs from."""
    if name == "Hips":
        return None
    kind, _, rest = name.partition(".")
    side = name[-2:]
    chain = {"Forearm": "UpperArm", "Hand": "Forearm", "Shin": "Thigh", "Instep": "Shin", "UpperArm": "Chest", "Thigh": "Hips"}
    if kind in chain:
        return chain[kind] + (side if kind not in ("UpperArm", "Thigh") else "")
    if kind == "Finger":
        digit, joint, _ = rest.split(".")
        return f"Finger.{digit}.{int(joint) - 1}{side}" if joint != "1" else f"Hand{side}"
    if kind.startswith("Pointer"):
        return "Hand.L"
    return {"Caudal": "Hips", "Dorsal": "Hips", "Cervical": "Chest", "Chest": "Hips"}[kind]


def passage(names, a, b, t):
    """Places on the way from one stance to another: every part turns around the joint it hangs from."""
    from scipy.spatial.transform import Rotation
    square = lambda m: np.concatenate([m, [[0, 0, 0, 1.0]]])
    index, done = {n: i for i, n in enumerate(names)}, {}

    def place(n):
        if n in done:
            return done[n]
        up = led_by(n)
        p, q = square(a[index[n]]), square(b[index[n]])
        if up:
            above = place(up)
            p, q = np.linalg.inv(square(a[index[up]])) @ p, np.linalg.inv(square(b[index[up]])) @ q
        r = Rotation.from_matrix([p[:3, :3], q[:3, :3]])
        spin = (r[0].inv() * r[1]).as_rotvec()
        joint = np.linalg.lstsq(np.concatenate([np.eye(3) - p[:3, :3], np.eye(3) - q[:3, :3]]), np.r_[p[:3, 3], q[:3, 3]], rcond=0.02)[0]
        off = [m[:3, 3] - joint + m[:3, :3] @ joint for m in (p, q)]
        out = np.tile(np.eye(4), (len(t), 1, 1))
        for k, s in enumerate(t):
            turn = p[:3, :3] @ Rotation.from_rotvec(spin * s).as_matrix()
            out[k, :3, :3], out[k, :3, 3] = turn, joint - turn @ joint + off[0] + s * (off[1] - off[0])
        done[n] = above @ out if up else out
        return done[n]
    return np.stack([place(n)[:, :3] for n in names], 1)


def glide(job):
    """To a stance that no clip ends in: a short smooth change from the most alike stance, then rest."""
    number, path, folder, x, a, b = job
    body, way = Body(path), int(16 + 14 * np.abs(a - b).max())
    rows = np.concatenate([passage(body.names, a, b, smoothstep(0, 1, np.arange(way + 1) / way)), np.repeat(b[None], REST, 0)])
    run, _, _ = lived(Outfit(), body, rows, x)
    return number, run[-1]


def record(job):
    clip, path, folder, x, target = job
    outfit, body = Outfit(), Body(path)
    began = time.time()
    run, _, seen = lived(outfit, body, body.clip(clip), x)
    if np.median(np.linalg.norm(target - run[-1], axis=1)) > FAR:
        run = met(run, target, body, body.clip(clip), outfit)
    else:
        run = closed(run, target, body, body.clip(clip), outfit.below)
    np.save(folder / f"{clip}.npy", cleared(run, outfit, body, body.clip(clip)))
    return clip, len(run), time.time() - began, seen


def everything(path, folder, only=()):
    from concurrent.futures import ProcessPoolExecutor
    body = Body(path)
    ways, seen = stances(body)
    store = folder / "stances.npz"
    known = {0: np.load(folder / "dressed.npz")["relaxed"]}
    done = {c for c in body.clips if body.loops(c) and (folder / f"{c}.npy").exists()}
    if done:
        known |= {int(k): v for k, v in np.load(store).items()}
    ring, ends = {}, {b for _, b in ways.values()} | {0}
    parts = [body.i[n] for n in ("Hips", "Chest", "Hand.R", "Hand.L", "Thigh.R", "Thigh.L")]
    near = {i: min(ends, key=lambda j: np.abs(seen[i][parts] - seen[j][parts]).max()) for i in range(len(seen)) if i not in ends}
    for c in body.clips:
        if body.loops(c):
            ring.setdefault(ways[c][0], c)
    print(len(seen), "stances", flush=True)
    with ProcessPoolExecutor(4) as pool:
        while len(known) < len(seen) or set(ring.values()) - done:
            work, aims = [], set()
            for i, c in ring.items():
                if i in known and c not in done:
                    work.append((c, i, pool.submit(settle, (c, path, folder, known[i]))))
                    aims.add(i)
            for i, j in near.items():
                if j in known and i not in known and not (j in ring and ring[j] not in done):
                    work.append((None, i, pool.submit(glide, (i, path, folder, known[j], seen[j], seen[i]))))
            for c, (a, b) in ways.items():
                if a in known and b not in known and b not in aims:
                    aims.add(b)
                    work.append((c, b, pool.submit(settle, (c, path, folder, known[a]))))
            if not work:
                far = lambda i, j: np.abs(seen[i][parts] - seen[j][parts]).max()
                i, j = min(((i, j) for i in range(len(seen)) if i not in known for j in known), key=lambda q: far(*q))
                work.append((None, i, pool.submit(glide, (i, path, folder, known[j], seen[j], seen[i]))))
            for c, i, job in work:
                known[i] = job.result()[1]
                if ring.get(i) == c:
                    done.add(c)
                print("reached", i, "by", c or "a glide", flush=True)
            np.savez(store, **{str(k): v for k, v in known.items()})
        rest = [c for c in body.clips if c not in ring.values()]
        for clip, n, took, seen in pool.map(record, [(c, path, folder, known[ways[c][0]], known[ways[c][1]]) for c in rest]):
            print(f"{clip:18s}{n:4d} frames {took:5.0f}s", seen, flush=True)


if __name__ == "__main__":
    path, folder = sys.argv[1], pathlib.Path(sys.argv[2])
    folder.mkdir(exist_ok=True)
    began = time.time()
    if sys.argv[3] == "dress":
        outfit = Outfit()
        print(len(outfit.points), "points", len(outfit.edges), "edges", len(outfit.quads), "hinges", f"{time.time() - began:.1f}s", flush=True)
        dress(outfit, Body(path), folder)
    elif sys.argv[3] == "clips":
        everything(path, folder)
    print(f"{time.time() - began:.1f}s")
