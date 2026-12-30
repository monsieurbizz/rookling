/* Turns positions and moves into plain-English teaching text.
   describe()      explains a good move (never mentions moves that are still to be found)
   explainWrong()  explains why a move fails (never mentions the solution)
   Text may contain [[term]] or [[term|shown text]] markers, which the UI links to the glossary. */
(function (root) {
'use strict';
const C = typeof module !== 'undefined' && module.exports ? require('./engine.js') : root.Chess;
const { P, N, B, R, Q, K, VAL, NAMES, sqn, mFrom, mTo, mPromo, mFlag, mateIn } = C;

const abs = Math.abs, nm = (pos, s) => NAMES[abs(pos.b[s])];
const cap1 = s => s[0].toUpperCase() + s.slice(1);
const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
const at = (pos, s) => `${nm(pos, s)} on ${sqn(s)}`;
const worth = c => c >= 850 ? 'a queen' : c >= 450 ? 'a rook' : c >= 280 ? 'a minor piece (a knight or bishop)' : c >= 150 ? 'two pawns' : 'a pawn';
const mirrorWho = you => you ? { S: 'You', s: 'you', p: 'your', P: 'Your', o: "your opponent's", O: 'Your opponent' } : { S: 'Your opponent', s: 'your opponent', p: 'their', P: 'Their', o: 'your', O: 'You' };

/* "knight takes the rook on d5 (Nxd5)" */
function words(pos, m) {
  const f = mFrom(m), t = mTo(m), san = pos.san(m);
  if (mFlag(m) === 2) return `castling ${t > f ? 'kingside' : 'queenside'} (${san})`;
  const c = pos.captured(m), n = nm(pos, f);
  let s = c ? `${n} takes the ${NAMES[c]} on ${sqn(t)}` : `${n} to ${sqn(t)}`;
  if (mPromo(m)) s += `, becoming a ${NAMES[mPromo(m)]}`;
  return `${s} (${san})`;
}

function checkers(pos) { return pos.attackers(pos.king(pos.t), -pos.t); }

/* Can the side to move safely take whatever stands on s? */
function canWin(pos, s) {
  let best = 0;
  for (const m of pos.moves()) if (mTo(m) === s && pos.captured(m)) best = Math.max(best, pos.see(m));
  return best;
}
/* Same question for side t, even when it is not t's turn. */
function threatOn(pos, s, t) {
  if (pos.t === t) return canWin(pos, s);
  if (pos.inCheck(pos.t)) return pos.attackers(s, t).length && abs(pos.b[s]) !== K ? 1 : 0;
  pos.makeNull(); const v = canWin(pos, s); pos.undoNull(); return v;
}

/* Valuable things the piece on s is hitting. pos is after the move, opponent to play. */
function targets(pos, s) {
  const t = pos.b[s] > 0 ? 1 : -1, me = VAL[abs(pos.b[s])], out = [];
  for (const x of pos.attacksFrom(s)) {
    const p = pos.b[x] * t;
    if (p >= 0) continue;
    const a = -p;
    if (a === K || (a > P && (VAL[a] > me + 50 || !pos.attackers(x, -t).length))) out.push(x);
  }
  return out.sort((a, b) => VAL[abs(pos.b[b])] - VAL[abs(pos.b[a])]);
}
function lineTactics(pos, s) { // pins and skewers made by the slider on s
  const t = pos.b[s] > 0 ? 1 : -1, a = abs(pos.b[s]), out = [];
  const ds = a === B ? [17, 15, -17, -15] : a === R ? [1, 16, -1, -16] : a === Q ? [17, 15, -17, -15, 1, 16, -1, -16] : [];
  for (const d of ds) {
    let x = s + d, first = -1;
    for (; !(x & 0x88); x += d) {
      const p = pos.b[x] * t;
      if (!p) continue;
      if (p > 0) break;
      if (first < 0) { first = x; continue; }
      const f = abs(pos.b[first]), b = abs(pos.b[x]);
      if (f !== P && f !== K && VAL[b] > VAL[f] && (b === K || VAL[b] > VAL[a])) out.push({ type: 'pin', front: first, back: x });
      else if (b !== P && (f === K || (VAL[f] > VAL[b] && VAL[f] > VAL[a])) && (VAL[b] > VAL[a] || !pos.attackers(x, -t).length)) out.push({ type: 'skewer', front: first, back: x });
      break;
    }
  }
  return out;
}
function discovered(before, m, after) { // friendly slider uncovered by the move
  const t = before.t, f = mFrom(m), to = mTo(m), out = [];
  for (let i = 0; i < 8; i++) {
    const d = [17, 15, -17, -15, 1, 16, -1, -16][i];
    let x = f + d; while (!(x & 0x88) && !after.b[x]) x += d;
    if (x & 0x88) continue;
    const p = after.b[x] * t;
    if (x === to || !(p === Q || p === (i < 4 ? B : R))) continue;
    let y = f - d; while (!(y & 0x88) && !after.b[y]) y -= d;
    if ((y & 0x88) || after.b[y] * t >= 0 || y === to) continue;
    const v = abs(after.b[y]);
    if (v === K || (v > P && (VAL[v] > VAL[p] + 50 || !after.attackers(y, -t).length))) out.push({ by: x, on: y });
  }
  return out;
}

function mateText(pos, you) { // pos: side to move is checkmated
  const t = pos.t, k = pos.king(t), ch = checkers(pos), w = mirrorWho(you), out = [];
  const kingOf = you ? 'The enemy king' : 'Your king';
  out.push(`That is [[checkmate]]. ${kingOf} on ${sqn(k)} is attacked by ${ch.length > 1 ? 'both ' : ''}${list(ch.map(s => `the ${at(pos, s)}`))}, and there is no way out:`);
  const own = [], cov = [];
  const save = pos.b[k]; pos.b[k] = 0;
  for (const d of [17, 16, 15, 1, -1, -15, -16, -17]) {
    const x = k + d;
    if (x & 0x88) continue;
    if (pos.b[x] * t > 0) own.push(x);
    else { const a = pos.attackers(x, -t); if (a.length) cov.push([x, a[0], pos.b[x]]); }
  }
  pos.b[k] = save;
  if (cov.length) {
    const by = new Map(); for (const [x, a] of cov) { if (!by.has(a)) by.set(a, []); by.get(a).push(sqn(x)); }
    out.push('• It cannot run: ' + list([...by].map(([a, xs]) => `the ${at(pos, a)} covers ${list(xs)}`)) + '.');
  }
  if (own.length) out.push(`• ${own.length > 1 ? 'Its own pieces block' : 'Its own piece blocks'} ${list(own.map(sqn))}.`);
  if (ch.length > 1) out.push('• Two pieces give check at once, so capturing or blocking one is not enough.');
  else {
    const c = ch[0], adj = Math.max(abs((c & 7) - (k & 7)), abs((c >> 4) - (k >> 4))) === 1, a = abs(pos.b[c]);
    out.push(a === N || adj ? `• Nobody can safely capture the ${nm(pos, c)}${adj && pos.attackers(c, -t).length ? `, because it is protected by the ${at(pos, pos.attackers(c, -t)[0])}` : ''}.` : `• Nothing can capture the ${nm(pos, c)} or step in between.`);
  }
  return out;
}

/* Explain a move that is good for the mover. you: the mover is the user. forced: opponent reply inside a line. */
function describe(pos, m, opt) {
  const you = !opt || opt.you !== false, w = mirrorWho(you), out = [], tags = [];
  const f = mFrom(m), to = mTo(m), t = pos.t, c = pos.captured(m), a = abs(pos.b[f]);
  const see = c ? pos.see(m) : 0, legal = pos.moves().length, wasCheck = pos.inCheck();
  const wasThreat = !wasCheck && a !== K ? threatOn(pos, f, -t) : 0;
  const w1 = words(pos, m);
  const after = pos.clone(); after.make(after.fromUci(pos.uci(m)));
  const headline = cap1(w1) + '.';
  if (after.isMate()) return { head: headline, text: mateText(after, you), tags: ['mate'], ideas: ['mate'] };
  if (opt && opt.reply) { // opponent's reply: keep it short
    if (legal === 1) out.push(`This was ${w.p} only legal move.`);
    else if (wasCheck) out.push(c ? `${w.S} got out of check by capturing the ${NAMES[c]}.` : a === K ? `${w.S} had to deal with the check, so the king moved.` : `${w.S} had to deal with the check, so ${w.p} ${NAMES[a]} blocked it.`);
    else if (c) out.push(opt.last === to && pos.st.length && pos.st[pos.st.length - 1][1] ? `${w.S} took back on ${sqn(to)}.` : `${w.S} grabbed the ${NAMES[c]} on ${sqn(to)}.`);
    else if (wasThreat > 0) out.push(`${w.S} moved the ${NAMES[a]} because it was under attack.`);
    else out.push(`${w.S} tried to limit the damage with the ${NAMES[a]}.`);
    if (after.inCheck()) out.push('Careful: it is also a check, so you must respond to that.');
    return { head: headline, text: out, tags, ideas: [] };
  }
  const chk = after.inCheck(), ch = chk ? checkers(after) : [];
  const safe = canWin(after, to) <= 0;
  const tg = targets(after, to);
  const disc = discovered(pos, m, after), lt = lineTactics(after, to);
  if (ch.length > 1) { tags.push('doubleCheck'); out.push(`It is a [[double check]]: ${list(ch.map(s => `the ${at(after, s)}`))} both attack the king, so the king is forced to move.`); }
  else if (chk) out.push(ch[0] === to ? `It gives [[check]], so ${w.s === 'you' ? 'your opponent has' : 'you have'} to respond to the king first.` : `It uncovers a check from the ${at(after, ch[0])}. That is a [[discovered attack|discovered check]].`);
  if (mPromo(m)) { tags.push('promotion'); out.push(`The pawn reached the last rank and [[promotion|promoted]] to a ${NAMES[mPromo(m)]}.`); }
  if (c) {
    const defended = after.attackers(to, -t).length > 0;
    if (!defended) { tags.push('hangingPiece'); out.push(`It takes a ${NAMES[c]} that nothing protects any more, so it is free ([[hanging piece]]).`); }
    else if (see >= 80 && VAL[a] < VAL[c]) out.push(`${w.S} give${you ? '' : 's'} up at most a ${NAMES[a]} (${C.POINTS[a] || '-'}) for a ${NAMES[c]} (${C.POINTS[c]}), a [[piece values|winning trade]].`);
    else if (see >= 80) out.push(canWin(after, to) > 0 || after.moves().some(x => mTo(x) === to) ? `It wins material: ${w.s} come${you ? '' : 's'} out ahead after all the captures on ${sqn(to)}.` : `The ${NAMES[c]} looks protected, but its defender cannot actually recapture.`);
    else if (see > -80) out.push(`It trades a ${NAMES[a]} for a ${NAMES[c]}.`);
    // did the captured piece guard something that can now be taken?
    const loose = [];
    for (const x of pos.attacksFrom(to)) if (pos.b[x] * t < 0 && abs(pos.b[x]) > P && abs(pos.b[x]) !== K && after.b[x] && after.attackers(x, t).length && !after.attackers(x, -t).filter(y => y !== to).length) loose.push(x);
    if (loose.length) { tags.push('capturingDefender'); out.push(`The ${NAMES[c]} was guarding the ${at(after, loose[0])}, so this [[removing the defender|removes the defender]].`); }
  }
  const sacrifice = !safe && (c ? see : -VAL[a]) <= -150;
  if (sacrifice) { tags.push('sacrifice'); out.push(`It is a [[sacrifice]]: ${w.p} ${NAMES[a]} can be captured, but ${w.s} get${you ? '' : 's'} more back than ${you ? 'you' : 'they'} give.`); }
  if (tg.length > 1 && (safe || sacrifice)) { tags.push('fork'); out.push(`${sacrifice ? 'It also attacks' : `It is a [[fork]]: the ${NAMES[mPromo(m) || a]} attacks`} the ${list(tg.slice(0, 3).map(s => at(after, s)))} at the same time${sacrifice ? '' : ', and it is hard to save both'}.`); }
  for (const d of disc) if (abs(after.b[d.on]) !== K) { tags.push('discoveredAttack'); out.push(`Moving out of the way opens a [[discovered attack]]: the ${at(after, d.by)} now hits the ${at(after, d.on)}.`); break; }
  if (safe || sacrifice) for (const x of lt) {
    tags.push(x.type);
    if (x.type === 'pin') out.push(`It [[pin|pins]] the ${at(after, x.front)}: if that piece moves, the ${at(after, x.back)} behind it is exposed.`);
    else out.push(`It is a [[skewer]]: when the ${at(after, x.front)} moves away, the ${at(after, x.back)} behind it can be taken.`);
    break;
  }
  if (!out.length || (out.length === 1 && chk && !tags.length)) {
    if (tg.length === 1 && abs(after.b[tg[0]]) !== K) out.push(`It attacks the ${at(after, tg[0])}.`);
    if (!chk) {
      after.makeNull();
      const mv = after.moves(), mate = mv.find(x => { after.make(x); const r = after.isMate(); after.undo(); return r; });
      after.undoNull();
      if (mate) { tags.push('mateThreat'); out.push('It creates a threat of [[checkmate]] on the next move, which has to be answered.'); }
    }
    if (a === P && (t > 0 ? to >> 4 : 7 - (to >> 4)) >= 5) out.push('It pushes a pawn close to [[promotion]], where it becomes a queen.');
    if (wasThreat > 0 && safe) out.push(`It also gets the ${NAMES[a]} out of danger.`);
    if (wasCheck && !out.length) out.push(`It gets ${w.s} out of check in the best way.`);
    if (chk && out.length === 1) out.push('A forcing move like this leaves very few replies, which makes it easier to calculate what comes next.');
    if (!out.length) out.push(c ? `It gives up a little material, because the position ${w.s} get${you ? '' : 's'} in return is worth more.` : `It is a [[quiet move]]. There is no check or capture, but it improves ${w.p} position and sets up what comes next.`);
  }
  const ideas = [...new Set(tags)];
  return { head: headline, text: out, tags: ideas, ideas };
}

/* What the opponent's move does, for free play. pos is before the move. */
function comment(pos, m) {
  const t = pos.t, to = mTo(m), c = pos.captured(m), out = [], after = pos.clone();
  after.make(after.fromUci(pos.uci(m)));
  const mine = s => abs(after.b[s]) !== K, chk = after.inCheck();
  if (c) out.push(`It captured your ${NAMES[c]}.`);
  if (mPromo(m)) out.push(`The pawn [[promotion|promoted]] to a ${NAMES[mPromo(m)]}.`);
  if (chk) out.push('You are in [[check]], so deal with that first.');
  else {
    after.makeNull();
    const mate = after.moves().some(x => { after.make(x); const r = after.isMate(); after.undo(); return r; });
    after.undoNull();
    if (mate) out.push('Watch out: it threatens [[checkmate]] on the next move.');
    const hit = after.pieces(-t).filter(s => mine(s) && threatOn(after, s, t) >= 80).sort((a, b) => VAL[abs(after.b[b])] - VAL[abs(after.b[a])]);
    if (hit.length) out.push(`Your ${list(hit.slice(0, 3).map(s => at(after, s)))} ${hit.length > 1 ? 'are' : 'is'} in danger.`);
  }
  if ((c ? pos.see(m) : -canWin(after, to)) <= -80) out.push('Take a good look: that move may have been a mistake.');
  return { head: cap1(words(pos, m)) + '.', text: out };
}

/* Balance change for side t after playing a list of uci moves, stopping where captures calm down. */
function netAfter(pos, line, t) {
  const p = pos.clone(), start = p.material(t) - p.material(-t); let val = start;
  for (let i = 0; i < line.length; i++) {
    const m = p.fromUci(line[i]); if (!m) break;
    const quiet = !p.captured(m) && !mPromo(m) && !p.inCheck();
    p.make(m); val = p.material(t) - p.material(-t);
    if (i > 1 && quiet && !p.inCheck()) break;
  }
  // settle: let the side to move finish one last winning capture
  let g = 0; for (const m of p.moves()) if (p.captured(m)) g = Math.max(g, p.see(m));
  return val - start + (p.t === t ? g : -g);
}

/* Why the user's move m is not the answer. best: solution uci, used only for scoring and never written out.
   Returns { kind, ok, head, text, reply } where ok = "good, but not the move": the UI does not count it as a miss. */
function explainWrong(pos, m, best, S, opt) {
  const o = Object.assign({ ms: 700, depth: 6 }, opt), t = pos.t, f = mFrom(m), to = mTo(m), a = abs(pos.b[f]);
  const text = [], played = words(pos, m), head = cap1(played) + '.';
  const uci = pos.uci(m), piece = NAMES[mPromo(m) || a];
  const after = pos.clone(); after.make(after.fromUci(uci));
  if (after.isMate()) return { kind: 'mate', ok: true, solved: true, head, text: mateText(after, true), reply: null };
  if (after.isStalemate()) return { kind: 'stalemate', head, text: ['This is [[stalemate]]. Your opponent is not in check but has no legal move, so the game is a draw on the spot and your advantage is gone.', 'When you are winning, always check that your opponent still has a move to play.'], reply: null };
  if (after.insufficient()) return { kind: 'draw', head, text: ['There are too few pieces left for anyone to give checkmate, so this is a draw.'], reply: null };

  const bm = best && pos.fromUci(best);
  const bv = bm ? S.go(pos, { only: [bm], depth: o.depth, ms: o.ms / 2 }).lines[0].v : 0;
  const res = S.go(after, { depth: o.depth, ms: o.ms });
  const rm = res.lines[0].m, v = -res.lines[0].v, line = S.pv(after, rm, 6), reply = after.uci(rm);
  const rw = words(after, rm), rTo = mTo(rm), rc = after.captured(rm), rf = mFrom(rm);
  const mi = mateIn(v), bmi = mateIn(bv), chk = after.inCheck(), c = pos.captured(m);
  const net = netAfter(pos, [uci].concat(line), t);
  const done = (kind, extra) => Object.assign({ kind, ok: false, head, text, reply, net }, extra);

  if (mi > 0) { text.push('This still wins by force, so your instinct is good. There is a quicker way to finish, though.', 'Look for a move that gives the king even less room.'); return done('slower', { ok: true }); }
  if (bmi <= 0 && v > 150 && v >= bv - 45) { text.push('That is a strong move too, so it does not count against you.', 'This puzzle is looking for something slightly more precise. Is there an even more forcing way?'); return done('good', { ok: true }); }

  if (mi < 0) {
    const n = -mi;
    if (n === 1) {
      const z = after.clone(); z.make(z.fromUci(reply));
      text.push(`This allows ${rw}, and that is [[checkmate]] against you.`);
      text.push(mateText(z, false).filter(x => x[0] === '•').slice(0, 2).join('\n'));
    } else text.push(`This lets your opponent force [[checkmate]] in ${n} moves, starting with ${rw}.`);
    if (hadThreat(pos, reply)) text.push('That danger was already there before you moved. Ask yourself "what is my opponent threatening?" before every move.');
    else text.push('Before you commit to a move, look at every check your opponent could give in reply.');
    return done('allowsMate');
  }

  const z = after.clone(); z.make(z.fromUci(reply));
  const st = C.evaluate(pos), loses = net <= -80 && v - st <= -40; // the line must agree with the deeper search
  if (rc && rTo === to) { // the moved piece simply gets taken
    const seeV = after.see(rm), byP = abs(after.b[rf]);
    if (c && abs(VAL[c] - VAL[a]) <= 40 && seeV - VAL[c] < 80) {
      text.push(`You took a ${NAMES[c]}, but your opponent takes back with ${rw}. That is only an even trade, so you have not gained anything.`);
      text.push('Before trading, ask whether there is a way to win something instead of swapping it.');
      return done('evenTrade');
    }
    const def = after.attackers(to, t).length;
    if (seeV > 0 && (!c || seeV - VAL[c] >= 80)) {
      if (!def) text.push(`Your ${piece} on ${sqn(to)} has nothing protecting it, so your opponent takes it with the ${NAMES[byP]}: ${rw}.`);
      else if (VAL[byP] < VAL[mPromo(m) || a]) text.push(`Your ${piece} on ${sqn(to)} is protected, but it can be taken by a ${NAMES[byP]}: ${rw}. Even if you take back, you lose more than you win ([[piece values]]).`);
      else if (after.attackers(to, -t).length > def) text.push(`Your ${piece} on ${sqn(to)} is attacked more times than it is defended, so ${rw} wins material.`);
      else text.push(`Your ${piece} on ${sqn(to)} can be taken: ${rw}. The exchanges there cost you material.`);
      if (mPromo(rm)) text.push('Their pawn also becomes a queen when it captures there.');
      else if (c && VAL[mPromo(m) || a] > VAL[c]) text.push(`You did get a ${NAMES[c]} first, but the ${piece} was worth more.`);
      if (chk) text.push('Giving check only helps if the checking piece cannot simply be captured.');
      text.push(`Before moving a piece, check whether an enemy piece can already reach that square.`);
      return done('hangsMoved');
    }
  }
  const zt = describe(after, rm, { you: false });
  if (rc && loses) {
    const wasDef = pos.attackers(rTo, t).includes(f), wasAtt = threatOn(pos, rTo, -t) > 0;
    text.push(`After this, your opponent plays ${rw}.`);
    if (wasDef && !after.attackers(rTo, t).length) text.push(`Your ${NAMES[a]} was the piece protecting ${sqn(rTo)}. Once it moved away, the ${NAMES[rc]} there was left [[hanging piece|hanging]].`);
    else if (wasAtt) text.push(`Your ${NAMES[rc]} on ${sqn(rTo)} was already under attack, and this move did nothing about it.`);
    else if (!pos.attackers(rTo, -t).includes(rf) && after.attackers(rTo, -t).includes(rf)) text.push(`Moving your ${NAMES[a]} opened the line towards your ${at(after, rTo)}.`);
    else text.push(`That costs you about ${worth(-net)}.`);
    text.push('Look at which of your pieces are attacked, and whether they have enough protection, before you move.');
    return done('losesOther');
  }
  if (loses) {
    text.push(`After this, your opponent has a strong answer: ${rw}.`);
    const why = zt.text.find(x => /\[\[(fork|pin|skewer|discovered|promot|double|checkmate)/.test(x));
    const hit = z.pieces(t).filter(s => abs(z.b[s]) !== K && !z.inCheck() && threatOn(z, s, -t) > 0).sort((x, y) => VAL[abs(z.b[y])] - VAL[abs(z.b[x])]).slice(0, 2);
    if (why) text.push(why.replace(/^It /, 'That move '));
    else if (hit.length > 1) text.push(`Now your ${list(hit.map(s => at(z, s)))} are both in danger at the same time.`);
    else if (hit.length) text.push(`Now your ${at(z, hit[0])} is in trouble.`);
    text.push(`You would end up losing about ${worth(-net)}.`);
    return done('tactic');
  }
  if (v - st < -200) { text.push(`After this, your opponent plays ${rw}. Nothing is taken straight away, but your position gets harder from here.`, 'Try to picture the next few moves for both sides before you decide.'); return done('missed'); }
  // Not losing anything: it just misses the chance.
  const gain = net >= 80 && v - st >= 40;
  if (gain) text.push(`This should win you ${worth(net)}, so it is not a bad move. But the position offers more than that.`);
  else if (chk) {
    if (rc && rTo === to) text.push(`It is a check, but your opponent just answers with ${rw}.`);
    else if (abs(after.b[rf]) === K) text.push(`It is a check, but the king simply steps to ${sqn(rTo)} and is fine. You used your move without gaining anything.`);
    else text.push(`It is a check, but your opponent answers it comfortably with ${rw}.`);
    text.push('A check is only useful if it leads somewhere. Think about what you would play after the reply.');
  } else {
    const tg = targets(after, to).filter(s => abs(after.b[s]) !== K);
    if (tg.length && canWin(after, to) <= 0) text.push(`Attacking the ${at(after, tg[0])} is a reasonable idea, but it is slow. Your opponent has time to answer with ${rw}.`);
    else if (c) text.push(`Taking the ${NAMES[c]} is tempting, but after ${rw} your opponent is fine.`);
    else if (rc) text.push(`This does not create a real threat, and your opponent gets to play ${rw}.`);
    else text.push(`This does not lose anything right away, but it does not create a real threat either. It gives your opponent time for ${rw}.`);
  }
  if (v < -250) text.push('You are behind here, so an ordinary move is not enough. You need something that forces matters.');
  else if (!gain && !chk) text.push('Look at [[checks, captures, threats]] first: moves that force your opponent to respond.');
  else if (gain) text.push('When you see a good move, look for a better one.');
  return done('missed', { ok: false });
}
function hadThreat(pos, u) {
  if (pos.inCheck()) return false;
  pos.makeNull(); let r = false;
  const m = pos.fromUci(u);
  if (m) { pos.make(m); r = pos.isMate(); pos.undo(); }
  pos.undoNull(); return r;
}

const THEME_HINT = {
  mate: 'The enemy king is in serious trouble. Look for a way to finish the game.',
  mateIn1: 'You can finish the game this very move. Which of your moves gives check and leaves the king nowhere to go?',
  fork: 'Look for one move that attacks two things at once.',
  pin: 'Look along the straight lines and diagonals. Is an enemy piece stuck because something more valuable is behind it?',
  skewer: 'Two enemy pieces are lined up. Attack the front one and see what is behind it.',
  discoveredAttack: 'One of your pieces is blocking another. What happens if it steps aside with a threat?',
  doubleCheck: 'Can you give check with two pieces at once?',
  hangingPiece: 'Look at every enemy piece and ask what protects it. One of them is not safe.',
  capturingDefender: 'An enemy piece is doing an important job. What if it disappeared?',
  deflection: 'An enemy piece is doing an important job. Can you drag it away?',
  attraction: 'Can you lure an enemy piece onto a worse square?',
  trappedPiece: 'One enemy piece is running out of safe squares.',
  sacrifice: 'Giving something up can be worth it here. Do not rule out moves that seem to lose a piece.',
  promotion: 'A pawn is close to becoming a queen. How can you help it?',
  advancedPawn: 'Your most advanced pawn matters here.',
  backRankMate: 'Look at the king on its back rank. Does it have any room to breathe?',
  smotheredMate: 'The king is boxed in by its own pieces. Which piece can jump over them?',
  quietMove: 'The best move is not a check or a capture. What could you prepare?',
  defensiveMove: 'You are under pressure. Find the move that keeps everything together.',
  zugzwang: 'Your opponent would love to pass. Find a move that leaves them only bad choices.',
  interference: 'Can you put a piece between two enemy pieces that rely on each other?',
  intermezzo: 'You do not have to take back right away. Is there a stronger move first?',
  xRayAttack: 'One of your pieces works straight through another piece.',
  endgame: 'With few pieces left, kings and pawns become powerful.'
};
const HINT_ORDER = ['mateIn1', 'smotheredMate', 'backRankMate', 'doubleCheck', 'fork', 'skewer', 'discoveredAttack', 'trappedPiece', 'capturingDefender', 'hangingPiece', 'pin', 'promotion', 'deflection', 'attraction', 'intermezzo', 'interference', 'xRayAttack', 'zugzwang', 'mate', 'quietMove', 'sacrifice', 'defensiveMove', 'advancedPawn', 'endgame'];
/* Three gradual clues for the current solver move. */
function hints(pos, best, themes, step) {
  const m = pos.fromUci(best), d = describe(pos, m), out = [];
  const own = d.tags[0] === 'mate' ? ['mateIn1'] : d.tags;
  const th = HINT_ORDER.find(x => own.includes(x)) || (step ? null : HINT_ORDER.find(x => x !== 'mateIn1' && themes.includes(x)));
  out.push({ text: THEME_HINT[th] || 'Start with your most forcing moves: checks, then captures, then threats.' });
  const after = pos.clone(); after.make(after.fromUci(best));
  const c = pos.captured(m), chk = after.inCheck();
  out.push({ text: chk && c ? 'The move is a capture that also gives check.' : chk ? 'The move gives check.' : c ? 'The move is a capture.' : mPromo(m) ? 'The move promotes a pawn.' : 'The move is not a check and not a capture.' });
  out.push({ text: `Move your ${at(pos, mFrom(m))}. Where should it go?`, square: sqn(mFrom(m)) });
  return out;
}

const api = { describe, comment, explainWrong, hints, words, targets, lineTactics, discovered, canWin, mateText, netAfter };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Coach = api;
})(typeof self !== 'undefined' ? self : this);
