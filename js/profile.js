/* The coach's report. analyse() looks through one finished game; report() turns many of those into friendly words.
   Tone rule: praise is specific, every slip is something to try next, and nothing is ever said about the person, only about moves. */
(function (root) {
'use strict';
const node = typeof module !== 'undefined' && module.exports;
const C = node ? require('./engine.js') : root.Chess, Coach = node ? require('./coach.js') : root.Coach, Bot = node ? require('./bot.js') : root.Bot;
const { mFrom, mTo, mFlag } = C, cl = (v, m) => Math.max(-m, Math.min(m, v)), KEEP = 60;

/* ---------- openings ---------- */
let book = null;
const key = p => p.fen().split(' ').slice(0, 2).join(' ');
function loadBook(text) { book = new Map(); for (const l of text.split('\n')) { const i = l.indexOf('|'); if (i < 0) continue; const p = new C.Position(); for (const u of l.slice(0, i).split(' ')) p.make(p.fromUci(u)); book.set(key(p), l.slice(i + 1)); } }
function opening(moves) { // the last named position reached, so a different move order still counts
  const p = new C.Position(); let name = '', at = 0;
  for (let i = 0; i < Math.min(12, moves.length); i++) { p.make(p.fromUci(moves[i])); const n = book && book.get(key(p)); if (n) { name = n; at = i + 1; } }
  return { name, at };
}

/* ---------- one game ---------- */
const GOOD_TAGS = ['mate', 'doubleCheck', 'fork', 'skewer', 'discoveredAttack', 'pin', 'capturingDefender', 'sacrifice', 'promotion'];
function analyse(g, S, opt) {
  const o = Object.assign({ depth: 4, ms: 90 }, opt), p = new C.Position(), op = opening(g.moves);
  const r = { ver: 2, id: g.when, bot: g.bot, you: g.you, res: g.result, op: op.name, n: 0, c: [0, 0, 0, 0], ph: [[0, 0], [0, 0], [0, 0]], castle: 0, queen: 0, dev: 0, chk: 0, cap: 0, trade: 0, fwd: 0, low: 0, high: 0, slips: [], best: [] };
  const homes = new Set(g.you > 0 ? [1, 2, 5, 6] : [113, 114, 117, 118]), tags = {}; // knights and bishops still at home
  for (let i = 0; i < g.moves.length; i++) {
    const u = g.moves[i], m = p.fromUci(u);
    if (p.t !== g.you) { p.make(m); homes.delete(mTo(m)); continue; }
    const n = ++r.n, a = Math.abs(p.b[mFrom(m)]), cap = p.captured(m), heavy = p.pieces(1).concat(p.pieces(-1)).reduce((s, x) => s + (Math.abs(p.b[x]) > 1 && Math.abs(p.b[x]) < 6 ? C.POINTS[Math.abs(p.b[x])] : 0), 0);
    const phase = heavy <= 20 ? 2 : i < 20 ? 0 : 1, legal = p.moves().length;
    const res = S.go(p, { depth: o.depth, ms: o.ms }), b = res.lines[0], v = b.m === m ? b.v : S.go(p, { only: [m], depth: res.depth || 1, ms: o.ms }).lines[0].v;
    const loss = b.m === m ? 0 : Math.max(0, cl(b.v, 700) - cl(v, 700));
    r.low = Math.min(r.low, cl(v, 1000)); r.high = Math.max(r.high, cl(v, 1000));
    // Once a game is decided, almost anything keeps it decided, so those moves say little about how well someone plays.
    const decided = Math.min(b.v, v) > 700 || Math.max(b.v, v) < -700, raw = b.m === m ? 0 : b.v - v;
    if (!decided) { r.ph[phase][0]++; r.ph[phase][1] += loss; }
    const q = loss < 40 ? 0 : loss < 140 ? 1 : loss < 300 ? 2 : 3; if (!decided) r.c[q]++;
    if (loss >= 140) { const e = Coach.explainWrong(p, m, p.uci(b.m), S, { ms: 160, depth: 5 }); if (!e.ok) r.slips.push({ k: e.kind, u, i, loss: Math.round(loss) }); }
    else if (raw < 30 && legal > 1) { const d = Coach.describe(p, m), t = GOOD_TAGS.find(x => d.tags.includes(x)); if (t && (t !== 'pin' && t !== 'sacrifice' || v > -100)) { tags[t] = (tags[t] || 0) + 1; r.best.push({ t, u, i, s: GOOD_TAGS.indexOf(t) }); } else if (cap && p.see(m) >= 200) r.best.push({ t: 'hangingPiece', u, i, s: 20 }); }
    if (mFlag(m) === 2) r.castle = n; if (a === 5 && n <= 6 && !cap && r.dev < 2 && (g.you > 0 ? mTo(m) >> 4 >= 3 : mTo(m) >> 4 <= 4)) r.queen = 1;
    if (homes.has(mFrom(m))) { homes.delete(mFrom(m)); if (n <= 10) r.dev++; }
    if (cap) { r.cap++; if (Math.abs(p.see(m)) < 80 && cap > 1) r.trade++; }
    if (a !== 6 && (g.you > 0 ? mTo(m) >> 4 >= 4 : mTo(m) >> 4 <= 3)) r.fwd++;
    p.make(m); if (p.inCheck()) r.chk++;
  }
  r.tags = tags; r.slips.sort((x, y) => y.loss - x.loss); r.slips.length = Math.min(3, r.slips.length); r.kinds = r.slips.map(s => s.k); r.best.sort((x, y) => x.s - y.s); r.best.length = Math.min(2, r.best.length);
  // Enough of the game to show these moments again later.
  r.moves = r.slips.length || r.best.length ? g.moves.slice(0, 1 + Math.max(0, ...r.slips.concat(r.best).map(s => s.i))) : [];
  return r;
}

/* ---------- words ---------- */
const TAG = { mate: 'finishing with checkmate', doubleCheck: 'giving a double check', fork: 'forks, where one piece attacks two things', skewer: 'skewers', discoveredAttack: 'discovered attacks', pin: 'pins', capturingDefender: 'removing a defender', sacrifice: 'sacrifices that work', promotion: 'promoting pawns', hangingPiece: 'picking up free pieces' };
const ONE = { mate: 'Checkmate', doubleCheck: 'A double check', fork: 'A fork', skewer: 'A skewer', discoveredAttack: 'A discovered attack', pin: 'A pin', capturingDefender: 'Removing the defender', sacrifice: 'A sacrifice that worked', promotion: 'A promotion', hangingPiece: 'Winning material' };
const SLIP = {
  hangsMoved: { t: 'Landing squares', one: 'Once, a piece landed on a square where it could be taken. It happens to every player, and it is one of the quickest things to improve.', x: 'Now and then a piece lands on a square where it can be taken. It happens to every player, and it is one of the quickest things to improve.', d: 'Before you let go of a piece, ask: "Can anything take it there?"', go: 'theme/hangingPiece', b: 'Practice free pieces' },
  losesOther: { t: 'The piece you were not looking at', x: 'You tend to concentrate on your own plan, and sometimes a different piece needs help at that moment. Having a plan is a good sign. This just adds one glance to it.', d: 'After your opponent moves, take one look around: "What is attacked now?"', go: 'lesson/thinking', b: 'Lesson: How to think' },
  tactic: { t: 'Double attacks', one: 'One move gave your opponent a way to attack two things at once. These are hard to see, and learning to find them yourself is the best way to spot them coming.', x: 'Some moves gave your opponent a way to attack two things at once. These are hard to see, and learning to find them yourself is the best way to spot them coming.', d: 'Look for squares where one enemy piece could hit two of yours.', go: 'theme/fork', b: 'Practice forks' },
  allowsMate: { t: 'Your king\'s safety', one: 'In one game your king ran short of space. That is very common, and a small habit fixes most of it.', x: 'A few games turned on your king being short of space. That is very common, and a small habit fixes most of it.', d: 'Before each move, check every way your opponent could give check.', go: 'theme/backRankMate', b: 'Practice back rank' },
  missed: { t: 'Extra chances', x: 'Your moves were often fine, and there was something even better on the board. That is a nice problem to have.', d: 'When you see a good move, take a breath and look for one more.', go: 'solve', b: 'Solve puzzles' },
  stalemate: { t: 'Finishing off', x: 'You reached a winning position, and it ended as a draw. Getting there was the hard part.', d: 'When you are far ahead, check that your opponent still has a move.', go: 'lesson/stalemate', b: 'Lesson: Stalemate' }
};
SLIP.evenTrade = SLIP.missed; SLIP.draw = SLIP.stalemate;
const STYLES = {
  attack: { n: 'The Adventurer', x: 'You like to go forward. Your pieces often cross into your opponent\'s half, and you enjoy asking questions rather than answering them. Games with you are rarely dull.', plus: 'Players like you create chances out of nothing.', tip: 'To make your attacks stronger still, bring one more piece along before you strike.' },
  calm: { n: 'The Builder', x: 'You like a solid position. You keep things tidy on your side of the board, and wait for the right moment.', plus: 'Solid positions give your opponent little to aim at.', tip: 'When everything is in place, try a small step forward and see what it stirs up.' },
  tactic: { n: 'The Trickster', x: 'You notice when pieces line up. Forks, pins and surprise attacks turn up in your games more than usual.', plus: 'Players like you can turn a game around in one move.', tip: 'Quiet moves that improve your least active piece will give your tricks more chances to appear.' },
  trade: { n: 'The Simplifier', x: 'You are happy to swap pieces and make the position clearer. You like to see what is going on, which is a very practical way to play.', plus: 'Players like you do well when the board empties out.', tip: 'Trades work best when you are ahead. When it is level, ask who the swap helps.' },
  round: { n: 'The All-Rounder', x: 'You mix things up. You attack when it makes sense, trade when it helps, and do not lean on one kind of game.', plus: 'Players like you are hard to prepare for.', tip: 'Notice which games you enjoy the most. That is often where your own style is hiding.' }
};
/* Typical values and spread per move, measured over games between the app's own bots of beginner to club strength. */
const BASE = { fwd: [.27, .08], tac: [.09, .05], trade: [.025, .02] };
const sum = (l, f) => l.reduce((a, x) => a + f(x), 0), pc = (a, b) => b ? Math.round(a / b * 100) : 0, plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const top = o => Object.entries(o).sort((a, b) => b[1] - a[1]);
const family = n => n.split(':')[0];

/* games: analysed games, newest first. themes: puzzle results { theme: [seen, right] }. */
function report(games, themes, names) {
  const G = games.filter(g => g.n >= 5 || g.res === 'win'), n = G.length, mv = sum(G, g => g.n), out = { games: n, good: [], work: [], habits: [], next: [], moments: [], openings: { w: [], b: [] } };
  const th = Object.entries(themes || {}).filter(([k, x]) => x[0] >= 3 && names[k]).map(([k, x]) => ({ k, r: x[1] / x[0], n: x[0] })).sort((a, b) => b.r - a.r);
  out.short = !n && games.length > 0; // only very short games so far
  out.enough = n > 0 || th.length > 0; if (!out.enough) return out;
  const c = [0, 1, 2, 3].map(i => sum(G, g => g.c[i])), kinds = {}, tags = {};
  for (const g of G) { for (const k of g.kinds) { const s = SLIP[k] ? (SLIP[k] === SLIP.missed ? 'missed' : SLIP[k] === SLIP.stalemate ? 'stalemate' : k) : 'missed'; kinds[s] = (kinds[s] || 0) + 1; } for (const k in g.tags) tags[k] = (tags[k] || 0) + g.tags[k]; }
  const judged = c[0] + c[1] + c[2] + c[3], good = pc(c[0], judged), wins = G.filter(g => g.res === 'win').length;
  out.numbers = { games: n, moves: mv, good, slips: n ? Math.round(c[3] / n * 10) / 10 : 0 };
  out.trust = !n ? out.short ? 'This is based on your puzzles. Your games so far were very short, and one longer game will tell me much more.' : 'This is based on your puzzles. Play a bot and I can tell you about your openings and style too.' : n < 3 ? `This is a first impression from ${plural(n, 'game')}, so take it lightly. It gets better with every game you finish.` : n < 8 ? `This comes from ${n} games. A few more and the picture will be clearer.` : `This comes from your last ${n} games.`;
  // recent form: compare halves
  const J = G.filter(g => sum(g.c, x => x) >= 5);
  if (J.length >= 8) { // only when the difference is clearly bigger than the usual ups and downs
    const h = Math.floor(J.length / 2), rates = l => l.map(g => (g.c[3] + g.c[2] * .5) / sum(g.c, x => x)), mean = l => sum(l, x => x) / l.length, vr = l => { const m = mean(l); return sum(l, x => (x - m) ** 2) / (l.length - 1) / l.length; }, now = rates(J.slice(0, h)), was = rates(J.slice(h));
    if (mean(was) - mean(now) > 1.7 * Math.sqrt(vr(now) + vr(was))) out.good.push('You are improving. Your recent games have fewer slips than the ones before them.');
  }
  if (n) {
    if (c[0]) out.good.push(good >= 75 ? `${good}% of your moves were as good as the best move, or very close to it. That is steady, thoughtful chess.` : good >= 55 ? `More than half of your moves, ${good}%, were as good as the best move or very close to it. You find sensible moves on your own.` : `You played ${plural(c[0], 'move')} that ${c[0] === 1 ? 'was' : 'were'} as good as the best on the board. ${c[0] === 1 ? 'That is a decision' : 'Each one is a decision'} you got right.`);
    const back = G.filter(g => g.low < -300 && g.res !== 'loss').length; if (back) out.good.push(back > 1 ? `You do not give up. ${back} times you were behind and still won or drew.` : 'You do not give up. In one game you were well behind and still saved it.');
    const t = top(tags).filter(x => x[1] > 1); if (t.length) out.good.push(`You have an eye for ${TAG[t[0][0]]}${t[1] ? `, and also for ${TAG[t[1][0]].replace(/,.*/, '')}` : ''}.`);
    const cs = G.filter(g => g.castle).length; if (n > 1 && cs / n >= .6) out.good.push(`You castled in ${cs} of ${n} games. Keeping your king safe is a habit many players take years to learn.`);
    const dv = sum(G, g => g.dev) / n; if (dv >= 3) out.good.push('You bring your knights and bishops out early, so your army is ready when the action starts.');
  }
  const strong = th.filter(x => x.r >= .6).slice(0, 2); if (strong.length) out.good.push(`Your strongest puzzle ${strong.length > 1 ? 'topics are' : 'topic is'} ${strong.map(x => names[x.k].toLowerCase()).join(' and ')}.`);
  if (!out.good.length) out.good.push('You keep showing up and trying hard positions. That is what makes players improve.');
  // slips, most frequent first
  for (const [k, x] of top(kinds).slice(0, 2)) out.work.push(Object.assign({ n: x }, SLIP[k], x === 1 && SLIP[k].one ? { x: SLIP[k].one } : {}, k === 'tactic' && tags.fork > 1 ? { x: 'You find forks well. The next step is spotting the ones your opponent has.' } : {}));
  const weak = th.filter(x => x.r < .5).reverse()[0]; if (weak && out.work.length < 3) out.work.push({ t: names[weak.k], x: `This is the puzzle idea that asks the most of you at the moment. A short burst of practice helps more than you would expect.`, d: 'Five of these in a row is plenty for one day.', go: 'theme/' + weak.k, b: 'Practice it' });
  // style
  if (n >= 2) {
    const z = { fwd: sum(G, g => g.fwd) / mv, tac: sum(G, g => sum(Object.values(g.tags), x => x) + g.chk * .5) / mv, trade: sum(G, g => g.trade) / mv };
    for (const k in z) z[k] = cl((z[k] - BASE[k][0]) / BASE[k][1], 2);
    const pick = Object.entries({ attack: z.fwd, calm: -z.fwd, tactic: z.tac, trade: z.trade }).sort((a, b) => b[1] - a[1])[0];
    const s = STYLES[pick[1] > .5 ? pick[0] : 'round'], at = v => Math.round(50 + v * 22);
    out.style = Object.assign({ sure: n >= 5, bars: [['Patient', 'Adventurous', at(z.fwd)], ['Quiet moves', 'Tricks and checks', at(z.tac)], ['Keeps pieces on', 'Likes to trade', at(z.trade)]] }, s);
  }
  // openings
  for (const [side, y] of [['w', 1], ['b', -1]]) {
    const m = {}; for (const g of G) if (g.you === y && g.op) { const f = family(g.op), x = m[f] = m[f] || { name: f, n: 0, w: 0, l: 0, v: {} }; x.n++; if (g.res === 'win') x.w++; if (g.res === 'loss') x.l++; if (g.op !== f) x.v[g.op.slice(f.length + 2)] = (x.v[g.op.slice(f.length + 2)] || 0) + 1; }
    out.openings[side] = Object.values(m).sort((a, b) => b.n - a.n).slice(0, 4).map(x => ({ name: x.name, n: x.n, w: x.w, l: x.l, line: Object.keys(x.v).length === 1 && Object.values(x.v)[0] === x.n ? Object.keys(x.v)[0] : '' }));
  }
  if (n) {
    const l = sum(G, g => g.ph[0][1]) / Math.max(1, sum(G, g => g.ph[0][0])); out.openings.note = n === 1 ? l < 25 ? 'In this game you came out of the opening in good shape.' : 'One tip for the first moves: bring out your pieces, then castle. There is nothing to memorize.' : l < 25 ? 'You come out of the opening in good shape most of the time.' : l < 55 ? 'You usually reach the middle of the game with everything to play for.' : 'The first moves are where a little practice would pay off soonest. You do not need to memorize anything: bring out your pieces, then castle.';
    // habits, stated neutrally
    const q = G.filter(g => g.queen).length, cs = G.filter(g => g.castle), dv = sum(G, g => g.dev) / n;
    const long = G.filter(g => g.n >= 10);
    if (q > 1 && q / n > .5) out.habits.push('Your queen likes to come out early. It is fun and sometimes works at once. Try letting a knight and a bishop go first, so she is not chased around.');
    if (cs.length) out.habits.push(`When you castle, it is usually around move ${Math.round(sum(cs, g => g.castle) / cs.length)}.`);
    if (long.length > 1 && long.filter(g => g.castle).length / long.length < .4) out.habits.push('Your king often stays in the middle. Castling in the first ten moves would give you one thing less to worry about.');
    if (dv < 2 && n > 1) out.habits.push('Early on, your knights and bishops often wait at home. Inviting a new piece into the game each move makes everything easier later.');
    const ph = ['opening', 'middle of the game', 'endgame'].map((t, i) => [t, sum(G, g => g.ph[i][0]), sum(G, g => g.ph[i][1])]).filter(x => x[1] >= 8).map(x => [x[0], x[2] / x[1]]).sort((a, b) => a[1] - b[1]);
    if (n > 2 && ph.length > 1 && ph[ph.length - 1][1] > ph[0][1] * 1.3 + 5 && !(ph[0][0] === 'opening' && l >= 55) && !(ph[ph.length - 1][0] === 'opening' && l < 25)) out.habits.push(`You play the ${ph[0][0]} best. The ${ph[ph.length - 1][0]} has the most room to grow.`);
    const lost = G.filter(g => g.high > 400 && g.res !== 'win').length; if (lost) out.habits.push(`${lost > 1 ? `In ${lost} games` : 'In one game'} you were clearly ahead and it did not turn into a win. Getting ahead is the hard part. When you are, slow down and keep it simple.`);
    out.habits.push(`${wins ? `You won ${wins} of ${n}` : `You have finished ${plural(n, 'game')}`}. ${wins * 2 >= n ? 'If it starts to feel easy, try a stronger bot.' : 'If you want a gentler game, Echo adjusts to you.'}`);
  }
  // moments worth another look
  const pushM = (g, s, kind) => out.moments.push({ kind, title: kind === 'good' ? ONE[s.t] : SLIP[s.k] ? SLIP[s.k].t : 'Another idea', moves: g.moves, i: s.i, you: g.you, bot: g.bot });
  const bs = G.flatMap(g => g.best.map(s => [g, s])).sort((a, b) => a[1].s - b[1].s), sl = G.flatMap(g => g.slips.slice(0, 1).map(s => [g, s])).slice(0, 2);
  const kindsSeen = new Set(), mixed = bs.filter(x => !kindsSeen.has(x[1].t) && kindsSeen.add(x[1].t)); // different kinds first
  mixed.concat(bs.filter(x => !mixed.includes(x))).slice(0, 3).forEach(x => pushM(x[0], x[1], 'good')); sl.forEach(x => pushM(x[0], x[1], 'learn'));
  return out;
}
const api = { loadBook, opening, analyse, report, KEEP, SLIP };
if (node) module.exports = api; else root.Profile = api;
})(typeof self !== 'undefined' ? self : this);
