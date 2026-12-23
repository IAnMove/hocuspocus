// The recipe: a shape and four facts make a puppet with a wide mouth, cloth, eyes, arms and rods.
import * as THREE from 'three';
import { sculpt, touch, capsule, ellipsoid } from './mesh.js';
import { fleece, strands } from './fabric.js';

const V = (...a) => new THREE.Vector3(...a),
  clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
  smoothstep = (a, b, x) => {
    x = clamp((x - a) / (b - a), 0, 1);
    return x * x * (3 - 2 * x);
  };
const metal = new THREE.MeshStandardMaterial({ color: 0x2b2b2e, roughness: 0.35, metalness: 0.9 });
export const plastic = (c, r = 0.22) =>
  new THREE.MeshPhysicalMaterial({ color: c, roughness: r, clearcoat: 0.7, clearcoatRoughness: 0.15, envMapIntensity: 1 });
const pupilMaterial = new THREE.MeshStandardMaterial({ color: 0x0b0a0c, roughness: 0.95 });

// A damped spring. The delay of head, arms and fur comes from here.
class Spring {
  constructor(v = 0, k = 120, c = 12) {
    this.x = this.goal = v;
    this.v = 0;
    this.k = k;
    this.c = c;
  }
  step(dt) {
    this.v += ((this.goal - this.x) * this.k - this.v * this.c) * dt;
    this.x += this.v * dt;
    return this.x;
  }
}

export function createPuppet(f) {
  const root = new THREE.Group(),
    body = new THREE.Group(),
    neck = new THREE.Group(),
    headGroup = new THREE.Group(),
    len = { value: 1 },
    tone = { value: 0 },
    wind = { value: V() };
  root.add(body);
  body.add(neck);
  neck.add(headGroup);
  neck.position.y = f.neck ?? 0;
  const shared = { uLargoPelo: len, uTono: tone, uViento: wind };
  const B = f.head.mouth,
    uBoca = { value: new THREE.Vector4(B.y, B.z, 0, 0) },
    uTajada = { value: new THREE.Vector2(B.a, B.curve) };
  const uCab = { ...shared, uBoca, uTajada };
  const put = (m, u, defs, cloth, dest) => {
    dest.add(fleece(m, u, defs, cloth.fleece));
    for (const p of [].concat(cloth.fur || [])) dest.add(strands(m, u, defs, p));
  };
  const mc = sculpt({ cell: 0.03, ...f.head });
  put(mc, uCab, { BOCA: '' }, f.head, headGroup);
  if (f.body) put(sculpt({ cell: 0.036, ...f.body }), shared, {}, f.body, body);

  // Rigid pieces sewn to the foam follow the turn of the mouth where they are sewn.
  const attached = [];
  const turnAt = (x, y, z, side) => {
    const y0 = B.y + B.curve * x * x,
      a = Math.atan2(y - y0, z - B.z),
      s = side ?? Math.sign(a) * (1 - smoothstep(1.3, 2.9, Math.abs(a)));
    return s * (s > 0 ? uBoca.value.z : uBoca.value.w);
  };
  const attach = (o, p, side) => {
    const g = new THREE.Group();
    g.add(o);
    headGroup.add(g);
    attached.push({ g, p: V(...p), side });
    return g;
  };
  const felt = (pieces, box, cell = 0.022, op = {}) =>
    fleece(sculpt({ pieces, box, cell }), shared, {}, { nap: 0.014, layers: 8, grain: 4.2, ...op });
  const surfaceAt = (x, y, dz = 0) => 1.6 - touch(mc.solid, [x, y, 1.6], [0, 0, -1]) + dz;

  // A felt tongue on the lower half.
  const L = f.head.tongue;
  if (L) {
    const g = new THREE.Group(),
      t = felt(
        [{ d: ellipsoid(0, 0, L.len * 0.5, L.width, 0.035, L.len * 0.55), c: L.c ?? 0xe0506a }],
        [-L.width - 0.06, -0.1, -0.12, L.width + 0.06, 0.1, L.len * 1.05 + 0.1],
        0.024,
      );
    g.add(t);
    t.position.y = 0.035;
    g.rotation.x = B.a;
    const w = new THREE.Group();
    w.add(g);
    attach(w, [0, B.y, B.z + 0.06], -1);
  }

  // Eyes: half a plastic ball and a felt pupil, slightly crossed so that they look at something.
  for (const side of f.eyes.n === 1 ? [0] : f.eyes.n === 3 ? [-1, 0, 1] : [-1, 1]) {
    const e = f.eyes,
      g = new THREE.Group(),
      [x, y] = [e.x * side, e.y + (f.eyes.n === 3 && !side ? e.r * 0.9 : 0)],
      z = e.z ?? surfaceAt(x, y, -e.r * (e.sink ?? 0.25));
    const ball = new THREE.Mesh(new THREE.SphereGeometry(e.r, 40, 28), plastic(e.white ?? 0xf7f2e6));
    ball.castShadow = ball.receiveShadow = true;
    const an = e.pupil ?? 0.42,
      pu = new THREE.Mesh(new THREE.SphereGeometry(e.r * 1.015, 32, 12, 0, 7, 0, an), pupilMaterial);
    pu.rotation.x = Math.PI / 2;
    const pg = new THREE.Group();
    pg.add(pu);
    pg.rotation.set(e.gaze ?? 0.02, -side * (e.bizco ?? 0.12) + 0, 0);
    g.add(ball, pg);
    if (e.lid) {
      const p = felt(
        [{ d: ellipsoid(0, 0, 0, e.r * 1.09, e.r * 1.09, e.r * 1.09), c: e.lid }],
        Array(3)
          .fill(-e.r * 1.3)
          .concat(Array(3).fill(e.r * 1.3)),
        e.r / 8,
        {},
      );
      // Half a ball of felt.
      p.scale.set(1, 0.62, 1);
      p.position.set(0, e.r * (e.droop ?? 0.55), -e.r * 0.16);
      p.rotation.set(-0.25, 0, -side * (e.slant ?? 0.15));
      g.add(p);
    }
    g.scale.set(1, e.height ?? 1, 0.85);
    g.rotation.y = side * (e.opened ?? 0.12);
    attach(g, [x, y, z], 1);
  }

  // The point of the surface that is touched first when coming from outside.
  const castRay = (o, d) => {
    const w = V(...d).normalize();
    return V(...o).addScaledVector(w, touch(mc.solid, o, w.toArray(), 0.002, 90));
  };
  f.extras?.({ attach, castRay, solid: mc.solid, felt, surfaceAt, body, headGroup, neck, shared, THREE, metal });

  // Arms: a soft sleeve that hangs from a spring, and a hand moved by a rod.
  const arms = [];
  if (f.arms)
    for (const side of [-1, 1]) {
      const b = f.arms,
        uB = { value: [V(), V(), V(), V()] },
        u = { ...shared, uB, uLargo: { value: b.len } };
      const r = b.r ?? 0.1,
        m = sculpt({
          pieces: [{ d: capsule([0, -0.02, 0], [0, -b.len + 0.02, 0], r * (b.shoulder ?? 1.15), r), c: b.c, fur: 1 }],
          box: [-r * 1.6, -b.len - r * 1.4, -r * 1.6, r * 1.6, r * 1.6, r * 1.6],
          cell: 0.034,
        });
      put(m, u, { BRAZO: '' }, b, body);
      const hand = new THREE.Group(),
        s = b.hand ?? 1,
        D = [];
      const palm = { d: ellipsoid(0, -0.1 * s, 0, 0.115 * s, 0.13 * s, 0.075 * s), c: b.cm, k: 0, fur: 0.5 };
      D.push(palm);
      for (const i of [-1, 0, 1])
        D.push({
          d: capsule([i * 0.06 * s, -0.17 * s, 0], [i * 0.1 * s, (-0.31 + Math.abs(i) * 0.02) * s, 0.045 * s], 0.043 * s, 0.046 * s),
          c: b.cm,
          k: 0.035,
          fur: 0.3,
        });
      D.push({
        d: capsule([-side * 0.08 * s, -0.07 * s, 0.02], [-side * 0.19 * s, -0.15 * s, 0.07 * s], 0.042 * s, 0.042 * s),
        c: b.cm,
        k: 0.04,
        fur: 0.3,
      });
      if (b.cuff) D.push({ d: ellipsoid(0, 0.01, 0, r * 1.35, 0.05, r * 1.35), c: b.cuff, k: 0, fur: 0 });
      put(
        sculpt({ pieces: D, box: [-0.3 * s, -0.42 * s, -0.2 * s, 0.3 * s, 0.12, 0.22 * s], cell: 0.021 }),
        shared,
        {},
        b.handFabric ?? { fleece: { ...b.fleece, seam: 0 } },
        hand,
      );
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 2.6, 8), metal);
      rod.castShadow = true;
      body.add(hand, rod);
      const axis = (k) => new Spring(0, k, b.damping ?? 9);
      const j = { side, uB, hand, rod, x: axis(90), y: axis(90), z: axis(90), a: V(b.x * side, b.y, b.z ?? 0), b };
      const q = b.rest;
      j.x.x = j.x.goal = q[0] * side;
      j.y.x = j.y.goal = q[1];
      j.z.x = j.z.goal = q[2];
      arms.push(j);
    }

  const m = {
    f,
    root,
    headGroup,
    neck,
    body,
    arms,
    len,
    tone,
    wind,
    look: V(0, 1, 8),
    talking: 0,
    energy: 0,
    rise: new Spring(1, 60, 9),
    mouth: new Spring(0, 420, 30),
    gy: new Spring(0, 55, 10),
    gx: new Spring(0, 90, 11),
    gz: new Spring(0, 50, 8),
    bob: new Spring(0, 130, 12),
    beat: 0,
    phase: f.phase ?? Math.random() * 9,
    mouthByHand: null,
  };
  const M = new THREE.Matrix4(),
    X = V(),
    T = V(),
    Z = V(),
    P = V(),
    Q = V(),
    last = { y: 0, x: 0, z: 0 };

  // One beat for each syllable opens the mouth, lifts the head and bounces from below.
  m.syllable = (a) => {
    m.beat = a;
  };
  m.step = (dt, t) => {
    dt = Math.min(dt, 0.05);
    const n = Math.max(1, Math.ceil(dt / 0.012)),
      h = dt / n,
      w = t + m.phase,
      chat = (m.energy += ((m.talking ? 1 : 0) - m.energy) * Math.min(1, dt * 5));
    const ab = m.mouthByHand ?? m.beat;
    m.mouth.goal = ab;
    root.updateMatrixWorld();
    P.copy(m.look);
    body.worldToLocal(P).sub(neck.position);
    P.y -= f.eyes.y;
    const ny = Math.sin(w * 0.47) * 0.16 + Math.sin(w * 1.13) * 0.07,
      nz = Math.sin(w * 0.61 + 1) * 0.06;
    m.gy.goal = clamp(Math.atan2(P.x, P.z), -0.75, 0.75) * 0.8 + ny * (1 - 0.4 * chat) + chat * Math.sin(w * 2.1) * 0.13;
    m.gx.goal = clamp(-Math.atan2(P.y, Math.hypot(P.x, P.z)), -0.4, 0.4) * 0.7 + Math.sin(w * 0.8) * 0.04 - m.beat * 0.2 + chat * 0.07;
    m.gz.goal = nz + chat * Math.sin(w * 1.7) * 0.11 + (f.lean ?? 0);
    m.bob.goal = m.beat * 0.085 * chat + Math.sin(w * 1.5) * 0.014;
    for (let i = 0; i < n; i++) for (const k of ['gy', 'gx', 'gz', 'bob', 'mouth', 'rise']) m[k].step(h);
    const o = Math.max(0.02, m.mouth.x + 0.045),
      ap = B.max ?? 0.62;
    uBoca.value.z = -B.a + 0.012 + o * ap * 0.55;
    uBoca.value.w = -B.a + 0.012 + o * ap * 0.75;
    neck.rotation.set(m.gx.x, m.gy.x, m.gz.x, 'YXZ');
    root.position.y = f.place[1] + m.bob.x - (1 - m.rise.x) * (f.drop ?? 2.4);
    body.rotation.z = -m.gz.x * 0.35 + Math.sin(w * 0.9) * 0.015;
    body.rotation.y = m.gy.x * 0.22;
    root.visible = m.rise.x > 0.04;
    const vy = root.position.y;
    wind.value.lerp(
      T.set(-m.gy.v * 0.16 - m.gz.v * 0.1, (-(vy - last.y) / Math.max(dt, 0.004)) * 0.22, m.gx.v * 0.1).clampScalar(-0.6, 0.6),
      Math.min(1, dt * 10),
    );
    last.y = vy;
    for (const c of attached) {
      const p = c.p,
        a = turnAt(p.x, p.y, p.z, c.side),
        y0 = B.y + B.curve * p.x * p.x,
        dz = p.z - B.z,
        dy = p.y - y0,
        C = Math.cos(a),
        S = Math.sin(a);
      c.g.position.set(p.x, y0 + dz * S + dy * C, B.z + dz * C - dy * S);
      c.g.rotation.x = -a;
    }
    for (const j of arms) {
      const r = j.b.rest,
        l = j.side,
        active = (Math.sin(w * 0.55) > 0 ? 1 : -1) === l ? chat : chat * 0.15;
      j.x.goal = l * (r[0] + active * (0.12 + 0.1 * Math.sin(w * 3.1)));
      j.y.goal = r[1] + active * (0.42 + 0.2 * Math.sin(w * 4.3 + l)) + m.beat * 0.1 * chat - m.bob.x * 0.5;
      j.z.goal = r[2] + active * 0.16;
      for (let i = 0; i < n; i++) {
        j.x.step(h);
        j.y.step(h);
        j.z.step(h);
      }
      const [A, b1, b2, D] = j.uB.value,
        L = j.b.len;
      A.copy(j.a);
      D.set(j.x.x, j.y.x, j.z.x);
      const dist = A.distanceTo(D),
        so = Math.max(0.12, L * 1.12 - dist);
      if (dist > L) D.sub(A).setLength(L).add(A);
      b1.lerpVectors(A, D, 0.3);
      b1.x += l * so * 0.55;
      b1.y -= so * 0.4;
      b2.lerpVectors(A, D, 0.78);
      b2.x += l * so * 0.5;
      b2.y -= so * 0.75 * (D.y > A.y - 0.3 ? 1 : 0.2);
      T.subVectors(D, b2).normalize();
      X.crossVectors(Q.set(0, 0.02, 1), T).normalize();
      Z.crossVectors(T, X);
      M.makeBasis(X, T.clone().negate(), Z);
      // The hand follows the end of the sleeve.
      j.hand.quaternion.setFromRotationMatrix(M);
      j.hand.position.copy(D);
      j.rod.position.set(D.x + T.x * 0.1 - l * 0.12, D.y + T.y * 0.1 - 1.3, D.z - 0.05);
      j.rod.rotation.z = -l * 0.095;
    }
  };
  f.after?.(m);
  return m;
}
