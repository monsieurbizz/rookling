/* Looks back over one finished game: how good each move was, who was ahead when, and which moments mattered.
   run() does the slow part a move at a time, summary() turns the result into words. */
(function (root) {
'use strict';
const node = typeof module !== 'undefined' && module.exports, C = node ? require('./engine.js') : root.Chess, Coach = node ? require('./coach.js') : root.Coach, Profile = node ? require('./profile.js') : root.Profile;
const { mFrom, mTo } = C, LABEL = ['Best', 'Good', 'Small slips', 'Mistakes', 'Big mistakes'], ONE = ['Best move', 'Good move', 'Small slip', 'Mistake', 'Big mistake'];
const win = v => 100 / (1 + Math.exp(-0.00368208 * Math.max(-1500, Math.min(1500, v)))); // chance of winning, in percent
const grade = d => d < 2 ? 0 : d < 6 ? 1 : d < 12 ? 2 : d < 22 ? 3 : 4;
/* "queen takes the pawn on f7" becomes "you took the pawn on f7 with your queen" */
const tell = (s, who, poss) => { const [, a, end] = s.match(/^(.*?)(, becoming .*)?$/), t = a.match(/^(\w+) takes (.*)$/), m = a.match(/^(\w+) to (\w+)$/); return (t ? `${who} took ${t[2]} with ${poss} ${t[1]}` : m ? `${who} moved ${poss} ${m[1]} to ${m[2]}` : a.startsWith('castling') ? `${who} castled` : `${who} played ${a}`) + (end || ''); };

/* ev: score before each move and at the end, seen from White. d: winning chance lost by each move. */
function* run(g, S, opt) {
  const o = Object.assign({ depth: 5, ms: 130 }, opt), p = new C.Position(), n = g.moves.length, ev = [], d = [], notes = {};
  for (let i = 0; i < n; i++) {
    const m = p.fromUci(g.moves[i]), res = S.go(p, { depth: o.depth, ms: o.ms }), b = res.lines[0]; let x = 0;
    if (b.m !== m && p.moves().length > 1) {
      const v = S.go(p, { only: [m], depth: res.depth || 1, ms: o.ms }).lines[0].v; x = Math.max(0, win(b.v) - win(v));
      if (p.t === g.you && grade(x) > 2 && !(g.notes || {})[i]) {
        const e = Coach.explainWrong(p, m, p.uci(b.m), S, { ms: 250, depth: 5 });
        if (e.ok) x = Math.min(x, 11); else notes[i] = { head: e.head, text: e.text, reply: e.reply || undefined, loss: Math.min(1e4, Math.max(0, Math.round(b.v - v))), kind: e.kind };
      }
    }
    ev.push(Math.round(Math.max(-1500, Math.min(1500, b.v)) * p.t)); d.push(Math.round(x * 10) / 10);
    p.make(m); yield (i + 1) / n;
  }
  const last = !p.hasMove() ? p.inCheck() ? -1500 : 0 : g.result === 'draw' ? 0 : S.go(p, { depth: o.depth, ms: o.ms }).lines[0].v;
  ev.push(Math.round(Math.max(-1500, Math.min(1500, last)) * p.t));
  return { an: { ev, d, op: Profile.opening(g.moves).name }, notes };
}

const acc = l => { if (!l.length) return null; const a = l.map(d => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * d) - 3.1669))); return Math.round((a.reduce((x, y) => x + y, 0) / a.length + a.length / a.reduce((x, y) => x + 1 / Math.max(y, 5), 0)) / 2); };
const TAGS = ['doubleCheck', 'fork', 'skewer', 'discoveredAttack', 'sacrifice', 'capturingDefender', 'pin', 'promotion'];
function summary(g, bot) {
  const { ev, d, op } = g.an, n = g.moves.length, p = new C.Position(), w = ev.map(v => win(v * g.you)), cls = [], said = [], side = [[], []], phases = [[], [], []], count = [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0]]; let star = null;
  for (let i = 0; i < n; i++) {
    const m = p.fromUci(g.moves[i]), mine = p.t === g.you, k = mine ? 0 : 1, q = mine && g.notes[i] ? Math.max(2, grade(d[i])) : grade(d[i]); cls.push(q); said.push(Coach.words(p, m).replace(/ \([^)]*\)$/, '')); count[k][q]++;
    const decided = Math.min(w[i], w[i + 1]) > 94 || Math.max(w[i], w[i + 1]) < 6; // then almost any move is as good as another
    if (p.moves().length > 1 && !decided) { side[k].push(d[i]); if (mine) { const big = p.pieces(1).concat(p.pieces(-1)).reduce((s, x) => s + (Math.abs(p.b[x]) > 1 && Math.abs(p.b[x]) < 6 ? C.POINTS[Math.abs(p.b[x])] : 0), 0); phases[big <= 20 ? 2 : i < 20 ? 0 : 1].push(d[i]); } }
    if (mine && !q && i < n - 1) { // the move to be proud of
      const x = Coach.describe(p, m), t = TAGS.findIndex(t => x.tags.includes(t)), see = p.captured(m) ? p.see(m) : 0, s = t >= 0 && w[i + 1] > 25 ? 20 - t : see >= 250 ? 5 + see / 1000 : 0;
      if (s && (!star || s > star.s)) star = { i, s, tag: t >= 0 ? TAGS[t] : 'free' };
    }
    p.make(m);
  }
  const mover = i => (i % 2 ? -1 : 1) === g.you, num = i => Math.floor(i / 2) + 1, lo = Math.min(...w.slice(0, n)), hi = Math.max(...w.slice(0, n)), mate = !g.why;
  const how = mate ? `Checkmate on move ${num(n - 1)}: ${said[n - 1]}.` : g.why;
  const story = g.result === 'win' ? lo < 25 ? 'You came back. The position was difficult at one point, and you kept looking for chances until it turned around.' : lo >= 42 ? 'You were in control from start to finish.' : 'It was close for a while, and then you pulled ahead.'
    : g.result === 'loss' ? hi > 75 ? `You were clearly ahead at one point, so you can beat ${bot}. The next step is holding on to a lead.` : hi < 58 ? `${bot} got ahead and stayed there. Games like this teach a lot, and the moments below are a good place to start.` : 'It was an even game for a long time before it slipped away.'
    : hi > 75 ? 'You had a big advantage at one point. Getting there is the hard part, and turning it into a win comes with practice.' : lo < 25 ? 'You were behind and still saved the game. That takes patience.' : 'Neither side gave much away.';
  // Turning point: the move after which the winner never let go again.
  const keys = [], put = (i, title, text) => { if (!keys.some(k => k.i === i)) keys.push({ i, title, text }); };
  if (g.result !== 'draw') {
    const good = x => g.result === 'win' ? x >= 60 : x <= 40; let t = n; while (t > 0 && good(w[t - 1])) t--;
    if (t > 0 && t < n + 1 && cls[t - 1] > 1) put(t - 1, 'Turning point', mover(t - 1) ? `After ${tell(said[t - 1], 'you', 'your')}, the game swung toward ${bot}.` : `${tell(said[t - 1], bot, 'the')}, and the game swung your way.`);
  }
  if (star) put(star.i, 'A move to be proud of', `${tell(said[star.i], 'You', 'your')}${{ doubleCheck: ', a double check', fork: ', a fork', skewer: ', a skewer', discoveredAttack: ', a discovered attack', sacrifice: ', a sacrifice that works', capturingDefender: ', removing a defender', pin: ', a pin', promotion: '' }[star.tag] || ', winning material'}.`);
  let miss = -1, worst = -1;
  for (let i = 1; i < n; i++) if (mover(i)) { if (cls[i] > 2 && cls[i - 1] > 2 && (miss < 0 || d[i] > d[miss])) miss = i; if (cls[i] > 2 && (worst < 0 || d[i] > d[worst])) worst = i; }
  if (miss >= 0) put(miss, 'A missed chance', `${bot} had just made a mistake. ${tell(said[miss], 'You', 'your')}, and the chance was gone.`);
  if (worst >= 0) put(worst, 'The biggest lesson', `${tell(said[worst], 'You', 'your')}. Of all your moves, this one is the most useful to look at again.`);
  keys.sort((a, b) => a.i - b.i);
  const cost = Object.entries(g.notes).filter(([i, x]) => x.kind && Profile.SLIP[x.kind]).sort((a, b) => d[b[0]] - d[a[0]])[0], tip = cost ? Profile.SLIP[cost[1].kind] : null;
  return { cls, how, story, op, w, acc: side.map(acc), count, phases: ['Opening', 'Middle of the game', 'Endgame'].map((t, i) => [t, phases[i].length > 2 ? acc(phases[i]) : null]).filter(x => x[1] !== null), keys, tip };
}
const api = { run, summary, win, grade, LABEL, ONE };
if (node) module.exports = api; else root.Match = api;
})(typeof self !== 'undefined' ? self : this);
