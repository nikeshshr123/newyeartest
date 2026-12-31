/* The show: fly through the 3D field (field3d.js), then petals rise and form the portrait.
 * This file runs the timeline, the portrait/petal/butterfly layer drawn over the 3D scene, and the letter. */

const $ = (id) => document.getElementById(id);
const fx = $('fx');
const ctx = fx.getContext('2d');
const params = new URLSearchParams(location.search);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- content ---------- */

let content = {};
try { content = await (await fetch('/api/content', { cache: 'no-store' })).json(); } catch { /* keep defaults */ }
const theme = window.THEMES[content.theme] || window.THEMES.twilight;

document.title = content.pageTitle || 'For you';
document.documentElement.style.setProperty('--accent', theme.accent);
document.documentElement.style.setProperty('--card', theme.card);
$('headline').textContent = content.headline || '';
$('subtitle').textContent = content.subtitle || '';
$('replay').textContent = content.replayLabel || 'Replay';
$('readLetter').textContent = content.letterLabel || 'Read letter';
$('secretTitle').textContent = content.secretTitle || '';
$('secretLabel').textContent = content.secretLabel || '';
$('secretHint').textContent = content.secretHint || '';
$('openLetter').textContent = content.openLabel || 'Open letter';
$('code').maxLength = content.codeLength || 8;
$('letterNext').textContent = content.nextLabel || 'Next';
$('askTitle').textContent = content.askTitle || '';
$('askNote').textContent = content.askNote || '';
$('lovedName').placeholder = content.askPlaceholder || '';
$('askButton').textContent = content.askButton || 'Next';
$('flowerIntro').textContent = content.flowerIntro || '';
$('phraseLabel').textContent = content.flowerPhrase || 'I love you';

/* ---------- helpers ---------- */

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const easeOutBack = (t) => { const c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
function seeded(seed) {
  return function () {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = seeded(2027);
const hexToRgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const petalColors = theme.flowers.map((f) => hexToRgb(f.a));

/* ---------- the 3D field ---------- */

let field = null;
try {
  const { createField } = await import('./field3d.js');
  field = createField($('scene'), theme);
} catch (err) {
  // No WebGL on this device: keep the sky as a plain gradient so the rest still works.
  console.warn('3D scene unavailable:', err);
  $('scene').style.background = 'linear-gradient(' + theme.sky.join(',') + ' 60%, ' + theme.ground[0] + ' 62%, ' + theme.ground[1] + ')';
}

// Simple painted flower, only used for the wreath when the 3D field could not start.
function paintedSprite(f) {
  const S = 128, R = S / 2 - 4, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.translate(S / 2, S / 2);
  for (let i = 0; i < 12; i++) {
    g.rotate(TAU / 12);
    const grad = g.createLinearGradient(0, 0, 0, -R);
    grad.addColorStop(0.1, f.b); grad.addColorStop(1, f.a);
    g.fillStyle = grad;
    g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(R * 0.3, -R * 0.25, R * 0.3, -R * 0.9, 0, -R); g.bezierCurveTo(-R * 0.3, -R * 0.9, -R * 0.3, -R * 0.25, 0, 0); g.fill();
  }
  g.fillStyle = f.c; g.beginPath(); g.arc(0, 0, R * 0.2, 0, TAU); g.fill();
  return c;
}
const sprites = field ? field.sprites : theme.flowers.map(paintedSprite);

/* ---------- overlay state ---------- */

let W = 0, H = 0;
let butterflies = [], drifters = [], meteor = null, nextMeteor = 4;
let portrait = null, photo = null, photoImgs = [];
let fireworks = [], nextBurst = 0;

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  fx.width = Math.round(W * dpr); fx.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (field) { field.resize(W, H); field.setMoon(0.285, Math.min(W * 0.3, H * 0.165) * 1.4); }

  butterflies = [];
  for (let i = 0; i < 8; i++) {
    butterflies.push({
      x: rnd() * W, y: H * (0.1 + rnd() * 0.55), size: 7 + rnd() * 9, ph: rnd() * TAU,
      vx: (rnd() < 0.5 ? -1 : 1) * (16 + rnd() * 24), color: theme.butterflies[i % theme.butterflies.length]
    });
  }
  drifters = [];
  for (let i = 0; i < 16; i++) {
    const c = petalColors[i % petalColors.length];
    drifters.push({ x: rnd() * W, y: rnd() * H, size: 4 + rnd() * 7, ph: rnd() * TAU, speed: 30 + rnd() * 50, fall: 8 + rnd() * 22, color: 'rgb(' + c.join(',') + ')' });
  }
  buildPortrait();
}

/* ---------- portrait ---------- */

function buildPortrait() {
  const rx = Math.min(W * 0.3, H * 0.165), ry = rx * 1.22;
  const cx = W / 2, cy = H * 0.285;
  const r2 = seeded(77), dots = [];
  // Every petal starts in the field, gathers into a cloud in the sky, then takes its place.
  const petal = (extra) => {
    const pc = petalColors[(r2() * petalColors.length) | 0], ang = r2() * TAU, rad = Math.pow(r2(), 0.7);
    return Object.assign({
      sx: r2() * W, sy: H * (0.66 + r2() * 0.34),
      mx: W / 2 + Math.cos(ang) * rad * Math.min(W * 0.46, H * 0.5), my: H * 0.3 + Math.sin(ang) * rad * H * 0.24,
      delay: r2() * 0.9, swirl: (r2() - 0.5) * 1.6, size: 1.7 + r2() * 1.9, spin: r2() * TAU, spinV: (r2() - 0.5) * 9,
      pr: pc[0], pg: pc[1], pb: pc[2]
    }, extra);
  };
  let img = null, pw = 0, ph = 0;

  if (photo) {
    const focus = clamp((content.photoFocus == null ? 35 : content.photoFocus) / 100, 0, 1);
    // Photo, cropped to cover the oval and feathered at the edge.
    pw = Math.ceil(rx * 2); ph = Math.ceil(ry * 2);
    const scale = 2;
    img = document.createElement('canvas');
    img.width = pw * scale; img.height = ph * scale;
    const g = img.getContext('2d');
    const iw = photo.naturalWidth || 600, ih = photo.naturalHeight || 740;
    const cover = Math.max(img.width / iw, img.height / ih);
    const dw = iw * cover, dh = ih * cover;
    g.drawImage(photo, (img.width - dw) / 2, (img.height - dh) * focus, dw, dh);
    g.globalCompositeOperation = 'destination-in';
    g.save();
    g.translate(img.width / 2, img.height / 2);
    g.scale(1, ry / rx);
    const mask = g.createRadialGradient(0, 0, rx * scale * 0.7, 0, 0, rx * scale);
    mask.addColorStop(0, 'rgba(0,0,0,1)');
    mask.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = mask;
    g.fillRect(-img.width, -img.height * 2, img.width * 2, img.height * 4);
    g.restore();

    // Points sampled from the photo: each petal lands on one.
    const cols = W < 700 ? 52 : 64, rows = Math.round(cols * 1.22);
    const small = document.createElement('canvas');
    small.width = cols; small.height = rows;
    const sg = small.getContext('2d', { willReadFrequently: true });
    sg.drawImage(img, 0, 0, cols, rows);
    const px = sg.getImageData(0, 0, cols, rows).data;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const k = (j * cols + i) * 4;
        if (px[k + 3] < 60) continue;
        dots.push(petal({
          tx: cx - rx + ((i + 0.5 + (r2() - 0.5) * 0.6) / cols) * rx * 2,
          ty: cy - ry + ((j + 0.5 + (r2() - 0.5) * 0.6) / rows) * ry * 2,
          r: px[k], g: px[k + 1], b: px[k + 2], a: px[k + 3] / 255
        }));
      }
    }
  } else {
    // No picture yet: the petals gather into a slowly turning, beating heart instead.
    const want = W < 700 ? 2200 : 3000;
    let guard = 0;
    while (dots.length < want && guard++ < 400000) {
      const x = (r2() * 2 - 1) * 1.4, y = (r2() * 2 - 1) * 0.8, z = r2() * 2.6 - 1.2;
      const q = x * x + 2.25 * y * y + z * z - 1, f = q * q * q - x * x * z * z * z - 0.1125 * y * y * z * z * z;
      if (f < 0 && (f > -0.13 || r2() < 0.03)) dots.push(petal({ hx: x, hy: y, hz: z, tx: cx, ty: cy, r: 255, g: 60, b: 110, a: 1 }));
    }
  }

  // Ring of small flowers around the oval.
  const wreath = [], n = 96;
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * TAU + (r2() - 0.5) * 0.08, off = 0.93 + r2() * 0.17;
    wreath.push({
      x: cx + Math.cos(ang) * rx * off, y: cy + Math.sin(ang) * ry * off,
      size: rx * (0.06 + r2() * 0.09), s: (r2() * sprites.length) | 0, rot: r2() * TAU, delay: r2() * 1.4, ph: r2() * TAU
    });
  }
  portrait = { cx, cy, rx, ry, image: img, pw, ph, dots, wreath, heart: !photo };
}

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}
async function loadPhotos() {
  const list = Array.isArray(content.photos) ? content.photos : [];
  photoImgs = (await Promise.all(list.map((p) => loadImage('/photo/' + p.id)))).filter(Boolean);
  photo = photoImgs[0] || null;
}

/* ---------- timeline (seconds) ---------- */

const T_SLOW = [6.5, 10], T_RISE = [7.5, 10.8], T_BURST = 9.4, T_GATHER = 11.4, T_FORMED = 14.4,
      T_PHOTO = [13.6, 15.6], T_WREATH = 13.8, T_TEXT = 15.6, T_END = 19;
const SPEED = 4.4; // metres per second along the path
let clock = 0, wall = 0, travel = 0, last = 0, shown = false, started = false;

function start(at) {
  clock = at; shown = false; fireworks = []; nextBurst = 0;
  travel = at * 1.7; // any value works: the field repeats
  document.body.classList.remove('show');
}

/* ---------- drawing over the 3D scene ---------- */

function drawDrifters(t, dt, wind) {
  for (const d of drifters) {
    d.x += d.speed * dt * (0.6 + wind * 0.5);
    d.y += d.fall * dt + Math.sin(t * 1.3 + d.ph) * 0.4;
    if (d.x > W + 20) { d.x = -20; d.y = rnd() * H * 0.9; }
    if (d.y > H + 20) d.y = -20;
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(t * 1.4 + d.ph);
    ctx.scale(1, 0.35 + 0.65 * Math.abs(Math.sin(t * 2.1 + d.ph)));
    ctx.globalAlpha = 0.8;
    ctx.fillStyle = d.color;
    ctx.beginPath();
    ctx.ellipse(0, 0, d.size, d.size * 0.6, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

// Fireworks either side of the moon when the headline appears.
function drawFireworks(t, dt) {
  if (t > T_TEXT - 0.5 && t < T_TEXT + 7.5 && t > nextBurst) {
    nextBurst = t + 0.35 + rnd() * 0.45;
    const left = rnd() < 0.5, x = W * (left ? 0.06 + rnd() * 0.24 : 0.7 + rnd() * 0.24), y = H * (0.07 + rnd() * 0.36);
    const colors = [theme.accent, '#ffd98a', '#ff7fb0', '#ffffff', theme.butterflies[0]];
    const color = colors[(rnd() * colors.length) | 0], power = (0.5 + rnd() * 0.6) * Math.min(W, H) * 0.3;
    for (let i = 0; i < 70; i++) {
      const a = rnd() * TAU, v = power * (0.35 + rnd() * 0.65);
      fireworks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: 1.2 + rnd() * 0.9, color });
    }
  }
  if (!fireworks.length) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  for (let i = fireworks.length - 1; i >= 0; i--) {
    const f = fireworks[i];
    f.life += dt;
    if (f.life > f.max) { fireworks.splice(i, 1); continue; }
    f.vx *= 1 - 1.6 * dt; f.vy = f.vy * (1 - 1.6 * dt) + 70 * dt;
    f.x += f.vx * dt; f.y += f.vy * dt;
    const k = 1 - f.life / f.max;
    ctx.globalAlpha = k * k;
    ctx.strokeStyle = f.color; ctx.lineWidth = 1 + k * 1.4;
    ctx.beginPath(); ctx.moveTo(f.x - f.vx * 0.06, f.y - f.vy * 0.06); ctx.lineTo(f.x, f.y); ctx.stroke();
  }
  ctx.restore();
}

// Now and then a shooting star crosses the sky.
function drawMeteor(t, dt) {
  if (!meteor && t > nextMeteor) {
    const fromLeft = rnd() < 0.5;
    meteor = { x: fromLeft ? W * (0.05 + rnd() * 0.3) : W * (0.65 + rnd() * 0.3), y: H * (0.03 + rnd() * 0.16), vx: (fromLeft ? 1 : -1) * (W * 0.55 + 260), vy: H * 0.2 + 80, life: 0 };
    nextMeteor = t + 5 + rnd() * 6;
  }
  if (!meteor) return;
  meteor.life += dt; meteor.x += meteor.vx * dt; meteor.y += meteor.vy * dt;
  const a = Math.sin(clamp(meteor.life / 0.9, 0, 1) * Math.PI);
  const len = 0.16, tx = meteor.x - meteor.vx * len, ty = meteor.y - meteor.vy * len;
  const grad = ctx.createLinearGradient(meteor.x, meteor.y, tx, ty);
  grad.addColorStop(0, 'rgba(255,255,255,' + a + ')'); grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.strokeStyle = grad; ctx.lineWidth = 2; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(meteor.x, meteor.y); ctx.lineTo(tx, ty); ctx.stroke();
  if (meteor.life > 0.9) meteor = null;
}

function drawButterflies(t, dt) {
  for (const b of butterflies) {
    b.x += b.vx * dt;
    if (b.x < -30) b.x = W + 30;
    if (b.x > W + 30) b.x = -30;
    const y = b.y + Math.sin(t * 0.9 + b.ph) * 26 + Math.sin(t * 2.3 + b.ph) * 6;
    const flap = Math.abs(Math.sin(t * 9 + b.ph)) * 0.85 + 0.15;
    ctx.save();
    ctx.translate(b.x, y);
    ctx.rotate(Math.sin(t * 0.9 + b.ph) * 0.3 + (b.vx > 0 ? 0.3 : -0.3));
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.scale(side * flap, 1);
      const grad = ctx.createRadialGradient(b.size * 0.2, 0, 0, b.size * 0.5, 0, b.size * 1.1);
      grad.addColorStop(0, '#ffffff'); grad.addColorStop(0.35, b.color); grad.addColorStop(1, 'rgba(20,10,40,.9)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(b.size * 0.55, -b.size * 0.35, b.size * 0.62, b.size * 0.5, -0.5, 0, TAU);
      ctx.ellipse(b.size * 0.42, b.size * 0.38, b.size * 0.42, b.size * 0.36, 0.5, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = 'rgba(20,10,30,.95)';
    ctx.fillRect(-0.9, -b.size * 0.5, 1.8, b.size);
    ctx.restore();
  }
}

function drawPortrait(t) {
  if (!portrait || t < T_BURST) return;
  const p = portrait;
  const photoAlpha = p.heart ? 0 : smooth(T_PHOTO[0], T_PHOTO[1], t);

  if (p.heart) {
    // a turning, beating heart of petals in front of the moon
    const formed = smooth(T_GATHER, T_FORMED, t);
    const beat = 1 + 0.075 * Math.pow(Math.max(0, Math.sin(wall * 2.5)), 8) + 0.045 * Math.pow(Math.max(0, Math.sin(wall * 2.5 - 0.55)), 8);
    const rot = Math.sin(wall * 0.7) * 0.75, co = Math.cos(rot), si = Math.sin(rot), R = p.rx * 0.72 * beat;
    const shade = ctx.createRadialGradient(p.cx, p.cy, 0, p.cx, p.cy, p.rx * 1.25);
    shade.addColorStop(0, 'rgba(110,0,45,' + (0.55 * formed) + ')'); shade.addColorStop(1, 'rgba(110,0,45,0)');
    ctx.fillStyle = shade; ctx.fillRect(p.cx - p.rx * 1.3, p.cy - p.rx * 1.3, p.rx * 2.6, p.rx * 2.6);
    for (const d of p.dots) {
      const X = d.hx * co + d.hy * si, depth = -d.hx * si + d.hy * co, persp = 1 + depth * 0.14;
      d.tx = p.cx + X * R * persp; d.ty = p.cy - (d.hz - 0.12) * R * persp;
      const light = clamp(0.5 + depth * 0.62 + X * 0.18 + d.hz * 0.12, 0, 1);
      const glint = (d.spin * 3.1 + wall * 0.9) % 1 < 0.035 ? 1 : 0;
      d.r = glint ? 255 : lerp(150, 255, light); d.g = glint ? 240 : lerp(0, 120, light * light); d.b = glint ? 245 : lerp(40, 160, light);
      d.a = lerp(0.75, 1, light); d.front = depth;
    }
  }

  if (photoAlpha > 0) {
    ctx.save();
    ctx.translate(p.cx, p.cy);
    ctx.scale(1, p.ry / p.rx);
    const halo = ctx.createRadialGradient(0, 0, p.rx * 0.6, 0, 0, p.rx * 1.5);
    halo.addColorStop(0, theme.glow);
    halo.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.globalAlpha = photoAlpha * 0.45;
    ctx.fillStyle = halo;
    ctx.fillRect(-p.rx * 1.6, -p.rx * 1.6, p.rx * 3.2, p.rx * 3.2);
    ctx.restore();
    ctx.globalAlpha = photoAlpha;
    ctx.drawImage(p.image, p.cx - p.rx, p.cy - p.ry, p.pw, p.ph);
    ctx.globalAlpha = 1;
  }

  // Petals: out of the field -> a swirling cloud -> their place in the picture
  const dotAlpha = p.heart ? 1 : 1 - smooth(T_PHOTO[0] + 0.4, T_PHOTO[1] + 0.6, t);
  if (dotAlpha > 0.01) {
    for (let pass = 0; pass < (p.heart ? 2 : 1); pass++) for (const d of p.dots) {
      if (p.heart && (d.front >= 0) !== (pass === 1)) continue;   // far side first, near side on top
      const a = smooth(T_BURST + d.delay, T_GATHER + d.delay * 0.6, t);
      if (a <= 0) continue;
      const b = smooth(T_GATHER + d.delay * 0.6, T_FORMED - 0.9 + d.delay, t);
      const wob = (1 - b) * 26;
      const mx = d.mx + Math.sin(t * 1.1 + d.delay * 9) * wob + Math.sin(a * Math.PI) * d.swirl * 60;
      const my = d.my + Math.cos(t * 0.9 + d.delay * 7) * wob;
      const x = lerp(lerp(d.sx, mx, a), d.tx, b), y = lerp(lerp(d.sy, my, a), d.ty, b);
      const r = lerp(d.pr, d.r, b) | 0, g = lerp(d.pg, d.g, b) | 0, bl = lerp(d.pb, d.b, b) | 0;
      ctx.globalAlpha = dotAlpha * clamp(a * 3, 0, 1) * lerp(0.92, d.a, b);
      ctx.fillStyle = 'rgb(' + r + ',' + g + ',' + bl + ')';
      const sz = lerp(d.size * 1.7, d.size * (p.heart ? 0.72 : 0.8), b);
      ctx.beginPath();
      ctx.ellipse(x, y, sz, sz * lerp(0.55, 1, b), d.spin + t * d.spinV * (1 - b), 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  for (const w of p.wreath) {
    const k = clamp((t - T_WREATH - w.delay) / 0.7, 0, 1);
    if (k <= 0) continue;
    const size = w.size * 2 * easeOutBack(k);
    ctx.save();
    ctx.translate(w.x + Math.sin(t * 1.1 + w.ph) * 1.2, w.y + Math.sin(t * 1.4 + w.ph) * 1.6);
    ctx.rotate(w.rot + Math.sin(t * 0.8 + w.ph) * 0.16);
    ctx.globalAlpha = clamp(k * 2, 0, 1);
    ctx.drawImage(sprites[w.s], -size / 2, -size / 2, size, size);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

/* ---------- main loop ---------- */

let frames = 0, slowTime = 0, slowTime2 = 0;
function frame(now) {
  const raw = (now - last) / 1000 || 0;
  const dt = Math.min(raw, 0.05);
  last = now;
  // while a full-screen scene covers the garden, let it rest (saves the phone's battery and speed)
  if (!$('stage').hidden || !$('gazeStage').hidden || !$('sleepStage').hidden) { requestAnimationFrame(frame); return; }
  wall += dt;
  if (started) clock += dt;
  const t = clock;

  const rise = smooth(T_RISE[0], T_RISE[1], t);
  travel += SPEED * (1 - smooth(T_SLOW[0], T_SLOW[1], t)) * dt;
  const wind = (reducedMotion ? 0.35 : 1) * (0.8 + 0.35 * Math.sin(t * 0.23) + 0.6 * smooth(T_BURST - 0.6, T_BURST + 0.8, t) * (1 - smooth(T_GATHER, T_FORMED, t)));

  if (field) field.render({ time: wall, travel, rise, wind });

  ctx.clearRect(0, 0, W, H);
  drawMeteor(wall, dt);
  drawFireworks(t, dt);
  drawDrifters(wall, dt, wind);
  drawPortrait(t);
  drawButterflies(wall, dt);

  if (!shown && t >= T_TEXT) { shown = true; document.body.classList.add('show'); }

  // If the device struggles, trade sharpness for smoothness once.
  frames += 1;
  if (field && frames > 40 && frames <= 160) {
    slowTime += raw;
    if (frames === 160 && slowTime / 120 > 0.03 && field.getQuality() > 1) field.setQuality(1);
  }
  if (field && frames > 200 && frames <= 320) {
    slowTime2 += raw;
    if (frames === 320 && slowTime2 / 120 > 0.04) field.simplify();
  }
  requestAnimationFrame(frame);
}

/* ---------- letter ---------- */

const secretVeil = $('secretVeil'), letterVeil = $('letterVeil'), askVeil = $('askVeil');
let lastFocus = null;
function closeAll() {
  secretVeil.classList.remove('open'); letterVeil.classList.remove('open', 'sealed', 'opening'); askVeil.classList.remove('open');
  clearTimeout(letterTimers.open); clearTimeout(letterTimers.show); clearInterval(letterTimers.type);
  if (lastFocus) lastFocus.focus();
}
function showLetter(letter) {
  const box = $('letterText');
  box.textContent = '';
  const add = (cls, text) => { if (!text) return; const el = document.createElement('p'); if (cls) el.className = cls; el.textContent = text; box.appendChild(el); };
  add('greeting', letter.greeting);
  String(letter.body || '').split(/\n\s*\n/).forEach((para) => add('', para.trim()));
  add('signature', letter.signature ? '— ' + letter.signature : '');
  secretVeil.classList.remove('open');
  letterVeil.classList.add('open');
  $('letterNext').hidden = true;
  if (reducedMotion) { $('letterNext').hidden = false; letterVeil.querySelector('.close').focus(); return; }

  // The letter arrives sealed: the envelope opens, then the words write themselves.
  const lines = [...box.children].map((el) => { const chars = Array.from(el.textContent); el.textContent = ''; return { el, chars, at: 0 }; });
  letterVeil.classList.add('sealed');
  clearTimeout(letterTimers.open); clearTimeout(letterTimers.show); clearInterval(letterTimers.type);
  letterTimers.open = setTimeout(() => letterVeil.classList.add('opening'), 500);
  letterTimers.show = setTimeout(() => {
    letterVeil.classList.remove('sealed', 'opening');
    letterVeil.querySelector('.close').focus();
    const began = performance.now(), total = lines.reduce((n, l) => n + l.chars.length, 0);
    finishLetter = () => {
      clearInterval(letterTimers.type);
      for (const l of lines) l.el.textContent = l.chars.join('');
      $('letterNext').hidden = false; finishLetter = null;
    };
    // paced by the clock, so a slow phone types at the same speed as a fast one
    letterTimers.type = setInterval(() => {
      let budget = Math.floor((performance.now() - began) * 0.055);
      if (budget >= total) return finishLetter();
      for (const l of lines) {
        const take = Math.min(l.chars.length, budget);
        if (take !== l.at) { l.at = take; l.el.textContent = l.chars.slice(0, take).join(''); }
        budget -= take;
        if (budget <= 0) break;
      }
    }, 30);
  }, 2700);
}
const letterTimers = {};
let finishLetter = null;
$('letterText').addEventListener('click', () => { if (finishLetter) finishLetter(); });
async function unlock(code) {
  const res = await fetch('/api/unlock', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong.');
  return data;
}

$('readLetter').addEventListener('click', async () => {
  lastFocus = document.activeElement;
  if (content.codeLength) {
    $('secretError').textContent = '';
    $('code').value = '';
    secretVeil.classList.add('open');
    $('code').focus();
  } else {
    try { showLetter(await unlock('')); } catch { /* nothing to show */ }
  }
});
$('secretForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try { showLetter(await unlock($('code').value.trim())); }
  catch (err) { $('secretError').textContent = err.message; $('code').select(); }
});
$('code').addEventListener('input', () => { $('code').value = $('code').value.replace(/\D/g, ''); });
document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closeAll));
[secretVeil, letterVeil, askVeil].forEach((v) => v.addEventListener('click', (e) => { if (e.target === v) closeAll(); }));
addEventListener('keydown', (e) => { if (e.key === 'Escape') closeAll(); });
$('replay').addEventListener('click', () => start(0));
$('skip').addEventListener('click', () => start(T_END));

/* ---------- after the letter: the name, then the flower of words ---------- */

let wordFlower = null, lovedName = '';
$('letterNext').addEventListener('click', () => {
  if (finishLetter) finishLetter();
  letterVeil.classList.remove('open');
  $('askError').textContent = '';
  askVeil.classList.add('open');
  $('lovedName').focus();
});
$('askForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = $('lovedName').value.replace(/\s+/g, ' ').trim();
  if (!name) { $('askError').textContent = 'Please type a name.'; return; }
  $('askButton').disabled = true;
  try {
    const res = await fetch('/api/answer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
    await showWordFlower(data.name || name);
    askVeil.classList.remove('open');
  } catch (err) { $('askError').textContent = err.message; }
  $('askButton').disabled = false;
});

async function showWordFlower(name) {
  lovedName = name;
  const stage = $('stage');
  stage.classList.remove('done');
  $('finalLine').textContent = (content.finalLine || '{name}').split('{name}').join(name);
  if (!wordFlower) {
    const { createWordFlower } = await import('./wordflower.js');
    wordFlower = createWordFlower({
      stage, canvas: $('wordCanvas'), glCanvas: $('wordGl'), phrase: content.flowerPhrase, languages: content.flowerLanguages !== false,
      photos: photoImgs, focus: content.photoFocus,
      onCount: (n, total, langs, langTotal) => {
        $('countNum').textContent = n.toLocaleString();
        $('langNum').textContent = langs; $('langTotal').textContent = '/ ' + langTotal;
      },
      onDone: () => stage.classList.add('done')
    });
    $('zoomIn').addEventListener('click', () => wordFlower.zoom(1.5));
    $('zoomOut').addEventListener('click', () => wordFlower.zoom(1 / 1.5));
    $('zoomFit').addEventListener('click', () => wordFlower.fit());
    $('backGarden').addEventListener('click', () => { wordFlower.close(); $('readLetter').focus(); });
    $('saveKeepsake').addEventListener('click', async () => {
      const blob = await wordFlower.exportImage($('finalLine').textContent);
      if (!blob) return;
      const file = new File([blob], 'our-rose.png', { type: 'image/png' });
      try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file] }); return; } } catch { return; }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'our-rose.png';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    });
  }
  await wordFlower.open();
}

/* ---------- the last scene: he looks into her eyes ---------- */

let gaze = null;
$('gazeNext').textContent = content.eyesVersion ? (content.gazeNext || 'Next') : (content.tripNext || 'Next');
$('gazeNext').hidden = false;
$('backGarden').classList.remove('main');
$('gazeTrip').textContent = content.tripNext || 'Next';
$('gazeTrip').addEventListener('click', () => { if (gaze) gaze.close(); openTrip(); });
$('gazeNext').addEventListener('click', async () => {
  if (!content.eyesVersion) { if (wordFlower) wordFlower.close(); openTrip(); return; }
  const stage = $('gazeStage');
  $('gazeNext').disabled = true;
  try {
    if (!gaze) {
      const eyes = await loadImage('/eyes?v=' + content.eyesVersion);
      if (!eyes) throw new Error('The picture could not be loaded.');
      const { createGaze } = await import('./gaze.js');
      gaze = createGaze({
        stage, canvas: $('gazeCanvas'), eyes, theme, boyName: content.boyName,
        sentences: String(content.gazeSentences || '').split('\n'),
        onDone: () => stage.classList.add('done')
      });
      $('gazeIn').addEventListener('click', () => gaze.zoom(1.6));
      $('gazeOut').addEventListener('click', () => gaze.zoom(1 / 1.6));
      $('gazeFit').addEventListener('click', () => gaze.reset());
    }
    stage.classList.remove('done');
    $('gazeLine').textContent = (content.gazeLine || '').split('{boy}').join(content.boyName || '').split('{name}').join(lovedName);
    await gaze.open();
    if (wordFlower) wordFlower.close();
  } catch (err) { console.warn(err); }
  $('gazeNext').disabled = false;
});

/* ---------- her name, and Sleep or Paris ---------- */

const tripVeil = $('tripVeil');
$('tripTitle').textContent = content.tripTitle || '';
$('tripNameLabel').textContent = content.tripNameLabel || 'Your name';
$('tripQuestion').textContent = content.tripQuestion || '';
$('sleepLabel').textContent = content.sleepLabel || 'Sleep';
$('parisLabel').textContent = content.parisLabel || 'Paris';
$('sleepMessage').textContent = content.sleepMessage || '';
$('sleepBack').textContent = content.sleepBack || 'Choose again';
for (let i = 0; i < 60; i++) {
  const star = document.createElement('i');
  star.style.left = (rnd() * 100) + '%'; star.style.top = (rnd() * 100) + '%'; star.style.animationDelay = (rnd() * 3) + 's';
  $('sleepStage').appendChild(star);
}
function openTrip() {
  $('tripError').textContent = '';
  tripVeil.classList.add('open');
  $('tripName').focus();
}
async function choose(choice) {
  const name = $('tripName').value.replace(/\s+/g, ' ').trim();
  if (!name) { $('tripError').textContent = 'Please type your name first.'; $('tripName').focus(); return; }
  try {
    const res = await fetch('/api/trip', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, choice }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
    if (choice === 'paris') { location.href = '/paris'; return; }     // a new page: the music stops here
    tripVeil.classList.remove('open');
    $('sleepStage').hidden = false;
    requestAnimationFrame(() => $('sleepStage').classList.add('open'));
    $('sleepBack').focus();
  } catch (err) { $('tripError').textContent = err.message; }
}
$('chooseSleep').addEventListener('click', () => choose('sleep'));
$('chooseParis').addEventListener('click', () => choose('paris'));
$('tripForm').addEventListener('submit', (e) => e.preventDefault());
$('sleepBack').addEventListener('click', () => {
  $('sleepStage').classList.remove('open');
  setTimeout(() => { $('sleepStage').hidden = true; }, 500);
  openTrip();
});

/* ---------- go ---------- */

await loadPhotos();
resize();
let resizeTimer;
addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(resize, 200); });
// Music starts with the first tap, because browsers only allow sound after one.
let audio = null;
if (content.musicVersion) {
  audio = new Audio('/music?v=' + content.musicVersion);
  audio.loop = true; audio.volume = 0; audio.preload = 'auto';
  $('mute').addEventListener('click', () => {
    audio.muted = !audio.muted;
    $('mute').setAttribute('aria-pressed', String(audio.muted));
    $('mute').textContent = audio.muted ? 'Sound off' : 'Sound on';
  });
}
function begin() {
  if (started) return;
  started = true;
  $('startVeil').classList.add('gone');
  setTimeout(() => { $('startVeil').hidden = true; }, 1200);
  if (audio) {
    $('mute').hidden = false; document.body.classList.add('has-mute');
    audio.play().then(() => {
      const fade = setInterval(() => { audio.volume = Math.min(0.75, audio.volume + 0.03); if (audio.volume >= 0.75) clearInterval(fade); }, 120);
    }).catch(() => { /* no sound on this device; the show goes on */ });
  }
}
$('startTitle').textContent = content.startTitle || '';
$('startButton').textContent = content.startButton || 'Tap to begin';
$('startButton').addEventListener('click', begin);

const direct = params.has('skip') || params.has('t');     // previews jump straight in, silently
start(params.has('skip') || reducedMotion ? T_END : Number(params.get('t')) || 0);
if (direct) { started = true; $('startVeil').hidden = true; } else $('startButton').focus();
document.body.classList.add('ready');
last = performance.now();
requestAnimationFrame(frame);
