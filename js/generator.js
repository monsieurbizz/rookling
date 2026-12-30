/* Endless puzzles. Plays quick, slightly careless games against itself and keeps the moments where
   one side has exactly one clearly winning move, so the positions look like real games. */
(function (root) {
'use strict';
const node = typeof module !== 'undefined' && module.exports;
const C = node ? require('./engine.js') : root.Chess, Coach = node ? require('./coach.js') : root.Coach;
const { Position, Searcher, mateIn, mFrom, mTo } = C;

class Generator {
  constructor(rng) { this.rng = rng || Math.random; this.S = new Searcher(); this.pos = null; }
  /* Advance one game by one move. Returns a puzzle or null. */
  step() {
    const r = this.rng;
    if (!this.pos || this.ply > 130) { this.pos = new Position(); this.ply = 0; this.open = 5 + (r() * 7 | 0); this.blunder = .05 + r() * .12; this.found = 0; }
    const pos = this.pos, before = pos.fen(), S = this.S;
    const res = S.go(pos, { depth: this.ply < this.open ? 2 : 3, nodes: 25000, ms: 400, multi: 6 });
    if (!res.lines.length || pos.h > 60 || pos.insufficient()) { this.pos = null; return null; }
    const L = res.lines, top = L[0].v;
    let m = L[0].m;
    if (this.ply < this.open) { const c = L.slice(0, 6).filter(x => x.v > top - 60); m = c[r() * c.length | 0].m; }
    else if (r() < this.blunder) m = L[r() * L.length | 0].m; // the mistake that creates the puzzle
    else { const c = L.slice(0, 6).filter(x => x.v > top - 25); m = c[r() * c.length | 0].m; }
    const setup = pos.uci(m), wasCap = pos.captured(m), to = mTo(m);
    pos.make(pos.fromUci(setup)); this.ply++;
    if (!pos.hasMove()) { this.pos = null; return null; }
    if (this.ply < 8) return null;
    const p = this.build(before, setup, wasCap ? to : -1);
    if (p && ++this.found >= 2) this.pos = null; // at most two per game keeps them varied
    return p;
  }
  unique(pos, quick) { // the only winning move here, or null
    const S = this.S;
    let r = S.go(pos, { depth: quick ? 3 : 6, nodes: quick ? 20000 : 500000, ms: quick ? 400 : 4000, multi: 2 });
    if (!r.lines.length) return null;
    const a = r.lines[0], b = r.lines[1], mt = mateIn(a.v);
    if (r.depth < 3) return null;
    if (mt > 0) { if (b && mateIn(b.v) > 0 && (mt === 1 || mateIn(b.v) <= mt + 1)) return null; if (b && b.v > 700 && mt > 3) return null; return { m: a.m, v: a.v, mate: mt, gap: 9999 }; }
    if (a.v < 180) return null;
    if (b && (b.v > a.v - 180 || b.v > 350)) return null;
    return { m: a.m, v: a.v, mate: 0, gap: b ? a.v - b.v : 9999 };
  }
  build(fen, setup, recap) {
    const pos = new Position(fen); pos.make(pos.fromUci(setup));
    if (pos.moves().length < 4) return null;
    if (!this.unique(pos, true)) return null;
    let u = this.unique(pos, false);
    if (!u) return null;
    const c0 = pos.captured(u.m);
    if (recap === mTo(u.m) && c0 && !u.mate) return null; // plain recapture teaches nothing
    const t = pos.t, startV = u.v, mate = u.mate, line = [setup], start = pos.fen(), max = mate ? mate : 4;
    let n = 0, solved = 0;
    const work = pos.clone();
    while (u && n < max) {
      line.push(work.uci(u.m)); work.make(work.fromUci(line[line.length - 1])); n++; solved = line.length;
      if (!work.hasMove()) break;
      const rep = this.S.go(work, { depth: mate ? 6 : 5, nodes: 200000, ms: 2000 }).lines[0];
      const next = work.uci(rep.m);
      if (!mate) { // stop once the win is banked and the reply is quiet
        const gain = work.material(t) - work.material(-t) - (pos.material(t) - pos.material(-t));
        const quietReply = !work.captured(rep.m) && !work.inCheck();
        if (gain >= 100 && quietReply) break;
      }
      line.push(next); work.make(work.fromUci(next));
      if (!work.hasMove()) break;
      if (work.moves().length === 1) { u = null; break; }
      u = this.unique(work, false);
    }
    line.length = solved;
    // must finish in checkmate, or with a real material gain that survives the reply
    const end = new Position(start); for (const x of line.slice(1)) end.make(end.fromUci(x));
    if (mate) { if (!end.isMate()) return null; }
    else {
      let hang = 0; for (const m of end.moves()) if (end.captured(m)) hang = Math.max(hang, end.see(m));
      const gain = end.material(t) - end.material(-t) - (pos.material(t) - pos.material(-t)) - hang;
      if (gain < 90) return null;
    }
    const info = classify(start, line.slice(1), mate);
    return { id: 'g' + hash(start), fen, moves: line, rating: rate(start, line.slice(1), info, startV), themes: info.themes, gen: true };
  }
}
function hash(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return h.toString(36); }

function classify(fen, sol, mate) {
  const pos = new Position(fen), th = new Set(), n = Math.ceil(sol.length / 2); let quiet = 0;
  if (mate) { th.add('mate'); th.add('mateIn' + n); }
  sol.forEach((u, i) => {
    const m = pos.fromUci(u);
    if (i % 2 === 0) {
      const d = Coach.describe(pos, m);
      d.tags.forEach(x => { if (x !== 'mate' && x !== 'mateThreat' && !(x === 'hangingPiece' && i > 0)) th.add(x); });
      const c = pos.captured(m); pos.make(m); if (!c && !pos.inCheck()) quiet++;
      if (i === sol.length - 1 && pos.isMate()) {
        const k = pos.king(pos.t), rank = pos.t > 0 ? 0 : 7, att = pos.attackers(k, -pos.t), a = Math.abs(pos.b[att[0]]);
        if ((k >> 4) === rank && (a === C.R || a === C.Q) && (att[0] >> 4) === rank) {
          const f = pos.t > 0 ? 16 : -16; if ([-1, 0, 1].some(d => !((k + f + d) & 0x88) && pos.b[k + f + d] * pos.t > 0)) th.add('backRankMate');
        }
        if (a === C.N && att.length === 1 && [17, 16, 15, 1, -1, -15, -16, -17].every(d => ((k + d) & 0x88) || pos.b[k + d] * pos.t > 0)) th.add('smotheredMate');
      }
    } else pos.make(m);
  });
  if (quiet) th.add('quietMove');
  th.add(n === 1 ? 'oneMove' : n === 2 ? 'short' : 'long');
  const e = new Position(fen); if (e.material(1) + e.material(-1) < 3200) th.add('endgame');
  return { themes: [...th], n, quiet };
}
/* Rough difficulty on the same scale as the real puzzles. */
function rate(fen, sol, info, v) {
  const pos = new Position(fen), m = pos.fromUci(sol[0]), c = pos.captured(m), th = info.themes;
  let r = 520 + (info.n - 1) * 330;
  if (th.includes('mateIn1')) r = 480;
  if (th.includes('hangingPiece') && info.n === 1) r -= 90;
  if (!c) r += 130;
  pos.make(m); if (!pos.inCheck()) r += c ? 40 : 200; pos.undo();
  if (th.includes('sacrifice')) r += 230;
  if (th.includes('pin') || th.includes('discoveredAttack')) r += 90;
  r += info.quiet * 110;
  r += Math.min(160, pos.moves().length * 3);
  const d = Math.max(Math.abs((mFrom(m) & 7) - (mTo(m) & 7)), Math.abs((mFrom(m) >> 4) - (mTo(m) >> 4)));
  if (d > 4) r += 50;
  return Math.max(400, Math.min(2400, Math.round(r)));
}
const api = { Generator, classify, rate };
if (node) module.exports = api; else root.Gen = api;
})(typeof self !== 'undefined' ? self : this);
