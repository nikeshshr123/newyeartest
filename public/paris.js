/* Paris at night, shared live between two people: the visitor and the admin.
 * Each walks an avatar under the Eiffel Tower. They can hold hands, sit at the café, and he can propose.
 * The server (server.js) keeps the shared facts and passes positions between the two phones. */
import * as THREE from 'three';

const $ = (id) => document.getElementById(id);
const role = new URLSearchParams(location.search).get('as') === 'admin' ? 'admin' : 'user';
const other = role === 'admin' ? 'user' : 'admin';
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const turn = (a, b, t) => a + (((b - a + Math.PI) % TAU + TAU) % TAU - Math.PI) * t;
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

function gate(text, link, linkText) {
  $('gate').classList.remove('gone');
  $('gateText').textContent = text + ' ';
  if (link) { const a = document.createElement('a'); a.href = link; a.textContent = linkText; $('gateText').appendChild(a); }
}

let content = {};
try { content = await (await fetch('/api/content', { cache: 'no-store' })).json(); } catch { /* defaults */ }
const theme = window.THEMES[content.theme] || window.THEMES.twilight;
document.documentElement.style.setProperty('--accent', theme.accent);

/* ---------- world ---------- */

const canvas = $('view');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' }); }
catch { gate('This browser could not open the 3D view.', '/', 'Back to the garden'); throw new Error('no webgl'); }
let pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x0b0a26, 0.0085);
const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 700);

const lambert = (color, extra) => new THREE.MeshLambertMaterial(Object.assign({ color }, extra));
const glowMat = (color) => new THREE.MeshBasicMaterial({ color });
function put(geo, mat, x, y, z, parent) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); (parent || scene).add(m); return m; }

// sky, stars, moon
const sky = new THREE.Mesh(new THREE.SphereGeometry(500, 24, 12), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { top: { value: new THREE.Color('#05051a') }, mid: { value: new THREE.Color('#1a1450') }, low: { value: new THREE.Color('#6a3a78') } },
  vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0); }',
  fragmentShader: 'varying vec3 d; uniform vec3 top, mid, low; void main(){ float h = clamp(normalize(d).y, 0.0, 1.0); vec3 c = mix(low, mid, smoothstep(0.0, 0.28, h)); c = mix(c, top, smoothstep(0.25, 0.8, h)); gl_FragColor = vec4(c, 1.0); }'
}));
scene.add(sky);
{
  const n = 900, p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const a = rnd() * TAU, e = Math.asin(0.08 + rnd() * 0.9); p[i * 3] = Math.cos(a) * Math.cos(e) * 450; p[i * 3 + 1] = Math.sin(e) * 450; p[i * 3 + 2] = Math.sin(a) * Math.cos(e) * 450; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.85 })));
  const moon = put(new THREE.SphereGeometry(16, 24, 16), new THREE.MeshBasicMaterial({ color: 0xfff3d6, fog: false }), -150, 150, -300);
  put(new THREE.SphereGeometry(24, 24, 16), new THREE.MeshBasicMaterial({ color: 0xfff3d6, fog: false, transparent: true, opacity: 0.12 }), 0, 0, 0, moon);
}

scene.add(new THREE.HemisphereLight(0x8f9bff, 0x1a2a1a, 0.95));
const moonLight = new THREE.DirectionalLight(0xcfd8ff, 0.9); moonLight.position.set(-0.4, 1, -0.6); scene.add(moonLight);
const towerLight = new THREE.PointLight(0xffc56e, 260, 90, 1.6); towerLight.position.set(0, 7, 0); scene.add(towerLight);
const cafeLight = new THREE.PointLight(0xffb070, 70, 28, 1.6); cafeLight.position.set(14.5, 3.2, 30); scene.add(cafeLight);

// ground: lawn, the long path, the plaza under the tower
put(new THREE.CircleGeometry(140, 48), lambert(0x183a26), 0, 0, 0).rotation.x = -Math.PI / 2;
put(new THREE.CircleGeometry(19, 40), lambert(0x77705f), 0, 0.01, 0).rotation.x = -Math.PI / 2;
put(new THREE.PlaneGeometry(7, 56), lambert(0x8a8170), 0, 0.012, 44).rotation.x = -Math.PI / 2;
put(new THREE.PlaneGeometry(13, 9), lambert(0x8a8170), 15, 0.012, 30).rotation.x = -Math.PI / 2;

/* ---------- the Eiffel Tower ---------- */

const TOWER_H = 62;
const legOut = (y) => 0.55 + 12.6 * Math.exp(-y / 15.5);          // how far each leg stands from the axis
const legSide = (y) => 0.32 + 3.1 * Math.exp(-y / 22);            // how thick each leg is
const gold = 0xffc56e;
const sparkPts = [];
{
  const seg = [], levels = 46;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const corner = (i, k) => {
      const y = (i / levels) * 58, w = legOut(y), s = legSide(y) / 2;
      const ox = [-1, 1, 1, -1][k % 4] * s, oz = [-1, -1, 1, 1][k % 4] * s;
      return [sx * w + ox, y, sz * w + oz];
    };
    for (let i = 0; i < levels; i++) for (let k = 0; k < 4; k++) {
      const a = corner(i, k), b = corner(i, k + 1), c = corner(i + 1, k), d = corner(i + 1, k + 1);
      seg.push(...a, ...b, ...a, ...c, ...a, ...d, ...b, ...c);
      if (rnd() < 0.55) sparkPts.push(a);
    }
  }
  // the three platforms and the bracing between the legs
  const ring = (y, extra) => {
    const r = legOut(y) + legSide(y) / 2 + extra;
    for (const dy of [0, 0.9]) seg.push(-r, y + dy, -r, r, y + dy, -r, r, y + dy, -r, r, y + dy, r, r, y + dy, r, -r, y + dy, r, -r, y + dy, r, -r, y + dy, -r);
    for (let u = -r; u < r; u += r / 6) for (const s of [-r, r]) { seg.push(u, y, s, u + r / 6, y + 0.9, s, u + r / 6, y, s, u, y + 0.9, s); seg.push(s, y, u, s, y + 0.9, u + r / 6, s, y, u + r / 6, s, y + 0.9, u); }
    put(new THREE.BoxGeometry(r * 2, 0.35, r * 2), new THREE.MeshBasicMaterial({ color: 0x8a6a30 }), 0, y - 0.1, 0);
  };
  ring(9.4, 0.5); ring(19.5, 0.4); ring(46, 0.3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(seg, 3));
  scene.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: gold, transparent: true, opacity: 0.95, fog: false })));

  // the four great arches and the main edges, solid so the tower has weight
  const tubeMat = new THREE.MeshBasicMaterial({ color: gold, fog: false });
  for (let q = 0; q < 4; q++) {
    const pts = [];
    for (let i = 0; i <= 20; i++) { const u = i / 20, w = legOut(0) - 1.4; pts.push(new THREE.Vector3(lerp(-w, w, u), Math.sin(u * Math.PI) * 7.6 + 0.4, legOut(2) + 0.4)); }
    const arch = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 30, 0.2, 6), tubeMat);
    arch.rotation.y = q * Math.PI / 2; scene.add(arch);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= 30; i++) { const y = (i / 30) * 58, w = legOut(y) + legSide(y) / 2; pts.push(new THREE.Vector3(sx * w, y, sz * w)); }
    scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.16, 5), tubeMat));
  }
  put(new THREE.CylinderGeometry(0.25, 0.9, 5, 8), tubeMat, 0, 60, 0);
  put(new THREE.CylinderGeometry(0.05, 0.12, 5, 6), tubeMat, 0, 64.5, 0);
  put(new THREE.SphereGeometry(0.5, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }), 0, TOWER_H, 0);
}
// thousands of lights that glitter on the iron
const sparkle = new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
  uniforms: { uT: { value: 0 }, uPower: { value: 0.35 }, uPx: { value: 3 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: 'attribute float aSeed; uniform float uT, uPower, uPx; varying float a; void main(){ a = pow(max(0.0, sin(uT * (3.0 + aSeed * 9.0) + aSeed * 90.0)), 14.0) * uPower; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = uPx * (0.6 + aSeed); }',
  fragmentShader: 'varying float a; void main(){ float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(1.0, 0.97, 0.9, smoothstep(0.5, 0.0, d) * a); }'
}));
sparkle.geometry.setAttribute('position', new THREE.Float32BufferAttribute(sparkPts.flat(), 3));
sparkle.geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(sparkPts.map(() => rnd()), 1));
scene.add(sparkle);

/* ---------- trees, lamps, flowers ---------- */

const solid = [];   // things you cannot walk through: { x, z, r }
for (const sx of [-1, 1]) for (const sz of [-1, 1]) solid.push({ x: sx * 13, z: sz * 13, r: 3.4 });
{
  const spots = [];
  for (let z = 22; z <= 70; z += 6) for (const x of [-8, 8]) if (!(x > 0 && z > 22 && z < 38)) spots.push([x, z, 1]);
  for (let i = 0; i < 70; i++) { const a = rnd() * TAU, r = 34 + rnd() * 80, x = Math.cos(a) * r, z = Math.sin(a) * r; if (Math.abs(x) > 12 || z < 0) spots.push([x, z, 0.8 + rnd() * 0.9]); }
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.24, 2.2, 6), lambert(0x3b2a20), spots.length);
  const crowns = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.7, 1), lambert(0xffffff), spots.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color(), lights = [];
  spots.forEach(([x, z, s], i) => {
    trunks.setMatrixAt(i, m.compose(new THREE.Vector3(x, 1.1 * s, z), q, new THREE.Vector3(s, s, s)));
    crowns.setMatrixAt(i, m.compose(new THREE.Vector3(x, 3.3 * s, z), q, new THREE.Vector3(s, s * 1.15, s)));
    crowns.setColorAt(i, c.setHSL(0.38, 0.5, 0.22 + rnd() * 0.1));
    solid.push({ x, z, r: 0.5 });
    if (Math.abs(x) === 8) for (let k = 0; k < 26; k++) { const a = rnd() * TAU, e = rnd() * Math.PI; lights.push(x + Math.sin(e) * Math.cos(a) * 1.75, 3.3 + Math.cos(e) * 2, z + Math.sin(e) * Math.sin(a) * 1.75); }
  });
  scene.add(trunks, crowns);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(lights, 3));     // fairy lights in the avenue trees
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffd9a0, size: 0.16, transparent: true, opacity: 0.95 })));

  const posts = [];
  for (let z = 14; z <= 70; z += 8) for (const x of [-4.4, 4.4]) posts.push([x, z]);
  const post = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.08, 3.4, 6), lambert(0x15151c), posts.length);
  const bulb = new THREE.InstancedMesh(new THREE.SphereGeometry(0.24, 10, 8), glowMat(0xffe2a8), posts.length);
  const halo = new THREE.InstancedMesh(new THREE.SphereGeometry(0.7, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffc56e, transparent: true, opacity: 0.16, depthWrite: false }), posts.length);
  posts.forEach(([x, z], i) => { post.setMatrixAt(i, m.makeTranslation(x, 1.7, z)); bulb.setMatrixAt(i, m.makeTranslation(x, 3.5, z)); halo.setMatrixAt(i, m.makeTranslation(x, 3.5, z)); solid.push({ x, z, r: 0.25 }); });
  scene.add(post, bulb, halo);

  const blooms = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 6, 5), new THREE.MeshLambertMaterial(), 420);
  for (let i = 0; i < 420; i++) {
    const side = rnd() < 0.5 ? -1 : 1, x = side * (5.3 + rnd() * 1.9), z = 16 + rnd() * 54;
    blooms.setMatrixAt(i, m.makeTranslation(x, 0.16 + rnd() * 0.12, z));
    blooms.setColorAt(i, c.set(theme.flowers[i % theme.flowers.length].a));
  }
  scene.add(blooms);
}

/* ---------- the café ---------- */

const TABLE = { x: 13.2, z: 30 };
const SEAT = { admin: { x: TABLE.x, z: TABLE.z - 1.05, ry: 0 }, user: { x: TABLE.x, z: TABLE.z + 1.05, ry: Math.PI } };
const food = new THREE.Group();
{
  const wall = lambert(0xe9dcc3), dark = lambert(0x2a2630), wood = lambert(0x6b4a34);
  put(new THREE.BoxGeometry(6, 4.4, 9), wall, 20.5, 2.2, 30);
  put(new THREE.BoxGeometry(6.6, 0.5, 9.6), dark, 20.5, 4.65, 30);
  solid.push({ x: 20.5, z: 27, r: 3.3 }, { x: 20.5, z: 30, r: 3.3 }, { x: 20.5, z: 33, r: 3.3 });
  const stripes = document.createElement('canvas'); stripes.width = 256; stripes.height = 64;
  const sg = stripes.getContext('2d');
  for (let i = 0; i < 16; i++) { sg.fillStyle = i % 2 ? '#fff4e6' : '#c62f4a'; sg.fillRect(i * 16, 0, 16, 64); }
  const awn = put(new THREE.PlaneGeometry(9.4, 2.6), new THREE.MeshLambertMaterial({ map: new THREE.CanvasTexture(stripes), side: THREE.DoubleSide }), 16.4, 3.5, 30);
  awn.rotation.order = 'YXZ'; awn.rotation.y = Math.PI / 2; awn.rotation.x = -1.2;
  const sign = document.createElement('canvas'); sign.width = 512; sign.height = 96;
  const ng = sign.getContext('2d');
  ng.fillStyle = '#2a2630'; ng.fillRect(0, 0, 512, 96); ng.fillStyle = '#ffd9a0'; ng.textAlign = 'center'; ng.textBaseline = 'middle';
  ng.font = '56px "Great Vibes", "Segoe Script", cursive'; ng.fillText('Café de l’Amour', 256, 50);
  const board = put(new THREE.PlaneGeometry(5.4, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sign) }), 17.48, 4.2, 30); board.rotation.y = -Math.PI / 2;
  for (const z of [27.4, 32.6]) { const w = put(new THREE.PlaneGeometry(1.8, 1.7), glowMat(0xffd08a), 17.49, 2.1, z); w.rotation.y = -Math.PI / 2; }
  const door = put(new THREE.PlaneGeometry(1.2, 2.5), wood, 17.49, 1.25, 30); door.rotation.y = -Math.PI / 2;
  // terrace tables; the middle one is theirs
  for (const dz of [-3.4, 0, 3.4]) {
    const t = new THREE.Group(); t.position.set(TABLE.x, 0, TABLE.z + dz); scene.add(t);
    put(new THREE.CylinderGeometry(0.62, 0.62, 0.05, 20), lambert(0xf4ede2), 0, 0.78, 0, t);
    put(new THREE.CylinderGeometry(0.05, 0.05, 0.78, 8), dark, 0, 0.39, 0, t);
    put(new THREE.CylinderGeometry(0.3, 0.3, 0.03, 12), dark, 0, 0.02, 0, t);
    for (const s of [-1, 1]) {
      put(new THREE.BoxGeometry(0.46, 0.05, 0.46), wood, 0, 0.47, s * 1.05, t);
      put(new THREE.BoxGeometry(0.46, 0.55, 0.05), wood, 0, 0.75, s * 1.3, t);
      for (const lx of [-0.2, 0.2]) for (const lz of [-0.2, 0.2]) put(new THREE.CylinderGeometry(0.02, 0.02, 0.47, 5), dark, lx, 0.235, s * 1.05 + lz, t);
    }
    solid.push({ x: TABLE.x, z: TABLE.z + dz, r: 0.7 });
  }
  // candle (always lit) and their supper
  put(new THREE.CylinderGeometry(0.035, 0.035, 0.16, 8), lambert(0xfff6e6), TABLE.x, 0.89, TABLE.z);
  put(new THREE.SphereGeometry(0.035, 8, 6), glowMat(0xffc45a), TABLE.x, 1.0, TABLE.z);
  food.position.set(TABLE.x, 0.81, TABLE.z);
  for (const s of [-1, 1]) {
    put(new THREE.CylinderGeometry(0.17, 0.17, 0.015, 16), lambert(0xffffff), 0.05, 0, s * 0.3, food);
    put(new THREE.TorusGeometry(0.075, 0.035, 6, 10, Math.PI), lambert(0xd9a05a), 0.05, 0.03, s * 0.3, food).rotation.x = -Math.PI / 2;
    put(new THREE.CylinderGeometry(0.055, 0.045, 0.08, 10), lambert(0xffffff), -0.25, 0.04, s * 0.22, food);
    put(new THREE.CylinderGeometry(0.045, 0.045, 0.005, 10), lambert(0x4a2c1a), -0.25, 0.078, s * 0.22, food);
  }
  food.visible = false; scene.add(food);
}

/* ---------- avatars ---------- */

function nameTag(text) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const g = c.getContext('2d');
  g.font = '600 60px "Segoe UI", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const w = Math.min(490, g.measureText(text).width + 60);
  g.fillStyle = 'rgba(14,12,44,.72)';
  if (g.roundRect) { g.beginPath(); g.roundRect(256 - w / 2, 20, w, 88, 44); g.fill(); } else g.fillRect(256 - w / 2, 20, w, 88);
  g.fillStyle = '#fff'; g.fillText(text, 256, 66, 440);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true }));
  s.scale.set(1.5, 0.375, 1); s.position.y = 2.12; s.renderOrder = 10;
  return s;
}

function makeAvatar(kind) {
  const girl = kind === 'girl', g = new THREE.Group(), body = new THREE.Group();
  const skin = lambert(0xf1c7a3), hair = lambert(girl ? 0x2a1712 : 0x17120f), shoe = lambert(0x1b1b22);
  const top = lambert(girl ? 0xe84a7f : 0x26355e), bottom = lambert(girl ? 0xf3e6d8 : 0x1f2433);
  g.add(body);
  put(new THREE.CapsuleGeometry(0.2, 0.36, 4, 10), top, 0, 1.16, 0, body);
  if (girl) put(new THREE.CylinderGeometry(0.2, 0.46, 0.62, 14), top, 0, 0.76, 0, body);
  else put(new THREE.TorusGeometry(0.15, 0.06, 6, 12), lambert(0xc62f4a), 0, 1.44, 0, body).rotation.x = Math.PI / 2;
  const head = new THREE.Group(); head.position.y = 1.6; body.add(head);
  put(new THREE.SphereGeometry(0.2, 18, 14), skin, 0, 0, 0, head);
  const cap = put(new THREE.SphereGeometry(0.212, 18, 14, 0, TAU, 0, Math.PI * 0.55), hair, 0, 0.012, -0.012, head); cap.rotation.x = -0.25;
  if (girl) { put(new THREE.CapsuleGeometry(0.15, 0.32, 4, 8), hair, 0, -0.22, -0.13, head); put(new THREE.SphereGeometry(0.035, 8, 6), lambert(0xffd24a), 0.17, 0.1, 0.06, head); }
  for (const s of [-1, 1]) {
    put(new THREE.SphereGeometry(0.024, 8, 6), lambert(0x1a1010), s * 0.07, 0.02, 0.185, head);
    put(new THREE.SphereGeometry(0.035, 8, 6), lambert(0xf29aa5), s * 0.12, -0.05, 0.16, head).scale.z = 0.4;
  }
  put(new THREE.TorusGeometry(0.04, 0.008, 5, 10, Math.PI), lambert(0x9a3340), 0, -0.07, 0.185, head).rotation.z = Math.PI;
  const arm = (s) => {
    const a = new THREE.Group(); a.position.set(s * 0.27, 1.38, 0); body.add(a);
    put(new THREE.CapsuleGeometry(0.062, 0.42, 4, 8), top, 0, -0.26, 0, a);
    put(new THREE.SphereGeometry(0.07, 8, 6), skin, 0, -0.54, 0, a);
    return a;
  };
  const leg = (s) => {
    const thigh = new THREE.Group(); thigh.position.set(s * 0.1, 0.84, 0); body.add(thigh);
    put(new THREE.CapsuleGeometry(0.082, 0.26, 4, 8), girl ? skin : bottom, 0, -0.2, 0, thigh);
    const shin = new THREE.Group(); shin.position.y = -0.41; thigh.add(shin);
    put(new THREE.CapsuleGeometry(0.072, 0.26, 4, 8), girl ? skin : bottom, 0, -0.19, 0, shin);
    put(new THREE.BoxGeometry(0.13, 0.09, 0.26), shoe, 0, -0.4, 0.05, shin);
    return { thigh, shin };
  };
  const armL = arm(-1), armR = arm(1), legL = leg(-1), legR = leg(1);
  const ring = new THREE.Group(); ring.position.set(0, -0.62, 0.02); armR.add(ring);
  put(new THREE.BoxGeometry(0.1, 0.07, 0.1), lambert(0x7a1230), 0, 0, 0, ring);
  put(new THREE.OctahedronGeometry(0.035), glowMat(0xffffff), 0, 0.06, 0, ring);
  ring.visible = false;
  scene.add(g);
  return { g, body, head, armL, armR, legL, legR, ring, tag: null, x: 0, z: 0, ry: Math.PI, mv: false, walk: 0, phase: 0, pose: 'free', side: 0 };
}
function setName(av, name) { if (av.tag) { av.g.remove(av.tag); av.tag.material.map.dispose(); } av.tag = nameTag(name || '…'); av.g.add(av.tag); }

const avatars = { user: makeAvatar('girl'), admin: makeAvatar('boy') };
const me = avatars[role], them = avatars[other];
Object.assign(avatars.user, { x: -1, z: 40 });
Object.assign(avatars.admin, { x: 1.3, z: 42 });
them.g.visible = false;

// Pose one avatar for this frame.
function animate(av, dt, t) {
  av.walk = lerp(av.walk, av.mv ? 1 : 0, 1 - Math.exp(-dt * 10));
  av.phase += dt * 9.5 * av.walk;
  const sw = Math.sin(av.phase) * 0.75 * av.walk, breathe = Math.sin(t * 1.8) * 0.01;
  let y = 0, lean = 0;
  const L = { tl: sw, sl: Math.max(0, -sw) * 1.1, tr: -sw, sr: Math.max(0, sw) * 1.1, alx: -sw * 0.8, arx: sw * 0.8, alz: 0.06, arz: -0.06 };
  if (av.side) { const k = av.side > 0 ? 'ar' : 'al'; L[k + 'x'] = 0; L[k + 'z'] = av.side * 0.62; }      // hand reaching for the other's
  if (av.pose === 'sit') { y = -0.36; L.tl = L.tr = -1.5; L.sl = L.sr = 1.5; L.alx = -0.5; L.arx = av.eating ? -1.75 + Math.sin(t * 2.6) * 0.5 : -0.5; }
  if (av.pose === 'kneel') { y = -0.4; L.tl = 0.15; L.sl = 1.5; L.tr = -1.45; L.sr = 1.45; L.arx = -1.25; L.arz = 0; L.alx = 0.1; lean = 0.08; }
  if (av.pose === 'hug') { L.alx = L.arx = -1.3; L.alz = 0.55; L.arz = -0.55; lean = 0.1; L.tl = L.tr = 0; L.sl = L.sr = 0; }
  const k = 1 - Math.exp(-dt * 12);
  av.legL.thigh.rotation.x = lerp(av.legL.thigh.rotation.x, L.tl, k); av.legL.shin.rotation.x = lerp(av.legL.shin.rotation.x, L.sl, k);
  av.legR.thigh.rotation.x = lerp(av.legR.thigh.rotation.x, L.tr, k); av.legR.shin.rotation.x = lerp(av.legR.shin.rotation.x, L.sr, k);
  av.armL.rotation.x = lerp(av.armL.rotation.x, L.alx, k); av.armL.rotation.z = lerp(av.armL.rotation.z, L.alz, k);
  av.armR.rotation.x = lerp(av.armR.rotation.x, L.arx, k); av.armR.rotation.z = lerp(av.armR.rotation.z, L.arz, k);
  av.body.position.y = lerp(av.body.position.y, y + breathe + Math.abs(Math.sin(av.phase)) * 0.03 * av.walk, k);
  av.body.rotation.x = lerp(av.body.rotation.x, lean, k);
  av.ring.visible = av.pose === 'kneel';
  av.g.position.set(av.x, 0, av.z);
  av.g.rotation.y = av.ry;
}

/* ---------- hearts and fireworks ---------- */

const heartTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'); g.fillStyle = '#ff5c9a';
  g.beginPath(); g.moveTo(32, 54); g.bezierCurveTo(-6, 26, 14, 2, 32, 20); g.bezierCurveTo(50, 2, 70, 26, 32, 54); g.fill();
  return new THREE.CanvasTexture(c);
})();
const hearts = [];
for (let i = 0; i < 26; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: heartTex, transparent: true, depthWrite: false })); s.visible = false; scene.add(s); hearts.push({ s, life: 1 }); }
function heartAt(x, y, z) {
  const h = hearts.find((q) => q.life >= 1); if (!h) return;
  h.life = 0; h.x = x + (rnd() - 0.5) * 0.5; h.y = y; h.z = z + (rnd() - 0.5) * 0.5; h.size = 0.16 + rnd() * 0.16; h.s.visible = true;
}
const FW = 5, FWN = 90, fwPos = new Float32Array(FW * FWN * 3), fwCol = new Float32Array(FW * FWN * 3), bursts = [];
const fwGeo = new THREE.BufferGeometry();
fwGeo.setAttribute('position', new THREE.BufferAttribute(fwPos, 3)); fwGeo.setAttribute('color', new THREE.BufferAttribute(fwCol, 3));
const dotTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const g = c.getContext('2d'), r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  r.addColorStop(0, '#fff'); r.addColorStop(0.4, 'rgba(255,255,255,.7)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
})();
const fireworks = new THREE.Points(fwGeo, new THREE.PointsMaterial({ size: 1.3, map: dotTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
fireworks.frustumCulled = false; scene.add(fireworks);
for (let b = 0; b < FW; b++) bursts.push({ life: 9, dirs: Array.from({ length: FWN }, () => { const a = rnd() * TAU, e = Math.acos(rnd() * 2 - 1), v = 9 + rnd() * 9; return [Math.sin(e) * Math.cos(a) * v, Math.cos(e) * v, Math.sin(e) * Math.sin(a) * v]; }) });
let celebrate = 0;

/* ---------- shared facts from the server ---------- */

let state = { online: {}, seated: {}, holding: false, handAsk: false, proposal: 'none', userName: '', adminName: '' };
const remote = { x: them.x, z: them.z, ry: Math.PI, mv: false, lead: false, at: 0 };
let hugUntil = 0, toastTimer = 0, joined = false;

function toast(text, ms) { $('toast').textContent = text; $('toast').classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('on'), ms || 3200); }
function act(type, extra) {
  return fetch('/api/paris/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ role, type }, extra)) }).catch(() => {});
}
function ask(text, yes, no, onAnswer) {
  $('promptText').textContent = text; $('promptYes').textContent = yes; $('promptNo').textContent = no;
  $('prompt').hidden = false; $('promptYes').focus();
  $('promptYes').onclick = () => { $('prompt').hidden = true; onAnswer(true); };
  $('promptNo').onclick = () => { $('prompt').hidden = true; onAnswer(false); };
}

function applyState(next) {
  const prev = state; state = next;
  if (next.userName !== prev.userName || !avatars.user.tag) setName(avatars.user, next.userName || 'You');
  if (next.adminName !== prev.adminName || !avatars.admin.tag) setName(avatars.admin, next.adminName);
  const here = Boolean(next.online[other]);
  if (here && !prev.online[other]) {
    if (next.pos && next.pos[other]) Object.assign(remote, next.pos[other]); else Object.assign(remote, { x: them.x, z: them.z });
    them.x = remote.x; them.z = remote.z;
    if (joined) toast((role === 'user' ? next.adminName : next.userName) + ' is here ❤');
  }
  if (!here && prev.online[other] && joined) toast((role === 'user' ? next.adminName : next.userName) + ' has left');
  them.g.visible = here;
  $('status').textContent = here ? 'In Paris with ' + (role === 'user' ? next.adminName : next.userName) + ' ❤'
    : role === 'user' ? 'Look around — ' + next.adminName + ' is on the way…' : (next.userName ? next.userName + ' is not in Paris right now' : 'Nobody has chosen Paris yet');

  if (role === 'user' && next.handAsk && !prev.handAsk) ask(next.adminName + ' would like to hold your hand', 'Yes ❤', 'Not now', (yes) => act('answerHand', { yes }));
  if (!next.handAsk && prev.handAsk && role === 'user') $('prompt').hidden = true;
  if (next.holding && !prev.holding) toast(role === 'user' ? 'Holding hands ❤ — ' + next.adminName + ' leads the way' : 'Holding hands ❤ — you lead the way', 4500);
  if (!next.holding && prev.holding) toast('Hands let go');

  for (const r of ['user', 'admin']) {
    const av = avatars[r], sit = Boolean(next.seated[r]);
    if (sit && av.pose !== 'sit') { av.pose = 'sit'; Object.assign(av, SEAT[r]); av.mv = false; }
    if (!sit && av.pose === 'sit') { av.pose = 'free'; av.x -= 1.1; }
  }
  const dining = Boolean(next.seated.user && next.seated.admin);
  food.visible = dining; avatars.user.eating = avatars.admin.eating = dining;
  if (dining && !(prev.seated.user && prev.seated.admin)) toast('Dinner for two ❤');

  if (next.proposal !== prev.proposal) {
    const a = avatars.admin, u = avatars.user;
    if (next.proposal === 'asked') {
      a.ry = Math.atan2(u.x - a.x, u.z - a.z); u.ry = a.ry + Math.PI; a.pose = 'kneel'; a.mv = u.mv = false;
      $('bubble').textContent = content.proposeLine || 'Will you be my partner?'; $('bubble').hidden = false;
      if (role === 'user') ask(content.proposeLine || 'Will you be my partner?', 'Yes ❤', 'Not yet', (yes) => act('answerPropose', { yes }));
    } else {
      $('bubble').hidden = true; $('prompt').hidden = true;
      if (a.pose === 'kneel') a.pose = 'free';
      if (next.proposal === 'yes') {
        const dx = u.x - a.x, dz = u.z - a.z, d = Math.hypot(dx, dz) || 1, mx = (a.x + u.x) / 2, mz = (a.z + u.z) / 2;
        a.x = mx - (dx / d) * 0.23; a.z = mz - (dz / d) * 0.23; u.x = mx + (dx / d) * 0.23; u.z = mz + (dz / d) * 0.23;
        a.ry = Math.atan2(dx, dz); u.ry = a.ry + Math.PI; a.pose = u.pose = 'hug';
        hugUntil = performance.now() + 14000; celebrate = 1;
        $('banner').textContent = role === 'admin' ? (content.yesLine || 'Yes ❤') : 'Yes ❤'; $('banner').classList.add('on');
        setTimeout(() => $('banner').classList.remove('on'), 9000);
      }
    }
  }
  refreshButtons();
}

function nearCafe() { return Math.hypot(me.x - TABLE.x, me.z - TABLE.z) < 5; }
function refreshButtons() {
  const both = Boolean(state.online.user && state.online.admin), busy = state.proposal === 'asked' || performance.now() < hugUntil, seated = Boolean(state.seated[role]);
  $('btnHand').hidden = !(role === 'admin' && both && !state.holding && !state.handAsk && !busy && !seated);
  $('btnLetGo').hidden = !(state.holding && !busy);
  $('btnSit').hidden = !(nearCafe() && !seated && !busy);
  $('btnStand').hidden = !(seated && !busy);
  $('btnPropose').hidden = !(role === 'admin' && both && !busy);
}
$('btnHand').addEventListener('click', () => { act('askHand'); toast('Asked — waiting for an answer…'); });
$('btnLetGo').addEventListener('click', () => act('letGo'));
$('btnSit').addEventListener('click', () => act('sit'));
$('btnStand').addEventListener('click', () => act('stand'));
$('btnPropose').addEventListener('click', () => act('propose'));
$('leave').addEventListener('click', () => { location.href = role === 'admin' ? '/admin' : '/'; });

/* ---------- controls ---------- */

const input = { x: 0, y: 0 }, keys = new Set();
const cam = { yaw: 0, pitch: 0.22, dist: 6.5 };
{
  const stick = $('stick'), knob = $('knob');
  let id = null;
  const set = (e) => {
    const r = stick.getBoundingClientRect(), dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    const d = Math.hypot(dx, dy), m = r.width / 2 - 14, k = d > m ? m / d : 1;
    knob.style.transform = 'translate(' + dx * k + 'px,' + dy * k + 'px)';
    input.x = (dx * k) / m; input.y = -(dy * k) / m;
  };
  stick.addEventListener('pointerdown', (e) => { id = e.pointerId; stick.setPointerCapture(id); set(e); });
  stick.addEventListener('pointermove', (e) => { if (e.pointerId === id) set(e); });
  const end = (e) => { if (e.pointerId === id) { id = null; input.x = input.y = 0; knob.style.transform = ''; } };
  stick.addEventListener('pointerup', end); stick.addEventListener('pointercancel', end);

  const pts = new Map(); let pinch = 0;
  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); pinch = 0; });
  canvas.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId); if (!p) return;
    if (pts.size === 1) { cam.yaw -= (e.clientX - p.x) * 0.006; cam.pitch = clamp(cam.pitch + (e.clientY - p.y) * 0.005, -0.32, 1.25); }
    p.x = e.clientX; p.y = e.clientY;
    if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) cam.dist = clamp(cam.dist * (pinch / d), 2.6, 18); pinch = d; }
  });
  const up = (e) => { pts.delete(e.pointerId); pinch = 0; };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); cam.dist = clamp(cam.dist * Math.exp(e.deltaY * 0.0012), 2.6, 18); }, { passive: false });
  addEventListener('keydown', (e) => keys.add(e.key.toLowerCase()));
  addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  addEventListener('blur', () => keys.clear());
  setTimeout(() => document.querySelectorAll('.help').forEach((h) => { h.style.opacity = '0'; }), 9000);
}

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(pixelRatio); renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.fov = w < h ? 66 : 56; camera.updateProjectionMatrix();
  sparkle.material.uniforms.uPx.value = 3 * pixelRatio;
}
addEventListener('resize', resize);

/* ---------- pictures ---------- */

$('btnPhoto').addEventListener('click', async () => {
  renderer.render(scene, camera);
  const shot = document.createElement('canvas'); shot.width = canvas.width; shot.height = canvas.height;
  const g = shot.getContext('2d');
  g.drawImage(canvas, 0, 0);
  const s = shot.width / 1080, names = [state.userName, state.online.admin || role === 'admin' ? state.adminName : ''].filter(Boolean).join(' & ');
  g.textAlign = 'center'; g.fillStyle = '#fff'; g.shadowColor = '#000'; g.shadowBlur = 12 * s;
  g.font = Math.round(64 * s) + 'px "Great Vibes", "Segoe Script", cursive';
  g.fillText('Paris · ' + names, shot.width / 2, shot.height - 46 * s);
  const blob = await new Promise((res) => shot.toBlob(res, 'image/jpeg', 0.92));
  if (!blob) return;
  const file = new File([blob], 'paris.jpg', { type: 'image/jpeg' });
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file] }); return; } } catch { return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'paris.jpg';
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast('Picture saved');
});

/* ---------- the loop ---------- */

let cine = null;
let last = performance.now(), sentAt = 0, sentKey = '', sending = false, slow = 0, frames = 0, heartClock = 0;
const v3 = new THREE.Vector3();
function tick(now) {
  const dt = Math.min((now - last) / 1000, 0.05), t = now / 1000; last = now;
  const busy = state.proposal === 'asked' || now < hugUntil;
  if (now >= hugUntil && me.pose === 'hug') { avatars.user.pose = avatars.admin.pose = 'free'; refreshButtons(); }

  // my own steps
  let ix = input.x, iy = input.y;
  if (keys.has('arrowleft') || keys.has('a')) ix -= 1;
  if (keys.has('arrowright') || keys.has('d')) ix += 1;
  if (keys.has('arrowup') || keys.has('w')) iy += 1;
  if (keys.has('arrowdown') || keys.has('s')) iy -= 1;
  const mag = Math.min(1, Math.hypot(ix, iy)), walking = mag > 0.12 && !busy && me.pose === 'free';
  // Hand in hand, he leads and she walks at his side; once hands are let go, each walks freely again.
  const follower = state.holding && state.online[other] && role === 'user';
  if (follower) {
    const s = role === 'user' ? -1 : 1, tx = them.x + Math.cos(them.ry) * 0.62 * s, tz = them.z - Math.sin(them.ry) * 0.62 * s;
    const k = 1 - Math.exp(-dt * 9);
    me.x = lerp(me.x, tx, k); me.z = lerp(me.z, tz, k); me.ry = turn(me.ry, them.ry, k); me.mv = them.mv || Math.hypot(tx - me.x, tz - me.z) > 0.25;
  } else if (walking) {
    const fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw), rx = Math.cos(cam.yaw), rz = -Math.sin(cam.yaw);
    const vx = (fx * iy + rx * ix), vz = (fz * iy + rz * ix), speed = 3.4 * mag / (Math.hypot(vx, vz) || 1);
    me.x += vx * speed * dt; me.z += vz * speed * dt;
    me.ry = turn(me.ry, Math.atan2(vx, vz), 1 - Math.exp(-dt * 12)); me.mv = true;
    for (const c of solid) { const dx = me.x - c.x, dz = me.z - c.z, d = Math.hypot(dx, dz), min = c.r + 0.3; if (d < min && d > 0) { me.x = c.x + (dx / d) * min; me.z = c.z + (dz / d) * min; } }
    const far = Math.hypot(me.x, me.z); if (far > 95) { me.x *= 95 / far; me.z *= 95 / far; }
  } else if (me.pose === 'free' || busy) me.mv = false;

  // the other one, eased toward where their phone last said they were
  if (them.pose === 'free' && !busy) {
    const k = 1 - Math.exp(-dt * 10);
    them.x = lerp(them.x, remote.x, k); them.z = lerp(them.z, remote.z, k); them.ry = turn(them.ry, remote.ry, k); them.mv = remote.mv;
  }
  const holding = state.holding && state.online[other];
  avatars.admin.side = holding ? -1 : 0; avatars.user.side = holding ? 1 : 0;
  avatars.admin.tag.position.x = holding ? 0.45 : 0; avatars.user.tag.position.x = holding ? -0.45 : 0;   // keep the two names apart
  avatars.admin.tag.position.y = avatars.admin.pose === 'hug' ? 2.55 : 2.12;
  animate(avatars.user, dt, t); animate(avatars.admin, dt, t);

  // hearts whenever they are close in any way; fireworks after a yes
  heartClock += dt;
  const loving = holding || (state.seated.user && state.seated.admin) || now < hugUntil;
  if (loving && heartClock > (now < hugUntil ? 0.18 : 0.9)) { heartClock = 0; heartAt((avatars.user.x + avatars.admin.x) / 2, 1.9, (avatars.user.z + avatars.admin.z) / 2); }
  for (const h of hearts) { if (h.life >= 1) continue; h.life += dt / 2.6; h.y += dt * 0.7; h.s.position.set(h.x + Math.sin(t * 2 + h.y * 3) * 0.12, h.y, h.z); h.s.scale.setScalar(h.size * (0.6 + h.life)); h.s.material.opacity = Math.sin(Math.min(1, h.life) * Math.PI); if (h.life >= 1) h.s.visible = false; }
  celebrate = Math.max(0, celebrate - dt / 40);
  sparkle.material.uniforms.uT.value = t; sparkle.material.uniforms.uPower.value = 0.35 + celebrate * 2.2;
  bursts.forEach((b, i) => {
    b.life += dt;
    if (b.life > 2.6 && celebrate > 0.55 && rnd() < 0.03) { b.life = 0; b.x = (rnd() - 0.5) * 110; b.y = 30 + rnd() * 38; b.z = (rnd() - 0.5) * 110; b.c = new THREE.Color().setHSL(rnd(), 0.9, 0.65); }
    const k = Math.max(0, 1 - b.life / 2.4), e = 1 - Math.exp(-b.life * 2.2);
    for (let j = 0; j < FWN; j++) {
      const o = (i * FWN + j) * 3, d = b.dirs[j];
      fwPos[o] = (b.x || 0) + d[0] * e; fwPos[o + 1] = (b.life > 2.4 ? -999 : (b.y || 0) + d[1] * e - b.life * b.life * 1.6); fwPos[o + 2] = (b.z || 0) + d[2] * e;
      const c = b.c || { r: 0, g: 0, b: 0 }; fwCol[o] = c.r * k; fwCol[o + 1] = c.g * k; fwCol[o + 2] = c.b * k;
    }
  });
  fwGeo.attributes.position.needsUpdate = fwGeo.attributes.color.needsUpdate = true;

  // camera: behind my shoulder; for the big moments it steps to the side so both of them are in the picture
  const together = state.online[other] && (busy || (state.seated.user && state.seated.admin));
  if (together && !cine) {
    cine = { yaw: cam.yaw, pitch: cam.pitch, dist: cam.dist };
    cam.yaw = Math.atan2(avatars.user.x - avatars.admin.x, avatars.user.z - avatars.admin.z) + Math.PI / 2 * (role === 'user' ? 1 : -1);
    cam.pitch = 0.16; cam.dist = 4.4;
  } else if (!together && cine) { Object.assign(cam, cine); cine = null; }
  const cy = Math.cos(cam.pitch), tx = together ? (avatars.user.x + avatars.admin.x) / 2 : me.x, ty = (together ? 1.2 : 1.45) + me.body.position.y, tz = together ? (avatars.user.z + avatars.admin.z) / 2 : me.z;
  camera.position.set(tx + Math.sin(cam.yaw) * cy * cam.dist, Math.max(0.35, ty + Math.sin(cam.pitch) * cam.dist), tz + Math.cos(cam.yaw) * cy * cam.dist);
  camera.lookAt(tx, ty + (cam.pitch < 0 ? -cam.pitch * 6 : 0), tz);
  renderer.render(scene, camera);

  if (!$('bubble').hidden) {
    v3.set(avatars.admin.x, 2.0, avatars.admin.z).project(camera);
    $('bubble').style.transform = 'translate(' + ((v3.x * 0.5 + 0.5) * innerWidth) + 'px,' + ((-v3.y * 0.5 + 0.5) * innerHeight - 14) + 'px) translate(-50%,-100%)';
    $('bubble').style.visibility = v3.z < 1 ? 'visible' : 'hidden';
  }

  // tell the other phone where I am, a few times a second
  if (joined && now - sentAt > 110 && !sending) {
    const lead = state.holding && !follower, key = me.x.toFixed(2) + me.z.toFixed(2) + me.ry.toFixed(2) + me.mv + lead;
    if (key !== sentKey || now - sentAt > 1500) {
      sentKey = key; sentAt = now; sending = true;
      fetch('/api/paris/move', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role, x: me.x, z: me.z, ry: me.ry, mv: me.mv, lead }) })
        .catch(() => {}).finally(() => { sending = false; });
    }
  }
  if (frames % 20 === 0) refreshButtons();

  // slow phone: give up sharpness once, keep smoothness
  frames++;
  if (frames > 30 && frames <= 150) { slow += dt; if (frames === 150 && slow / 120 > 0.03 && pixelRatio > 1) { pixelRatio = 1; resize(); } }
  requestAnimationFrame(tick);
}

/* ---------- arrive ---------- */

if (role === 'admin') {
  const who = await fetch('/api/admin/state').then((r) => r.json()).catch(() => ({}));
  if (!who.loggedIn) { gate('Log in to the admin panel first.', '/admin', 'Open the admin panel'); throw new Error('not logged in'); }
}
setName(avatars.user, 'You'); setName(avatars.admin, content.boyName || 'Me');
me.ry = Math.PI; cam.yaw = 0;
resize();
requestAnimationFrame(tick);

const stream = new EventSource('/api/paris/events?role=' + role);
stream.addEventListener('state', (e) => {
  applyState(JSON.parse(e.data));
  if (!joined) { joined = true; $('gate').classList.add('gone'); }
});
stream.addEventListener('pos', (e) => { const p = JSON.parse(e.data); if (p.role === other) Object.assign(remote, p, { at: performance.now() }); });
stream.addEventListener('note', (e) => {
  const n = JSON.parse(e.data);
  if (n.kind === 'hand' && !n.yes) toast('Not now — you can ask again later');
  if (n.kind === 'propose' && !n.yes) toast('Not yet — you can ask again');
});
stream.onerror = () => {
  if (!joined) { stream.close(); gate(role === 'admin' ? 'Could not enter Paris.' : 'This door to Paris is closed.', role === 'admin' ? '/admin' : '/', role === 'admin' ? 'Back to the admin panel' : 'Start again from the garden'); }
  else $('status').textContent = 'Connection lost — trying again…';
};
