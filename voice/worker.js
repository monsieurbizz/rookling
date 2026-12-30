/* Natural voices: turns text into sounds with a small word list, then into speech with Kitten TTS 2 nano (Apache 2.0).
   Runs in its own worker. Everything it needs is handed over by the page, so it never touches the network. */
'use strict';
let D, styles, session;
const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' '), TENS = ',,twenty,thirty,forty,fifty,sixty,seventy,eighty,ninety'.split(',');
function number(n) {
  if (n < 20) return ONES[n]; if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + ONES[n % 10] : '');
  if (n < 1000) return ONES[Math.floor(n / 100)] + ' hundred' + (n % 100 ? ' ' + number(n % 100) : '');
  return n < 1e6 ? number(Math.floor(n / 1000)) + ' thousand' + (n % 1000 ? ' ' + number(n % 1000) : '') : String(n).split('').map(x => ONES[x]).join(' ');
}
/* A rough guess for a word that is not on the list, such as a rare name. */
const PAIR = { sch: 'ʃ', tch: 'ʧ', ch: 'ʧ', sh: 'ʃ', th: 'θ', ph: 'f', ck: 'k', ng: 'ŋ', ee: 'i', oo: 'u', ea: 'i', ai: 'A', ay: 'A', ei: 'I', ie: 'i', ou: 'W', ow: 'O', au: 'ɔ', oy: 'Y', oi: 'Y', qu: 'kw' }, ONE = { a: 'æ', b: 'b', c: 'k', d: 'd', e: 'ɛ', f: 'f', g: 'ɡ', h: 'h', i: 'ɪ', j: 'ʤ', k: 'k', l: 'l', m: 'm', n: 'n', o: 'ɑ', p: 'p', q: 'k', r: 'ɹ', s: 's', t: 't', u: 'ʌ', v: 'v', w: 'w', x: 'ks', y: 'i', z: 'z' };
function guess(w) { let o = '', i = 0, hit = false; while (i < w.length) { const k = [3, 2].find(n => PAIR[w.substr(i, n)]), s = k ? PAIR[w.substr(i, k)] : w[i] === w[i - 1] ? '' : ONE[w[i]] || ''; if (!hit && /[æɛɪɑʌiuAIWOɔY]/.test(s)) { o += 'ˈ'; hit = true; } o += s; i += k || 1; } return o; }
function word(w, next) {
  const l = w.toLowerCase(), vowel = /^[aeiou]/i.test(next || '');
  if (l === 'the') return vowel ? 'ði' : 'ðə'; if (l === 'to') return vowel ? 'tʊ' : 'tə';
  if (w === 'filea') return D.letters.A; // the a-file, not the word "a"
  if (w.length === 1 && !/[aAI]/.test(w)) return D.letters[w.toUpperCase()];
  if (D.words[l]) return D.words[l];
  const end = (s, p) => p + (/[ptkfθ]$/.test(p) ? 's' : /[szʃʒʧʤ]$/.test(p) ? 'ᵻz' : 'z');
  for (const cut of [/'s$/, /s$/, /es$/]) if (cut.test(l) && D.words[l.replace(cut, '')]) return end(l, D.words[l.replace(cut, '')]);
  return guess(l.replace(/'/g, ''));
}
function sounds(t) {
  t = t.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'").replace(/ø/g, 'o').replace(/ß/g, 'ss').replace(/(\d)[,](\d{3})\b/g, '$1$2').replace(/%/g, ' percent').replace(/\+(?=\d)/g, ' plus ').replace(/&/g, ' and ').replace(/\s[-–]\s/g, ', ')
    .replace(/\bA(?=\s*\d)/g, 'filea').replace(/\d+/g, n => ' ' + number(+n) + ' ');
  const k = t.match(/[A-Za-z]+(?:'[A-Za-z]+)*|[.,!?:;—]/g) || []; let o = '';
  k.forEach((x, i) => { if (/[A-Za-z]/.test(x)) o += (o ? ' ' : '') + word(x, k[i + 1]); else if (o) o += x; });
  return o;
}
async function speak(d) {
  const ids = [0, ...[...sounds(d.text)].map(c => D.vocab[c]).filter(x => x !== undefined), 10, 0], T = self.ort.Tensor;
  if (ids.length < 5) return new Float32Array(2400);
  const v = D.voices.indexOf(d.voice), row = Math.min(ids.length - 1, D.rows - 1), at = (v * D.rows + row) * 256, st = Float32Array.from(styles.subarray(at, at + 256), x => x * D.scale[v]);
  const r = await session.run({ input_ids: new T('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]), style: new T('float32', st, [1, 256]), speed: new T('float32', Float32Array.of(d.speed), [1]) });
  const w = r.waveform.data, dur = r.durations.data; let total = 0; for (const x of dur) total += Number(x);
  const f = Math.max(1, Math.round(w.length / Math.max(1, total))), a = w.slice(0, Math.max(f, w.length - Math.max(0, Number(dur[dur.length - 1]) - 1) * f));
  let sum = 0, n = 0, peak = .01; for (const x of a) { const y = Math.abs(x); if (y > .01) { sum += x * x; n++; } if (y > peak) peak = y; }
  const g = Math.min(.12 / Math.sqrt(sum / Math.max(1, n) + 1e-9), .95 / peak), e = Math.min(120, a.length >> 3); // every character equally loud, with soft edges
  for (let i = 0; i < a.length; i++) a[i] *= g * Math.min(1, i / e, (a.length - 1 - i) / e);
  return a;
}
let chain = Promise.resolve();
self.onmessage = ev => {
  const d = ev.data;
  chain = chain.then(async () => {
    try {
      if (d.init) {
        D = d.words; styles = new Int16Array(d.styles); const o = self.ort.env.wasm; o.numThreads = 1; o.wasmBinary = d.wasm; o.wasmPaths = { mjs: d.mjs };
        session = await self.ort.InferenceSession.create(new Uint8Array(d.model), { executionProviders: ['wasm'] }); return postMessage({ ready: true });
      }
      const t = performance.now(), a = await speak(d); postMessage({ id: d.id, a, ms: performance.now() - t }, [a.buffer]);
    } catch (e) { postMessage(d.init ? { failed: String(e) } : { id: d.id, error: String(e) }); }
  });
};
if (typeof module !== 'undefined') module.exports = { sounds, number, load: d => { D = d; } };
