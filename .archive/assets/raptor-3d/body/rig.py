"""Puts head, bones and clothes on one skeleton of controls: rig.py <velo-head.blend> <folder> <out.blend>.

Animator's controls are the coloured shapes in the `Controls` bone collection. Everything else follows from them.
"""
import math
import pathlib
import pickle
import sys
import bpy
import numpy as np
from mathutils import Matrix, Vector
from scipy.spatial import cKDTree

sys.path[:0] = [str(pathlib.Path(__file__).parents[1])]
import pointer  # noqa: E402
import poses  # noqa: E402
from plan import ARM, DORSAL, FINGERS, HEAD_AT, HEAD_JOINT, HEAD_SIZE, LEG, NECK, TAIL, TAIL_JOINTS, TOES, Frame, frames  # noqa: E402

F = frames()
SIDES = (("R", 1), ("L", -1))
# spread, roll, then a bend per bone; from pointer.py: around the pointer, and tip to tip of thumb and first finger
CLOSED = {"I": (-12.2, -3.0, -4.0, 83.5, 55.8), "II": (-11.3, 9.8, 23.4, 88.0, 46.6), "III": (-11.6, 10.0, 44.5, 88.0, 43.9), "T": (-2.6, 10.4, 2.8, 9.4, 21.5)}
PINCHED = {"I": (4.3, -10.0, 20.6, 46.4, 36.4), "T": (-3.0, 17.2, 15.0, 27.9, 21.1)}
GAINS = (0.9, 1.1, 0.9)
FLEXIBLE = 6
HEAD_PIVOT = F[f"Cervical.{NECK:02d}"].to
CHEST = F[f"Dorsal.{FLEXIBLE + 1:02d}"].at


def mirrored(frame, s):
    """The same segment on the other side, with axes that stay right-handed: x turns over, so bends keep their sign."""
    if s == 1:
        return frame
    m = np.array([1, -1, 1])
    f = Frame(frame.at * m, frame.to * m, frame.axes[2] * m)
    return f


def in_hand(hand, angle, lift=0.0):
    """Frame of the pointer in the left hand."""
    way, place = pointer.lean(angle) * (-1, 1, 1), np.array(pointer.PALM_AT) * (-1, 1, 1) + (0, 0, lift)
    at = hand.world(place)
    return Frame(at, at + 0.4 * (way @ hand.axes), hand.axes[2])


class Builder:
    def __init__(self, scene):
        self.data = bpy.data.armatures.new("VeloRig")
        self.o = bpy.data.objects.new("VeloRig", self.data)
        scene.collection.objects.link(self.o)
        bpy.context.view_layer.objects.active = self.o
        self.o.select_set(True)
        bpy.ops.object.mode_set(mode="EDIT")
        self.controls, self.deform = [], []

    def bone(self, name, at, to, front, parent=None, control=None, connect=False):
        b = self.data.edit_bones.new(name)
        b.head, b.tail = Vector(at), Vector(to)
        b.align_roll(Vector(front))
        if parent:
            b.parent = self.data.edit_bones[parent]
            b.use_connect = connect
        b.use_deform = control is None
        if control:
            self.controls.append((name, control))
        else:
            self.deform.append(name)

    def segment(self, name, f, parent, **k):
        self.bone(name, f.at, f.to, f.axes[2], parent, **k)


def build(scene):
    b = Builder(scene)
    up = np.array([0, 0, 1.0])
    b.bone("Root", (0, 0, 0), (-0.8, 0, 0), up, control=("Square", 1.5))
    b.bone("Hips", (0.33, 0, 3.55), (0.33, 0, 4.05), (1, 0, 0), "Root", control=("Square", 1.05))
    b.bone("Body", (0.33, 0, 4.0), (0.33, 0, 4.5), (1, 0, 0), "Hips", control=("Circle", 1.15))
    b.data.edit_bones["Hips"].use_deform = True
    last = "Hips"
    for i in range(1, FLEXIBLE + 1):
        b.segment(f"Dorsal.{i:02d}", F[f"Dorsal.{i:02d}"], last)
        last = f"Dorsal.{i:02d}"
    b.bone("Chest", CHEST, F[f"Dorsal.{DORSAL:02d}"].to, (1, 0, 0), last)
    b.bone("Neck", F["Cervical.01"].at, F["Cervical.04"].at, (1, 0, 0), "Chest", control=("Circle", 0.62))
    b.bone("Head", HEAD_PIVOT, HEAD_PIVOT + (-0.9, 0, 0), up, "Chest", control=("Circle", 0.95))
    last = "Chest"
    for i in range(1, NECK + 1):
        b.segment(f"Cervical.{i:02d}", F[f"Cervical.{i:02d}"], last)
        last = f"Cervical.{i:02d}"
    b.bone("Skull", HEAD_PIVOT, HEAD_PIVOT + (-0.6, 0, 0), up, last)
    last = "Hips"
    for i in range(1, TAIL + 1):
        b.segment(f"Caudal.{i:02d}", F[f"Caudal.{i:02d}"], last)
        last = f"Caudal.{i:02d}"
    for k, i in enumerate(TAIL_JOINTS, 1):
        f = F[f"Caudal.{i:02d}"]
        b.bone(f"Tail.{k}", f.at, f.at + f.axes[1] * 0.35, f.axes[2], "Hips" if k == 1 else f"Caudal.{i - 1:02d}", control=("Circle", (0.42, 0.36, 0.30, 0.24, 0.18)[k - 1]))
    for side, s in SIDES:
        m = np.array([1, s, 1])
        g = lambda n: mirrored(F[n], s)
        b.segment(f"UpperArm.{side}", g("UpperArm"), "Chest")
        b.segment(f"Forearm.{side}", g("Forearm"), f"UpperArm.{side}", connect=True)
        b.segment(f"Hand.{side}", g("Hand"), f"Forearm.{side}")
        h = g("Hand")
        b.bone(f"HandLead.{side}", h.at, h.at + h.axes[1] * 0.5, h.axes[2], "Body", control=("Cube", 0.30))
        e = np.array(ARM["elbow"]) * m
        b.bone(f"ElbowLead.{side}", e + (1.1, 0, 0), e + (1.35, 0, 0), up, "Body", control=("Ball", 0.12))
        for n, d in FINGERS.items():
            last = f"Hand.{side}"
            for i in range(1, len(d["bones"]) + 1):
                b.segment(f"Finger.{n}.{i}.{side}", g(f"Finger.{n}.{i}"), last)
                last = f"Finger.{n}.{i}.{side}"
        if side == "L":
            f = in_hand(h, pointer.HOLD_ANGLE)
            b.segment("Pointer", f, "Hand.L")
            last, at = "Pointer", f.at + pointer.TOP * f.axes[1]
            for i in range(1, len(pointer.SECTIONS) + 1):
                b.bone(f"Pointer.{i}", at, at + 0.2 * f.axes[1], f.axes[2], last)
                last = f"Pointer.{i}"
            b.bone("PointerTip", at + 0.012 * f.axes[1], at + 0.112 * f.axes[1], f.axes[2], last)
        b.segment(f"Thigh.{side}", g("Thigh"), "Hips")
        b.segment(f"Shin.{side}", g("Shin"), f"Thigh.{side}", connect=True)
        b.segment(f"Instep.{side}", g("Instep"), f"Shin.{side}", connect=True)
        ball, ankle = np.array(LEG["ball"]) * m, np.array(LEG["ankle"]) * m
        b.bone(f"Foot.{side}", ball * (1, 1, 0), ball * (1, 1, 0) + (-0.95, 0, 0), up, "Root", control=("Square", 0.62))
        b.bone(f"Heel.{side}", ball, ankle, g("Instep").axes[2], f"Foot.{side}", control=("Circle", 0.34))
        b.bone(f"HeelTip.{side}", ankle, ankle + (0, 0, 0.12), (1, 0, 0), f"Heel.{side}")
        b.data.edit_bones[f"HeelTip.{side}"].use_deform = False
        i = g("Instep")
        b.bone(f"InstepAim.{side}", i.at, i.at + i.axes[1] * 0.3, i.axes[2], f"Heel.{side}")
        b.data.edit_bones[f"InstepAim.{side}"].use_deform = False
        k = np.array(LEG["knee"]) * m
        b.bone(f"KneeLead.{side}", k + (-1.5, 0, 0), k + (-1.75, 0, 0), up, "Hips", control=("Ball", 0.12))
        b.bone(f"Toes.{side}", ball, ball + (-0.4, 0, 0), up, f"Foot.{side}")
        for n, d in TOES.items():
            last = f"Toes.{side}"
            for i in range(1, len(d["bones"]) + 1):
                b.segment(f"Toe.{n}.{i}.{side}", g(f"Toe.{n}.{i}"), last)
                last = f"Toe.{n}.{i}.{side}"
        b.bone(f"Drawstring.{side}", (-0.40, 0.21 * s, 6.05), (-0.60, 0.24 * s, 5.2), (-1, 0, 0), "Chest", control=("Circle", 0.09))
        b.data.edit_bones[f"Drawstring.{side}"].use_deform = True
    bpy.ops.object.mode_set(mode="POSE")
    wire(b)
    dress_controls(b)
    bpy.ops.object.mode_set(mode="OBJECT")
    return b.o


def share(pose, name, lead, part, axes="XYZ"):
    """The bone takes a part of its control's turn, read in the control's own axes."""
    c = pose[name].constraints.new("COPY_ROTATION")
    c.name = f"{lead} x {part:.3f}"
    c.target, c.subtarget = bpy.data.objects["VeloRig"], lead
    c.owner_space, c.target_space, c.mix_mode, c.influence = "LOCAL", "LOCAL", "ADD", part
    c.euler_order = "XYZ"


def prop(bone, name, value, low, high, text):
    bone[name] = float(value)
    bone.id_properties_ui(name).update(min=float(low), max=float(high), soft_min=float(low), soft_max=float(high), description=text)


def drive(target, path, index, expression, **reads):
    d = (target.driver_add(path, index) if index is not None else target.driver_add(path)).driver
    d.type = "SCRIPTED"
    for k, (owner, where) in reads.items():
        v = d.variables.new()
        v.name = k
        v.targets[0].id = owner
        v.targets[0].data_path = where
    d.expression = expression


def wire(b):
    o, pose = b.o, b.o.pose.bones
    for p in pose:
        p.rotation_mode = "XYZ"
    for i in range(1, FLEXIBLE + 1):
        share(pose, f"Dorsal.{i:02d}", "Body", 1 / FLEXIBLE)
    weight = np.array([0.6, 0.8, 1, 1.1, 1.2, 1.2, 1.15, 1.1, 1.0, 0.85])
    for i, w in enumerate(weight / weight.sum(), 1):
        share(pose, f"Cervical.{i:02d}", "Neck", float(w))
    pose["Head"].custom_shape_transform = None
    for i in range(6, NECK + 1):
        c = pose[f"Cervical.{i:02d}"].constraints.new("TRANSFORM")
        c.name = "Head x 0.08"
        c.target, c.subtarget = o, "Head"
        c.owner_space = c.target_space = "LOCAL"
        c.map_from = c.map_to = "ROTATION"
        c.mix_mode_rot = "ADD"
        k = 0.08
        # head: x nods sideways axis differs: head y points forward, z up; neck y points up, z back
        for axis, source, sign in (("x", "X", 1), ("y", "Z", 1), ("z", "Y", -1)):
            setattr(c, f"map_to_{axis}_from", source)
            setattr(c, f"from_min_{source.lower()}_rot", -math.pi)
            setattr(c, f"from_max_{source.lower()}_rot", math.pi)
            setattr(c, f"to_min_{axis}_rot", -math.pi * k * sign)
            setattr(c, f"to_max_{axis}_rot", math.pi * k * sign)
    c = pose["Skull"].constraints.new("COPY_ROTATION")
    c.target, c.subtarget, c.owner_space, c.target_space, c.mix_mode, c.influence = o, "Head", "LOCAL", "LOCAL", "REPLACE", 0.60
    prop(pose["Head"], "gape", 0, 0, 48, "Jaw opening in degrees")
    prop(pose["Head"], "sparkle", 0, 0, 1, "Runs a glint across the lenses")
    for shape in poses.SHAPES:
        prop(pose["Root"], shape, 0, 0, 1, "Cloth settled for this pose")
    first = (*TAIL_JOINTS, TAIL + 1)
    for k in range(len(TAIL_JOINTS)):
        own = range(first[k], first[k + 1])
        for i in own:
            share(pose, f"Caudal.{i:02d}", f"Tail.{k + 1}", 1 / len(own))
    for side, s in SIDES:
        hand, lead = pose[f"Hand.{side}"], pose[f"HandLead.{side}"]
        prop(lead, "ik", 0, 0, 1, "0: turn the arm bones. 1: the arm follows this control")
        for n in FINGERS:
            prop(lead, f"curl_{n}", 0, -40, 80, f"Bends finger {n}, degrees per joint")
            prop(lead, f"spread_{n}", 0, -30, 30, f"Moves finger {n} sideways")
            prop(lead, f"knuckle_{n}", 0, -40, 90, f"Bends finger {n} at its first joint alone, degrees")
            prop(lead, f"grip_{n}", 0, 0, 1, f"Closes finger {n} around the pointer")
        prop(lead, "roll_T", 0, -40, 40, "Turns the thumb about itself")
        prop(lead, "pinch", 0, 0, 1, "Brings the tips of thumb and first finger together")
        ik = pose[f"Forearm.{side}"].constraints.new("IK")
        ik.target, ik.subtarget, ik.pole_target, ik.pole_subtarget, ik.chain_count = o, lead.name, o, f"ElbowLead.{side}", 2
        ik.use_stretch = False
        drive(ik, "influence", None, "ik", ik=(o, f'pose.bones["{lead.name}"]["ik"]'))
        turn = hand.constraints.new("COPY_ROTATION")
        turn.target, turn.subtarget = o, lead.name
        drive(turn, "influence", None, "ik", ik=(o, f'pose.bones["{lead.name}"]["ik"]'))
        for n, d in FINGERS.items():
            for i in range(1, len(d["bones"]) + 1):
                p = pose[f"Finger.{n}.{i}.{side}"]
                gain = GAINS[i - 1]
                g = o, f'pose.bones["{lead.name}"]["grip_{n}"]'
                q = o, f'pose.bones["{lead.name}"]["pinch"]'
                held, met = ([math.radians(a) for a in way.get(n, (0,) * 5)] for way in (CLOSED, PINCHED))
                reads = dict(c=(o, f'pose.bones["{lead.name}"]["curl_{n}"]'), g=g, q=q)
                first = dict(k=(o, f'pose.bones["{lead.name}"]["knuckle_{n}"]')) if i == 1 else {}
                drive(p, "rotation_euler", 0, f"c*{math.radians(gain):.5f}+g*{held[i + 1]:.5f}+q*{met[i + 1]:.5f}" + (f"+k*{math.radians(1):.5f}" if i == 1 else ""), **reads, **first)
                if i == 1:
                    rolled = dict(r=(o, f'pose.bones["{lead.name}"]["roll_T"]')) if n == "T" else {}
                    drive(p, "rotation_euler", 1, f"g*{held[1] * s:.5f}+q*{met[1] * s:.5f}" + (f"+r*{math.radians(s):.5f}" if rolled else ""), g=g, q=q, **rolled)
                    drive(p, "rotation_euler", 2, f"c*{math.radians(s):.5f}+g*{held[0] * s:.5f}+q*{met[0] * s:.5f}", c=(o, f'pose.bones["{lead.name}"]["spread_{n}"]'), g=g, q=q)
        foot = pose[f"Foot.{side}"]
        prop(foot, "toes", 0, -30, 40, "Bends the two standing toes at the knuckle, degrees")
        prop(foot, "sickle", 0, -40, 40, "Lowers (+) or lifts (-) the sickle claw")
        ik = pose[f"Shin.{side}"].constraints.new("IK")
        ik.target, ik.subtarget, ik.pole_target, ik.pole_subtarget, ik.chain_count = o, f"HeelTip.{side}", o, f"KneeLead.{side}", 2
        c = pose[f"Instep.{side}"].constraints.new("COPY_ROTATION")
        c.target, c.subtarget = o, f"InstepAim.{side}"
        for n in ("III", "IV"):
            drive(pose[f"Toe.{n}.1.{side}"], "rotation_euler", 0, f"-t*{math.radians(1):.5f}", t=(o, f'pose.bones["{foot.name}"]["toes"]'))
        for i in (1, 2, 3):
            drive(pose[f"Toe.II.{i}.{side}"], "rotation_euler", 0, f"-t*{math.radians((0.3, 1, 0.6)[i - 1]):.5f}", t=(o, f'pose.bones["{foot.name}"]["sickle"]'))
    stick = pose["Pointer"]
    prop(stick, "pocketed", 1, 0, 1, "1: the pointer rests in the pouch. 0: it is in the left hand")
    prop(stick, "extend", 0, 0, 1, "Slides the sections out")
    prop(stick, "light", 0, 0, 1, "Brightness of the tip")
    reads = dict(e=(o, 'pose.bones["Pointer"]["extend"]'))
    n = len(pointer.SECTIONS)
    for i in range(1, n + 1):
        drive(pose[f"Pointer.{i}"], "location", 1, f"{pointer.TRAVEL}*min(1,max(0,e*{n}-{i - 1}))", **reads)


def pocket(o):
    """Marks the place in the pouch where the relaxed left hand holds the pointer."""
    poses.apply(o, poses.resolved(o, poses.RELAXED))
    hand = o.pose.bones["Hand.L"]
    turned = np.array(hand.matrix)
    here = Frame(turned[:3, 3], turned[:3, 3] + turned[:3, 1], turned[:3, 2])
    f = in_hand(here, pointer.POCKET_ANGLE, pointer.POCKET_LIFT)
    place = np.eye(4)
    place[:3, :3], place[:3, 3] = f.axes.T, f.at
    waist = o.pose.bones["Dorsal.03"]
    rest = waist.bone.matrix_local @ waist.matrix.inverted() @ Matrix(place)
    poses.apply(o, poses.resolved(o, poses.NEUTRAL))
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode="EDIT")
    b = o.data.edit_bones.new("PointerPocket")
    b.head, b.tail, b.parent = (0, 0, 0), (0, 0.4, 0), o.data.edit_bones["Dorsal.03"]
    b.matrix, b.use_deform = rest, False
    bpy.ops.object.mode_set(mode="OBJECT")
    c = o.pose.bones["Pointer"].constraints.new("COPY_TRANSFORMS")
    c.target, c.subtarget = o, "PointerPocket"
    drive(c, "influence", None, "p", p=(o, 'pose.bones["Pointer"]["pocketed"]'))
    o.data.collections["Bones"].assign(o.data.bones["PointerPocket"])


def add_pointer(rig):
    home = collection("Pointer")
    for name, (bone, kind, v, f) in pointer.solids().items():
        o = mesh_object(name, v, f, home)
        o.matrix_world = rig.matrix_world @ rig.data.bones[bone].matrix_local
        o["pointer"] = kind
        bpy.context.view_layer.update()
        hang(o, rig, bone)
        if kind == "PointerLight":
            o["light"] = 0.0
            drive(o, '["light"]', None, "v", v=(rig, 'pose.bones["Pointer"]["light"]'))


def poles(o):
    """Finds the pole angle that leaves the neutral stance untouched."""
    pose = o.pose.bones
    for name, hold in (("Shin", None), ("Forearm", "HandLead")):
        for side, _ in SIDES:
            p = pose[f"{name}.{side}"]
            c = next(k for k in p.constraints if k.type == "IK")
            if hold:
                pose[f"{hold}.{side}"]["ik"] = 1.0
            best = None
            upper = p.parent
            for a in list(range(-180, 180, 15)):
                c.pole_angle = math.radians(a)
                o.update_tag()
                bpy.context.view_layer.update()
                off = (upper.tail - upper.bone.tail_local).length
                best = min(best or (9, 0), (off, a))
            lo, hi = best[1] - 15, best[1] + 15
            for _ in range(18):
                a, b = lo + (hi - lo) * 0.38, lo + (hi - lo) * 0.62
                errors = []
                for x in (a, b):
                    c.pole_angle = math.radians(x)
                    o.update_tag()
                    bpy.context.view_layer.update()
                    errors.append((upper.tail - upper.bone.tail_local).length)
                lo, hi = (lo, b) if errors[0] < errors[1] else (a, hi)
            c.pole_angle = math.radians((lo + hi) / 2)
            if hold:
                pose[f"{hold}.{side}"]["ik"] = 0.0
            o.update_tag()
            bpy.context.view_layer.update()
            print(f"{name}.{side} pole {math.degrees(c.pole_angle):.1f}, elbow or knee off by {min(errors):.4f}")


def dress_controls(b):
    shapes = bpy.data.collections.new("ControlShapes")
    bpy.context.scene.collection.children.link(shapes)
    shapes.hide_viewport = shapes.hide_render = True
    k = np.linspace(0, 2 * np.pi, 33)[:-1]
    ring = [(math.cos(a), 0, math.sin(a)) for a in k]
    loop = [(i, (i + 1) % 32) for i in range(32)]
    make = {
        "Circle": (ring, loop),
        "Square": ([(-1, 0, -1), (1, 0, -1), (1, 0, 1), (-1, 0, 1)], [(0, 1), (1, 2), (2, 3), (3, 0)]),
        "Cube": ([(x, y, z) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)], [(0, 1), (2, 3), (4, 5), (6, 7), (0, 2), (1, 3), (4, 6), (5, 7), (0, 4), (1, 5), (2, 6), (3, 7)]),
        "Ball": (ring + [(0, c, s) for c, _, s in ring] + [(c, s, 0) for c, _, s in ring], loop + [(a + 32, c + 32) for a, c in loop] + [(a + 64, c + 64) for a, c in loop]),
    }
    for n, (v, e) in make.items():
        me = bpy.data.meshes.new("Shape." + n)
        me.from_pydata(v, e, [])
        shapes.objects.link(bpy.data.objects.new("Shape." + n, me))
    groups = {n: b.data.collections.new(n) for n in ("Controls", "Bones")}
    leads = dict(b.controls)
    for p in b.o.pose.bones:
        lead = leads.get(p.name)
        direct = p.name.startswith(("UpperArm", "Forearm", "Hand.", "Chest")) or p.name == "Pointer"
        groups["Controls" if lead or direct else "Bones"].assign(p.bone)
        if lead:
            p.custom_shape = bpy.data.objects["Shape." + lead[0]]
            p.custom_shape_scale_xyz = (lead[1],) * 3
            p.use_custom_shape_bone_size = False
            if lead[0] == "Square" and p.name.startswith(("Root", "Foot")):
                p.custom_shape_rotation_euler = (math.pi / 2, 0, 0)
        p.color.palette = "THEME09" if p.name.endswith(".R") else "THEME01" if p.name.endswith(".L") else "THEME04"
    groups["Bones"].is_visible = False


OWNER = {"Femur": "Thigh", "Tibia": "Shin", "Fibula": "Shin", "Humerus": "UpperArm", "Ulna": "Forearm", "Radius": "Forearm", "Carpus": "Hand", "Palm": "Hand"}


def owner(name, side):
    head = name.split(".")[0]
    if head in ("Sacrum", "Ilium"):
        return "Hips"
    if head in ("Scapula", "Furcula", "Sternum"):
        return "Chest"
    if head in ("Dorsal", "Rib"):
        i = int(name.split(".")[1])
        return f"Dorsal.{i:02d}" if i <= FLEXIBLE else "Chest"
    if head in ("Cervical", "Caudal"):
        return name
    if head == "Metatarsal":
        return "Instep." + side
    return f"{OWNER.get(head, name)}.{side}"


def collection(name, home=None):
    c = bpy.data.collections.new(name)
    (home or bpy.context.scene.collection).children.link(c)
    return c


def mesh_object(name, v, f, home):
    me = bpy.data.meshes.new(name)
    me.from_pydata(np.asarray(v).tolist(), [], f)
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    o = bpy.data.objects.new(name, me)
    home.objects.link(o)
    return o


def hang(o, rig, bone):
    """Fixes a rigid object to a bone without moving it."""
    world = o.matrix_world.copy()
    o.parent, o.parent_type, o.parent_bone = rig, "BONE", bone
    b = rig.data.bones[bone]
    o.matrix_parent_inverse = (rig.matrix_world @ b.matrix_local @ Matrix.Translation((0, b.length, 0))).inverted()
    o.matrix_basis = world


def add_bones(rig, folder):
    home = collection("Skeleton")
    sets = {n: collection(n, home) for n in ("Neck and back", "Ribs and girdles", "Arms", "Legs", "Tail")}
    where = dict(Cervical="Neck and back", Dorsal="Neck and back", Sacrum="Neck and back", Rib="Ribs and girdles", Sternum="Ribs and girdles", Furcula="Ribs and girdles",
                 Scapula="Ribs and girdles", Ilium="Ribs and girdles", Caudal="Tail", Femur="Legs", Tibia="Legs", Fibula="Legs", Metatarsal="Legs", Toe="Legs")
    n = 0
    for name, b in pickle.load(open(folder / "bones.pkl", "rb")).items():
        for side, s in SIDES if b["pair"] else (("", 1),):
            v = b["frame"].world(b["points"]) * (1, s, 1)
            at = v.mean(0)
            o = mesh_object(f"{name}.{side}" if side else name, v - at, [q if s == 1 else q[::-1] for q in b["faces"]], sets[where.get(name.split(".")[0], "Arms")])
            o.location = at
            bpy.context.view_layer.update()
            o.modifiers.new("Smooth", "SUBSURF").render_levels = 1
            o.modifiers["Smooth"].levels = 0
            hang(o, rig, owner(name, side))
            n += 1
    return n


def thick_at_the_rims(o, part):
    """The inner side shows only at the openings; further in, a thick sheet would push through its own folds."""
    v, f = part["points"], np.array(part["faces"])
    e, count = np.unique(np.sort(np.concatenate([f[:, [k, (k + 1) % 4]] for k in range(4)]), axis=1), axis=0, return_counts=True)
    away = cKDTree(v[np.unique(e[count == 1])]).query(v)[0]
    g = o.vertex_groups.new(name="thick")
    for i, x in enumerate(1 - 0.9 * np.clip((away - 0.25) / 0.2, 0, 1)):
        g.add([i], float(x), "REPLACE")
    return g


def facing(v, faces):
    """Where every point of the cloth looks in the neutral stance; the weave is laid out by it."""
    out = np.zeros_like(v)
    for f in faces:
        n = np.cross(v[f[2]] - v[f[0]], v[f[-1]] - v[f[1]])
        out[list(f)] += n
    return out / np.maximum(np.linalg.norm(out, axis=1), 1e-12)[:, None]


def add_clothes(rig, folder):
    data = pickle.load(open(folder / "garments.pkl", "rb"))
    home = collection("Clothes")
    sets = {n: collection(n, home) for n in ("Hoodie", "Shorts")}
    for name, p in data["parts"].items():
        o = mesh_object(name, p["points"], p["faces"], sets[p["garment"]])
        w = p["weights"]
        for j, bone in enumerate(data["bones"]):
            on = np.nonzero(w[:, j] > 0.002)[0]
            if len(on):
                g = o.vertex_groups.new(name=bone)
                for i in on:
                    g.add([int(i)], float(w[i, j]), "REPLACE")
        if p["uv"] is not None:
            o.data.uv_layers.new(name="UVMap").data.foreach_set("uv", p["uv"].astype("f").ravel())
        if p["second"]:
            o["second"] = p["second"][0]
            o.data.polygons.foreach_set("material_index", p["second"][1].astype("i"))
        o["cloth"] = p["material"]
        for key, value in (("rest", p["points"]), ("facing", facing(p["points"], p["faces"]))):
            o.data.attributes.new(key, "FLOAT_VECTOR", "POINT").data.foreach_set("vector", np.asarray(value, "f").ravel())
        a = o.modifiers.new("Rig", "ARMATURE")
        a.object = rig
        if p["thick"]:
            t = o.modifiers.new("Cloth", "SOLIDIFY")
            t.thickness, t.offset, t.use_even_offset = p["thick"], -1.0 if name in ("Hoodie", "Shorts") else 1.0, False
            if name == "Hoodie":
                t.vertex_group = thick_at_the_rims(o, p).name
        if p["smooth"]:
            q = o.modifiers.new("Smooth", "SUBSURF")
            q.levels, q.render_levels = 0, p["smooth"]
        o.parent = rig


def join_head(rig):
    raptor, head = bpy.data.objects["Raptor"], bpy.data.objects["Head"]
    raptor.location, raptor.scale = HEAD_PIVOT + HEAD_SIZE * (HEAD_AT - HEAD_JOINT), (HEAD_SIZE,) * 3
    bpy.context.view_layer.update()
    hang(raptor, rig, "Skull")
    for k in ("gape", "sparkle"):
        drive(head, f'["{k}"]', None, "v", v=(rig, f'pose.bones["Head"]["{k}"]'))


if __name__ == "__main__":
    source, folder, target = sys.argv[1], pathlib.Path(sys.argv[2]), sys.argv[3]
    bpy.ops.wm.open_mainfile(filepath=source)
    rig = build(bpy.context.scene)
    poles(rig)
    join_head(rig)
    pocket(rig)
    add_pointer(rig)
    n = add_bones(rig, folder)
    add_clothes(rig, folder)
    import wardrobe
    wardrobe.dress()
    bpy.ops.wm.save_as_mainfile(filepath=target, compress=True)
    print(n, "bones of the body,", len(rig.data.bones), "rig bones, saved", target)
