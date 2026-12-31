/* A 3D rose, modelled and lit, then photographed once into a picture.
 * The flower of words takes its shape and colours from that picture, so every petal edge,
 * fold, sepal, thorn and leaf vein in the model shows up in the writing. */
import * as THREE from 'three';

const TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const pmod = (a, b) => ((a % b) + b) % b;

function surface(cols, rows, fn) {
  const pos = [], col = [], idx = [];
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      const r = fn(i / cols, j / rows);
      pos.push(r[0], r[1], r[2]); col.push(r[3], r[4], r[5]);
    }
  }
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const a = j * (cols + 1) + i, b = a + 1, c = a + cols + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// The bloom: one continuous spiral of petals that open wider the further out they sit.
function bloom() {
  const outer = new THREE.Color('#ff4f93'), inner = new THREE.Color('#a80b42'), lipC = new THREE.Color('#ffd3e4');
  return surface(760, 28, (u, xr) => {
    const x1 = xr * sstep(0, 0.07, u);   // the outermost petal grows in from nothing instead of ending in a cut edge
    const theta = -TAU + u * 17 * Math.PI;
    const phi = (Math.PI / 2) * Math.exp(-theta / (8 * Math.PI));
    const X = 1 - 0.5 * Math.pow(1.25 * Math.pow(1 - pmod(3.6 * theta, TAU) / Math.PI, 2) - 0.25, 2);
    const y1 = 1.95653 * x1 * x1 * Math.pow(1.27689 * x1 - 1, 2) * Math.sin(phi);
    const r = X * (x1 * Math.sin(phi) + y1 * Math.cos(phi));
    const c = outer.clone().lerp(inner, Math.pow(u, 0.75));
    c.lerp(lipC, 0.42 * sstep(0.84, 1, x1));
    const shade = (0.3 + 0.7 * Math.pow(xr, 0.85)) * (0.72 + 0.28 * ((X - 0.5) / 0.5));
    return [r * Math.sin(theta), X * (x1 * Math.cos(phi) - y1 * Math.sin(phi)), r * Math.cos(theta), c.r * shade, c.g * shade, c.b * shade];
  });
}

// A leaf-like blade: starts at `base`, runs along `dir`, spreads along `side`, lifts along `up`.
function blade(o) {
  const dark = new THREE.Color(o.dark), light = new THREE.Color(o.light);
  return surface(o.cols || 10, o.rows || 18, (uu, vv) => {
    const v = uu * 2 - 1, u = vv;
    let w = o.W * Math.pow(Math.sin(Math.PI * Math.pow(Math.max(u, 0.02) * 0.985, o.e || 0.85)), o.p || 0.8);
    if (o.teeth) w *= 1 + 0.09 * (pmod(u * o.teeth, 1) - 0.5);
    const along = o.L * u, lift = o.fold * Math.abs(v) * w + o.arch * Math.sin(u * Math.PI) * o.L - o.droop * u * u * o.L;
    const p = new THREE.Vector3().copy(o.base).addScaledVector(o.dir, along).addScaledVector(o.side, v * w).addScaledVector(o.up, lift);
    let k = 0.45 + 0.55 * u;
    if (o.veins) {
      const vein = Math.abs(pmod(u * 8 - Math.abs(v) * 1.9, 1) - 0.5);
      if (vein < 0.07 || Math.abs(v) < 0.07) k *= 0.55;
    }
    const c = dark.clone().lerp(light, k);
    return [p.x, p.y, p.z, c.r, c.g, c.b];
  });
}

function tube(at, radius, color, rows) {
  const c0 = new THREE.Color(color).multiplyScalar(0.5), c1 = new THREE.Color(color);
  return surface(10, rows, (uu, t) => {
    const c = at(t), next = at(Math.min(1, t + 0.01)), tg = next.clone().sub(c).normalize();
    if (tg.lengthSq() === 0) tg.set(0, -1, 0);
    const n1 = new THREE.Vector3(1, 0, 0).cross(tg).normalize(), n2 = tg.clone().cross(n1).normalize();
    const a = uu * TAU, r = radius(t);
    c.addScaledVector(n1, Math.cos(a) * r).addScaledVector(n2, Math.sin(a) * r);
    const k = 0.5 + 0.5 * Math.cos(a - 0.8);
    return [c.x, c.y, c.z, lerp(c0.r, c1.r, k), lerp(c0.g, c1.g, k), lerp(c0.b, c1.b, k)];
  });
}

export function renderRose(width, height) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x3a1026, 1.15));
  const key = new THREE.DirectionalLight(0xfff3ec, 2.5); key.position.set(-0.6, 1.3, 1); scene.add(key);
  const fill = new THREE.DirectionalLight(0xff9cc4, 0.7); fill.position.set(1, 0.2, 0.6); scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffffff, 1.3); rim.position.set(0.2, 0.7, -1); scene.add(rim);

  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.55, metalness: 0 });
  const add = (g) => scene.add(new THREE.Mesh(g, mat));
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const facing = V(0, 0.5, 0.87).normalize();

  add(bloom());

  // sepals curling down under the bloom
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + 0.3, dir = V(Math.sin(a), -0.35, Math.cos(a)).normalize();
    const side = V(0, 1, 0).cross(dir).normalize(), up = dir.clone().cross(side).normalize();
    add(blade({ base: V(0, -0.06, 0), dir: V(Math.sin(a), -0.75, Math.cos(a)).normalize(), side, up, L: 0.5, W: 0.09, fold: 0.5, arch: 0.1, droop: 0.5, dark: '#12502a', light: '#57c878', e: 0.6, p: 1 }));
  }

  // stem with thorns
  const stemAt = (t) => V(0.1 * Math.sin(t * 3.2), -3.55 * t, 0.06 * Math.sin(t * 2.1));
  add(tube(stemAt, (t) => lerp(0.05, 0.062, t), '#3fae63', 60));
  [0.2, 0.36, 0.55, 0.72, 0.88].forEach((t, i) => {
    const p = stemAt(t), s = i % 2 ? 1 : -1, dir = V(s * 0.9, -0.25, 0.3).normalize();
    const side = V(0, 1, 0).cross(dir).normalize(), up = dir.clone().cross(side).normalize();
    add(blade({ base: p, dir, side, up, L: 0.19, W: 0.05, fold: 0.6, arch: 0, droop: 0.5, dark: '#2b6b3a', light: '#c98a6a', cols: 4, rows: 6, e: 0.5, p: 1.3 }));
  });

  // two leaves, each with three toothed, veined leaflets
  const leaf = (t, s) => {
    const root = stemAt(t), dir = V(s * 0.94, -0.12, 0.3).normalize();
    const side = facing.clone().cross(dir).normalize(), up = dir.clone().cross(side).normalize().multiplyScalar(-1);
    const stalkEnd = root.clone().addScaledVector(dir, 0.62);
    add(tube((k) => root.clone().lerp(stalkEnd, k).addScaledVector(up, Math.sin(k * Math.PI) * 0.05), () => 0.016, '#3fae63', 8));
    const leaflet = (base, turn, L, W) => {
      const d = dir.clone().applyAxisAngle(up, turn).normalize(), sd = up.clone().cross(d).normalize().multiplyScalar(-1);
      add(blade({ base, dir: d, side: sd, up, L, W, fold: 0.32, arch: 0.1, droop: 0.12, teeth: 16, veins: true, dark: '#0f5a2c', light: '#58d98a' }));
    };
    leaflet(stalkEnd, 0, 0.86, 0.27);
    leaflet(root.clone().lerp(stalkEnd, 0.55), 0.95, 0.6, 0.2);
    leaflet(root.clone().lerp(stalkEnd, 0.55), -0.95, 0.6, 0.2);
  };
  leaf(0.44, -1);
  leaf(0.66, 1);

  // camera: looking slightly down into the bloom
  const halfH = 2.45, halfW = halfH * (width / height);
  const cam = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 0.1, 40);
  const target = V(0.03, -1.0, 0), elev = THREE.MathUtils.degToRad(30);
  cam.position.copy(target).add(V(0, Math.sin(elev), Math.cos(elev)).multiplyScalar(12));
  cam.lookAt(target);
  cam.updateMatrixWorld();
  renderer.render(scene, cam);

  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  canvas.getContext('2d', { willReadFrequently: true }).drawImage(renderer.domElement, 0, 0);

  // where the heart of the bloom landed in the picture (0..1 across and down)
  const centre = V(0, 0.42, 0).project(cam);
  const result = { canvas, bloom: { x: centre.x * 0.5 + 0.5, y: 0.5 - centre.y * 0.5, rx: 0.86 / (halfW * 2), ry: 0.74 / (halfH * 2) } };

  scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  mat.dispose();
  renderer.dispose();
  if (renderer.forceContextLoss) renderer.forceContextLoss();
  return result;
}
