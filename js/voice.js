/* Reads the coach's words aloud with the voices already on the device, so it works offline and adds nothing to the download.
   Android's web view has no speech of its own, so there the app passes text to a small native bridge (NativeVoice). */
(function (root) {
'use strict';
const S = root.Store.S, native = root.NativeVoice, synth = root.speechSynthesis;
/* pitch and rate are multiplied by the player's speed; pick chooses which of the device's voices a character prefers, so they differ where possible */
const CHARS = [
  { id: 'coach', name: 'Coach', pc: 'wK', sub: 'Clear and steady', pitch: 1, rate: 1, pick: 0 },
  { id: 'rookling', name: 'Rookling', pc: '', sub: 'Small and excitable', pitch: 1.6, rate: 1.1, pick: 1 },
  { id: 'professor', name: 'Professor', pc: 'wB', sub: 'Low and unhurried', pitch: .75, rate: .88, pick: 2 },
  { id: 'queen', name: 'Queen', pc: 'wQ', sub: 'Bright and composed', pitch: 1.2, rate: .96, pick: 3 },
  { id: 'knight', name: 'Knight', pc: 'bN', sub: 'Quick and eager', pitch: .92, rate: 1.18, pick: 4 },
  { id: 'giant', name: 'Giant', pc: 'bR', sub: 'Very deep and slow', pitch: .5, rate: .8, pick: 5 }];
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
const watchers = new Set(), available = () => !!(native || synth) && list.length > 0;
const character = () => CHARS.find(c => c.id === S.set.voice) || CHARS[0];
const deviceVoice = c => list.find(v => v.id === S.set.deviceVoice) || list[c.pick % (list.length || 1)];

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
function setBusy(b) { if (busy !== b) { busy = b; for (const f of watchers) f(); } }
function stop() { turn++; queue = []; clearTimeout(guard); try { if (native) native.stop(); else if (synth && (synth.speaking || synth.pending)) synth.cancel(); } catch (e) { /* nothing to stop */ } setBusy(false); }
function speak(parts, who) {
  stop(); if (!available()) return;
  // Short pieces: some phones cut off long speech.
  queue = parts.flatMap(p => speakable(p).match(/[^.!?]+[.!?]*\s*/g) || []).map(x => x.trim()).filter(x => /[a-z0-9]/i.test(x));
  if (!queue.length) return;
  const mine = turn, c = who || character(); setBusy(true);
  setTimeout(() => { if (mine === turn) nextPart(mine, c); }, 60); // Safari drops speech started right after a cancel
}
function nextPart(mine, c) {
  clearTimeout(guard); if (mine !== turn) return; const text = queue.shift(); if (!text) return setBusy(false);
  const v = deviceVoice(c), rate = Math.max(.5, Math.min(2, c.rate * (S.set.speed || 1))), done = () => { if (mine === turn && keep === tag) { keep = null; nextPart(mine, c); } }, tag = {};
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
  const c = el.cloneNode(true); c.querySelectorAll('button,.steps,.delta,.foot,textarea,.seg,input').forEach(x => x.remove());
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
new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(follow, 180); }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
addEventListener('pagehide', stop);
})(typeof self !== 'undefined' ? self : globalThis);
