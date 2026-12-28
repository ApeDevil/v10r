"""Hand-placed vector drawing kit: smooth outlines, tapered strokes, engraved shading. No tracing."""
import math, random

class Art:
    def __init__(s, box, ink='#111', paper='#fff', seed=7):
        s.box, s.ink, s.paper, s.out, s.n, s.rng = box, ink, paper, [], 0, random.Random(seed)
    def raw(s, x): s.out.append(x)
    def open(s, name, **kw): s.raw(f'<g id="{name}"' + ''.join(f' {k}="{v}"' for k, v in kw.items()) + '>')
    def close(s): s.raw('</g>')
    def save(s, path):
        x, y, w, h = s.box
        open(path, 'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x} {y} {w} {h}">\n' + '\n'.join(s.out) + '\n</svg>\n')

    def fill(s, d, c=None, **kw):
        s.raw(f'<path d="{d}" fill="{c or s.ink}"' + ''.join(f' {k.replace("_","-")}="{v}"' for k, v in kw.items()) + '/>')
    def line(s, d, w, c=None):
        s.raw(f'<path d="{d}" fill="none" stroke="{c or s.ink}" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round"/>')
    def clip(s, d):
        s.n += 1
        s.raw(f'<clipPath id="c{s.n}"><path d="{d}"/></clipPath><g clip-path="url(#c{s.n})">')
    def bone(s, pts, w=5, shade=(5, 5), inner=None, fill=None):
        """Paper shape, ink crescent on the side away from the light, then `inner()` clipped, then outline."""
        d = pts if isinstance(pts, str) else spl(pts)
        s.fill(d, fill or s.paper)
        s.clip(d)
        if shade:
            s.raw(f'<path d="M-900-900H2900V2900H-900Z{d}" fill="{s.ink}" fill-rule="evenodd" transform="translate({-shade[0]} {-shade[1]})"/>')
        if inner: inner()
        s.close()
        s.line(d, w)
    def hole(s, pts, rim=(3, 4), w=0):
        """Opening in bone: ink, with a lit lower lip so it reads as depth."""
        d = spl(pts); s.fill(d)
        if rim:
            s.clip(d)
            s.raw(f'<path d="M-900-900H2900V2900H-900Z{d}" fill="{s.paper}" fill-rule="evenodd" transform="translate({-rim[0]} {-rim[1]})"/>')
            s.close(); s.line(d, w or 2.6)
    def stroke(s, pts, w, c=None, prof='both'):
        s.fill(taper(pts, w, prof), c)
    def ticks(s, edge, t0, t1, n, length, angle, w=3, bend=.18, c=None, env='sin', jit=.18):
        """Engraver's hatch: tapered cuts starting on an edge. angle in degrees, 0 = right, 90 = down."""
        P = sample(edge, 160)
        for i in range(n):
            u = (i + .5) / n
            x, y = P[min(159, int((t0 + (t1 - t0) * u) * 159))]
            e = math.sin(math.pi * u) ** .7 if env == 'sin' else (1 - u if env == 'down' else u if env == 'up' else 1)
            L = length * (.25 + .75 * e) * (1 + s.rng.uniform(-jit, jit))
            a = math.radians(angle(u) if callable(angle) else angle)
            ux, uy = math.cos(a), math.sin(a)
            s.stroke([(x - ux * 3, y - uy * 3), (x + ux * L * .5 - uy * L * bend, y + uy * L * .5 + ux * L * bend), (x + ux * L, y + uy * L)], w, c, 'out')

def _f(v): return f'{v:.1f}'.rstrip('0').rstrip('.')
def _segs(pts, closed):
    n = len(pts); P = [(p[0], p[1]) for p in pts]; C = [len(p) > 2 for p in pts]; S = []
    def dirn(i):
        a, b = P[(i - 1) % n], P[(i + 1) % n]
        if not closed and i == 0: a = P[0]
        if not closed and i == n - 1: b = P[-1]
        la, lb = math.dist(P[i], a) or 1, math.dist(b, P[i]) or 1
        # chord-length weighting keeps short spans from kinking
        dx = (P[i][0]-a[0])/la*lb + (b[0]-P[i][0])/lb*la; dy = (P[i][1]-a[1])/la*lb + (b[1]-P[i][1])/lb*la
        m = math.hypot(dx, dy) or 1; return dx/m, dy/m
    for i in range(n if closed else n - 1):
        j = (i + 1) % n; p, q = P[i], P[j]; L = math.dist(p, q); u = ((q[0]-p[0])/(L or 1), (q[1]-p[1])/(L or 1))
        d0 = u if C[i] else dirn(i); d1 = u if C[j] else dirn(j); k = L * .36
        S.append((p, (p[0]+d0[0]*k, p[1]+d0[1]*k), (q[0]-d1[0]*k, q[1]-d1[1]*k), q))
    return S
def spl(pts, closed=True):
    S = _segs(pts, closed); p = S[0][0]
    return f'M{_f(p[0])} {_f(p[1])}' + ''.join('C' + ' '.join(f'{_f(a)} {_f(b)}' for a, b in g[1:]) for g in S) + ('Z' if closed else '')
def sample(pts, n, closed=False):
    S = _segs(pts, closed); fine = []
    for a, b, c, d in S:
        for k in range(24):
            t = k / 24; m = 1 - t
            fine.append(tuple(m**3*a[i] + 3*m*m*t*b[i] + 3*m*t*t*c[i] + t**3*d[i] for i in (0, 1)))
    fine.append(S[-1][3]); L = [0]
    for i in range(1, len(fine)): L.append(L[-1] + math.dist(fine[i], fine[i-1]))
    out, j = [], 0
    for i in range(n):
        t = L[-1] * i / (n - 1)
        while j < len(L) - 2 and L[j+1] < t: j += 1
        r = (t - L[j]) / ((L[j+1] - L[j]) or 1); out.append(tuple(fine[j][k] + (fine[j+1][k] - fine[j][k]) * r for k in (0, 1)))
    return out
def taper(pts, w, prof='both', n=9):
    P = sample(pts, n); A, B = [], []
    for i, (x, y) in enumerate(P):
        a, b = P[max(0, i-1)], P[min(n-1, i+1)]; m = math.dist(a, b) or 1; nx, ny = -(b[1]-a[1])/m, (b[0]-a[0])/m; t = i/(n-1)
        h = w/2 * (prof(t) if callable(prof) else math.sin(math.pi*t)**.8 if prof == 'both' else (1-t)**.8 if prof == 'out' else t**.8 if prof == 'in' else 1)
        A.append((x+nx*h, y+ny*h)); B.append((x-nx*h, y-ny*h))
    e = lambda p: (p[0], p[1], 'c')
    return spl([e(A[0]), *A[1:-1], e(A[-1]), e(B[-1]), *B[-2:0:-1], e(B[0])])
def frame(o, deg, k=1, flip=1):
    """Local → page: x along the bone, y towards its back."""
    a = math.radians(deg); c, s = math.cos(a), math.sin(a)
    return lambda pts: [(o[0] + k*(p[0]*c + flip*p[1]*s), o[1] + k*(p[0]*s - flip*p[1]*c), *p[2:]) for p in pts]
def tooth(base, width, length, deg, curve=.22, along=0):
    """Recurved blade: base centre, crown direction in degrees; root runs back into the socket."""
    F = frame(base, deg)
    w, L, c = width/2, length, curve*length
    return F([(-L*.28, -w*.8), (0, -w), (L*.45, -w*.86 + c*.28), (L*.8, -w*.42+c*.72), (L, c, 'c'), (L*.7, w*.42 + c*.42), (L*.35, w*.9+c*.08), (0, w), (-L*.28, w*.8)])
