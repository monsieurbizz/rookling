/* Chess rules + a small alpha-beta engine. No dependencies; runs in the page, in a worker and in Node.
   Squares are 0x88 indexes (rank*16+file, a1 = 0). Pieces: 1..6 = P N B R Q K, negative = black.
   Moves are ints: from | to<<7 | promo<<14 | flag<<17  (flag 1 = en passant, 2 = castle, 3 = double push). */
(function (root) {
'use strict';
const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;
const LET = ' PNBRQK';
const NAMES = ['', 'pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];
const VAL = [0, 100, 320, 330, 500, 900, 20000];
const POINTS = [0, 1, 3, 3, 5, 9, 0];
const DN = [33, 31, 18, 14, -33, -31, -18, -14];
const DB = [17, 15, -17, -15], DR = [16, 1, -16, -1], DK = DB.concat(DR);
const DIRS = [null, null, DN, DB, DR, DK, DK];
const MATE = 30000;

const mFrom = m => m & 127, mTo = m => (m >> 7) & 127, mPromo = m => (m >> 14) & 7, mFlag = m => (m >> 17) & 3;
const mk = (f, t, p, fl) => f | (t << 7) | ((p || 0) << 14) | ((fl || 0) << 17);
const sq = s => (s.charCodeAt(1) - 49) * 16 + s.charCodeAt(0) - 97;
const sqn = s => String.fromCharCode(97 + (s & 7), 49 + (s >> 4));

// Zobrist keys (deterministic xorshift so behaviour is reproducible)
let seed = 0x9E3779B9 | 0;
const r32 = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed | 0; };
const ZA = new Int32Array(13 * 128), ZB = new Int32Array(13 * 128);
for (let i = 0; i < ZA.length; i++) { ZA[i] = r32(); ZB[i] = r32(); }
const ZTA = r32(), ZTB = r32(), ZCA = new Int32Array(16), ZCB = new Int32Array(16), ZEA = new Int32Array(128), ZEB = new Int32Array(128);
for (let i = 0; i < 16; i++) { ZCA[i] = r32(); ZCB[i] = r32(); }
for (let i = 0; i < 128; i++) { ZEA[i] = r32(); ZEB[i] = r32(); }

// Piece-square tables, listed from rank 8 down to rank 1, white's view.
const T = {
 1: [0,0,0,0,0,0,0,0, 50,50,50,50,50,50,50,50, 10,10,20,30,30,20,10,10, 5,5,10,25,25,10,5,5, 0,0,0,20,20,0,0,0, 5,-5,-10,0,0,-10,-5,5, 5,10,10,-20,-20,10,10,5, 0,0,0,0,0,0,0,0],
 2: [-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40, -30,0,10,15,15,10,0,-30, -30,5,15,20,20,15,5,-30, -30,0,15,20,20,15,0,-30, -30,5,10,15,15,10,5,-30, -40,-20,0,5,5,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50],
 3: [-20,-10,-10,-10,-10,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,10,10,5,0,-10, -10,5,5,10,10,5,5,-10, -10,0,10,10,10,10,0,-10, -10,10,10,10,10,10,10,-10, -10,5,0,0,0,0,5,-10, -20,-10,-10,-10,-10,-10,-10,-20],
 4: [0,0,0,0,0,0,0,0, 5,10,10,10,10,10,10,5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 0,0,0,5,5,0,0,0],
 5: [-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,5,5,5,0,-10, -5,0,5,5,5,5,0,-5, 0,0,5,5,5,5,0,-5, -10,5,5,5,5,5,0,-10, -10,0,5,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20],
 6: [-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-20,-20,-20,-20,-10, 20,20,0,0,0,0,20,20, 20,30,10,0,0,10,30,20],
 7: [-50,-40,-30,-20,-20,-30,-40,-50, -30,-20,-10,0,0,-10,-20,-30, -30,-10,20,30,30,20,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,20,30,30,20,-10,-30, -30,-30,0,0,0,0,-30,-30, -50,-30,-30,-30,-30,-30,-30,-50]
};
const PST = [];
for (let p = 1; p <= 7; p++) {
  PST[p] = new Int16Array(128); PST[p + 8] = new Int16Array(128);
  for (let s = 0; s < 128; s++) if (!(s & 0x88)) {
    PST[p][s] = T[p][(7 - (s >> 4)) * 8 + (s & 7)];
    PST[p + 8][s] = T[p][(s >> 4) * 8 + (s & 7)];
  }
}
const CR = new Uint8Array(128).fill(15);
CR[0] = 13; CR[7] = 14; CR[4] = 12; CR[112] = 7; CR[119] = 11; CR[116] = 3;

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

class Position {
  constructor(fen) { this.load(fen || START); }
  load(fen) {
    const f = fen.trim().split(/\s+/);
    this.b = new Int8Array(128); this.k = [0, 0]; this.st = []; this.ha = 0; this.hb = 0;
    let r = 7, c = 0;
    for (const ch of f[0]) {
      if (ch === '/') { r--; c = 0; } else if (ch > '0' && ch < '9') c += +ch;
      else { const t = LET.indexOf(ch.toUpperCase()); this._put(r * 16 + c, ch < 'a' ? t : -t); c++; }
    }
    this.t = f[1] === 'b' ? -1 : 1;
    const cs = f[2] || '-';
    this.c = (cs.includes('K') ? 1 : 0) | (cs.includes('Q') ? 2 : 0) | (cs.includes('k') ? 4 : 0) | (cs.includes('q') ? 8 : 0);
    this.ep = f[3] && f[3] !== '-' ? sq(f[3]) : -1;
    this.h = +(f[4] || 0); this.n = +(f[5] || 1);
    if (this.t < 0) { this.ha ^= ZTA; this.hb ^= ZTB; }
    this.ha ^= ZCA[this.c]; this.hb ^= ZCB[this.c];
    if (this.ep >= 0) { this.ha ^= ZEA[this.ep]; this.hb ^= ZEB[this.ep]; }
    return this;
  }
  fen() {
    let s = '';
    for (let r = 7; r >= 0; r--) {
      let e = 0;
      for (let c = 0; c < 8; c++) {
        const p = this.b[r * 16 + c];
        if (!p) { e++; continue; }
        if (e) { s += e; e = 0; }
        s += p > 0 ? LET[p] : LET[-p].toLowerCase();
      }
      if (e) s += e;
      if (r) s += '/';
    }
    const c = (this.c & 1 ? 'K' : '') + (this.c & 2 ? 'Q' : '') + (this.c & 4 ? 'k' : '') + (this.c & 8 ? 'q' : '') || '-';
    return `${s} ${this.t > 0 ? 'w' : 'b'} ${c} ${this.ep >= 0 ? sqn(this.ep) : '-'} ${this.h} ${this.n}`;
  }
  clone() { return new Position(this.fen()); }
  _put(s, p) { this.b[s] = p; const i = (p + 6) * 128 + s; this.ha ^= ZA[i]; this.hb ^= ZB[i]; if (p === K) this.k[0] = s; else if (p === -K) this.k[1] = s; }
  _rem(s) { const i = (this.b[s] + 6) * 128 + s; this.ha ^= ZA[i]; this.hb ^= ZB[i]; this.b[s] = 0; }
  king(t) { return this.k[t > 0 ? 0 : 1]; }

  attacked(s, by) { // is square s attacked by side `by`?
    const b = this.b;
    let x = s - 16 * by - 1; if (!(x & 0x88) && b[x] === by) return true;
    x = s - 16 * by + 1; if (!(x & 0x88) && b[x] === by) return true;
    for (let i = 0; i < 8; i++) { x = s + DN[i]; if (!(x & 0x88) && b[x] === N * by) return true; }
    for (let i = 0; i < 8; i++) {
      const d = DK[i]; x = s + d;
      if (x & 0x88) continue;
      if (b[x] === K * by) return true;
      while (!(x & 0x88)) {
        const p = b[x] * by;
        if (p) { if (p === Q || p === (i < 4 ? B : R)) return true; break; }
        x += d;
      }
    }
    return false;
  }
  attackers(s, by) { // squares of all `by` pieces that attack s (ignores pins)
    const out = [], b = this.b;
    for (const d of [-16 * by - 1, -16 * by + 1]) { const x = s + d; if (!(x & 0x88) && b[x] === by) out.push(x); }
    for (const d of DN) { const x = s + d; if (!(x & 0x88) && b[x] === N * by) out.push(x); }
    for (let i = 0; i < 8; i++) {
      let x = s + DK[i];
      if (!(x & 0x88) && b[x] === K * by) out.push(x);
      while (!(x & 0x88)) {
        const p = b[x] * by;
        if (p) { if (p === Q || p === (i < 4 ? B : R)) out.push(x); break; }
        x += DK[i];
      }
    }
    return out;
  }
  attacksFrom(s) { // squares attacked by the piece on s
    const p = this.b[s], a = Math.abs(p), t = p > 0 ? 1 : -1, out = [];
    if (!p) return out;
    if (a === P) { for (const d of [16 * t - 1, 16 * t + 1]) if (!((s + d) & 0x88)) out.push(s + d); return out; }
    for (const d of DIRS[a]) {
      let x = s + d;
      while (!(x & 0x88)) { out.push(x); if (a === N || a === K || this.b[x]) break; x += d; }
    }
    return out;
  }
  inCheck(t) { t = t || this.t; return this.attacked(this.king(t), -t); }

  pseudo(caps) {
    const out = [], b = this.b, t = this.t;
    for (let s = 0; s < 120; s++) {
      if (s & 0x88) { s += 7; continue; }
      const p = b[s] * t;
      if (p <= 0) continue;
      if (p === P) {
        const f = s + 16 * t, last = (f >> 4) === (t > 0 ? 7 : 0);
        if (!b[f]) {
          if (last) { out.push(mk(s, f, Q)); if (!caps) out.push(mk(s, f, N), mk(s, f, R), mk(s, f, B)); }
          else if (!caps) {
            out.push(mk(s, f));
            if ((s >> 4) === (t > 0 ? 1 : 6) && !b[f + 16 * t]) out.push(mk(s, f + 16 * t, 0, 3));
          }
        }
        for (const d of [-1, 1]) {
          const x = f + d;
          if (x & 0x88) continue;
          if (b[x] * t < 0) { if (last) { out.push(mk(s, x, Q)); if (!caps) out.push(mk(s, x, N), mk(s, x, R), mk(s, x, B)); } else out.push(mk(s, x)); }
          else if (x === this.ep && !b[x]) out.push(mk(s, x, 0, 1));
        }
        continue;
      }
      const ds = DIRS[p];
      for (let i = 0; i < ds.length; i++) {
        let x = s + ds[i];
        while (!(x & 0x88)) {
          const q = b[x] * t;
          if (q > 0) break;
          if (q < 0) { out.push(mk(s, x)); break; }
          if (!caps) out.push(mk(s, x));
          if (p === N || p === K) break;
          x += ds[i];
        }
      }
      if (p === K && !caps) {
        const h = t > 0 ? 0 : 112, kr = t > 0 ? 1 : 4, qr = t > 0 ? 2 : 8;
        if (s === h + 4) {
          if (this.c & kr && b[h + 7] === R * t && !b[h + 5] && !b[h + 6] && !this.attacked(h + 4, -t) && !this.attacked(h + 5, -t)) out.push(mk(s, h + 6, 0, 2));
          if (this.c & qr && b[h] === R * t && !b[h + 1] && !b[h + 2] && !b[h + 3] && !this.attacked(h + 4, -t) && !this.attacked(h + 3, -t)) out.push(mk(s, h + 2, 0, 2));
        }
      }
    }
    return out;
  }
  make(m) { // returns false (and undoes) if it leaves own king in check
    const f = m & 127, to = (m >> 7) & 127, pr = (m >> 14) & 7, fl = (m >> 17) & 3, t = this.t, p = this.b[f];
    const capSq = fl === 1 ? to - 16 * t : to, cap = this.b[capSq];
    this.st.push([m, cap, this.c, this.ep, this.h, this.ha, this.hb]);
    if (cap) this._rem(capSq);
    this._rem(f); this._put(to, pr ? pr * t : p);
    if (fl === 2) { const h = f - 4; if (to > f) { this._rem(h + 7); this._put(h + 5, R * t); } else { this._rem(h); this._put(h + 3, R * t); } }
    this.ha ^= ZCA[this.c]; this.hb ^= ZCB[this.c];
    this.c &= CR[f] & CR[to];
    this.ha ^= ZCA[this.c]; this.hb ^= ZCB[this.c];
    if (this.ep >= 0) { this.ha ^= ZEA[this.ep]; this.hb ^= ZEB[this.ep]; }
    this.ep = -1;
    if (fl === 3) { // only record ep when a pawn can actually use it
      const e = f + 16 * t;
      for (const d of [-1, 1]) {
        const x = to + d; if (x & 0x88 || this.b[x] !== -t) continue;
        this.b[x] = 0; this.b[to] = 0; this.b[e] = -t; // and only if that would not expose its own king
        if (!this.attacked(this.king(-t), t)) this.ep = e;
        this.b[x] = -t; this.b[to] = t; this.b[e] = 0;
      }
      if (this.ep >= 0) { this.ha ^= ZEA[this.ep]; this.hb ^= ZEB[this.ep]; }
    }
    this.h = cap || p === t ? 0 : this.h + 1;
    if (t < 0) this.n++;
    this.t = -t; this.ha ^= ZTA; this.hb ^= ZTB;
    if (this.attacked(this.king(t), -t)) { this.undo(); return false; }
    return true;
  }
  undo() {
    const u = this.st.pop(), m = u[0], f = m & 127, to = (m >> 7) & 127, pr = (m >> 14) & 7, fl = (m >> 17) & 3, t = -this.t;
    this.t = t;
    const p = pr ? P * t : this.b[to];
    this.b[to] = 0; this.b[f] = p;
    if (p === K * t) this.k[t > 0 ? 0 : 1] = f;
    if (u[1]) this.b[fl === 1 ? to - 16 * t : to] = u[1];
    if (fl === 2) { const h = f - 4; if (to > f) { this.b[h + 5] = 0; this.b[h + 7] = R * t; } else { this.b[h + 3] = 0; this.b[h] = R * t; } }
    this.c = u[2]; this.ep = u[3]; this.h = u[4]; this.ha = u[5]; this.hb = u[6];
    if (t < 0) this.n--;
  }
  makeNull() { this.st.push([0, 0, this.c, this.ep, this.h, this.ha, this.hb]); if (this.ep >= 0) { this.ha ^= ZEA[this.ep]; this.hb ^= ZEB[this.ep]; } this.ep = -1; this.t = -this.t; this.ha ^= ZTA; this.hb ^= ZTB; }
  undoNull() { const u = this.st.pop(); this.t = -this.t; this.ep = u[3]; this.ha = u[5]; this.hb = u[6]; }
  moves() { const out = []; for (const m of this.pseudo(false)) if (this.make(m)) { this.undo(); out.push(m); } return out; }
  hasMove() { for (const m of this.pseudo(false)) if (this.make(m)) { this.undo(); return true; } return false; }
  isMate() { return this.inCheck() && !this.hasMove(); }
  isStalemate() { return !this.inCheck() && !this.hasMove(); }
  insufficient() {
    let minor = 0;
    for (let s = 0; s < 120; s++) { if (s & 0x88) { s += 7; continue; } const a = Math.abs(this.b[s]); if (a === P || a >= R && a !== K) return false; if (a === N || a === B) minor++; }
    return minor < 2;
  }
  captured(m) { return mFlag(m) === 1 ? P : Math.abs(this.b[mTo(m)]); }
  uci(m) { return sqn(mFrom(m)) + sqn(mTo(m)) + (mPromo(m) ? LET[mPromo(m)].toLowerCase() : ''); }
  fromUci(u) { return this.moves().find(m => this.uci(m) === u) || 0; }
  san(m) {
    const f = mFrom(m), to = mTo(m), a = Math.abs(this.b[f]);
    let s;
    if (mFlag(m) === 2) s = to > f ? 'O-O' : 'O-O-O';
    else {
      const cap = this.captured(m);
      if (a === P) s = (cap ? sqn(f)[0] + 'x' : '') + sqn(to) + (mPromo(m) ? '=' + LET[mPromo(m)] : '');
      else {
        const o = this.moves().filter(x => mTo(x) === to && mFrom(x) !== f && Math.abs(this.b[mFrom(x)]) === a).map(mFrom);
        let d = '';
        if (o.length) d = !o.some(x => (x & 7) === (f & 7)) ? sqn(f)[0] : !o.some(x => (x >> 4) === (f >> 4)) ? sqn(f)[1] : sqn(f);
        s = LET[a] + d + (cap ? 'x' : '') + sqn(to);
      }
    }
    this.make(m);
    if (this.inCheck()) s += this.hasMove() ? '+' : '#';
    this.undo();
    return s;
  }
  // Static exchange: material (centipawns) won by side to move playing capture m, with best recaptures.
  see(m) {
    const to = mTo(m), g = this.captured(m) ? VAL[this.captured(m)] : 0;
    if (!this.make(m)) return -99999;
    const extra = mPromo(m) ? VAL[mPromo(m)] - 100 : 0;
    const r = g + extra - this._seeSq(to);
    this.undo();
    return r;
  }
  _seeSq(to) {
    const as = this.attackers(to, this.t).sort((a, c) => VAL[Math.abs(this.b[a])] - VAL[Math.abs(this.b[c])]);
    for (const a of as) {
      const v = VAL[Math.abs(this.b[to])];
      const promo = Math.abs(this.b[a]) === P && ((to >> 4) === 0 || (to >> 4) === 7) ? Q : 0;
      if (!this.make(mk(a, to, promo))) continue;
      const r = Math.max(0, v + (promo ? 800 : 0) - this._seeSq(to));
      this.undo();
      return r;
    }
    return 0;
  }
  material(t) { let s = 0; for (let i = 0; i < 120; i++) { if (i & 0x88) { i += 7; continue; } const p = this.b[i] * t; if (p > 0 && p < K) s += VAL[p]; } return s; }
  pieces(t) { const o = []; for (let i = 0; i < 120; i++) { if (i & 0x88) { i += 7; continue; } if (this.b[i] * t > 0) o.push(i); } return o; }
}

function evaluate(pos) {
  const b = pos.b; let s = 0, np = 0, wb = 0, bb = 0;
  for (let i = 0; i < 120; i++) {
    if (i & 0x88) { i += 7; continue; }
    const p = b[i];
    if (!p) continue;
    if (p > 0) { if (p !== K) { s += VAL[p] + PST[p][i]; if (p > 1) np += VAL[p]; if (p === B) wb++; if (p === P) s += pawn(b, i, 1); if (p === R) s += rook(b, i, 1); } }
    else { const a = -p; if (a !== K) { s -= VAL[a] + PST[a + 8][i]; if (a > 1) np += VAL[a]; if (a === B) bb++; if (a === P) s -= pawn(b, i, -1); if (a === R) s -= rook(b, i, -1); } }
  }
  if (wb > 1) s += 35; if (bb > 1) s -= 35;
  const eg = np < 2600, wk = pos.k[0], bk = pos.k[1];
  s += PST[eg ? 7 : 6][wk] - PST[eg ? 15 : 14][bk];
  if (eg && Math.abs(s) > 350) { // drive the losing king to the edge
    const lk = s > 0 ? bk : wk, d = Math.max(Math.abs((wk & 7) - (bk & 7)), Math.abs((wk >> 4) - (bk >> 4)));
    const ce = Math.max(3 - (lk & 7), (lk & 7) - 4) + Math.max(3 - (lk >> 4), (lk >> 4) - 4);
    s += (s > 0 ? 1 : -1) * (ce * 8 + (7 - d) * 6);
  }
  return s * pos.t + 8;
}
const PASS = [0, 5, 10, 20, 40, 75, 130, 0];
function pawn(b, i, t) {
  const f = i & 7; let v = 0, passed = true, iso = true;
  for (let d = -1; d <= 1; d++) {
    if (f + d < 0 || f + d > 7) continue;
    for (let x = i + d + 16 * t; !(x & 0x88); x += 16 * t) { if (b[x] === -t) passed = false; if (!d && b[x] === t) v -= 12; }
    if (d) for (let r = 1; r < 7; r++) if (b[r * 16 + f + d] === t) { iso = false; break; }
  }
  if (iso) v -= 10;
  if (passed) v += PASS[t > 0 ? i >> 4 : 7 - (i >> 4)];
  return v;
}
function rook(b, i, t) { for (let r = 1; r < 7; r++) if (b[r * 16 + (i & 7)] === t) return 0; return 15; }

class Abort extends Error {}
class Searcher {
  constructor() { this.tt = new Map(); this.killers = []; this.hist = new Int32Array(16384); this.nodes = 0; this.deadline = Infinity; this.nodeLimit = Infinity; }
  tick() { if ((++this.nodes & 1023) === 0 && (this.nodes > this.nodeLimit || Date.now() > this.deadline)) throw new Abort(); }
  order(pos, ms, tm, ply) {
    const b = pos.b, k = this.killers[ply] || 0, sc = new Map();
    for (const m of ms) {
      const c = pos.captured(m);
      sc.set(m, m === tm ? 1e9 : c ? 1e6 + VAL[c] * 16 - VAL[Math.abs(b[m & 127])] / 16 : mPromo(m) === Q ? 9e5 : m === k ? 8e5 : this.hist[m & 16383]);
    }
    return ms.sort((a, c) => sc.get(c) - sc.get(a));
  }
  q(pos, a, be, ply, qd) {
    this.tick();
    const chk = qd < 4 && pos.inCheck();
    let best = -MATE + ply;
    if (!chk) { best = evaluate(pos); if (best >= be || ply > 60) return best; if (best > a) a = best; }
    const stand = best;
    let any = false;
    for (const m of this.order(pos, pos.pseudo(!chk), 0, 99)) {
      if (!chk) {
        const c = pos.captured(m);
        if (!mPromo(m) && stand + VAL[c] + 150 < a) continue;
        if (VAL[Math.abs(pos.b[m & 127])] > VAL[c] && !mPromo(m) && pos.see(m) < 0) continue;
      }
      if (!pos.make(m)) continue;
      any = true;
      let v; try { v = -this.q(pos, -be, -a, ply + 1, qd + 1); } finally { pos.undo(); } // also when time runs out
      if (v > best) { best = v; if (v > a) a = v; if (v >= be) break; }
    }
    if (chk && !any) return -MATE + ply;
    return best;
  }
  ab(pos, d, a, be, ply, nul) {
    this.tick();
    if (pos.h >= 100 || (pos.h > 3 && this.rep(pos)) || pos.insufficient()) return 0;
    const chk = pos.inCheck();
    if (chk) d++;
    if (d <= 0) return this.q(pos, a, be, ply, 0);
    const key = pos.ha * 4294967296 + (pos.hb >>> 0), e = this.tt.get(key), a0 = a;
    let tm = 0;
    if (e) {
      tm = e.m;
      if (e.d >= d) {
        let v = e.v; if (v > MATE - 200) v -= ply; else if (v < -MATE + 200) v += ply;
        if (e.f === 0 || (e.f === 1 && v >= be) || (e.f === 2 && v <= a)) return v;
      }
    }
    if (!chk && nul && d >= 3 && be < MATE - 200 && evaluate(pos) >= be && this.big(pos)) {
      pos.makeNull(); let v; try { v = -this.ab(pos, d - 3, -be, -be + 1, ply + 1, false); } finally { pos.undoNull(); }
      if (v >= be) return v > MATE - 200 ? be : v;
    }
    let best = -Infinity, bm = 0, n = 0;
    for (const m of this.order(pos, pos.pseudo(false), tm, ply)) {
      const quiet = !pos.captured(m) && !mPromo(m);
      if (!pos.make(m)) continue;
      n++;
      let v;
      try {
        if (n === 1) v = -this.ab(pos, d - 1, -be, -a, ply + 1, true);
        else {
          const red = quiet && n > 5 && d >= 3 && !chk && !pos.inCheck() ? 1 : 0;
          v = -this.ab(pos, d - 1 - red, -a - 1, -a, ply + 1, true);
          if (v > a && (red || v < be)) v = -this.ab(pos, d - 1, -be, -a, ply + 1, true);
        }
      } finally { pos.undo(); }
      if (v > best) {
        best = v; bm = m;
        if (v > a) a = v;
        if (v >= be) { if (quiet) { this.killers[ply] = m; this.hist[m & 16383] += d * d; } break; }
      }
    }
    if (!n) return chk ? -MATE + ply : 0;
    let sv = best; if (sv > MATE - 200) sv += ply; else if (sv < -MATE + 200) sv -= ply;
    if (this.tt.size > 400000) this.tt.clear();
    this.tt.set(key, { d, v: sv, m: bm, f: best <= a0 ? 2 : best >= be ? 1 : 0 });
    return best;
  }
  rep(pos) { const st = pos.st; for (let i = st.length - 2, n = 0; i >= 0 && n < pos.h; i -= 2, n += 2) if (st[i][5] === pos.ha && st[i][6] === pos.hb) return true; return false; }
  big(pos) { for (let i = 0; i < 120; i++) { if (i & 0x88) { i += 7; continue; } const p = pos.b[i] * pos.t; if (p > 1 && p < 6) return true; } return false; }

  /* Iterative deepening. opts: depth, ms, nodes, multi (exact scores for the best `multi` root moves), exclude, only */
  go(pos, opts) {
    const o = Object.assign({ depth: 5, ms: 2000, nodes: Infinity, multi: 1 }, opts);
    if (this.tt.size > 250000) this.tt.clear();
    this.nodes = 0; this.nodeLimit = o.nodes; this.deadline = Date.now() + o.ms; this.hist.fill(0); this.killers.length = 0;
    let ms = pos.moves();
    if (o.exclude) ms = ms.filter(m => !o.exclude.includes(m));
    if (o.only) ms = ms.filter(m => o.only.includes(m));
    if (!ms.length) return { lines: [], depth: 0 };
    let lines = ms.map(m => ({ m, v: -Infinity })), done = 0;
    this.order(pos, ms, 0, 0); lines = ms.map(m => ({ m, v: 0 }));
    const depth0 = pos.st.length;
    for (let d = 1; d <= o.depth; d++) {
      const cur = [], top = [];
      try {
        for (const l of lines) {
          const a = top.length < o.multi ? -Infinity : top[top.length - 1];
          pos.make(l.m);
          let v;
          if (a === -Infinity) v = -this.ab(pos, d - 1, -MATE * 2, MATE * 2, 1, true);
          else { v = -this.ab(pos, d - 1, -a - 1, -a, 1, true); if (v > a) v = -this.ab(pos, d - 1, -MATE * 2, -a, 1, true); }
          pos.undo();
          cur.push({ m: l.m, v });
          if (v > a) { top.push(v); top.sort((x, y) => y - x); if (top.length > o.multi) top.pop(); }
        }
      } catch (e) { if (!(e instanceof Abort)) throw e; while (pos.st.length > depth0) { if (pos.st[pos.st.length - 1][0]) pos.undo(); else pos.undoNull(); } break; }
      lines = cur.sort((x, y) => y.v - x.v); done = d;
      if (lines[0].v > MATE - 200 && MATE - lines[0].v <= d && o.multi === 1) break;
      if (lines[0].v < -MATE + 200 && MATE + lines[0].v <= d) break;
    }
    this.deadline = Infinity; this.nodeLimit = Infinity;
    return { lines, depth: done, nodes: this.nodes };
  }
  pv(pos, first, max) { // principal variation as uci list, starting with move `first`
    const out = []; let m = first, n = 0;
    const seen = new Set();
    while (m && out.length < (max || 8)) {
      if (!pos.moves().includes(m)) break;
      out.push(pos.uci(m)); pos.make(m); n++;
      const key = pos.ha * 4294967296 + (pos.hb >>> 0); if (seen.has(key)) break; seen.add(key);
      const e = this.tt.get(key); m = e ? e.m : 0;
    }
    while (n--) pos.undo();
    return out;
  }
}
const mateIn = v => v > MATE - 200 ? Math.ceil((MATE - v) / 2) : v < -MATE + 200 ? -Math.ceil((MATE + v) / 2) : 0;

const api = { Position, Searcher, evaluate, START, P, N, B, R, Q, K, LET, NAMES, VAL, POINTS, MATE, mFrom, mTo, mPromo, mFlag, sq, sqn, mateIn };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Chess = api;
})(typeof self !== 'undefined' ? self : this);
