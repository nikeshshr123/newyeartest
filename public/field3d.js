/* The 3D flower field (three.js / WebGL).
 * Every flower is real geometry: curved petals, a stem and leaves, lit by the scene
 * and bent by wind in the vertex shader. Far flowers are cheap cards so the field can reach the horizon. */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const TAU = Math.PI * 2;
const NEAR_RANGE = 14;      // metres of fully modelled flowers in front of the camera
const FAR_RANGE = 64;       // cards continue out to here
const PATH_HALF = 0.5;      // half width of the path the camera flies along
const HEAD_TILT = 0.62;     // flower faces lean toward the viewer (radians)
const VARIANTS = 2;

function seeded(seed) {
  return function () {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/* ---------- geometry ---------- */

class Builder {
  constructor() { this.pos = []; this.col = []; this.uv = []; this.flex = []; this.idx = []; }
  // fn(u, v) -> [x, y, z, r, g, b, tu, tv, flex]; u runs 0..1 along, v runs -1..1 across
  grid(cols, rows, fn) {
    const base = this.pos.length / 3;
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= cols; i++) {
        const r = fn(j / rows, (i / cols) * 2 - 1, j);
        this.pos.push(r[0], r[1], r[2]); this.col.push(r[3], r[4], r[5]); this.uv.push(r[6], r[7]); this.flex.push(r[8]);
      }
    }
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const a = base + j * (cols + 1) + i, b = a + 1, c = a + cols + 1, d = c + 1;
        this.idx.push(a, c, b, b, c, d);
      }
    }
  }
  append(other, matrix) {
    const base = this.pos.length / 3, v = new THREE.Vector3();
    for (let i = 0; i < other.pos.length; i += 3) {
      v.set(other.pos[i], other.pos[i + 1], other.pos[i + 2]);
      if (matrix) v.applyMatrix4(matrix);
      this.pos.push(v.x, v.y, v.z);
    }
    this.col.push(...other.col); this.uv.push(...other.uv); this.flex.push(...other.flex);
    for (const k of other.idx) this.idx.push(k + base);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aFlex', new THREE.Float32BufferAttribute(this.flex, 1));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    return g;
  }
}

// A blade-like surface (petal or leaf) that leaves `origin` in direction `yaw`, rising and curling along its length.
function blade(b, rnd, o) {
  const rows = o.rows, cols = o.cols;
  const L = o.L * (0.9 + rnd() * 0.18), cup = o.cup + (rnd() - 0.5) * 0.16, curve = o.curve + (rnd() - 0.5) * 0.2;
  const shade = 0.92 + rnd() * 0.14, twist = (rnd() - 0.5) * 0.25;
  const cosY = Math.cos(o.yaw), sinY = Math.sin(o.yaw);
  const along = [0], up = [0];
  for (let j = 1; j <= rows; j++) {
    const ang = cup + curve * ((j - 0.5) / rows);
    along.push(along[j - 1] + (L / rows) * Math.cos(ang));
    up.push(up[j - 1] + (L / rows) * Math.sin(ang));
  }
  b.grid(cols, rows, (u, v, j) => {
    const w = o.W * Math.pow(Math.sin(Math.PI * Math.pow(Math.max(u, 0.03) * 0.97, o.e)), o.p);
    const s = v * w;
    const a = (o.r0 || 0) + along[j];
    const y = up[j] + o.curl * v * v * w + twist * s * u;
    const k = sstep(0.02, 0.8, u);
    const ao = (0.5 + 0.5 * sstep(0, 0.45, u)) * (1 - 0.1 * v * v) * shade;
    return [
      o.x + a * cosY - s * sinY, o.y + y, o.z + a * sinY + s * cosY,
      lerp(o.base.r, o.tip.r, k) * ao, lerp(o.base.g, o.tip.g, k) * ao, lerp(o.base.b, o.tip.b, k) * ao,
      0.02 + (v * 0.5 + 0.5) * 0.46, u, (o.flex0 || 0) + u * L * (o.flexK || 1)
    ];
  });
}

const TYPES = {
  daisy: { layers: [{ n: 21, L: 0.3, W: 0.037, cup: 0.1, curve: -0.4, curl: 0.3, e: 1.5, p: 0.55, r0: 0.05 }], core: [0.072, 0.04] },
  cosmos: { layers: [{ n: 8, L: 0.3, W: 0.11, cup: 0.22, curve: -0.25, curl: 0.55, e: 1.9, p: 0.5, r0: 0.03 }], core: [0.042, 0.03] },
  gerbera: { layers: [
    { n: 24, L: 0.3, W: 0.031, cup: 0.08, curve: -0.35, curl: 0.25, e: 1.4, p: 0.6, r0: 0.06 },
    { n: 19, L: 0.2, W: 0.028, cup: 0.36, curve: -0.2, curl: 0.25, e: 1.4, p: 0.6, r0: 0.055, swap: true }
  ], core: [0.066, 0.034] },
  lily: { layers: [{ n: 6, L: 0.34, W: 0.078, cup: 0.8, curve: -1.7, curl: 0.65, e: 1.1, p: 1.15, r0: 0.02 }], core: [0.026, 0.05] },
  dahlia: { layers: [
    { n: 12, L: 0.29, W: 0.078, cup: 0.12, curve: 0.1, curl: 0.45, e: 1.6, p: 0.75, r0: 0.02 },
    { n: 11, L: 0.23, W: 0.07, cup: 0.5, curve: 0.15, curl: 0.55, e: 1.6, p: 0.75, r0: 0.02 },
    { n: 9, L: 0.17, W: 0.06, cup: 0.88, curve: 0.2, curl: 0.65, e: 1.6, p: 0.75, r0: 0.015, swap: true },
    { n: 6, L: 0.11, W: 0.05, cup: 1.2, curve: 0.2, curl: 0.7, e: 1.6, p: 0.75, r0: 0.01, swap: true }
  ], core: [0.03, 0.03] }
};

// Flower head in its own space: face points up (+Y), centre at the origin.
function buildHead(spec, seed) {
  const rnd = seeded(seed), b = new Builder(), type = TYPES[spec.t] || TYPES.dahlia;
  const tip = new THREE.Color(spec.a), base = new THREE.Color(spec.b), core = new THREE.Color(spec.c);
  type.layers.forEach((layer, li) => {
    const start = rnd() * TAU;
    for (let i = 0; i < layer.n; i++) {
      blade(b, rnd, Object.assign({}, layer, {
        yaw: start + (i / layer.n) * TAU + (rnd() - 0.5) * 0.09, x: 0, y: li * 0.006, z: 0,
        cols: layer.W > 0.055 ? 6 : 2, rows: layer.W > 0.055 ? 6 : 4,
        tip: layer.swap ? base : tip, base: layer.swap ? tip : base
      }));
    }
  });
  const R = type.core[0], Hc = type.core[1];
  const dark = core.clone().multiplyScalar(0.35);
  b.grid(10, 4, (u, v) => {
    const al = u * Math.PI * 0.5, be = v * Math.PI;
    const k = 0.55 + 0.45 * Math.cos(al) + (rnd() - 0.5) * 0.12;
    return [R * Math.sin(al) * Math.cos(be), 0.012 + Hc * Math.cos(al), R * Math.sin(al) * Math.sin(be),
      lerp(dark.r, core.r, k), lerp(dark.g, core.g, k), lerp(dark.b, core.b, k), 0.52 + (v * 0.5 + 0.5) * 0.46, u, 0];
  });
  return b;
}

// Stem (curving so the head can lean forward) with leaves and a calyx under the head.
function buildStem(stemHex, seed) {
  const rnd = seeded(seed), b = new Builder();
  const green = new THREE.Color(stemHex).lerp(new THREE.Color('#5f9a3a'), 0.45);
  const dark = green.clone().multiplyScalar(0.45), light = green.clone().lerp(new THREE.Color('#b7d86a'), 0.35);
  const P0 = new THREE.Vector3(0, 0, 0), P1 = new THREE.Vector3((rnd() - 0.5) * 0.08, 0.72, -0.06), P2 = new THREE.Vector3(0, 1, 0.1);
  const at = (t) => new THREE.Vector3().copy(P0).multiplyScalar((1 - t) * (1 - t)).addScaledVector(P1, 2 * t * (1 - t)).addScaledVector(P2, t * t);
  const tangent = (t) => new THREE.Vector3().subVectors(P1, P0).multiplyScalar(2 * (1 - t)).addScaledVector(new THREE.Vector3().subVectors(P2, P1), 2 * t).normalize();
  b.grid(5, 8, (u, v) => {
    const c = at(u), tg = tangent(u), n1 = new THREE.Vector3(1, 0, 0), n2 = new THREE.Vector3().crossVectors(tg, n1).normalize();
    const rad = lerp(0.013, 0.008, u), ang = v * Math.PI;
    const k = 0.5 + 0.5 * Math.cos(ang - 0.6);
    c.addScaledVector(n1, Math.cos(ang) * rad).addScaledVector(n2, Math.sin(ang) * rad);
    return [c.x, c.y, c.z, lerp(dark.r, green.r, k), lerp(dark.g, green.g, k), lerp(dark.b, green.b, k), 0.26, u, 0];
  });
  const leaves = 2 + ((rnd() * 2) | 0);
  for (let i = 0; i < leaves; i++) {
    const t = 0.16 + i * 0.17 + rnd() * 0.08, c = at(t);
    blade(b, rnd, {
      yaw: rnd() * TAU, x: c.x, y: c.y, z: c.z, L: 0.24 + rnd() * 0.12, W: 0.05, cup: 0.75, curve: -1.5, curl: -0.7,
      e: 1.15, p: 1.1, r0: 0.008, cols: 2, rows: 5, tip: light, base: dark, flex0: 0.02, flexK: 1.6
    });
  }
  return b;
}

function buildFlower(spec, stemHex, seed) {
  const head = buildHead(spec, seed), all = buildStem(stemHex, seed + 500);
  const m = new THREE.Matrix4().makeRotationX(HEAD_TILT).setPosition(0, 1, 0.1);
  all.append(head, m);
  return { flower: all.build(), head: head.build() };
}

// Greyscale detail multiplied over the vertex colours: petal veins on the left half, pollen dots on the right.
function detailTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d'), rnd = seeded(5);
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 46; i++) {
    const x = 2 + rnd() * 124;
    g.strokeStyle = 'rgba(90,40,70,' + (0.05 + rnd() * 0.13) + ')';
    g.lineWidth = 0.6 + rnd() * 1.4;
    g.beginPath();
    g.moveTo(64 + (x - 64) * 0.25, 256);
    g.quadraticCurveTo(x, 150, x + (rnd() - 0.5) * 6, 0);
    g.stroke();
  }
  g.strokeStyle = 'rgba(80,30,60,.22)';
  g.lineWidth = 2;
  g.beginPath(); g.moveTo(64, 256); g.lineTo(64, 20); g.stroke();
  for (let i = 0; i < 520; i++) {
    g.fillStyle = rnd() < 0.5 ? 'rgba(60,25,10,' + (0.2 + rnd() * 0.4) + ')' : 'rgba(255,245,190,' + (0.3 + rnd() * 0.5) + ')';
    g.beginPath(); g.arc(130 + rnd() * 124, rnd() * 256, 1 + rnd() * 2.6, 0, TAU); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.anisotropy = 4;
  return t;
}

/* ---------- shaders ---------- */

const WIND = /* glsl */`
  uniform float uTime, uTravel, uWind, uFill;
  float gustAt(float ix, float iz) {
    float ph = ix * 0.45 + iz * 0.35;
    return sin(uTime * 1.1 + ph) + 0.5 * sin(uTime * 2.3 + ph * 1.7) + 0.6 * sin(uTime * 0.37 + ix * 0.12);
  }
`;

const SKY_FRAG = /* glsl */`
  varying vec3 vDir;
  uniform vec3 c0, c1, c2, c3, uGlow, uMoonDir, uMoonTint;
  uniform float uTime, uMoonR;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float a = 0.5, s = 0.0;
    for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + 11.7; a *= 0.5; }
    return s;
  }
  void main() {
    vec3 d = normalize(vDir);
    float k = pow(clamp(d.y, 0.0, 1.0), 0.42);
    vec3 col = mix(c3, c2, smoothstep(0.0, 0.26, k));
    col = mix(col, c1, smoothstep(0.2, 0.5, k));
    col = mix(col, c0, smoothstep(0.45, 0.85, k));
    float g = pow(max(dot(d, normalize(vec3(0.0, 0.06, -1.0))), 0.0), 5.0);
    col += uGlow * g * 0.35;
    vec2 uv = vec2(atan(d.x, -d.z), asin(clamp(d.y, -1.0, 1.0))) * 46.0;
    vec2 id = floor(uv), f = fract(uv) - 0.5;
    float r = hash(id);
    vec2 off = (vec2(hash(id + 3.1), hash(id + 7.7)) - 0.5) * 0.6;
    float star = step(0.9, r) * smoothstep(0.09, 0.0, length(f - off));
    star *= 0.55 + 0.45 * sin(uTime * (1.0 + r * 3.0) + r * 40.0);
    // The moon: a lit sphere with seas and craters, a wide halo, and thin cloud drifting past it.
    float ang = acos(clamp(dot(d, uMoonDir), -1.0, 1.0));
    vec3 mx = normalize(cross(vec3(0.0, 1.0, 0.0), uMoonDir)), my = cross(uMoonDir, mx);
    vec2 q = vec2(dot(d, mx), dot(d, my)) / sin(uMoonR);
    float rr = length(q);
    float disc = smoothstep(1.0, 0.975, rr) * step(0.0, dot(d, uMoonDir));
    float limb = sqrt(max(1.0 - rr * rr, 0.0));
    float seas = smoothstep(0.42, 0.68, fbm(q * 1.9 + 3.7));
    float craters = fbm(q * 8.0 + 1.3);
    float rim = smoothstep(0.06, 0.0, abs(fbm(q * 3.1) - 0.5)) * 0.12;
    vec3 moon = mix(vec3(1.0, 0.97, 0.88), vec3(0.5, 0.5, 0.62), seas * 0.75);
    moon *= (0.72 + 0.4 * craters + rim) * (0.5 + 0.5 * limb);
    float away = max(ang - uMoonR, 0.0);
    float halo = exp(-away * 16.0) * 0.3 + exp(-away * 5.0) * 0.1;
    col += vec3(star) * smoothstep(0.08, 0.45, d.y) * 1.4 * (1.0 - disc) * (1.0 - min(halo * 1.6, 0.85));
    col += uMoonTint * halo;
    col = mix(col, moon * 1.04, disc);
    vec2 cp = vec2(atan(d.x, -d.z) * 2.6 + uTime * 0.012, d.y * 7.5 - uTime * 0.002);
    float cloud = smoothstep(0.5, 0.82, fbm(cp + fbm(cp * 2.0) * 0.6));
    cloud *= smoothstep(0.03, 0.16, d.y) * (1.0 - smoothstep(0.42, 0.75, d.y));
    vec3 cloudCol = mix(c1 * 0.75, uMoonTint * 0.8 + c2 * 0.25, clamp(halo * 3.0, 0.0, 1.0));
    col = mix(col, cloudCol, cloud * 0.3);
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const FAR_VERT = /* glsl */`
  attribute vec3 aInst;   // x, z offset, size
  attribute float aTile;
  uniform float uNear, uFar, uPath, uTiles;
  varying vec2 vUv;
  varying float vDepth;
  ${WIND}
  void main() {
    float span = uFar - uNear;
    float wz = -uFar + mod(aInst.y + uTravel, span);
    float onPath = 1.0 - step(uPath, abs(aInst.x));
    float s = aInst.z * mix(1.0, uFill, onPath) * (1.0 - smoothstep(-uNear - 2.5, -uNear, wz));
    vec3 p = vec3(position.x, position.y * 0.81, -position.y * 0.58) * s * 0.68;
    vec3 world = vec3(aInst.x, s, wz) + p;
    float bend = uWind * gustAt(aInst.x, aInst.y) * 0.07 * s;
    world.x += bend; world.z += bend * 0.35;
    vec4 mv = viewMatrix * vec4(world, 1.0);
    gl_Position = projectionMatrix * mv;
    vDepth = -mv.z;
    float col = mod(aTile, uTiles), row = floor(aTile / uTiles);
    vUv = (uv + vec2(col, uTiles - 1.0 - row)) / uTiles;
  }
`;
const FAR_FRAG = /* glsl */`
  uniform sampler2D uAtlas;
  uniform vec3 uFogColor, uTint;
  uniform float uFogDensity;
  varying vec2 vUv;
  varying float vDepth;
  void main() {
    vec4 t = texture2D(uAtlas, vUv);
    if (t.a < 0.5) discard;
    float fog = 1.0 - exp(-uFogDensity * uFogDensity * vDepth * vDepth);
    gl_FragColor = vec4(mix(t.rgb * uTint, uFogColor, fog), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const GRASS_VERT = /* glsl */`
  attribute vec4 aInst;   // x, z, height, yaw
  uniform float uNear, uPath;
  varying float vH;
  varying float vDepth;
  varying float vShade;
  ${WIND}
  void main() {
    float wz = -uNear + mod(aInst.y + uTravel, uNear);
    float onPath = 1.0 - step(uPath, abs(aInst.x));
    float h = aInst.z * mix(1.0, 0.5 + 0.5 * uFill, onPath) * smoothstep(-uNear, -uNear + 2.5, wz);
    float c = cos(aInst.w), s = sin(aInst.w);
    float y = position.y;
    vec3 world = vec3(aInst.x + position.x * 0.03 * c, y * h, wz + position.x * 0.03 * s);
    float lean = (fract(aInst.w * 7.13) - 0.5) * 0.5;
    float bend = (uWind * gustAt(aInst.x, aInst.y) * 0.16 + lean) * y * y * h;
    world.x += bend; world.z += bend * 0.4; world.y -= abs(bend) * 0.3;
    vec4 mv = viewMatrix * vec4(world, 1.0);
    gl_Position = projectionMatrix * mv;
    vH = y; vDepth = -mv.z; vShade = 0.75 + 0.5 * fract(aInst.w * 3.7);
  }
`;
const GRASS_FRAG = /* glsl */`
  uniform vec3 uA, uB, uFogColor;
  uniform float uFogDensity;
  varying float vH;
  varying float vDepth;
  varying float vShade;
  void main() {
    vec3 col = mix(uA, uB, vH * vH) * vShade;
    float fog = 1.0 - exp(-uFogDensity * uFogDensity * vDepth * vDepth);
    gl_FragColor = vec4(mix(col, uFogColor, fog), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const MOTE_VERT = /* glsl */`
  attribute float aSeed;
  uniform float uNear, uPx;
  varying float vA;
  ${WIND}
  void main() {
    vec3 p = position;
    float wz = -uNear + mod(p.z + uTravel * 0.9 + uTime * 0.25 * aSeed, uNear);
    p.x += sin(uTime * 0.5 + aSeed * 30.0) * 0.5 + uTime * 0.12 * uWind;
    p.x = mod(p.x + 12.0, 24.0) - 12.0;
    p.y += sin(uTime * 0.8 + aSeed * 50.0) * 0.18;
    vec4 mv = viewMatrix * vec4(p.x, p.y, wz, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = min(uPx * (1.0 + aSeed * 1.6) / max(-mv.z, 0.6), uPx * 1.2);
    vA = (0.35 + 0.65 * abs(sin(uTime * (0.8 + aSeed * 2.0) + aSeed * 90.0))) * smoothstep(0.3, 1.5, -mv.z) * smoothstep(-uNear, -uNear + 3.0, wz);
  }
`;
const MOTE_FRAG = /* glsl */`
  uniform vec3 uColor;
  varying float vA;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.0, d);
    gl_FragColor = vec4(uColor, a * a * vA * 0.8);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/* ---------- the field ---------- */

export function createField(canvas, theme) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  let pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

  const rnd = seeded(2027);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 1, 0.08, 600);
  camera.rotation.order = 'YXZ';

  const fogColor = new THREE.Color(theme.mountains[1]).lerp(new THREE.Color(theme.sky[2]), 0.42);
  const fogDensity = 0.03;
  scene.fog = new THREE.FogExp2(fogColor, fogDensity);

  const U = { uTime: { value: 0 }, uTravel: { value: 0 }, uWind: { value: 1 }, uFill: { value: 0 } };
  const fogU = { uFogColor: { value: fogColor }, uFogDensity: { value: fogDensity } };

  // Sky
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(500, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        c0: { value: new THREE.Color(theme.sky[0]) }, c1: { value: new THREE.Color(theme.sky[1]) },
        c2: { value: new THREE.Color(theme.sky[2]) }, c3: { value: new THREE.Color(theme.sky[3]) },
        uGlow: { value: new THREE.Color(theme.sky[3]) }, uTime: U.uTime,
        uMoonDir: { value: new THREE.Vector3(0, 0.5, -1).normalize() }, uMoonR: { value: 0.12 },
        uMoonTint: { value: new THREE.Color(theme.moon || '#fff1d6') }
      },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0); }',
      fragmentShader: SKY_FRAG
    })
  );
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  scene.add(sky);

  // Mountains on the horizon
  function ridge(seed, bumps, height, dist, color, trees) {
    const r = seeded(seed), n = 260, pos = [], idx = [];
    const p1 = r() * TAU, p2 = r() * TAU, p3 = r() * TAU, half = dist * 2.4;
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      let y = 0.42 + 0.26 * Math.sin(u * bumps + p1) + 0.16 * Math.sin(u * bumps * 2.3 + p2) + 0.09 * Math.sin(u * bumps * 5.1 + p3);
      if (trees) { const k = i % 4; y += (k === 2 ? 0.3 : k === 0 ? 0 : 0.13) * (0.6 + r() * 0.6); } else y += (r() - 0.5) * 0.04;
      const x = -half + u * half * 2;
      pos.push(x, -3, -dist, x, Math.max(0.05, y) * height, -dist);
      if (i < n) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, fog: false, side: THREE.DoubleSide }));
    m.frustumCulled = false;
    scene.add(m);
    return m;
  }
  const hazeFar = new THREE.Color(theme.mountains[0]).lerp(new THREE.Color(theme.sky[2]), 0.3);
  const mountains = [ridge(11, 15, 46, 330, hazeFar, false), ridge(23, 11, 20, 250, new THREE.Color(theme.mountains[1]).lerp(fogColor, 0.25), true)];

  // Ground and the path
  const grassA = new THREE.Color(theme.stem).multiplyScalar(0.32), grassB = new THREE.Color(theme.stem).lerp(new THREE.Color('#8fcf6a'), 0.4);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), new THREE.MeshBasicMaterial({ color: grassA.clone().multiplyScalar(0.8) }));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
  const path = new THREE.Mesh(new THREE.PlaneGeometry(PATH_HALF * 2.1, 90),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(theme.ground[1]), transparent: true, opacity: 0.3 }));
  path.rotation.x = -Math.PI / 2;
  path.position.set(0, 0.01, -45);
  scene.add(path);

  // Light: a soft sky, a key light from over the viewer's shoulder and a warm glow from the horizon.
  scene.add(new THREE.HemisphereLight(new THREE.Color(theme.sky[1]).lerp(new THREE.Color('#ffffff'), 0.35), new THREE.Color(theme.ground[0]), 1.5));
  const key = new THREE.DirectionalLight(new THREE.Color('#fff1e6'), 1.9);
  key.position.set(0.5, 1.3, 1);
  scene.add(key);
  const back = new THREE.DirectionalLight(new THREE.Color(theme.sky[3]).lerp(new THREE.Color(theme.moon || '#fff1d6'), 0.5), 1.7);
  back.position.set(-0.3, 0.5, -1);
  scene.add(back);

  // Flower material: standard lighting + vertex colours + vein detail + wind + a little light through the petals.
  const detail = detailTexture();
  const flowerMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, map: detail, side: THREE.DoubleSide, roughness: 0.62, metalness: 0 });
  flowerMaterial.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U, { uNear: { value: NEAR_RANGE }, uPath: { value: PATH_HALF } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aFlex;\nuniform float uNear, uPath;\n' + WIND)
      .replace('#include <project_vertex>', /* glsl */`
        float ix = instanceMatrix[3].x, iz = instanceMatrix[3].z;
        float wz = -uNear + mod(iz + uNear + uTravel, uNear);
        float onPath = 1.0 - step(uPath, abs(ix));
        float grow = mix(1.0, uFill, onPath) * smoothstep(-uNear, -uNear + 3.0, wz);
        vec3 tp = transformed * grow;
        vec4 world = instanceMatrix * vec4(tp, 1.0);
        world.z += wz - iz;
        float gust = gustAt(ix, iz);
        float bend = uWind * gust * tp.y * tp.y * 0.085;
        world.x += bend; world.z += bend * 0.35; world.y -= abs(bend) * 0.22 * tp.y;
        float ph = ix * 1.8 + iz * 1.4;
        float fl = aFlex * uWind * grow;
        world.y += sin(uTime * 4.6 + ph + aFlex * 14.0) * fl * 0.06;
        world.x += cos(uTime * 3.9 + ph * 0.7 + aFlex * 11.0) * fl * 0.035;
        vec4 mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
      `);
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * 0.2;');
  };

  const flowerGeos = [], headGeos = [];
  theme.flowers.forEach((spec, i) => {
    for (let v = 0; v < VARIANTS; v++) {
      const g = buildFlower(spec, theme.stem, 100 + i * 17 + v * 71);
      flowerGeos.push(g.flower); headGeos.push(g.head);
    }
  });

  // Sprites of each flower head, rendered once: used for the far cards and for the wreath around the portrait.
  const sprites = [];
  (function renderSprites() {
    const size = 256, s = new THREE.Scene();
    s.add(new THREE.HemisphereLight(0xffffff, 0x8a7aa0, 1.9));
    const d = new THREE.DirectionalLight(0xffffff, 2.0);
    d.position.set(0.4, 1, 0.5);
    s.add(d);
    const cam = new THREE.OrthographicCamera(-0.37, 0.37, 0.37, -0.37, 0.1, 10);
    cam.position.set(0, 3, 0);
    cam.up.set(0, 0, -1);
    cam.lookAt(0, 0, 0);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: detail, side: THREE.DoubleSide, roughness: 0.65, emissive: 0x000000 });
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setPixelRatio(1);
    renderer.setSize(size, size, false);
    renderer.setClearColor(0x000000, 0);
    for (const g of headGeos) {
      const mesh = new THREE.Mesh(g, mat);
      s.add(mesh);
      renderer.render(s, cam);
      const c = document.createElement('canvas');
      c.width = c.height = size;
      c.getContext('2d').drawImage(renderer.domElement, 0, 0);
      sprites.push(c);
      s.remove(mesh);
    }
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    mat.dispose();
  })();
  const tiles = Math.ceil(Math.sqrt(sprites.length));
  const atlasCanvas = document.createElement('canvas');
  atlasCanvas.width = atlasCanvas.height = tiles * 128;
  const ag = atlasCanvas.getContext('2d');
  sprites.forEach((c, i) => ag.drawImage(c, (i % tiles) * 128, Math.floor(i / tiles) * 128, 128, 128));
  const atlas = new THREE.CanvasTexture(atlasCanvas);
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.generateMipmaps = true;

  // Populated on resize, because how wide the field must be depends on the screen shape.
  let nearMeshes = [], farMesh = null, grassMesh = null, motes = null;
  let composer = null, bloom = null, W = 1, H = 1;

  function clearField() {
    for (const m of nearMeshes) { scene.remove(m); m.dispose(); }
    nearMeshes = [];
    for (const m of [farMesh, grassMesh, motes]) if (m) { scene.remove(m); m.geometry.dispose(); m.material.dispose(); }
    farMesh = grassMesh = motes = null;
  }

  function populate() {
    clearField();
    const halfTan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect;
    const small = Math.min(W, H) < 700;
    const budget = small ? 0.7 : 1;

    // Near: fully modelled flowers
    const nearX = NEAR_RANGE * halfTan * 1.15 + 1.5;
    const nearCount = Math.round(Math.min(1250, nearX * 2 * NEAR_RANGE * 3.1 * budget));
    const per = Math.ceil(nearCount / flowerGeos.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), pos = new THREE.Vector3(), sc = new THREE.Vector3(), tint = new THREE.Color();
    for (const geo of flowerGeos) {
      const mesh = new THREE.InstancedMesh(geo, flowerMaterial, per);
      for (let i = 0; i < per; i++) {
        const s = 0.5 + rnd() * 0.68;
        pos.set((rnd() * 2 - 1) * nearX, 0, -rnd() * NEAR_RANGE);
        e.set((rnd() - 0.5) * 0.2, (rnd() - 0.5) * 1.3, (rnd() - 0.5) * 0.3);
        q.setFromEuler(e); sc.set(s, s, s);
        mesh.setMatrixAt(i, m4.compose(pos, q, sc));
        const k = 0.86 + rnd() * 0.22;
        mesh.setColorAt(i, tint.setRGB(k, k, k));
      }
      mesh.frustumCulled = false;
      scene.add(mesh);
      nearMeshes.push(mesh);
    }

    // Far: cards with the rendered flower faces
    const farX = FAR_RANGE * halfTan * 1.1 + 4;
    const span = FAR_RANGE - NEAR_RANGE + 1.5;
    const farCount = Math.round(Math.min(15000, farX * 2 * span * 2.7 * budget));
    const inst = new Float32Array(farCount * 3), tile = new Float32Array(farCount);
    for (let i = 0; i < farCount; i++) {
      inst[i * 3] = (rnd() * 2 - 1) * farX; inst[i * 3 + 1] = rnd() * span; inst[i * 3 + 2] = 0.5 + rnd() * 0.68;
      tile[i] = (rnd() * sprites.length) | 0;
    }
    const fg = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1));
    fg.setAttribute('aInst', new THREE.InstancedBufferAttribute(inst, 3));
    fg.setAttribute('aTile', new THREE.InstancedBufferAttribute(tile, 1));
    fg.instanceCount = farCount;
    farMesh = new THREE.Mesh(fg, new THREE.ShaderMaterial({
      uniforms: Object.assign({ uAtlas: { value: atlas }, uTiles: { value: tiles }, uNear: { value: NEAR_RANGE - 1.5 }, uFar: { value: FAR_RANGE },
        uPath: { value: PATH_HALF }, uTint: { value: new THREE.Color(0.92, 0.84, 0.9) } }, U, fogU),
      vertexShader: FAR_VERT, fragmentShader: FAR_FRAG, side: THREE.DoubleSide
    }));
    farMesh.frustumCulled = false;
    scene.add(farMesh);

    // Grass
    const grassCount = Math.round(Math.min(52000, nearX * 2 * NEAR_RANGE * 110 * budget));
    const gi = new Float32Array(grassCount * 4);
    for (let i = 0; i < grassCount; i++) {
      gi[i * 4] = (rnd() * 2 - 1) * nearX; gi[i * 4 + 1] = rnd() * NEAR_RANGE; gi[i * 4 + 2] = 0.14 + rnd() * rnd() * 0.42; gi[i * 4 + 3] = rnd() * TAU;
    }
    const bladeGeo = new THREE.BufferGeometry();
    bladeGeo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, -0.36, 0.5, 0, 0.36, 0.5, 0, 0, 1, 0], 3));
    bladeGeo.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
    const gg = new THREE.InstancedBufferGeometry().copy(bladeGeo);
    gg.setAttribute('aInst', new THREE.InstancedBufferAttribute(gi, 4));
    gg.instanceCount = grassCount;
    grassMesh = new THREE.Mesh(gg, new THREE.ShaderMaterial({
      uniforms: Object.assign({ uNear: { value: NEAR_RANGE }, uPath: { value: PATH_HALF }, uA: { value: grassA }, uB: { value: grassB } }, U, fogU),
      vertexShader: GRASS_VERT, fragmentShader: GRASS_FRAG, side: THREE.DoubleSide
    }));
    grassMesh.frustumCulled = false;
    scene.add(grassMesh);

    // Drifting motes of light
    const mc = small ? 110 : 220, mp = new Float32Array(mc * 3), ms = new Float32Array(mc);
    for (let i = 0; i < mc; i++) { mp[i * 3] = (rnd() * 2 - 1) * 12; mp[i * 3 + 1] = 0.25 + rnd() * 2.6; mp[i * 3 + 2] = rnd() * NEAR_RANGE; ms[i] = rnd(); }
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.Float32BufferAttribute(mp, 3));
    mg.setAttribute('aSeed', new THREE.Float32BufferAttribute(ms, 1));
    motes = new THREE.Points(mg, new THREE.ShaderMaterial({
      uniforms: Object.assign({ uNear: { value: NEAR_RANGE }, uPx: { value: H * 0.02 }, uColor: { value: new THREE.Color(theme.accent).lerp(new THREE.Color('#fff3c4'), 0.5) } }, U),
      vertexShader: MOTE_VERT, fragmentShader: MOTE_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
    }));
    motes.frustumCulled = false;
    scene.add(motes);
  }

  function resize(width, height) {
    W = width; H = height;
    camera.aspect = W / H;
    camera.fov = camera.aspect < 0.8 ? 68 : camera.aspect < 1.3 ? 60 : 52;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(W, H, false);
    if (composer === null) {
      try {
        composer = new EffectComposer(renderer);
        composer.addPass(new RenderPass(scene, camera));
        bloom = new UnrealBloomPass(new THREE.Vector2(W, H), 0.2, 0.6, 0.92);
        composer.addPass(bloom);
        composer.addPass(new OutputPass());
      } catch (err) { composer = false; }
    }
    if (composer) { composer.setPixelRatio(pixelRatio); composer.setSize(W, H); }
    populate();
  }

  // Where the horizon sits on screen (0 = top, 1 = bottom) decides how far the camera tilts.
  const pitchFor = (frac) => Math.atan((2 * frac - 1) * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));

  function render(state) {
    U.uTime.value = state.time;
    U.uTravel.value = state.travel;
    U.uWind.value = state.wind;
    U.uFill.value = state.rise;
    path.material.opacity = 0.3 * (1 - state.rise);
    const sway = 1 - state.rise * 0.7;
    camera.position.set(Math.sin(state.time * 0.42) * 0.16 * sway, lerp(0.8, 3.3, state.rise) + Math.sin(state.time * 0.9) * 0.03, 0);
    camera.rotation.set(pitchFor(lerp(0.4, 0.62, state.rise)), Math.sin(state.time * 0.3) * 0.035 * sway, Math.sin(state.time * 0.42 + 0.5) * 0.02 * sway);
    if (composer) composer.render(); else renderer.render(scene, camera);
  }

  // Put the moon behind a point on screen (as it will sit once the camera has risen), so the portrait forms inside it.
  function setMoon(screenY, radiusPx) {
    const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const dir = new THREE.Vector3(0, (1 - 2 * screenY) * t, -1).normalize();
    dir.applyAxisAngle(new THREE.Vector3(1, 0, 0), pitchFor(0.62));
    sky.material.uniforms.uMoonDir.value.copy(dir);
    sky.material.uniforms.uMoonR.value = Math.atan((radiusPx / (H / 2)) * t);
  }

  function setQuality(ratio) {
    pixelRatio = ratio;
    renderer.setPixelRatio(ratio);
    renderer.setSize(W, H, false);
    if (composer) { composer.setPixelRatio(ratio); composer.setSize(W, H); }
  }

  // Last resort on a struggling phone: drop the glow pass.
  function simplify() { composer = false; }

  return { resize, render, sprites, setMoon, simplify, setQuality, getQuality: () => pixelRatio, mountains };
}
