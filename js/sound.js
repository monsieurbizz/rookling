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
  if (!S.set.music && !S.set.sfx) return;
  try { context(); woken = true; if (ac.state !== 'running' && !document.hidden) ac.resume(); sync(); } catch (e) { /* no audio */ }
}
function tone(list) {
  if (!S.set.sfx) return;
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
async function start(tr) {
  end(1); wanted = tr.id; const mine = ++job;
  try {
    const r = await fetch(`music/${tr.id}.mp3`); if (!r.ok) throw 0;
    const buf = await decode(await r.arrayBuffer()); if (mine !== job) return;
    const src = ac.createBufferSource(), gain = ac.createGain(); src.buffer = buf; src.loop = true; src.loopStart = EDGE; src.loopEnd = EDGE + tr.len;
    gain.gain.value = 0; src.connect(gain).connect(out); src.start(0, EDGE); playing = { id: tr.id, src, gain }; fade(gain, 1, 2);
    next(tr, mine);
  } catch (e) { if (mine === job) { wanted = ''; job++; } } // tried again on a later tap
}
/* In a mix each track plays for at least three minutes before the next one. */
function next(tr, mine) {
  clearTimeout(timer); const from = ac.currentTime, long = Math.ceil(180 / tr.len) * tr.len;
  const look = () => { if (mine !== job) return; if (S.set.track === 'mix' && ac.currentTime - from >= long - 3) return start(TRACKS[(TRACKS.indexOf(tr) + 1) % TRACKS.length]); timer = setTimeout(look, 1000); };
  timer = setTimeout(look, 1000);
}
/* Makes the music match the settings. It steps back while a voice is reading. */
function sync() {
  if (!ac || !woken) return;
  if (!S.set.music) return end(.3);
  fade(out, curve(S.set.music) * (V && V.speaking ? .3 : 1), .4);
  const mix = S.set.track === 'mix'; if (wanted && (mix || wanted === S.set.track)) return;
  start(TRACKS.find(t => t.id === S.set.track) || TRACKS[Math.floor(Math.random() * TRACKS.length)]);
}
root.Sound = { TRACKS, tone, sync, wake, get state() { return { ctx: ac && ac.state, playing: playing && playing.id, level: out && out.gain.value, out, ac }; } };
if (typeof document === 'undefined') return;
for (const ev of ['touchend', 'click']) document.addEventListener(ev, wake, { passive: true });
document.addEventListener('visibilitychange', () => { if (!ac) return; const p = document.hidden ? ac.suspend() : woken && ac.resume(); if (p && p.catch) p.catch(() => {}); });
if (V) V.watch(sync);
})(typeof self !== 'undefined' ? self : globalThis);
