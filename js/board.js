/* Touch chessboard: tap or drag, legal-move dots, arrows, promotion picker. */
(function (root) {
'use strict';
const C = root.Chess, { sq, sqn, mFrom, mTo, mPromo, LET } = C;
class Board {
  constructor(el, opt) {
    this.el = el; this.o = opt; this.flip = false; this.pcs = new Map(); this.sel = -1; this.on = false;
    el.className = 'board'; el.innerHTML = '<div class="bg"></div><svg class="arr" viewBox="0 0 8 8"></svg>';
    el.setAttribute('role', 'application'); el.setAttribute('aria-label', 'Chessboard');
    this.bg = el.firstChild; this.svg = el.lastChild; this.sqs = {};
    el.addEventListener('pointerdown', e => this.down(e)); el.addEventListener('pointermove', e => this.move(e));
    el.addEventListener('pointerup', e => this.up(e)); el.addEventListener('pointercancel', e => { if (this.drag && this.drag.id === e.pointerId) this.cancel(); });
  }
  xy(s) { const f = s & 7, r = s >> 4; return this.flip ? [7 - f, r] : [f, 7 - r]; }
  at(e) { const b = this.el.getBoundingClientRect(), x = Math.floor((e.clientX - b.left) / b.width * 8), y = Math.floor((e.clientY - b.top) / b.height * 8); if (x < 0 || y < 0 || x > 7 || y > 7) return -1; return this.flip ? y * 16 + 7 - x : (7 - y) * 16 + x; }
  img(p) { return `url(pieces/${root.Store.S.set.pieces}/${p > 0 ? 'w' : 'b'}${LET[Math.abs(p)]}.svg)`; }
  tr(n, s) { const [x, y] = this.xy(s); n.style.transform = `translate(${x * 100}%,${y * 100}%)`; }
  /* Show a position straight away, without animation. */
  set(fen, flip) {
    this.pos = new C.Position(fen);
    if (flip !== undefined) this.flip = flip;
    this.el.querySelectorAll('.pc,.star,.promo').forEach(n => n.remove()); this.pcs.clear(); this.bg.innerHTML = ''; this.sel = -1; this.pend = null; this.drag = null;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const s = this.flip ? y * 16 + 7 - x : (7 - y) * 16 + x, d = document.createElement('div');
      d.className = 'sq ' + (((s & 7) + (s >> 4)) % 2 ? 'l' : 'd');
      if (!x) d.innerHTML += `<i class="rk">${(s >> 4) + 1}</i>`; if (y === 7) d.innerHTML += `<i class="fl">${sqn(s)[0]}</i>`;
      this.bg.append(d); this.sqs[s] = d;
    }
    for (let s = 0; s < 120; s++) if (!(s & 0x88) && this.pos.b[s]) this.add(s, this.pos.b[s]);
    this.clear(); this.check();
  }
  add(s, p) { const n = document.createElement('div'); n.className = 'pc'; n.style.backgroundImage = this.img(p); this.tr(n, s); this.el.insertBefore(n, this.svg); this.pcs.set(s, n); }
  /* Play a move on the board with animation. */
  play(m, instant) {
    const f = mFrom(m), t = mTo(m), fl = C.mFlag(m), side = this.pos.t, n = this.pcs.get(f);
    const cs = fl === 1 ? t - 16 * side : t;
    if (this.pcs.has(cs)) { const c = this.pcs.get(cs); this.pcs.delete(cs); setTimeout(() => c.remove(), instant ? 0 : 160); }
    const go = (n, a, b) => { this.pcs.delete(a); this.pcs.set(b, n); if (instant) { n.style.transition = 'none'; this.tr(n, b); n.offsetWidth; n.style.transition = ''; } else this.tr(n, b); };
    go(n, f, t);
    if (fl === 2) { const h = f - 4; if (t > f) go(this.pcs.get(h + 7), h + 7, h + 5); else go(this.pcs.get(h), h, h + 3); }
    if (mPromo(m)) n.style.backgroundImage = this.img(mPromo(m) * side);
    this.pos.make(m); this.select(-1); this.cls('last', [f, t]); this.arrows([]); this.check();
  }
  cls(c, list) { for (const k in this.sqs) this.sqs[k].classList.remove(c); for (const s of list) this.sqs[typeof s === 'string' ? sq(s) : s].classList.add(c); }
  clear() { for (const c of ['last', 'sel', 'hint', 'bad', 'good', 'mark', 'dot', 'cap', 'chk']) this.cls(c, []); this.arrows([]); }
  /* What a screen reader says about the board. */
  label() { const l = t => this.pos.pieces(t).map(s => C.NAMES[Math.abs(this.pos.b[s])] + ' ' + sqn(s)).join(', '); this.el.setAttribute('aria-label', `Chessboard. White: ${l(1)}. Black: ${l(-1)}.`); }
  check() { this.label(); this.cls('chk', this.pos.pieces(this.pos.t).some(s => Math.abs(this.pos.b[s]) === 6) && this.pos.inCheck() ? [this.pos.king(this.pos.t)] : []); }
  arrows(list, color) {
    this.svg.innerHTML = list.map(([a, b]) => {
      const [x1, y1] = this.xy(sq(a)), [x2, y2] = this.xy(sq(b)), dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy), ux = dx / l, uy = dy / l, c = color || '#f2a93b';
      const ex = x2 + .5 - ux * .12, ey = y2 + .5 - uy * .12, bx = ex - ux * .42, by = ey - uy * .42;
      return `<g opacity=".88"><line x1="${x1 + .5 + ux * .3}" y1="${y1 + .5 + uy * .3}" x2="${bx}" y2="${by}" stroke="${c}" stroke-width=".17"/><path d="M${ex} ${ey}L${bx - uy * .25} ${by + ux * .25}L${bx + uy * .25} ${by - ux * .25}z" fill="${c}"/></g>`;
    }).join('');
  }
  stars(list) { this.el.querySelectorAll('.star').forEach(n => n.remove()); for (const s of list) { const n = document.createElement('div'); n.className = 'star'; n.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 2l3 7 7.5.6-5.7 5 1.7 7.4L12 18l-6.5 4 1.7-7.4-5.7-5L9 9z"/></svg>'; this.tr(n, sq(s)); this.el.insertBefore(n, this.svg); } }
  select(s) {
    this.sel = s; this.cls('sel', s < 0 ? [] : [s]);
    const ms = s < 0 ? [] : this.pos.moves().filter(m => mFrom(m) === s);
    this.cls('dot', ms.map(mTo)); this.cls('cap', ms.filter(m => this.pos.captured(m)).map(mTo));
  }
  /* Why a move the piece could normally make is not allowed. Says nothing about which moves are. */
  why(f, t) {
    const all = this.pos.pseudo(false).filter(m => mFrom(m) === f && (t === undefined || mTo(m) === t)), king = Math.abs(this.pos.b[f]) === 6;
    if (!all.length) return t === undefined ? 'That piece is blocked in, so it has no moves right now.' : '';
    if (king) return t === undefined ? 'Every square next to your king is attacked or taken, so he has no moves right now.' : 'Your king cannot step onto an attacked square.';
    return this.pos.inCheck() ? 'You are in [[check]], and ' + (t === undefined ? 'this piece' : 'that move') + ' does not stop it.' : 'That would open the line to your king. The piece is [[pin|pinned]].';
  }
  refuse(f, t) {
    const w = this.o.onNote && this.why(f, t); if (!w) return;
    this.o.onNote(w); if (/block/.test(w)) return;
    const k = this.sqs[this.pos.king(this.pos.t)]; k.classList.remove('flash'); k.offsetWidth; k.classList.add('flash');
  }
  mine(s) { return s >= 0 && this.pos.b[s] * this.pos.t > 0; }
  down(e) {
    if (this.drag || this.el.querySelector('.promo')) return; // one finger at a time
    const s = this.at(e); if (s < 0) return;
    if (this.o.onTap && this.o.onTap(sqn(s))) return;
    if (!this.on) { if (this.o.onBlocked) this.o.onBlocked(); return; }
    if (this.pend) { const q = this.pend; if (s === q.t) { this.pend = null; return q.go(); } this.unpend(); }
    if (this.sel >= 0 && s !== this.sel) { if (this.tryMove(this.sel, s, false)) return; if (!this.mine(s)) this.refuse(this.sel, s); }
    if (!this.mine(s)) return this.select(-1);
    this.was = this.sel === s; this.select(s); if (!this.was && !this.pos.moves().some(m => mFrom(m) === s)) this.refuse(s);
    this.drag = { id: e.pointerId, s, n: this.pcs.get(s), x: e.clientX, y: e.clientY, moved: false };
    try { this.el.setPointerCapture(e.pointerId); } catch (x) { /* synthetic event */ }
  }
  move(e) {
    const d = this.drag; if (!d || e.pointerId !== d.id) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 7) return;
    d.moved = true; d.n.classList.add('drag');
    const b = this.el.getBoundingClientRect(), z = b.width / 8;
    d.n.style.transform = `translate(${e.clientX - b.left - z / 2}px,${e.clientY - b.top - z * .75}px) scale(1.25)`;
  }
  up(e) {
    const d = this.drag; if (!d || e.pointerId !== d.id) return; this.drag = null;
    d.n.classList.remove('drag');
    if (!d.moved) { if (this.was) this.select(-1); return; }
    const t = this.at(e);
    if (t < 0 || t === d.s || !this.tryMove(d.s, t, true)) { this.tr(d.n, d.s); if (t >= 0 && t !== d.s) this.refuse(d.s, t); }
  }
  cancel() { if (this.drag) { this.drag.n.classList.remove('drag'); this.tr(this.drag.n, this.drag.s); this.drag = null; } }
  unpend() { const q = this.pend; if (!q) return; this.pend = null; const n = this.pcs.get(q.f); n.classList.remove('lift'); this.tr(n, q.f); this.cls('mark', []); this.select(-1); }
  /* With "Confirm moves" on, the piece waits on its new square until that square is tapped again. */
  commit(m, dragged) {
    if (!this.o.confirm || !root.Store.S.set.confirm) return this.o.onMove(m, dragged);
    const f = mFrom(m), t = mTo(m), n = this.pcs.get(f); n.classList.remove('drag'); n.classList.add('lift'); this.tr(n, t); this.select(-1); this.cls('mark', [t]);
    this.pend = { f, t, go: () => { n.classList.remove('lift'); this.cls('mark', []); this.o.onMove(m, dragged); } };
    if (this.o.onNote) this.o.onNote('Tap the same square again to play it, or anywhere else to change your mind.');
  }
  tryMove(f, t, dragged) {
    if (dragged && Math.abs(this.pos.b[f]) === 6 && this.pos.b[t] === 4 * this.pos.t && (f >> 4) === (t >> 4)) t = f + (t > f ? 2 : -2); // king dropped on a rook means castling
    const ms = this.pos.moves().filter(m => mFrom(m) === f && mTo(m) === t);
    if (!ms.length) return false;
    if (ms.length === 1) { this.commit(ms[0], dragged); return true; }
    const p = document.createElement('div'); p.className = 'promo';
    // The tap that opened this menu also sends it a click, so wait for a new press first.
    let ready = false; p.addEventListener('pointerdown', () => { ready = true; });
    for (const k of [5, 2, 4, 3]) { const b = document.createElement('button'); b.setAttribute('aria-label', C.NAMES[k]); b.style.backgroundImage = this.img(k * this.pos.t); b.onclick = e => { if (!ready && e.detail) return; p.remove(); this.o.onMove(ms.find(m => mPromo(m) === k), dragged); }; p.append(b); }
    p.onclick = e => { if (ready && e.target === p) { p.remove(); this.tr(this.pcs.get(f), f); this.select(-1); } };
    this.el.append(p); return true;
  }
}
root.Board = Board;
})(self);
