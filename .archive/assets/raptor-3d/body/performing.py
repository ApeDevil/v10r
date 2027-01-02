"""Velo performs: seven long acts for the review film, from the first turn to the signature pose: performing.py <rigged.blend> <inner.npz> <acts folder> [act ...].

Each act is one unbroken row of keys with breath, small unrest and speech on top, so that the camera may cut inside it while body and cloth go on.
Acts are made at 60 pictures a second, for the film and for slow motion alike.
"""
import math
import pathlib
import sys
import bpy
import numpy as np
from mathutils import Quaternion, Vector

sys.path[:0] = [str(pathlib.Path(__file__).parents[1])]
import telling  # noqa: E402

telling.FPS = 60
import acting  # noqa: E402
import poses  # noqa: E402
from acting import STILL, beside_pouch, both, nudged, turned  # noqa: E402
from poses import RELAXED, wand  # noqa: E402
from telling import ease, merged  # noqa: E402

FPS = 60
STRIDE_WAY = poses.STRIDE / poses.STAND
CYCLE, STEPS_BEFORE_STOP, WAY_IN = 1.18, 4, 0.0
SQUARE, DRAWN = 0.50, (7.35, 9.55)
TAP_AT = 3.72
GESTURE = dict(curl_I=-4, curl_II=2, curl_III=10, curl_T=-4, spread_I=8, spread_III=-6, spread_T=8)


def window(t, a, b, soft=0.25):
    """1 between two moments, with soft ends before and after."""
    return ease((t - a + soft) / soft) * ease((b + soft - t) / soft)


def unrest(t, seed):
    """Small wandering that never repeats within a film, between -1 and 1."""
    return sum(math.sin(t * w + seed * p) * k for w, p, k in ((0.83, 1.7, 0.5), (1.37, 3.1, 0.3), (2.29, 5.3, 0.2)))


def corner(s):
    """A place on the square he draws, for s from 0 to 1, starting at its upper right corner."""
    spots = np.array([(-1, 1), (-1, -1), (1, -1), (1, 1), (-1, 1)], float) * SQUARE
    x = [np.interp(s * 4, range(5), spots[:, i]) for i in (0, 1)]
    return telling.PANE + x[0] * telling.ACROSS + x[1] * telling.UP


def stroke_share(t):
    """How much of the square is drawn: every side sets out and arrives on its own."""
    u = 4 * min(1, max(0, (t - DRAWN[0]) / (DRAWN[1] - DRAWN[0])))
    k = min(3, int(u))
    return (k + 0.35 * (u - k) + 0.65 * ease(u - k)) / 4


class Performance:
    def __init__(self, rig):
        self.rig = rig
        self.a = acting.Acting(rig)
        self.s, self.of, self.on = self.a.stance, self.a.of, self.a.on
        self.r = lambda pose: poses.resolved(rig, pose)

    def act(self, keys, speech=(), touch=None, calm=(), also=None, loud=12):
        """All states of an act. `speech` are spans in which the jaw talks, `calm` spans in which head and hand keep still."""
        frames, _ = self.a.row(keys)
        _end, out = keys[-1][0], []
        for f, state in enumerate(frames):
            t, state = f / FPS, dict(state)
            free = ease(t / 0.8) * (1 - max([window(t, a, b, 0.4) for a, b in calm] or [0]))
            chest = math.radians(1.1 * acting.breath(t, 3.3) * ease(t / 0.8))
            state["Body"] = turned(state.get("Body"), chest, math.radians(0.35 * unrest(t, 1)) * free)
            state["Head"] = turned(state.get("Head"), math.radians(-0.8 * acting.breath(max(0, t - 0.12), 3.3) + 0.7 * unrest(t, 2)) * free, math.radians(1.1 * unrest(t, 3)) * free)
            for k in range(1, 6):
                state[f"Tail.{k}"] = turned(state.get(f"Tail.{k}"), math.radians((0.5 + 0.5 * k) * unrest(t, 4 + 0.2 * k)) * ease(t), math.radians((0.8 + 0.9 * k) * unrest(t, 8 + 0.25 * k)) * ease(t))
            much = max([window(t, a, b, 0.12) for a, b in speech] or [0])
            if much:
                beat = abs(math.sin(t * 11.3 + 0.9 * math.sin(t * 2.3))) ** 1.3 * (0.55 + 0.45 * math.sin(t * 3.7 + 1) ** 2)
                move, turn, props = state["Head"]
                state["Head"] = turned((move, turn, {**props, "gape": props.get("gape", 0) * (1 - much) + much * loud * beat}), math.radians(1.3 * beat * much), 0)
            out.append(also(t, state) if also else state)
        out = self.a.after(out)
        return self.held(out, touch) if touch else out

    def held(self, frames, touch):
        """Keeps finger and thumb of the right hand on the glasses while the head goes on moving."""
        rig, b = self.rig, self.rig.pose.bones
        for f, state in enumerate(frames):
            k = window(f / FPS, *touch, 0.30)
            for _ in range(2 if k else 0):
                poses.apply(rig, state)
                skull = b["Skull"].matrix @ b["Skull"].bone.matrix_local.inverted()
                goal = sum((skull @ Vector(at) for at in acting.CORNER), Vector()) / 2
                here = (b["Finger.I.3.R"].tail + b["Finger.T.3.R"].tail) / 2
                lead = b["HandLead.R"]
                trunk = (b["Body"].matrix @ b["Body"].bone.matrix_local.inverted()).to_3x3()
                move, turn, props = state["HandLead.R"]
                state["HandLead.R"] = move + lead.bone.matrix_local.to_3x3().inverted() @ trunk.inverted() @ (goal - here) * k, turn, props
        return frames

    def pouched(self, *by):
        """Both hands moved inside the pouch: forwards, apart, up."""
        x, y, z = by
        return {"HandLead.R": dict(place=(x, y, z)), "HandLead.L": dict(place=(x, -y, z))}

    def arrive(self):
        on, s = self.on, self.s
        sway = lambda y, tilt, turn=0, low=-0.02: {"Hips": dict(move=(0, y, low), turn=(0, turn, tilt))}
        return self.act([
            (0, s["relaxed"], ""),
            (2.4, on("relaxed", sway(0.04, -1.2) | {"Head": dict(turn=(0, -2, 4)), "Tail.5": dict(turn=(3, 0, 8))}), ""),
            (4.9, on("relaxed", sway(0.02, -0.6) | {"Head": dict(turn=(2, 1, -3)), "Tail.4": dict(turn=(0, 0, -6)), "Tail.5": dict(turn=(-3, 0, -10))}), ""),
            (7.4, on("relaxed", sway(0.05, -1.4) | {"Head": dict(turn=(1, -2, 6)), "Tail.5": dict(turn=(4, 0, 6))}), ""),
            (9.0, on("relaxed", sway(0.03, -1.0) | {"Head": dict(turn=(0, -1, 4))}), ""),
            (9.9, on("relaxed", sway(0.20, -5.0, 4, -0.05) | {"Body": dict(turn=(1, 3, 7)), "Head": dict(turn=(-2, -7, 16)), "Tail.1": dict(turn=(0, 0, 8)), "Tail.2": dict(turn=(0, 0, 10)), "Tail.4": dict(turn=(4, 0, 10)), **self.pouched(-0.05, 0.02, -0.05)}), ""),
            (11.4, on("relaxed", sway(0.19, -4.6, 4, -0.04) | {"Body": dict(turn=(2, 3, 6)), "Head": dict(turn=(-1, -11, 22)), "Tail.2": dict(turn=(0, 0, 4)), "Tail.5": dict(turn=(-8, 0, -12)), **self.pouched(-0.13, 0.03, -0.02)}), ""),
            (12.4, on("relaxed", sway(0.10, -2.0, 1, -0.03) | {"Body": dict(turn=(5, 0, 2)), "Neck": dict(turn=(-3, 0, 0)), "Head": dict(turn=(6, 2, 4)), "Tail.4": dict(turn=(4, 0, -10)), **self.pouched(-0.02, 0.0, -0.10)}), ""),
            (13.5, on("relaxed", sway(-0.05, 2.0, -3, -0.03) | {"Body": dict(turn=(0, -2, -3)), "Head": dict(turn=(-2, 5, -5)), "Tail.1": dict(turn=(0, 0, -6)), "Tail.3": dict(turn=(0, 0, -8)), "Tail.5": dict(turn=(8, 0, 4)), **self.pouched(-0.09, 0.05, 0.03)}), ""),
            (15.0, on("relaxed", sway(-0.02, 1.0, -1) | {"Head": dict(turn=(0, 2, 0))}), ""),
            (16.0, s["relaxed"], "")])

    def wonder(self):
        on, of, s, r, a = self.on, self.of, self.s, self.r, self.a
        look = lambda k, much, more=None: nudged({"Head": dict(turn=(1, -4 * k, 24 * k * much)), "Neck": dict(turn=(-1, 9 * k * much, 0)), "Body": dict(turn=(0, 21 * k * much, -2 * k)), "Hips": dict(turn=(0, 7 * k * much, -1.5 * k), move=(0, -0.05 * k, -0.03))}, more or {})
        lean = lambda more: on("curious", more)
        out_r = of("relaxed", {"HandLead.R": {**RELAXED["HandLead.R"], **beside_pouch("R")}})
        risen = r({"HandLead.R": {**poses.TOUCHING["HandLead.R"], "place": ((-1.05, 1.55, 5.85), (-0.30, 0.10, 0.95), (-0.45, -0.88, -0.05))}})["HandLead.R"]
        up = {**poses.blend(out_r, s["touch_near"], 0.5), "HandLead.R": risen}
        slid = r(a.at_glasses(merged(poses.TOUCHING, {"Head": dict(turn=(-9, 3, -4), gape=0), "Body": dict(turn=(-2, -3, 2))})))
        raised = r(a.at_glasses(merged(poses.TOUCHING, {"Head": dict(turn=(5, 7, -10), gape=0)})))
        return self.act([
            (0, s["relaxed"], ""),
            (0.45, on("relaxed", {"Head": dict(turn=(-2, -2, 30)), "Neck": dict(turn=(0, 4, 0))}), ""),
            (1.15, on("relaxed", look(1, 1.0)), ""),
            (1.75, on("relaxed", look(1, 1.06, {"Head": dict(turn=(-3, -16, 4))})), ""),
            (2.75, on("relaxed", look(-1, 0.95, {"Head": dict(turn=(0, 2, 6))})), ""),
            (3.35, on("relaxed", look(-1, 1.02, {"Head": dict(turn=(3, 9, 4)), "Tail.5": dict(turn=(0, 0, 12))})), ""),
            (4.05, on("relaxed", {"Head": dict(turn=(-3, 0, 20)), "Body": dict(turn=(2, 2, 2)), "Hips": dict(move=(0.03, 0, -0.03))}), ""),
            (4.75, lean({}), ""),
            (5.45, lean({"Hips": dict(move=(-0.05, 0, -0.06), turn=(-2, 0, 0)), "Body": dict(turn=(-4, 0, 0)), "Head": dict(turn=(4, 5, 2))}), ""),
            (6.15, lean({"Hips": dict(move=(-0.05, 0.06, -0.07), turn=(-2, 0, -2)), "Body": dict(turn=(-4, -3, -3)), "Head": dict(turn=(5, -34, 2)), "Tail.5": dict(turn=(0, 0, 16))}), ""),
            (6.85, lean({"Hips": dict(move=(-0.05, 0.05, -0.06), turn=(-2, 0, -2)), "Body": dict(turn=(-3, -3, -3)), "Head": dict(turn=(6, -30, -6)), "Tail.5": dict(turn=(0, 0, -6))}), ""),
            (7.45, on("relaxed", {"Body": dict(turn=(5, -1, 2)), "Neck": dict(turn=(-3, 0, 0)), "Head": dict(turn=(4, -2, 8)), "Hips": dict(move=(0.05, 0, 0.02))}), ""),
            (8.05, s["relaxed"], ""),
            (8.45, out_r, ""), (8.80, up, ""), (9.12, s["touch_near"], ""), (9.40, s["touch"], ""), (9.95, slid, ""), (10.45, raised, ""), (11.05, s["touch"], ""),
            (11.28, s["touch_near"], ""), (11.62, up, ""), (12.05, out_r, ""), (12.6, on("relaxed", {"Head": dict(turn=(3, 0, 4))}), ""), (13.4, s["relaxed"], "")],
            touch=(9.42, 11.02), calm=((9.2, 11.2),))

    def doubt(self):
        on, of, s, r = self.on, self.of, self.s, self.r
        folded = of("relaxed", {f"HandLead.{d}": {**RELAXED[f"HandLead.{d}"], **beside_pouch(d)} for d in "RL"})
        limp = both((-0.62, 1.55, 4.35), (-0.30, 0.45, -0.85), (0.30, -0.85, -0.35), curl_I=16, curl_II=20, curl_III=26, curl_T=8)
        shrug = lambda more: on("question", more)
        palms = lambda z, y=0.0: {"HandLead.R": dict(place=(0, y, z)), "HandLead.L": dict(place=(0, -y, z))}
        finger = lambda x, y, more=None: r(merged(poses.BALANCING, poses.OPEN, {"Root": {}, "HandLead.R": {**poses.BALANCING["HandLead.R"], "place": ((-1.15 + x, 1.60 + y, 5.35), (-0.15, 0.10 + 1.4 * y, 0.98), (-0.95, -0.25, -0.10))}, "HandLead.L": limp["HandLead.L"], "ElbowLead.L": poses.QUESTIONING["ElbowLead.L"], "Body": dict(turn=(1, -4, 3)), "Neck": dict(turn=(-3, 0, 0)), "Head": dict(turn=(-4, 8, 2))}, more or {}))
        return self.act([
            (0, s["relaxed"], ""),
            (0.75, on("satisfied", {"Head": dict(turn=(-4, 4, 14)), "Body": dict(turn=(2, 0, 2))}), ""),
            (1.65, on("satisfied", {"Head": dict(turn=(-10, -17, 10)), "Body": dict(turn=(3, 0, 2)), "Neck": dict(turn=(-3, 0, 0))}), ""),
            (2.25, on("satisfied", {"Head": dict(turn=(-12, -19, 12)), "Body": dict(turn=(2, 0, 2))}), ""),
            (2.60, folded, ""),
            (3.05, shrug({**palms(0.34, 0.06), "Hips": dict(move=(0, 0, 0.05)), "Body": dict(turn=(3, 0, 0)), "Head": dict(turn=(2, 8, 0))}), "burst"),
            (3.75, shrug({**palms(0.16), "Head": dict(turn=(0, 6, 4))}), ""),
            (4.45, shrug({**palms(0.20, 0.08), "Head": dict(turn=(-2, -30, 0)), "Body": dict(turn=(0, 0, -5)), "Hips": dict(move=(0, -0.07, 0), turn=(0, 0, 2))}), ""),
            (5.15, r(merged(poses.QUESTIONING, limp, {"Head": dict(turn=(-10, -6, 2), gape=0), "Body": dict(turn=(-3, 0, 0))})), ""),
            (5.65, finger(0, 0), ""), (5.95, finger(-0.06, -0.16, {"Head": dict(turn=(-4, 8, 12))}), ""), (6.25, finger(-0.04, 0.16, {"Head": dict(turn=(-4, 8, -10))}), ""), (6.55, finger(-0.06, -0.12, {"Head": dict(turn=(-5, 8, 9))}), ""), (6.95, finger(0, 0.03, {"Head": dict(turn=(-3, 12, 0))}), ""),
            (7.65, folded, ""),
            (8.25, on("relaxed", {"Head": dict(turn=(2, 6, 10)), "Body": dict(turn=(3, 0, 1))}), ""),
            (8.65, on("relaxed", {"Head": dict(turn=(-7, 6, 10)), "Body": dict(turn=(1, 0, 1))}), ""),
            (9.3, s["relaxed"], "")], speech=((2.95, 3.70), (4.05, 4.75), (5.75, 6.75)))

    def walk(self):
        """He walks in, plants the left foot, and the body comes to rest over it while the cloth goes on."""
        s, r, _rig = self.s, self.r, self.rig
        n = STEPS_BEFORE_STOP
        stop, slow = n * CYCLE, 0.74
        rate = STRIDE_WAY / CYCLE
        phase = lambda t: t / CYCLE
        root_x = lambda t: WAY_IN + STRIDE_WAY * n - rate * t
        planted = root_x(stop) + poses.walking(n)["Foot.L"]["move"][0]
        goal = planted - RELAXED["Foot.L"]["move"][0]
        side = poses.walking(n)["Foot.L"]["move"][1] - RELAXED["Foot.L"]["move"][1]
        arms = lambda up, fore, out=0.0: {k: v for d, k0 in (("R", 1), ("L", -1)) for k, v in {f"UpperArm.{d}": dict(turn=(up[d], 0, k0 * (13 + out))), f"Forearm.{d}": dict(turn=(fore[d], 0, 0)), f"HandLead.{d}": dict(ik=0, **poses.EASY)}.items()}
        keep = lambda pose: {k: v for k, v in pose.items() if not k.startswith(("Foot", "Heel", "Root"))}
        keys = [(t, r(keep(poses.walking(phase(t)))), "") for t in np.arange(0, stop + 1e-6, CYCLE / 12)]
        brake = merged(keep(poses.walking(n)), arms({"R": -4, "L": 30}, {"R": 30, "L": 46}), {"Hips": dict(move=(-0.10, -0.06, -0.34), turn=(5, -3, 2)), "Body": dict(turn=(-10, 5, -3)), "Neck": dict(turn=(-4, 0, 0)), "Head": dict(turn=(4, 0, 4))})
        over = merged(keep(poses.STANCE), arms({"R": 22, "L": 12}, {"R": 30, "L": 26}), {"Hips": dict(move=(0.05, -0.24, -0.14), turn=(-1, -4, 5)), "Body": dict(turn=(6, 4, -6)), "Neck": dict(turn=(-4, -3, 0)), "Head": dict(turn=(6, 4, -8))})
        calm = merged(keep(poses.STANCE), arms({"R": 2, "L": 0}, {"R": 18, "L": 16}), {"Body": dict(turn=(2, 5, -8)), "Neck": dict(turn=(-4, -5, 0)), "Head": dict(turn=(4, 6, -4))})
        beside = self.of("relaxed", {f"HandLead.{d}": {**RELAXED[f"HandLead.{d}"], **beside_pouch(d)} for d in "RL"})
        keys += [(stop + 0.24, r(brake), ""), (stop + 0.66, r(over), ""), (stop + 1.15, r(calm), ""), (stop + 1.75, beside, ""), (stop + 2.35, self.on("relaxed", {"Head": dict(turn=(1, 2, 12))}), ""), (stop + 3.3, s["relaxed"], "")]
        lift_off = (poses.STAND - 0.5) * CYCLE
        behind = root_x(stop + lift_off) + 0.0
        behind = root_x(stop) + poses.step(0.5)[0] - 0.02

        def feet(t, state):
            state = {k: v for k, v in state.items() if k not in ("Root", "Foot.L", "Foot.R", "Heel.L", "Heel.R")}
            if t <= stop:
                x, y = root_x(t), 0.0
                pose = poses.walking(phase(t))
                pose = {k: pose[k] for k in ("Foot.L", "Foot.R", "Heel.L", "Heel.R")}
            else:
                u = min(1, (t - stop) / slow)
                x0 = root_x(stop)
                x = (1 - 3 * u**2 + 2 * u**3) * x0 + (3 * u**2 - 2 * u**3) * goal - (u - 2 * u**2 + u**3) * slow * rate
                y = side * ease(u)
                down = ease((t - stop) / 0.16)
                start, last = poses.walking(n), RELAXED
                mix = lambda a, b, k: tuple(p + (q - p) * k for p, q in zip(a, b))
                pose = {"Foot.L": dict(move=(planted - x, start["Foot.L"]["move"][1] - y, 0), turn=mix(start["Foot.L"]["turn"], (0, 0, 14 * ease((t - stop - 0.1) / 0.5)), down)), "Heel.L": dict(turn=(0, 0, 0))}
                k = min(1, max(0, (t - stop - lift_off) / 0.50))
                if k == 0:
                    roll = poses.walking(n + (t - stop) / CYCLE)
                    pose |= {"Foot.R": {**roll["Foot.R"], "move": (behind - x, roll["Foot.R"]["move"][1] - y, 0)}, "Heel.R": roll["Heel.R"]}
                else:
                    e, was = ease(k), poses.walking(n + lift_off / CYCLE)
                    to = last["Foot.R"]["move"]
                    swing = math.sin(math.pi * k)
                    pose |= {"Foot.R": dict(move=(behind + (goal + to[0] - behind) * e - x, was["Foot.R"]["move"][1] + (side + to[1] - was["Foot.R"]["move"][1]) * e - y, 0.22 * swing), turn=mix(was["Foot.R"]["turn"], last["Foot.R"]["turn"], e), toes=-20 * swing), "Heel.R": dict(turn=mix(was["Heel.R"]["turn"], last["Heel.R"]["turn"], ease(k * 1.0)))}
            pose["Root"] = dict(move=(x, y, 0))
            return state | {k: v for k, v in r(pose).items() if k in pose}
        return self.act(keys, also=feet)

    def swung(self, first, every, turn_from, turn_to, back=None, rest=0.0, until=99.0):
        """Lays the pointer into the hand while the arm does its work; `back` runs it in reverse from that second."""
        def also(t, state):
            if t > until or (back is not None and t < back - until):
                return state
            u = t if back is None else back - t
            extend = 0.75 * acting.extended(u, first, every)
            return telling.swung(state, min(1, max(0, (u - turn_from) / (turn_to - turn_from))), extend, ease((u + rest) / acting.GRASP))
        return also

    def show(self):
        on, of, s, r, _a = self.on, self.of, self.s, self.r, self.a
        clear, up = r(telling.drawn_out()), r(telling.raised())
        hand = lambda side, *by: {f"HandLead.{side}": dict(place=by)}
        out_r = {"HandLead.R": {**RELAXED["HandLead.R"], **beside_pouch("R")}}
        told = lambda at, more=None, way=(-0.34, 0.92, 0.08), palm=(-0.36, -0.10, 0.92): r(merged(poses.HOLDING, {"HandLead.R": dict(ik=1, place=(at, way, palm), **GESTURE), "ElbowLead.R": poses.EXPLAINING["ElbowLead.R"], "HandLead.L": wand((-0.75, -1.60, 4.70), (-0.35, -0.45, 0.82), poses.HOLDING_PALM)}, more or {}))
        low = dict(ik=1, place=((-0.45, 1.62, 4.32), (-0.30, 0.35, -0.88), (0.30, -0.88, -0.30)), curl_I=16, curl_II=20, curl_III=26, curl_T=8)
        free = {"HandLead.R": low, "ElbowLead.R": dict(move=(0.3, 0.9, 0.2))}
        aimed = lambda more=None: r(merged(poses.POINTING, free, more or {}))
        sweep = r(merged(poses.CONDUCTING_TO, {"HandLead.R": low, "ElbowLead.R": dict(move=(0.3, 0.9, 0.2)), "Head": dict(turn=(4, 0, 30), gape=0)}))
        across = r(merged(poses.CONDUCTING_FROM, {"HandLead.R": {**poses.INSPECTING["HandLead.R"], "place": ((-1.15, 1.75, 4.55), (-0.80, 0.45, 0.10), (-0.05, -0.10, 1.0))}, "ElbowLead.R": poses.INSPECTING["ElbowLead.R"], "HandLead.L": wand((-1.50, -0.95, 5.10), (-0.70, 0.45, 0.50), (0.30, 0.25, 0.92)), "Head": dict(turn=(0, 0, -12), gape=0)}))
        turned_up = r(merged(poses.INSPECTING, {"Hips": dict(move=(0.05, 0.04, -0.20), turn=(-3, -6, -2)), "Body": dict(turn=(-5, -8, 0)), "Head": dict(turn=(0, 2, -6)), "HandLead.L": wand((-0.90, -1.62, 4.95), (-0.25, -0.50, 0.83), poses.HOLDING_PALM), "Pointer": dict(extend=0.25)}))
        seen = lambda more: on("inspect", more)
        keys = [
            (0, s["relaxed"], ""), (0.30, on("relaxed", {"Head": dict(turn=(-8, -4, 10)), "Body": dict(turn=(-2, 2, -2)), **hand("L", 0.02, 0.02, -0.05)}), ""), (0.62, clear, ""), (1.05, up, "burst"),
            (1.45, on("holding", {"Hips": dict(move=(0, -0.05, 0.03)), "Body": dict(turn=(2, 2, 0)), **hand("L", -0.05, -0.08, 0.10)}), ""), (1.95, s["holding"], ""),
            (2.55, on("holding", {"Head": dict(turn=(-4, -12, 12)), **hand("L", 0, 0.02, 0.04)}), ""),
            (2.90, {**of("holding", out_r)}, ""),
            (3.40, told((-0.70, 1.72, 5.50), {"Head": dict(turn=(8, 6, 2)), "Body": dict(turn=(6, -2, 2))}), "burst"),
            (3.85, told((-0.86, 1.62, 5.24), {"Head": dict(turn=(0, -4, 6)), "Body": dict(turn=(0, 2, 0))}), ""),
            (4.40, told((-0.60, 1.95, 5.58), {"Head": dict(turn=(7, 8, -6)), "Body": dict(turn=(5, -6, 4)), "Hips": dict(move=(-0.02, 0.06, -0.14), turn=(0, -3, -2))}), ""),
            (4.95, told((-1.10, 1.40, 5.40), {"Head": dict(turn=(-1, 2, 8)), "Body": dict(turn=(-2, 4, 0))}, (-0.80, 0.45, 0.15), (-0.20, -0.15, 0.95)), ""),
            (5.60, told((-0.72, 1.80, 5.16), {"Head": dict(turn=(4, 12, 0)), "Body": dict(turn=(4, 0, 0))}), ""),
            (6.25, aimed({"HandLead.L": wand((-0.85, -1.20, 5.20), (-0.60, -0.50, 0.55), poses.PALM_OVER), "Body": dict(turn=(2, 2, -2)), "Head": dict(turn=(4, 0, 26)), "Hips": dict(move=(0.03, 0.06, -0.18)), "Pointer": dict(extend=0.8)}), ""),
            (6.85, aimed(), "burst"), (7.15, aimed(), ""), (9.65, aimed(), ""),
            (10.05, aimed({"HandLead.L": wand((-1.02, -1.48, 5.12), (-0.60, -0.74, 0.28), poses.PALM_OVER), "Head": dict(turn=(7, -6, 18), gape=0)}), ""),
            (10.50, sweep, ""), (11.20, across, ""), (11.62, turned_up, ""), (12.05, seen({"Head": dict(turn=(6, 0, 12)), **hand("R", 0, 0.05, -0.16)}), ""),
            (12.50, seen({"Head": dict(turn=(-9, 5, 2)), "Body": dict(turn=(-3, 0, 0)), **hand("R", 0.02, 0, 0.08)}), ""),
            (13.20, seen({"Head": dict(turn=(-4, -16, 6)), **hand("R", -0.04, 0.05, 0.02), "Tail.5": dict(turn=(0, 0, 10))}), ""),
            (13.85, seen({"Hips": dict(move=(0.02, 0, 0.06), turn=(4, 3, 0)), "Head": dict(turn=(16, 4, 34)), "Body": dict(turn=(10, 6, 0)), **hand("R", 0.05, 0.18, 0.42)}), ""),
            (14.45, seen({"Hips": dict(move=(0.02, 0.02, 0.05), turn=(4, 3, 0)), "Head": dict(turn=(10, -12, 30)), "Body": dict(turn=(8, 6, 1)), **hand("R", -0.02, 0.12, 0.22)}), ""),
            (15.05, seen({"Hips": dict(move=(0.02, 0, 0.05), turn=(4, 3, 0)), "Head": dict(turn=(17, 8, 32)), "Body": dict(turn=(9, 4, 0)), **hand("R", 0.02, 0.20, 0.36)}), ""),
            (15.70, seen({"Head": dict(turn=(-5, 2, -2)), **hand("R", 0.02, 0, 0.06)}), ""),
            (16.6, s["inspect"], "")]
        swing = self.swung(1.02, 0.13, 0.52, 1.02, rest=-0.17, until=1.95)

        def also(t, state):
            state = swing(t, state)
            k = window(t, *DRAWN, 0.55)
            return poses.blend(state, {**state, **{n: v for n, v in self.a.told.at_tip(corner(stroke_share(t))).items() if not n.startswith(("HandLead.R", "ElbowLead.R", "Foot", "Heel", "Knee"))}}, k) if k else state
        return self.act(keys, speech=((3.10, 4.20), (4.50, 5.75), (13.50, 15.3)), also=also)

    def leap(self):
        on, of, s, _r = self.on, self.of, self.s, self.r
        hand = lambda side, *by: {f"HandLead.{side}": dict(place=by)}
        aim = on("inspect", {"Head": dict(turn=(10, 0, 46)), "Neck": dict(turn=(4, 6, 0)), "Body": dict(turn=(4, 2, 0))})
        hung = on("load", {"Hips": dict(move=(0.04, 0.03, -0.05)), "Body": dict(turn=(1, -3, 0)), **hand("R", 0.05, 0.03, -0.03)})
        ready = of("holding", {"HandLead.R": {**RELAXED["HandLead.R"], **beside_pouch("R")}, "Hips": dict(move=(0.10, 0.14, -0.30), turn=(0, -12, -3)), "Body": dict(turn=(5, -8, 3)), "Head": dict(turn=(4, 0, 34), gape=0)})
        found = of("holding", {"HandLead.R": {**RELAXED["HandLead.R"], **beside_pouch("R", 0.95, 0.40, 0.20)}, "Head": dict(turn=(6, -6, 34), gape=0), "Body": dict(turn=(3, 6, 0))})
        reach = lambda x, more=None: on("lunge", nudged({"Hips": dict(move=(-0.05 * x, -0.05 * x, -0.03 * x)), "Body": dict(turn=(-2 * x, 2 * x, 0)), **hand("L", -0.10 * x, -0.08 * x, 0.02)}, more or {}))
        return self.act([
            (0, s["inspect"], ""), (0.45, aim, ""), (0.92, s["load"], ""), (1.08, hung, ""), (1.30, s["throw"], "gather"), (1.49, s["follow"], "burst"),
            (1.72, on("follow", {"Hips": dict(move=(0.03, 0.05, 0.04)), "Head": dict(turn=(2, 0, 8))}), ""), (2.45, found, ""), (2.85, on("holding", {"Head": dict(turn=(-4, -6, 22)), "HandLead.R": dict(place=(-0.35, 0.90, 0.25), curl_I=-20, curl_II=-20, curl_III=-20)}), ""),
            (3.22, ready, ""), (TAP_AT, reach(0), "burst"), (4.05, reach(1), ""), (4.75, reach(0.6, {"Head": dict(turn=(2, 6, 4)), "Tail.4": dict(turn=(0, 0, 8)), "Tail.5": dict(turn=(4, 0, 12))}), ""), (5.35, reach(0.3, {"Head": dict(turn=(0, -6, -22))}), ""),
            (5.60, reach(-0.3, {"Hips": dict(move=(0.02, 0.02, -0.08)), "Body": dict(turn=(-4, 0, 0))}), ""), (6.15, ready, ""), (6.75, on("holding", {"Head": dict(turn=(2, 2, -4)), "Body": dict(turn=(2, 0, 0))}), ""), (7.6, s["holding"], "")], calm=((3.6, 4.2),))

    def rest(self):
        on, s, r = self.on, self.s, self.r
        hand = lambda side, *by: {f"HandLead.{side}": dict(place=by)}
        clear, up = r(telling.drawn_out()), r(telling.raised())
        return self.act([
            (0, s["holding"], ""), (0.38, on("holding", {**hand("L", -0.02, 0.05, -0.12), "Head": dict(turn=(-10, 3, 4))}), ""), (0.80, up, ""), (1.18, clear, ""), (1.55, on("relaxed", {"Head": dict(turn=(-5, -3, 6))}), ""), (1.95, s["relaxed"], ""),
            (2.60, on("relaxed", {"Hips": dict(move=(0, 0.10, -0.02), turn=(0, 1, -3)), "Body": dict(turn=(2, 2, 4)), "Head": dict(turn=(0, -4, 14)), **self.pouched(-0.06, 0.02, -0.06)}), ""),
            (3.30, on("satisfied", {"Head": dict(turn=(2, 0, 10))}), ""), (3.72, on("satisfied", {"Head": dict(turn=(-10, 1, 9))}), ""), (4.10, on("satisfied", {"Head": dict(turn=(3, 2, 8), gape=5)}), ""),
            (5.0, on("relaxed", {"Head": dict(turn=(-1, 2, 2)), "Tail.5": dict(turn=(0, 0, 10))}), ""), (6.4, on("relaxed", {"Hips": dict(move=(0, 0.02, 0), turn=(0, 0, -0.6)), "Head": dict(turn=(1, 4, 0)), "Tail.5": dict(turn=(4, 0, -10))}), ""), (8.5, s["relaxed"], "")],
            also=self.swung(0.92, 0.10, 0.52, 0.94, back=1.62, rest=0.18, until=1.62))


ACTS = ("arrive", "wonder", "doubt", "walk", "show", "leap", "rest")
BEGIN = dict(arrive="idle", wonder="idle", doubt="idle", walk="walk", show="idle", leap="inspect", rest="pointer_hold")


def flat(states):
    """States as plain numbers, so that other programs need not build the acts again."""
    names = sorted({n for s in states for n in s})
    out = dict(names=np.array(names))
    for n in names:
        rows = [s.get(n, STILL) for s in states]
        props = sorted({p for r in rows for p in r[2]})
        out[f"at:{n}"] = np.array([[*m, *q, *(ps.get(p, 0.0) for p in props)] for m, q, ps in rows], np.float32)
        out[f"props:{n}"] = np.array(props)
    return out


def unpacked(path):
    d = np.load(path)
    rows = {str(n): (d[f"at:{n}"], [str(p) for p in d[f"props:{n}"]]) for n in d["names"]}
    many = len(next(iter(rows.values()))[0])
    return [{n: (Vector(a[f, :3]), Quaternion(a[f, 3:7]).normalized(), dict(zip(ps, map(float, a[f, 7:])))) for n, (a, ps) in rows.items()} for f in range(many)]


if __name__ == "__main__":
    import inner
    blend, body, folder, *only = sys.argv[1:]
    bpy.ops.wm.open_mainfile(filepath=blend)
    rig = bpy.data.objects["VeloRig"]
    if rig.animation_data:
        rig.animation_data.action = None
    show, folder = Performance(rig), pathlib.Path(folder)
    names = [str(n) for n in np.load(body)["names"]]
    for act in only or ACTS:
        states = getattr(show, act)()
        np.savez(folder / f"{act}.npz", **flat(states))
        rows = []
        for s in states:
            poses.apply(rig, s)
            rows.append(inner.places(rig, names))
        np.save(folder / f"{act}-places.npy", np.array(rows))
        print(act, len(states), flush=True)
