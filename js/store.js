/* Progress, puzzle selection and spaced review. Everything stays on the device. */
(function (root) {
'use strict';
const KEY = 'chess-trainer';
const DEF = { v: 1, started: false, rating: 400, peak: 400, played: 0, hist: [], days: {}, themes: {}, lessons: {}, review: [], seen: [], queue: [], first: 0, solved: 0, game: null, echo: null, bots: {}, lost: 0, coach: true, novice: false, cur: null, games: [], prof: [], level: 0, peeked: false,
  set: { pieces: 'plum', board: 'slate', music: 50, sfx: 70, speech: 100, track: 'mix', vibrate: true, source: 'mix', narrate: false, natural: true, voice: 'coach', deviceVoice: '', speed: 1, text: 'normal', confirm: false, rated: true } };
const PIECES = ['plum', 'espresso', 'charcoal', 'forest', 'rhosgfx', 'chessnut', 'celtic', 'fantasy', 'orbital', 'googly', 'ducks', 'snacks'];
const CHOICES = { pieces: PIECES, board: ['slate', 'wood', 'green', 'ice'], source: ['mix', 'real', 'gen'], track: ['mix', 'lofi', 'snow', 'tide', 'aug'], voice: ['coach', 'rookling', 'professor', 'queen', 'knight', 'giant', 'granny'], text: ['normal', 'large', 'huge'] };
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x), num = (x, lo, hi, d) => Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d;
const GAPS = [1, 3, 7, 16, 35], midnight = n => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d.getTime(); };
const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
/* A puzzle from storage, or null if it could not be played. */
function goodPuzzle(p) {
  try {
    if (!isObj(p) || typeof p.fen !== 'string' || !Array.isArray(p.moves) || p.moves.length < 2 || !Array.isArray(p.themes)) return null;
    const q = new root.Chess.Position(p.fen);
    for (const u of p.moves) { if (!UCI.test(u) || !q.moves().some(m => q.uci(m) === u)) return null; q.make(q.fromUci(u)); }
    return Object.assign({ id: String(p.id).slice(0, 40), fen: p.fen, moves: p.moves, rating: Math.round(num(p.rating, 100, 3500, 1000)), themes: p.themes.filter(t => /^\w+$/.test(t)) }, p.gen ? { gen: p.gen } : {});
  } catch (e) { return null; }
}
function goodGame(g, over) {
  try {
    if (!isObj(g) || !root.Bot.BOTS.some(b => b.id === g.bot) || !Array.isArray(g.moves)) return null;
    const q = new root.Chess.Position();
    for (const u of g.moves) { if (!UCI.test(u) || !q.moves().some(m => q.uci(m) === u)) return null; q.make(q.fromUci(u)); }
    const notes = {};
    if (isObj(g.notes)) for (const k in g.notes) { const x = g.notes[k]; if (+k < g.moves.length && isObj(x) && typeof x.head === 'string' && Array.isArray(x.text)) notes[+k] = { head: x.head, text: x.text.map(String), reply: UCI.test(x.reply) ? x.reply : undefined, loss: num(x.loss, 0, 1e5, 0), kind: /^\w+$/.test(x.kind) ? x.kind : undefined }; }
    const o = { bot: g.bot, you: g.you === -1 ? -1 : 1, moves: g.moves, notes };
    const a = g.an, nums = (l, n) => Array.isArray(l) && l.length === n && l.every(x => Number.isFinite(x) && Math.abs(x) <= 1500);
    if (over && isObj(a) && nums(a.ev, g.moves.length + 1) && nums(a.d, g.moves.length)) o.an = { ev: a.ev, d: a.d, op: String(a.op || '') };
    return over ? Object.assign(o, { result: ['win', 'loss', 'draw'].includes(g.result) ? g.result : 'draw', why: String(g.why || ''), when: num(g.when, 0, 9e12, 0) }) : Object.assign(o, { v: num(g.v, -1e5, 1e5, 0), undo: num(g.undo, 0, 1e4, 0), ok: num(g.ok, 0, 1e4, 0) });
  } catch (e) { return null; }
}
function goodProf(g) {
  if (!isObj(g) || !isObj(g.tags) || ![g.c, g.ph, g.kinds, g.slips, g.best, g.moves].every(Array.isArray) || !goodGame({ bot: g.bot, moves: g.moves })) return null;
  const N = x => num(x, -1e5, 1e5, 0), spot = l => l.filter(s => isObj(s) && +s.i < g.moves.length && +s.i >= 0).slice(0, 3).map(s => ({ t: String(s.t || ''), k: String(s.k || ''), u: String(s.u || ''), i: +s.i, s: N(s.s), loss: N(s.loss) }));
  const o = { ver: g.ver === 2 ? 2 : 1, id: num(g.id, 0, 9e12, 0), bot: g.bot, you: g.you === -1 ? -1 : 1, res: String(g.res), op: String(g.op || ''), tags: {}, c: [0, 1, 2, 3].map(i => N(g.c[i])), ph: [0, 1, 2].map(i => Array.isArray(g.ph[i]) ? [N(g.ph[i][0]), num(g.ph[i][1], 0, 1e6, 0)] : [0, 0]), kinds: g.kinds.map(String).slice(0, 3), slips: spot(g.slips), best: spot(g.best), moves: g.moves };
  for (const k of ['n', 'castle', 'queen', 'dev', 'chk', 'cap', 'trade', 'fwd', 'low', 'high']) o[k] = N(g[k]);
  for (const k in g.tags) if (/^\w+$/.test(k)) o.tags[k] = N(g.tags[k]);
  return o;
}
/* Saved or imported progress is never trusted: anything missing, damaged or unexpected falls back to a safe value. */
function clean(d) {
  const o = JSON.parse(JSON.stringify(DEF)); if (!isObj(d)) return o;
  const arr = k => Array.isArray(d[k]) ? d[k] : [], obj = k => isObj(d[k]) ? d[k] : {};
  for (const k of ['started', 'coach', 'novice', 'peeked']) if (typeof d[k] === 'boolean') o[k] = d[k];
  o.rating = Math.round(num(d.rating, 100, 3500, 400)); o.peak = Math.max(o.rating, Math.round(num(d.peak, 100, 3500, 400)));
  for (const k of ['played', 'solved', 'first', 'lost']) o[k] = Math.round(num(d[k], 0, 1e7, 0));
  o.first = Math.min(o.first, o.solved); o.echo = Number.isFinite(d.echo) ? num(d.echo, -100, 100, 0) : null;
  o.hist = arr('hist').filter(h => Array.isArray(h) && Number.isFinite(h[0]) && Number.isFinite(h[1])).slice(-400).map(h => [h[0], Math.round(num(h[1], 100, 3500, 400))]);
  for (const k in obj('days')) if (/^\d{4}-\d\d-\d\d$/.test(k) && d.days[k] > 0) o.days[k] = num(d.days[k], 1, 1e5, 1);
  for (const k in obj('themes')) { const x = d.themes[k]; if (/^\w+$/.test(k) && Array.isArray(x) && x[0] > 0) o.themes[k] = [num(x[0], 1, 1000, 1), num(x[1], 0, x[0], 0)]; }
  for (const k in obj('lessons')) if (/^\w+$/.test(k) && d.lessons[k]) o.lessons[k] = 1;
  for (const k in obj('bots')) { const x = d.bots[k]; if (root.Bot.BOTS.some(b => b.id === k) && Array.isArray(x)) o.bots[k] = [0, 1, 2].map(i => Math.round(num(x[i], 0, 1e6, 0))); }
  for (const r of arr('review').slice(-300)) { const p = r && goodPuzzle(r.p); if (p) { const box = Math.round(num(r.box, 0, GAPS.length - 1, 0)); o.review.push({ p, box, due: Math.min(num(r.due, 0, 9e15, 0), midnight(GAPS[box])) }); } } // the cap repairs dates saved while the clock was wrong
  o.seen = arr('seen').filter(x => typeof x === 'string').slice(-6000); o.queue = arr('queue').slice(0, 24).map(goodPuzzle).filter(Boolean);
  if (isObj(d.cur)) { const p = goodPuzzle(d.cur.p); if (p) o.cur = { p, hints: Math.round(num(d.cur.hints, 0, 3, 0)), scored: !!d.cur.scored, delta: Math.round(num(d.cur.delta, -100, 100, 0)) }; }
  o.game = goodGame(d.game); o.games = arr('games').slice(0, 10).map(g => goodGame(g, true)).filter(Boolean);
  o.prof = arr('prof').slice(0, 60).map(goodProf).filter(Boolean);
  // Readings made before version 1.6 praised some moves wrongly: read those games again, or drop the praise if the game is no longer here.
  const kept = new Set((Array.isArray(o.games) ? o.games : []).map(g => g && g.when)); o.prof = o.prof.filter(p => p.ver === 2 || !kept.has(p.id)); for (const p of o.prof) if (p.ver !== 2) { p.tags = {}; p.best = []; }
  o.level = num(d.level, 0, 3500, 0);
  const t = obj('set');
  for (const k in DEF.set) if (typeof t[k] === typeof DEF.set[k] && (!CHOICES[k] || CHOICES[k].includes(t[k]))) o.set[k] = t[k];
  if (t.pieces === 'staunty') o.set.pieces = 'celtic'; if (t.pieces === 'maestro') o.set.pieces = 'chessnut'; // sets that were replaced
  o.set.speed = num(o.set.speed, .5, 2, 1);
  if (t.sound === false && t.sfx === undefined) { o.set.sfx = 0; o.set.music = 0; } // the old on and off switch
  for (const k of ['music', 'sfx', 'speech']) o.set[k] = num(o.set[k], 0, 100, DEF.set[k]);
  return o;
}
let S;
try { S = clean(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { S = clean(null); }
let gone = false;
const save = () => { if (gone) return; try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* storage full: keep playing */ } };
const day = (d) => { d = d || new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const back = n => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() - n); return day(d); };
function streak() { let n = 0, i = S.days[day()] ? 0 : 1; while (S.days[back(i)]) { n++; i++; } return n; }

/* ---- real-game puzzles: one per line, sorted by rating: id|fen|moves|rating|themes ---- */
let pack = [], rate = [];
const parse = l => { const f = l.split('|'); return { id: f[0], fen: f[1], moves: f[2].split(' '), rating: +f[3], themes: f[4].split(' ') }; };
async function loadPack(url) {
  try {
    const r = await fetch(url); if (!r.ok) return 0;
    pack = (await r.text()).split('\n').filter(Boolean);
    rate = pack.map(l => { const e = l.lastIndexOf('|'), s = l.lastIndexOf('|', e - 1); return +l.slice(s + 1, e); });
  } catch (e) { pack = []; }
  return pack.length;
}
const lower = r => { let a = 0, b = rate.length; while (a < b) { const m = (a + b) >> 1; if (rate[m] < r) a = m + 1; else b = m; } return a; };
function fromPack(target, theme, all) {
  if (!pack.length) return null;
  const seen = new Set(S.seen), has = theme && new RegExp('[| ]' + theme + '( |$)');
  for (const w of [90, 180, 350, 700, 3000]) {
    const a = lower(target - w), b = lower(target + w), n = b - a, c = [];
    if (n < 1) continue;
    if (has) { for (let i = a; i < b; i++) if (has.test(pack[i]) && (w > 2999 && all || !seen.has(pack[i].slice(0, pack[i].indexOf('|'))))) c.push(i); } else for (let i = 0; i < 60; i++) c.push(a + Math.random() * n | 0);
    for (let k = 0; k < 40 && c.length; k++) { const i = c.splice(Math.random() * c.length | 0, 1)[0], p = parse(pack[i]); if (all || !seen.has(p.id)) return p; }
  }
  return has && !all ? fromPack(target, theme, true) : null; // every one seen: start repeating
}
/* With rating switched off, a hidden level keeps puzzles at the right difficulty and the real rating is left alone. */
const level = () => S.set.rated ? S.rating : S.level || S.rating;
/* ---- puzzles generated on the phone, waiting to be played ---- */
function addGenerated(p) {
  if (S.queue.some(q => q.id === p.id) || S.seen.includes(p.id)) return;
  S.queue.push(p);
  if (S.queue.length > 24) { S.queue.sort((a, b) => Math.abs(a.rating - level()) - Math.abs(b.rating - level())); S.queue.length = 24; }
  save();
}
function fromQueue(target, theme) {
  const q = S.queue.filter(p => !theme || p.themes.includes(theme));
  if (!q.length) return null;
  q.sort((a, b) => Math.abs(a.rating - target) - Math.abs(b.rating - target));
  const p = q[Math.random() * Math.min(3, q.length) | 0];
  S.queue.splice(S.queue.indexOf(p), 1); save();
  return p;
}
const near = p => Math.abs(p.rating - level()) < 300;
function next(mode, theme, any) {
  const target = level() - 60 + (Math.random() + Math.random() - 1) * 140, src = S.set.source;
  let p = null;
  if (mode === 'endless') return any || S.queue.some(near) ? fromQueue(target) : null;
  if (mode === 'theme') return fromPack(target, theme) || fromQueue(target, theme);
  if (src === 'gen' || (src === 'mix' && Math.random() < .25 && S.queue.some(q => Math.abs(q.rating - target) < 220))) p = fromQueue(target);
  return p || (src === 'gen' ? null : fromPack(target)) || fromQueue(target);
}

/* ---- results ---- */
function eloDelta(puzzle, score, clean) {
  const exp = 1 / (1 + Math.pow(10, (puzzle.rating - level()) / 400));
  let k = S.played < 20 ? 48 : S.played < 80 ? 28 : 16; if (puzzle.gen) k /= 2;
  let d = Math.round(k * (score - exp));
  if (clean) d = Math.max(d, 1);           // solving without mistakes or hints never costs points
  return level() + d < 100 ? 100 - level() : d;
}
const HINT_SCORE = [1, .75, .55, .35];
/* What a finished bot game is worth. Help (hints and moves taken back) makes a win count for less, but a win never costs points. */
function gameDelta(opp, res, help) {
  const exp = 1 / (1 + Math.pow(10, (opp - level()) / 400)), k = S.played < 20 ? 40 : S.played < 80 ? 28 : 20;
  let d = Math.round(k * ((res === 'win' ? Math.max(.6, 1 - .1 * help) : res === 'draw' ? .5 : 0) - exp));
  if (res === 'win') d = Math.max(d, help ? 0 : 1);
  return Math.max(100, Math.min(3500, level() + d)) - level();
}
function recordGame(opp, res, help) {
  const d = gameDelta(opp, res, help);
  if (!S.set.rated) { S.level = level() + d; save(); return 0; }
  S.rating += d; S.played++; S.peak = Math.max(S.peak, S.rating);
  S.hist.push([Date.now(), S.rating]); if (S.hist.length > 400) S.hist.splice(0, S.hist.length - 400);
  save(); return d;
}
/* Called once per puzzle, at the first mistake, when giving up, or on a clean solve. */
function record(p, ok, hints, mode) {
  let d = 0;
  if (mode === 'rated' && !S.set.rated) S.level = Math.min(3500, level() + eloDelta(p, ok ? HINT_SCORE[hints] : 0, ok && !hints));
  else if (mode === 'rated') {
    d = eloDelta(p, ok ? HINT_SCORE[hints] : 0, ok && !hints);
    S.rating += d; S.played++; S.peak = Math.max(S.peak, S.rating);
    S.hist.push([Date.now(), S.rating]); if (S.hist.length > 400) S.hist.splice(0, S.hist.length - 400);
  }
  const good = ok && !hints;
  S.first += good ? 1 : 0; S.solved++; // solved = puzzles attempted, first = right first time without help
  if (mode !== 'review' && mode !== 'early') for (const t of p.themes) { const x = S.themes[t] = S.themes[t] || [0, 0]; x[0]++; if (good) x[1]++; if (x[0] > 40) { x[0] = Math.round(x[0] / 2); x[1] = Math.round(x[1] / 2); } }
  S.days[day()] = (S.days[day()] || 0) + 1;
  S.seen.push(p.id); if (S.seen.length > 6000) S.seen.splice(0, 1000);
  schedule(p, ok, hints, mode);
  save();
  return d;
}
function schedule(p, ok, hints, mode) {
  const i = S.review.findIndex(r => r.p.id === p.id), at = midnight;
  if (!ok) {
    const e = { p, box: 0, due: at(GAPS[0]) };
    if (i >= 0) S.review[i] = e; else S.review.push(e);
    if (S.review.length > 300) S.review.shift();
  } else if (mode === 'review' && i >= 0 && !hints) {
    const e = S.review[i]; e.box++;
    if (e.box >= GAPS.length) S.review.splice(i, 1); else e.due = at(GAPS[e.box]);
  } else if (mode === 'review' && i >= 0) S.review[i].due = at(GAPS[0]);
  else if (hints > 2 && i < 0) { S.review.push({ p, box: 0, due: at(GAPS[0]) }); if (S.review.length > 300) S.review.shift(); } // needed every hint, so worth another go
}
const due = () => S.review.filter(r => r.due <= Date.now()).sort((a, b) => a.due - b.due);

/* Move progress between devices as one block of text. */
const TAG = 'CHESS1:';
const enc = s => { let b = ''; for (const c of new TextEncoder().encode(s)) b += String.fromCharCode(c); return btoa(b); };
const dec = s => new TextDecoder().decode(Uint8Array.from(atob(s), c => c.charCodeAt(0)));
const exportCode = () => TAG + enc(JSON.stringify(Object.assign({}, S, { queue: [], seen: S.seen.slice(-1500) })));
function readCode(t) { // returns the progress inside a code, or null when it is not a valid one
  try {
    t = t.replace(/\s+/g, ''); if (!t.startsWith(TAG)) return null;
    const d = JSON.parse(dec(t.slice(TAG.length))), n = x => Number.isFinite(x);
    if (d.v !== 1 || !n(d.rating) || !n(d.peak) || !n(d.played) || !n(d.solved) || !n(d.first)) return null;
    if (![d.hist, d.review, d.seen].every(Array.isArray) || ![d.days, d.themes, d.lessons, d.set].every(x => x && typeof x === 'object')) return null;
    if (!d.hist.every(h => Array.isArray(h) && n(h[0]) && n(h[1])) || !d.review.every(r => r && r.p && typeof r.p.fen === 'string' && Array.isArray(r.p.moves) && Array.isArray(r.p.themes) && n(r.p.rating) && n(r.due) && n(r.box))) return null;
    return d;
  } catch (e) { return null; }
}
function restore(d) { const set = S.set; Object.assign(S, clean(d)); for (const k in DEF.set) if (!d.set || typeof d.set[k] !== typeof DEF.set[k]) S.set[k] = set[k]; S.queue = []; S.started = true; save(); }
/* Another tab saved something: use it, instead of writing over it later. */
if (root.addEventListener) root.addEventListener('storage', e => { if (e.key === KEY && e.newValue) try { Object.assign(S, clean(JSON.parse(e.newValue))); if (root.onOtherTab) root.onOtherTab(); } catch (x) { /* ignore */ } });

root.Store = { near, gameDelta, recordGame, level, exportCode, readCode, restore, S, save, streak, day, back, loadPack, packSize: () => pack.length, addGenerated, next, record, due,
  reset() { gone = true; localStorage.removeItem(KEY); location.hash = ''; location.reload(); } };
})(self);
