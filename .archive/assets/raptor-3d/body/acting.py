"""Velo acts: the stances of an explanation and the clips that carry him from one to the next.

A clip is a row of keys (second, stance, way of getting there). Every part of the body reads the row a little later than the hips,
feet lift on their own when they change place, and tail, neck and cords swing after the trunk on springs.
Stances with a `place` for a hand are seen from the trunk, so a hand follows when he leans.
"""
import math
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
import pointer
import poses
import telling
from plan import unit
from poses import IN_POUCH, RELAXED, wand
from telling import FPS, ease, merged

SIDE = {"R": 1, "L": -1}
# hinge and lower rim of the glasses in the resting head; where the tossed slab is when the pointer meets it
CORNER = (-0.60, 0.67, 7.60), (-0.56, 0.57, 7.15)
SLAB_AT = (-2.30, 0.0, 5.62)
STRIKE_WAY = (-0.75, 0.65, -0.05)
LATE = {"Body": 0.03, "Neck": 0.07, "Head": 0.10, "HandLead.R": 0.05, "HandLead.L": 0.05, "ElbowLead.R": 0.05, "ElbowLead.L": 0.05, "Pointer": 0.05}
SLABS, FIRST_SLAB, SLAB_EVERY = 5, 0.6, 0.7
CARRY_LOOP = 2 / 0.55
LANDINGS = [FIRST_SLAB + SLAB_EVERY * i for i in range(SLABS)]


def ways(name, u):
    """How a move is spread over its time: 0 to 1, some with a run-up or a swing past the goal."""
    if name == "burst":
        return 1 - (1 - u) ** 3
    if name == "strike":
        return u * u * (2.6 * u - 1.6) if u < 0.55 else ways("past", 0.35 + (u - 0.55) / 0.45 * 0.65) * (u - 0.55) / 0.45 + (1 - (u - 0.55) / 0.45) * 0.55**2 * (2.6 * 0.55 - 1.6)
    if name == "past":
        return 1 + 2.2 * (u - 1) ** 3 + 1.2 * (u - 1) ** 2
    if name == "gather":
        return u * u * u
    return ease(u)


def beside_pouch(side):
    """The hand just out of the pouch, clear of the cloth."""
    at, way, palm = IN_POUCH[side]
    return dict(place=((at[0] - 0.26, at[1] + SIDE[side] * 0.80, at[2] + 0.36), way, palm))


def both(at, way, palm, **more):
    return {f"HandLead.{s}": dict(ik=1, place=((at[0], k * at[1], at[2]), (way[0], k * way[1], way[2]), (palm[0], k * palm[1], palm[2])), **more) for s, k in SIDE.items()}


class Acting:
    def __init__(self, rig):
        self.rig, self.told = rig, telling.Clips(rig)
        s = lambda pose: poses.resolved(rig, pose)
        self.stance = {n: s(p) for n, p in poses.POSES.items()}
        touch = poses.TOUCHING
        self.stance["touch"] = s(self.at_glasses(touch))
        self.stance["touch_near"] = s(self.at_glasses(touch, 0.24))
        self.stance["resolve"] = s(self.at_glasses(poses.RESOLVING))
        self.stance["resolve_near"] = s(self.at_glasses(poses.RESOLVING, 0.24))

    def at_glasses(self, pose, away=0.0):
        """Takes the glasses at their right corner: the second finger on the hinge, the first under the rim, wherever the head is."""
        rig, lead = self.rig, dict(pose["HandLead.R"])
        b = rig.pose.bones
        for _ in range(7):
            poses.apply(rig, poses.resolved(rig, merged(pose, {"HandLead.R": lead})))
            skull = b["Skull"].matrix @ b["Skull"].bone.matrix_local.inverted()
            out = skull.to_3x3() @ Vector((0.35, 1.0, -0.15)).normalized() * away
            top, below = (skull @ Vector(at) + out for at in CORNER)
            finger, thumb = b["Finger.II.3.R"].tail, b["Finger.I.2.R"].tail
            trunk = (b["Body"].matrix @ b["Body"].bone.matrix_local.inverted()).to_3x3().inverted()
            wrist = b["Hand.R"].head
            spin = (thumb - finger).rotation_difference(below - top)
            miss = top - (wrist + spin @ (finger - wrist))
            at, way, palm = lead["place"]
            here = trunk @ spin.to_matrix() @ trunk.inverted()
            lead["place"] = tuple(Vector(at) + trunk @ miss), tuple(here @ Vector(way)), tuple(here @ Vector(palm))
        return merged(pose, {"HandLead.R": lead})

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

    def row(self, keys, frame):
        """The state at a frame of a row of keys."""
        t, out = frame / FPS, {}
        end = keys[-1][0]
        names = {n for _, state, _ in keys for n in state}
        for n in names:
            late = LATE.get(n, 0.0)
            at = t - late * min(1, max(0, (end - t) / 0.3)) if t < end else end
            i = next((i for i in range(1, len(keys)) if at < keys[i][0]), len(keys) - 1)
            (t0, a, _), (t1, b, way) = keys[i - 1], keys[i]
            u = min(1, max(0, (at - t0) / (t1 - t0)))
            foot = n.startswith("Foot")
            k = ease(u) if foot else ways(way, u)
            still = Vector((0, 0, 0)), Quaternion(), {}
            (ma, qa, pa), (mb, qb, pb) = a.get(n, still), b.get(n, still)
            move = ma.lerp(mb, k) if 0 <= k <= 1 else ma + (mb - ma) * k
            if foot and (mb - ma).length > 0.05:
                half = min(1, max(0, 2 * u - (0 if n.endswith("L") else 1))) if (keys[i][1].get("Foot.L", still)[0] - keys[i - 1][1].get("Foot.L", still)[0]).length > 0.05 and (keys[i][1].get("Foot.R", still)[0] - keys[i - 1][1].get("Foot.R", still)[0]).length > 0.05 else u
                e = ease(half)
                move = ma.lerp(mb, e) + self.up(n) * min(0.20, 0.08 + 0.25 * (mb - ma).length) * math.sin(math.pi * half)
                k = e
            turn = qa.slerp(qb, k) if 0 <= k <= 1 else beyond(qa, qb, k)
            c = min(1, max(0, k))
            out[n] = move, turn, {p: pa.get(p, pb.get(p, 0) if p == "ik" else 0) * (1 - c) + pb.get(p, 0) * c for p in {*pa, *pb}}
        return out

    def up(self, bone):
        return self.rig.data.bones[bone].matrix_local.to_3x3().inverted() @ Vector((0, 0, 1))

    def after(self, state_at, last, loop=False):
        """Lets tail, neck and cords swing after the trunk; returns every frame of the clip."""
        frames = [state_at(f) for f in range(last + 1)]
        angle = lambda s, n: np.array(s[n][1].to_euler("XYZ")) if n in s else np.zeros(3)
        trunk = np.array([angle(s, "Hips") for s in frames])
        chest = np.array([angle(s, "Hips") + angle(s, "Body") for s in frames])
        place = np.array([self.rig.data.bones["Hips"].matrix_local.to_3x3() @ s["Hips"][0] if "Hips" in s else (0, 0, 0) for s in frames], float)
        push = np.gradient(np.gradient(place, axis=0), axis=0) * FPS**2 if len(frames) > 2 else place * 0
        side, lift = trunk[:, 1] * 1.3 - place[:, 1] * 0.55 + chest[:, 1] * 0.25, trunk[:, 0] * 0.8 + place[:, 2] * 0.40 + chest[:, 0] * 0.2
        pitch = chest[:, 0] + 0.010 * push[:, 0]
        fade = np.ones(len(frames)) if loop else np.array([ease((last - f) / 9) for f in range(last + 1)])
        swings = {f"Tail.{k}": (follow(lift, w, 0.32, loop), follow(side, w, 0.32, loop), g) for k, (w, g) in enumerate(((10, 0.35), (8, 0.55), (6.6, 0.75), (5.6, 1.0)), 1)}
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
            out.append(s)
        return out

    def carrying(self, f, load, sway=0.0):
        """Standing under `load` slabs (may be a fraction): the more there is, the deeper and further back."""
        k = load / SLABS
        w = 2 * math.pi * f / FPS
        a, b = math.sin(0.55 * w), math.sin(1.1 * w + 0.7)
        full = poses.CARRYING_ALL
        mix = lambda a, b, *more: tuple(x + (y - x) * k + z for x, y, z in zip(a, b, more or (0, 0, 0)))
        return merged(full, {
            "Hips": dict(move=mix((-0.10, 0, -0.16), full["Hips"]["move"], 0.03 * sway * b, -0.10 * sway * a, 0), turn=mix((1, 0, 0), full["Hips"]["turn"], 0, 2 * sway * a, 3 * sway * a)),
            "Body": dict(turn=mix((2, 0, 0), full["Body"]["turn"], 1.5 * sway * b, 4 * sway * a, -4 * sway * a)),
            "Neck": dict(turn=mix((-2, 0, 0), full["Neck"]["turn"])),
            "Head": dict(turn=mix((2, 0, 0), full["Head"]["turn"], 0, 5 * sway * a, 8 * sway * a), gape=3 + 13 * k),
        })


def turned(spec, x, z):
    move, turn, props = spec or (Vector((0, 0, 0)), Quaternion(), {})
    e = turn.to_euler("XYZ")
    e.x, e.z = e.x + x, e.z + z
    return move, e.to_quaternion(), props


def beyond(a, b, k):
    """Slerp that may leave the way between both ends."""
    if a.dot(b) < 0:
        b = -b
    d = a.inverted() @ b
    axis, angle = d.to_axis_angle()
    return a @ Quaternion(axis, angle * k)


def follow(goal, speed, damping, loop):
    """How far something on a spring is behind its goal, frame by frame."""
    rows = np.concatenate([goal[:-1]] * 4 + [goal[-1:]]) if loop else goal
    fine, x, v, out = 8, float(rows[0]), 0.0, []
    for i, g in enumerate(rows):
        before = rows[max(0, i - 1)]
        for j in range(fine if i else 0):
            now = before + (g - before) * (j + 1) / fine
            v += (speed**2 * (now - x) - 2 * damping * speed * v) / (FPS * fine)
            x += v / (FPS * fine)
        out.append(x - g)
    return np.array(out[-len(goal):])


def shaken(t, hits, depth, speed=17.0, damping=5.5):
    """What a row of blows leaves at time t: a dip that swings out."""
    return sum(depth * math.exp(-damping * (t - h)) * math.sin(speed * (t - h)) for h in hits if t > h)


def made(rig):
    """name -> (states of all frames, where the pointer is, whether it loops, marks in seconds)."""
    a = Acting(rig)
    s, of = a.stance, a.of
    r = lambda pose: poses.resolved(rig, pose)
    out = {}

    def add(name, state_at, seconds, where, loop=False, **marks):
        last = round(seconds * FPS)
        out[name] = a.after(state_at, last, loop), where, loop, marks

    def played(name, keys, where, **marks):
        add(name, lambda f: a.row(keys, f), keys[-1][0], where, **marks)

    def breathing(name, pose, seconds, where, more=lambda w: {}, quiet=False):
        def state(f):
            w = 2 * math.pi * f / FPS / seconds
            now = merged(pose, more(w))
            for bone, x, y, z in (("Tail.3", 0, 0, 4), ("Tail.4", 0, 0, 7), *(() if quiet else (("Body", 0.7, 0.3, 0), ("Head", -0.8, 0, 1.4)))):
                t = now.get(bone, {}).get("turn", (0, 0, 0))
                late = 0.0 if bone == "Body" else 0.6 if bone == "Head" else 1.4
                k = math.sin(w - late) + math.sin(late)
                now = merged(now, {bone: dict(turn=(t[0] + x * k, t[1] + y * k, t[2] + z * k))})
            return poses.resolved(rig, now)
        add(name, state, seconds, where, loop=True)

    def building(f):
        t = f / FPS
        load = sum(ease((t - h) / 0.22) for h in LANDINGS)
        tired = ease((t - LANDINGS[-1]) / 0.8)
        pose = a.carrying(f - 4.5 * FPS, load, 0.25 * ease((t - 1.5) / 2) + 0.75 * tired)
        dip = shaken(t, LANDINGS, 0.17)
        hips, body, head = pose["Hips"], pose["Body"], pose["Head"]
        peek = math.sin(math.pi * min(1, max(0, (t - 2.05) / 0.95))) ** 2
        pose = merged(pose, {
            "Hips": dict(move=(hips["move"][0], hips["move"][1], hips["move"][2] - dip)),
            "Body": dict(turn=(body["turn"][0] - 16 * dip, body["turn"][1], body["turn"][2])),
            "Head": dict(turn=(head["turn"][0] - 34 * shaken(t - 0.05, LANDINGS, 0.17), head["turn"][1] - 10 * peek, head["turn"][2] - 34 * peek), gape=max(0, head["gape"] + 60 * dip)),
        })
        return lowered(poses.resolved(rig, pose), rig, 0.55 * shaken(t + 0.02, LANDINGS, 0.17))

    add("carry_build", building, 4.5, "pocket", **{f"land_{i}": round(t, 2) for i, t in enumerate(LANDINGS, 1)})
    add("carry", lambda f: poses.resolved(rig, a.carrying(f, SLABS, 1.0)), CARRY_LOOP, "pocket", loop=True)
    under = building(round(4.5 * FPS))
    up = r(merged(poses.QUESTIONING, both((-0.80, 1.75, 6.30), (-0.20, 0.45, 0.85), (-0.55, -0.45, 0.35), curl_I=-8, curl_II=-10, curl_III=-10), {
        "Hips": dict(move=(0.10, 0, 0.02), turn=(6, 0, 0)), "Body": dict(turn=(12, 0, 0)), "Neck": dict(turn=(-6, 0, 0)), "Head": dict(turn=(16, 0, 6), gape=22), "Root": dict(Question=1)}))
    caught = r(merged(poses.QUESTIONING, both((-1.25, 1.55, 4.80), (-0.75, 0.60, 0.10), (-0.10, -0.25, 0.95), curl_I=0, curl_II=6, curl_III=8), {
        "Hips": dict(move=(-0.08, 0, -0.42), turn=(-8, 0, 0)), "Body": dict(turn=(-13, 0, 0)), "Neck": dict(turn=(4, 0, 0)), "Head": dict(turn=(8, 0, 10), gape=8)}))
    played("carry_drop", [(0, under, ""), (0.08, under, ""), (0.36, up, "burst"), (0.82, caught, ""), (1.36, s["question"], "past"), (1.6, s["question"], "")], "pocket", release=0.1, caught=0.82)
    breathing("question", poses.QUESTIONING, 3.0, "pocket", lambda w: {f"HandLead.{d}": dict(place=raised(poses.QUESTIONING, d, 0.05 * math.sin(w))) for d in SIDE})

    risen = r({"HandLead.R": {**poses.TOUCHING["HandLead.R"], "place": ((-1.05, 1.55, 5.85), (-0.30, 0.10, 0.95), (-0.45, -0.88, -0.05))}})["HandLead.R"]
    left_out = beside_pouch("L")
    half = of("touch_near", {"HandLead.L": {**poses.TOUCHING["HandLead.L"], **left_out}})
    lowering = of("relaxed", {"HandLead.R": {**RELAXED["HandLead.R"], **beside_pouch("R")}})
    played("rethink", [(0, s["question"], ""), (0.52, half, ""), (0.86, s["touch"], ""), (1.05, of("touch", {"Head": dict(turn=(-1, 4, -10), gape=0)}), ""), (1.6, s["touch"], ""), (2.36, s["touch"], ""), (2.52, s["touch_near"], ""), (2.78, {**poses.blend(s["touch_near"], lowering, 0.5), "HandLead.R": risen}, ""), (3.04, lowering, ""), (3.42, s["relaxed"], ""), (3.6, s["relaxed"], "")], "pocket", touch=0.88, lift=2.38)

    ready = of("holding", {"HandLead.R": {**RELAXED["HandLead.R"], **beside_pouch("R")}, "Hips": dict(move=(0.05, 0.10, -0.26), turn=(0, -8, -2)), "Body": dict(turn=(4, 0, 2))})
    played("draw_lunge", [(0, s["holding"], ""), (0.34, ready, ""), (0.92, s["lunge"], "past"), (1.25, s["lunge"], "")], "hand", step=0.8)
    breathing("lunge_hold", poses.LUNGING, 3.0, "hand")
    played("lunge_out", [(0, s["lunge"], ""), (0.24, of("lunge", {"Hips": dict(move=(-0.10, -0.28, -0.50), turn=(-4, 8, 4))}), ""), (0.62, ready, ""), (1.0, s["holding"], ""), (1.2, s["holding"], "")], "hand")

    out_of_pouch = of("holding", {"HandLead.R": {**RELAXED["HandLead.R"], **beside_pouch("R")}})
    near = of("inspect", {"HandLead.R": {**poses.INSPECTING["HandLead.R"], "place": raised(poses.INSPECTING, "R", -0.12)}, "Head": dict(turn=(2, 0, 4), gape=0)})
    closer = of("inspect", {"Head": dict(turn=(-17, 9, -20), gape=0), "HandLead.R": {**poses.INSPECTING["HandLead.R"], "place": raised(poses.INSPECTING, "R", 0.07)}})
    played("inspect_in", [(0, s["holding"], ""), (0.26, ready_for_inspect(a), ""), (0.78, near, ""), (1.12, closer, "past"), (1.5, s["inspect"], "")], "hand", open=0.9)
    breathing("inspect", poses.INSPECTING, 3.0, "hand")
    played("inspect_out", [(0, s["inspect"], ""), (0.42, out_of_pouch, ""), (0.8, s["holding"], ""), (1.0, s["holding"], "")], "hand")

    tossing = of("holding", {"HandLead.R": {**poses.WINDING_UP["HandLead.R"], "place": raised(poses.WINDING_UP, "R", -0.65)}, "HandLead.L": poses.wand((-1.30, -1.35, 5.30), (-0.20, 0.10, 0.95), poses.HOLDING_PALM), "Body": dict(turn=(1, 0, 1))})
    hit = r(a.struck(poses.STRIKING, SLAB_AT, STRIKE_WAY, 0.5))
    after_hit = of("flick", {"Head": dict(turn=(4, -4, 22), gape=6), "HandLead.L": {**poses.FLICKING["HandLead.L"], **wand((-1.12, -2.16, 5.40), (-0.42, -0.88, -0.10), poses.PALM_OVER)}})
    played("flick", [(0, s["holding"], ""), (0.15, tossing, ""), (0.33, s["windup"], "burst"), (0.38, s["windup"], ""), (0.51, hit, "gather"), (0.72, after_hit, "burst"), (1.1, s["flick"], ""), (1.4, s["flick"], "")], "hand", strike=0.56)
    played("flick_back", [(0, s["flick"], ""), (0.45, out_of_pouch, ""), (0.85, s["holding"], ""), (1.0, s["holding"], "")], "hand")

    offered = of("present", {"HandLead.L": {**poses.PRESENTING["HandLead.L"], **left_out}})
    played("present_in", [(0, s["relaxed"], ""), (0.30, offered, ""), (0.80, s["present"], "past"), (1.0, s["present"], "")], "pocket")
    breathing("present", poses.PRESENTING, 3.0, "pocket", lambda w: {"HandLead.L": dict(place=raised(poses.PRESENTING, "L", 0.05 * math.sin(w)))})
    at, way, palm = IN_POUCH["L"]
    entering = of("relaxed", {"HandLead.L": {**RELAXED["HandLead.L"], "place": (tuple(np.array(at) - 0.55 * np.array(unit(way)) + (-0.10, 0, 0)), way, palm)}})
    leaving = of("relaxed", {"HandLead.R": {**RELAXED["HandLead.R"], **beside_pouch("R")}})
    played("present_out", [(0, s["present"], ""), (0.40, offered, ""), (0.62, entering, ""), (0.88, s["relaxed"], ""), (1.0, s["relaxed"], "")], "pocket")
    feet = {n: (s["resolve"] if n.endswith("L") else s["relaxed"])[n] for n in ("Foot.L", "KneeLead.L", "Foot.R", "Heel.R", "KneeLead.R")}
    rising = {**poses.blend(leaving, s["resolve_near"], 0.5), **feet, "HandLead.R": risen}
    played("resolve_in", [(0, s["relaxed"], ""), (0.38, leaving, ""), (0.70, rising, ""), (1.02, s["resolve_near"], ""), (1.34, s["resolve"], ""), (1.58, of("resolve", {"Head": dict(turn=(-2, 5, 0), gape=0)}), ""), (2.1, s["resolve"], ""), (2.5, s["resolve"], "")], "pocket", crossed=1.02, touch=1.36)
    breathing("resolve", a.at_glasses(poses.RESOLVING), 3.0, "pocket", quiet=True)
    return out


def raised(pose, side, z):
    at, way, palm = pose[f"HandLead.{side}"]["place"]
    return (at[0], at[1], at[2] + z), way, palm


def ready_for_inspect(a):
    return a.of("holding", {"HandLead.R": {**RELAXED["HandLead.R"], **beside_pouch("R")}, "Body": dict(turn=(5, 2, 0)), "Head": dict(turn=(6, 0, 4), gape=0)})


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

