/*
 * Garden Letter — a small website with an admin panel.
 * No dependencies: run with `node server.js` (Node 18 or newer).
 *
 * Public site:  http://localhost:3000/
 * Admin panel:  http://localhost:3000/admin
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 3000;
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const ADMIN_FILE = path.join(DATA_DIR, 'admin.json');
const ANSWERS_FILE = path.join(DATA_DIR, 'answers.json');
const SESSION_HOURS = 12;
const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const MAX_PHOTOS = 8;
const MAX_MUSIC_BYTES = 15 * 1024 * 1024;
const PHOTOS_DIR = path.join(DATA_DIR, 'photos');
const PHOTOS_FILE = path.join(DATA_DIR, 'photos.json');
const MUSIC_FILE = path.join(DATA_DIR, 'music.mp3');

fs.mkdirSync(PHOTOS_DIR, { recursive: true });

/* ---------- content ---------- */

const DEFAULTS = {
  theme: 'twilight',
  pageTitle: 'For you',
  startTitle: 'A garden is waiting for you',
  startButton: 'Tap to begin',
  headline: 'My favourite part of 2027 is you',
  subtitle: 'A new year, a million dreams, and just one wish — to have you by my side through it all. ❤️',
  replayLabel: 'Replay',
  letterLabel: 'Read letter',
  secretTitle: 'A little secret',
  secretLabel: 'Enter the 4-digit code',
  secretHint: 'The year I want to spend making beautiful memories with you ❤️',
  openLabel: 'Open letter',
  wrongCode: 'Not quite — try again.',
  code: '2027',
  letterGreeting: 'Dear You,',
  letterBody: [
    'Happy New Year! ❤️',
    'Before the fireworks fade and the year gets busy, I wanted to plant something for you — a garden that never wilts, and a few words I do not say often enough.',
    'Thank you for the ordinary days. For the long calls, the shared snacks, the jokes nobody else understands. Somehow you made all of them feel like something worth keeping.',
    'I do not know everything this year will bring. I only know I want to meet it standing next to you.',
    'So here is to us, and to every small beautiful thing still waiting for us.'
  ].join('\n\n'),
  letterSignature: 'Yours, always',
  nextLabel: 'Next',
  askTitle: 'Who do you want to be together with in 2027?',
  askNote: 'One name only — not family, friends or relatives.',
  askPlaceholder: 'Type the name here',
  askButton: 'Next for magic ✨',
  flowerPhrase: 'I love you',
  flowerLanguages: true,
  flowerIntro: 'Look closely — read what this flower is made of',
  finalLine: '{name} — together in 2027, and every year after ❤️',
  gazeNext: 'One more thing…',
  tripNext: 'Next',
  tripTitle: 'One last question',
  tripNameLabel: 'What is your name?',
  tripQuestion: 'Where would you like to go tonight?',
  sleepLabel: 'Sleep',
  parisLabel: 'Paris',
  sleepMessage: 'Happy New Year. Goodnight ❤️',
  sleepBack: 'Choose again',
  proposeLine: 'Will you be my partner?',
  yesLine: 'She said yes ❤️',
  boyName: '',
  gazeLine: 'I could look into these eyes forever.',
  gazeSentences: [
    'I could get lost in your eyes and never ask for the way back.',
    'Your eyes are my favourite place to rest.',
    'When you look at me, the whole world goes quiet.',
    'In your eyes I found my home.',
    'Every time you smile, your eyes smile first.',
    'I would know your eyes anywhere, in any lifetime.',
    'Your eyes hold the softest light I have ever seen.',
    'Look at me like that forever.',
    'You are the most beautiful thing my eyes have ever seen.',
    'One look from you and my whole day is made.',
    'Your eyes say what words never could.',
    'I fall in love again every time our eyes meet.'
  ].join('\n'),
  photoFocus: 35
};

const TEXT_LIMITS = {
  pageTitle: 80, startTitle: 100, startButton: 30, headline: 120, subtitle: 300, replayLabel: 30, letterLabel: 30,
  secretTitle: 60, secretLabel: 80, secretHint: 200, openLabel: 30, wrongCode: 100,
  letterGreeting: 80, letterBody: 6000, letterSignature: 80,
  nextLabel: 30, askTitle: 140, askNote: 160, askPlaceholder: 60, askButton: 40,
  flowerPhrase: 40, flowerIntro: 120, finalLine: 160,
  gazeNext: 40, boyName: 40, gazeLine: 160, gazeSentences: 3000,
  tripNext: 30, tripTitle: 80, tripNameLabel: 80, tripQuestion: 120, sleepLabel: 30, parisLabel: 30,
  sleepMessage: 160, sleepBack: 30, proposeLine: 120, yesLine: 80
};

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
function writeJson(file, value) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
  fs.renameSync(tmp, file);
}
function getSettings() {
  return Object.assign({}, DEFAULTS, readJson(SETTINGS_FILE, {}));
}
function cleanSettings(input) {
  const current = getSettings();
  const out = {};
  for (const key of Object.keys(TEXT_LIMITS)) {
    const v = input[key];
    out[key] = typeof v === 'string' ? v.slice(0, TEXT_LIMITS[key]).trim() : current[key];
  }
  out.theme = typeof input.theme === 'string' && /^[a-z0-9-]{1,30}$/.test(input.theme) ? input.theme : current.theme;
  out.flowerLanguages = typeof input.flowerLanguages === 'boolean' ? input.flowerLanguages : current.flowerLanguages;
  out.code = typeof input.code === 'string' ? input.code.replace(/\D/g, '').slice(0, 8) : current.code;
  const focus = Number(input.photoFocus);
  out.photoFocus = Number.isFinite(focus) ? Math.max(0, Math.min(100, Math.round(focus))) : current.photoFocus;
  return out;
}

/* ---------- photo ---------- */

const PHOTO_TYPES = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

function sniffImage(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 8 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 12 && buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') return 'webp';
  return null;
}
// Photos live in data/photos; data/photos.json keeps their order. The first one is the main portrait.
function getPhotos() {
  return readJson(PHOTOS_FILE, []).filter((p) => fs.existsSync(path.join(PHOTOS_DIR, p.file)));
}
function publicPhotos() { return getPhotos().map((p) => ({ id: p.id })); }
(function adoptOldPhoto() {
  for (const ext of Object.keys(PHOTO_TYPES)) {
    const old = path.join(DATA_DIR, 'photo.' + ext);
    if (!fs.existsSync(old)) continue;
    const id = crypto.randomBytes(6).toString('hex');
    fs.renameSync(old, path.join(PHOTOS_DIR, id + '.' + ext));
    writeJson(PHOTOS_FILE, [{ id, file: id + '.' + ext, type: PHOTO_TYPES[ext] }].concat(getPhotos()));
  }
})();
function eyesFile() {
  for (const ext of Object.keys(PHOTO_TYPES)) { const f = path.join(DATA_DIR, 'eyes.' + ext); if (fs.existsSync(f)) return { file: f, type: PHOTO_TYPES[ext], version: Math.round(fs.statSync(f).mtimeMs) }; }
  return null;
}
function removeEyes() {
  for (const ext of Object.keys(PHOTO_TYPES)) { try { fs.unlinkSync(path.join(DATA_DIR, 'eyes.' + ext)); } catch { /* not there */ } }
}
function musicVersion() {
  try { return Math.round(fs.statSync(MUSIC_FILE).mtimeMs); } catch { return 0; }
}
function sniffMp3(buf) {
  return buf.length > 4 && (buf.slice(0, 3).toString() === 'ID3' || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0));
}
// Audio players ask for byte ranges, so serve them.
function sendRanged(req, res, file, type) {
  let size;
  try { size = fs.statSync(file).size; } catch { return send(res, 404, 'Not found', { 'Content-Type': 'text/plain' }); }
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  let start = 0, end = size - 1, status = 200;
  if (m && (m[1] || m[2])) {
    start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (start > end || start >= size) return send(res, 416, '', { 'Content-Range': 'bytes */' + size });
    status = 206;
  }
  const headers = Object.assign({}, SECURITY_HEADERS, { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1, 'Cache-Control': 'no-cache' });
  if (status === 206) headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + size;
  res.writeHead(status, headers);
  fs.createReadStream(file, { start, end }).pipe(res);
}

/* ---------- admin password + sessions ---------- */

function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}
function adminIsSetUp() {
  return Boolean(process.env.ADMIN_PASSWORD) || Boolean(readJson(ADMIN_FILE, null));
}
function checkPassword(password) {
  if (typeof password !== 'string' || !password) return false;
  const saved = readJson(ADMIN_FILE, null);
  if (saved) {
    const a = Buffer.from(hashPassword(password, saved.salt), 'hex');
    const b = Buffer.from(saved.hash, 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  if (process.env.ADMIN_PASSWORD) {
    const a = crypto.createHash('sha256').update(password).digest();
    const b = crypto.createHash('sha256').update(process.env.ADMIN_PASSWORD).digest();
    return crypto.timingSafeEqual(a, b);
  }
  return false;
}
function savePassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  writeJson(ADMIN_FILE, { salt, hash: hashPassword(password, salt) });
}

const sessions = new Map(); // token -> expiry time
function newSession() {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, Date.now() + SESSION_HOURS * 3600 * 1000);
  return token;
}
function readCookie(req, name) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}
function isLoggedIn(req) {
  const token = readCookie(req, 'sid');
  const expiry = token && sessions.get(token);
  if (!expiry) return false;
  if (expiry < Date.now()) { sessions.delete(token); return false; }
  return true;
}
function sessionCookie(req, token, maxAge) {
  const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  return `sid=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure}`;
}

/* ---------- simple rate limiting ---------- */

const attempts = new Map(); // key -> { count, resetAt }
function clientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  return (fwd ? String(fwd).split(',')[0].trim() : req.socket.remoteAddress) || 'unknown';
}
function tooMany(key, limit, windowMs) {
  const now = Date.now();
  let entry = attempts.get(key);
  if (!entry || entry.resetAt < now) { entry = { count: 0, resetAt: now + windowMs }; attempts.set(key, entry); }
  entry.count += 1;
  return entry.count > limit;
}
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of attempts) if (v.resetAt < now) attempts.delete(k);
  for (const [k, v] of sessions) if (v < now) sessions.delete(k);
}, 60 * 1000).unref();

/* ---------- Paris: one shared room for the visitor and the admin ---------- */

const room = {
  trip: null,                          // { name, token, at } once she has chosen Paris
  pos: { user: null, admin: null },    // last known { x, z, ry, mv, lead }
  streams: { user: new Set(), admin: new Set() },
  holding: false, handAsk: false, seated: { user: false, admin: false }, proposal: 'none'
};
function roomState() {
  return {
    userName: room.trip ? room.trip.name : '', adminName: getSettings().boyName || 'Me',
    online: { user: room.streams.user.size > 0, admin: room.streams.admin.size > 0 },
    holding: room.holding, handAsk: room.handAsk, seated: room.seated, proposal: room.proposal, pos: room.pos
  };
}
function roomSend(role, event, data) {
  const text = 'event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n';
  for (const res of room.streams[role]) res.write(text);
}
function roomBroadcast() { const s = roomState(); roomSend('user', 'state', s); roomSend('admin', 'state', s); }
function roomRole(req, url, body) {
  const role = (body && body.role) || url.searchParams.get('role');
  if (role === 'admin') return isLoggedIn(req) ? 'admin' : null;
  if (role !== 'user' || !room.trip) return null;
  const given = Buffer.from(String(readCookie(req, 'trip') || '')), want = Buffer.from(room.trip.token);   // her key lives in a cookie, never in a URL
  return given.length === want.length && crypto.timingSafeEqual(given, want) ? 'user' : null;
}
setInterval(() => { for (const r of ['user', 'admin']) for (const res of room.streams[r]) res.write(': keep-alive\n\n'); }, 20000).unref();

/* ---------- http helpers ---------- */

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.json': 'application/json', '.woff2': 'font/woff2'
};
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'SAMEORIGIN'
};

function send(res, status, body, headers) {
  res.writeHead(status, Object.assign({}, SECURITY_HEADERS, headers));
  res.end(body);
}
function sendJson(res, status, value, headers) {
  send(res, status, JSON.stringify(value), Object.assign({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, headers));
}
function sendFile(res, file, type, cache) {
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, 'Not found', { 'Content-Type': 'text/plain' });
    send(res, 200, data, { 'Content-Type': type, 'Cache-Control': cache || 'no-cache' });
  });
}
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) { reject(new Error('too large')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
async function readJsonBody(req) {
  if (!String(req.headers['content-type'] || '').startsWith('application/json')) throw new Error('json expected');
  const body = await readBody(req, 200 * 1024);
  const value = JSON.parse(body.toString('utf8') || '{}');
  if (!value || typeof value !== 'object') throw new Error('object expected');
  return value;
}

/* ---------- routes ---------- */

async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const route = req.method + ' ' + url.pathname;

  // Pages
  if (route === 'GET /') return sendFile(res, path.join(PUBLIC_DIR, 'index.html'), MIME['.html']);
  if (route === 'GET /admin') return sendFile(res, path.join(PUBLIC_DIR, 'admin.html'), MIME['.html']);

  // Photos and music
  const photoMatch = /^\/photo\/([a-f0-9]{12})$/.exec(url.pathname);
  if (req.method === 'GET' && (photoMatch || url.pathname === '/photo')) {
    const photos = getPhotos();
    const photo = photoMatch ? photos.find((p) => p.id === photoMatch[1]) : photos[0];
    if (!photo) return send(res, 404, 'Not found', { 'Content-Type': 'text/plain' });
    return sendFile(res, path.join(PHOTOS_DIR, photo.file), photo.type, photoMatch ? 'private, max-age=86400' : 'no-cache');
  }
  if (route === 'GET /music') return sendRanged(req, res, MUSIC_FILE, 'audio/mpeg');
  if (route === 'GET /eyes') {
    const eyes = eyesFile();
    if (!eyes) return send(res, 404, 'Not found', { 'Content-Type': 'text/plain' });
    return sendFile(res, eyes.file, eyes.type, 'no-cache');
  }

  // Public content: everything except the letter and the code
  if (route === 'GET /api/content') {
    const s = getSettings();
    return sendJson(res, 200, {
      theme: s.theme, pageTitle: s.pageTitle, startTitle: s.startTitle, startButton: s.startButton, headline: s.headline, subtitle: s.subtitle,
      replayLabel: s.replayLabel, letterLabel: s.letterLabel, secretTitle: s.secretTitle,
      secretLabel: s.secretLabel, secretHint: s.secretHint, openLabel: s.openLabel,
      wrongCode: s.wrongCode, codeLength: s.code.length, photoFocus: s.photoFocus,
      nextLabel: s.nextLabel, askTitle: s.askTitle, askNote: s.askNote, askPlaceholder: s.askPlaceholder,
      askButton: s.askButton, flowerPhrase: s.flowerPhrase, flowerLanguages: s.flowerLanguages, flowerIntro: s.flowerIntro, finalLine: s.finalLine,
      tripNext: s.tripNext, tripTitle: s.tripTitle, tripNameLabel: s.tripNameLabel, tripQuestion: s.tripQuestion,
      sleepLabel: s.sleepLabel, parisLabel: s.parisLabel, sleepMessage: s.sleepMessage, sleepBack: s.sleepBack,
      proposeLine: s.proposeLine, yesLine: s.yesLine,
      gazeNext: s.gazeNext, boyName: s.boyName, gazeLine: s.gazeLine, gazeSentences: s.gazeSentences,
      photos: publicPhotos(), musicVersion: musicVersion(), eyesVersion: (eyesFile() || { version: 0 }).version
    });
  }

  // The letter is only sent after the right code
  if (route === 'POST /api/unlock') {
    if (tooMany('unlock:' + clientIp(req), 12, 60 * 1000)) return sendJson(res, 429, { error: 'Too many tries. Wait a minute.' });
    const body = await readJsonBody(req);
    const s = getSettings();
    if (s.code && String(body.code || '') !== s.code) return sendJson(res, 403, { error: s.wrongCode });
    return sendJson(res, 200, { greeting: s.letterGreeting, body: s.letterBody, signature: s.letterSignature });
  }

  // The name typed after the letter: saved so the admin can read it
  if (route === 'POST /api/answer') {
    if (tooMany('answer:' + clientIp(req), 10, 10 * 60 * 1000)) return sendJson(res, 429, { error: 'Please wait a little and try again.' });
    const body = await readJsonBody(req);
    const name = String(body.name || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!name) return sendJson(res, 400, { error: 'Please type a name.' });
    const answers = readJson(ANSWERS_FILE, []);
    answers.push({ id: crypto.randomBytes(6).toString('hex'), name, at: new Date().toISOString() });
    writeJson(ANSWERS_FILE, answers.slice(-500));
    return sendJson(res, 200, { ok: true, name });
  }

  // Her name and where she wants to go. Paris opens the shared room and hands her a key to it.
  if (route === 'POST /api/trip') {
    if (tooMany('trip:' + clientIp(req), 12, 10 * 60 * 1000)) return sendJson(res, 429, { error: 'Please wait a little and try again.' });
    const body = await readJsonBody(req);
    const name = String(body.name || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
    const choice = body.choice === 'paris' ? 'paris' : body.choice === 'sleep' ? 'sleep' : null;
    if (!name) return sendJson(res, 400, { error: 'Please type your name.' });
    if (!choice) return sendJson(res, 400, { error: 'Please choose one.' });
    const answers = readJson(ANSWERS_FILE, []);
    answers.push({ id: crypto.randomBytes(6).toString('hex'), name, choice, at: new Date().toISOString() });
    writeJson(ANSWERS_FILE, answers.slice(-500));
    if (choice !== 'paris') return sendJson(res, 200, { ok: true });
    for (const res2 of room.streams.user) res2.end();
    room.trip = { name, token: crypto.randomBytes(24).toString('hex'), at: Date.now() };
    room.pos.user = null; room.holding = false; room.handAsk = false; room.seated = { user: false, admin: false }; room.proposal = 'none';
    roomBroadcast();
    const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
    return sendJson(res, 200, { ok: true, paris: true }, { 'Set-Cookie': 'trip=' + room.trip.token + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200' + secure });
  }
  if (route === 'GET /paris') return sendFile(res, path.join(PUBLIC_DIR, 'paris.html'), MIME['.html']);
  if (route === 'GET /api/paris/events') {
    const role = roomRole(req, url);
    if (!role) return sendJson(res, 403, { error: 'This door to Paris is closed. Start again from the garden.' });
    res.writeHead(200, Object.assign({}, SECURITY_HEADERS, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no', Connection: 'keep-alive' }));
    res.write('retry: 2000\n\n');
    room.streams[role].add(res);
    req.on('close', () => {
      room.streams[role].delete(res);
      if (!room.streams[role].size) { room.holding = false; room.handAsk = false; room.seated[role] = false; if (room.proposal === 'asked') room.proposal = 'none'; }
      roomBroadcast();
    });
    return roomBroadcast();
  }
  if (route === 'POST /api/paris/move') {
    const body = await readJsonBody(req), role = roomRole(req, url, body);
    if (!role) return sendJson(res, 403, { error: 'Not in Paris.' });
    const n = (v, lim) => (Number.isFinite(Number(v)) ? Math.max(-lim, Math.min(lim, Number(v))) : 0);
    const p = { x: n(body.x, 80), z: n(body.z, 80), ry: n(body.ry, 10), mv: Boolean(body.mv), lead: Boolean(body.lead) };
    room.pos[role] = p;
    roomSend(role === 'user' ? 'admin' : 'user', 'pos', Object.assign({ role }, p));
    return sendJson(res, 200, { ok: true });
  }
  if (route === 'POST /api/paris/action') {
    const body = await readJsonBody(req), role = roomRole(req, url, body), both = room.streams.user.size > 0 && room.streams.admin.size > 0;
    if (!role) return sendJson(res, 403, { error: 'Not in Paris.' });
    const type = body.type;
    if (type === 'askHand' && role === 'admin' && both && !room.holding) room.handAsk = true;
    else if (type === 'answerHand' && role === 'user' && room.handAsk) { room.handAsk = false; room.holding = Boolean(body.yes); if (room.holding) room.seated = { user: false, admin: false }; roomSend('admin', 'note', { kind: 'hand', yes: room.holding }); }
    else if (type === 'letGo') room.holding = false;
    else if (type === 'sit') { room.seated[role] = true; room.holding = false; }
    else if (type === 'stand') room.seated[role] = false;
    else if (type === 'propose' && role === 'admin' && both) { room.proposal = 'asked'; room.holding = false; room.seated = { user: false, admin: false }; }
    else if (type === 'answerPropose' && role === 'user' && room.proposal === 'asked') { room.proposal = body.yes ? 'yes' : 'no'; roomSend('admin', 'note', { kind: 'propose', yes: Boolean(body.yes) }); }
    else return sendJson(res, 400, { error: 'That is not possible right now.' });
    roomBroadcast();
    return sendJson(res, 200, { ok: true });
  }

  // Admin: state, first-time setup, login, logout
  if (route === 'GET /api/admin/state') {
    return sendJson(res, 200, { setUp: adminIsSetUp(), loggedIn: isLoggedIn(req) });
  }
  if (route === 'POST /api/admin/setup') {
    if (adminIsSetUp()) return sendJson(res, 409, { error: 'An admin password already exists.' });
    const body = await readJsonBody(req);
    if (typeof body.password !== 'string' || body.password.length < 8) return sendJson(res, 400, { error: 'Use at least 8 characters.' });
    savePassword(body.password);
    return sendJson(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(req, newSession(), SESSION_HOURS * 3600) });
  }
  if (route === 'POST /api/admin/login') {
    if (tooMany('login:' + clientIp(req), 6, 10 * 60 * 1000)) return sendJson(res, 429, { error: 'Too many attempts. Try again in 10 minutes.' });
    const body = await readJsonBody(req);
    if (!checkPassword(body.password)) return sendJson(res, 401, { error: 'Wrong password.' });
    attempts.delete('login:' + clientIp(req));
    return sendJson(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(req, newSession(), SESSION_HOURS * 3600) });
  }
  if (route === 'POST /api/admin/logout') {
    const token = readCookie(req, 'sid');
    if (token) sessions.delete(token);
    return sendJson(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(req, '', 0) });
  }

  // Admin: everything below needs a login
  if (url.pathname.startsWith('/api/admin/')) {
    if (!isLoggedIn(req)) return sendJson(res, 401, { error: 'Please log in.' });

    if (route === 'GET /api/admin/settings') {
      return sendJson(res, 200, Object.assign(getSettings(), { photos: publicPhotos(), musicVersion: musicVersion(), maxPhotos: MAX_PHOTOS, eyesVersion: (eyesFile() || { version: 0 }).version }));
    }
    if (route === 'PUT /api/admin/settings') {
      const next = cleanSettings(await readJsonBody(req));
      writeJson(SETTINGS_FILE, next);
      return sendJson(res, 200, { ok: true });
    }
    if (route === 'POST /api/admin/photo') {
      let data;
      try { data = await readBody(req, MAX_PHOTO_BYTES); } catch { return sendJson(res, 413, { error: 'That picture is too large (8 MB max).' }); }
      const ext = sniffImage(data);
      if (!ext) return sendJson(res, 400, { error: 'Please upload a JPG, PNG or WebP picture.' });
      const photos = getPhotos();
      if (photos.length >= MAX_PHOTOS) return sendJson(res, 400, { error: 'You can keep up to ' + MAX_PHOTOS + ' pictures. Remove one first.' });
      const id = crypto.randomBytes(6).toString('hex');
      fs.writeFileSync(path.join(PHOTOS_DIR, id + '.' + ext), data);
      writeJson(PHOTOS_FILE, photos.concat([{ id, file: id + '.' + ext, type: PHOTO_TYPES[ext] }]));
      return sendJson(res, 200, { ok: true, photos: publicPhotos() });
    }
    if (route === 'POST /api/admin/photo/main') {
      const photos = getPhotos(), id = url.searchParams.get('id');
      const chosen = photos.find((p) => p.id === id);
      if (!chosen) return sendJson(res, 404, { error: 'That picture is gone.' });
      writeJson(PHOTOS_FILE, [chosen].concat(photos.filter((p) => p.id !== id)));
      return sendJson(res, 200, { ok: true, photos: publicPhotos() });
    }
    if (route === 'POST /api/admin/eyes') {
      let data;
      try { data = await readBody(req, MAX_PHOTO_BYTES); } catch { return sendJson(res, 413, { error: 'That picture is too large (8 MB max).' }); }
      const ext = sniffImage(data);
      if (!ext) return sendJson(res, 400, { error: 'Please upload a JPG, PNG or WebP picture.' });
      removeEyes();
      fs.writeFileSync(path.join(DATA_DIR, 'eyes.' + ext), data);
      return sendJson(res, 200, { ok: true, eyesVersion: eyesFile().version });
    }
    if (route === 'DELETE /api/admin/eyes') {
      removeEyes();
      return sendJson(res, 200, { ok: true });
    }
    if (route === 'POST /api/admin/music') {
      let data;
      try { data = await readBody(req, MAX_MUSIC_BYTES); } catch { return sendJson(res, 413, { error: 'That file is too large (15 MB max).' }); }
      if (!sniffMp3(data)) return sendJson(res, 400, { error: 'Please upload an MP3 file.' });
      fs.writeFileSync(MUSIC_FILE, data);
      return sendJson(res, 200, { ok: true, musicVersion: musicVersion() });
    }
    if (route === 'DELETE /api/admin/music') {
      try { fs.unlinkSync(MUSIC_FILE); } catch { /* already gone */ }
      return sendJson(res, 200, { ok: true });
    }
    if (route === 'GET /api/admin/paris') {
      return sendJson(res, 200, { waiting: Boolean(room.trip), name: room.trip ? room.trip.name : '', at: room.trip ? room.trip.at : 0,
        userOnline: room.streams.user.size > 0, adminOnline: room.streams.admin.size > 0, proposal: room.proposal });
    }
    if (route === 'GET /api/admin/answers') {
      return sendJson(res, 200, { answers: readJson(ANSWERS_FILE, []).slice().reverse() });
    }
    if (route === 'DELETE /api/admin/answers') {
      const id = url.searchParams.get('id');
      writeJson(ANSWERS_FILE, id ? readJson(ANSWERS_FILE, []).filter((a) => a.id !== id) : []);
      return sendJson(res, 200, { ok: true });
    }
    if (route === 'DELETE /api/admin/photo') {
      const photos = getPhotos(), id = url.searchParams.get('id');
      const gone = photos.find((p) => p.id === id);
      if (gone) {
        try { fs.unlinkSync(path.join(PHOTOS_DIR, gone.file)); } catch { /* already gone */ }
        writeJson(PHOTOS_FILE, photos.filter((p) => p.id !== id));
      }
      return sendJson(res, 200, { ok: true, photos: publicPhotos() });
    }
    if (route === 'POST /api/admin/password') {
      const body = await readJsonBody(req);
      if (!checkPassword(body.current)) return sendJson(res, 401, { error: 'Current password is wrong.' });
      if (typeof body.next !== 'string' || body.next.length < 8) return sendJson(res, 400, { error: 'Use at least 8 characters.' });
      savePassword(body.next);
      return sendJson(res, 200, { ok: true });
    }
    return sendJson(res, 404, { error: 'Not found' });
  }

  // Static files from /public
  if (req.method === 'GET') {
    const file = path.normalize(path.join(PUBLIC_DIR, decodeURIComponent(url.pathname)));
    const type = MIME[path.extname(file).toLowerCase()];
    if (file.startsWith(PUBLIC_DIR + path.sep) && type) return sendFile(res, file, type);
  }
  return send(res, 404, 'Not found', { 'Content-Type': 'text/plain' });
}

http.createServer((req, res) => {
  handle(req, res).catch(() => {
    if (!res.headersSent) sendJson(res, 400, { error: 'Bad request' });
    else res.end();
  });
}).listen(PORT, () => {
  console.log('');
  console.log('  Garden Letter is running.');
  console.log('  Site:   http://localhost:' + PORT + '/');
  console.log('  Admin:  http://localhost:' + PORT + '/admin');
  if (!adminIsSetUp()) console.log('  First time? Open the admin page to choose your password.');
  console.log('');
});
