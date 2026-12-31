/* The finale: a rose written out of "I love you" about fifty thousand times, in many languages.
 *
 * A real 3D rose is modelled and photographed (rose3d.js); the words take their place and colour from it.
 * They swirl in from the dark as streaks of light (WebGL), landing first where the viewer is looking so the
 * words can be read. Then the view pulls back to the whole rose, the photos pass through the bloom, and the
 * viewer is free to drag, pinch or scroll right down to single words. */
import * as THREE from 'three';
import { renderRose } from './rose3d.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// "I love you" around the world.
const LANGUAGES = [
  ['English', 'I love you'], ['Nepali', 'म तिमीलाई माया गर्छु'], ['Hindi', 'मैं तुमसे प्यार करता हूँ'], ['Spanish', 'Te amo'],
  ['French', "Je t'aime"], ['Italian', 'Ti amo'], ['German', 'Ich liebe dich'], ['Portuguese', 'Eu te amo'],
  ['Dutch', 'Ik hou van jou'], ['Swedish', 'Jag älskar dig'], ['Norwegian', 'Jeg elsker deg'], ['Danish', 'Jeg elsker dig'],
  ['Finnish', 'Rakastan sinua'], ['Polish', 'Kocham cię'], ['Czech', 'Miluji tě'], ['Hungarian', 'Szeretlek'],
  ['Romanian', 'Te iubesc'], ['Greek', "Σ' αγαπώ"], ['Russian', 'Я тебя люблю'], ['Ukrainian', 'Я тебе кохаю'],
  ['Turkish', 'Seni seviyorum'], ['Arabic', 'أحبك'], ['Persian', 'دوستت دارم'], ['Urdu', 'میں تم سے پیار کرتا ہوں'],
  ['Bengali', 'আমি তোমাকে ভালোবাসি'], ['Tamil', 'நான் உன்னை காதலிக்கிறேன்'], ['Telugu', 'నేను నిన్ను ప్రేమిస్తున్నాను'],
  ['Kannada', 'ನಾನು ನಿನ್ನನ್ನು ಪ್ರೀತಿಸುತ್ತೇನೆ'], ['Malayalam', 'ഞാൻ നിന്നെ സ്നേഹിക്കുന്നു'], ['Marathi', 'मी तुझ्यावर प्रेम करतो'],
  ['Gujarati', 'હું તને પ્રેમ કરું છું'], ['Punjabi', 'ਮੈਂ ਤੈਨੂੰ ਪਿਆਰ ਕਰਦਾ ਹਾਂ'], ['Sinhala', 'මම ඔයාට ආදරෙයි'],
  ['Japanese', '愛してる'], ['Chinese', '我爱你'], ['Korean', '사랑해'], ['Thai', 'ฉันรักเธอ'], ['Vietnamese', 'Anh yêu em'],
  ['Indonesian', 'Aku cinta kamu'], ['Filipino', 'Mahal kita'], ['Swahili', 'Nakupenda'], ['Hawaiian', 'Aloha au iā ʻoe'],
  ['Irish', 'Tá grá agam duit'], ['Welsh', "Rwy'n dy garu di"], ['Latin', 'Te amo'], ['Croatian', 'Volim te'],
  ['Icelandic', 'Ég elska þig'], ['Estonian', 'Ma armastan sind'], ['Lithuanian', 'Aš tave myliu'], ['Latvian', 'Es tevi mīlu'],
  ['Albanian', 'Të dua'], ['Basque', 'Maite zaitut'], ['Catalan', "T'estimo"], ['Hebrew', 'אני אוהב אותך']
];

const BOX = { x0: -1050, y0: -1000, x1: 1050, y1: 2600 };   // world space the rose picture is stretched over
const BW = BOX.x1 - BOX.x0, BH = BOX.y1 - BOX.y0;
const TARGET = 50000;
const FAMILY = '"Segoe UI", "Nirmala UI", "Noto Sans", system-ui, -apple-system, Roboto, sans-serif';
const WEIGHT = '700 ';   // heavy letters, packed tight, so the rose stays bright when seen whole
const READ_PX = 5;        // words are drawn as real text once they are at least this tall on screen
const FLY = 1.6;          // seconds each phrase takes to fly in

const LINE_VERT = /* glsl */`
  attribute vec4 aInfo;    // width, delay, start angle, start distance
  attribute vec2 aMore;    // spin, which end of the streak
  attribute vec3 aColor;
  uniform float uT, uZoom, uSettled;
  uniform vec2 uCenter, uRes;
  varying vec4 vColor;
  void main() {
    float p = clamp((uT - aInfo.y) / ${FLY.toFixed(1)}, 0.0, 1.0);
    float rest = pow(1.0 - p, 3.0);
    float a = aInfo.z + rest * 2.6;
    vec2 c = position.xy + vec2(aInfo.x * 0.5, 0.0) + vec2(cos(a), sin(a)) * aInfo.w * rest;
    float rot = aMore.x * rest;
    vec2 world = c + vec2(cos(rot), sin(rot)) * aInfo.x * 0.5 * (aMore.y * 2.0 - 1.0) * (1.0 + rest * 3.0);
    vec2 s = (world - uCenter) * uZoom;
    gl_Position = vec4(s.x / (uRes.x * 0.5), -s.y / (uRes.y * 0.5), 0.0, 1.0);
    float alpha = min(1.0, p * 2.5) * (p >= 1.0 ? uSettled : 1.0);
    vColor = vec4(aColor, alpha);
  }
`;
const LINE_FRAG = 'varying vec4 vColor; void main() { if (vColor.a < 0.01) discard; gl_FragColor = vColor; }';

export function createWordFlower(opts) {
  const stage = opts.stage, canvas = opts.canvas, glCanvas = opts.glCanvas, ctx = canvas.getContext('2d');
  const small = Math.min(window.innerWidth, window.innerHeight) < 700;
  const main = (opts.phrase || 'I love you').trim() || 'I love you';
  const others = opts.languages ? LANGUAGES.filter((l) => l[1].toLowerCase() !== main.toLowerCase()) : [];

  let W = 0, H = 0, dpr = 1;
  let FS = 2.6, ROW = 3.2, FONT = '';
  let rose = null, bloom = { x: 0, y: -100, rx: 620, ry: 540 }, glow = null;
  let runs = [], rows = [], delays = null, settleEnd = 9;
  let cache = null, cacheCtx = null, cacheScale = 1, cached = 0;
  let textLayer = null, textKey = '';
  let gl = null;                          // { renderer, scene, camera, material }
  let photos = [];                        // tinted canvases
  let view = { z: 1, x: 0, y: 0 }, fit = { z: 1, x: 0, y: 0 }, startView = null, bloomView = null;
  let t0 = 0, running = false, userMoved = false, raf = 0, landedIdx = 0, shownCount = -1, done = false;
  let tA = 0, tB = 0, tC = 0, tD = 0;    // photo tour: push in, show, pull back
  const sparks = [], hearts = [];
  let seed = 9;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

  /* ---------- building ---------- */

  function makeRose() {
    try {
      const r = renderRose(1050, 1800);
      rose = r.canvas;
      bloom = { x: BOX.x0 + r.bloom.x * BW, y: BOX.y0 + r.bloom.y * BH, rx: r.bloom.rx * BW, ry: r.bloom.ry * BH };
      return true;
    } catch (err) {
      console.warn('3D rose unavailable:', err);
      return false;
    }
  }

  function layout() {
    const px = rose.getContext('2d').getImageData(0, 0, rose.width, rose.height).data;
    const sx = rose.width / BW, sy = rose.height / BH;
    const alphaAt = (x, y) => {
      const i = (Math.floor((y - BOX.y0) * sy) * rose.width + Math.floor((x - BOX.x0) * sx)) * 4 + 3;
      return i >= 0 && i < px.length ? px[i] : 0;
    };
    const m = document.createElement('canvas').getContext('2d');
    m.font = WEIGHT + '100px ' + FAMILY;
    const base = new Map();
    const width100 = (s) => { if (!base.has(s)) base.set(s, m.measureText(s).width); return base.get(s); };

    const place = (fs, keep) => {
      const row = fs * 1.04, gap = fs * 0.42, out = [], index = [];
      let n = 0, lang = 0;
      for (let y = BOX.y0 + row; y < BOX.y1; y += row) {
        const first = out.length;
        let x = BOX.x0 + ((Math.round(y / row) % 4) * fs);
        while (x < BOX.x1) {
          const other = others.length && n % 5 >= 3;
          const text = other ? others[lang % others.length][1] : main;
          const w = width100(text) * fs / 100, ym = y - fs * 0.3;
          if (alphaAt(x, ym) > 150 && alphaAt(x + w / 2, ym) > 150 && alphaAt(x + w, ym) > 150) {
            if (keep) {
              const i = (Math.floor((ym - BOX.y0) * sy) * rose.width + Math.floor((x + w / 2 - BOX.x0) * sx)) * 4;
              // lift the colour a little: thin letters on black read darker than the solid petal they came from
              const r = Math.min(255, px[i] * 1.35 + 34), g = Math.min(255, px[i + 1] * 1.35 + 34), b = Math.min(255, px[i + 2] * 1.35 + 34);
              out.push({ x, y, w, text, r, g, b, color: 'rgb(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ')' });
            } else out.push(0);
            if (other) lang++;
            n++;
            x += w + gap;
          } else x += fs * 0.6;
        }
        if (keep) index.push({ y, first, last: out.length });
      }
      return { out, index };
    };

    const trial = place(FS, false).out.length;
    FS = clamp(FS * Math.sqrt(trial / TARGET), 1.6, 9);
    ROW = FS * 1.04;
    FONT = WEIGHT + FS + 'px ' + FAMILY;
    const made = place(FS, true);
    runs = made.out; rows = made.index;

    let far = 0;
    for (const r of runs) far = Math.max(far, Math.hypot(r.x + r.w / 2 - bloom.x, r.y - bloom.y));
    delays = new Float32Array(runs.length);
    runs.forEach((r, i) => {
      const d = Math.hypot(r.x + r.w / 2 - bloom.x, r.y - bloom.y);
      r.delay = 0.2 + (d / far) * 5.6 + rnd() * 0.5;
      r.ang = rnd() * TAU; r.far = 500 + rnd() * 1700; r.spin = (rnd() - 0.5) * 5;
      delays[i] = r.delay;
    });
    delays.sort();
    settleEnd = delays[delays.length - 1] + FLY + 0.1;

    glow = document.createElement('canvas');
    glow.width = Math.round(rose.width / 3); glow.height = Math.round(rose.height / 3);
    const gg = glow.getContext('2d');
    try { gg.filter = 'blur(5px)'; } catch { /* no blur: fine */ }
    gg.drawImage(rose, 0, 0, glow.width, glow.height);

    cacheScale = (small ? 3000 : 4096) / BH;
    cache = document.createElement('canvas');
    cache.width = Math.round(BW * cacheScale); cache.height = Math.round(BH * cacheScale);
    cacheCtx = cache.getContext('2d');
    cacheCtx.scale(cacheScale, cacheScale); cacheCtx.translate(-BOX.x0, -BOX.y0);
    cacheCtx.font = FONT;
    cached = 0;
  }

  // The finished rose as one picture, written a few thousand phrases per frame so nothing stutters.
  function growCache(budget) {
    const end = Math.min(runs.length, cached + budget);
    for (; cached < end; cached++) { const r = runs[cached]; cacheCtx.fillStyle = r.color; cacheCtx.fillText(r.text, r.x, r.y); }
  }

  function buildLines() {
    const n = runs.length;
    const pos = new Float32Array(n * 6), info = new Float32Array(n * 8), more = new Float32Array(n * 4), col = new Float32Array(n * 6);
    runs.forEach((r, i) => {
      for (let e = 0; e < 2; e++) {
        const k = i * 2 + e;
        pos[k * 3] = r.x; pos[k * 3 + 1] = r.y - FS * 0.3; pos[k * 3 + 2] = 0;
        info[k * 4] = r.w; info[k * 4 + 1] = r.delay; info[k * 4 + 2] = r.ang; info[k * 4 + 3] = r.far;
        more[k * 2] = r.spin; more[k * 2 + 1] = e;
        col[k * 3] = r.r / 255; col[k * 3 + 1] = r.g / 255; col[k * 3 + 2] = r.b / 255;
      }
    });
    const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, alpha: true, antialias: false });
    renderer.setClearColor(0x000000, 0);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aInfo', new THREE.BufferAttribute(info, 4));
    geo.setAttribute('aMore', new THREE.BufferAttribute(more, 2));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    const material = new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uZoom: { value: 1 }, uSettled: { value: 1 }, uCenter: { value: new THREE.Vector2() }, uRes: { value: new THREE.Vector2(1, 1) } },
      vertexShader: LINE_VERT, fragmentShader: LINE_FRAG, transparent: true, depthTest: false, depthWrite: false
    });
    const lines = new THREE.LineSegments(geo, material);
    lines.frustumCulled = false;
    const scene = new THREE.Scene();
    scene.add(lines);
    gl = { renderer, scene, camera: new THREE.Camera(), material, geo };
    glCanvas.style.opacity = '1';
  }
  function dropLines() {
    if (!gl) return;
    gl.geo.dispose(); gl.material.dispose(); gl.renderer.dispose();
    gl = null;
  }

  function buildPhotos() {
    photos = (opts.photos || []).map((img) => {
      const w = 640, h = Math.round(w * bloom.ry / bloom.rx), c = document.createElement('canvas');
      c.width = w; c.height = h;
      const g = c.getContext('2d');
      const iw = img.naturalWidth || 600, ih = img.naturalHeight || 740;
      const cover = Math.max(w / iw, h / ih), dw = iw * cover, dh = ih * cover;
      g.drawImage(img, (w - dw) / 2, (h - dh) * clamp((opts.focus == null ? 35 : opts.focus) / 100, 0, 1), dw, dh);
      g.globalCompositeOperation = 'color'; g.fillStyle = '#ff3f8e'; g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'soft-light'; g.fillStyle = '#ffc0d9'; g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'destination-in';
      g.save(); g.translate(w / 2, h / 2); g.scale(1, h / w);
      const mask = g.createRadialGradient(0, 0, w * 0.26, 0, 0, w * 0.5);
      mask.addColorStop(0, 'rgba(0,0,0,1)'); mask.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = mask; g.fillRect(-w, -w, w * 2, w * 2);
      g.restore();
      return c;
    });
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    const topPad = 80, botPad = 190;
    fit.z = Math.min(W / (BW * 1.04), (H - topPad - botPad) / BH);
    fit.x = 0; fit.y = (BOX.y0 + BOX.y1) / 2 + (botPad - topPad) / 2 / fit.z;
    const bz = Math.min(W / (bloom.rx * 2.5), (H - topPad - botPad) / (bloom.ry * 2.6));
    bloomView = { z: bz, x: bloom.x, y: bloom.y + (botPad - topPad) / 2 / bz };
    if (gl) { gl.renderer.setPixelRatio(dpr); gl.renderer.setSize(W, H, false); }
    textLayer = document.createElement('canvas');
    textLayer.width = canvas.width; textLayer.height = canvas.height;
    textKey = '';
    sparks.length = 0;
    for (let i = 0; i < 110; i++) sparks.push({ x: rnd() * W, y: rnd() * H, r: 0.5 + rnd() * 1.4, ph: rnd() * TAU });
  }

  /* ---------- drawing ---------- */

  // Real text for whatever part of the rose is on screen. `t` limits it to phrases that have landed.
  function drawText(g, t) {
    const x0 = view.x - W / 2 / view.z, x1 = view.x + W / 2 / view.z, y0 = view.y - H / 2 / view.z, y1 = view.y + H / 2 / view.z;
    g.setTransform(dpr * view.z, 0, 0, dpr * view.z, dpr * (W / 2 - view.x * view.z), dpr * (H / 2 - view.y * view.z));
    g.font = FONT; g.textBaseline = 'alphabetic';
    const all = t >= settleEnd;
    for (const row of rows) {
      if (row.y < y0 - ROW || row.y > y1 + ROW * 2) continue;
      for (let i = row.first; i < row.last; i++) {
        const r = runs[i];
        if (r.x > x1 || r.x + r.w < x0) continue;
        if (!all && t - r.delay < FLY) continue;
        g.fillStyle = r.color;
        g.fillText(r.text, r.x, r.y);
      }
    }
  }

  function words(alpha, t) {
    const reading = FS * view.z >= READ_PX, settled = t >= settleEnd;
    if (reading) {
      const key = settled ? view.z + '|' + view.x + '|' + view.y : '';
      if (!key || key !== textKey) {
        const g = textLayer.getContext('2d');
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.clearRect(0, 0, textLayer.width, textLayer.height);
        drawText(g, t);
        textKey = key;
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = alpha;
      ctx.drawImage(textLayer, 0, 0);
    } else if (settled) {
      worldTransform();
      ctx.globalAlpha = alpha;
      ctx.drawImage(cache, BOX.x0, BOX.y0, BW, BH);
    }
    ctx.globalAlpha = 1;
  }
  function worldTransform() {
    ctx.setTransform(dpr * view.z, 0, 0, dpr * view.z, dpr * (W / 2 - view.x * view.z), dpr * (H / 2 - view.y * view.z));
  }
  function heartPath(g, x, y, s) {
    g.beginPath();
    g.moveTo(x, y + s * 0.35);
    g.bezierCurveTo(x - s * 1.1, y - s * 0.45, x - s * 0.5, y - s * 1.1, x, y - s * 0.45);
    g.bezierCurveTo(x + s * 0.5, y - s * 1.1, x + s * 1.1, y - s * 0.45, x, y + s * 0.35);
  }

  // Which photos show in the bloom right now, and how strongly.
  function photoMix(t) {
    const n = photos.length;
    if (!n || t < tA) return null;
    const s = t < tC ? Math.max(0, (t - tB) / 3.4) : n + (t - tC) / 6;
    const i = Math.floor(s), f = s - i, cross = n > 1 ? smooth(0.78, 1, f) : 0;
    const strength = smooth(tA + 0.6, tB, t) * lerp(0.82, 0.5, smooth(tC, tD, t));
    return { a: i % n, b: (i + 1) % n, cross, strength };
  }

  function frame(now) {
    if (!running) return;
    const t = (now - t0) / 1000;

    if (!userMoved) {
      const out = smooth(3.4, 8.8, t);
      let z = Math.exp(lerp(Math.log(startView.z), Math.log(fit.z), out)), x = lerp(startView.x, fit.x, out), y = lerp(startView.y, fit.y, out);
      if (photos.length) {
        const into = smooth(tA, tB, t) - smooth(tC, tD, t);
        z = Math.exp(lerp(Math.log(z), Math.log(bloomView.z), into)); x = lerp(x, bloomView.x, into); y = lerp(y, bloomView.y, into);
      }
      view.z = z; view.x = x; view.y = y;
    }
    if (cached < runs.length) growCache(3000);

    // streaks of light while the words are still arriving
    const reading = smooth(READ_PX - 1, READ_PX + 0.5, FS * view.z);
    if (gl) {
      const u = gl.material.uniforms;
      u.uT.value = t; u.uZoom.value = view.z; u.uSettled.value = 1 - reading;
      u.uCenter.value.set(view.x, view.y); u.uRes.value.set(W, H);
      gl.renderer.render(gl.scene, gl.camera);
      if (t > settleEnd + 0.2 && cached >= runs.length) { glCanvas.style.opacity = '0'; if (t > settleEnd + 1.2) dropLines(); }
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#fff';
    for (const s of sparks) { ctx.globalAlpha = 0.15 + 0.5 * (0.5 + 0.5 * Math.sin(t * 1.6 + s.ph)); ctx.fillRect(s.x, s.y, s.r, s.r); }
    ctx.globalAlpha = 1;

    // a soft glow of the rose behind its words
    const formed = smooth(1.5, settleEnd, t), close = smooth(fit.z * 3, fit.z * 12, view.z);
    worldTransform();
    ctx.globalAlpha = 0.3 * formed * (0.9 + 0.1 * Math.sin(t * 1.3)) * (1 - close * 0.8);
    ctx.drawImage(glow, BOX.x0, BOX.y0, BW, BH);
    ctx.globalAlpha = 0.34 * smooth(settleEnd - 1.5, settleEnd + 0.5, t) * (1 - close);   // seen whole, the model shows faintly through its words
    ctx.drawImage(rose, BOX.x0, BOX.y0, BW, BH);
    ctx.globalAlpha = 1;

    const settled = t >= settleEnd && cached >= runs.length;
    if (settled || FS * view.z >= READ_PX) words(1, settled ? t : Math.min(t, settleEnd - 0.001));

    const mix = photoMix(t);
    if (mix && mix.strength > 0.01) {
      const strength = mix.strength * lerp(1, 0.18, close);
      worldTransform();
      const put = (i, a) => { if (a > 0.01) { ctx.globalAlpha = a; ctx.drawImage(photos[i], bloom.x - bloom.rx, bloom.y - bloom.ry, bloom.rx * 2, bloom.ry * 2); } };
      put(mix.a, strength * (1 - mix.cross)); put(mix.b, strength * mix.cross);
      ctx.globalAlpha = 1;
      if (settled) words(lerp(0.5, 1, close) * mix.strength, t);   // the writing stays visible over the photo
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (t > settleEnd - 1 && hearts.length < 22 && rnd() < 0.06) hearts.push({ x: rnd() * W, y: H + 20, s: 5 + rnd() * 9, v: 22 + rnd() * 34, ph: rnd() * TAU });
    for (let i = hearts.length - 1; i >= 0; i--) {
      const h = hearts[i];
      h.y -= h.v / 60;
      if (h.y < -30) { hearts.splice(i, 1); continue; }
      ctx.globalAlpha = 0.5 * clamp(h.y / (H * 0.3), 0, 1);
      ctx.fillStyle = '#ff6fa8';
      heartPath(ctx, h.x + Math.sin(t * 1.2 + h.ph) * 14, h.y, h.s);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    while (landedIdx < delays.length && delays[landedIdx] + FLY * 0.8 <= t) landedIdx++;
    if (landedIdx !== shownCount) {
      shownCount = landedIdx;
      const total = others.length + 1;
      opts.onCount(landedIdx, runs.length, others.length ? Math.min(total, 1 + Math.round((landedIdx / runs.length) * others.length)) : 1, total);
    }
    if (!done && t > (photos.length ? tD : settleEnd + 1.6)) { done = true; opts.onDone(); }
    raf = requestAnimationFrame(frame);
  }

  /* ---------- moving around ---------- */

  const pointers = new Map();
  let pinch = 0;
  const maxZoom = () => 30 / FS;
  const limit = () => {
    view.z = clamp(view.z, fit.z * 0.7, maxZoom());
    view.x = clamp(view.x, BOX.x0, BOX.x1); view.y = clamp(view.y, BOX.y0, BOX.y1);
  };
  function zoomAt(sx, sy, factor) {
    const wx = view.x + (sx - W / 2) / view.z, wy = view.y + (sy - H / 2) / view.z;
    view.z = clamp(view.z * factor, fit.z * 0.7, maxZoom());
    view.x = wx - (sx - W / 2) / view.z; view.y = wy - (sy - H / 2) / view.z;
    userMoved = true; limit();
  }
  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); pinch = 0; });
  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    if (pointers.size === 1) { view.x -= (e.clientX - p.x) / view.z; view.y -= (e.clientY - p.y) / view.z; userMoved = true; limit(); }
    p.x = e.clientX; p.y = e.clientY;
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch) zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / pinch);
      pinch = d;
    }
  });
  const release = (e) => { pointers.delete(e.pointerId); pinch = 0; };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0018)); }, { passive: false });
  canvas.addEventListener('dblclick', (e) => zoomAt(e.clientX, e.clientY, 2.2));
  addEventListener('keydown', (e) => {
    if (!running) return;
    const step = 80 / view.z;
    if (e.key === '+' || e.key === '=') zoomAt(W / 2, H / 2, 1.4);
    else if (e.key === '-') zoomAt(W / 2, H / 2, 1 / 1.4);
    else if (e.key === 'ArrowLeft') { view.x -= step; userMoved = true; limit(); }
    else if (e.key === 'ArrowRight') { view.x += step; userMoved = true; limit(); }
    else if (e.key === 'ArrowUp') { view.y -= step; userMoved = true; limit(); }
    else if (e.key === 'ArrowDown') { view.y += step; userMoved = true; limit(); }
  });
  addEventListener('resize', () => { if (running) resize(); });

  return {
    async open() {
      if (!rose && !makeRose()) throw new Error('This device could not draw the rose.');
      if (!runs.length) layout();
      buildPhotos();
      try { buildLines(); } catch { gl = null; }
      resize();
      startView = { z: clamp(21 / FS, 1, maxZoom()), x: bloom.x, y: bloom.y };   // words about 21px tall
      view = Object.assign({}, startView);
      tA = settleEnd + 2.4; tB = tA + 2.6; tC = tB + photos.length * 3.4; tD = tC + 2.6;
      userMoved = false; landedIdx = 0; shownCount = -1; done = false; hearts.length = 0; textKey = '';
      stage.hidden = false;
      requestAnimationFrame(() => stage.classList.add('open'));
      running = true; t0 = performance.now() - (gl ? 0 : settleEnd * 1000);   // without WebGL, skip straight to the finished rose
      raf = requestAnimationFrame(frame);
    },
    close() {
      running = false; cancelAnimationFrame(raf); dropLines();
      stage.classList.remove('open');
      setTimeout(() => { stage.hidden = true; }, 500);
    },
    zoom(factor) { zoomAt(W / 2, H / 2, factor); },
    fit() { view = { z: fit.z, x: fit.x, y: fit.y }; userMoved = true; },
    // A portrait picture of the finished rose with the closing line, to keep.
    exportImage(line) {
      growCache(runs.length);
      const c = document.createElement('canvas');
      c.width = 1080; c.height = 1920;
      const g = c.getContext('2d');
      const bg = g.createRadialGradient(540, 700, 60, 540, 800, 1300);
      bg.addColorStop(0, '#2a0618'); bg.addColorStop(0.6, '#0a0208'); bg.addColorStop(1, '#000');
      g.fillStyle = bg; g.fillRect(0, 0, 1080, 1920);
      const s = Math.min(1000 / BW, 1500 / BH), x = 540 - (BW * s) / 2, y = 70;
      g.globalAlpha = 0.25; g.drawImage(glow, x, y, BW * s, BH * s);
      g.globalAlpha = 1; g.drawImage(cache, x, y, BW * s, BH * s);
      if (photos.length) {
        g.globalAlpha = 0.5;
        g.drawImage(photos[0], x + (bloom.x - bloom.rx - BOX.x0) * s, y + (bloom.y - bloom.ry - BOX.y0) * s, bloom.rx * 2 * s, bloom.ry * 2 * s);
        g.globalAlpha = 0.6; g.drawImage(cache, x, y, BW * s, BH * s);
        g.globalAlpha = 1;
      }
      g.textAlign = 'center'; g.fillStyle = '#fff';
      g.shadowColor = 'rgba(255,79,147,.8)'; g.shadowBlur = 26;
      g.font = '72px "Great Vibes", "Segoe Script", cursive';
      const wordsIn = String(line || '').split(' '), lines = [];
      let cur = '';
      for (const w of wordsIn) { const next = cur ? cur + ' ' + w : w; if (g.measureText(next).width > 960 && cur) { lines.push(cur); cur = w; } else cur = next; }
      if (cur) lines.push(cur);
      lines.slice(0, 3).forEach((l, i) => g.fillText(l, 540, 1680 + i * 84));
      g.shadowBlur = 0; g.fillStyle = '#ff9cc4';
      g.font = '26px ui-monospace, Consolas, monospace';
      g.fillText('“' + main + '” written ' + runs.length.toLocaleString() + ' times · ' + (others.length + 1) + ' languages', 540, 1890);
      return new Promise((resolve) => c.toBlob(resolve, 'image/png'));
    }
  };
}
