"""Moves sewn cloth: small steps, position based (XPBD), compiled with numba.

Edges resist stretch and compression along and across the grain and give on the bias, hinges resist bending with a quadratic energy that
is zero for flat cloth, points are kept outside the hidden body with friction, layers keep their order, loose cloth keeps off itself.
"""
import numpy as np
from numba import njit

F = np.float64


@njit(cache=True, fastmath=True)
def edges_pass(x, w, ij, rest, soft, slack, h):
    """slack: how much of the push back a compressed edge gives; cloth buckles before it shortens."""
    for k in range(len(ij)):
        i, j = ij[k, 0], ij[k, 1]
        s = w[i] + w[j]
        if s == 0:
            continue
        a, b, c = x[j, 0] - x[i, 0], x[j, 1] - x[i, 1], x[j, 2] - x[i, 2]
        d = np.sqrt(a * a + b * b + c * c) + 1e-12
        e = d - rest[k]
        q = e / (s + soft[k] / (h * h)) / d
        if e < 0:
            q *= slack[k]
        wi, wj = w[i] * q, w[j] * q
        x[i, 0] += wi * a
        x[i, 1] += wi * b
        x[i, 2] += wi * c
        x[j, 0] -= wj * a
        x[j, 1] -= wj * b
        x[j, 2] -= wj * c


@njit(cache=True, fastmath=True)
def hinges_pass(x, w, q, k4, soft, h):
    for k in range(len(q)):
        a, b, c, d = q[k]
        ka, kb, kc, kd = k4[k]
        s = w[a] * ka * ka + w[b] * kb * kb + w[c] * kc * kc + w[d] * kd * kd
        if s == 0:
            continue
        m = 1.0 / (s + soft[k] / (h * h))
        for r in range(3):
            u = m * (ka * x[a, r] + kb * x[b, r] + kc * x[c, r] + kd * x[d, r])
            x[a, r] -= w[a] * ka * u
            x[b, r] -= w[b] * kb * u
            x[c, r] -= w[c] * kc * u
            x[d, r] -= w[d] * kd * u


@njit(cache=True, fastmath=True)
def sample(data, at, dims, p, q, r):
    """Distance and its slope in a grid at a place given in cells."""
    i, j, k = int(p), int(q), int(r)
    nx, ny, nz = dims[0], dims[1], dims[2]
    if i < 0 or j < 0 or k < 0 or i >= nx - 1 or j >= ny - 1 or k >= nz - 1:
        return 9.0, 0.0, 0.0, 0.0
    a, b, c = p - i, q - j, r - k
    o = at + (i * ny + j) * nz + k
    sx, sy = ny * nz, nz
    d000, d001, d010, d011 = data[o], data[o + 1], data[o + sy], data[o + sy + 1]
    d100, d101, d110, d111 = data[o + sx], data[o + sx + 1], data[o + sx + sy], data[o + sx + sy + 1]
    e00, e01, e10, e11 = d000 + (d100 - d000) * a, d001 + (d101 - d001) * a, d010 + (d110 - d010) * a, d011 + (d111 - d011) * a
    f0, f1 = e00 + (e10 - e00) * b, e01 + (e11 - e01) * b
    gx = ((d100 - d000) * (1 - b) + (d110 - d010) * b) * (1 - c) + ((d101 - d001) * (1 - b) + (d111 - d011) * b) * c
    gy = (e10 - e00) * (1 - c) + (e11 - e01) * c
    return f0 + (f1 - f0) * c, gx, gy, f1 - f0


@njit(cache=True, fastmath=True)
def body_pass(x, was, w, pairs, m, m0, data, starts, dims, origin, cell, thick, grip, away, shrink, hits, cn, cb):
    """pairs: (point, part, mode); mode 1 pushes along `away[0]`, 2 along `away[1]` instead of the shortest way out."""
    for k in range(len(pairs)):
        i, b, mode = pairs[k, 0], pairs[k, 1], pairs[k, 2]
        if w[i] == 0:
            continue
        a = m[b]
        px, py, pz = x[i, 0] - a[0, 3], x[i, 1] - a[1, 3], x[i, 2] - a[2, 3]
        lx = a[0, 0] * px + a[1, 0] * py + a[2, 0] * pz
        ly = a[0, 1] * px + a[1, 1] * py + a[2, 1] * pz
        lz = a[0, 2] * px + a[1, 2] * py + a[2, 2] * pz
        d, gx, gy, gz = sample(data, starts[b], dims[b], (lx - origin[b, 0]) / cell, (ly - origin[b, 1]) / cell, (lz - origin[b, 2]) / cell)
        deep = thick[i] - d - shrink
        if deep <= 0 or d > 5:
            continue
        g = np.sqrt(gx * gx + gy * gy + gz * gz) + 1e-9
        nx = (a[0, 0] * gx + a[0, 1] * gy + a[0, 2] * gz) / g
        ny = (a[1, 0] * gx + a[1, 1] * gy + a[1, 2] * gz) / g
        nz = (a[2, 0] * gx + a[2, 1] * gy + a[2, 2] * gz) / g
        if mode > 0:
            t = away[mode - 1]
            along = nx * t[0] + ny * t[1] + nz * t[2]
            nx, ny, nz = t[0], t[1], t[2]
            deep = min(deep / max(along, 0.35), 0.04 if mode == 1 else 0.012)
        deep = min(deep, 0.04)
        x[i, 0] += nx * deep
        x[i, 1] += ny * deep
        x[i, 2] += nz * deep
        o = m0[b]
        vx = x[i, 0] - was[i, 0] - (a[0, 3] + a[0, 0] * lx + a[0, 1] * ly + a[0, 2] * lz) + (o[0, 3] + o[0, 0] * lx + o[0, 1] * ly + o[0, 2] * lz)
        vy = x[i, 1] - was[i, 1] - (a[1, 3] + a[1, 0] * lx + a[1, 1] * ly + a[1, 2] * lz) + (o[1, 3] + o[1, 0] * lx + o[1, 1] * ly + o[1, 2] * lz)
        vz = x[i, 2] - was[i, 2] - (a[2, 3] + a[2, 0] * lx + a[2, 1] * ly + a[2, 2] * lz) + (o[2, 3] + o[2, 0] * lx + o[2, 1] * ly + o[2, 2] * lz)
        n = vx * nx + vy * ny + vz * nz
        cn[i, 0], cn[i, 1], cn[i, 2] = nx, ny, nz
        cb[i] = (x[i, 0] - was[i, 0]) * nx + (x[i, 1] - was[i, 1]) * ny + (x[i, 2] - was[i, 2]) * nz - n
        vx, vy, vz = vx - n * nx, vy - n * ny, vz - n * nz
        v = np.sqrt(vx * vx + vy * vy + vz * vz) + 1e-12
        f = min(1.0, grip[i] * deep / v)
        x[i, 0] -= vx * f
        x[i, 1] -= vy * f
        x[i, 2] -= vz * f
        hits[b] += 1


@njit(cache=True, fastmath=True)
def tied_pass(x, w, who, to, share, soft, h):
    """Holds points to places on other cloth."""
    for k in range(len(who)):
        i = who[k]
        a, b, c = to[k]
        sa, sb, sc = share[k]
        s = w[i] + sa * sa * w[a] + sb * sb * w[b] + sc * sc * w[c]
        if s == 0:
            continue
        m = 1.0 / (s + soft[k] / (h * h))
        for r in range(3):
            u = m * (x[i, r] - sa * x[a, r] - sb * x[b, r] - sc * x[c, r])
            x[i, r] -= w[i] * u
            x[a, r] += w[a] * sa * u
            x[b, r] += w[b] * sb * u
            x[c, r] += w[c] * sc * u


@njit(cache=True, fastmath=True)
def nearest_on(px, py, pz, x, a, b, c):
    """Shares of the closest place of a triangle (Ericson)."""
    abx, aby, abz = x[b, 0] - x[a, 0], x[b, 1] - x[a, 1], x[b, 2] - x[a, 2]
    acx, acy, acz = x[c, 0] - x[a, 0], x[c, 1] - x[a, 1], x[c, 2] - x[a, 2]
    apx, apy, apz = px - x[a, 0], py - x[a, 1], pz - x[a, 2]
    d1, d2 = abx * apx + aby * apy + abz * apz, acx * apx + acy * apy + acz * apz
    if d1 <= 0 and d2 <= 0:
        return 1.0, 0.0, 0.0
    bpx, bpy, bpz = px - x[b, 0], py - x[b, 1], pz - x[b, 2]
    d3, d4 = abx * bpx + aby * bpy + abz * bpz, acx * bpx + acy * bpy + acz * bpz
    if d3 >= 0 and d4 <= d3:
        return 0.0, 1.0, 0.0
    vc = d1 * d4 - d3 * d2
    if vc <= 0 and d1 >= 0 and d3 <= 0:
        v = d1 / (d1 - d3)
        return 1 - v, v, 0.0
    cpx, cpy, cpz = px - x[c, 0], py - x[c, 1], pz - x[c, 2]
    d5, d6 = abx * cpx + aby * cpy + abz * cpz, acx * cpx + acy * cpy + acz * cpz
    if d6 >= 0 and d5 <= d6:
        return 0.0, 0.0, 1.0
    vb = d5 * d2 - d1 * d6
    if vb <= 0 and d2 >= 0 and d6 <= 0:
        v = d2 / (d2 - d6)
        return 1 - v, 0.0, v
    va = d3 * d6 - d5 * d4
    if va <= 0 and d4 - d3 >= 0 and d5 - d6 >= 0:
        v = (d4 - d3) / (d4 - d3 + d5 - d6)
        return 0.0, 1 - v, v
    s = 1.0 / (va + vb + vc)
    return 1 - vb * s - vc * s, vb * s, vc * s


@njit(cache=True, fastmath=True)
def layers_pass(x, was, w, who, to, lift, depth, grip, cn, cb):
    """Keeps a point on the outer side of a layer below it: to are candidate triangles whose front looks outwards; lift < 0 keeps it inside."""
    for k in range(len(who)):
        i = who[k]
        side = 1.0 if lift[k] > 0 else -1.0
        need = abs(lift[k])
        best, ba, bb, bc, fa, fb, fc = 1e9, 0.0, 0.0, 0.0, 0, 0, 0
        for t in range(to.shape[1]):
            a, b, c = to[k, t, 0], to[k, t, 1], to[k, t, 2]
            if a < 0:
                break
            sa, sb, sc = nearest_on(x[i, 0], x[i, 1], x[i, 2], x, a, b, c)
            dx = x[i, 0] - sa * x[a, 0] - sb * x[b, 0] - sc * x[c, 0]
            dy = x[i, 1] - sa * x[a, 1] - sb * x[b, 1] - sc * x[c, 1]
            dz = x[i, 2] - sa * x[a, 2] - sb * x[b, 2] - sc * x[c, 2]
            d = dx * dx + dy * dy + dz * dz
            if d < best:
                best, ba, bb, bc, fa, fb, fc = d, sa, sb, sc, a, b, c
        if best > depth[k] * depth[k]:
            continue
        ux, uy, uz = x[fb, 0] - x[fa, 0], x[fb, 1] - x[fa, 1], x[fb, 2] - x[fa, 2]
        vx, vy, vz = x[fc, 0] - x[fa, 0], x[fc, 1] - x[fa, 1], x[fc, 2] - x[fa, 2]
        nx, ny, nz = uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx
        n = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-12
        nx, ny, nz = side * nx / n, side * ny / n, side * nz / n
        d = 0.0
        d += nx * (x[i, 0] - ba * x[fa, 0] - bb * x[fb, 0] - bc * x[fc, 0])
        d += ny * (x[i, 1] - ba * x[fa, 1] - bb * x[fb, 1] - bc * x[fc, 1])
        d += nz * (x[i, 2] - ba * x[fa, 2] - bb * x[fb, 2] - bc * x[fc, 2])
        if d >= need or d * d < 0.36 * best and best > 0.09 * need * need:
            continue
        deep = min(need - d, 0.010)
        s = w[i] + ba * ba * w[fa] + bb * bb * w[fb] + bc * bc * w[fc]
        if s == 0:
            continue
        q = deep / s
        for r, nn in ((0, nx), (1, ny), (2, nz)):
            x[i, r] += w[i] * q * nn
            x[fa, r] -= w[fa] * ba * q * nn
            x[fb, r] -= w[fb] * bb * q * nn
            x[fc, r] -= w[fc] * bc * q * nn
        mx = (x[i, 0] - was[i, 0]) - ba * (x[fa, 0] - was[fa, 0]) - bb * (x[fb, 0] - was[fb, 0]) - bc * (x[fc, 0] - was[fc, 0])
        my = (x[i, 1] - was[i, 1]) - ba * (x[fa, 1] - was[fa, 1]) - bb * (x[fb, 1] - was[fb, 1]) - bc * (x[fc, 1] - was[fc, 1])
        mz = (x[i, 2] - was[i, 2]) - ba * (x[fa, 2] - was[fa, 2]) - bb * (x[fb, 2] - was[fb, 2]) - bc * (x[fc, 2] - was[fc, 2])
        nn = mx * nx + my * ny + mz * nz
        cn[i, 0], cn[i, 1], cn[i, 2] = nx, ny, nz
        cb[i] = (x[i, 0] - was[i, 0]) * nx + (x[i, 1] - was[i, 1]) * ny + (x[i, 2] - was[i, 2]) * nz - nn
        mx, my, mz = mx - nn * nx, my - nn * ny, mz - nn * nz
        v = np.sqrt(mx * mx + my * my + mz * mz) + 1e-12
        f = min(1.0, grip[k] * deep / v) / s
        x[i, 0] -= w[i] * f * mx
        x[i, 1] -= w[i] * f * my
        x[i, 2] -= w[i] * f * mz
        for p, share in ((fa, ba), (fb, bb), (fc, bc)):
            x[p, 0] += w[p] * share * f * mx
            x[p, 1] += w[p] * share * f * my
            x[p, 2] += w[p] * share * f * mz


@njit(cache=True, fastmath=True)
def apart_pass(x, was, w, pairs, near, grip):
    for k in range(len(pairs)):
        i, j = pairs[k, 0], pairs[k, 1]
        a, b, c = x[j, 0] - x[i, 0], x[j, 1] - x[i, 1], x[j, 2] - x[i, 2]
        d2 = a * a + b * b + c * c
        r = near[k]
        if d2 >= r * r or d2 < 1e-14:
            continue
        s = w[i] + w[j]
        if s == 0:
            continue
        d = np.sqrt(d2)
        q = 0.5 * (r - d) / d / s
        for t, e in ((0, a), (1, b), (2, c)):
            x[i, t] -= w[i] * q * e
            x[j, t] += w[j] * q * e
        for t in range(3):
            m = grip * ((x[i, t] - was[i, t]) - (x[j, t] - was[j, t])) / s
            x[i, t] -= w[i] * m
            x[j, t] += w[j] * m


@njit(cache=True, fastmath=True)
def calm(v, ij, much, total, count):
    """Rubs neighbouring threads against each other: takes out trembling, leaves swinging alone."""
    total[:] = 0
    for k in range(len(ij)):
        i, j = ij[k, 0], ij[k, 1]
        for r in range(3):
            total[i, r] += v[j, r]
            total[j, r] += v[i, r]
    for i in range(len(v)):
        if count[i] > 0:
            for r in range(3):
                v[i, r] += much[i] * (total[i, r] / count[i] - v[i, r])


@njit(cache=True, fastmath=True)
def advance(x, v, w, frames, h, gravity, drag, much, count, edges, hinges, tied, body, layers, apart, pull, leash, shrink):
    """Runs the small steps of one frame; frames holds the place of every body part at each step."""
    ij, rest, soft, slack = edges
    q, k4, bend = hinges
    who, to, share, hold = tied
    pairs, data, starts, dims, origin, cell, thick, grip, away = body
    lwho, lto, lift, depth, lgrip = layers
    apairs, near, agrip = apart
    pwho, ppart, pat = pull
    lat_who, lpart, lat, way, firm = leash
    was, total, cn, cb = x.copy(), np.zeros_like(x), np.zeros_like(x), np.zeros(len(x))
    hits = np.zeros(len(starts), np.int64)
    for s in range(len(frames) - 1):
        m0, m1 = frames[s], frames[s + 1]
        was[:] = x
        cn[:] = 0
        for i in range(len(x)):
            if w[i] > 0:
                keep = 1.0 - drag[i] * h
                v[i, 0] *= keep
                v[i, 1] *= keep
                v[i, 2] = v[i, 2] * keep - gravity * h
                sp = np.sqrt(v[i, 0] ** 2 + v[i, 1] ** 2 + v[i, 2] ** 2)
                top = 0.035 / h
                f = top / sp if sp > top else 1.0
                for r in range(3):
                    x[i, r] += v[i, r] * h * f
        for k in range(len(lat)):
            i, a = lat_who[k], m1[lpart[k]]
            low = 0.0
            for r in range(3):
                t = a[r, 0] * way[k, 0] + a[r, 1] * way[k, 1] + a[r, 2] * way[k, 2]
                low += t * (a[r, 0] * lat[k, 0] + a[r, 1] * lat[k, 1] + a[r, 2] * lat[k, 2] + a[r, 3] - x[i, r])
            low *= firm[k] * h * h
            for r in range(3):
                x[i, r] += low * (a[r, 0] * way[k, 0] + a[r, 1] * way[k, 1] + a[r, 2] * way[k, 2])
        for k in range(len(pwho)):
            b = m1[ppart[k]]
            for r in range(3):
                x[pwho[k], r] = b[r, 0] * pat[k, 0] + b[r, 1] * pat[k, 1] + b[r, 2] * pat[k, 2] + b[r, 3]
        edges_pass(x, w, ij, rest, soft, slack, h)
        hinges_pass(x, w, q, k4, bend, h)
        tied_pass(x, w, who, to, share, hold, h)
        edges_pass(x, w, ij, rest, soft, slack, h)
        layers_pass(x, was, w, lwho, lto, lift, depth, lgrip, cn, cb)
        apart_pass(x, was, w, apairs, near, agrip)
        body_pass(x, was, w, pairs, m1, m0, data, starts, dims, origin, cell, thick, grip, away, shrink, hits, cn, cb)
        layers_pass(x, was, w, lwho, lto, lift, depth, lgrip, cn, cb)
        for i in range(len(x)):
            nx, ny, nz = cn[i, 0], cn[i, 1], cn[i, 2]
            top = max(v[i, 0] * nx + v[i, 1] * ny + v[i, 2] * nz, cb[i] / h)
            for r in range(3):
                v[i, r] = (x[i, r] - was[i, r]) / h
            over = v[i, 0] * nx + v[i, 1] * ny + v[i, 2] * nz - top
            if over > 0 and nx * nx + ny * ny + nz * nz > 0.5:
                v[i, 0] -= over * nx
                v[i, 1] -= over * ny
                v[i, 2] -= over * nz
        calm(v, ij, much, total, count)
    return hits


@njit(cache=True, fastmath=True)
def near_parts(x, m, dims, origin, cell, wide, use):
    """Which points may touch which body parts during the next frame."""
    out = []
    for b in range(len(dims)):
        if not use[b]:
            continue
        a = m[b]
        hx, hy, hz = (dims[b, 0] - 1) * cell + origin[b, 0], (dims[b, 1] - 1) * cell + origin[b, 1], (dims[b, 2] - 1) * cell + origin[b, 2]
        for i in range(len(x)):
            px, py, pz = x[i, 0] - a[0, 3], x[i, 1] - a[1, 3], x[i, 2] - a[2, 3]
            lx = a[0, 0] * px + a[1, 0] * py + a[2, 0] * pz
            if lx < origin[b, 0] - wide or lx > hx + wide:
                continue
            ly = a[0, 1] * px + a[1, 1] * py + a[2, 1] * pz
            if ly < origin[b, 1] - wide or ly > hy + wide:
                continue
            lz = a[0, 2] * px + a[1, 2] * py + a[2, 2] * pz
            if lz < origin[b, 2] - wide or lz > hz + wide:
                continue
            out.append((i, b))
    return out
