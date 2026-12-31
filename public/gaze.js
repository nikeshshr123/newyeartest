/* The last scene: a boy sits on a hill under the stars, looking up at her eyes.
 * The eyes are the uploaded picture written out of romantic sentences, word by word,
 * each word taking its colour from the picture underneath it. Pinch or scroll to read them. */

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const FAMILY = '"Cormorant Garamond", Georgia, "Nirmala UI", "Noto Sans", serif';

export function createGaze(opts) {
  const stage = opts.stage, canvas = opts.canvas, ctx = canvas.getContext('2d');
  const theme = opts.theme, eyesImg = opts.eyes;
  const sentences = (opts.sentences || []).map((s) => s.trim()).filter(Boolean);
  const words = (sentences.length ? sentences : ['I could look into your eyes forever.']).join('  ♥  ').split(/\s+/);

  let W = 0, H = 0, dpr = 1, running = false, raf = 0, t0 = 0, done = false;
  let cache = null, shown = null, under = null, queue = [], drawn = 0, patches = 0, revealAll = false;
  let eye = { x: 0, y: 0, w: 0, h: 0 }, boy = { x: 0, y: 0, s: 1 };
  let view = { z: 1, x: 0, y: 0 };
  const stars = [], flies = [], hearts = [], blades = [], petals = [];
  let meteor = null, nextMeteor = 3, nextHeart = 4;
  let seed = 31;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

  /* ---------- her eyes, written in words ---------- */

  function buildEyes() {
    const iw = eyesImg.naturalWidth || 800, ih = eyesImg.naturalHeight || 320;
    const aspect = clamp(ih / iw, 0.22, 1.15);
    const small = Math.min(window.innerWidth, window.innerHeight) < 700;
    const cw = small ? 2400 : 3200, ch = Math.round(cw * aspect);
    const rows = clamp(Math.round(92 * Math.sqrt(aspect / 0.4)), 60, 150);
    const fs = ch / rows / 1.12, rowH = ch / rows;

    // the picture, softened at the edges, to read colours from and to glow faintly behind the words
    under = document.createElement('canvas');
    under.width = Math.round(cw / 4); under.height = Math.round(ch / 4);
    const ug = under.getContext('2d', { willReadFrequently: true });
    const cover = Math.max(under.width / iw, under.height / ih);
    ug.drawImage(eyesImg, (under.width - iw * cover) / 2, (under.height - ih * cover) / 2, iw * cover, ih * cover);
    const px = ug.getImageData(0, 0, under.width, under.height).data;
    ug.globalCompositeOperation = 'destination-in';
    ug.save(); ug.translate(under.width / 2, under.height / 2); ug.scale(1, under.height / under.width);
    const m = ug.createRadialGradient(0, 0, under.width * 0.3, 0, 0, under.width * 0.5);
    m.addColorStop(0, 'rgba(0,0,0,1)'); m.addColorStop(1, 'rgba(0,0,0,0)');
    ug.fillStyle = m; ug.fillRect(-under.width, -under.width, under.width * 2, under.width * 2);
    ug.restore();

    // stretch the picture's brightness so the eyes stay clear when turned into thin letters
    let lo = 255, hi = 0;
    for (let i = 0; i < px.length; i += 16) { const l = (px[i] * 3 + px[i + 1] * 6 + px[i + 2]) / 10; if (l < lo) lo = l; if (l > hi) hi = l; }
    const span = Math.max(40, hi - lo);

    cache = document.createElement('canvas');
    cache.width = cw; cache.height = ch;
    shown = document.createElement('canvas');
    shown.width = cw; shown.height = ch;
    const g = cache.getContext('2d');
    g.font = '600 ' + fs + 'px ' + FAMILY; g.textBaseline = 'alphabetic';
    const space = g.measureText(' ').width;
    const widths = new Map();
    queue = []; drawn = 0; patches = 0; revealAll = false;
    let wi = 0;
    for (let r = 0; r < rows; r++) {
      const y = (r + 0.82) * rowH;
      let x = -((r * 37) % 60);
      while (x < cw) {
        const word = words[wi % words.length]; wi++;
        if (!widths.has(word)) widths.set(word, g.measureText(word).width);
        const w = widths.get(word), cx = x + w / 2, cy = y - fs * 0.3;
        const dx = (cx - cw / 2) / (cw / 2), dy = (cy - ch / 2) / (ch / 2), edge = 1 - smooth(0.62, 1, Math.hypot(dx, dy));
        if (edge > 0.05 && cx > 0 && cx < cw) {
          const i = (clamp(Math.floor(cy / 4), 0, under.height - 1) * under.width + clamp(Math.floor(cx / 4), 0, under.width - 1)) * 4;
          const lum = clamp(((px[i] * 3 + px[i + 1] * 6 + px[i + 2]) / 10 - lo) / span, 0, 1);
          const lift = 0.55 + 0.75 * lum, glow = 30 + 60 * lum;
          queue.push({ word, x, y, a: edge * (0.3 + 0.7 * lum),
            c: 'rgb(' + Math.min(255, px[i] * lift + glow | 0) + ',' + Math.min(255, px[i + 1] * lift + glow * 0.8 | 0) + ',' + Math.min(255, px[i + 2] * lift + glow | 0) + ')' });
        }
        x += w + space;
      }
    }
    cache.fs = fs;
  }
  function writeSome(budget) {
    const g = cache.getContext('2d'), end = Math.min(queue.length, drawn + budget);
    for (; drawn < end; drawn++) { const q = queue[drawn]; g.globalAlpha = q.a; g.fillStyle = q.c; g.fillText(q.word, q.x, q.y); }
  }
  // The eyes open from the centre outwards: soft patches of the finished writing are let through, more each frame.
  function reveal(t) {
    if (revealAll) return;
    const g = shown.getContext('2d'), k = smooth(2.6, 9.5, t);
    if (k >= 1 && drawn >= queue.length) { g.clearRect(0, 0, shown.width, shown.height); g.drawImage(cache, 0, 0); revealAll = true; return; }
    const want = Math.floor(k * 900);
    for (; patches < want; patches++) {
      const reach = 0.12 + 0.95 * (patches / 900), a = rnd() * TAU, d = Math.sqrt(rnd()) * reach;
      const x = shown.width / 2 + Math.cos(a) * d * shown.width / 2, y = shown.height / 2 + Math.sin(a) * d * shown.height / 2;
      const r = shown.width * (0.035 + rnd() * 0.05);
      g.save(); g.beginPath(); g.arc(x, y, r, 0, TAU); g.clip(); g.drawImage(cache, 0, 0); g.restore();
    }
  }

  /* ---------- layout ---------- */

  const hillY = (x) => { const u = x / W; return H * (0.86 - 0.115 * Math.sin(clamp(u * 0.9 + 0.12, 0, 1) * Math.PI)); };

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    const aspect = cache.height / cache.width;
    eye.w = Math.min(W * 0.95, (H * 0.42) / aspect, 1100); eye.h = eye.w * aspect;
    eye.x = (W - eye.w) / 2; eye.y = H * 0.09 + (H * 0.42 - eye.h) / 2;
    boy.x = W * (W > H ? 0.6 : 0.63); boy.y = hillY(boy.x) + 3; boy.s = clamp(H * 0.00145, 0.85, 1.7);
    stars.length = flies.length = blades.length = petals.length = 0;
    for (let i = 0; i < 170; i++) stars.push({ x: rnd() * W, y: rnd() * H * 0.8, r: 0.4 + rnd() * 1.4, ph: rnd() * TAU });
    for (let i = 0; i < 26; i++) flies.push({ x: rnd() * W, y: H * (0.6 + rnd() * 0.36), ph: rnd() * TAU, sp: 0.3 + rnd() * 0.7 });
    for (let x = -10; x < W + 10; x += 5 + rnd() * 6) blades.push({ x, h: 8 + rnd() * 20, ph: rnd() * TAU, flower: rnd() < 0.07 });
    for (let i = 0; i < 12; i++) petals.push({ x: rnd() * W, y: rnd() * H, s: 3 + rnd() * 5, ph: rnd() * TAU, v: 20 + rnd() * 30 });
  }

  /* ---------- drawing ---------- */

  // A boy in silhouette, seen from the side, knees drawn up, face lifted to the sky.
  function drawBoy(t, alpha) {
    const s = boy.s, breathe = Math.sin(t * 1.5) * 1.2, tilt = 0.5 + Math.sin(t * 0.5) * 0.05;   // chin lifted toward her eyes
    const light = theme.accent, dark = '#0d0820';
    const limb = (pts, width) => { ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.stroke(); };
    const figure = () => {
      // scarf streaming behind him in the wind
      ctx.beginPath();
      ctx.moveTo(6, -82 + breathe);
      for (let i = 1; i <= 8; i++) ctx.lineTo(6 + i * 8, -82 + breathe + Math.sin(t * 3 + i * 0.8) * (1 + i * 0.9) + i * 1.2);
      for (let i = 8; i >= 1; i--) ctx.lineTo(6 + i * 8, -74 + breathe + Math.sin(t * 3 + i * 0.8 + 0.5) * (1 + i * 0.9) + i * 1.6);
      ctx.closePath(); ctx.fill();
      limb([[0, -4], [6, -44 + breathe * 0.5], [3, -80 + breathe]], 32);                 // back and chest
      limb([[0, -6], [-52, -42], [-70, -2]], 17);                                        // thigh and shin
      limb([[-70, -2], [-90, -1]], 13);                                                  // foot
      limb([[-6, -10], [-46, -30], [-62, -2]], 15);                                      // far leg
      limb([[-2, -72 + breathe], [-28, -42 + breathe * 0.6], [-52, -46]], 12);           // arm resting on the knee
      limb([[3, -84 + breathe], [0, -98 + breathe]], 13);                                // neck
      ctx.save();
      ctx.translate(-1, -112 + breathe); ctx.rotate(tilt);
      ctx.beginPath(); ctx.arc(0, 0, 19, 0, TAU); ctx.fill();                             // head
      ctx.beginPath(); ctx.moveTo(-17, -4); ctx.lineTo(-24, 1); ctx.lineTo(-17, 5); ctx.fill();     // nose
      ctx.beginPath();                                                                    // hair, lifted a little by the wind
      ctx.moveTo(-14, -14);
      ctx.quadraticCurveTo(-4, -30 + Math.sin(t * 2.4) * 1.5, 12, -22);
      ctx.quadraticCurveTo(26 + Math.sin(t * 2.8) * 2, -12, 21, 6);
      ctx.quadraticCurveTo(12, -8, -14, -14);
      ctx.fill();
      ctx.restore();
    };
    ctx.save();
    ctx.translate(boy.x, boy.y); ctx.scale(s, s);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.globalAlpha = alpha * 0.75; ctx.strokeStyle = ctx.fillStyle = light;       // light from the eyes catches his outline
    ctx.save(); ctx.translate(-1.8, -1.8); figure(); ctx.restore();
    ctx.globalAlpha = alpha; ctx.strokeStyle = ctx.fillStyle = dark;
    figure();
    ctx.restore();
  }

  function heartPath(x, y, s) {
    ctx.beginPath();
    ctx.moveTo(x, y + s * 0.35);
    ctx.bezierCurveTo(x - s * 1.1, y - s * 0.45, x - s * 0.5, y - s * 1.1, x, y - s * 0.45);
    ctx.bezierCurveTo(x + s * 0.5, y - s * 1.1, x + s * 1.1, y - s * 0.45, x, y + s * 0.35);
  }

  function frame(now) {
    if (!running) return;
    const t = (now - t0) / 1000, dt = 1 / 60;
    if (drawn < queue.length) writeSome(2500);
    reveal(t);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.setTransform(dpr * view.z, 0, 0, dpr * view.z, dpr * (W / 2 - view.x * view.z), dpr * (H / 2 - view.y * view.z));

    // night sky
    const sky = ctx.createLinearGradient(0, 0, 0, H * 0.9);
    sky.addColorStop(0, '#070618'); sky.addColorStop(0.45, theme.sky[0]); sky.addColorStop(0.8, theme.sky[1]); sky.addColorStop(1, theme.sky[2]);
    ctx.fillStyle = sky; ctx.fillRect(-W, -H, W * 3, H * 3);
    ctx.fillStyle = '#fff';
    for (const s of stars) { ctx.globalAlpha = 0.2 + 0.6 * (0.5 + 0.5 * Math.sin(t * 1.5 + s.ph)); ctx.fillRect(s.x, s.y, s.r, s.r); }
    ctx.globalAlpha = 1;
    if (!meteor && t > nextMeteor) { meteor = { x: W * (0.1 + rnd() * 0.5), y: H * (0.02 + rnd() * 0.1), life: 0 }; nextMeteor = t + 5 + rnd() * 6; }
    if (meteor) {
      meteor.life += dt; meteor.x += W * 0.6 * dt; meteor.y += H * 0.18 * dt;
      const a = Math.sin(clamp(meteor.life / 0.9, 0, 1) * Math.PI), tail = ctx.createLinearGradient(meteor.x, meteor.y, meteor.x - W * 0.1, meteor.y - H * 0.03);
      tail.addColorStop(0, 'rgba(255,255,255,' + a + ')'); tail.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.strokeStyle = tail; ctx.lineWidth = 2; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(meteor.x, meteor.y); ctx.lineTo(meteor.x - W * 0.1, meteor.y - H * 0.03); ctx.stroke();
      if (meteor.life > 0.9) meteor = null;
    }

    // her eyes
    const float = Math.sin(t * 0.6) * 4, open = smooth(1.6, 4, t), pulse = 0.9 + 0.1 * Math.sin(t * 1.1);
    const cx = eye.x + eye.w / 2, cy = eye.y + eye.h / 2 + float;
    ctx.save(); ctx.translate(cx, cy); ctx.scale(1, clamp(eye.h / eye.w, 0.45, 1));
    const halo = ctx.createRadialGradient(0, 0, eye.w * 0.1, 0, 0, eye.w * 0.72);
    halo.addColorStop(0, theme.glow); halo.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.globalAlpha = 0.34 * open * pulse; ctx.fillStyle = halo; ctx.fillRect(-eye.w, -eye.w, eye.w * 2, eye.w * 2);
    ctx.restore();
    const close = smooth(1.6, 4, view.z);
    ctx.globalAlpha = 0.36 * smooth(3, 9, t) * (1 - close * 0.75);
    ctx.drawImage(under, eye.x, eye.y + float, eye.w, eye.h);
    ctx.globalAlpha = 1;
    ctx.drawImage(shown, eye.x, eye.y + float, eye.w, eye.h);

    // hearts rising from him to her eyes
    if (t > nextHeart) { nextHeart = t + 1.4 + rnd() * 1.6; hearts.push({ life: 0, sway: rnd() * TAU, s: 4 + rnd() * 5, tx: cx + (rnd() - 0.5) * eye.w * 0.5 }); }
    const hx = boy.x - 2 * boy.s, hy = boy.y - 128 * boy.s;
    for (let i = hearts.length - 1; i >= 0; i--) {
      const h = hearts[i];
      h.life += dt / 5;
      if (h.life >= 1) { hearts.splice(i, 1); continue; }
      const e = h.life, x = lerp(hx, h.tx, e * e) + Math.sin(t * 2 + h.sway) * 10 * (1 - e), y = lerp(hy, cy, e);
      ctx.globalAlpha = Math.sin(e * Math.PI) * 0.9; ctx.fillStyle = '#ff6fa8';
      heartPath(x, y, h.s * (0.6 + e)); ctx.fill();
    }
    ctx.globalAlpha = 1;

    // the hill, its grass and flowers
    const rise = smooth(0.2, 2.2, t);
    ctx.fillStyle = '#0d0820';
    ctx.beginPath(); ctx.moveTo(-W, H * 2);
    for (let x = -W; x <= W * 2; x += 16) ctx.lineTo(x, hillY(clamp(x, 0, W)) + (1 - rise) * 60);
    ctx.lineTo(W * 2, H * 2); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#0d0820'; ctx.lineCap = 'round';
    for (const b of blades) {
      const y = hillY(b.x) + (1 - rise) * 60, lean = Math.sin(t * 1.6 + b.ph + b.x * 0.01) * 5 + 3;
      ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(b.x, y + 3); ctx.quadraticCurveTo(b.x + lean * 0.4, y - b.h * 0.6, b.x + lean, y - b.h); ctx.stroke();
      if (b.flower) { ctx.fillStyle = theme.accent; ctx.globalAlpha = 0.85; ctx.beginPath(); ctx.arc(b.x + lean, y - b.h - 2, 3.2, 0, TAU); ctx.fill(); ctx.globalAlpha = 1; }
    }
    drawBoy(t, smooth(0.8, 2.6, t));

    // his name
    const named = smooth(2.2, 3.6, t);
    if (opts.boyName && named > 0) {
      ctx.globalAlpha = named; ctx.textAlign = 'center'; ctx.fillStyle = '#fff';
      ctx.shadowColor = theme.accent; ctx.shadowBlur = 14;
      ctx.font = Math.round(30 * boy.s) + 'px "Great Vibes", "Segoe Script", cursive';
      ctx.fillText(opts.boyName, boy.x - 2 * boy.s, boy.y - 150 * boy.s - (1 - named) * 10);
      ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    }

    // fireflies and drifting petals
    for (const f of flies) {
      const x = f.x + Math.sin(t * f.sp + f.ph) * 30, y = f.y + Math.cos(t * f.sp * 0.8 + f.ph) * 16;
      const a = 0.25 + 0.75 * Math.abs(Math.sin(t * 1.3 * f.sp + f.ph));
      const g = ctx.createRadialGradient(x, y, 0, x, y, 7);
      g.addColorStop(0, 'rgba(255,240,170,' + a + ')'); g.addColorStop(1, 'rgba(255,240,170,0)');
      ctx.fillStyle = g; ctx.fillRect(x - 7, y - 7, 14, 14);
    }
    for (const p of petals) {
      p.x += p.v * dt; p.y += p.v * 0.3 * dt;
      if (p.x > W + 20) { p.x = -20; p.y = rnd() * H * 0.8; }
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(t * 1.2 + p.ph); ctx.scale(1, 0.4 + 0.6 * Math.abs(Math.sin(t * 2 + p.ph)));
      ctx.globalAlpha = 0.7; ctx.fillStyle = theme.accent; ctx.beginPath(); ctx.ellipse(0, 0, p.s, p.s * 0.6, 0, 0, TAU); ctx.fill(); ctx.restore();
    }
    ctx.globalAlpha = 1;

    if (!done && t > 9.5) { done = true; opts.onDone(); }
    raf = requestAnimationFrame(frame);
  }

  /* ---------- zooming in to read ---------- */

  const pointers = new Map();
  let pinch = 0;
  const limit = () => {
    view.z = clamp(view.z, 1, 9);
    const mx = (W / 2) * (1 - 1 / view.z), my = (H / 2) * (1 - 1 / view.z);
    view.x = clamp(view.x, W / 2 - mx, W / 2 + mx); view.y = clamp(view.y, H / 2 - my, H / 2 + my);
  };
  function zoomAt(sx, sy, factor) {
    const wx = view.x + (sx - W / 2) / view.z, wy = view.y + (sy - H / 2) / view.z;
    view.z = clamp(view.z * factor, 1, 9);
    view.x = wx - (sx - W / 2) / view.z; view.y = wy - (sy - H / 2) / view.z;
    limit();
  }
  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); pinch = 0; });
  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    if (pointers.size === 1) { view.x -= (e.clientX - p.x) / view.z; view.y -= (e.clientY - p.y) / view.z; limit(); }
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
  canvas.addEventListener('dblclick', (e) => zoomAt(e.clientX, e.clientY, view.z > 1.5 ? 1 / view.z : 3));
  addEventListener('keydown', (e) => {
    if (!running) return;
    if (e.key === '+' || e.key === '=') zoomAt(W / 2, eye.y + eye.h / 2, 1.4);
    else if (e.key === '-') zoomAt(W / 2, H / 2, 1 / 1.4);
  });
  addEventListener('resize', () => { if (running) { resize(); limit(); } });

  return {
    async open() {
      try { await document.fonts.load('600 20px "Cormorant Garamond"'); await document.fonts.load('30px "Great Vibes"'); } catch { /* system fonts will do */ }
      buildEyes();
      resize();
      view = { z: 1, x: W / 2, y: H / 2 };
      hearts.length = 0; done = false; nextHeart = 4; nextMeteor = 3; meteor = null;
      stage.hidden = false;
      requestAnimationFrame(() => stage.classList.add('open'));
      running = true; t0 = performance.now();
      raf = requestAnimationFrame(frame);
    },
    close() {
      running = false; cancelAnimationFrame(raf);
      stage.classList.remove('open');
      setTimeout(() => { stage.hidden = true; }, 500);
    },
    zoom(factor) { zoomAt(W / 2, eye.y + eye.h / 2, factor); },
    reset() { view = { z: 1, x: W / 2, y: H / 2 }; }
  };
}
