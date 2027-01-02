"""The thing Velo draws, lifts, explains and throws: lines, knots and panes for every moment of the acts `show` and `leap`."""

import math
import bpy, numpy as np
from mathutils import Vector
import performing, telling, poses
from telling import ease

UPW = np.array([0, 0, 1.0])
ACROSS = telling.ACROSS
OUT = np.cross(ACROSS, UPW)
OUT = OUT / np.linalg.norm(OUT)
if OUT[1] < 0:
    OUT = -OUT
Q = performing.SQUARE
rng = np.random.default_rng(7)
CORN = np.array([(x, y, z) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)], float)
EDGES = [(i, j) for i in range(8) for j in range(i + 1, 8) if np.abs(CORN[i] - CORN[j]).sum() == 2]
INNER = np.array([(0, 0, 0), (0.45, 0.3, 0.35), (-0.4, 0.35, -0.3), (0.3, -0.45, -0.35), (-0.35, -0.3, 0.45)])
WEB = [(0, 1), (0, 2), (0, 3), (0, 4), (1, 2), (3, 4)]
NET = np.array(
    [
        (0, 0, 0),
        (-0.2, -0.75, 0.55),
        (0.3, -0.8, -0.5),
        (-0.1, -1.5, 0.1),
        (0.35, -1.45, 1.0),
        (-0.3, -0.5, 1.25),
        (0.1, -2.1, -0.45),
        (-0.25, -2.2, 0.75),
        (0.2, -0.55, -1.25),
        (-0.2, -1.4, -1.1),
        (0.3, -1.2, 1.75),
        (-0.1, -2.8, 0.2),
        (0.25, -0.05, 0.95),
    ]
)
LINKS = [(0, 1), (0, 2), (1, 3), (2, 3), (1, 4), (1, 5), (3, 6), (3, 7), (2, 8), (2, 9), (4, 10), (5, 10), (6, 11), (7, 11), (0, 12), (12, 5), (8, 9), (4, 7), (6, 9)]


def turn(a, b):
    ca, sa, cb, sb = math.cos(a), math.sin(a), math.cos(b), math.sin(b)
    return np.array([[ca, -sa, 0], [sa, ca, 0], [0, 0, 1]]) @ np.array([[1, 0, 0], [0, cb, -sb], [0, sb, cb]])


class Hologram:
    def __init__(self, rig, scene, acts):
        self.rig, self.scene = rig, scene
        self.objs = {}
        b = rig.pose.bones

        def at(act, t, f):
            s = acts[act]
            poses.apply(rig, s[min(len(s) - 1, round(t * 60))])
            return f()

        self.palm = lambda: np.array(b["Hand.R"].matrix @ Vector((0, 0.40, 0.16)))
        self.tap = at("leap", performing.TAP_AT, self.tip)
        self.reach = at("leap", 4.05, self.tip)
        self.tap = self.tap * 0.35 + self.reach * 0.65
        self.facing = lambda: np.array(b["Hand.R"].matrix.to_3x3() @ Vector((0, 0, 1)))
        self.let = at("leap", 1.30, lambda: self.palm() + 0.58 * self.facing())
        self.sweep = at("show", 10.5, self.tip)

    def tip(self):
        b = self.rig.pose.bones["PointerTip"] if "PointerTip" in self.rig.pose.bones else None
        if b:
            return np.array(b.matrix.translation)
        o = next(o for o in bpy.data.objects if o.name.startswith("PointerTip"))
        return np.array(o.matrix_world.translation)

    def cube(self, c, size, depth, spin, tilt, opened, light, basis=None):
        R = turn(spin, tilt) if basis is None else basis
        P = c + (CORN * size * [1, 1, 1] * np.array([depth, 1, 1])) @ R.T
        lines = [(P[i], P[j], 0.9 * light) for i, j in EDGES]
        knots = [(p, 0.030 * (size / 0.5) ** 0.5, light) for p in P]
        panes = []
        for ax in range(3):
            for s in (-1, 1):
                ids = [i for i in range(8) if CORN[i, ax] == s]
                ids = [ids[0], ids[1], ids[3], ids[2]]
                off = R @ (np.eye(3)[ax] * s * size * 0.55 * opened)
                panes.append(([P[i] + off for i in ids], 0.5 * light))
        if opened > 0:
            I = c + (INNER * size * 1.25 * ease(opened)) @ R.T
            lines += [(I[i], I[j], light * opened) for i, j in WEB]
            knots += [(p, 0.045 * opened * (size / 0.4), 1.5 * light) for p in I]
        return lines, knots, panes

    def parts(self, act, t):
        """Everything that glows at a moment; the rig already stands in its pose."""
        if act == "show":
            a, b = performing.DRAWN
            if t < a:
                return None
            if t < b + 0.05:
                s = performing.stroke_share(t)
                n = max(2, int(s * 80))
                P = [performing.corner(x) for x in np.linspace(0, s, n)]
                return [(p, q, 1.1) for p, q in zip(P, P[1:])], [(performing.corner(k / 4), 0.030, 1.2) for k in range(5) if k / 4 <= s], []
            grow = ease((t - b - 0.1) / 0.75)
            fly = ease((t - 10.45) / 1.35)
            basis0 = np.stack([OUT, ACROSS, UPW], 1)
            start = telling.PANE + OUT * Q * grow
            size = Q + (0.43 - Q) * fly
            spin = 1.3 * max(0, t - 10.3) ** 1.0
            hold = self.palm() + UPW * (0.78 + 0.05 * math.sin(t * 2.1))
            mid = np.array([-3.5, -1.6, 5.9])
            c = (1 - fly) ** 2 * start + 2 * fly * (1 - fly) * mid + fly**2 * hold
            R = turn(spin * ease((t - 10.3) / 1) * 0.8, 0.35 * fly) @ basis0
            opened = ease((t - 13.2) / 0.7) * (1 - ease((t - 15.5) / 0.7))
            return self.cube(c, size, max(0.02, grow), 0, 0, opened, 1 + 0.35 * opened + 0.5 * math.exp(-(((t - b - 0.5) / 0.3) ** 2)), R)
        if act == "leap":
            basis0 = np.stack([OUT, ACROSS, UPW], 1)
            spin = 1.3 * (16.5 - 10.3) * 0.8 + 1.04 * t
            if t < 1.30:
                over = ease((t - 1.05) / 0.17)
                side = UPW * (1 - over) + self.facing() * over
                side /= np.linalg.norm(side)
                return self.cube(self.palm() + side * (0.78 - 0.20 * ease(t / 0.9) + 0.05 * math.sin((t + 16.5) * 2.1) * (1 - ease(t))), 0.43, 1, 0, 0, 0, 1, turn(spin, 0.35) @ basis0)
            k = min(1, (t - 1.30) / 0.52)
            e = 1 - (1 - k) ** 3
            c = self.let * (1 - e) + self.tap * e + UPW * 0.45 * math.sin(math.pi * e)
            if t < 2.2:
                sh = ease((t - 1.9) / 0.3)
                return self.cube(c, 0.43 * (1 - sh) + 0.10 * sh, 1, 0, 0, 0, 1 + sh, turn(spin + 9 * (t - 1.3), 0.35 + 4 * (t - 1.3)) @ basis0)
            out = ease((t - 2.2) / 0.8) * (1 - ease((t - 5.75) / 0.6))
            if out <= 0.01:
                return None
            pulse = lambda d: 2.2 * math.exp(-(((t - performing.TAP_AT - 0.02 - 0.22 * d) / 0.16) ** 2)) if t > performing.TAP_AT - 0.3 else 0
            lit = lambda d: 0.55 + 0.75 * ease((t - performing.TAP_AT - 0.22 * d) / 0.25)
            sway = turn(0.10 * math.sin(t * 0.9), 0)
            N = self.tap + (NET * out) @ sway.T
            D = np.linalg.norm(NET, axis=1)
            knots = [(p, (0.05 + 0.02 * (i % 3 == 0)) * (1 + 0.4 * pulse(d)) * out, lit(d) + pulse(d)) for i, (p, d) in enumerate(zip(N, D))]
            return [(N[i], N[j], 0.8 * lit((D[i] + D[j]) / 2) + 0.6 * pulse((D[i] + D[j]) / 2)) for i, j in LINKS], knots, []
        return None

    def material(self, kind, level):
        name = f"Glow.{kind}.{level}"
        m = bpy.data.materials.get(name)
        if m:
            return m
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        t = m.node_tree
        t.nodes.clear()
        e, o = t.nodes.new("ShaderNodeEmission"), t.nodes.new("ShaderNodeOutputMaterial")
        e.inputs[0].default_value = (0.05, 0.62, 1, 1)
        v = level / 4
        if kind == "pane":
            e.inputs[1].default_value = 0.9 * v
            c, a = t.nodes.new("ShaderNodeBsdfTransparent"), t.nodes.new("ShaderNodeMixShader")
            a.inputs[0].default_value = 0.10
            t.links.new(c.outputs[0], a.inputs[1])
            t.links.new(e.outputs[0], a.inputs[2])
            t.links.new(a.outputs[0], o.inputs[0])
        else:
            e.inputs[1].default_value = (3.2 if kind == "line" else 5.0) * v
            t.links.new(e.outputs[0], o.inputs[0])
        m.cycles.emission_sampling = "NONE"
        return m

    def show(self, act, t):
        for o in self.objs.values():
            me = o.data
            bpy.data.objects.remove(o)
            bpy.data.meshes.remove(me)
        self.objs = {}
        p = self.parts(act, t)
        self.points = []
        if not p:
            return
        lines, knots, panes = p
        V, F, M = [], [], []
        mats = []

        def slot(kind, light):
            m = self.material(kind, max(1, min(14, round(light * 4))))
            if m not in mats:
                mats.append(m)
            return mats.index(m)

        def add(v, f, k):
            n = sum(map(len, V))
            V.append(np.array(v))
            F.extend([tuple(i + n for i in q) for q in f])
            M.extend([k] * len(f))

        for p0, p1, l in lines:
            d = p1 - p0
            L = np.linalg.norm(d)
            if L < 1e-5:
                continue
            d /= L
            u = np.cross(d, [0.3, 0.5, 0.81])
            u /= np.linalg.norm(u)
            w = np.cross(d, u)
            r = 0.011
            ring = [r * (math.cos(a) * u + math.sin(a) * w) for a in np.arange(6) * math.pi / 3]
            add([p0 + x for x in ring] + [p1 + x for x in ring], [(i, (i + 1) % 6, 6 + (i + 1) % 6, 6 + i) for i in range(6)], slot("line", l))
        import bmesh

        for c, r, l in knots:
            if r < 0.002:
                continue
            bm = bmesh.new()
            bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r)
            bm.verts.ensure_lookup_table()
            add([np.array(v.co) + c for v in bm.verts], [tuple(v.index for v in f.verts) for f in bm.faces], slot("knot", l))
            bm.free()
        for q, l in panes:
            add(q, [(0, 1, 2, 3)], slot("pane", l))
        me = bpy.data.meshes.new("Hologram")
        me.from_pydata(np.concatenate(V).tolist(), [], F)
        [me.materials.append(m) for m in mats]
        me.polygons.foreach_set("material_index", np.array(M, "i"))
        me.update()
        o = bpy.data.objects.new("Hologram", me)
        self.scene.collection.objects.link(o)
        o.visible_diffuse = o.visible_shadow = False
        self.objs["h"] = o
        self.points = np.concatenate(V)
