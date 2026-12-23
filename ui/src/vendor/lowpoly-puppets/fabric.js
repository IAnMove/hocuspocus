// Cloth: fleece in layers, long fur and feathers in strips, yarn, and the bending of mouth and arm.
import * as THREE from 'three';
import { scatter, dice } from './mesh.js';

// A 3D texture of fibres: R is the height of the fibre and G its lumps. In 3D it needs no seams.
let fibre;
export function fibreTexture() {
  if (fibre) return fibre;
  const n = 64,
    q = 20,
    az = dice(7),
    c = new Float32Array(q ** 3 * 4),
    d = new Uint8Array(n ** 3 * 2);
  for (let i = 0; i < q ** 3; i++) c.set([az(), az(), az(), 0.45 + 0.55 * az()], i * 4);
  const w = (v) => ((v % q) + q) % q;
  for (let z = 0, o = 0; z < n; z++)
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const X = (x / n) * q,
          Y = (y / n) * q,
          Z = (z / n) * q,
          i = X | 0,
          j = Y | 0,
          k = Z | 0;
        let m = 0;
        for (let a = -1; a < 2; a++)
          for (let b = -1; b < 2; b++)
            for (let e = -1; e < 2; e++) {
              const r = (w(i + a) + q * (w(j + b) + q * w(k + e))) * 4;
              const D = Math.hypot(i + a + c[r] - X, j + b + c[r + 1] - Y, k + e + c[r + 2] - Z);
              m = Math.max(m, c[r + 3] * (1 - D * 0.85));
            }
        d[o++] = Math.max(0, Math.min(255, m * 300));
        d[o++] = az() * 255;
      }
  fibre = new THREE.Data3DTexture(d, n, n, n);
  fibre.format = THREE.RGFormat;
  fibre.wrapS = fibre.wrapT = fibre.wrapR = THREE.RepeatWrapping;
  fibre.minFilter = THREE.LinearMipmapLinearFilter;
  fibre.magFilter = THREE.LinearFilter;
  fibre.generateMipmaps = true;
  fibre.unpackAlignment = 1;
  fibre.needsUpdate = true;
  return fibre;
}

// The mouth: everything turns round the hinge, and the turn fades towards the nape as foam does.
const BEND = `
#ifdef BOCA
uniform vec4 uBoca; uniform vec2 uTajada;
void deforma(inout vec3 p, inout vec3 n){
  float y0=uBoca.x+uTajada.y*p.x*p.x; vec2 d=vec2(p.z-uBoca.y,p.y-y0); float f=atan(d.y,d.x);
  float s=clamp(f/(uTajada.x*.7),-1.,1.)*(1.-smoothstep(1.3,2.9,abs(f)));
  float t=s*(s>0.?uBoca.z:uBoca.w), c=cos(t), e=sin(t);
  d=vec2(d.x*c-d.y*e,d.x*e+d.y*c); p.z=uBoca.y+d.x; p.y=y0+d.y;
  n.zy=vec2(n.z*c-n.y*e,n.z*e+n.y*c);
}
#elif defined(BRAZO)
uniform vec3 uB[4]; uniform float uLargo;
void deforma(inout vec3 p, inout vec3 n){
  float t=clamp(-p.y/uLargo,0.,1.), u=1.-t, resto=-p.y-t*uLargo;
  vec3 c=u*u*u*uB[0]+3.*u*u*t*uB[1]+3.*u*t*t*uB[2]+t*t*t*uB[3];
  vec3 T=normalize(u*u*(uB[1]-uB[0])+2.*u*t*(uB[2]-uB[1])+t*t*(uB[3]-uB[2]));
  vec3 X=normalize(cross(vec3(0.,.02,1.),T)), Z=cross(T,X);
  p=c+X*p.x+Z*p.z+T*resto; n=normalize(X*n.x-T*n.y+Z*n.z);
}
#else
void deforma(inout vec3 p, inout vec3 n){}
#endif
`;
const HUE = `uniform float uTono; vec3 tono(vec3 c){ if(abs(uTono)<.001) return c; vec3 k=vec3(.57735); float a=cos(uTono),b=sin(uTono); return max(vec3(0.),c*a+cross(k,c)*b+k*dot(k,c)*(1.-a)); }`;
const swap = (s, a, b) => {
  if (!s.includes(a)) throw Error('Falta ' + a);
  return s.replace(a, b);
};
const NO_FLIP = 'float faceDirection=1.; vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;';

function material(u, defs, vert, frag, { cacheId, ...op }) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: 0.5, ...op });
  m.defines = { ...m.defines, ...defs };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = swap(
      swap(swap(s.vertexShader, '#include <common>', '#include <common>\n' + BEND + vert.headGroup), '#include <beginnormal_vertex>', vert.body),
      '#include <begin_vertex>',
      'vec3 transformed=P;',
    );
    s.fragmentShader = swap(
      swap(
        swap(swap(s.fragmentShader, '#include <common>', '#include <common>\n' + HUE + frag.headGroup), '#include <color_fragment>', frag.color),
        '#include <normal_fragment_begin>',
        NO_FLIP,
      ),
      '#include <opaque_fragment>',
      `float borde=pow(1.-saturate(dot(normal,normalize(vViewPosition))),2.5); outgoingLight+=diffuseColor.rgb*borde*uHalo;\n#include <opaque_fragment>`,
    );
  };
  m.customProgramCacheKey = () => cacheId + JSON.stringify(defs);
  return m;
}
const UNSEEN = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
function shadowMaterial(u, defs) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.defines = { ...m.defines, ...defs };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\n' + BEND)
      .replace('#include <begin_vertex>', 'vec3 transformed=position,N0=normal; deforma(transformed,N0);');
  };
  m.customProgramCacheKey = () => 'sombra' + JSON.stringify(defs);
  return m;
}

// Fleece: the same mesh repeated in higher and higher layers. Each layer draws only the fibres that reach it.
export function fleece(m, u, defs, { nap = 0.03, layers = 14, grain = 3.2, inside = 0x5c1220, seam = 0 } = {}) {
  const g = new THREE.InstancedBufferGeometry(),
    a = (n, d, t) => g.setAttribute(n, new THREE.BufferAttribute(d, t));
  a('position', m.pos, 3);
  a('normal', m.nor, 3);
  a('aCol', m.col, 3);
  a('aDen', m.depth, 1);
  g.setIndex(new THREE.BufferAttribute(m.idx, 1));
  g.setAttribute(
    'aCapa',
    new THREE.InstancedBufferAttribute(
      new Float32Array(layers).map((_, i) => i / (layers - 1)),
      1,
    ),
  );
  g.instanceCount = layers;
  const v = {
    ...u,
    uFib: { value: fibreTexture() },
    uNap: { value: nap },
    uCapas: { value: layers },
    uGrano: { value: grain },
    uDentro: { value: new THREE.Color(inside) },
    uCostura: { value: seam },
    uHalo: { value: 0.9 },
  };
  const mat = material(
    v,
    defs,
    {
      headGroup: 'attribute vec3 aCol; attribute float aDen; uniform float uNap,uLargoPelo,uCapas; varying vec3 vCol,vR; varying float vDen,vCapa;',
      body: `vec3 P=position, objectNormal=normal; vR=position; vCol=aCol; vDen=aDen; float capa=float(gl_InstanceID)/(uCapas-1.); vCapa=capa; deforma(P,objectNormal);
      P+=objectNormal*uNap*capa*(1.-.8*smoothstep(0.,.03,aDen)); P.y-=uNap*.35*capa*capa;`,
    },
    {
      headGroup:
        'uniform mediump sampler3D uFib; uniform float uGrano,uCostura,uHalo; uniform vec3 uDentro; varying vec3 vCol,vR; varying float vDen,vCapa;',
      color: `vec2 fb=texture(uFib,vR*uGrano).rg; float gr=texture(uFib,vR*uGrano*.13+.31).r;
      if(vCapa>0.&&fb.r*(.75+.5*gr)<vCapa) discard;
      float den=smoothstep(.012,.022,vDen);
      vec3 co=tono(vCol)*(.5+.62*vCapa+.12*gr)*(.93+.14*fb.g);
      float cs=uCostura*(1.-smoothstep(.004,.013,abs(vR.x))); co*=1.-.5*cs;
      co=mix(co,uDentro*(.55+.6*vCapa)*(1.-.75*smoothstep(.1,.42,vDen)),den); diffuseColor.rgb=co;`,
    },
    { cacheId: 'forro' },
  );
  const o = new THREE.Mesh(g, mat);
  o.frustumCulled = false;
  o.receiveShadow = true;
  o.userData.u = v;

  // The skin without fibres casts the shadow, once.
  const g2 = new THREE.BufferGeometry();
  g2.setAttribute('position', g.attributes.position);
  g2.setAttribute('normal', g.attributes.normal);
  g2.setIndex(g.index);
  const q = new THREE.Mesh(g2, UNSEEN);
  q.castShadow = true;
  q.frustumCulled = false;
  q.customDepthMaterial = shadowMaterial(u, defs);
  o.add(q);
  o.userData.detail = (k) => {
    v.uCapas.value = g.instanceCount = Math.max(5, Math.round(layers * k));
  };
  return o;
}

// Long fur (kind 0) or feathers (kind 1): curved strips planted on the skin.
export function strands(
  m,
  u,
  defs,
  {
    count = 16000,
    len = 0.2,
    width = 0.016,
    comb = [0, -0.7, 0.1],
    lift = 0.75,
    tips = 0xffffff,
    blend = 0.25,
    kind = 0,
    seed = 3,
    wavy = 0.5,
    color,
  } = {},
) {
  // With "color" the strips do not take the colour of the cloth (spines, whiskers).
  const s = scatter(m, count, dice(seed)),
    g = new THREE.InstancedBufferGeometry(),
    S = kind ? 5 : 5,
    p = [],
    ix = [];
  for (let i = 0; i <= S; i++) {
    p.push(-0.5, i / S, 0, 0.5, i / S, 0);
    if (i < S) {
      const b = i * 2;
      ix.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(p, 3));
  g.setIndex(ix);
  for (const [n, d, t] of [
    ['iP', s.P, 3],
    ['iN', s.N, 3],
    ['iC', s.C, 3],
    ['iR', s.R, 4],
  ])
    g.setAttribute(n, new THREE.InstancedBufferAttribute(d, t));
  if (color !== undefined) {
    const c = new THREE.Color(color).toArray();
    for (let i = 0; i < count; i++) s.C.set(c, i * 3);
  }
  g.instanceCount = count;
  const v = {
    ...u,
    uL: { value: len },
    uW: { value: width },
    uPeina: { value: new THREE.Vector3(...comb) },
    uAlza: { value: lift },
    uRizo: { value: wavy },
    uPunta: { value: new THREE.Color(tips) },
    uMez: { value: blend },
    uHalo: { value: 0.8 },
  };
  const mat = material(
    v,
    { ...defs, TIPO: kind },
    {
      headGroup: `attribute vec3 iP,iN,iC; attribute vec4 iR; uniform float uL,uW,uAlza,uRizo,uLargoPelo; uniform vec3 uPeina,uViento; varying vec3 vCol; varying vec2 vT; varying float vA;`,
      body: `vec3 P=iP,N=normalize(iN); deforma(P,N); vec3 az=iR.xyz*2.-1.; float t=position.y, L=uL*iR.w*(.6+.6*iR.x)*uLargoPelo;
      vec3 dir=normalize(N*uAlza+uPeina+az*.3); vec3 rz=normalize(cross(dir,az)+1e-4);
      vec3 cae=vec3(0.,-.45,0.)-N*.2+uViento*(.7+.6*iR.y);
      vec3 q=dir*t+cae*t*t+rz*uRizo*.12*sin(t*7.+iR.z*6.28)*t; vec3 T=normalize(dir+2.*t*cae+rz*uRizo*.6*cos(t*7.+iR.z*6.28)*t);
      vec3 S=normalize(cross(T,mix(N,az,TIPO==1?.25:.8)));
      #if TIPO==1
      float an=sin(3.1416*pow(clamp(t*.93+.04,0.,1.),.75))+.12;
      #else
      float an=1.-t*t*.92;
      #endif
      P+=q*L+S*position.x*uW*an*(.7+.6*iR.z)*min(1.,uLargoPelo*3.);
      vec3 pl=cross(S,T); pl*=sign(dot(pl,N)+1e-4); vec3 objectNormal=normalize(mix(N,pl,TIPO==1?.55:.3)+S*position.x*.7);
      vCol=iC; vT=vec2(position.x,t); vA=iR.y;`,
    },
    {
      headGroup: 'uniform vec3 uPunta; uniform float uMez,uHalo; varying vec3 vCol; varying vec2 vT; varying float vA;',
      color: `vec3 co=tono(vCol); co=mix(co,tono(uPunta),uMez*smoothstep(.45,1.,vT.y)*(.4+.9*vA)); co*=mix(.22,1.12,smoothstep(0.,.75,vT.y))*(.78+.4*vA);
      #if TIPO==1
      float nv=abs(vT.x); co*=.82+.3*smoothstep(.0,.05,nv)-.12*step(.5,fract(vT.y*16.+nv*7.)); co*=1.-.25*smoothstep(.3,.5,nv);
      #endif
      diffuseColor.rgb=co;`,
    },
    { cacheId: 'pelo', side: THREE.DoubleSide },
  );
  const o = new THREE.Mesh(g, mat);
  o.frustumCulled = false;
  o.receiveShadow = true;
  o.userData.u = v;
  const w0 = width;
  o.userData.detail = (k) => {
    g.instanceCount = Math.round(count * (0.3 + 0.7 * k));
    v.uW.value = w0 / Math.sqrt(0.3 + 0.7 * k);
  };
  return o;
}

// Yarn: twisted strands along curves.
export function yarn(curves, col, r = 0.022, twists = 26) {
  const pos = [],
    nor = [],
    uv = [],
    ix = [];
  for (const c of curves) {
    const g = new THREE.TubeGeometry(c, Math.max(8, Math.round(c.getLength() / r / 1.4)), r, 7),
      b = pos.length / 3,
      l = c.getLength();
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    const w = g.attributes.uv.array;
    for (let i = 0; i < w.length; i += 2) uv.push(w[i] * l, w[i + 1]);
    ix.push(...Array.from(g.index.array, (i) => i + b));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(ix);
  const m = new THREE.MeshStandardMaterial({ color: col, roughness: 1 });
  m.defines = { ...m.defines, USE_UV: '' };
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <color_fragment>',
        `float hb=abs(fract(vUv.x*${twists.toFixed(1)}+vUv.y*2.)-.5)*2.; diffuseColor.rgb*=.45+.75*smoothstep(.05,.7,hb);`,
      )
      .replace(
        '#include <opaque_fragment>',
        `outgoingLight+=diffuseColor.rgb*.7*pow(1.-saturate(dot(normal,normalize(vViewPosition))),2.);\n#include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => 'lana' + twists;
  const o = new THREE.Mesh(g, m);
  o.castShadow = o.receiveShadow = true;
  return o;
}
