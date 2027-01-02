"""Velo acts: the clips that carry him from one stance to the next.

A clip is a row of keys (second, stance, way of getting there). The controls run through the keys without stopping at each of them;
the head sets out first, the hips next, hands and tail last, each on its own spring, so that weight and overlap come from one rule.
Hands travel around the trunk on arcs, feet lift when they change place and mark where they land, tail, neck and cords swing after.
Stances with a `place` for a hand are seen from the trunk, so a hand follows when he leans.
"""
import math
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from scipy.interpolate import PchipInterpolator
import pointer
import poses
import telling
from plan import unit
from poses import IN_POUCH, RELAXED, wand
from telling import FPS, ease, merged

SIDE = {"R": 1, "L": -1}
# hinge and lower rim of the glasses in the resting head; where the tossed slab is when the pointer meets it
CORNER = (-0.506, 0.603, 7.552), (-0.470, 0.513, 7.147)
SLAB_AT = (-2.30, 0.0, 5.62)
STRIKE_WAY = (-0.75, 0.65, -0.05)
# how much later than the hips a part sets out, and the spring that carries it: speed, damping
LATE = {"Head": -0.10, "Neck": -0.06, "Body": 0.03, "HandLead": 0.07, "ElbowLead": 0.05, **{f"Tail.{k}": 0.04 + 0.05 * k for k in range(1, 6)}}
SPRING = {"Hips": (15, 0.86), "Body": (15, 0.76), "Neck": (15, 0.74), "Head": (15, 0.70), "HandLead": (18, 0.76), "ElbowLead": (14, 0.80), "Root": (12, 0.80), **{f"Tail.{k}": (11 - k, 0.55) for k in range(1, 6)}}
FINGERS_LATE, SETTLING, STEP, GRASP = 0.05, 0.40, 0.42, 0.45
TRUNK_AXIS = {"R": Vector((0.45, 0.30, 4.9)), "L": Vector((0.45, -0.30, 4.9))}
SHAPED = {"gather": ((0.6, 0.22),), "burst": ((0.35, 0.68),)}
SLABS, FIRST_SLAB, SLAB_EVERY = 5, 0.5, 0.58
CARRY_LOOP = 2 / 0.55
LANDINGS = [FIRST_SLAB + SLAB_EVERY * i for i in range(SLABS)]
BUILT = 3.8
STILL = Vector((0, 0, 0)), Quaternion(), {}
THREE = ("I", "II", "III")


def family(name):
    return name if name.startswith("Tail") else name.split(".")[0]


def beside_pouch(side, out=0.80, ahead=0.26, up=0.36):
    """The hand just out of the pouch, clear of the cloth."""
    at, way, palm = IN_POUCH[side]
    return dict(place=((at[0] - ahead, at[1] + SIDE[side] * out, at[2] + up), way, palm))


def both(at, way, palm, **more):
    return {f"HandLead.{s}": dict(ik=1, place=((at[0], k * at[1], at[2]), (way[0], k * way[1], way[2]), (palm[0], k * palm[1], palm[2])), **more) for s, k in SIDE.items()}


def nudged(pose, change):
    """A pose with some controls moved on from where they are; `place` shifts the hand, other values are added."""
    out = {k: dict(v) for k, v in pose.items()}
    for bone, more in change.items():
        spec = out.setdefault(bone, {})
        for what, by in more.items():
            if what == "place":
                at, way, palm = spec["place"]
                spec["place"] = tuple(np.add(at, by)), way, palm
            elif what in ("move", "turn"):
                spec[what] = tuple(np.add(spec.get(what, (0, 0, 0)), by))
            else:
                spec[what] = spec.get(what, 0) + by
    return out


def sprung(goal, speed, damping):
    """A row of values carried by a spring towards a moving goal, starting at rest on it."""
    fine, x, v = 8, goal[0].copy(), np.zeros_like(goal[0])
    out, dt = [x.copy()], 1 / (FPS * 8)
    for a, b in zip(goal, goal[1:]):
        for j in range(1, fine + 1):
            v += (speed**2 * (a + (b - a) * j / fine - x) - 2 * damping * speed * v) * dt
            x = x + v * dt
        out.append(x.copy())
    return np.array(out)


class Acting:
    def __init__(self, rig):
        self.rig, self.told = rig, telling.Clips(rig)
        s = lambda pose: poses.resolved(rig, pose)
        self.pose = dict(poses.POSES)
        self.pose["explaining"] = nudged(poses.EXPLAINING, {"Head": dict(gape=-16)})
        self.hold = None
        self.pose["touch"] = self.at_glasses(poses.TOUCHING)
        self.hold = self.on_skull(self.pose["touch"])
        self.pose["touch_near"] = self.at_glasses(poses.TOUCHING, 0.24)
        self.pose["resolve"] = self.at_glasses(poses.RESOLVING)
        self.pose["resolve_near"] = self.at_glasses(poses.RESOLVING, 0.24)
        self.stance = {n: s(p) for n, p in self.pose.items()}

    def on_skull(self, pose):
        """Direction and palm of the right hand as the head sees them."""
        poses.apply(self.rig, poses.resolved(self.rig, pose))
        b = self.rig.pose.bones
        seen = (b["Skull"].matrix @ b["Skull"].bone.matrix_local.inverted()).to_3x3().inverted() @ b["Hand.R"].matrix.to_3x3()
        return seen.col[1].copy(), seen.col[2].copy()

    def at_glasses(self, pose, away=0.0, side="R"):
        """Takes the glasses at a corner: the first finger on the hinge, the thumb under the rim, wherever the head is."""
        rig, name = self.rig, f"HandLead.{side}"
        lead, mirror = dict(pose[name]), Vector((1, SIDE[side], 1))
        b = rig.pose.bones
        for turn in range(9):
            poses.apply(rig, poses.resolved(rig, merged(pose, {name: lead})))
            skull = b["Skull"].matrix @ b["Skull"].bone.matrix_local.inverted()
            if turn == 0 and self.hold:
                seen = (b["Body"].matrix @ b["Body"].bone.matrix_local.inverted()).to_3x3().inverted() @ skull.to_3x3()
                lead["place"] = lead["place"][0], *(tuple(seen @ (v * mirror)) for v in self.hold)
                continue
            out = skull.to_3x3() @ (Vector((0.35, 1.0, -0.15)).normalized() * mirror) * away
            top, below = (skull @ (Vector(at) * mirror) + out for at in CORNER)
            finger, thumb = b[f"Finger.I.3.{side}"].tail, b[f"Finger.T.3.{side}"].tail
            trunk = (b["Body"].matrix @ b["Body"].bone.matrix_local.inverted()).to_3x3().inverted()
            wrist = b[f"Hand.{side}"].head
            spin = (thumb - finger).rotation_difference(below - top)
            miss = top - (wrist + spin @ (finger - wrist))
            at, way, palm = lead["place"]
            here = trunk @ spin.to_matrix() @ trunk.inverted()
            lead["place"] = tuple(Vector(at) + trunk @ miss), tuple(here @ Vector(way)), tuple(here @ Vector(palm))
        return merged(pose, {name: lead})

    def struck(self, pose, tip, way, extend):
        """The stance with the light of the pointer at a place in the room."""
        rig = self.rig
        poses.apply(rig, poses.resolved(rig, pose))
        b = rig.pose.bones["Body"]
        back = (b.matrix @ b.bone.matrix_local.inverted()).inverted()
        way = Vector(unit(way))
        at, along, palm = wand((0, 0, 0), way, poses.PALM_OVER)["place"]
        wrist = Vector(tip) - (pointer.TOP + 0.012 + pointer.TRAVEL * len(pointer.SECTIONS) * extend) * way - pointer.PALM_AT[1] * Vector(along) - pointer.PALM_AT[2] * Vector(palm)
        turn = back.to_3x3()
        return merged(pose, {"HandLead.L": dict(place=(tuple(back @ wrist), tuple(turn @ Vector(along)), tuple(turn @ Vector(palm)))), "Pointer": dict(extend=extend)})

    def of(self, name, change=None):
        """A stance by name, or with a few controls changed from it."""
        if change is None:
            return self.stance[name]
        return {**self.stance[name], **{k: v for k, v in poses.resolved(self.rig, change).items() if k in change}}

    def on(self, name, change):
        """A stance by name with some controls moved on."""
        return poses.resolved(self.rig, nudged(self.pose[name], change))

    def row(self, keys, seconds=None):
        """All frames of a row of keys, and the seconds at which a foot lands."""
        seconds = seconds or keys[-1][0]
        full = [keys[0]]
        for a, b in zip(keys, keys[1:]):
            full += [(a[0] + (b[0] - a[0]) * u, poses.blend(a[1], b[1], k), "") for u, k in SHAPED.get(b[2], ())] + [b]
        at = np.arange(round(seconds * FPS) + 1) / FPS
        at[-1] = seconds
        times, end = np.array([k[0] for k in full]), full[-1][0]
        steps, walked = self.steps(keys, at)
        rows = {}
        for n in {n for _, state, _ in keys for n in state} - set(walked):
            specs = [state.get(n, STILL) for _, state, _ in full]
            props = sorted({p for _, _, ps in specs for p in ps})
            held = lambda ps, p: ps.get(p, next((x[2][p] for x in specs if p in x[2]), 0.0) if p == "ik" else 0.0)
            fam, hand = family(n), n.startswith("HandLead")
            turns = [np.array(q) for _, q, _ in specs]
            for i in range(1, len(turns)):
                turns[i] = -turns[i] if turns[i] @ turns[i - 1] < 0 else turns[i]
            moves = np.array([self.around(n, m) if hand else (*m, 0.0) for m, _, _ in specs])
            values = np.concatenate([moves, turns, np.array([[held(ps, p) for p in props] for _, _, ps in specs]).reshape(len(specs), -1)], 1)
            curve = PchipInterpolator(times, values)
            spring = SPRING.get(fam)
            lead = (2 * spring[1] / spring[0] if spring else 0) - LATE.get(fam, 0)
            goal = curve(np.clip(at + lead, 0, end))
            if hand and props:
                goal[:, 8:] = curve(np.clip(at + lead - FINGERS_LATE, 0, end))[:, 8:]
            if spring:
                gone = np.array([ease((end - t) / SETTLING) for t in at])[:, None]
                goal = goal + (sprung(goal, *spring) - goal) * gone
            rows[n] = [(self.back(n, g[:4]) if hand else Vector(g[:3]), Quaternion(g[4:8]).normalized(), self.clean(n, dict(zip(props, map(float, g[8:]))))) for g in goal]
        for n in walked:
            rows[n] = walked[n]
        return [{n: r[i] for n, r in rows.items()} for i in range(len(at))], steps

    def clean(self, name, props):
        if name == "Root":
            return {k: min(1.0, max(0.0, v)) for k, v in props.items()}
        return {k: max(0.0, v) if k in ("gape", "ik", "pinch", "extend", "light") or k.startswith("grip") else v for k, v in props.items()}

    def around(self, name, move):
        """Place of a hand as direction and distance from the axis of the trunk."""
        rest = self.rig.data.bones[name]
        p = rest.head_local + rest.matrix_local.to_3x3() @ move - TRUNK_AXIS[name[-1]]
        return (*p.normalized(), p.length)

    def back(self, name, g):
        rest = self.rig.data.bones[name]
        p = TRUNK_AXIS[name[-1]] + Vector(g[:3]).normalized() * float(g[3])
        return rest.matrix_local.to_3x3().inverted() @ (p - rest.head_local)

    def steps(self, keys, at):
        """Feet stand until they are moved: one at a time, off the floor, down with the weight."""
        marks, rows = {}, {}
        far = lambda a, b, n: (b.get(n, STILL)[0] - a.get(n, STILL)[0]).length > 0.05
        spans = {}
        for (t0, a, _), (t1, b, _) in zip(keys, keys[1:]):
            moved = [s for s in ("L", "R") if far(a, b, f"Foot.{s}")]
            moved = sorted(moved, key=lambda s: (b.get("Hips", STILL)[0] - a.get("Hips", STILL)[0]) @ self.rig.data.bones["Hips"].matrix_local.to_3x3().inverted() @ Vector((0, SIDE[s], 0)) < 0)
            long = min(STEP, (t1 - t0) / max(1, len(moved)))
            for i, s in enumerate(moved):
                until = t1 - (len(moved) - 1 - i) * long
                spans.setdefault(s, []).append((until - long, until, a, b))
                marks.setdefault(f"step_{s.lower()}", []).append(round(until, 3))
        for s in "LR":
            names = [n for n in (f"Foot.{s}", f"Heel.{s}", f"KneeLead.{s}") if any(n in k[1] for k in keys)]
            for n in names:
                out = []
                for t in at:
                    i = next((i for i in range(1, len(keys)) if t < keys[i][0]), len(keys) - 1)
                    (t0, a, _), (t1, b, _) = keys[i - 1], keys[i]
                    span = next((x for x in spans.get(s, ()) if x[2] is a and x[3] is b), None)
                    u = (t - span[0]) / (span[1] - span[0]) if span else (t - t0) / (t1 - t0)
                    u = min(1, max(0, u))
                    (ma, qa, pa), (mb, qb, pb) = a.get(n, STILL), b.get(n, STILL)
                    k = ease(u)
                    move, turn = ma.lerp(mb, k), qa.slerp(qb, k)
                    if span and n.startswith("Foot"):
                        high = min(0.36, 0.17 + 0.22 * (mb - ma).length)
                        move = move + self.up(n) * high * math.sin(math.pi * u ** 0.85)
                        turn = turn @ Quaternion((1, 0, 0), math.radians(-12 * math.sin(math.pi * u) ** 2))
                    out.append((move, turn, {p: pa.get(p, 0) * (1 - k) + pb.get(p, 0) * k for p in {*pa, *pb}}))
                rows[n] = out
        return marks, rows

    def up(self, bone):
        return self.rig.data.bones[bone].matrix_local.to_3x3().inverted() @ Vector((0, 0, 1))

    def placed(self, state, *chain):
        """World matrix of the last bone of a chain of controls, from the root down."""
        out, above = Matrix(), Matrix()
        for n in chain:
            rest = self.rig.data.bones[n].matrix_local
            move, turn, _ = state.get(n, STILL)
            out, above = out @ above.inverted() @ rest @ Matrix.LocRotScale(move, turn, None), rest
        return out

    def in_reach(self, state):
        """Lowers the hips just as far as the longer leg needs to keep its foot."""
        bones, state = self.rig.data.bones, dict(state)
        down = bones["Hips"].matrix_local.to_3x3().inverted() @ Vector((0, 0, -1))
        long = (bones["Thigh.R"].length + bones["Shin.R"].length) * 0.997
        for _ in range(3):
            need = 0.0
            for d in SIDE:
                ankle = self.placed(state, f"Foot.{d}", f"Heel.{d}", f"HeelTip.{d}").translation
                hip = (self.placed(state, "Hips") @ bones["Hips"].matrix_local.inverted() @ bones[f"Thigh.{d}"].matrix_local).translation
                over = (hip - ankle).length - long
                need = max(need, over / max(0.4, (hip - ankle).normalized().z))
            if need <= 0:
                break
            move, turn, props = state["Hips"]
            state["Hips"] = move + down * need, turn, props
        return state

    def after(self, frames, loop=False):
        """Lets tail, neck and cords swing after the trunk."""
        last = len(frames) - 1
        angle = lambda s, n: np.array(s[n][1].to_euler("XYZ")) if n in s else np.zeros(3)
        trunk = np.array([angle(s, "Hips") for s in frames])
        chest = np.array([angle(s, "Hips") + angle(s, "Body") for s in frames])
        place = np.array([self.rig.data.bones["Hips"].matrix_local.to_3x3() @ s["Hips"][0] if "Hips" in s else (0, 0, 0) for s in frames], float)
        push = np.gradient(np.gradient(place, axis=0), axis=0) * FPS**2 if len(frames) > 2 else place * 0
        side, lift = trunk[:, 1] * 1.3 - place[:, 1] * 0.55 + chest[:, 1] * 0.25, trunk[:, 0] * 0.8 + place[:, 2] * 0.40 + chest[:, 0] * 0.2
        pitch = chest[:, 0] + 0.010 * push[:, 0]
        fade = np.ones(len(frames)) if loop else np.array([ease((last - f) / 10) for f in range(last + 1)])
        swings = {f"Tail.{k}": (follow(lift, w, 0.32, loop), follow(side, w, 0.32, loop), g) for k, (w, g) in enumerate(((10, 0.30), (8.4, 0.45), (7.2, 0.62), (6.2, 0.80), (5.4, 1.0)), 1)}
        cords = follow(pitch, 11, 0.16, loop)
        nod = follow(chest[:, 0], 13, 0.45, loop)
        out = []
        for f, s in enumerate(frames):
            s = dict(s)
            for n, (x, z, g) in swings.items():
                s[n] = turned(s.get(n), -g * fade[f] * x[f], g * fade[f] * z[f])
            for d in SIDE:
                s[f"Drawstring.{d}"] = turned(s.get(f"Drawstring.{d}"), 1.4 * fade[f] * cords[f], 0)
            s["Neck"] = turned(s.get("Neck"), 0.5 * fade[f] * nod[f], 0)
            out.append(self.in_reach(s))
        return out

    def carrying(self, f, load, sway=0.0):
        """Standing under `load` slabs (may be a fraction): the more there is, the deeper and further back."""
        k = load / SLABS
        w = 2 * math.pi * f / FPS
        a, b, c = math.sin(0.55 * w), math.sin(1.1 * w + 0.7), math.sin(0.55 * 13 * w) * sway * k
        full = poses.CARRYING_ALL
        mix = lambda a, b, *more: tuple(x + (y - x) * k + z for x, y, z in zip(a, b, more or (0, 0, 0)))
        pose = merged(full, {
            "Hips": dict(move=mix((-0.10, 0, -0.16), full["Hips"]["move"], 0.03 * sway * b, -0.12 * sway * a, 0), turn=mix((1, 0, 0), full["Hips"]["turn"], 0, 2 * sway * a, 3 * sway * a)),
            "Body": dict(turn=mix((2, 0, 0), full["Body"]["turn"], 1.5 * sway * b, 4 * sway * a, -4 * sway * a + 0.35 * c)),
            "Neck": dict(turn=mix((-2, 0, 0), full["Neck"]["turn"])),
            "Head": dict(turn=mix((2, 0, 0), full["Head"]["turn"], 0.5 * c, 5 * sway * a, 8 * sway * a), gape=3 + 9 * k),
        })
        return nudged(pose, {f"HandLead.{d}": dict(place=(0, 0, 0.012 * c)) for d in SIDE})


def turned(spec, x, z):
    move, turn, props = spec or STILL
    e = turn.to_euler("XYZ")
    e.x, e.z = e.x + x, e.z + z
    return move, e.to_quaternion(), props


def follow(goal, speed, damping, loop):
    """How far something on a spring is behind its goal, frame by frame."""
    rows = np.concatenate([goal[:-1]] * 4 + [goal[-1:]]) if loop else goal
    return (sprung(np.asarray(rows, float)[:, None], speed, damping)[:, 0] - rows)[-len(goal):]


def shaken(t, hits, depth, speed=17.0, damping=5.5):
    """What a row of blows leaves at time t: a dip that swings out."""
    return sum(depth * math.exp(-damping * (t - h)) * math.sin(speed * (t - h)) for h in hits if t > h)


def breath(t, every):
    return (1 - math.cos(2 * math.pi * t / every)) / 2


def extended(t, first, every):
    """How much of three sections is out; they snap out one after the other."""
    return sum(ease((t - first - i * every) / 0.10) for i in range(3)) / 3


def made(rig):
    """name -> (states of all frames, where the pointer is, whether it loops, marks in seconds)."""
    a = Acting(rig)
    s, of, on = a.stance, a.of, a.on
    r = lambda pose: poses.resolved(rig, pose)
    out = {}

    def add(name, frames, where, loop=False, **marks):
        states = a.after(frames, loop)
        out[name] = states[:-1] + [states[0] if loop else states[-1]], where, loop, {k: v for k, v in marks.items() if v is not None}

    def played(name, keys, where, loop=False, breathe=0.0, also=None, **marks):
        frames, steps = a.row(keys)
        for side, at in steps.items():
            marks |= {side if i == 0 else f"{side}_{i + 1}": t for i, t in enumerate(at)}
        end = keys[-1][0]
        if breathe:
            every = end / max(1, round(end / 3.0))
            for f, state in enumerate(frames):
                k = breath(f / FPS, every)
                state["Body"] = turned(state.get("Body"), math.radians(1.1 * breathe * k), 0)
                state["Head"] = turned(state.get("Head"), math.radians(-0.9 * breathe * breath(max(0, f / FPS - 0.12) if f < len(frames) - 1 else 0, every)), 0)
        if also:
            frames = [also(f / FPS, state) for f, state in enumerate(frames)]
        add(name, frames, where, loop, **marks)

    def living(name, stance, where, changes, seconds, **more):
        """A loop that never rests in one place for long: every change is moved on from the stance."""
        played(name, [(0, s[stance], ""), *[(t, on(stance, c), "") for t, c in changes], (seconds, s[stance], "")], where, loop=True, breathe=1.0, **more)

    def hand(side, *by):
        return {f"HandLead.{side}": dict(place=by)}

    weight = lambda y, tilt, turn=0: {"Hips": dict(move=(0, y, -0.02), turn=(0, turn, tilt))}
    living("idle", "relaxed", "pocket", [
        (1.3, weight(0.05, -1.5) | {"Head": dict(turn=(-1, -3, 7)), "Tail.4": dict(turn=(0, 0, 8)), "Tail.5": dict(turn=(4, 0, 12))}),
        (2.3, weight(0.12, -3, 2) | {"Head": dict(turn=(-2, -9, 26)), "Neck": dict(turn=(0, 5, 0)), "Body": dict(turn=(0, 2, 3)), "Tail.3": dict(turn=(0, 0, 5)), "Tail.5": dict(turn=(-8, 0, -6))}),
        (3.4, weight(0.12, -3, 2) | {"Head": dict(turn=(-1, -10, 24)), "Neck": dict(turn=(0, 5, 0)), "Body": dict(turn=(1, 2, 3)), "Tail.4": dict(turn=(0, 0, -8)), "Tail.5": dict(turn=(6, 0, -14))}),
        (4.6, weight(0.02, 0) | {"Head": dict(turn=(4, 5, -4)), "Tail.4": dict(turn=(4, 0, 4)), "Tail.5": dict(turn=(0, 0, 10))}),
    ], 6.0)
    for side, k in (("l", 1), ("r", -1)):
        look = {"Head": dict(turn=(0, -5 * k, (34 if k > 0 else -26))), "Neck": dict(turn=(-1, 7 * k, 0)), "Body": dict(turn=(0, 4 * k, 0)), "Hips": dict(turn=(0, 2 * k, 0))}
        played(f"look_{side}", [(0, s["relaxed"], ""), (0.42, on("relaxed", look), ""), (1.15, on("relaxed", nudged(look, {"Head": dict(turn=(-2, -2 * k, 3 * k))})), ""), (1.6, s["relaxed"], "")], "pocket", there=0.4, back=1.2)

    def swung(first, every, turn_from, turn_to, back=None, rest=0.0):
        """Lays the pointer into the hand while the arm does its work; `back` runs it in reverse from that second."""
        def also(t, state):
            t = t if back is None else back - t
            return telling.swung(state, min(1, max(0, (t - turn_from) / (turn_to - turn_from))), 0.75 * extended(t, first, every), ease((t + rest) / GRASP))
        return also

    clear, up = r(telling.drawn_out()), r(telling.raised())
    keys = [(0, s["relaxed"], ""), (0.30, on("relaxed", {"Head": dict(turn=(-8, -4, 10)), "Body": dict(turn=(-2, 2, -2)), **hand("L", 0.02, 0.02, -0.05)}), ""), (0.62, clear, ""), (1.05, up, "burst"), (1.45, on("holding", {"Hips": dict(move=(0, -0.05, 0.03)), "Body": dict(turn=(2, 2, 0)), **hand("L", -0.05, -0.08, 0.10)}), ""), (1.95, s["holding"], "")]
    played("pointer_retrieve", keys, "hand", also=swung(1.02, 0.13, 0.52, 1.02, rest=-0.17), out=0.6, **{f"extend_{i + 1}": round(1.12 + 0.13 * i, 2) for i in range(3)}, ready=1.55)
    keys = [(0, s["holding"], ""), (0.38, on("holding", {**hand("L", -0.02, 0.05, -0.12), "Head": dict(turn=(-10, 3, 4))}), ""), (0.80, up, ""), (1.18, clear, ""), (1.55, on("relaxed", {"Head": dict(turn=(-5, -3, 6))}), ""), (1.8, s["relaxed"], "")]
    played("pointer_store", keys, "hand", also=swung(0.92, 0.10, 0.52, 0.94, back=1.62, rest=0.18), shut=0.72, pocket=1.45)
    living("pointer_hold", "holding", "hand", [
        (1.2, weight(-0.04, 1) | hand("L", 0, 0.02, 0.05) | {"Head": dict(turn=(1, 2, -8)), "Tail.5": dict(turn=(4, 0, 10))}),
        (2.4, weight(-0.09, 2, 1) | hand("L", -0.04, -0.03, 0.02) | {"Head": dict(turn=(-1, 6, -14)), "Neck": dict(turn=(0, -3, 0)), "Tail.4": dict(turn=(0, 0, -6)), "Tail.5": dict(turn=(-4, 0, -10))}),
        (3.4, weight(-0.03, 0) | hand("L", 0, 0.01, -0.03) | {"Head": dict(turn=(2, -2, 3)), "Tail.5": dict(turn=(4, 0, 4))}),
    ], 4.5)
    pointing = on("pointing", {**hand("L", 0.10, 0.10, 0.10), "Body": dict(turn=(2, -4, 0))})
    played("pointer_point", [(0, s["holding"], ""), (0.22, on("holding", {**hand("L", 0.10, 0.06, 0.12), "Body": dict(turn=(2, -7, 1)), "Hips": dict(move=(0.03, 0.06, -0.03)), "Head": dict(turn=(0, 0, 10))}), ""), (0.62, s["pointing"], "burst"), (0.86, pointing, ""), (1.05, s["pointing"], "")], "hand", there=0.6)
    add("pointer_draw", [a.told.drawing(f) for f in range(telling.DRAW + 1)], "hand")
    played("pointer_lower", [(0, s["pointing"], ""), (0.95, s["holding"], "")], "hand")

    def building(f):
        t = f / FPS
        load = sum(ease((t - h) / 0.20) for h in LANDINGS)
        tired = ease((t - LANDINGS[-1]) / 0.8)
        pose = a.carrying(f - BUILT * FPS, load, 0.25 * ease((t - 1.3) / 1.5) + 0.75 * tired)
        dip = shaken(t, LANDINGS, 0.19)
        peek = math.sin(math.pi * min(1, max(0, (t - LANDINGS[2] + 0.1) / 0.85))) ** 2
        askew = shaken(t, LANDINGS[1::2], 1.0, 9.0, 3.2) - shaken(t, LANDINGS[2::2], 1.0, 9.0, 3.2)
        pose = nudged(pose, {
            "Hips": dict(move=(0, 0.05 * askew, -dip), turn=(0, 0, 1.6 * askew)),
            "Body": dict(turn=(-16 * dip, 0, -3.4 * askew)),
            "Head": dict(turn=(-34 * shaken(t - 0.05, LANDINGS, 0.19), -10 * peek, -34 * peek), gape=60 * max(0, dip)),
        })
        pose["Head"]["gape"] = max(0, pose["Head"]["gape"])
        state = lowered(r(pose), rig, 0.55 * shaken(t + 0.02, LANDINGS, 0.19))
        lifted = [feet[0][min(f, len(feet[0]) - 1)][n] for n in FEET]
        return state | dict(zip(FEET, lifted))

    FEET = ("Foot.L", "Foot.R", "Heel.L", "Heel.R", "KneeLead.L", "KneeLead.R")
    standing = {n: s["relaxed"].get(n, STILL) for n in FEET}
    narrow, wide = {n: r(poses.OPEN).get(n, STILL) for n in FEET}, {n: r(poses.CARRYING).get(n, STILL) for n in FEET}
    half = wide | {n: narrow[n] for n in ("Foot.R", "Heel.R", "KneeLead.R")}
    hips = {"Hips": STILL}
    feet = a.row([(0, narrow | hips, ""), (LANDINGS[1] - 0.05, narrow | hips, ""), (LANDINGS[1] + 0.38, half | hips, ""), (LANDINGS[3] - 0.05, half | hips, ""), (LANDINGS[3] + 0.38, wide | hips, ""), (BUILT, wide | hips, "")])
    add("carry_build", [building(f) for f in range(round(BUILT * FPS) + 1)], "pocket", **{f"land_{i}": round(t, 2) for i, t in enumerate(LANDINGS, 1)}, **{k: v[0] for k, v in feet[1].items()})
    add("carry", [r(a.carrying(f, SLABS, 1.0)) for f in range(round(CARRY_LOOP * FPS) + 1)], "pocket", loop=True)
    base = a.carrying(0, SLABS, 1.0)
    under = r(base)
    more = lambda change: r(nudged(base, change))
    aside = dict(move=(-0.10, -0.62, 0))
    played("carry_totter", [
        (0, under, ""),
        (0.24, more({"Hips": dict(move=(0, 0.08, 0.02)), "Body": dict(turn=(0, 0, -4)), "Head": dict(turn=(6, 0, 26))}), ""),
        (0.55, more({"Hips": dict(move=(0.02, 0.02, 0.10), turn=(0, 0, -4)), "Body": dict(turn=(-4, 3, 17)), "Head": dict(turn=(12, -8, 40), gape=8), **hand("L", 0, -0.05, -0.32), **hand("R", 0, -0.10, 0.30)}), ""),
        (0.98, more({"Hips": dict(move=(0.04, -0.52, -0.26), turn=(0, 0, 6)), "Body": dict(turn=(2, 2, -9)), "Head": dict(turn=(8, 6, 34), gape=6), "Foot.L": aside, **hand("L", 0, -0.05, 0.12), **hand("R", 0, 0.05, -0.16)}), "burst"),
        (1.28, more({"Hips": dict(move=(0.02, -0.38, -0.12), turn=(0, 0, 2)), "Body": dict(turn=(0, 0, 4)), "Head": dict(turn=(4, 0, 12)), "Foot.L": aside, **hand("L", 0, 0, -0.06), **hand("R", 0, 0, 0.06)}), ""),
        (1.80, under, "")], "pocket", tip=0.40, catch=0.98)
    flung = r(merged(poses.QUESTIONING, both((-0.80, 1.75, 6.30), (-0.20, 0.45, 0.85), (-0.55, -0.45, 0.35), curl_I=-8, curl_II=-10, curl_III=-10, curl_T=-6, spread_T=10), {
        "Hips": dict(move=(0.10, 0, 0.02), turn=(6, 0, 0)), "Body": dict(turn=(12, 0, 0)), "Neck": dict(turn=(-6, 0, 0)), "Head": dict(turn=(16, 0, 6), gape=22), "Root": dict(Question=1)}))
    flung |= {n: under.get(n, STILL) for n in FEET}
    sagging = r(merged(poses.QUESTIONING, poses.TAIL_DROPPED, both((-0.95, 1.45, 4.55), (-0.55, 0.60, -0.45), (-0.45, -0.25, 0.80), curl_I=10, curl_II=14, curl_III=18), {
        "Hips": dict(move=(-0.04, 0.02, -0.36), turn=(-5, 0, -2)), "Body": dict(turn=(-13, 0, 2)), "Neck": dict(turn=(-2, 0, 0)), "Head": dict(turn=(-6, 4, 8), gape=6)}))
    played("carry_drop", [(0, under, ""), (0.12, more({"Hips": dict(move=(0, 0, -0.06))}), ""), (0.38, flung, "burst"), (0.86, sagging, ""), (1.4, s["question"], "")], "pocket", release=0.16, caught=0.86)
    living("question", "question", "pocket", [
        (1.0, {**hand("R", 0, 0.02, 0.07), **hand("L", 0, 0, 0.03), "Head": dict(turn=(1, -6, -6)), "Tail.5": dict(turn=(6, 0, 8))}),
        (2.2, weight(-0.07, 2) | {**hand("R", 0, -0.02, -0.03), **hand("L", 0, -0.02, 0.08), "Head": dict(turn=(-1, -20, -20)), "Body": dict(turn=(0, 0, -5)), "Tail.4": dict(turn=(0, 0, 8))}),
        (3.1, weight(-0.05, 1) | {**hand("L", 0, 0, 0.02), "Head": dict(turn=(0, -8, -8)), "Tail.5": dict(turn=(-4, 0, -6))}),
    ], 4.0)

    leaving = {side: of("relaxed", {f"HandLead.{side}": {**RELAXED[f"HandLead.{side}"], **beside_pouch(side)}}) for side in SIDE}
    limp = both((-0.62, 1.55, 4.35), (-0.30, 0.45, -0.85), (0.30, -0.85, -0.35), curl_I=16, curl_II=20, curl_III=26, curl_T=8)
    folded = of("relaxed", {f"HandLead.{d}": {**RELAXED[f"HandLead.{d}"], **beside_pouch(d)} for d in SIDE})
    played("skeptic", [
        (0, s["question"], ""),
        (0.40, on("question", {"Head": dict(turn=(-24, -14, 12)), "Neck": dict(turn=(-6, 0, 0)), "Body": dict(turn=(-9, 0, 0)), **hand("R", 0, -0.2, -0.35), **hand("L", 0, 0.2, -0.35)}), ""),
        (0.85, r(merged(poses.QUESTIONING, limp, {"Head": dict(turn=(-20, 10, -6), gape=0), "Body": dict(turn=(-6, 2, 0)), "Hips": dict(move=(0.02, 0.06, -0.12), turn=(-2, 0, -3))})), ""),
        (1.25, {**folded, "Head": r({"Head": dict(turn=(2, 17, 2), gape=0)})["Head"]}, ""),
        (1.62, on("relaxed", {"Head": dict(turn=(2, 12, 24), gape=0), "Body": dict(turn=(3, 0, 0))}), ""),
        (1.90, on("relaxed", {"Head": dict(turn=(3, 14, 22), gape=0), "Body": dict(turn=(3, 0, 0))}), ""),
        (2.2, s["relaxed"], "")], "pocket", load=0.4, us=1.55)

    risen = r({"HandLead.R": {**poses.TOUCHING["HandLead.R"], "place": ((-1.05, 1.55, 5.85), (-0.30, 0.10, 0.95), (-0.45, -0.88, -0.05))}})["HandLead.R"]
    left_out = beside_pouch("L")
    half_way = of("touch_near", {"HandLead.L": {**poses.TOUCHING["HandLead.L"], **left_out}})
    lowering = leaving["R"]
    played("rethink", [(0, s["question"], ""), (0.52, half_way, ""), (0.86, s["touch"], ""), (1.05, r(a.at_glasses(merged(poses.TOUCHING, {"Head": dict(turn=(-1, 4, -10), gape=0)}))), ""), (1.6, s["touch"], ""), (2.36, s["touch"], ""), (2.52, s["touch_near"], ""), (2.78, {**poses.blend(s["touch_near"], lowering, 0.5), **{n: s["touch"].get(n, STILL) for n in FEET}, "HandLead.R": risen}, ""), (3.14, lowering, ""), (3.6, s["relaxed"], "")], "pocket", touch=0.88, lift=2.38)
    pondering = lambda by: on("ponder", by)
    played("contemplate", [
        (0, s["relaxed"], ""), (0.34, leaving["R"], ""), (0.80, pondering({}), ""), (1.35, pondering({"Head": dict(turn=(5, 10, 8)), "Tail.5": dict(turn=(0, 0, 14))}), ""),
        (1.95, pondering({"Head": dict(turn=(8, 14, -12)), "HandLead.R": dict(curl_I=16), "Tail.5": dict(turn=(6, 0, -10)), "Hips": dict(move=(0, -0.05, 0), turn=(0, 0, 2))}), ""),
        (2.45, pondering({"Head": dict(turn=(14, 2, 14), gape=3), "HandLead.R": dict(curl_I=-4)}), ""), (3.0, leaving["R"], ""), (3.5, s["relaxed"], "")], "pocket", idea=2.3)
    crouched = on("curious", {"Hips": dict(move=(0, 0, -0.16)), "Head": dict(turn=(-6, -6, 0))})
    played("discover", [
        (0, s["relaxed"], ""), (0.24, crouched, ""), (0.40, {**crouched, **{n: folded[n] for n in ("HandLead.R", "HandLead.L")}}, ""), (0.68, s["discover"], "burst"), (0.88, on("discover", {"Head": dict(turn=(-4, 5, 5), gape=-8), **hand("R", 0, 0.05, -0.06), **hand("L", 0, -0.05, -0.10)}), ""),
        (1.10, on("discover", {"Head": dict(turn=(-2, 10, -6), gape=-18), **hand("R", 0, 0, 0.02), **hand("L", 0, 0, -0.03)}), ""), (1.42, folded, ""), (1.8, s["relaxed"], "")], "pocket", see=0.24, open=0.68)
    played("satisfied", [
        (0, s["relaxed"], ""), (0.40, on("relaxed", {"Head": dict(turn=(-7, 0, 6)), "Body": dict(turn=(-3, 0, 1))}), ""), (0.85, s["satisfied"], ""), (1.12, on("satisfied", {"Head": dict(turn=(-7, 2, 3))}), ""),
        (1.38, on("satisfied", {"Head": dict(turn=(1, 0, 0))}), ""), (1.9, on("satisfied", {"Head": dict(turn=(-3, 0, 8)), "Hips": dict(move=(0, 0.10, 0), turn=(0, 0, -3))}), ""), (2.4, s["relaxed"], "")], "pocket", nod=1.12)

    ready = of("holding", {"HandLead.R": {**RELAXED["HandLead.R"], **beside_pouch("R")}, "Hips": dict(move=(0.10, 0.14, -0.28), turn=(0, -10, -3)), "Body": dict(turn=(5, -3, 3))})
    played("draw_lunge", [(0, s["holding"], ""), (0.34, ready, ""), (0.86, s["lunge"], "burst"), (1.25, s["lunge"], "")], "hand", step=0.86)
    living("lunge_hold", "lunge", "hand", [
        (1.0, {"Hips": dict(move=(-0.02, -0.02, -0.03)), "Head": dict(turn=(0, 3, 4)), **hand("L", -0.02, 0, 0.02), "Tail.4": dict(turn=(0, 0, 6)), "Tail.5": dict(turn=(4, 0, 10))}),
        (2.1, {"Hips": dict(move=(0.03, 0.02, 0.03)), "Head": dict(turn=(1, -4, -10)), **hand("R", 0.03, 0.03, 0.05), "Tail.4": dict(turn=(-4, 0, -6)), "Tail.5": dict(turn=(-6, 0, -10))}),
    ], 3.2)
    played("lunge_out", [(0, s["lunge"], ""), (0.22, on("lunge", {"Root": dict(Lunge=-0.5, Hold=0.5), "Hips": dict(move=(0.04, 0.02, -0.07)), "Body": dict(turn=(-3, 0, 0))}), ""), (0.72, ready, ""), (1.2, s["holding"], "")], "hand")

    middle = r(merged(poses.CONDUCTING_TO, {"Hips": dict(move=(-0.06, -0.02, -0.26), turn=(-1, 1, 0)), "Body": dict(turn=(-2, -2, -2)), "Head": dict(turn=(6, 2, 16), gape=3), "HandLead.L": wand((-1.75, -1.30, 5.36), (-0.95, -0.20, 0.26), (0.32, 0.15, 0.93))}))
    played("conduct", [(0, s["holding"], ""), (0.42, on("conduct_from", {"Head": dict(turn=(0, 0, -6))}), ""), (0.58, s["conduct_from"], ""), (0.88, middle, ""), (1.18, s["conduct_to"], ""), (1.36, on("conduct_to", {**hand("L", 0.04, -0.03, 0.08)}), ""), (1.8, s["holding"], "")], "hand", start=0.58, end=1.2)

    out_of_pouch = of("holding", {"HandLead.R": {**RELAXED["HandLead.R"], **beside_pouch("R")}})
    cocked = r(merged(poses.PRESSING, {"Hips": dict(move=(0.06, 0.10, -0.24), turn=(2, 4, -2)), "Body": dict(turn=(2, -6, 0)), "Head": dict(turn=(2, -3, 30), gape=0), "HandLead.R": {**poses.PRESSING["HandLead.R"], "place": ((-0.95, 1.10, 5.35), (-0.90, 0.10, 0.30), (-0.25, -0.10, -0.95))}}))
    pressed = on("press", {**hand("R", 0.16, 0.02, 0.0), "Hips": dict(move=(0.04, 0.05, 0))})
    played("press", [(0, s["holding"], ""), (0.26, out_of_pouch, ""), (0.52, cocked, ""), (0.72, s["press"], "gather"), (0.80, s["press"], ""), (0.94, pressed, ""), (1.16, out_of_pouch, ""), (1.4, s["holding"], "")], "hand", contact=0.74)

    beckon = on("call", {"HandLead.R": dict(curl_I=26, curl_II=30, curl_III=30)})
    took = on("call", {**hand("R", 0.10, 0.04, -0.24), "Hips": dict(move=(0.04, 0.05, -0.08)), "Body": dict(turn=(0, 0, -3)), "Head": dict(turn=(-8, 0, 0))})
    played("call_in", [(0, s["holding"], ""), (0.24, out_of_pouch, ""), (0.55, s["call"], ""), (0.72, beckon, ""), (0.90, s["call"], ""), (1.02, s["call"], ""), (1.16, took, "burst"), (1.6, s["inspect"], "")], "hand", open=0.58, catch=1.05)
    near = of("inspect", {"HandLead.R": {**poses.INSPECTING["HandLead.R"], "place": raised(poses.INSPECTING, "R", -0.12)}, "Head": dict(turn=(2, 0, 4), gape=0)})
    closer = of("inspect", {"Head": dict(turn=(-17, 9, -20), gape=0), "HandLead.R": {**poses.INSPECTING["HandLead.R"], "place": raised(poses.INSPECTING, "R", 0.07)}})
    played("inspect_in", [(0, s["holding"], ""), (0.26, out_of_pouch, ""), (0.78, near, ""), (1.12, closer, ""), (1.5, s["inspect"], "")], "hand", open=0.9)
    living("inspect", "inspect", "hand", [
        (0.9, {**hand("R", 0.03, 0, 0.07), "Head": dict(turn=(-5, 8, 4)), "Tail.5": dict(turn=(4, 0, 10))}),
        (1.9, {**hand("R", -0.02, 0.03, 0.03), "Head": dict(turn=(-3, -12, -4)), "Body": dict(turn=(-2, -2, 0)), "Tail.4": dict(turn=(0, 0, 8)), "HandLead.R": dict(place=(-0.02, 0.03, 0.03), curl_II=5, curl_III=6)}),
        (2.9, {**hand("R", 0, 0, 0.05), "Head": dict(turn=(-1, 2, 6)), "Tail.5": dict(turn=(-4, 0, -8))}),
    ], 3.6)
    played("inspect_out", [(0, s["inspect"], ""), (0.42, out_of_pouch, ""), (1.0, s["holding"], "")], "hand")

    aim = on("inspect", {"Head": dict(turn=(10, 0, 46)), "Neck": dict(turn=(4, 6, 0)), "Body": dict(turn=(4, 2, 0))})
    hung = on("load", {"Hips": dict(move=(0.04, 0.03, -0.05)), "Body": dict(turn=(1, -3, 0)), **hand("R", 0.05, 0.03, -0.03)})
    at_pouch = of("holding", {"HandLead.R": {**RELAXED["HandLead.R"], **beside_pouch("R", 0.80, 0.42, 0.50)}})
    lower = of("holding", {"HandLead.R": {**RELAXED["HandLead.R"], **beside_pouch("R", 0.66, 0.30, 0.50)}})
    before_pouch = of("holding", {"HandLead.R": {**RELAXED["HandLead.R"], **beside_pouch("R", 0.35, 0.95)}})
    played("throw", [(0, s["inspect"], ""), (0.30, aim, ""), (0.66, s["load"], ""), (0.78, hung, ""), (0.98, s["throw"], "gather"), (1.16, s["follow"], "burst"), (1.34, on("follow", {"Hips": dict(move=(0.03, 0.05, 0.04)), "Head": dict(turn=(2, 0, 6))}), ""), (1.56, before_pouch, ""), (1.78, at_pouch, ""), (1.94, lower, ""), (2.5, s["holding"], "")], "hand", load=0.72, release=0.98, settle=1.34)

    tossing = of("holding", {"HandLead.R": {**poses.WINDING_UP["HandLead.R"], "place": raised(poses.WINDING_UP, "R", -0.65)}, "HandLead.L": poses.wand((-1.30, -1.35, 5.30), (-0.20, 0.10, 0.95), poses.HOLDING_PALM), "Body": dict(turn=(1, 0, 1))})
    hit = r(a.struck(poses.STRIKING, SLAB_AT, STRIKE_WAY, 0.5))
    after_hit = of("flick", {"Head": dict(turn=(4, -4, 22), gape=6), "HandLead.L": {**poses.FLICKING["HandLead.L"], **wand((-1.12, -2.16, 5.40), (-0.42, -0.88, -0.10), poses.PALM_OVER)}})
    played("flick", [(0, s["holding"], ""), (0.24, out_of_pouch, ""), (0.42, tossing, ""), (0.60, s["windup"], "burst"), (0.65, s["windup"], ""), (0.83, hit, "gather"), (1.03, after_hit, "burst"), (1.37, s["flick"], ""), (1.67, s["flick"], "")], "hand", strike=0.83)
    played("flick_back", [(0, s["flick"], ""), (0.45, out_of_pouch, ""), (1.0, s["holding"], "")], "hand")

    offered = of("present", {"HandLead.L": {**poses.PRESENTING["HandLead.L"], **left_out}})
    played("present_in", [(0, s["relaxed"], ""), (0.30, offered, ""), (0.74, s["present"], "burst"), (1.0, s["present"], "")], "pocket")
    living("present", "present", "pocket", [
        (1.1, {**hand("L", 0, -0.02, 0.06), "Head": dict(turn=(0, 3, 8)), "Tail.5": dict(turn=(4, 0, 10))}),
        (2.3, weight(-0.05, 2) | {**hand("L", 0, 0, -0.03), "Head": dict(turn=(-1, 4, -22)), "Neck": dict(turn=(0, -5, 0)), "Tail.4": dict(turn=(0, 0, -7))}),
        (3.2, {"Head": dict(turn=(0, 2, -14)), "Neck": dict(turn=(0, -3, 0)), "Tail.5": dict(turn=(-4, 0, -6))}),
    ], 4.0)
    played("present_out", [(0, s["present"], ""), (0.40, offered, ""), (1.0, s["relaxed"], "")], "pocket")

    explain = lambda t, by: (t, on("explaining", by), "")
    said = [
        explain(0, {}), explain(0.45, {**hand("R", -0.06, 0.02, 0.12), "Head": dict(turn=(4, -3, 0), gape=4)}), explain(0.85, {**hand("R", -0.10, 0.10, -0.12), "Head": dict(turn=(-6, 2, -4), gape=2), "Body": dict(turn=(-3, 0, 0))}),
        explain(1.5, {**hand("R", 0.02, 0.12, 0.02), "Head": dict(turn=(-2, 7, -14)), "HandLead.R": dict(place=(0.02, 0.12, 0.02), curl_I=8, curl_II=10, curl_III=8)}),
        explain(2.0, {**hand("R", -0.14, -0.10, 0.22), "Head": dict(turn=(5, -4, 2), gape=6), "Body": dict(turn=(2, 3, 2)), "Hips": dict(move=(0, -0.06, 0), turn=(0, 0, 2))}),
        explain(2.45, {**hand("R", -0.16, 0.08, -0.10), "Head": dict(turn=(-7, 2, -2)), "Hips": dict(move=(0, -0.06, -0.04))}), explain(3.2, {"Head": dict(turn=(0, 6, 4))}), explain(4.0, {})]
    played("explain_open_palm", said, "pocket", loop=True, breathe=0.6)
    out["walk"] = [r(poses.walking(f / telling.STEP_TIME)) for f in range(telling.STEP_TIME + 1)], "pocket", True, dict(step_l=0.0, step_r=round(telling.STEP_TIME / 2 / FPS, 3))

    lifted = on("balance", {**hand("R", 0.06, 0.05, -0.55), "HandLead.R": dict(place=(0.06, 0.05, -0.55), curl_II=-46, curl_III=-50, curl_T=-26), "Head": dict(turn=(-14, 0, 2)), "Hips": dict(move=(0, 0.02, -0.08))})
    tossed = on("balance", {**hand("R", 0, 0, 0.20), "HandLead.R": dict(place=(0, 0, 0.20), curl_II=-40, curl_III=-44, curl_T=-22), "Head": dict(turn=(10, -4, 2)), "Hips": dict(move=(0, 0, 0.05))})
    waiting = on("balance", {**hand("R", -0.02, 0, 0.10), "Head": dict(turn=(6, 0, 0))})
    landed = on("balance", {**hand("R", 0, 0.02, -0.20), "Hips": dict(move=(0, 0.03, -0.12)), "Body": dict(turn=(-3, 0, 0)), "Head": dict(turn=(-7, 3, 0)), "Tail.3": dict(turn=(-8, 0, -8)), "Tail.5": dict(turn=(-12, 0, -14))})
    played("balance_in", [(0, s["relaxed"], ""), (0.30, leaving["R"], ""), (0.62, lifted, ""), (0.84, tossed, "burst"), (1.12, waiting, ""), (1.34, on("balance", hand("R", 0, 0, 0.05)), ""), (1.52, landed, "burst"), (2.0, s["balance"], "")], "pocket", toss=0.82, land=1.36)
    wobble = lambda x, y, z, tail, head: {**hand("R", x, y, z), "Hips": dict(move=(x * 0.5, -y * 0.6, -abs(y) * 0.3), turn=(0, 0, -20 * y)), "Body": dict(turn=(0, 0, 26 * y)), "Head": dict(turn=(-10 * x, 30 * y, 12 * y + head)), "Tail.2": dict(turn=(0, 0, tail * 0.4)), "Tail.3": dict(turn=(2, 0, tail * 0.7)), "Tail.4": dict(turn=(-3, 0, tail)), "Tail.5": dict(turn=(0, 0, tail * 1.2))}
    living("balance", "balance", "pocket", [(0.45, wobble(0.02, 0.05, 0.01, -7, 0)), (0.80, wobble(-0.03, -0.04, 0.0, 9, 0)), (1.25, wobble(0.0, 0.015, 0.02, -3, 0)), (1.9, wobble(0.01, 0.0, 0.02, 2, 20)), (2.45, wobble(0.03, -0.09, -0.02, 15, 8)), (2.75, wobble(-0.02, 0.07, 0.01, -13, 0)), (3.1, wobble(0.0, -0.03, 0.0, 6, 0))], 4.0, slip=2.45)
    free = {"HandLead.L": dict(ik=1, place=mirrored(poses.TOUCHING["HandLead.R"]["place"]), pinch=0.7, curl_I=0, curl_II=26, curl_III=34, curl_T=0, spread_T=0), "ElbowLead.L": dict(move=(-0.3, -0.9, -1.2)), "Body": dict(turn=(2, -5, -6)), "Neck": dict(turn=(-3, -3, 0)), "Head": dict(turn=(4, 2, -10), gape=2)}
    at_left = merged(poses.BALANCING, free)
    touching, beside = r(a.at_glasses(at_left, 0.0, "L")), r(a.at_glasses(at_left, 0.26, "L"))
    left_free = of("balance", {"HandLead.L": {**RELAXED["HandLead.L"], **left_out}})
    left_up = {**poses.blend(beside, left_free, 0.5), "HandLead.L": r({"HandLead.L": dict(ik=1, place=((-1.05, -1.55, 5.75), (-0.30, -0.10, 0.95), (-0.45, 0.88, -0.05)), pinch=0.4, curl_II=20, curl_III=26)})["HandLead.L"]}
    pushed = r(a.at_glasses(merged(at_left, {"Head": dict(turn=(8, 1, -7), gape=3)}), 0.0, "L"))
    played("balance_nudge", [(0, s["balance"], ""), (0.22, left_free, ""), (0.42, left_up, ""), (0.62, beside, ""), (0.76, touching, ""), (0.92, pushed, ""), (1.04, beside, ""), (1.18, left_up, ""), (1.36, left_free, ""), (1.6, s["balance"], "")], "pocket", touch=0.78)
    tucking = on("balance", {**hand("R", 0.05, 0.05, -0.50), "HandLead.R": dict(place=(0.05, 0.05, -0.50), curl_II=-46, curl_III=-50, curl_T=-26), "Head": dict(turn=(-10, 0, 6))})
    played("balance_out", [(0, s["balance"], ""), (0.20, on("balance", {**hand("R", 0, 0, 0.14), "Head": dict(turn=(5, 0, 0))}), ""), (0.50, tucking, ""), (0.82, leaving["R"], ""), (1.3, s["relaxed"], "")], "pocket", release=0.2, take=0.46)

    feet_of = {n: (s["resolve"] if n.endswith("L") else s["relaxed"])[n] for n in ("Foot.L", "KneeLead.L", "Foot.R", "Heel.R", "KneeLead.R")}
    rising = {**poses.blend(leaving["R"], s["resolve_near"], 0.5), **feet_of, "HandLead.R": risen}
    settled = r(a.at_glasses(merged(poses.RESOLVING, {"Head": dict(turn=(-2, 5, 0), gape=0)})))
    played("resolve_in", [(0, s["relaxed"], ""), (0.38, leaving["R"], ""), (0.70, rising, ""), (1.06, s["resolve_near"], ""), (1.34, s["resolve"], ""), (1.62, settled, ""), (2.1, s["resolve"], ""), (2.5, s["resolve"], "")], "pocket", crossed=1.06, touch=1.36)
    turned_head = lambda x, y, z: r(a.at_glasses(nudged(poses.RESOLVING, {"Head": dict(turn=(x, y, z)), "Tail.5": dict(turn=(4, 0, z))})))
    played("resolve", [(0, s["resolve"], ""), (1.2, turned_head(1, 2, 3), ""), (2.4, turned_head(-1, -2, -3), ""), (3.6, s["resolve"], "")], "pocket", loop=True)
    return out


def mirrored(place):
    return tuple((x, -y, z) for x, y, z in place)


def raised(pose, side, z):
    at, way, palm = pose[f"HandLead.{side}"]["place"]
    return (at[0], at[1], at[2] + z), way, palm


def lowered(state, rig, much):
    """Both hands give way under a blow."""
    out = dict(state)
    for d in SIDE:
        n = f"HandLead.{d}"
        move, turn, props = state[n]
        out[n] = move + rig.data.bones[n].matrix_local.to_3x3().inverted() @ Vector((0, 0, -much)), turn, props
    return out


def load_frame(rig):
    """Middle of the underside of whatever lies on both palms, in the pose of the moment: x to his right, z up."""
    b = rig.pose.bones
    r, l = (b[f"Hand.{d}"].matrix @ Vector((0, 0.40, 0.16)) for d in ("R", "L"))
    trunk = b["Chest"].matrix @ b["Chest"].bone.matrix_local.inverted()
    across = (r - l).normalized()
    up = trunk.to_3x3() @ Vector((0, 0, 1))
    up = (up * 0.35 + Vector((0, 0, 1)) * 0.65)
    up = (up - across * up.dot(across)).normalized()
    front = up.cross(across)
    out = Matrix((across, front, up)).transposed().to_4x4()
    out.translation = (r + l) / 2 + front * poses.LOAD_AHEAD
    return out


def story(rig, clips=None):
    """(frame, state) of the demonstration of the pointer, and for every part its first frame."""
    clips = clips or made(rig)
    parts = (("stored", "idle", 24), ("retrieve", "pointer_retrieve", 0), ("hold", "pointer_hold", 0), ("point", "pointer_point", 14), ("draw", "pointer_draw", 10), ("lower", "pointer_lower", 0), ("store", "pointer_store", 0), ("stored again", "idle", 24))
    rows, marks, frame = [], [], 1
    for name, clip, extra in parts:
        states = clips[clip][0]
        marks.append((name, frame))
        states = [states[0]] * extra if clip == "idle" else states[:-1] + [states[-1]] * extra
        for state in states:
            rows.append((frame, state))
            frame += 1
    return rows, marks
