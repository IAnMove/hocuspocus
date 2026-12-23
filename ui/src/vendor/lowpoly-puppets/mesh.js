// Shapes: distance functions, and the mesh that comes out of them (surface nets).
const h = Math.hypot;
export const ellipsoid = (cx, cy, cz, rx, ry, rz) => (x, y, z) => {
  x -= cx;
  y -= cy;
  z -= cz;
  const a = h(x / rx, y / ry, z / rz),
    b = h(x / rx / rx, y / ry / ry, z / rz / rz);
  return b < 1e-6 ? -Math.min(rx, ry, rz) : (a * (a - 1)) / b;
};
export const capsule =
  (a, b, r1, r2 = r1) =>
  (x, y, z) => {
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2],
      px = x - a[0],
      py = y - a[1],
      pz = z - a[2];
    const t = Math.max(0, Math.min(1, (px * ux + py * uy + pz * uz) / (ux * ux + uy * uy + uz * uz)));
    return h(px - ux * t, py - uy * t, pz - uz * t) - (r1 + (r2 - r1) * t);
  };
export const box = (cx, cy, cz, hx, hy, hz, r) => (x, y, z) => {
  const a = Math.abs(x - cx) - hx + r,
    b = Math.abs(y - cy) - hy + r,
    c = Math.abs(z - cz) - hz + r;
  return h(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(Math.max(a, b, c), 0) - r;
};

// A ring around the axis 'x', 'y' or 'z'.
export const ring =
  (cx, cy, cz, R, r, axis = 'y', flatten = 1) =>
  (x, y, z) => {
    x -= cx;
    y -= cy;
    z -= cz;
    if (axis === 'x') [x, y] = [y, x];
    else if (axis === 'z') [y, z] = [z, y];
    return h(h(x, z) - R, y / flatten) - r;
  };
export const cylinder = (cx, cy, cz, R, height, r) => (x, y, z) => {
  const a = h(x - cx, z - cz) - R + r,
    b = Math.abs(y - cy) - height + r;
  return Math.min(Math.max(a, b), 0) + h(Math.max(a, 0), Math.max(b, 0)) - r;
};
const smin = (a, b, k) => {
  const q = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - (q * q * k) / 4;
};
const rgb = {};
const color = (c) =>
  (rgb[c] ||= [c >> 16, (c >> 8) & 255, c & 255].map((v) => {
    v /= 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }));

// pieces: [{ d, c, k, fur }]. d is the distance, c a colour or a function of the position,
// k the rounding with what came before and fur, 0 to 1, how much long fur it wears.
// mouth: { y, z, a, curve }, the hinge and half the opening of the wedge.
// cuts: distance functions taken away, for slots.
export function sculpt({ pieces, mouth, cuts = [], cell = 0.03, box: B }) {
  const solid = (x, y, z) => {
    let d = 9;
    for (const p of pieces) {
      const e = p.d(x, y, z);
      d = p.k ? smin(d, e, p.k) : Math.min(d, e);
    }
    return d;
  };
  const total = (x, y, z) => {
    let d = solid(x, y, z);
    if (mouth) {
      const y0 = mouth.y + mouth.curve * x * x,
        w = Math.abs(y - y0) * Math.cos(mouth.a) - (z - mouth.z) * Math.sin(mouth.a);
      d = -smin(-d, w, mouth.k || 0.06);
    }
    for (const c of cuts) d = -smin(-d, c(x, y, z), 0.04);
    return d;
  };
  const [x0, y0, z0, x1, y1, z1] = B,
    s = cell;
  const nx = Math.ceil((x1 - x0) / s) + 1,
    ny = Math.ceil((y1 - y0) / s) + 1,
    nz = Math.ceil((z1 - z0) / s) + 1;
  const g = new Float32Array(nx * ny * nz).fill(9),
    at = (i, j, k) => i + nx * (j + ny * k),
    P = 4;

  // A coarse grid first. Only the cells near the surface are measured one by one.
  for (let k = 0; k < nz; k += P)
    for (let j = 0; j < ny; j += P)
      for (let i = 0; i < nx; i += P) {
        const c = total(x0 + (i + P / 2) * s, y0 + (j + P / 2) * s, z0 + (k + P / 2) * s),
          far = Math.abs(c) > s * P * 1.6;
        for (let c2 = k; c2 < Math.min(k + P, nz); c2++)
          for (let b = j; b < Math.min(j + P, ny); b++)
            for (let a = i; a < Math.min(i + P, nx); a++) g[at(a, b, c2)] = far ? c : total(x0 + a * s, y0 + b * s, z0 + c2 * s);
      }
  const id = new Int32Array(g.length).fill(-1),
    pos = [],
    idx = [];
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        let m = 0,
          n = 0,
          X = 0,
          Y = 0,
          Z = 0;
        const v = [];
        for (let q = 0; q < 8; q++) {
          v[q] = g[at(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))];
          if (v[q] < 0) m |= 1 << q;
        }
        if (!m || m === 255) continue;
        for (let a = 0; a < 8; a++)
          for (const e of [1, 2, 4]) {
            if (a & e) continue;
            const b = a | e;
            if (v[a] < 0 === v[b] < 0) continue;
            const t = v[a] / (v[a] - v[b]);
            X += (a & 1) + (e === 1 ? t : 0);
            Y += ((a >> 1) & 1) + (e === 2 ? t : 0);
            Z += (a >> 2) + (e === 4 ? t : 0);
            n++;
          }
        id[at(i, j, k)] = pos.length / 3;
        pos.push(x0 + (i + X / n) * s, y0 + (j + Y / n) * s, z0 + (k + Z / n) * s);
      }
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const a = g[at(i, j, k)] < 0;
        const face = (b, p, q, r, t) => {
          if (a === b || p < 0 || q < 0 || r < 0 || t < 0) return;
          a ? idx.push(p, q, r, p, r, t) : idx.push(p, r, q, p, t, r);
        };
        face(g[at(i + 1, j, k)] < 0, id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)]);
        face(g[at(i, j + 1, k)] < 0, id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)]);
        face(g[at(i, j, k + 1)] < 0, id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)]);
      }
  const N = pos.length / 3,
    nor = new Float32Array(N * 3),
    col = new Float32Array(N * 3),
    depth = new Float32Array(N),
    fur = new Float32Array(N),
    e = s * 0.5;
  for (let i = 0; i < N; i++) {
    let x = pos[i * 3],
      y = pos[i * 3 + 1],
      z = pos[i * 3 + 2],
      a,
      b,
      c,
      l;
    for (let r = 0; r < 2; r++) {
      a = total(x + e, y, z) - total(x - e, y, z);
      b = total(x, y + e, z) - total(x, y - e, z);
      c = total(x, y, z + e) - total(x, y, z - e);
      l = h(a, b, c) || 1;
      if (!r) {
        const d = Math.max(-s, Math.min(s, total(x, y, z))) * 0.8;
        x -= (a / l) * d;
        y -= (b / l) * d;
        z -= (c / l) * d;
      }
    }
    pos[i * 3] = x;
    pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = z;
    nor[i * 3] = a / l;
    nor[i * 3 + 1] = b / l;
    nor[i * 3 + 2] = c / l;
    let best = 9,
      p = pieces[0];
    for (const q of pieces) {
      const d = q.d(x, y, z);
      if (d < best) {
        best = d;
        p = q;
      }
    }
    col.set(color(typeof p.c === 'function' ? p.c(x, y, z) : p.c), i * 3);
    fur[i] = typeof p.fur === 'function' ? p.fur(x, y, z) : (p.fur ?? 1);
    depth[i] = -solid(x, y, z);
  }
  return { pos: new Float32Array(pos), nor, col, depth, fur, idx: new Uint32Array(idx), solid };
}

// Walks from a point in a straight line until it touches a shape. Past a shape that
// it misses, it stays where it came closest: nothing is ever placed far away.
export function touch(distance, [x, y, z], [u, v, w], near = 0.002, steps = 60) {
  let t = 0,
    d = 0,
    least = Infinity,
    closest = 0;
  for (let i = 0; i < steps; i++) {
    d = distance(x + u * t, y + v * t, z + w * t);
    if (d < near) return t;
    if (d < least) {
      least = d;
      closest = t;
    }
    t += d * 0.7;
  }
  return d < 0.05 ? t : closest;
}
// Plants the roots of the fur on the surface, in proportion to its area.
export function scatter(m, count, random) {
  const T = m.idx.length / 3,
    ac = new Float32Array(T);
  let A = 0;
  const p = m.pos;
  for (let t = 0; t < T; t++) {
    const [a, b, c] = [0, 1, 2].map((q) => m.idx[t * 3 + q] * 3);
    const ux = p[b] - p[a],
      uy = p[b + 1] - p[a + 1],
      uz = p[b + 2] - p[a + 2],
      vx = p[c] - p[a],
      vy = p[c + 1] - p[a + 1],
      vz = p[c + 2] - p[a + 2];
    const w = m.depth[a / 3] > 0.012 ? 0 : m.fur[a / 3] > 0.02 ? 1 : 0;
    ac[t] = A += w * h(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
  }
  const P = new Float32Array(count * 3),
    N = new Float32Array(count * 3),
    C = new Float32Array(count * 3),
    R = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const w = random() * A;
    let lo = 0,
      hi = T - 1;
    while (lo < hi) {
      const q = (lo + hi) >> 1;
      ac[q] < w ? (lo = q + 1) : (hi = q);
    }
    let u = random(),
      v = random();
    if (u + v > 1) {
      u = 1 - u;
      v = 1 - v;
    }
    const k = [1 - u - v, u, v],
      id = [0, 1, 2].map((q) => m.idx[lo * 3 + q]);
    let l = 0;
    for (let q = 0; q < 3; q++) {
      for (let d = 0; d < 3; d++) {
        P[i * 3 + d] += k[q] * p[id[q] * 3 + d];
        N[i * 3 + d] += k[q] * m.nor[id[q] * 3 + d];
        C[i * 3 + d] += k[q] * m.col[id[q] * 3 + d];
      }
      l += k[q] * m.fur[id[q]];
    }
    R.set([random(), random(), random(), l], i * 4);
  }
  return { P, N, C, R };
}
export const dice = (s) => () => {
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
