/* Sound effects and background music. Everything runs through one audio context, because iPhones ignore the volume of plain audio elements. */
(function (root) {
'use strict';
const S = root.Store.S, V = root.Voice;
/* Each file repeats a quarter second at both ends, so the loop stays seamless whatever delay a decoder adds. len is the loop in seconds. */
const EDGE = .25, TRACKS = [
  { id: 'lofi', name: 'Lofi', sub: 'Relaxed piano and a soft beat', len: 97.21605 },
  { id: 'snow', name: 'Snowfall', sub: 'Gentle and wintry', len: 49.5 },
  { id: 'tide', name: 'Exploration', sub: 'Slow synths and piano', len: 134.4 },
  { id: 'aug', name: 'Another August', sub: 'Very quiet and dreamy', len: 198.56472 }];
const curve = v => Math.pow(v / 100, 1.5), FULL = curve(70); // effects at 70 sound as they always have
let ac = null, out = null, playing = null, wanted = '', job = 0, timer = 0, woken = false;

function context() {
  if (ac) return ac;
  ac = new (root.AudioContext || root.webkitAudioContext)();
  out = ac.createGain(); out.gain.value = 0; out.connect(ac.destination); return ac;
}
/* Turns sound on after a real tap, which phones insist on. */
function wake() {
  if (!ac && !S.set.music && !S.set.sfx && !S.set.narrate) return;
  try { if (stuck) rebuild(); context(); woken = true; if (ac.state !== 'running' && !document.hidden) ac.resume(); sync(); } catch (e) { /* no audio */ }
}
/* Some iPhones say sound is running after coming back to the app although nothing moves. Nudge it, and start over at the next tap if that fails. */
let stuck = false;
function rebuild() { stuck = false; end(0); try { ac.close(); } catch (e) { /* already gone */ } ac = out = null; }
function moving() {
  if (!ac || document.hidden || ac.state !== 'running') return Promise.resolve(true);
  const a = ac, t = a.currentTime; return new Promise(r => setTimeout(() => r(a !== ac || document.hidden || a.state !== 'running' || a.currentTime > t), 350));
}
async function back() {
  try { await ac.resume(); if (await moving()) return; await ac.suspend(); await ac.resume(); stuck = !await moving(); } catch (e) { /* the next tap tries again */ }
}
function tone(list) {
  if (!S.set.sfx || document.hidden) return;
  try {
    context(); if (ac.state !== 'running') ac.resume(); let t = ac.currentTime + .01; const k = curve(S.set.sfx) / FULL;
    for (const [f, d, v, ty] of list) { const o = ac.createOscillator(), g = ac.createGain(); o.type = ty || 'sine'; o.frequency.setValueAtTime(f, t); if (ty === 'triangle') o.frequency.exponentialRampToValueAtTime(f / 2, t + d); g.gain.setValueAtTime(v * k, t); g.gain.exponentialRampToValueAtTime(.001, t + d); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + d); t += d * .6; }
  } catch (e) { /* no audio */ }
}
function fade(node, to, s) { const g = node.gain, t = ac.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(to, t + s); }
function end(s) { const p = playing; playing = null; wanted = ''; job++; clearTimeout(timer); if (!p) return; fade(p.gain, 0, s); p.src.stop(ac.currentTime + s + .05); }
async function decode(data) {
  // A lower rate keeps a long track small in memory.
  try { return await new (root.OfflineAudioContext || root.webkitOfflineAudioContext)(2, 1, 32000).decodeAudioData(data.slice(0)); } catch (e) { return new Promise((a, b) => ac.decodeAudioData(data, a, b)); }
}
async function start(tr, gentle) { // gentle: keep the old track until the new one is ready
  if (!gentle) end(1); wanted = tr.id; const mine = ++job;
  try {
    if (!gentle) await new Promise(r => setTimeout(r, 200)); if (mine !== job) return; // quick taps through the list only load the last one
    const r = await fetch(`music/${tr.id}.mp3`); if (!r.ok) throw 0;
    const buf = await decode(await r.arrayBuffer()); if (mine !== job) return;
    if (playing) { const p = playing; playing = null; fade(p.gain, 0, 3); p.src.stop(ac.currentTime + 3.05); }
    const src = ac.createBufferSource(), gain = ac.createGain(); src.buffer = buf; src.loop = true; src.loopStart = EDGE; src.loopEnd = EDGE + tr.len;
    gain.gain.value = 0; src.connect(gain).connect(out); src.start(0, EDGE); playing = { id: tr.id, tr, src, gain, at: ac.currentTime }; last = tr.id; fade(gain, 1, 2);
    next(mine);
  } catch (e) { if (mine !== job) return; if (playing) { wanted = playing.id; playing.at = ac.currentTime; next(mine); } else { wanted = ''; job++; } } // tried again later
}
/* In a mix each track plays for at least three minutes, to the end of a round, before the next one. */
function next(mine) {
  clearTimeout(timer);
  const look = () => {
    if (mine !== job || !playing) return; const { tr, at } = playing, gone = ac.currentTime - at, long = Math.ceil(180 / tr.len) * tr.len;
    if (S.set.track !== 'mix') mixing = false; else if (!mixing) { mixing = true; playing.at += Math.floor(gone / tr.len) * tr.len; } // just switched to the mix
    else if (gone >= long - 3) return start(TRACKS[(TRACKS.indexOf(tr) + 1) % TRACKS.length], true);
    timer = setTimeout(look, 1000);
  };
  mixing = S.set.track === 'mix'; timer = setTimeout(look, 1000);
}
let mixing = false, last = '';
/* Makes the music match the settings. It steps back while a voice is reading. */
function sync() {
  if (!ac || !woken) return;
  if (!S.set.music) return end(.3);
  fade(out, curve(S.set.music) * (V && V.speaking ? .3 : 1), .4);
  const mix = S.set.track === 'mix'; if (wanted && (mix || wanted === S.set.track)) return;
  start(TRACKS.find(t => t.id === (mix ? last : S.set.track)) || TRACKS[Math.floor(Math.random() * TRACKS.length)]);
}
root.Sound = { context, TRACKS, tone, sync, wake, get state() { return { ctx: ac && ac.state, playing: playing && playing.id, level: out && out.gain.value, out, ac }; } };
if (typeof document === 'undefined') return;
for (const ev of ['touchend', 'click']) document.addEventListener(ev, wake, { passive: true });
document.addEventListener('visibilitychange', () => { if (!ac) return; if (!document.hidden) return woken && back(); const p = ac.suspend(); if (p && p.catch) p.catch(() => {}); });
if (V) V.watch(sync);
})(typeof self !== 'undefined' ? self : globalThis);
