/* Reads the coach's words aloud. The natural voices come with the app and are made on the device (voice/worker.js).
   The device's own voices are the backup, or the player's choice.
   Android's web view has no speech of its own, so there the app passes text to a small native bridge (NativeVoice). */
(function (root) {
'use strict';
const S = root.Store.S, native = root.NativeVoice, synth = root.speechSynthesis;
/* nat: natural voice, pitch, pace. For device voices, pitch and rate are multiplied by the player's speed; pick chooses which of the device's voices a character prefers, so they differ where possible */
const CHARS = [
  { id: 'coach', name: 'Coach', pc: 'wK', sub: 'Warm and calm', nat: ['grace', 1, 1], pitch: 1, rate: 1, pick: 0 },
  { id: 'rookling', name: 'Rookling', pc: '', sub: 'Small and excitable', nat: ['max', 1.2, 1.02], pitch: 1.6, rate: 1.1, pick: 1 },
  { id: 'professor', name: 'Professor', pc: 'wB', sub: 'Quiet and thoughtful', nat: ['vincent', .97, .98], pitch: .75, rate: .88, pick: 2 },
  { id: 'queen', name: 'Queen', pc: 'wQ', sub: 'Composed and regal', nat: ['eleanor', 1.04, 1.04], pitch: 1.2, rate: .96, pick: 3 },
  { id: 'knight', name: 'Knight', pc: 'bN', sub: 'Cheerful and quick', nat: ['danny', 1, 1.05], pitch: .92, rate: 1.18, pick: 4 },
  { id: 'giant', name: 'Giant', pc: 'bR', sub: 'Very deep and slow', nat: ['otis', .88, .95], pitch: .5, rate: .8, pick: 5 },
  { id: 'granny', name: 'Granny', pc: 'bQ', sub: 'Gentle and patient', nat: ['edith', 1, 1], pitch: .9, rate: .9, pick: 3 }];
const SPEEDS = [['Slow', .8], ['Normal', 1], ['Fast', 1.25]];
// Joke and robot voices that Apple devices list beside the real ones.
const NOVELTY = /^(Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Deranged|Good News|Hysterical|Jester|Junior|Organ|Pipe Organ|Ralph|Superstar|Trinoids|Whisper|Wobble|Zarvox|Fred|Kathy|Princess|Bruce|Agnes)\b/;
const REGION = { US: 'American', GB: 'British', AU: 'Australian', IN: 'Indian', IE: 'Irish', ZA: 'South African', NG: 'Nigerian', CA: 'Canadian', NZ: 'New Zealand', KE: 'Kenyan', SG: 'Singaporean' };

/* ---------- which voices are there ---------- */
let list = [];
function refresh() {
  let raw = [];
  try {
    if (native) raw = JSON.parse(native.voices() || '[]');
    else if (synth) raw = synth.getVoices().filter(v => v.localService !== false && !NOVELTY.test(v.name)).map(v => ({ id: v.voiceURI, name: v.name.replace(/\s*\(.*\)$/, ''), lang: v.lang, v }));
  } catch (e) { /* no speech on this device */ }
  const n = {}, seen = new Set();
  list = raw.filter(v => /^en\b/i.test(v.lang.replace('_', '-')) && !seen.has(v.id) && seen.add(v.id)).map(v => {
    const reg = (v.lang.split(/[-_]/)[1] || '').toUpperCase(), acc = REGION[reg] || 'English';
    n[acc] = (n[acc] || 0) + 1;
    return Object.assign({}, v, { accent: acc, label: v.name ? `${v.name}, ${acc}` : `${acc} ${n[acc]}` });
  });
  const home = ((root.navigator && navigator.language) || 'en-US').replace('_', '-').toLowerCase(); // the player's own accent first
  list.sort((a, b) => (b.lang.replace('_', '-').toLowerCase() === home) - (a.lang.replace('_', '-').toLowerCase() === home));
  for (const f of watchers) f();
}
const watchers = new Set(), device = () => !!(native || synth) && list.length > 0, natural = () => !!S.set.natural && nat.state !== 'failed', available = () => natural() || device();
const character = () => CHARS.find(c => c.id === S.set.voice) || CHARS[0];
const deviceVoice = c => list.find(v => v.id === S.set.deviceVoice) || list[c.pick % (list.length || 1)];

/* ---------- natural voices ---------- */
const FILES = [['kitten.onnx', 17364795], ['ort-wasm-simd-threaded.wasm', 14848852], ['styles.bin', 1075200], ['ort.wasm.min.js', 53796], ['ort-wasm-simd-threaded.mjs', 24738], ['words.json', 51120], ['worker.js', 5000]], TOTAL = FILES.reduce((a, f) => a + f[1], 0);
const nat = { state: root.Worker && root.WebAssembly && root.AudioContext ? 'off' : 'failed', done: 0, w: null, wait: new Map(), id: 0, clips: new Map(), slow: 0, load: null };
const tell = () => { for (const f of watchers) f(); };
async function grab([f]) {
  const r = await fetch('voice/' + f); if (!r.ok) throw Error(f);
  if (!r.body || !r.body.getReader) { const b = await r.arrayBuffer(); nat.done += b.byteLength; tell(); return b; }
  const rd = r.body.getReader(), parts = []; let n = 0, last = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; nat.done += value.length; if (nat.done - last > TOTAL / 50) { last = nat.done; tell(); } }
  const o = new Uint8Array(n); let at = 0; for (const p of parts) { o.set(p, at); at += p.length; } return o.buffer;
}
/* Fetched only when somebody wants to hear them. */
function load() {
  if (nat.load) return nat.load;
  nat.state = 'loading'; nat.done = 0; tell();
  return nat.load = (async () => {
    const got = []; for (const f of FILES) got.push(await grab(f)); // one after another, kinder to weak connections
    const text = b => new TextDecoder().decode(b), [model, wasm, styles, ort, mjs, words, code] = got, url = t => URL.createObjectURL(new Blob([t], { type: 'text/javascript' }));
    nat.w = new Worker(url(text(ort) + '\n;' + text(code)));
    await new Promise((res, rej) => {
      nat.w.onerror = e => rej(Error(e.message || 'voice'));
      nat.w.onmessage = e => { const d = e.data; if (d.ready) return res(); if (d.failed) return rej(Error(d.failed)); const w = nat.wait.get(d.id); nat.wait.delete(d.id); if (w) w(d); };
      nat.w.postMessage({ init: 1, words: JSON.parse(text(words)), styles, wasm, mjs: url(text(mjs)), model }, [styles, wasm, model]);
    });
    nat.w.onerror = () => { nat.state = 'failed'; for (const w of nat.wait.values()) w({}); nat.wait.clear(); tell(); };
    nat.state = 'ready'; tell();
  })().catch(e => { if (nat.w) nat.w.terminate(); nat.w = null; nat.load = null; nat.state = nat.done < TOTAL * .99 ? 'offline' : 'failed'; tell(); throw e; });
}
/* The sound of one sentence. The last few are kept, so replaying is instant. */
function clip(text, c) {
  const [voice, pitch, pace] = c.nat, speed = Math.max(.6, Math.min(1.7, pace * (S.set.speed || 1) / pitch)), k = voice + speed + text, had = nat.clips.get(k); if (had) return had;
  const p = load().then(() => new Promise((res, rej) => {
    const id = ++nat.id; nat.wait.set(id, d => { if (!d.a) return rej(Error(d.error || 'voice')); nat.slow = nat.slow * .7 + .3 * d.ms / (d.a.length / 24); res(d.a); }); nat.w.postMessage({ id, text, voice, speed });
  }));
  p.catch(() => nat.clips.delete(k)); nat.clips.set(k, p); if (nat.clips.size > 14) nat.clips.delete(nat.clips.keys().next().value); return p;
}
let src = null;
async function sayNatural(mine, c, text) {
  let a; const again = () => { if (mine === turn) { queue.unshift(text); nextPart(mine, c, true); } };
  try { const p = clip(text, c); if (queue[0]) clip(queue[0], c).catch(() => {}); a = await p; } catch (e) { return device() ? again() : mine === turn && setBusy(false); }
  if (mine !== turn) return;
  try {
    const ac = root.Sound.context(); if (ac.state !== 'running') ac.resume();
    const b = ac.createBuffer(1, a.length, 24000), g = ac.createGain(); b.copyToChannel(a, 0); src = ac.createBufferSource(); src.buffer = b; src.playbackRate.value = c.nat[1]; g.gain.value = S.set.speech / 100; src.connect(g).connect(ac.destination); api._gain = g;
    let over = false; const done = () => { if (over || mine !== turn) return; over = true; clearTimeout(guard); src = null; guard = setTimeout(() => nextPart(mine, c), 130); };
    src.onended = done; src.start(); guard = setTimeout(done, a.length / 24 / c.nat[1] + 3000);
  } catch (e) { stop(); }
}
/* Long sentences are said in two breaths, so the first words come sooner. */
function breaths(t) { if (t.length < 90) return [t]; const cut = [...t.matchAll(/[,:;] /g)].map(m => m.index + 1).filter(i => i > 25 && i < t.length - 20).sort((a, b) => Math.abs(a - t.length / 2) - Math.abs(b - t.length / 2))[0]; return cut ? [...breaths(t.slice(0, cut)), ...breaths(t.slice(cut + 1))] : [t]; }

/* ---------- turning chess text into something that sounds right ---------- */
const PC = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' };
const square = s => s[0].toUpperCase() + ' ' + s[1];
function speakable(t) {
  return t.replace(/\((?:O-O(?:-O)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?)[+#]?\)/g, '') // the notation repeats the words before it
    .replace(/\bO-O-O\b/g, 'castles queenside').replace(/\bO-O\b/g, 'castles kingside')
    .replace(/\b([KQRBN])([a-h]?[1-8]?)(x?)([a-h][1-8])\b/g, (_, p, from, x, to) => `${PC[p]}${from ? ' ' + from.toUpperCase() : ''} ${x ? 'takes' : 'to'} ${square(to)}`)
    .replace(/\b([a-h])x([a-h][1-8])\b/g, (_, f, to) => `${f.toUpperCase()} pawn takes ${square(to)}`)
    .replace(/=([QRBN])([+#]?)/g, (_, p, k) => ` becomes a ${PC[p]}${k ? k === '#' ? ', checkmate' : ', check' : ''}`)
    .replace(/\b([a-h])([1-8])\b/g, (_, f, r) => square(f + r)).replace(/(\d)\+/g, '$1, check').replace(/(\d)#/g, '$1, checkmate')
    .replace(/−/g, 'minus ').replace(/\s+([.,!?])/g, '$1').replace(/\s+/g, ' ').trim();
}

/* ---------- speaking ---------- */
let queue = [], turn = 0, busy = false, keep = null, guard = 0;
function setBusy(b) { try { if (navigator.audioSession) navigator.audioSession.type = b || S.set.narrate ? 'playback' : 'auto'; } catch (e) { /* older phones */ } if (busy !== b) { busy = b; for (const f of watchers) f(); } }
function stop() { turn++; queue = []; clearTimeout(guard); if (src) { const s = src; src = null; try { s.onended = null; s.stop(); } catch (e) { /* already over */ } } try { if (native) native.stop(); else if (synth && (synth.speaking || synth.pending)) synth.cancel(); } catch (e) { /* nothing to stop */ } setBusy(false); }
function speak(parts, who) {
  stop(); if (!available() || !S.set.speech) return;
  // Short pieces: some phones cut off long speech.
  queue = parts.flatMap(p => speakable(p).match(/[^.!?]+[.!?]*\s*/g) || []).map(x => x.trim()).filter(x => /[a-z0-9]/i.test(x)); if (natural()) queue = queue.flatMap(breaths);
  if (!queue.length) return;
  const mine = turn, c = who || character(); setBusy(true);
  setTimeout(() => { if (mine === turn) nextPart(mine, c); }, 60); // Safari drops speech started right after a cancel
}
function nextPart(mine, c, old) {
  clearTimeout(guard); if (mine !== turn) return; const text = queue.shift(); if (!text) return setBusy(false);
  if (natural() && !old) return sayNatural(mine, c, text);
  const v = deviceVoice(c), rate = Math.max(.5, Math.min(2, c.rate * (S.set.speed || 1))), done = () => { if (mine === turn && keep === tag) { keep = null; nextPart(mine, c, old); } }, tag = {};
  keep = tag; guard = setTimeout(done, 5000 + text.length * 170 / rate); // never get stuck if the end is not reported
  try {
    if (native) { const n = native.speak(text, v.id, c.pitch, rate, S.set.speech / 100); api._ended = id => { if (id === n) done(); }; return; }
    const u = tag.u = new SpeechSynthesisUtterance(text); u.voice = v.v; u.lang = v.lang; u.pitch = c.pitch; u.rate = rate; u.volume = S.set.speech / 100; u.onend = u.onerror = done; synth.speak(u);
  } catch (e) { stop(); }
}

/* ---------- following the screen ---------- */
const QUIET = /is thinking$|^Checking that move$/;
let shown = null, before = [], timer = 0;
function source() { const sh = document.querySelector('#sheet:not([hidden])>div'); return sh || document.querySelector('.panel,.report'); }
function words(el) {
  const c = el.cloneNode(true); c.querySelectorAll('button,details,.adv,.steps,.delta,.foot,textarea,.seg,input').forEach(x => x.remove());
  return [...c.querySelectorAll('h2,h3,p')].flatMap(x => x.textContent.split('\n')).map(x => x.trim()).filter(Boolean).map(x => /[.!?:]$/.test(x) ? x : x + '.');
}
function follow() {
  const el = source(); if (!el) { shown = null; before = []; if (!sampling) stop(); return; }
  const w = words(el), same = el === shown, fresh = same ? w.filter(x => !before.includes(x)) : w, changed = !same || w.join() !== before.join();
  shown = el; before = w; if (!changed) return;
  stop(); if (S.set.narrate && fresh.length && !QUIET.test(fresh[0].slice(0, -1))) speak(fresh);
}
let sampling = false;
const api = {
  CHARS, SPEEDS, speakable, stop, refresh, available, character, watch: f => { watchers.add(f); return () => watchers.delete(f); },
  load: () => load().catch(() => {}), natural, get device() { return device(); }, get nat() { return { state: nat.state, part: Math.min(1, nat.done / TOTAL), slow: nat.slow > 1.3 }; }, volume() { if (api._gain) api._gain.gain.value = S.set.speech / 100; },
  get voices() { return list; }, get speaking() { return busy; },
  /* Read whatever is on screen now, or stop if already reading. */
  toggle() { if (busy) return stop(); const el = source(); if (el) speak(words(el)); },
  sample(id) { const c = CHARS.find(x => x.id === id) || character(); sampling = true; speak([`Hello, I'm ${c.id === 'coach' ? 'your coach' : c.id === 'rookling' ? 'Rookling' : 'the ' + c.name}. Knight to f3 is a good way to start.`], c); },
  leave() { sampling = false; stop(); }
};
root.Voice = api;
if (typeof document === 'undefined') return;
if (synth && !native) {
  if (synth.addEventListener) synth.addEventListener('voiceschanged', refresh); else synth.onvoiceschanged = refresh;
  // iPhones stay silent until speech has been used once inside a real tap.
  const wake = () => { if (!S.set.narrate) return; document.removeEventListener('click', wake, true); try { if (!synth.speaking && !busy) { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); } } catch (e) { /* no speech */ } };
  document.addEventListener('click', wake, true);
}
refresh();
if (S.set.narrate && natural()) setTimeout(api.load, 1500);
new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(follow, 180); }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
addEventListener('pagehide', stop);
})(typeof self !== 'undefined' ? self : globalThis);
