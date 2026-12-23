// Reads a card written by a language model and turns it into a puppet of the recipe.
// The card says WHAT the puppet wears. Sizes, joints and limits are decided here.

import * as THREE from 'three';
import { ellipsoid, capsule, box, ring, cylinder, sculpt, touch, dice } from './mesh.js';
import { fleece, strands, yarn } from './fabric.js';
import { plastic } from './puppet.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
  num = (v, d, a, b) => {
    v = typeof v === 'string' ? parseFloat(v) : v;
    return clamp(Number.isFinite(v) ? v : d, a, b);
  };
const oneOf = (v, l, d) => {
  v = String(v ?? '')
    .toLowerCase()
    .trim();
  return l.includes(v) ? v : (l.find((o) => v && v.includes(o)) ?? d);
};
const V = (...a) => new THREE.Vector3(...a);
const COLOR_NAMES = {
  red: 'd8352f',
  orange: 'f08030',
  yellow: 'f6c232',
  green: '4fae48',
  blue: '2f62c0',
  purple: '7b3f9e',
  pink: 'f2789a',
  brown: '8a5530',
  black: '26232a',
  white: 'fff3dc',
  grey: '8d8a92',
  gray: '8d8a92',
  gold: 'e0a83a',
  silver: 'b9bfca',
  teal: '18a7a5',
  cream: 'fff0cf',
};
export const hex = (v, d) => {
  const m = String(v ?? '').match(/#?([0-9a-f]{6}|[0-9a-f]{3})\b/i);
  if (m) {
    const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
    return parseInt(h, 16);
  }
  const n = Object.keys(COLOR_NAMES).find((k) =>
    String(v ?? '')
      .toLowerCase()
      .includes(k),
  );
  return n ? parseInt(COLOR_NAMES[n], 16) : d;
};
const blend = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();

// Text around the card, spare commas and replies cut short are accepted.
export function readCard(t) {
  if (typeof t === 'object' && t) return t;
  let s = String(t).replace(/```\w*/g, '');
  const i = s.indexOf('{');
  if (i < 0) throw Error('NO_CARD');
  s = s.slice(i);
  const stack = [];
  let en = false,
    fin = -1;
  for (let k = 0; k < s.length; k++) {
    const c = s[k];
    if (en) {
      if (c === '\\') k++;
      else if (c === '"') en = false;
      continue;
    }
    if (c === '"') en = true;
    else if (c === '{' || c === '[') stack.push(c === '{' ? '}' : ']');
    else if (c === '}' || c === ']') {
      stack.pop();
      if (!stack.length) {
        fin = k + 1;
        break;
      }
    }
  }
  if (fin > 0) s = s.slice(0, fin);
  else s = (en ? s + '"' : s).replace(/[,:]\s*$/, '').replace(/,\s*"[^"]*"\s*$/, '') + stack.reverse().join('');
  return JSON.parse(s.replace(/,\s*([}\]])/g, '$1'));
}

function drawPattern(p, base, c, r) {
  const kind = oneOf(p?.kind ?? p, ['stripes', 'dots', 'patches', 'none'], 'none'),
    col = hex(p?.color, blend(base, 0xffffff, 0.55));
  if (kind === 'stripes') return (x, y) => (Math.sin((y - c[1]) * 26) > 0 ? base : col);
  if (kind === 'dots') {
    const P = [];
    for (let i = 0; i < 44; i++) {
      const y = 1 - (2 * (i + 0.5)) / 44,
        q = Math.sqrt(1 - y * y),
        a = i * 2.39996;
      P.push([q * Math.cos(a), y, q * Math.sin(a)]);
    }
    return (x, y, z) => {
      x = (x - c[0]) / r[0];
      y = (y - c[1]) / r[1];
      z = (z - c[2]) / r[2];
      const l = Math.hypot(x, y, z) || 1;
      return P.some((q) => (q[0] * x + q[1] * y + q[2] * z) / l > 0.981) ? col : base;
    };
  }
  if (kind === 'patches')
    return (x, y, z) =>
      Math.sin(x * 6.1 + 1.3 * Math.sin(y * 4.3)) + Math.sin(y * 5.7 + z * 3.1 + 1) + Math.sin(z * 5.3 - x * 2.2) > 0.75 ? col : base;
  return base;
}
const FABRICS = ['shag', 'fur', 'feathers', 'knit', 'fleece'];
function cloth(kind, base, tips, area) {
  const p = hex(tips, blend(base, 0xffffff, 0.5));
  if (kind === 'fur')
    return {
      fleece: { nap: 0.03, layers: 7 },
      fur: [{ count: Math.round(13000 * area), len: 0.15, width: 0.017, tips: p, blend: 0.35, lift: 0.85 }],
    };
  if (kind === 'shag')
    return { fleece: { nap: 0.03, layers: 6 }, fur: [{ count: Math.round(9500 * area), len: 0.32, width: 0.023, tips: p, blend: 0.4 }] };
  if (kind === 'feathers')
    return {
      fleece: { nap: 0.02, layers: 9 },
      fur: [{ kind: 1, count: Math.round(1900 * area), len: 0.27, width: 0.09, tips: p, blend: 0.55, comb: [0, -0.7, -0.4], lift: 0.45, wavy: 0.2 }],
    };
  if (kind === 'knit') return { fleece: { nap: 0.036, layers: 14, grain: 2.3, seam: 0.3 } };
  return { fleece: { nap: 0.027, layers: 14, seam: 0.6 } };
}
function headShape(kind, c, r) {
  const [x, y, z] = c,
    [a, b, d] = r,
    m = Math.min(a, b, d);
  switch (kind) {
    case 'box':
      return [{ d: box(x, y, z, a, b, d, m * 0.38) }];
    case 'drum':
      return [
        {
          d: (() => {
            const f = cylinder(0, 0, 0, a, b, Math.min(a, b) * 0.3),
              k = d / a;
            return (X, Y, Z) => f(X - x, Y - y, (Z - z) / k) * Math.min(1, k);
          })(),
        },
      ];
    case 'pear':
      return [{ d: ellipsoid(x, y - b * 0.28, z, a, b * 0.72, d) }, { d: ellipsoid(x, y + b * 0.42, z, a * 0.68, b * 0.58, d * 0.72), k: 0.22 }];
    case 'top-heavy':
      return [{ d: ellipsoid(x, y + b * 0.25, z, a, b * 0.75, d) }, { d: ellipsoid(x, y - b * 0.45, z, a * 0.6, b * 0.55, d * 0.72), k: 0.2 }];
    case 'cone':
      return [{ d: capsule([x, y - b + a * 0.85, z], [x, y + b - a * 0.22, z], a * 0.92, a * 0.22) }];
    case 'tall':
      return [{ d: capsule([x, y - b + a, z], [x, y + b - a, z], a, a * 0.94) }];
    default:
      return [{ d: ellipsoid(x, y, z, a, b, d) }];
  }
}

// A cone cut flat (lamp shades, volcanoes, hats).
const frustum = (R, r, l, kz) => (x, y, z) => {
  const q = Math.hypot(x, z / kz),
    s = Math.hypot(l, R - r),
    side = ((q - R + ((R - r) * y) / l) * l) / s,
    caps = Math.max(-y, y - l),
    k = 0.05,
    m = Math.max(k - Math.abs(side - caps), 0) / k;
  return (Math.max(side, caps) + (m * m * k) / 4) * Math.min(1, kz);
};

// Loose pieces: the long axis is +Y and the base sits at the origin, slightly sunk.
function partShape(kind, w, l, t, c, rnd) {
  const h = -l * 0.1;
  const P = {
    ball: () => [{ d: ellipsoid(0, l * 0.42, 0, w / 2, l / 2, t / 2) }],
    stick: () => [{ d: capsule([0, h, 0], [0, Math.max(0.01, l - w / 2), 0], w / 2) }],
    cone: () => (w > l * 0.75 ? [{ d: frustum(w / 2, w * 0.05, l, t / w) }] : [{ d: capsule([0, h, 0], [0, l - w * 0.08, 0], w / 2, w * 0.08) }]),
    fin: () => {
      const e = Math.max(0.045, t / 2),
        A = [-w / 2, h],
        B = [w / 2, h],
        C = [-w * 0.35, l],
        ar = (p, q) => {
          const x = q[0] - p[0],
            y = q[1] - p[1],
            n = Math.hypot(x, y);
          return (X, Y) => ((X - p[0]) * y - (Y - p[1]) * x) / n;
        },
        L = [ar(A, B), ar(B, C), ar(C, A)],
        R = w * 0.1;
      return [
        {
          d: (x, y, z) => {
            const q = Math.max(...L.map((f) => f(x, y))) + R;
            return (
              Math.hypot(Math.max(q, 0), Math.max(Math.abs(z) - e * 0.4, 0)) +
              Math.min(0, Math.max(q, Math.abs(z) - e * 0.4)) -
              R * Math.min(1, e / R)
            );
          },
        },
      ];
    },
    shade: () => [
      { d: frustum(w / 2, w * 0.27, l, t / w) },
      { d: (x, y, z) => Math.max(Math.abs(Math.hypot(x, (z * w) / t) - w / 2 + 0.01) - 0.035, Math.abs(y) - 0.035), c: rnd, k: 0.01 },
    ],
    dome: () => [
      {
        d: (x, y, z) => {
          const e = ellipsoid(0, 0, 0, w / 2, l, t / 2)(x, y, z),
            k = 0.06,
            a = e,
            b = -y - 0.01,
            q = Math.max(k - Math.abs(a - b), 0) / k;
          return Math.max(a, b) + (q * q * k) / 4;
        },
      },
    ],
    curl: () => [
      { d: capsule([0, h, 0], [w * 0.25, l * 0.4, 0], w / 2, w * 0.4) },
      { d: capsule([w * 0.25, l * 0.4, 0], [w * 0.1, l * 0.75, 0], w * 0.4, w * 0.25), k: 0.05 },
      { d: capsule([w * 0.1, l * 0.75, 0], [-w * 0.3, l, 0], w * 0.25, w * 0.1), k: 0.04 },
    ],
    tentacle: () => {
      const p = Array.from({ length: 8 }, (_, i) => {
        const u = i / 7;
        return [Math.sin(u * 4.6) * l * 0.2 * u, h + u * l * 0.95, 0];
      });
      return p.slice(1).map((q, i) => ({ d: capsule(p[i], q, (w / 2) * (1 - i * 0.11), (w / 2) * (1 - (i + 1) * 0.11)), k: i ? 0.03 : 0 }));
    },
    box: () => [{ d: box(0, l / 2 + h, 0, w / 2, l / 2, t / 2, Math.min(w, l, t) * 0.22) }],
    drum: () => [{ d: cylinder(0, l / 2 + h, 0, w / 2, l / 2, Math.min(w, l) * 0.16) }],
    leaf: () => [{ d: ellipsoid(0, l * 0.46, 0, w / 2, l / 2, Math.max(0.035, t / 2)) }],
    ear: () => [
      { d: ellipsoid(0, l * 0.42, 0, w / 2, l / 2, Math.max(0.04, t / 2)) },
      { d: ellipsoid(0, l * 0.42, Math.max(0.04, t / 2) * 0.7, w * 0.3, l * 0.36, 0.03), c: rnd },
    ],
    ring: () => [{ d: ring(0, l * 0.42, 0, Math.max(0.05, w / 2 - t / 2), Math.max(0.025, t / 2), 'z') }],
    arch: () => [{ d: ring(0, 0, 0, Math.max(0.06, w / 2 - t / 2), Math.max(0.03, t / 2), 'z') }],
    disc: () => [{ d: cylinder(0, l / 2 + h, 0, w / 2, Math.max(0.025, l / 2), 0.02) }],
    flower: () => [
      { d: ellipsoid(0, l * 0.5 + 0.03, 0, w * 0.16, 0.05, w * 0.16), c: rnd },
      ...Array.from({ length: 7 }, (_, i) => ({
        d: ellipsoid(Math.sin(i * 0.8976) * w * 0.32, l * 0.5, Math.cos(i * 0.8976) * w * 0.32, w * 0.19, 0.035, w * 0.19),
        k: 0.01,
      })),
    ],
    star: () => {
      const f = (x, y, z) => {
        const a = Math.atan2(x, y - l * 0.42),
          q = Math.hypot(x, y - l * 0.42),
          s = Math.abs(((((a / 1.2566) % 1) + 1.5) % 1) - 0.5) * 2;
        return Math.max((q - (w / 2) * (1 - 0.52 * s)) * 0.6, Math.abs(z) - Math.max(0.04, t / 2));
      };
      return [{ d: f }];
    },
  };
  return (P[kind] || P.ball)().map((p) => ({ c, ...p }));
}
const SHAPES = [
  'ball',
  'stick',
  'fin',
  'cone',
  'shade',
  'dome',
  'tentacle',
  'curl',
  'box',
  'drum',
  'leaf',
  'ear',
  'ring',
  'arch',
  'disc',
  'flower',
  'star',
];
const bounds = (P, m = 0.07, R = 1.5) => {
  // The tight box is found by probing the shape.
  const B = [R, R, R, -R, -R, -R];
  for (let x = -R; x <= R; x += 0.05)
    for (let y = -R; y <= R; y += 0.05)
      for (let z = -R; z <= R; z += 0.05)
        if (P.some((p) => p.d(x, y, z) < 0.05)) {
          B[0] = Math.min(B[0], x);
          B[1] = Math.min(B[1], y);
          B[2] = Math.min(B[2], z);
          B[3] = Math.max(B[3], x);
          B[4] = Math.max(B[4], y);
          B[5] = Math.max(B[5], z);
        }
  return B[0] > B[3] ? [-0.1, -0.1, -0.1, 0.1, 0.1, 0.1] : B.map((v, i) => v + (i < 3 ? -m : m));
};

export function puppetFromCard(text, id = 'nueva') {
  const j = readCard(text),
    H = j.head || {},
    M = j.mouth || {},
    E = j.eyes || {},
    B = j.body,
    A = j.arms,
    notes = [];
  const hasBody = !!B && B !== 'none' && B.shape !== 'none';
  const col = hex(H.color, 0x7b3f9e),
    headFabric = oneOf(H.fabric, FABRICS, 'fleece'),
    S = (Array.isArray(H.size) ? H.size : String(H.size ?? '').split(/[x,]/)).map(Number);
  let r = [num(S[0], 100, 45, 160) / 200, num(S[1], 95, 45, 170) / 200, num(S[2], 90, 40, 150) / 200];
  const largest = Math.max(...r),
    fit = clamp(largest, 0.58, 0.7) / largest;
  r = r.map((v) => Math.max(0.27, v * fit));
  const [W, Al, F] = r,
    kind = oneOf(H.shape, ['round', 'egg', 'box', 'drum', 'pear', 'top-heavy', 'cone', 'tall'], 'round');
  const cy = Al + (hasBody ? 0.1 : 0.02),
    height = cy + Al,
    c0 = [0, cy, 0];

  // Mouth and muzzle.
  const at = num(M.at, 35, 22, 52) / 100,
    by = cy - Al + 2 * Al * at,
    mouthSize = oneOf(M.size, ['small', 'medium', 'huge'], 'medium'),
    bz = { small: 0.3, medium: 0.08, huge: -0.05 }[mouthSize] * F,
    curve = num(M.smile, 0.4, -1, 1) * 0.28;
  const mouth = { y: by, z: bz, a: 0.3, curve, max: { small: 0.6, medium: 0.72, huge: 0.82 }[mouthSize], k: 0.06 },
    muzzle = M.muzzle || {},
    hk = oneOf(muzzle.kind, ['snout', 'beak', 'bill', 'none'], 'none');
  const angle = (x, y, z) => Math.atan2(y - by - curve * x * x, z - bz);
  const shorter = (q) => (x, y, z) => {
    const a = Math.abs(angle(x, y, z));
    return z > bz && a < 0.5
      ? 0.08 * q
      : z > bz && a < 0.85
        ? 0.35 * q
        : z > F * 0.45 && Math.abs(x) < W * 0.62 && y < height - Al * 0.25
          ? 0.38 * q
          : q;
  };
  const lip = M.lips && hk === 'none' && !/moustache/i.test(JSON.stringify(j.wear ?? '')) ? hex(M.lips, 0xc4183c) : null,
    paint = (f) =>
      lip === null
        ? f
        : (x, y, z) => {
            const a = angle(x, y, z);
            return a > -0.46 && a < 0.44 && z > F * 0.55 && Math.abs(x) < W * 0.7 ? lip : typeof f === 'function' ? f(x, y, z) : f;
          };
  const headColor = paint(drawPattern(H.pattern, col, c0, r)),
    pieces = headShape(kind, c0, r).map((p) => ({ ...p, c: headColor, fur: shorter(1) })),
    belly = H.face ? hex(H.face, null) : null;
  if (belly)
    pieces.push({ d: ellipsoid(0, by + (height - by) * 0.3, F * 0.32, W * 0.72, Al * 0.66, F * 0.72), k: 0.06, c: paint(belly), fur: shorter(0.45) });
  const hc = hex(muzzle.color, hk === 'snout' ? blend(col, 0xffffff, 0.35) : 0xf6a821),
    hl = (num(muzzle.length, 35, hk === 'snout' ? 8 : 35, 90) / 100) * 0.75,
    hw = (num(muzzle.width, 60, 20, 110) / 100) * W;
  let tip = F;

  // A muzzle is thought of with the mouth closed. Here its halves open to the pose in which it is sewn.
  const opened = (f) => (x, y, z) => {
    const y0 = by + curve * x * x,
      v = y - y0,
      u = z - bz,
      a = Math.min(0.3, Math.abs(Math.atan2(v, u))) * Math.sign(v) * Math.max(0, Math.min(1, (u + 0.15) / 0.3)),
      c = Math.cos(a),
      s = Math.sin(a);
    return f(x, y0 + v * c - u * s, bz + u * c + v * s);
  };
  if (hk === 'snout') {
    pieces.push({
      d: opened(ellipsoid(0, by + 0.04, F * 0.55 + hl * 0.3, Math.max(0.16, hw), Math.max(0.15, Math.min(Al * 0.5, hw * 0.66)), F * 0.4 + hl * 0.62)),
      k: 0.12,
      c: paint(hc),
      fur: shorter(0.45),
    });
    tip = F * 0.95 + hl;
  }
  if (hk === 'beak') {
    pieces.push(
      { d: opened(ellipsoid(0, by, F * 0.72, Math.max(0.17, hw * 0.75), 0.17, 0.38)), k: 0.03, c: hc, fur: 0 },
      { d: opened(capsule([0, by, F * 0.85], [0, by - 0.03, F + hl * 0.8], Math.min(0.17, hw * 0.5), 0.06)), k: 0.08, c: hc, fur: 0 },
    );
    tip = F + hl;
  }
  if (hk === 'bill') {
    pieces.push({ d: opened(ellipsoid(0, by, F * 0.75 + hl * 0.4, Math.max(0.22, hw * 0.85), 0.11, 0.3 + hl * 0.55)), k: 0.05, c: hc, fur: 0 });
    tip = F + hl;
  }

  // Eyes: large and close together, unless the card says otherwise.
  const ne = [1, 2, 3].includes(+E.count) ? +E.count : 2,
    eyePlace = oneOf(E.place, ['front', 'top'], 'front'),
    mood = oneOf(E.mood, ['wide', 'sleepy', 'angry', 'sad', 'happy'], 'wide');
  let er = (num(E.size, 26, 12, 48) / 200) * clamp(W / 0.5, 0.75, 1.25);
  er = Math.min(er, ne === 3 ? W * 0.26 : W * 0.38, ne === 1 ? 1 : 0.24);
  const ex = ne === 1 ? 0 : clamp(er * 1.03 + num(E.gap, 4, 0, 60) / 420, er * (ne === 3 ? 1.75 : 1.0), W * 0.72);
  let ey = by + (height - by) * (kind === 'cone' ? 0.42 : 0.6),
    ez;
  if (eyePlace === 'top') {
    ey = height + er * 0.3 - (ne === 1 ? 0 : (1 - Math.sqrt(Math.max(0, 1 - (ex / W) ** 2))) * Al * 0.7);
    ez = F * (kind === 'box' || kind === 'drum' ? 0.66 : 0.42);
  } else ey = Math.max(ey, by + 0.1 + er * 0.8 + (hk === 'snout' ? hw * 0.3 : 0));
  const AN = { wide: [1.05, 0.12], sleepy: [0.5, 0.02], angry: [0.72, -0.28], sad: [0.7, 0.34], happy: [0.95, 0.2] }[mood];
  const eyes = {
    n: ne,
    x: ex,
    y: Math.min(ey, height + er * 0.4),
    z: ez,
    r: er,
    pupil: num(E.pupil, 40, 18, 65) / 100,
    bizco: ne === 2 ? 0.13 : 0.05,
    sink: 0.1,
    white: hex(E.white, 0xf7f2e6),
    lid:
      mood === 'wide' || E.lid === null || E.lid === 'none'
        ? mood === 'wide' || mood === 'happy'
          ? 0
          : blend(col, 0, 0.35)
        : hex(E.lid, mood === 'wide' ? 0 : blend(col, 0, 0.35)),
    droop: AN[0],
    slant: AN[1],
  };
  if (eyePlace === 'top')
    pieces.push(
      ...[-1, 1]
        .slice(ne === 1 ? 1 : 0)
        .map((l) => ({ d: ellipsoid(l * ex, eyes.y - er * 0.22, ez - er * 0.5, er * 1.1, er * 1.1, er), k: 0.06, c: headColor, fur: 0.3 })),
    );

  const mR = Math.max(W, F, er + ex) + 0.16,
    head = {
      mouth,
      pieces,
      cell: 0.03,
      box: [-mR, -0.12, -F - 0.16, mR, Math.max(height, eyes.y + er * 1.2) + 0.14, Math.max(tip, F) + 0.22],
      tongue: { len: Math.min(0.55, (tip - bz) * 0.62), width: Math.min(W * 0.42, hk === 'beak' ? 0.11 : 0.24), c: hex(M.tongue, 0xe0506a) },
      ...cloth(headFabric, col, H.tips, 1.6 * clamp((W * Al) / 0.3, 0.5, 1.5)),
    };
  const tb = hasBody ? oneOf(B.fabric, FABRICS, headFabric) : 'fleece',
    bc = hasBody ? hex(B.color, col) : col,
    width = hasBody ? (num(B.width, 90, 45, 150) / 100) * clamp(W, 0.42, 0.7) * 1.42 : 0;
  let body;
  if (hasBody) {
    const cb = drawPattern(B.pattern, bc, [0, -0.8, 0], [width, 0.95, width * 0.7]),
      bs = oneOf(B.shape, ['round', 'pear', 'slim', 'box'], 'round'),
      aw = bs === 'slim' ? width * 0.72 : width,
      af = Math.min(0.62, aw * 0.72);
    const P =
      bs === 'box'
        ? [{ d: box(0, -1, 0, aw, 0.82, af, 0.16) }]
        : [
            { d: ellipsoid(0, bs === 'pear' ? -1.05 : -0.88, 0, aw, 0.98, af) },
            { d: capsule([-aw * 0.5, -0.32, 0], [aw * 0.5, -0.32, 0], bs === 'pear' ? 0.16 : 0.21), k: 0.25 },
          ];
    P.push({ d: capsule([0, -0.25, 0], [0, 0.28, 0], Math.min(0.24, W * 0.45)), k: 0.12, c: B.neck ? hex(B.neck, col) : cb });
    for (const p of P) {
      p.c ??= cb;
      p.fur ??= 1;
    }
    if (B.belly) P.push({ d: ellipsoid(0, -0.85, af * 0.45, aw * 0.6, 0.72, af * 0.72), k: 0.06, c: hex(B.belly, 0xfff0cf), fur: 0.55 });
    body = {
      pieces: P,
      cell: 0.038,
      box: [-aw - 0.4, -1.95, -af - 0.2, aw + 0.4, 0.42, af + 0.35],
      ...cloth(tb, bc, B.tips, 1.7 * clamp(aw / 0.6, 0.6, 1.4)),
    };
  }
  let arms;
  if (A && A !== 'none') {
    const o = typeof A === 'object' ? A : {},
      ta = oneOf(o.fabric, FABRICS, hasBody ? tb : 'fleece'),
      ca = hex(o.color, hasBody ? bc : col),
      g = hasBody ? num(o.thick, 20, 10, 32) / 200 : 0.052,
      l = hasBody ? 1.15 : 0.64,
      x = hasBody ? Math.min(width * 0.78, width - 0.04) : W * 0.86;
    const t = cloth(ta, ca, o.tips, 0.33);
    arms = {
      x,
      y: hasBody ? -0.32 : cy - Al * 0.42,
      z: hasBody ? 0 : 0.06,
      r: g,
      len: l,
      rest: hasBody ? [x + 0.3, -0.9, 0.5] : [x + 0.27, cy - Al * 0.6, 0.36],
      c: drawPattern(o.pattern, ca, [0, 0, 0], [1, 1, 1]),
      cm: hex(o.hand, hasBody ? col : 0xfff3dc),
      hand: hasBody ? clamp(0.75 + g * 3, 0.9, 1.3) : 0.68,
      ...t,
      handFabric: { fleece: { nap: 0.015, layers: 10, grain: 4 } },
    };
  }

  const wear = (Array.isArray(j.wear) ? j.wear : j.wear ? [j.wear] : []).map((w) => ({ ...(typeof w === 'string' ? {} : w), kind: String(w?.kind ?? w).replace(/[\s_-]/g, '') })).slice(0, 5),
    fur = j.hair && j.hair !== 'none' ? j.hair : null,
    loose = (Array.isArray(j.parts) ? j.parts : []).filter((p) => p && typeof p === 'object').slice(0, 14);
  if ((j.parts?.length ?? 0) > 14) notes.push(['parts']);
  const make = (P, u, op = {}) =>
    fleece(sculpt({ pieces: P, box: bounds(P), cell: op.cell ?? 0.024 }), u, {}, { nap: 0.018, layers: 9, grain: 3.8, ...op });
  const inHand = [],
    hat = wear.some((w) => /hat|crown|cap|helmet/i.test(w.kind));
  function extras({ attach, castRay, surfaceAt, body: gc, shared }) {
    const bodySolid = (x, y, z) => Math.min(...body.pieces.map((p) => p.d(x, y, z)));
    const bodySurface = (x, y) => (body ? 1.2 - touch(bodySolid, [x, y, 1.2], [0, 0, -1], 0.004) : 0.3);
    if (j.nose && j.nose !== 'none' && hk !== 'beak' && hk !== 'bill') {
      const n = j.nose,
        s = num(n.size, 22, 6, 46) / 200,
        k = oneOf(n.shape, ['ball', 'button', 'long', 'pig'], 'ball'),
        y = Math.min(ey - er * 0.75, Math.max(by + 0.1 + s * 0.7, by + (ey - by) * 0.5)),
        cn = hex(n.color, 0xf0803c),
        z = surfaceAt(0, y);
      const P =
        k === 'long'
          ? [{ d: capsule([0, 0, -0.05], [0, -0.03, 0.16 + s * 1.6], s * 0.75, s * 0.9), c: cn }]
          : k === 'pig'
            ? [
                {
                  d: (x, Y, Z) => Math.max(Math.hypot(x / 1.25, Y) - s, Math.abs(Z) - 0.07),
                  c: (x, Y, Z) => (Math.hypot(Math.abs(x) - s * 0.45, Y) < s * 0.24 ? blend(cn, 0, 0.6) : cn),
                },
              ]
            : [{ d: ellipsoid(0, 0, 0, s * (k === 'button' ? 1.2 : 1.1), s * (k === 'button' ? 0.75 : 0.95), s * 0.95), c: cn }];
      attach(make(P, shared, { cell: 0.02, nap: 0.02, layers: 12 }), [0, y, z + s * 0.25], 1);
    }
    const smooth = hk === 'beak' || hk === 'bill',
      dt = smooth ? 'none' : oneOf(M.teeth, ['none', 'two', 'fangs', 'tusks', 'row'], 'none'),
      ivory = 0xfff3d8;
    if (dt !== 'none') {
      const up = dt !== 'tusks',
        X =
          dt === 'two'
            ? [-0.055, 0.055]
            : dt === 'row'
              ? [-0.21, -0.105, 0, 0.105, 0.21].map((v) => v * clamp(W / 0.5, 0.7, 1.2))
              : [-W * 0.36, W * 0.36];
      for (const x of X) {
        const s = up ? 1 : -1,
          y0 = by + curve * x * x,
          zz = surfaceAt(x, y0 + s * 0.2),
          yb = y0 + s * Math.max(0.06, (zz - bz) * 0.31 + 0.015),
          z = surfaceAt(x, yb, -0.03),
          P =
            dt === 'fangs' || dt === 'tusks'
              ? [{ d: capsule([0, 0, 0], [0, -s * 0.125, 0.02], 0.045, 0.016), c: ivory }]
              : [{ d: box(0, -s * 0.06, 0, 0.048, 0.085, 0.028, 0.02), c: ivory }];
        attach(make(P, shared, { cell: 0.016, nap: 0.01, layers: 6 }), [x, yb, z], up ? 1 : -1);
      }
    }
    if (M.cheeks && !smooth && !wear.some((w) => /moust/i.test(w.kind)))
      for (const l of [-1, 1]) {
        const y = by + 0.1,
          z = surfaceAt(l * W * 0.64, y);
        attach(make([{ d: ellipsoid(0, 0, 0, 0.085, 0.075, 0.035), c: hex(M.cheeks, 0xf2708a) }], shared, { cell: 0.018 }), [l * W * 0.64, y, z], 1);
      }
    if (fur) {
      const cp = hex(fur.color, 0x5b3020),
        hairStyle = oneOf(fur.style, ['mop', 'spikes', 'mohawk', 'bun', 'pigtails', 'curls', 'tuft', 'fringe'], 'mop'),
        G = new THREE.Group(),
        az = dice(9);
      const base = headShape(kind, c0, r),
        sd = (x, y, z) => {
          let d = 9;
          for (const p of base) d = Math.min(d, p.d(x, y, z));
          return d;
        },
        hairline = eyePlace === 'top' ? height - 0.1 : Math.min(height - 0.1, ey + er * 0.95);
      const cut =
        hairStyle === 'mohawk'
          ? (x, y, z) => Math.max(Math.abs(x) - 0.09, hairline - y - Math.max(0, -z) * 1.2)
          : hairStyle === 'tuft'
            ? (x, y, z) => Math.hypot(x, z) - 0.13
            : (x, y, z) => (hairline - y + (z + F * 0.1) * 0.75 * (z < 0 ? 1.4 : 0.1)) * 0.7;
      const P = [{ d: (x, y, z) => Math.max(sd(x, y, z) - 0.025, cut(x, y, z), cy - y - Al * 0.7), c: cp, fur: 1 }],
        cj = [-W - 0.12, cy - Al * 0.8, -F - 0.12, W + 0.12, height + 0.14, F + 0.12],
        m = sculpt({ pieces: P, box: cj, cell: 0.032 });
      const len = num(fur.length, 25, 8, 60) / 100;
      if (m.idx.length) {
        G.add(fleece(m, shared, {}, { nap: 0.03, layers: 7 }));
        const p = { count: 5200, len, width: 0.026, tips: blend(cp, 0xffffff, 0.45), blend: 0.3 };
        if (hairStyle === 'spikes' || hairStyle === 'mohawk' || hairStyle === 'tuft')
          Object.assign(p, { count: hairStyle === 'spikes' ? 3200 : 1500, comb: [0, 0.5, -0.05], lift: 1.3, width: 0.034, wavy: 0.2 });
        if (hairStyle === 'bun' || hairStyle === 'pigtails') Object.assign(p, { len: 0.1, comb: [0, -0.4, -0.5], count: 6000 });
        if (hairStyle !== 'curls') G.add(strands(m, shared, {}, p));
        else {
          const C = [];
          for (let i = 0; i < 150; i++) {
            const k = (((az() * m.pos.length) / 3) | 0) * 3,
              o = V(m.pos[k], m.pos[k + 1], m.pos[k + 2]),
              n = V(m.nor[k], m.nor[k + 1], m.nor[k + 2]),
              q = 0.05 + az() * 0.035,
              u = V(az() - 0.5, az() - 0.5, az() - 0.5)
                .cross(n)
                .normalize(),
              w = u.clone().cross(n),
              L = [];
            for (let s = 0; s < 15; s++) {
              const a = (s / 14) * 12;
              L.push(
                o
                  .clone()
                  .addScaledVector(n, 0.01 + s * 0.008)
                  .addScaledVector(u, Math.cos(a) * q)
                  .addScaledVector(w, Math.sin(a) * q),
              );
            }
            C.push(new THREE.CatmullRomCurve3(L));
          }
          G.add(yarn(C, cp, 0.021));
        }
      }
      const ball = (x, y, z, q) => {
        const b = make([{ d: ellipsoid(0, 0, 0, q, q, q), c: cp, fur: 1 }], shared, { nap: 0.03 });
        b.position.set(x, y, z);
        G.add(b);
        const mm = sculpt({
            pieces: [{ d: ellipsoid(0, 0, 0, q, q, q), c: cp }],
            box: [-q - 0.1, -q - 0.1, -q - 0.1, q + 0.1, q + 0.1, q + 0.1],
            cell: 0.034,
          }),
          h = strands(
            mm,
            shared,
            {},
            { count: 1500, len: hairStyle === 'bun' ? 0.1 : len, width: 0.024, tips: blend(cp, 0xffffff, 0.45), blend: 0.3 },
          );
        h.position.copy(b.position);
        G.add(h);
      };
      if (hairStyle === 'bun') ball(0, height + 0.1, -F * 0.25, 0.19);
      if (hairStyle === 'pigtails') {
        ball(-W - 0.02, cy + Al * 0.45, -0.05, 0.15);
        ball(W + 0.02, cy + Al * 0.45, -0.05, 0.15);
      }
      const g = attach(G, [0, cy + Al * 0.5, -0.05], 1);
      G.position.set(0, -cy - Al * 0.5, 0.05);
    }
    for (const p of loose) {
      const t = oneOf(p.shape, SHAPES, 'ball'),
        z0 = Array.isArray(p.size) ? p.size : [20, 20, 10],
        w = (num(z0[0], 20, 3, 130) / 100) * fit * 0.95,
        l = Math.min((num(z0[1], 20, 3, 130) / 100) * fit * 0.95, t === 'disc' ? w * 0.14 : 9) * (t === 'fin' && /body|back/.test(p.on) ? 1.7 : 1),
        th = (num(z0[2], Math.min(w, l) * 60, 3, 130) / 100) * fit * 0.95,
        c = hex(p.color, col),
        c2 = hex(p.color2, blend(c, 0xffffff, 0.5));
      let on = oneOf(
          p.on,
          ['bodyback', 'bodyfront', 'bodysides', 'handr', 'handl', 'top', 'left', 'right', 'sides', 'front', 'back', 'bottom'],
          'top',
        ),
        a = (Array.isArray(p.at) ? p.at : [0, 0]).map((v) => num(v, 0, -100, 100) / 100);

      // Wings leave from the sides of the body, and ears move apart under a hat.
      if (body && on === 'back' && p.mirror && ['fin', 'leaf'].includes(t)) {
        on = 'bodysides';
        a[0] = 0.5;
      }
      if (on === 'top' && p.mirror && hat && Math.abs(a[0]) < 0.8) a[0] = 0.8;
      const tilt = ((/side|left|right/.test(on) ? num(p.tilt, 0, -40, 45) : num(p.tilt, 0, -180, 180)) * Math.PI) / 180,
        mat = oneOf(p.material, ['metal', 'plastic', 'glow', 'fur', 'felt'], 'felt');
      const painted = p.pattern
          ? drawPattern({ kind: p.pattern.kind ?? p.pattern, color: p.pattern.color ?? p.color2 }, c, [0, l / 2, 0], [w / 2, l / 2, th / 2])
          : c,
        P = t === 'tentacle' ? partShape(t, w * 1.15, Math.max(0.55, l * 1.4), th, painted, c2) : partShape(t, w, l, th, painted, c2);
      const build = () => {
        const lb = bounds(P);
        let o;
        if (mat === 'fur') {
          const m = sculpt({ pieces: P, box: lb, cell: 0.028 });
          o = new THREE.Group();
          o.add(
            fleece(m, shared, {}, { nap: 0.025, layers: 7 }),
            strands(
              m,
              shared,
              {},
              { count: Math.round(clamp(w * l * 9000, 400, 4000)), len: 0.14, width: 0.02, tips: blend(c, 0xffffff, 0.5), blend: 0.4 },
            ),
          );
        } else if (mat === 'felt') o = make(P, shared);
        else {
          const m = sculpt({ pieces: P, box: lb, cell: 0.018 }),
            g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
          g.setAttribute('normal', new THREE.BufferAttribute(m.nor, 3));
          g.setAttribute('color', new THREE.BufferAttribute(m.col, 3));
          g.setIndex(new THREE.BufferAttribute(m.idx, 1));
          o = new THREE.Mesh(
            g,
            mat === 'metal'
              ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.8 })
              : mat === 'glow'
                ? new THREE.MeshStandardMaterial({ vertexColors: true, emissive: c, emissiveIntensity: 1.1, roughness: 0.5 })
                : Object.assign(plastic(0xffffff), { vertexColors: true }),
          );
          o.castShadow = o.receiveShadow = true;
        }
        return o;
      };
      const sides =
        on === 'sides' || on === 'bodysides'
          ? [-1, 1]
          : p.mirror && ['top', 'front', 'back', 'bodyfront', 'bodyback'].includes(on) && Math.abs(a[0]) > 0.04
            ? [-1, 1]
            : [0];
      for (const s0 of t === 'tentacle' && on === 'bodysides'
        ? sides.flatMap((l) => [
            [l, 0],
            [l, 1],
          ])
        : sides.map((l) => [l, 0]))
        for (const [s, row] of [s0]) {
          const o = build(),
            sg = s || 1,
            g = new THREE.Group();
          g.add(o);
          if (s < 0) o.scale.x = 1;
          if (on.startsWith('hand')) {
            inHand.push([g, on === 'handr' ? -1 : 1, tilt]);
            continue;
          }
          if (on.startsWith('body')) {
            if (!body) continue;
            if (on === 'bodysides') {
              const y = -0.62 + a[0] * 0.4 - row * 0.3;
              const x = 1.4 - touch(bodySolid, [1.4, y, 0.1], [-1, 0, 0], 0.004);
              g.position.set(x * sg, y, 0.1);
              if (sg < 0) o.rotation.y = Math.PI;
              g.rotation.z = -sg * (Math.PI / 2 - tilt + row * 0.35);
              gc.add(g);
              continue;
            }
            const f = on === 'bodyfront',
              X = (s ? Math.abs(a[0]) * sg : a[0]) * width * 0.7,
              Y = -0.62 + a[1] * 0.5,
              Z = bodySurface(X, Y);
            g.position.set(X, Y, f ? Z - 0.015 : -Z * 0.9);
            if (f) {
              o.position.y = -l * 0.42;
              g.rotation.z = -tilt * sg;
            } else g.rotation.set(-1.0, 0, -tilt * sg);
            gc.add(g);
            continue;
          }
          let q, side;
          // "on" is the direction in which the piece leaves.
          if (on === 'top') {
            const x = (s ? Math.abs(a[0]) * sg : a[0]) * W * 0.88;
            q = castRay([x, 2.6, a[1] * F * 0.8], [0, -1, 0]);
            if (q.y < cy) q.set(x, cy + Al * 0.5, a[1] * F * 0.5);
            g.rotation.z = -tilt * (s || Math.sign(a[0]) || 1);
            side = 1;
            if (t === 'ring') {
              o.rotation.x = Math.PI / 2;
              o.position.set(0, 0.02, -l * 0.42);
              if (Math.abs(a[0]) > 0.2) q.y += 0.02;
            }

            // Wide pieces (shades, mushroom caps, craters) come down until they rest, without covering the eyes.
            if (['shade', 'dome', 'drum', 'disc', 'cone', 'ring'].includes(t) && w > 0.3 && Math.abs(a[0]) < 0.2) {
              const highest = Math.max(eyes.y + er * 0.75, cy);
              let y = q.y;
              const ap = Math.min(w * 0.36, W * 0.82);
              while (y > highest && Math.min(...headShape(kind, c0, r).map((f) => f.d(ap, y, 0))) > 0) y -= 0.015;
              q.y = Math.max(y, highest);
            }
          } else if (on === 'front' || on === 'back') {
            const x = (s ? Math.abs(a[0]) * sg : a[0]) * W * 0.9,
              y = on === 'front' && Math.abs(a[0]) < 0.6 && Math.abs(cy + a[1] * Al * 0.9 - by) < 0.24 ? by - 0.27 : cy + a[1] * Al * 0.9,
              d = on === 'front' ? 1 : -1;
            q = castRay([x, y, 2.4 * d], [0, 0, -d]);
            if (d > 0 && !['cone', 'stick', 'curl', 'drum', 'disc', 'flower'].includes(t)) {
              o.position.y = -l * 0.42;
              g.rotation.z = -tilt * (s || 1);
            } else {
              g.rotation.set(d * (Math.PI / 2 - (['drum', 'disc', 'flower'].includes(t) ? 0 : tilt)), 0, 0);
            }
            side = d > 0 ? (y > by + curve * x * x ? 1 : -1) : undefined;
          } else if (on === 'bottom') {
            q = V(0, cy - Al * 0.93, 0);
            g.rotation.z = Math.PI;
            side = -1;
          } else {
            const L = on === 'left' ? -1 : on === 'right' ? 1 : s;
            q = castRay([2.4 * L, cy + a[0] * Al * 0.85, a[1] * F * 0.8 - 0.06], [-L, 0, 0]);
            g.rotation.z = t === 'arch' ? 0 : -L * (Math.PI / 2 - tilt);
            if (L < 0 && t !== 'arch') o.rotation.y = Math.PI;
            if (t === 'arch') o.rotation.z = 0;
          }
          attach(g, [q.x, q.y, q.z], side);
        }
    }
    for (const w of wear) {
      const k = oneOf(
          w.kind,
          [
            'glasses',
            'scarf',
            'bowtie',
            'necktie',
            'necklace',
            'buttons',
            'tophat',
            'witchhat',
            'beret',
            'crown',
            'chefhat',
            'cowboyhat',
            'cap',
            'helmet',
            'eyepatch',
            'moustache',
            'beard',
          ],
          '',
        ),
        c = hex(w.color, 0xd8352f),
        c2 = hex(w.color2, 0xfff0d2),
        neck = hasBody ? 0.04 : cy - Al * 0.8,
        front = hasBody ? 0.3 : F * 0.7,
        parent = hasBody ? gc : null,
        cu = (o) => {
          if (parent) parent.add(o);
          else attach(o, [0, neck, 0], -1);
        };
      if (!k) {
        notes.push(['wear', String(w.kind).slice(0, 30)]);
        continue;
      }
      if (k === 'glasses') {
        const mt = new THREE.MeshStandardMaterial({ color: c, roughness: 0.35, metalness: 0.5 }),
          G = new THREE.Group(),
          z = (ez ?? surfaceAt(ex, ey)) + er * 0.98;
        for (const l of ne === 1 ? [0] : [-1, 1]) {
          const a = new THREE.Mesh(new THREE.TorusGeometry(er * 1.22, 0.017, 10, 40), mt);
          a.position.x = l * Math.max(ex, er * 1.24);
          a.castShadow = true;
          G.add(a);
          if (l) {
            const p = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.5), mt);
            p.rotation.x = Math.PI / 2;
            p.position.set(l * (Math.max(ex, er * 1.24) + er * 1.2), 0.02, -0.24);
            G.add(p);
          }
        }
        attach(G, [0, eyes.y - 0.01, z], 1);
      } else if (k === 'scarf') {
        const f = (x, y, z) => (Math.sin(Math.atan2(x, z) * 9 + y * 5) > 0 ? c : c2),
          R = hasBody ? 0.29 : W * 0.72,
          y0 = hasBody ? 0.05 : 0;
        cu(
          make(
            [
              { d: ring(0, y0, 0.02, R, 0.11), c: f },
              {
                d: capsule([0.18, y0 - 0.1, R + 0.06], [0.24, y0 - 0.62, R + 0.2], 0.09, 0.12),
                c: (x, y) => (Math.sin(y * 26) > 0 ? c : c2),
                k: 0.05,
              },
            ],
            shared,
            { cell: 0.03, nap: 0.036, layers: 13, grain: 2.5 },
          ),
        );
      } else if (k === 'bowtie') {
        const o = make(
          [
            { d: ellipsoid(-0.14, 0.0, 0, 0.15, 0.11, 0.06), c },
            { d: ellipsoid(0.14, 0, 0, 0.15, 0.11, 0.06), c },
            { d: ellipsoid(0, 0, 0.03, 0.055, 0.06, 0.06), c: c2 },
          ],
          shared,
        );
        if (hasBody) {
          o.position.set(0, -0.1, bodySurface(0, -0.1) + 0.05);
          gc.add(o);
        } else attach(o, [0, cy - Al * 0.7, surfaceAt(0, cy - Al * 0.7) + 0.02], -1);
      } else if (k === 'necktie') {
        if (hasBody) {
          const o = make(
            [
              { d: capsule([0, 0, 0], [0, -0.42, 0.05], 0.055, 0.11), c: drawPattern({ kind: 'stripes', color: c2 }, c, [0, 0, 0], [1, 1, 1]) },
              { d: ellipsoid(0, 0.02, 0.02, 0.08, 0.07, 0.06), c },
            ].map((p) => ({ ...p, d: (x, y, z) => Math.max(p.d(x, y, z), Math.abs(z - 0.02) - 0.06) })),
            shared,
          );
          o.position.set(0, -0.12, bodySurface(0, -0.35) - 0.01);
          gc.add(o);
        }
      } else if (k === 'necklace') {
        if (hasBody)
          for (let i = 0; i < 15; i++) {
            const a = -1.5 + (3 * i) / 14,
              b = new THREE.Mesh(new THREE.SphereGeometry(0.045, 18, 14), plastic(c, 0.2)),
              x = Math.sin(a) * 0.3,
              y = -0.1 - 0.2 * Math.cos(a);
            b.position.set(x, y, bodySurface(x, y) + 0.035);
            b.castShadow = true;
            gc.add(b);
          }
      } else if (k === 'buttons') {
        for (const y of [-0.35, -0.6, -0.85]) {
          const b = new THREE.Mesh(new THREE.SphereGeometry(0.06, 20, 14), plastic(c, 0.3));
          b.scale.z = 0.4;
          b.castShadow = true;
          if (hasBody) {
            b.position.set(0, y, bodySurface(0, y) + 0.02);
            gc.add(b);
          }
        }
      } else if (k === 'eyepatch') {
        const G = new THREE.Group();
        G.add(make([{ d: ellipsoid(0, 0, 0, er * 1.1, er * 1.05, 0.05), c: hex(w.color, 0x26232a) }], shared));
        attach(G, [ne === 1 ? 0 : ex, eyes.y, (ez ?? surfaceAt(ex, ey)) + er * 0.85], 1);
      } else if (k === 'moustache' || k === 'beard') {
        const mo = k === 'moustache',
          zb = surfaceAt(0, by + 0.2),
          y = mo ? by + (smooth ? (F * 0.95 - bz) * 0.31 + 0.15 : Math.max(0.17, (zb - bz) * 0.31 + 0.06)) : by - 0.16,
          P = mo
            ? [-1, 1].map((l) => ({ d: capsule([l * 0.05, 0, 0], [l * W * 0.46, -0.03, -0.06], 0.06, 0.025), c, fur: 1 }))
            : [{ d: ellipsoid(0, 0, 0, W * 0.5, 0.13, 0.12), c, fur: 1 }],
          m = sculpt({ pieces: P, box: bounds(P), cell: 0.028 }),
          G = new THREE.Group();
        G.add(
          fleece(m, shared, {}, { nap: 0.03, layers: 7 }),
          strands(
            m,
            shared,
            {},
            { count: mo ? 1300 : 2600, len: mo ? 0.08 : 0.42, width: 0.024, tips: blend(c, 0xffffff, 0.5), blend: 0.35, comb: [0, -0.8, 0.2] },
          ),
        );
        attach(G, [0, y, surfaceAt(0, y) + 0.02], mo ? 1 : -1);
      } else {
        const R = clamp(W * 0.66, 0.28, 0.5) * (eyePlace === 'top' ? 0.72 : 1),
          P = {
            tophat: [
              { d: cylinder(0, 0.02, 0, R * 1.15, 0.03, 0.025), c },
              { d: cylinder(0, 0.28, 0, R * 0.74, 0.28, 0.05), c: (x, y) => (y < 0.13 ? c2 : c) },
            ],
            witchhat: [
              { d: cylinder(0, 0.02, 0, R * 1.35, 0.03, 0.025), c },
              { d: capsule([0, 0, 0], [0.1, 0.72, 0], R * 0.72, 0.04), k: 0.06, c: (x, y) => (y > 0.08 && y < 0.18 ? c2 : c) },
            ],
            beret: [
              { d: ellipsoid(0.06, 0.06, 0, R * 1.05, 0.13, R), c },
              { d: capsule([0.06, 0.15, 0], [0.06, 0.26, 0], 0.025), c },
            ],
            crown: [
              {
                d: (x, y, z) => {
                  const q = Math.hypot(x, z),
                    a = Math.atan2(x, z);
                  return Math.max(Math.abs(q - R * 0.72) - 0.035, -y - 0.03, (y - 0.2 - 0.1 * Math.cos(a * 7)) * 0.7);
                },
                c,
              },
            ],
            chefhat: [
              { d: cylinder(0, 0.12, 0, R * 0.66, 0.15, 0.04), c: hex(w.color, 0xfff8ea) },
              ...[0, 1, 2, 3, 4, 5].map((i) => ({
                d: ellipsoid(Math.sin(i * 1.047) * R * 0.5, 0.38, Math.cos(i * 1.047) * R * 0.5, R * 0.5, 0.2, R * 0.5),
                k: 0.05,
                c: hex(w.color, 0xfff8ea),
              })),
            ],
            cowboyhat: [
              { d: (x, y, z) => Math.max(Math.hypot(x / 1.25, z) - R * 1.2, Math.abs(y - 0.02 - x * x * 0.55) - 0.03) * 0.7, c },
              { d: ellipsoid(0, 0.14, 0, R * 0.74, 0.28, R * 0.7), k: 0.05, c: (x, y) => (y < 0.13 ? c2 : c) },
            ],
            cap: [
              { d: (x, y, z) => Math.max(ellipsoid(0, 0, 0, R * 0.98, 0.32, R)(x, y, z), -y - 0.05), c },
              { d: ellipsoid(0, 0, R * 1.05, R * 0.7, 0.035, R * 0.55), c: c2 },
            ],
            helmet: [
              { d: (x, y, z) => Math.max(ellipsoid(0, -0.05, 0, W * 1.02, 0.42, F * 1.02)(x, y, z), -y - 0.08), c },
              { d: ring(0, -0.06, 0, Math.min(W, F), 0.05), c: c2 },
            ],
          }[k];
        const o = make(P, shared, { cell: 0.028, nap: 0.022 }),
          above = fur && oneOf(fur.style, ['mop', 'curls', 'spikes'], '') ? 0.05 : 0,
          base = Math.sqrt(Math.max(0, 1 - Math.min(0.9, (R * 0.62) / W) ** 2));
        let y = kind === 'box' || kind === 'drum' ? height - 0.03 : cy + Al * base;
        if (kind === 'cone') y = height - 0.22;
        if (eyePlace === 'top') y = eyes.y + er * 0.3;
        attach(o, [0, y + above + (eyePlace === 'top' ? 0.02 : 0), eyePlace === 'top' ? -F * 0.12 : -F * 0.08], 1);
        o.rotation.set(-0.06, 0, -0.07);
      }
    }
  }
  const voice = oneOf(j.voice, ['deep', 'low', 'mid', 'high', 'squeaky'], 'mid'),
    n = String(j.name || '?').slice(0, 40),
    level = hasBody ? 1.05 : -0.13 + num(j.lift, 0, 0, 40) / 100;
  return {
    id,
    name: n,
    what: String(j.what || '').slice(0, 60),
    say: String(j.say || 'Hola.').slice(0, 220),
    place: hasBody ? [0, clamp(1.62 - Al * 0.6, 1.0, 1.4), -0.9] : [0, level, 0.3],
    drop: 3.6,
    alone: true,
    notes,
    voice: {
      tone: { deep: 80, low: 115, mid: 165, high: 225, squeaky: 300 }[voice],
      wave: 0.8,
      pace: (num(j.pace, 50, 0, 100) / 100) * -0.09 + 0.205,
    },
    phase: (n.length * 1.7) % 11,
    height:
      height +
      Math.max(
        0,
        ...wear.map((w) => (/hat|crown|helmet|cap/.test(String(w.kind).toLowerCase()) ? (/top|witch|chef/.test(w.kind) ? 0.4 : 0.15) : 0)),
        fur ? 0.15 : 0,
        ...loose
          .filter((p) => oneOf(p.on, ['bodyback', 'bodyfront', 'top'], 'top') === 'top' && p.on !== 'front' && p.on !== 'sides')
          .map((p) => (num(p.size?.[1], 0, 0, 130) / 100) * fit * 0.8),
      ),
    neck: hasBody ? -0.08 : 0,
    head,
    body,
    eyes,
    arms,
    extras,

    // What the hand holds stays upright while the arm turns.
    after(m) {
      for (const e of inHand) {
        const b = (e.b = m.arms.find((q) => q.side === e[1]));
        if (b) {
          e[0].position.set(0, -0.2 * (b.b.hand ?? 1), 0.1);
          e[0].scale.setScalar(1.25);
          b.hand.add(e[0]);
        }
      }
    },
    tick() {
      for (const [g, l, t, b = null] of inHand.map((e) => [...e, e.b]))
        if (b)
          g.quaternion
            .copy(b.hand.quaternion)
            .invert()
            .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.12, 0, t - l * 0.2)));
    },
  };
}
