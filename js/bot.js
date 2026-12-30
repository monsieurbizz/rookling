/* Computer opponents. Strength runs from about 0 (beginner) to 100 (full engine); Echo may go a little below 0.
   Weaker bots look less far ahead, judge moves less precisely and sometimes make a real mistake. */
(function (root) {
'use strict';
const node = typeof module !== 'undefined' && module.exports;
const C = node ? require('./engine.js') : root.Chess, Coach = node ? require('./coach.js') : root.Coach;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

const BOTS = [
  { id: 'adapt', name: 'Echo', pc: 'wK', sub: 'Adapts to you while you play' },
  { id: 'pip', name: 'Pip', pc: 'bP', lvl: 2, rating: 350, sub: 'Just learning. Leaves pieces unprotected' },
  { id: 'nell', name: 'Nell', pc: 'bN', lvl: 9, rating: 450, sub: 'Easy. Sees simple captures' },
  { id: 'otto', name: 'Otto', pc: 'bB', lvl: 18, rating: 680, sub: 'Casual. Makes a mistake now and then' },
  { id: 'vera', name: 'Vera', pc: 'bR', lvl: 32, rating: 880, sub: 'Solid. Punishes loose pieces' },
  { id: 'bruno', name: 'Bruno', pc: 'bQ', lvl: 44, rating: 1350, sub: 'Strong. Few mistakes' },
  { id: 'magda', name: 'Magda', pc: 'bK', lvl: 100, rating: 1800, sub: 'The hardest. Full engine strength' }];

/* Rough strength on the same scale as the player's rating. Echo's follows its current level. */
const ratingOf = (b, echo) => b.rating || clamp(300 + 16 * (echo || 0), 200, 1700);
const startLevel = rating => clamp(Math.round((rating - 300) / 16), 4, 80);
/* Adaptive strength for this move. v is the bot's own view of the game in centipawns.
   Clearly ahead: it relaxes, so there is a way back. Clearly behind: it tries harder, so a win is earned. */
function adaptive(base, v) {
  v = clamp(v || 0, -1000, 1000);
  const adj = v > 200 ? -Math.min(6 + Math.max(0, base) * .3, (v - 200) / 20) : v < -250 ? Math.min(12, (-v - 250) / 40) : 0;
  return clamp(Math.round(base + adj), -30, 100);
}
/* Base level after a finished game. streak counts losses in a row before this one. */
function afterGame(base, result, helped, streak) {
  const d = result === 'win' ? (helped ? 1 : 6) : result === 'loss' ? -(5 + Math.min(6, (streak || 0) * 3)) : 0;
  return clamp(base + d, -25, 100);
}

function pick(pos, lvl, S, rng) {
  const r = rng || Math.random, early = pos.st.length < 8, weak = 1 - lvl / 100;
  const depth = lvl < 15 ? 1 : lvl < 35 ? 2 : lvl < 55 ? 3 : lvl < 80 ? 4 : 7;
  const res = S.go(pos, { depth, ms: lvl < 80 ? 700 : 1100, multi: lvl < 80 ? 99 : early ? 4 : 1 });
  // With only a king left against it, a decent bot should know how to finish.
  if (lvl >= 32 && pos.pieces(-pos.t).length === 1) { const w = S.go(pos, { depth: 7, ms: 900 }).lines[0]; return { m: w.m, v: w.v }; }
  const L = res.lines, top = L[0].v, done = x => ({ m: x.m, v: top });
  if (C.mateIn(top) === 1 && (lvl > 25 || r() < .4 + lvl / 50)) return done(L[0]);
  if (L.length === 1) return done(L[0]);
  const cut = v => clamp(v, -2000, 2000), base = cut(top), gap = x => base - cut(x.v);
  if (lvl >= 95 && !early) return done(L[0]);
  // a real mistake now and then, but never an absurd one
  if (!early && r() < .34 * weak * weak) {
    const c = L.filter(x => gap(x) > 60 && gap(x) <= 150 + 450 * weak);
    if (c.length) return done(c[r() * c.length | 0]);
  }
  const noise = early ? 28 : 6 + 150 * Math.pow(weak, 1.6), max = early ? 60 : 60 + 340 * weak;
  let best = null, bs = -Infinity;
  for (const x of L) {
    if (gap(x) > max) continue;
    const g = Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()), s = cut(x.v) + g * noise;
    if (s > bs) { bs = s; best = x; }
  }
  return done(best || L[0]);
}

/* Was the player's move a mistake worth talking about? Returns null when it was fine. */
function review(pos, m, S) {
  const cl = v => clamp(v, -700, 700), res = S.go(pos, { depth: 5, ms: 400 }), b = res.lines[0];
  if (!b || b.m === m) return null;
  const v = S.go(pos, { only: [m], depth: Math.max(3, res.depth), ms: 400 }).lines[0].v, loss = cl(b.v) - cl(v);
  if (loss < 140) return null;
  const e = Coach.explainWrong(pos, m, pos.uci(b.m), S, { ms: 450 });
  if (e.ok || (e.kind === 'missed' && loss < 220)) return null;
  return { loss, kind: e.kind, head: e.head, text: e.text, reply: e.reply };
}
const bestMove = (pos, S) => pos.uci(S.go(pos, { depth: 6, ms: 700 }).lines[0].m);

/* Rebuild a game with its history, so repetitions are known. */
function replay(moves) { const p = new C.Position(); for (const u of moves) p.make(p.fromUci(u)); return p; }
/* null while the game goes on, else { result: 'mate' | 'draw', why } */
function over(pos) {
  if (!pos.hasMove()) return pos.inCheck() ? { result: 'mate' } : { result: 'draw', why: 'Stalemate: the side to move is not in check but has no legal move.' };
  if (pos.insufficient()) return { result: 'draw', why: 'Neither side has enough pieces left to give checkmate.' };
  if (pos.h >= 100) return { result: 'draw', why: 'Fifty moves each went by without a capture or a pawn move.' };
  if (pos.st.filter(s => s[5] === pos.ha && s[6] === pos.hb).length >= 2) return { result: 'draw', why: 'The same position came up three times.' };
  return null;
}
const api = { BOTS, ratingOf, startLevel, adaptive, afterGame, pick, review, bestMove, replay, over };
if (node) module.exports = api; else root.Bot = api;
})(typeof self !== 'undefined' ? self : this);
