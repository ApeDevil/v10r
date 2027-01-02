"""The review film, picture by picture, from `shots.py`: film.py <rigged.blend> <acts> <worn> <mark.npz> <out> <shot,shot|all>.

<worn> holds one cloth file per act. Settings: SHARE=i/n SP=samples SCALE EVERY=n LESS LIST=another shot list. A seventh value in a shot is its speed.
Fast movement is rendered as a few moments of the exposure; optical flow (opencv-python-headless) fills the way between them.
"""

import sys, os, time, bpy, importlib.util, numpy as np
import cv2
from PIL import Image
import pathlib
from scipy.ndimage import gaussian_filter

B = str(pathlib.Path(__file__).parent)
sys.path[:0] = [B]
s = importlib.util.spec_from_file_location("br", B + "/render.py")
r = importlib.util.module_from_spec(s)
s.loader.exec_module(r)
import closet, performing, hologram, poses
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view as see

E = os.environ.get
blend, acts, worn, mark, out, want = sys.argv[1:7]
fps = 30.0
os.makedirs(out, exist_ok=True)
SHOTS = importlib.import_module(E("LIST", "shots")).S
SC = float(E("SCALE", "1"))
W, H = int(1920 * SC), int(1080 * SC)
SP = int(E("SP", "4"))
bpy.ops.wm.open_mainfile(filepath=blend)
rig = bpy.data.objects["VeloRig"]
rig.animation_data.action = None
c = closet.Closet(worn, mark, 1)
shots = [x for x in SHOTS if want == "all" or x[0] in want.split(",")]
A = {a: performing.unpacked(f"{acts}/{a}.npz") for a in {x[1] for x in shots} | {"leap", "show"}}
sc = bpy.context.scene
st = r.Stage(sc, (W, H), SP)
st.lighten()
k = sc.cycles
k.use_light_tree = False
k.use_adaptive_sampling = False
if E("LESS"):
    k.max_bounces, k.diffuse_bounces, k.glossy_bounces = 2, 1, 2
k.denoising_quality = E("DQ", "FAST")
if E("PF"):
    k.denoising_prefilter = E("PF")
glow = hologram.Hologram(rig, sc, A)
RM = rig.data.bones["Root"].matrix_local.to_3x3()


def pace(shot):
    return shot[6] if len(shot) > 6 else 1.0


def root(x):
    return np.array(RM @ x["Root"][0]) if "Root" in x else np.zeros(3)


def cam(keys, t, how):
    T = [q[0] for q in keys]
    u = min(1, max(0, (t - T[0]) / (T[-1] - T[0])))

    a = np.array(keys[0][1:])
    b = np.array(keys[-1][1:])
    if len(keys) == 3:
        i = 0 if t < T[1] else 1
        a, b = np.array(keys[i][1:]), np.array(keys[i + 1][1:])
        u = (t - T[i]) / (T[i + 1] - T[i])
        u = u * u * (3 - 2 * u)
    return a + (b - a) * min(1, max(0, u))


def state(act, f):
    S = A[act]
    f = min(max(f, 0), len(S) - 1)
    return r.between(S, f)


SKEL = [n for n in ("Skull", "Hand.R", "Hand.L", "Forearm.R", "Forearm.L", "Chest", "Foot.L", "Foot.R", "Caudal.25", "Shin.L", "Shin.R", "PointerTip") if n in rig.pose.bones]


def spots():
    return np.array([[*see(sc, st.camera, rig.matrix_world @ rig.pose.bones[n].matrix.translation)][:2] for n in SKEL]) * [W, H]


SPOT = (0, 0)


def place(sh, t):
    global SPOT
    name, act, t0, t1, keys, how, *_ = sh
    x = state(act, t * 60)
    a, u, X, Y, Z, far = cam(keys, t, how)
    o = root(x) if how == "walk" else np.zeros(3)
    if how == "walk":
        o = (root(state(act, t * 60 - 8)) + root(state(act, t * 60 + 8))) / 2
    c.frame(act, t * 60)
    SPOT = (float(o[0]), float(o[1]))
    st.show(x, float(a), float(u), (float(X + o[0]), float(Y + o[1]), float(Z)), float(far))
    glow.show(act, t)
    bpy.context.view_layer.update()


def box():
    """What of the picture the figure and its shadow can reach."""
    bpy.context.evaluated_depsgraph_get()
    P = []
    for o in bpy.data.objects:
        if o.type == "MESH" and not o.hide_render and o.name not in ("Floor", "Hologram") and not o.name.startswith("Window"):
            m = o.matrix_world
            if o in c.objects:
                v = np.empty(len(o.data.vertices) * 3, "f")
                o.data.vertices.foreach_get("co", v)
                P.append(v.reshape(-1, 3)[::40])
            else:
                P.append(np.array([m @ Vector(q) for q in o.bound_box]))
    for n in ("Foot.L", "Foot.R"):
        p = np.array(rig.pose.bones[n].matrix.translation)
        P.append(p + np.array([(x, y, 0) for x in (-1.1, 1.1) for y in (-1.1, 1.1)]) * [1, 1, 0] - [0, 0, p[2]])
    if len(glow.points):
        P.append(np.array(glow.points))
    P = np.concatenate(P)
    M = np.array(st.camera.matrix_world.inverted())
    q = P @ M[:3, :3].T + M[:3, 3]
    f = st.camera.data.lens / 36 * W
    z = np.maximum(-q[:, 2], 0.1)
    x = W / 2 + f * q[:, 0] / z
    y = H / 2 + f * q[:, 1] / z
    m = 30 * SC
    return max(0, int(x.min() - m)), min(W, int(x.max() + m)), max(0, int(y.min() - m)), min(H, int(y.max() + m))


def load(p):
    return np.asarray(Image.open(p).convert("RGBA"), np.float32)


tmp = f"{out}/.tmp{os.getpid()}.png"
sc.render.film_transparent = True
sc.render.image_settings.color_mode = "RGBA"
YY, XX = np.mgrid[0:H, 0:W].astype(np.float32)
DITHER = np.random.default_rng(1).uniform(-0.9, 0.9, (H, W, 1)).astype(np.float32)


def studio():
    """A neutral dark room around the camera: a wall that fades out, a matt floor with a pool of light and small marks every two units."""
    M = np.array(st.camera.matrix_world, np.float32)
    f = st.camera.data.lens / 36 * W
    d = np.stack([(XX + 0.5 - W / 2) / f, -(YY + 0.5 - H / 2) / f, -np.ones_like(XX)], -1) @ M[:3, :3].T
    o = M[:3, 3]
    r2 = (XX / W - 0.5) ** 2 * 1.15 + (YY / H - 0.45) ** 2
    wall = 14 + 37 * np.exp(-r2 / 0.12)
    z = np.minimum(d[..., 2], -1e-4)
    k = -o[2] / z
    x, y = o[0] + k * d[..., 0], o[1] + k * d[..., 1]
    c = SPOT
    far = np.hypot(x - c[0], y - c[1])
    pool = 33 * np.exp(-((far / 11) ** 2)) + 11
    wide = np.maximum(0.016, k * 1.0 / f * 1.0)
    u, v = np.abs((x + 1) % 2 - 1), np.abs((y + 1) % 2 - 1)
    a = np.clip(1.6 - u / wide, 0, 1) * (v < 0.13) + np.clip(1.6 - v / wide, 0, 1) * (u < 0.13)
    pool = pool + np.clip(a, 0, 1) * 34 * np.exp(-((far / 13) ** 2)) * np.minimum(1, 0.05 / wide * 0.9 + 0.1)
    floor = (d[..., 2] < -1e-3) * np.exp(-np.maximum(0, far - 9) / 9)
    v = wall * (1 - floor) + np.minimum(pool, 255) * floor
    return v[..., None] * np.array([0.93, 0.99, 1.13], np.float32) + DITHER


def crop(b):
    R = sc.render
    R.use_border = True
    R.use_crop_to_border = True
    R.border_min_x, R.border_max_x, R.border_min_y, R.border_max_y = b[0] / W, b[1] / W, b[2] / H, b[3] / H


GX, GY = np.meshgrid(np.arange(W, dtype=np.float32), np.arange(H, dtype=np.float32))


def smeared(views, between):
    """The light of a whole exposure: the views in linear light, with the way between two of them filled in."""
    if len(views) == 1:
        return views[0]
    linear = [(v / 255) ** 2.2 for v in views]
    gray = [cv2.cvtColor(v.astype(np.uint8), cv2.COLOR_RGB2GRAY) for v in views]
    total, count = 0, 0
    gray = [cv2.LUT(g, (255 * (np.arange(256) / 255) ** 0.6).astype(np.uint8)) for g in gray]
    finder = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
    for a, b, ga, gb in zip(linear, linear[1:], gray, gray[1:]):
        there, back = finder.calc(ga, gb, None), finder.calc(gb, ga, None)
        for k in range(between):
            u = k / between
            x = cv2.remap(a, GX - there[..., 0] * u, GY - there[..., 1] * u, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
            y = cv2.remap(b, GX - back[..., 0] * (1 - u), GY - back[..., 1] * (1 - u), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
            total = total + x * (1 - u) + y * u
            count += 1
    return ((total + linear[-1]) / (count + 1)) ** (1 / 2.2) * 255


def picture(sh, t, p):
    place(sh, t)
    n = 1
    here = spots()
    d = 0.25 / fps * pace(sh)
    poses.apply(rig, state(sh[1], (t + d) * 60))
    mv = np.linalg.norm(spots() - here, axis=1)
    on = (here[:, 0] > -50) & (here[:, 0] < W + 50) & (here[:, 1] > -50) & (here[:, 1] < H + 50)
    far = mv[on].max() if on.any() else 0
    if far > 12 * SC and not E("NOBLUR"):
        n = int(min(4, 2 + far / (22 * SC)))
    views = []
    for i in range(n):
        place(sh, t + (d * i / (n - 1) if n > 1 else 0))
        b = box()
        crop(b)
        big = (b[1] - b[0]) * (b[3] - b[2]) / W / H
        sc.cycles.samples = (SP + 2 if big < 0.42 else SP + 1 if big < 0.66 else SP) if n == 1 else 2 if n < 4 else 1
        sc.cycles.seed = int(t * 1000) % 9973
        sc.render.filepath = tmp
        bpy.ops.render.render(write_still=True)
        im = load(tmp)
        h, w = im.shape[:2]
        y0 = H - b[3]
        x0 = b[0]
        y0 = min(max(0, y0), H - h)
        x0 = min(x0, W - w)
        f = studio()
        k = np.ones((h, w), np.float32)
        m = int(24 * SC)
        ramp = np.linspace(0, 1, m, dtype=np.float32)
        if x0 > 0:
            k[:, :m] *= ramp
        if x0 + w < W:
            k[:, -m:] *= ramp[::-1]
        if y0 > 0:
            k[:m] *= ramp[:, None]
        if y0 + h < H:
            k[-m:] *= ramp[::-1][:, None]
        wide = int(190 * SC)
        thin = np.ones((h, w), np.float32)
        r1 = np.linspace(0, 1, min(wide, w), dtype=np.float32)
        r1 = r1 * r1 * (3 - 2 * r1)
        r2 = np.linspace(0, 1, min(int(60 * SC), h), dtype=np.float32)
        if x0 > 0:
            thin[:, : len(r1)] *= r1
        if x0 + w < W:
            thin[:, -len(r1) :] *= r1[::-1]
        if y0 + h < H:
            thin[-len(r2) :] *= r2[::-1][:, None]
        shade = np.clip(1 - im[..., :3].max(-1) / 10, 0, 1) * (im[..., 3] < 200)
        k = k * (1 - shade + shade * thin)
        al = im[..., 3:] / 255 * k[..., None]
        v = f[y0 : y0 + h, x0 : x0 + w]
        f[y0 : y0 + h, x0 : x0 + w] = v * (1 - al) + im[..., :3] * al
        flat = np.zeros((H, W), np.float32)
        flat[y0 : y0 + h, x0 : x0 + w] = al[..., 0]
        soft = gaussian_filter(flat, 0.9)
        edge = np.clip(np.abs(soft - flat) * 5 + 4 * flat * (1 - flat), 0, 1)[..., None]
        f = f * (1 - edge) + edge * np.stack([gaussian_filter(f[..., q], 0.75) for q in range(3)], -1)
        views.append(np.clip(f, 0, 255))
    f = smeared(views, max(1, round(float(far) / (n - 1) / (2.2 * SC))) if n > 1 else 1)
    Image.fromarray(np.clip(f + 0.5, 0, 255).astype(np.uint8)).save(p, compress_level=3)
    return n, (b[1] - b[0]) * (b[3] - b[2]) / W / H


jobs = []
g = 0
for sh in SHOTS:
    step = pace(sh)
    n = round((sh[3] - sh[2]) * fps / step)
    if sh in shots:
        jobs += [(sh, sh[2] + i * step / fps, i) for i in range(n)]
i, n = map(int, E("SHARE", "0/1").split("/"))
ev = int(E("EVERY", "1"))
for j, (sh, t, f) in enumerate(jobs):
    if ev > 1 and f % ev != ev // 2:
        continue
    if (j // ev if ev > 1 else j) % n != i:
        continue
    p = f"{out}/{sh[0]}-{f:04d}.png"
    if os.path.exists(p):
        continue
    a = time.time()
    q = picture(sh, t, p)
    print("R", sh[0], f, "subs %d area %.2f" % q, "%.1fs" % (time.time() - a), flush=True)
print("end", flush=True)
