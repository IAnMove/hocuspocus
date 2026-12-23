// The cast. Each entry describes only shape, cloth and character. The recipe adds the rest.
import * as THREE from 'three';
import { ellipsoid, capsule, box, ring, cylinder, dice } from './mesh.js';
import { yarn } from './fabric.js';
import { plastic } from './puppet.js';
const V = (x, y, z) => new THREE.Vector3(x, y, z),
  curve = (p) => new THREE.CatmullRomCurve3(p.map((a) => V(...a)));

const borrasca = {
  id: 'borrasca',
  name: 'Borrasca',
  what: ['Bestia peluda', 'Hairy beast'],
  place: [0, 1.05, -1.25],
  drop: 3.4,
  voice: { tone: 82, wave: 0.9, pace: 0.19 },
  phase: 2,
  say: ['¡Buenas noches! ¿Alguien ha visto mi merienda? Era un sofá.', 'Good evening! Has anyone seen my snack? It was a sofa.'],
  head: {
    box: [-1, -0.2, -0.85, 1, 1.4, 1.05],
    cell: 0.034,
    mouth: { y: 0.5, z: -0.02, a: 0.3, curve: 0.16, max: 0.8, k: 0.09 },
    tongue: { len: 0.52, width: 0.24 },
    pieces: [
      { d: ellipsoid(0, 0.66, -0.05, 0.7, 0.56, 0.58), c: 0x7b3f9e, fur: (x, y, z) => 0.75 + 0.5 * Math.max(0, y - 0.7) },
      {
        d: ellipsoid(0, 0.47, 0.3, 0.62, 0.33, 0.46),
        c: 0xa45bb8,
        k: 0.2,
        fur: (x, y, z) => {
          const a = Math.abs(Math.atan2(y - 0.5 - 0.16 * x * x, z + 0.02));
          return a < 0.5 ? 0.07 : a < 0.8 ? 0.2 : 0.5;
        },
      },
    ],
    fleece: { nap: 0.03, layers: 6 },
    fur: [{ count: 21000, len: 0.3, width: 0.021, tips: 0xf0a8e0, blend: 0.4, comb: [0, -0.75, 0.12], lift: 0.7 }],
  },
  body: {
    box: [-1.2, -1.9, -0.85, 1.2, 0.35, 0.85],
    pieces: [
      { d: ellipsoid(0, -0.85, 0, 0.9, 1.0, 0.62), c: 0x7b3f9e, fur: 1 },
      { d: ellipsoid(0, -0.05, 0, 0.5, 0.4, 0.42), c: 0x7b3f9e, k: 0.3, fur: 1 },
      { d: ellipsoid(0, -0.85, 0.3, 0.55, 0.75, 0.4), c: 0xc886cf, k: 0.1, fur: 0.7 },
    ],
    fleece: { nap: 0.03, layers: 6 },
    fur: [{ count: 15000, len: 0.34, width: 0.024, tips: 0xf0a8e0, blend: 0.35 }],
  },
  eyes: { x: 0.2, y: 1.13, z: 0.36, r: 0.2, pupil: 0.4, bizco: 0.16, lid: 0x5d2b80, droop: 0.92, slant: 0.16 },
  arms: {
    x: 0.72,
    y: -0.3,
    r: 0.15,
    len: 1.35,
    rest: [1.12, -1.05, 0.5],
    c: 0x7b3f9e,
    cm: 0xc886cf,
    hand: 1.35,
    fleece: { nap: 0.03, layers: 6 },
    fur: [{ count: 5200, len: 0.27, width: 0.022, tips: 0xf0a8e0, blend: 0.35, comb: [0, -0.8, 0] }],
  },
  extras({ attach, felt, surfaceAt }) {
    attach(
      felt([{ d: ellipsoid(0, 0, 0, 0.17, 0.13, 0.13), c: 0xf0803c }], [-0.25, -0.2, -0.2, 0.25, 0.2, 0.2], 0.022, { nap: 0.02, layers: 12 }),
      [0, 0.82, surfaceAt(0, 0.8, 0.02)],
      1,
    );
    for (const l of [-1, 1]) {
      const p = [
          [0, 0, 0],
          [0.17, 0.13, 0],
          [0.24, 0.32, 0.02],
          [0.17, 0.5, 0.05],
        ],
        r = [0.13, 0.105, 0.07, 0.035],
        F = [];
      for (let i = 0; i < 3; i++)
        F.push({
          d: capsule(
            p[i].map((v, k) => (k ? v : v * l)),
            p[i + 1].map((v, k) => (k ? v : v * l)),
            r[i],
            r[i + 1],
          ),
          k: i ? 0.05 : 0,
          c: (x, y) => (Math.sin(y * 34) > 0.1 ? 0xf4c145 : 0xd98a1f),
        });
      attach(felt(F, [-0.45, -0.2, -0.2, 0.45, 0.62, 0.2]), [l * 0.45, 1.1, -0.05], 1);
      attach(
        felt([{ d: capsule([0, 0, 0], [0, 0.13, 0.02], 0.06, 0.024), c: 0xfff3d8 }], [-0.1, -0.1, -0.1, 0.1, 0.22, 0.1], 0.018),
        [l * 0.27, 0.27, surfaceAt(l * 0.27, 0.3, -0.01)],
        -1,
      );
    }
  },
};

const skin = 0xf2789a,
  lip = (x, y, z) => {
    const a = Math.atan2(y - 0.4 - 0.3 * x * x, z - 0.05);
    return a > -0.47 && a < 0.46 && z > 0.3 && Math.abs(x) < 0.3 ? 0xc4183c : skin;
  },
  stripes = (x, y) => (Math.sin(y * 30) > 0 ? 0x1c8a86 : 0xf3e4c0);
const aurelia = {
  id: 'aurelia',
  name: 'Doña Aurelia',
  what: ['Señora de fieltro', 'Felt lady'],
  place: [2.15, 1.3, -1.2],
  drop: 3.6,
  voice: { tone: 235, wave: 0.5, pace: 0.15 },
  phase: 5,
  say: ['A ver, silencio en la sala. Que empieza la función y yo no veo nada.', 'Quiet in the house, please. The show is starting and I cannot see a thing.'],
  head: {
    box: [-0.75, -0.05, -0.65, 0.75, 1.25, 0.85],
    cell: 0.026,
    mouth: { y: 0.4, z: 0.05, a: 0.3, curve: 0.3, max: 0.75, k: 0.05 },
    tongue: { len: 0.3, width: 0.14 },
    pieces: [
      { d: ellipsoid(0, 0.68, 0, 0.43, 0.5, 0.42), c: lip },
      { d: ellipsoid(0, 0.34, 0.12, 0.36, 0.23, 0.32), k: 0.14, c: lip },
      { d: ellipsoid(0.45, 0.62, -0.02, 0.07, 0.12, 0.08), k: 0.04, c: skin },
      { d: ellipsoid(-0.45, 0.62, -0.02, 0.07, 0.12, 0.08), k: 0.04, c: skin },
    ],
    fleece: { nap: 0.026, layers: 16, seam: 0.8 },
  },
  body: {
    box: [-0.85, -1.9, -0.55, 0.85, 0.4, 0.6],
    pieces: [
      { d: ellipsoid(0, -0.95, 0, 0.62, 1.0, 0.42), c: stripes },
      { d: capsule([-0.36, -0.3, 0], [0.36, -0.3, 0], 0.2), k: 0.25, c: stripes },
      { d: capsule([0, -0.2, 0], [0, 0.35, 0], 0.15), k: 0.05, c: skin },
      { d: ring(0, -0.06, 0, 0.2, 0.075), c: 0x1c8a86 },
    ],
    fleece: { nap: 0.034, layers: 14, grain: 2.4 },
  },
  eyes: { x: 0.135, y: 0.8, r: 0.125, pupil: 0.4, bizco: 0.1, lid: 0x9b6fd0, droop: 0.74, slant: 0.08, sink: 0.1 },
  arms: {
    x: 0.44,
    y: -0.32,
    r: 0.105,
    len: 1.12,
    rest: [0.72, -0.82, 0.55],
    c: (x, y) => (Math.sin(y * 30) > 0 ? 0x1c8a86 : 0xf3e4c0),
    cm: skin,
    cuff: 0x1c8a86,
    fleece: { nap: 0.032, layers: 12, grain: 2.4 },
  },
  extras({ attach, felt, surfaceAt, body }) {
    attach(
      felt([{ d: ellipsoid(0, 0, 0, 0.1, 0.1, 0.15), c: 0xe0567e }], [-0.17, -0.17, -0.22, 0.17, 0.17, 0.22], 0.018, { nap: 0.018, layers: 14 }),
      [0, 0.62, surfaceAt(0, 0.62, 0.07)],
      1,
    );

    // A bun and a fringe of yarn, strand by strand.
    const az = dice(4),
      H = [];
    for (let i = 0; i < 46; i++) {
      const a = -1.75 + (3.5 * i) / 45,
        r = 0.02 * az();
      H.push(
        curve([
          [0, 1.22 + r, -0.16],
          [Math.sin(a) * 0.25, 1.21 + r, -0.1 + Math.cos(a) * 0.2],
          [Math.sin(a) * 0.44, 1.03 + r, -0.04 + Math.cos(a) * 0.34],
          [Math.sin(a) * (0.5 + r), 0.84 + 0.07 * Math.cos(a) + 0.1 * Math.cos(a * 2) ** 2, -0.05 + Math.cos(a) * 0.4],
        ]),
      );
    }
    for (let i = 0; i < 72; i++) {
      const a = 1.6 + (3.1 * i) / 71;
      H.push(
        curve([
          [0, 1.22, -0.16],
          [Math.sin(a) * 0.36, 1.08, Math.cos(a) * 0.36],
          [Math.sin(a) * 0.5, 0.75, Math.cos(a) * 0.48],
          [Math.sin(a) * 0.42, 0.4, Math.cos(a) * 0.42],
        ]),
      );
    }
    for (let i = 0; i < 26; i++) {
      const t = (i / 26) * Math.PI,
        u = az() * 6.28,
        P = [];
      for (let k = 0; k < 13; k++) {
        const s = (k / 12) * 6.28 + u;
        P.push([Math.cos(s) * 0.22 * Math.cos(t), 1.38 + Math.sin(s) * 0.19, -0.17 + Math.cos(s) * 0.22 * Math.sin(t)]);
      }
      H.push(curve(P));
    }
    attach(yarn(H, 0xe9dcf5, 0.024), [0, 0.95, -0.1], 1).children[0].position.set(0, -0.95, 0.1);
    const gold = new THREE.MeshStandardMaterial({ color: 0xe0a83a, roughness: 0.3, metalness: 0.85 }),
      G = new THREE.Group();
    for (const l of [-1, 1]) {
      const a = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.013, 10, 40), gold);
      a.position.set(l * 0.175, 0, 0);
      a.scale.y = 0.88;
      a.castShadow = true;
      G.add(a);
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.5), gold);
      p.rotation.x = Math.PI / 2;
      p.position.set(l * 0.345, 0.02, -0.24);
      G.add(p);
    }
    attach(G, [0, 0.73, surfaceAt(0.14, 0.72, 0.13)], 1);
    for (let i = 0; i < 15; i++) {
      const a = -1.5 + (3 * i) / 14,
        b = new THREE.Mesh(new THREE.SphereGeometry(0.042, 18, 14), plastic(0xfff6ea, 0.2));
      b.position.set(Math.sin(a) * 0.34, -0.12 - 0.17 * Math.cos(a), 0.06 + Math.cos(a) * 0.35);
      b.castShadow = true;
      body.add(b);
    }
  },
};

const yellow = 0xf6a821,
  night = 0x24478f;
const fermin = {
  id: 'fermin',
  name: 'Fermín',
  what: ['Cuervo de plumas', 'Feathered crow'],
  place: [-2.15, 1.2, -1.2],
  drop: 3.4,
  voice: { tone: 150, wave: 0.8, pace: 0.125 },
  phase: 0,
  say: ['Traigo noticias. Buenas no son, pero las cuento con mucha gracia.', 'I bring news. It is not good, but I tell it beautifully.'],
  head: {
    box: [-0.7, -0.05, -0.65, 0.7, 1.2, 1.35],
    cell: 0.029,
    mouth: { y: 0.5, z: 0.02, a: 0.24, curve: 0.1, max: 0.72, k: 0.03 },
    tongue: { len: 0.5, width: 0.11, c: 0xe8506a },
    pieces: [
      { d: ellipsoid(0, 0.62, -0.05, 0.45, 0.46, 0.44), c: night, fur: (x, y, z) => (z > 0.28 ? 0.5 : 0.6 + 0.9 * Math.max(0, y - 0.8)) },
      { d: ellipsoid(0, 0.5, 0.32, 0.29, 0.2, 0.42), c: yellow, fur: 0, k: 0.03 },
      { d: capsule([0, 0.51, 0.45], [0, 0.44, 1.13], 0.19, 0.075), c: yellow, fur: 0, k: 0.09 },
    ],
    fleece: { nap: 0.02, layers: 12 },
    fur: [{ kind: 1, count: 3400, len: 0.25, width: 0.085, tips: 0x59b6e8, blend: 0.55, comb: [0, -0.35, -0.75], lift: 0.5, wavy: 0.2 }],
  },
  body: {
    box: [-0.9, -1.9, -0.65, 0.9, 0.4, 0.7],
    pieces: [
      { d: ellipsoid(0, -0.9, 0, 0.62, 0.95, 0.46), c: night, fur: 1 },
      { d: capsule([0, -0.2, 0], [0, 0.3, 0], 0.22), k: 0.2, c: night, fur: 0.7 },
      { d: ellipsoid(0, -0.8, 0.2, 0.4, 0.7, 0.3), k: 0.05, c: 0xa8d4ee, fur: 0.8 },
    ],
    fleece: { nap: 0.02, layers: 8 },
    fur: [{ kind: 1, count: 3600, len: 0.32, width: 0.11, tips: 0x59b6e8, blend: 0.5, comb: [0, -1, 0], lift: 0.32, wavy: 0.2 }],
  },
  eyes: { x: 0.165, y: 0.95, r: 0.17, pupil: 0.36, bizco: 0.14, white: 0xfdf6d0, sink: 0.1, lid: 0xf6a821, droop: 0.95, slant: 0.12 },
  arms: {
    x: 0.5,
    y: -0.3,
    r: 0.11,
    len: 1.0,
    rest: [0.92, -0.72, 0.3],
    c: night,
    cm: night,
    hand: 1,
    fleece: { nap: 0.02, layers: 8 },
    fur: [{ kind: 1, count: 900, len: 0.42, width: 0.12, tips: 0x59b6e8, blend: 0.6, comb: [0, -1, 0], lift: 0.25, wavy: 0.2 }],
    handFabric: {
      fleece: { nap: 0.02, layers: 8 },
      fur: [{ kind: 1, count: 260, len: 0.4, width: 0.12, tips: 0x59b6e8, blend: 0.7, comb: [0, -1, 0], lift: 0.2, wavy: 0.2 }],
    },
  },
  extras({ felt, body }) {
    const r = (x, y, z) => (Math.sin(Math.atan2(x, z) * 9 + y * 5) > 0 ? 0xe23b3b : 0xfff0d2),
      r2 = (x, y) => (Math.sin(y * 26) > 0 ? 0xe23b3b : 0xfff0d2);
    body.add(
      felt(
        [
          { d: ring(0, 0.06, 0.02, 0.3, 0.115, 'y', 1.1), c: r },
          { d: capsule([0.2, -0.05, 0.36], [0.26, -0.62, 0.5], 0.1, 0.13), c: r2, k: 0.05 },
        ],
        [-0.6, -0.9, -0.55, 0.6, 0.32, 0.75],
        0.03,
        { nap: 0.036, layers: 14, grain: 2.6 },
      ),
    );
  },
};

const dots = (() => {
  const P = [];
  for (let i = 0; i < 46; i++) {
    const y = 1 - (2 * (i + 0.5)) / 46,
      r = Math.sqrt(1 - y * y),
      a = i * 2.39996;
    P.push([r * Math.cos(a), y, r * Math.sin(a)]);
  }
  return (a, b, cx, cy, cz, k) => (x, y, z) => {
    const X = x - cx,
      Y = (y - cy) * 1.15,
      Z = z - cz,
      l = Math.hypot(X, Y, Z);
    return P.some((p) => (p[0] * X + p[1] * Y + p[2] * Z) / l > k) ? b : a;
  };
})();
const gloves = { cm: 0xfff3dc, fleece: { nap: 0.013, layers: 9, grain: 4.2 } };
const bands = (l) => (x, y) => (Math.sin(y * 42) > 0 ? l[0] : l[1]);
const manuela = {
  id: 'manuela',
  name: 'Manuela',
  what: ['Tetera parlante', 'Talking teapot'],
  place: [1.02, 0.02, 0.35],
  drop: 1.9,
  voice: { tone: 205, wave: 0.7, pace: 0.16 },
  phase: 3,
  lean: 0.03,
  say: ['¿Una infusión? Tengo menta, tila y un chisme calentito.', 'Some tea? I have mint, lime blossom and a piping hot rumour.'],
  head: {
    box: [-1.05, -0.15, -0.7, 1.2, 1.35, 0.85],
    cell: 0.03,
    mouth: { y: 0.42, z: 0.1, a: 0.3, curve: 0.2, max: 0.7, k: 0.07 },
    tongue: { len: 0.38, width: 0.2 },
    pieces: [
      { d: ellipsoid(0, 0.46, 0, 0.62, 0.5, 0.56), c: dots(0x18a7a5, 0xfff0cf, 0, 0.46, 0, 0.982) },
      { d: cylinder(0, 0.0, 0, 0.36, 0.07, 0.05), k: 0.06, c: 0xf5b32f },
      { d: ellipsoid(0, 0.96, 0, 0.37, 0.13, 0.34), k: 0.02, c: 0xf5b32f },
      { d: ellipsoid(0, 1.14, 0, 0.1, 0.1, 0.1), k: 0.03, c: 0xe8464a },
      { d: capsule([0.5, 0.3, -0.06], [0.82, 0.5, -0.06], 0.15, 0.105), k: 0.08, c: 0xf5b32f },
      { d: capsule([0.82, 0.5, -0.06], [0.98, 0.82, -0.06], 0.105, 0.075), k: 0.05, c: 0xf5b32f },
      { d: ring(-0.63, 0.5, -0.08, 0.25, 0.068, 'z'), k: 0.04, c: 0xf5b32f },
    ],
    fleece: { nap: 0.028, layers: 15, seam: 0.5 },
  },
  eyes: { x: 0.165, y: 0.76, r: 0.15, pupil: 0.42, bizco: 0.12, lid: 0xf5b32f, droop: 0.86, slant: 0.2, sink: 0.1 },
  arms: { x: 0.5, y: 0.2, z: 0.12, r: 0.05, len: 0.62, rest: [0.78, 0.02, 0.42], hand: 0.68, c: bands([0xe8464a, 0xfff0cf]), ...gloves },
  extras({ attach, felt, surfaceAt }) {
    for (const l of [-1, 1])
      attach(
        felt([{ d: ellipsoid(0, 0, 0, 0.085, 0.075, 0.03), c: 0xf2708a }], [-0.13, -0.12, -0.08, 0.13, 0.12, 0.08], 0.016),
        [l * 0.37, 0.55, surfaceAt(l * 0.37, 0.55, 0.01)],
        1,
      );
  },
};

const chispas = {
  id: 'chispas',
  name: 'Chispas',
  what: ['Tostadora nerviosa', 'Nervous toaster'],
  place: [-1.02, 0.02, 0.35],
  drop: 1.9,
  voice: { tone: 175, wave: 1, pace: 0.11 },
  phase: 7,
  say: ['¡Ya está, ya está, ya está! ¿Quién quería la tostada? ¡Que salta!', 'Ready, ready, ready! Who wanted the toast? Here it comes!'],
  head: {
    box: [-0.85, -0.1, -0.6, 0.85, 1.12, 0.65],
    cell: 0.029,
    mouth: { y: 0.36, z: -0.02, a: 0.32, curve: 0.12, max: 0.66, k: 0.06 },
    tongue: { len: 0.34, width: 0.22 },
    pieces: [
      { d: box(0, 0.46, 0, 0.6, 0.44, 0.39, 0.2), c: 0xe5432f },
      { d: box(0, 0.04, 0, 0.63, 0.07, 0.42, 0.06), k: 0.03, c: 0x5b3a8e },
    ],
    cuts: [box(0, 0.95, 0.13, 0.42, 0.2, 0.055, 0.03), box(0, 0.95, -0.13, 0.42, 0.2, 0.055, 0.03)],
    fleece: { nap: 0.026, layers: 14, seam: 0.4, inside: 0x33101a },
  },
  eyes: { x: 0.19, y: 0.68, r: 0.155, pupil: 0.34, bizco: 0.13, sink: 0.05, lid: 0x5b3a8e, droop: 1.02, slant: 0.3 },
  arms: { x: 0.56, y: 0.26, r: 0.05, len: 0.62, rest: [0.86, 0.1, 0.36], hand: 0.68, damping: 6, c: bands([0xffc93c, 0x5b3a8e]), ...gloves },
  extras({ attach, felt, surfaceAt }) {
    this.toast = [];
    for (const z of [0.13, -0.13]) {
      const p = felt(
        [
          { d: box(0, 0, 0, 0.33, 0.27, 0.042, 0.04), c: 0xf0c078 },
          { d: capsule([-0.17, 0.24, 0], [0.17, 0.24, 0], 0.1), k: 0.03, c: 0xf0c078 },
        ].map((q) => ({
          ...q,
          d: (x, y, zz) => Math.max(q.d(x, y, zz), Math.abs(zz) - 0.04),
          c: (x, y) => (Math.max(Math.abs(x) - 0.27, Math.abs(y - 0.02) - 0.25) > 0 ? 0xa65a22 : 0xf3c987),
        })),
        [-0.42, -0.35, -0.1, 0.42, 0.42, 0.1],
        0.02,
        { nap: 0.018 },
      );
      const g = attach(p, [0, 0.8, z], 1);
      this.toast.push(p);
      g.renderOrder = 1;
    }
    for (const l of [-1, 1])
      attach(
        felt([{ d: ellipsoid(0, 0, 0, 0.06, 0.06, 0.05), c: 0xffc93c }], [-0.1, -0.1, -0.1, 0.1, 0.1, 0.1], 0.015),
        [l * 0.45, 0.2, surfaceAt(l * 0.45, 0.2, 0.02)],
        -1,
      );
    attach(felt([{ d: ellipsoid(0, 0, 0, 0.1, 0.055, 0.08), c: 0xffc93c }], [-0.15, -0.1, -0.13, 0.15, 0.1, 0.13], 0.017), [0.66, 0.6, 0], 1);
  },
  tick(m, t) {
    this.toast.forEach((p, i) => {
      p.position.y = 0.02 + Math.max(0, m.mouth.x) * 0.24 + i * 0.015;
    });
  },
};

const pincho = {
  id: 'pincho',
  name: 'Pincho',
  what: ['Cactus sentimental', 'Sentimental cactus'],
  place: [2.75, 0.3, 0.3],
  drop: 2.4,
  voice: { tone: 120, wave: 0.35, pace: 0.21 },
  phase: 11,
  say: ['Yo os daría un abrazo. Pero luego todo son tiritas.', 'I would give you a hug. But then it is all sticking plasters.'],
  head: {
    box: [-0.95, -0.55, -0.6, 0.95, 1.4, 0.7],
    cell: 0.03,
    mouth: { y: 0.42, z: 0.03, a: 0.3, curve: -0.12, max: 0.66, k: 0.06 },
    tongue: { len: 0.28, width: 0.15 },
    pieces: [
      {
        d: (() => {
          const c = capsule([0, 0, 0], [0, 0.82, 0], 0.4, 0.36);
          return (x, y, z) => c(x, y, z) + (z > 0.15 ? 0.012 : 0.022) * Math.cos(Math.atan2(x, z) * 11) * Math.min(1, Math.hypot(x, z) * 4);
        })(),
        c: (x, y, z) => (Math.cos(Math.atan2(x, z) * 11) > 0.55 ? 0x2c7a35 : 0x4fae48),
        fur: (x, y, z) => (z > 0.2 && y > 0.15 && y < 0.95 ? 0 : 1),
      },
      { d: capsule([0.3, 0.35, -0.1], [0.68, 0.4, -0.1], 0.13), k: 0.07, c: 0x4fae48 },
      { d: capsule([0.68, 0.4, -0.1], [0.7, 0.82, -0.1], 0.135, 0.125), k: 0.06, c: 0x4fae48 },
      { d: capsule([-0.3, 0.52, -0.1], [-0.64, 0.55, -0.1], 0.12), k: 0.07, c: 0x4fae48 },
      { d: capsule([-0.64, 0.55, -0.1], [-0.66, 1.0, -0.1], 0.125, 0.115), k: 0.06, c: 0x4fae48 },
    ],
    fleece: { nap: 0.026, layers: 14 },
    fur: [{ count: 520, len: 0.13, width: 0.02, color: 0xfff6dc, tips: 0xffffff, blend: 0, comb: [0, 0.1, 0], lift: 1.6, wavy: 0 }],
  },
  body: {
    box: [-0.75, -1.1, -0.75, 0.75, 0.1, 0.75],
    pieces: [
      { d: (x, y, z) => Math.max(Math.hypot(x, z) - 0.47 - y * 0.16, Math.abs(y + 0.5) - 0.45), c: 0xd9693a },
      { d: ring(0, -0.1, 0, 0.5, 0.085), k: 0.03, c: 0xeb8450 },
    ],
    fleece: { nap: 0.02, layers: 12 },
  },
  eyes: { x: 0.15, y: 0.78, r: 0.14, pupil: 0.42, bizco: 0.1, sink: 0.05, lid: 0x2c7a35, droop: 0.5, slant: 0.3 },
  extras({ attach, felt }) {
    const P = [{ d: ellipsoid(0, 0.05, 0, 0.075, 0.06, 0.075), c: 0xffd23c }];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * 6.283;
      P.push({ d: ellipsoid(Math.sin(a) * 0.15, 0.02, Math.cos(a) * 0.15, 0.095, 0.035, 0.095), c: 0xf2559c, k: 0.01 });
    }
    const f = felt(P, [-0.32, -0.1, -0.32, 0.32, 0.18, 0.32], 0.02, { nap: 0.02 });
    f.rotation.x = 0.45;
    attach(f, [0.1, 1.21, 0.03], 1);
  },
};
export const CAST = [fermin, borrasca, aurelia, chispas, manuela, pincho];
