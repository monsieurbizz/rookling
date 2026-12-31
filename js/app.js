(function () {
'use strict';
const C = self.Chess, K = self.Coach, St = self.Store, V = self.Voice, R = self.Profile, S = St.S, { LESSONS, GLOSSARY, THEMES, THEME_INFO } = self.Lessons;
const $ = (q, e) => (e || document).querySelector(q), app = $('#app'), sheet = $('#sheet');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const rich = s => esc(s).replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, t, l) => `<a class="term" role="button" tabindex="0" data-term="${t.toLowerCase()}">${l || t}</a>`);
const ICON = { home: '<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>', bot: '<rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 8V4M9.5 13v1M14.5 13v1M2.5 13v2M21.5 13v2"/>', flame: '<path d="M12 3c1 4 5 5.500 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 .3 1.500 1 2 1.500 2C11 8 10.500 5.500 12 3z"/>', play: '<path d="M8 5l11 7-11 7z"/>', inf: '<path d="M7 9a3 3 0 1 0 0 6c3 0 7-6 10-6a3 3 0 1 1 0 6c-3 0-7-6-10-6z"/>', book: '<path d="M4 5h6a2 2 0 0 1 2 2v12a2 2 0 0 0-2-2H4zM20 5h-6a2 2 0 0 0-2 2v12a2 2 0 0 1 2-2h6z"/>', target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>', redo: '<path d="M5 12a7 7 0 1 0 2-5M7 3v4h4"/>', bulb: '<path d="M9 18h6M10 21h4M8 14a6 6 0 1 1 8 0c-1 1-1 2-1 2H9s0-1-1-2z"/>', back: '<path d="M15 5l-7 7 7 7"/>', gear: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>', next: '<path d="M9 5l7 7-7 7"/>', check: '<path d="M5 13l4 4L19 7"/>', share: '<path d="M12 15V3M8 7l4-4 4 4M7 11H5v10h14V11h-2"/>', plus: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8M8 12h8"/>', dot: '<circle cx="12" cy="12" r="7"/>', chat: '<path d="M5 5h14v10H11l-4 4v-4H5z"/>', say: '<path d="M4 10v4h3l5 4V6L7 10zM15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>', stop: '<rect x="7" y="7" width="10" height="10" rx="2"/>' };
const ic = (n, c) => `<svg class="ic ${c || ''}" viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;

/* ---------- background workers (built from blobs so they work from app assets) ---------- */
const calls = new Map(); let callId = 0, coachW, genW, studyW = null;
async function startWorkers() {
  const get = f => fetch('js/' + f).then(r => { if (!r.ok) throw Error(f); return r.text(); });
  const [e, c, g, b] = await Promise.all(['engine.js', 'coach.js', 'generator.js', 'bot.js'].map(get));
  const mk = src => new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
  mkStudy = async () => { const [p, book] = await Promise.all([get('profile.js'), get('../data/openings.txt')]), w = mk(e + '\n' + c + '\n' + b + '\n' + p + '\nconst S=new Chess.Searcher();onmessage=e=>{const d=e.data;if(d.book){Profile.loadBook(d.book);return}let r=null;try{r=Profile.analyse(d,S)}catch(x){}postMessage({id:d.when,r})}'); w.postMessage({ book }); return w; };
  mkMatch = async () => { const [p, t, book] = await Promise.all([get('profile.js'), get('match.js'), get('../data/openings.txt')]), w = mk(e + '\n' + c + '\n' + p + '\n' + t + '\nonmessage=e=>{const d=e.data;Profile.loadBook(d.book);const S=new Chess.Searcher(),it=Match.run(d.g,S);let r;while(!(r=it.next()).done)postMessage({x:r.value});postMessage({r:r.value})}'); return [w, book]; };
  coachW = mk(e + '\n' + c + '\n' + b + `\nconst S=new Chess.Searcher();onmessage=e=>{const d=e.data;try{if(d.game){const p=Bot.replay(d.game);let r=null;if(d.ask==='review')r=Bot.review(p,p.fromUci(d.m),S);else if(d.ask==='best')r=Bot.bestMove(p,S);else{const x=Bot.pick(p,d.lvl,S);r={m:p.uci(x.m),v:x.v}}return postMessage({id:d.id,r})}const p=new Chess.Position(d.fen);postMessage({id:d.id,r:Coach.explainWrong(p,p.fromUci(d.m),d.best,S)})}catch(x){postMessage({id:d.id,fail:1})}}`);
  coachW.onmessage = ev => { const f = calls.get(ev.data.id); calls.delete(ev.data.id); if (f) f(ev.data); };
  coachW.onerror = () => { coachW = null; for (const f of calls.values()) f({ fail: 1 }); calls.clear(); };
  genW = mk(e + '\n' + c + '\n' + g + `\nconst G=new Gen.Generator();let on=false,min=0,t=0;function go(){t=0;if(!on)return;const p=G.step();if(p&&(p.rating>=min||Math.random()<.25))postMessage(p);t=setTimeout(go,8)}onmessage=e=>{on=e.data.on;min=e.data.min||0;if(on&&!t)go()}`);
  genW.onmessage = ev => { St.addGenerated(ev.data); pump(); if (waiting) waiting(); };
  pump();
}
/* Looks through finished games one at a time for the coach's report, then shuts its worker down. */
let mkStudy = null, studying = null;
const unread = () => S.games.filter(g => g.when && !S.prof.some(p => p.id === g.when));
function study(tick) {
  if (tick) studyTick = tick;
  return studying = studying || (async () => {
    const skip = new Set();
    try {
      studyW = await mkStudy();
      for (let g; (g = unread().find(x => !skip.has(x.when)));) {
        const r = await new Promise((res, rej) => { studyW.onmessage = ev => res(ev.data.r); studyW.onerror = rej; studyW.postMessage({ bot: g.bot, you: g.you, moves: g.moves, result: g.result, when: g.when }); });
        if (r) { S.prof.push(r); S.prof.sort((x, y) => y.id - x.id); S.prof.length = Math.min(S.prof.length, R.KEEP); St.save(); } else skip.add(g.when);
        if (studyTick) studyTick();
      }
    } catch (e) { /* tried again next time */ }
    if (studyW) studyW.terminate(); studyW = null; studying = null; studyTick = null;
  })();
}
let studyTick = null;
/* Works out the match analysis for one game. Gives null if the player leaves or it fails. */
let mkMatch = null;
async function lookBack(g, live, tick) {
  const d = { bot: g.bot, you: g.you, moves: g.moves, notes: g.notes, result: g.result }; let w = null;
  try {
    const [k, book] = await mkMatch(); w = k; // the background worker does it if there is one
    const r = await new Promise((res, rej) => { const stop = setInterval(() => { if (!live()) { clearInterval(stop); res(null); } }, 300); w.onerror = rej; w.onmessage = e => { if (e.data.r) { clearInterval(stop); res(e.data.r); } else tick(e.data.x); }; w.postMessage({ g: d, book }); });
    w.terminate(); return r;
  } catch (e) { if (w) w.terminate(); }
  try {
    const it = self.Match.run(d, new C.Searcher(), { depth: 4, ms: 80 });
    for (;;) { await new Promise(r => setTimeout(r, 12)); if (!live()) return null; const r = it.next(); if (r.done) return r.value; tick(r.value); }
  } catch (e) { return null; }
}
let waiting = null;
function pump() { if (genW) genW.postMessage({ on: S.started && !document.hidden && !location.hash.startsWith('#game') && (S.queue.length < 16 || !!waiting), min: St.level() - 350 }); }
const fresh = () => { if (self.appReady && !document.hidden && sheet.hidden && (location.hash.slice(1) || 'home') === 'home') route(); };
document.addEventListener('visibilitychange', () => { pump(); fresh(); }); // a new day may have started
self.onOtherTab = () => { self.Sound.sync(); fresh(); };
/* If the background worker is missing or fails, the same work is done here instead, so no screen is left waiting. */
let own;
function local(d) {
  own = own || new C.Searcher();
  if (!d.game) { const p = new C.Position(d.fen); return K.explainWrong(p, p.fromUci(d.m), d.best, own); }
  const p = self.Bot.replay(d.game);
  if (d.ask === 'review') return self.Bot.review(p, p.fromUci(d.m), own);
  if (d.ask === 'best') return self.Bot.bestMove(p, own);
  const x = self.Bot.pick(p, d.lvl, own); return { m: p.uci(x.m), v: x.v };
}
const engine = o => new Promise(res => { const id = ++callId, back = a => res(a.fail ? local(o) : a.r); if (!coachW) return setTimeout(() => back({ fail: 1 }), 30); calls.set(id, back); coachW.postMessage(Object.assign({ id }, o)); });
const explain = (fen, m, best) => engine({ fen, m, best });

/* ---------- feedback ---------- */
const tone = l => self.Sound.tone(l);
const buzz = p => { if (S.set.vibrate && navigator.vibrate) try { navigator.vibrate(p); } catch (e) { /* unsupported */ } };
const fx = { move: () => tone([[230, .07, .35, 'triangle']]), take: () => tone([[320, .06, .4, 'triangle'], [180, .09, .4, 'triangle']]), good: () => { tone([[660, .12, .12], [880, .2, .12]]); buzz(15); }, bad: () => { tone([[220, .14, .14], [175, .22, .14]]); buzz([25, 60, 25]); }, win: () => { tone([[523, .12, .12], [659, .12, .12], [784, .3, .12]]); buzz(30); } };

/* ---------- sheets and glossary ---------- */
function openSheet(title, body, btns) {
  sheet.innerHTML = `<div role="dialog" aria-label="${esc(title)}"><h2>${esc(title)}</h2><p>${rich(body)}</p><div class="foot">${btns.map((b, i) => `<button class="${b[2] || ''}" data-i="${i}">${esc(b[0])}</button>`).join('')}</div></div>`;
  if (sheet.hidden) opener = document.activeElement;
  sheet.hidden = false; const dlg = sheet.firstChild; dlg.tabIndex = -1; dlg.setAttribute('aria-modal', 'true'); dlg.focus({ preventScroll: true });
  sheet.onclick = e => { const b = e.target.closest('button'); if (b) { closeSheet(); const f = btns[b.dataset.i][1]; if (f) f(); } else if (e.target === sheet) closeSheet(); };
}
let opener = null;
const closeSheet = () => { if (sheet.hidden) return; sheet.hidden = true; if (opener && opener.isConnected && opener !== document.body) opener.focus({ preventScroll: true }); opener = null; };
/* A short remark above the coach's text, replaced by the next one. */
const note = t => { const p = $('.panel'); if (!p) return; const o = $('.note', p); if (o) o.remove(); if (!t) return; const n = document.createElement('p'); n.className = 'note'; n.innerHTML = rich(t); p.prepend(n); p.scrollTop = 0; };
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !sheet.hidden) closeSheet();
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('a[data-term]')) { e.preventDefault(); e.target.click(); }
});
/* A quick double tap must not press the button that has just replaced the first one. */
let tapped = null;
document.addEventListener('click', e => {
  const b = e.detail && e.target.closest('.foot button'), o = tapped; if (!b) return;
  tapped = { b, t: e.timeStamp, x: e.clientX, y: e.clientY };
  if (o && o.b !== b && e.timeStamp - o.t < 350 && Math.hypot(e.clientX - o.x, e.clientY - o.y) < 24 && !b.matches('[data-a],[data-z]')) { e.stopPropagation(); e.preventDefault(); }
}, true);
document.addEventListener('click', e => {
  const t = e.target.closest('[data-term]'); if (t) { const g = GLOSSARY[t.dataset.term]; if (g) openSheet(g[0], g[1], [['Got it', null, 'pri']]); return; }
  const g = e.target.closest('[data-go]'); if (g) { if (side.contains(g) && location.hash === '#' + g.dataset.go) route(); else location.hash = g.dataset.go; }
  if (e.target.closest('[data-back]')) back();
  if (e.target.closest('[data-say-it]')) sayIt();
});
/* Where we are in the app's own history, so Back never leaves the app or lands on the same screen twice. */
const stack = []; let at = -1, swapping = false;
function track() { const h = location.hash || '#home', s = history.state; if (s && s.at !== undefined) at = s.at; else { if (!swapping || at < 0) at++; history.replaceState({ at }, ''); } swapping = false; stack[at] = h; }
const swap = h => { if (at > 0 && stack[at - 1] === h) return history.back(); if ((location.hash || '#home') === h) return route(); swapping = true; location.replace(h); };
const back = () => { if (at > 0) history.back(); else swap('#home'); };

/* ---------- computers: a menu at the side, and keys ---------- */
const side = $('#side', document), MENU = [['home', 'home', 'Home'], ['solve', 'play', 'Puzzles'], ['play', 'bot', 'Play a bot'], ['lessons', 'book', 'Lessons'], ['themes', 'target', 'Themes'], ['review', 'redo', 'Mistakes'], ['report', 'chat', "Coach's report"], ['settings', 'gear', 'Settings']];
const UNDER = { game: 'play', past: 'play', lesson: 'lessons', words: 'lessons', theme: 'themes', again: 'review', moment: 'report', stats: 'home', endless: 'solve', voice: 'settings', credits: 'settings', license: 'settings' };
function menu(n) {
  side.hidden = !S.started; const d = St.due().length, on = UNDER[n] || n;
  side.innerHTML = `<div class="logo"><img alt="" src="rookling.svg"><span>Rookling</span></div>` + MENU.map(m => `<button data-go="${m[0]}" title="${m[2]}" ${m[0] === on ? 'aria-current="page"' : ''}>${ic(m[1])}<span>${m[2]}</span>${m[0] === 'review' && d ? `<b>${d}</b>` : ''}</button>`).join('');
}
const KEYS = [['Left and right arrows', 'Step through moves'], ['Enter', 'The main button, such as Next puzzle'], ['H', 'Hint'], ['U', 'Undo in a bot game'], ['Esc', 'Close a message'], ['?', 'Show this list']];
const showKeys = () => { openSheet('Keyboard shortcuts', '', [['Got it', null, 'pri']]); const d = document.createElement('div'); d.className = 'keys'; d.innerHTML = KEYS.map(k => `<div><kbd>${k[0]}</kbd><span>${k[1]}</span></div>`).join(''); sheet.querySelector('.foot').before(d); };
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || !sheet.hidden || !S.started || e.target.closest && e.target.closest('input,textarea')) return;
  const press = q => { const b = $(q); if (b && !b.disabled) { e.preventDefault(); b.click(); return true; } return false; }, k = e.key.toLowerCase();
  if (k === 'arrowleft' || k === 'arrowright') {
    const st = [...app.querySelectorAll('.steps button')], i = st.findIndex(b => b.classList.contains('on')), to = st[i + (k === 'arrowleft' ? -1 : 1)];
    if (st.length) { e.preventDefault(); if (to) to.click(); } else if (!press(k === 'arrowleft' ? '[data-a]' : '[data-z]') && !e.repeat) press(k === 'arrowleft' ? '[data-p]' : '[data-n]');
  } else if (e.repeat) return;
  else if (k === 'enter') { if (!e.target.closest || !e.target.closest('button,a,summary')) press('.foot .pri'); }
  else if (k === 'h') press('[data-h]');
  else if (k === 'u') press('[data-u]');
  else if (k === '?') { e.preventDefault(); showKeys(); }
});
/* ---------- router ---------- */
let token = 0;
function route() {
  track();
  try { render(); } catch (e) { self.lastError = e; broken(); }
}
/* Last resort: never a blank screen. */
function broken() {
  app.innerHTML = '<div class="scr"><div class="wait"><div><h2>Something went wrong</h2><br><span class="dim">Your progress is saved. Go back to the start screen and try again.</span></div></div><div class="foot"><button class="pri">Start screen</button></div></div>';
  $('.foot button').onclick = () => swap('#home');
}
function render() {
  const h = location.hash.slice(1) || 'home', [n, a] = h.split('/'); token++; closeSheet(); waiting = null; V.leave();
  document.body.dataset.board = S.set.board; document.body.dataset.text = S.set.text;
  menu(n); if (needsInstall) return install();
  if (!S.started) return hello();
  ({ home, solve: () => puzzle('rated'), endless: () => puzzle('endless'), theme: () => THEME_INFO[a] ? puzzle('theme', a) : themes(), review: () => puzzle('review'), again: () => puzzle('early'), themes, play, game, lessons, lesson: () => lesson(a), stats, settings, voice, words, past: () => game(S.games[+a]), report, moment: () => moment(+a), credits, license: () => license(a) }[n] || home)();
  pump();
}
/* The Android back button calls this; returning false lets the app close. */
self.appBack = () => { if (!sheet.hidden) { closeSheet(); return true; } if ((location.hash.slice(1) || 'home') !== 'home' && S.started) { back(); return true; } return false; };
const bar = (title, right, talk) => `<div class="bar"><button class="icb" data-back aria-label="Back">${ic('back')}</button><h1>${esc(title)}</h1><span class="r">${esc(right || '')}</span>${talk ? `<button class="icb" data-say-it aria-label="Read aloud">${ic('say')}</button>` : ''}</div>`;

/* ---------- iPhone: the Home Screen app keeps its own progress, so offer installing before anything else ---------- */
const iOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let needsInstall = iOS && !!self.WEB_APP && !navigator.standalone && !S.started && !matchMedia('(display-mode: standalone)').matches;
function install() {
  app.innerHTML = `<div class="scr hello"><div class="art"><img alt="" src="rookling.svg"></div><h1>Add Rookling to your Home Screen</h1><p>It then opens full screen and works offline.</p><ol class="inst">
  <li>${ic('share')}<span>Open this page in Safari and tap Share. It may be under the ••• menu.</span></li><li>${ic('plus')}<span>Choose Add to Home Screen, then Add.</span></li><li>${ic('play')}<span>Open Rookling from its new icon.</span></li></ol><div class="foot"><button>Use it in the browser instead</button></div></div>`;
  $('.foot button').onclick = () => { needsInstall = false; route(); };
}

/* ---------- first launch ---------- */
function hello() {
  const pc = p => `<img alt="" src="pieces/${S.set.pieces}/${p}.svg">`;
  app.innerHTML = `<div class="scr hello"><div class="art"><img alt="Rookling" src="rookling.svg"></div><h1>How much chess do you know?</h1><p>This sets your starting level. It adapts as you play.</p><div class="ch">
  <button data-r="400" data-l="1">I'm brand new<span>Start with short lessons on how the pieces move</span></button><button data-r="600">I know the rules<span>Start with easy puzzles</span></button><button data-r="1000">I play sometimes<span>Start with two-move tactics</span></button></div></div>`;
  app.querySelectorAll('.ch button').forEach(b => b.onclick = () => { S.started = true; S.novice = !!b.dataset.l; S.rating = S.peak = +b.dataset.r; S.hist = [[Date.now(), S.rating]]; St.save(); fx.good(); if (b.dataset.l) { history.replaceState(null, '', '#home'); location.hash = 'lessons'; } else { location.hash = 'home'; } route(); });
}

/* ---------- home ---------- */
function home() {
  const st = St.streak(), d = St.due().length, dn = LESSONS.filter(l => S.lessons[l.id]).length, wk = Date.now() - 7 * 864e5;
  const base = [...S.hist].reverse().find(h => h[0] < wk) || S.hist[0] || [0, S.rating], ch = S.rating - base[1];
  const nl = S.novice && LESSONS.find(l => /rules|safety/.test(l.group) && !S.lessons[l.id]); // rules and king safety first for people who are new
  rev = null;
  app.innerHTML = `<div class="scr home"><h1 class="vh">Rookling</h1><div class="bar"><button class="chip" data-mode>${S.set.rated ? 'Rated' : 'Casual'}</button><span class="streak ${S.days[St.day()] ? 'on' : ''}" aria-label="${st} day streak">${ic('flame')}${st}</span><button class="icb" data-go="settings" aria-label="Settings">${ic('gear')}</button></div>
  <button class="rate" data-go="stats">${S.set.rated ? `<div class="num">${S.rating}</div><small>${S.played ? `rating${ch ? `, ${ch > 0 ? 'up' : 'down'} ${Math.abs(ch)} this week` : ''}` : 'your level, which moves as you play'}</small>${S.hist.length > 2 ? line(S.hist.slice(-40), 90) : ''}` : `<div class="num">${S.solved}</div><small>${S.solved === 1 ? 'puzzle' : 'puzzles'} played, just for fun</small>`}</button>
  <button class="rep" data-go="report">${ic('chat')}Your coach's report${ic('next')}</button>
  <div class="grid">${nl && !d ? `<button class="tile" data-go="solve">${ic('play')}Puzzles<span>${S.cur ? 'Carry on with yours' : 'Try one any time'}</span></button>` : `<button class="tile" data-go="review">${ic('redo')}Mistakes<span>${d ? d + ' ready to retry' : S.review.length ? 'None due today' : 'Nothing to fix yet'}</span></button>`}<button class="tile" data-go="themes">${ic('target')}Themes<span>${THEMES.reduce((n, g) => n + g[1].length, 0)} skills to train</span></button>
  <button class="tile" data-go="lessons">${ic('book')}Lessons<span>${nl ? 'Next: ' + nl.title : `${dn} of ${LESSONS.length} done`}</span></button><button class="tile" data-go="endless">${ic('inf')}Endless<span>Made on your device</span></button></div>
  <div class="foot"><button data-go="${S.game ? 'game' : 'play'}">${S.game ? 'Resume game' : 'Play a bot'}</button>${nl ? `<button class="pri" data-go="lesson/${nl.id}">${ic('book')}Next lesson</button>` : d && !S.cur ? `<button class="pri" data-go="review">${ic('redo')}Retry ${d > 1 ? d + ' mistakes' : 'a mistake'}</button>` : `<button class="pri" data-go="solve">${ic('play')}${S.cur ? 'Continue puzzle' : 'Solve puzzles'}</button>`}</div></div>`;
  $('[data-mode]').onclick = () => S.set.rated
    ? openSheet('Switch to casual?', `Puzzles and bot games stop changing your rating, and the numbers are hidden. Your rating of ${S.rating} is kept for whenever you want it back.`, [['Stay rated'], ['Go casual', () => { setRated(false); route(); }, 'pri']])
    : openSheet('Switch to rated?', `Puzzles and bot games count toward your rating again, starting from ${S.rating}, right where you left it.`, [['Stay casual'], ['Go rated', () => { setRated(true); route(); }, 'pri']]);
}
function setRated(on) { if (!on && S.set.rated) S.level = Math.max(S.level || 0, S.rating); S.set.rated = on; St.save(); }
function line(h, H) {
  const v = h.map(x => x[1]), lo = Math.min(...v), hi = Math.max(...v), W = 320, y = r => 6 + (H - 12) * (1 - (r - lo) / Math.max(1, hi - lo)), x = i => 4 + (W - 12) * i / (h.length - 1);
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Rating from ${v[0]} to ${v[v.length - 1]}"><polyline points="${v.map((r, i) => x(i).toFixed(1) + ',' + y(r).toFixed(1)).join(' ')}" fill="none" stroke="#f2a93b" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${x(h.length - 1)}" cy="${y(v[v.length - 1])}" r="4.500" fill="#f2a93b" stroke="#12161f" stroke-width="2"/></svg>`;
}

/* ---------- puzzles ---------- */
let lastId = '', rev = null; // rev: this round of going over mistakes
function puzzle(mode, theme, any) {
  const tk = ++token, live = () => tk === token;
  let p;
  if (mode === 'review') {
    const d = St.due(); if (!d.length && rev && rev.n) { const { n, ok } = rev; rev = null; return empty('Mistakes', 'All done for today', `You went back over ${n === 1 ? 'one mistake' : n + ' mistakes'}${ok ? `, and ${ok === n ? n === 1 ? 'got it right first time' : 'got them all right first time' : ok === 1 ? 'one was right first time' : ok + ' were right first time'}` : ''}. ${n === 1 ? 'It returns' : 'They return'} in a few days, so the idea sticks.`); }
    if (!d.length) return empty('Mistakes', S.review.length ? 'Nothing is due today' : 'No mistakes to review', S.review.length ? `${S.review.length} ${S.review.length > 1 ? 'puzzles come' : 'puzzle comes'} back over the next days. Spacing them out is what makes the idea stick.` : 'Puzzles you get wrong are saved here and come back after 1, 3, 7, 16 and 35 days.');
    p = d[0].p; rev = rev || { n: 0, ok: 0 };
  } else if (mode === 'early') { // practice saved mistakes before they are due
    if (!S.review.length) return swap('#review');
    const c = S.review.filter(x => x.p.id !== lastId); p = (c.length ? c : S.review)[Math.random() * (c.length || 1) | 0].p;
  } else p = mode === 'rated' && S.cur ? S.cur.p : St.next(mode, theme, any);
  const old = mode === 'rated' && S.cur || {};
  if (p) lastId = p.id;
  if (!p) {

    app.innerHTML = `<div class="scr">${bar(mode === 'theme' ? themeName(theme) : 'Endless')}<div class="wait"><div class="spin"></div><div><b>Making a new puzzle</b><br><span class="dim">Your device is playing through games to find one. This can take a few seconds.</span></div></div></div>`;
    const since = Date.now(); waiting = () => { if (!live()) return; const late = Date.now() - since > 10000, ok = mode === 'theme' ? S.queue.some(q => q.themes.includes(theme)) : S.queue.some(q => late || St.near(q)); if (ok) { waiting = null; puzzle(mode, theme, late); } }; pump(); setTimeout(() => { if (waiting) waiting(); }, 10100);
    return;
  }
  const start = new C.Position(p.fen); const you = -start.t; const side = you > 0 ? 'White' : 'Black';
  const pos = start.clone(), sol = p.moves.slice(1); const played = [p.moves[0]], log = [];
  let i = 0, hints = old.hints || 0, failed = !!old.scored, scored = !!old.scored, delta = old.delta || 0, state = 'setup', clues = null, slips = 0;
  app.innerHTML = `<div class="scr pz">${bar(side + ' to move', mode === 'review' ? `${rev.n + 1} of ${rev.n + St.due().length}` : S.set.rated ? p.rating : '', 1)}<div class="bwrap"><div></div></div><div class="panel" aria-live="polite"></div><div class="foot"></div></div>`;
  const board = new self.Board($('.bwrap>div'), { onMove, onNote: note, confirm: true, onBlocked: () => { if (state === 'wrong') { retry(); return true; } } }), panel = $('.panel'), foot = $('.foot');
  self.__pz = { p, board, get state() { return state; }, get i() { return i; } };
  board.set(p.fen, you < 0);
  const show = (h, cls, ps, extra) => { panel.innerHTML = `<h2 class="${cls || ''}">${h}</h2>` + ps.map((t, k) => `<p class="${t.tip ? 'tip' : ''}">${rich(t.tip || t)}</p>`).join('') + (extra || ''); panel.scrollTop = 0; };
  const keep = () => { if (mode !== 'rated') return; S.cur = state === 'done' ? null : { p, hints, scored, delta }; St.save(); }; // so leaving does not lose the puzzle
  keep();
  const solveFoot = () => { foot.innerHTML = `<button data-h>${ic('bulb')}Hint</button><button data-g>Show solution</button>`; foot.style.pointerEvents = 'none'; setTimeout(() => { foot.style.pointerEvents = ''; }, 350); /* a double tap on the button before must not land here */ $('[data-h]').onclick = hint; $('[data-g]').onclick = () => openSheet('Show the solution?', scored ? 'You will see each move explained.' : !S.set.rated && mode === 'rated' ? 'You will see each move explained, and the puzzle comes back later under Mistakes.' : 'This counts as a miss, and the puzzle comes back later under Mistakes.', [['Show it', giveUp], ['Keep trying', null, 'pri']]); };
  const sound = m => (pos.captured(m) ? fx.take : fx.move)();
  const goal = () => p.themes.includes('mate') && St.level() < 700 ? 'Find the best move. It leads to checkmate.' : 'Find the best move.';
  setTimeout(() => { if (!live()) return; const m = pos.fromUci(p.moves[0]), w = K.words(pos, m); sound(m); board.play(m); pos.make(m); ask([`Your opponent just played ${w}.`]); }, 550);
  let asked = [];
  function ask(ps) { asked = ps; state = 'solve'; board.on = true; clues = null; hintN = 0; const k = pos.inCheck(); show(i ? 'Your move' : `You are ${side}. Your move.`, '', [...(k ? ['You are in [[check]].'] : []), goal(), ...ps.map(t => ({ tip: t }))]); solveFoot(); }
  let hintN = 0;
  function score(ok) { if (scored) return; scored = true; failed = !ok; delta = St.record(p, ok, Math.min(3, hints), mode); if (mode === 'review' && rev) { rev.n++; if (ok && !hints) rev.ok++; } keep(); }
  function hint() {
    if (!clues) clues = K.hints(pos, sol[i], p.themes, i);
    const n = Math.min(hintN, 2); hintN = n + 1; hints = Math.max(hints, hintN); keep();
    show(`Hint ${hintN} of 3`, '', clues.slice(0, hintN).reverse().map((c, k) => k ? { tip: c.text } : c.text));
    if (clues[n].square) board.cls('hint', [clues[n].square]);
    if (hintN === 3) $('[data-h]').disabled = true;
  }
  async function onMove(m) {
    const uci = pos.uci(m), fen = pos.fen(), want = sol[i]; board.on = false; board.cls('hint', []); sound(m); board.play(m);
    let right = uci === want;
    if (!right) { const q = pos.clone(); q.make(q.fromUci(uci)); right = q.isMate(); } // any checkmate is a correct answer
    if (right) {
      const d = K.describe(pos, m); log.push({ you: true, d, uci }); pos.make(m); played.push(uci); board.cls('good', [C.mTo(m)]);
      i++;
      if (i >= sol.length || uci !== want) return finish();
      state = 'reply'; fx.good(); show('Correct', 'good', [d.head, ...d.text]); foot.innerHTML = '<button class="pri">See the reply</button>';
      $('button', foot).onclick = reply;
      return;
    }
    state = 'thinking'; show('Checking that move', '', [{ tip: 'Looking at what your opponent can do next.' }]); foot.innerHTML = '';
    const r = await explain(fen, uci, want); if (!live()) return;
    state = 'wrong'; board.cls('good', []); board.cls(r.ok ? 'mark' : 'bad', [C.mTo(m)]);
    if (r.reply) board.arrows([[r.reply.slice(0, 2), r.reply.slice(2, 4)]], '#ff6f61');
    if (r.ok) fx.move(); else { fx.bad(); slips++; score(false); }
    const tip = r.text.length > 1 ? r.text.slice(0, -1).concat({ tip: r.text[r.text.length - 1] }) : r.text;
    show(r.ok ? 'Good, but not quite' : 'Not this one', r.ok ? '' : 'bad', [r.head, ...tip]);
    foot.innerHTML = `<button data-h>${ic('bulb')}Hint</button><button class="pri" data-t>${ic('redo')}Try again</button>`;
    $('[data-t]').onclick = retry; $('[data-h]').onclick = () => { retry(); hint(); };
  }
  function retry() { const c = clues, n = hintN; board.set(pos.fen(), you < 0); const l = played[played.length - 1]; board.cls('last', [l.slice(0, 2), l.slice(2, 4)]); ask(asked); clues = c; hintN = n; if (n > 2) { board.cls('hint', [c[2].square]); $('[data-h]').disabled = true; } }
  function reply() {
    const u = sol[i], m = pos.fromUci(u), d = K.describe(pos, m, { you: false, reply: true, last: C.sq(played[played.length - 1].slice(2, 4)) });
    log.push({ d, uci: u }); sound(m); board.play(m); board.cls('good', []); pos.make(m); played.push(u); i++;
    ask([d.head + ' ' + d.text.join(' ')]);
  }
  function giveUp() {
    score(false); state = 'done'; const q = pos.clone();
    for (; i < sol.length; i++) { const m = q.fromUci(sol[i]), y = i % 2 === 0; log.push({ you: y, d: K.describe(q, m, y ? {} : { you: false, reply: true, last: C.sq((i ? sol[i - 1] : p.moves[0]).slice(2, 4)) }), uci: sol[i] }); q.make(m); }
    done('The solution', '', 0);
  }
  function finish() { state = 'done'; score(true); fx.win(); done(failed ? 'Solved in the end' : hints ? 'Solved with a hint' : 'Solved', 'good', log.length - 1); }
  function done(h, cls, at) {
    board.on = false; keep();
    const fens = [], q = start.clone(); q.make(q.fromUci(p.moves[0])); const sans = [];
    for (const l of log) { const m = q.fromUci(l.uci); sans.push(q.san(m)); fens.push(q.fen()); q.make(m); }
    const th = p.themes.filter(t => THEME_INFO[t] && !(t === 'endgame' && p.themes.length > 3)).slice(0, 2);
    const dl = mode === 'rated' && S.set.rated && S.played <= 10 ? `<span class="delta dim">Finding your level, ${S.played} of 10</span>` : mode === 'rated' && S.set.rated ? `<span class="delta ${delta < 0 ? 'bad' : 'good'}">${delta < 0 ? '−' + -delta : '+' + delta} <span class="dim">${S.rating}</span></span>` : '';
    let shownStep = 0;
    const view = (k, anim) => {
      const mine = ++shownStep;
      const l = log[k], m0 = new C.Position(fens[k]), m = m0.fromUci(l.uci);
      if (anim) { board.set(fens[k], you < 0); requestAnimationFrame(() => requestAnimationFrame(() => { if (live() && mine === shownStep) { board.play(m); (m0.captured(m) ? fx.take : fx.move)(); } })); }
      panel.innerHTML = `<h2 class="${cls}"><span>${h}</span>${dl}</h2>${sans.length > 1 ? `<div class="steps">${sans.map((s, j) => `<button data-k="${j}" class="${j === k ? 'on' : ''}">${s}</button>`).join('')}</div>` : ''}<p>${rich(l.d.head)}</p>${l.d.text.map(t => `<p>${rich(t)}</p>`).join('')}${th.length ? `<div class="log">${th.map(t => `<p class="tip"><b>${themeName(t)}.</b> ${esc(THEME_INFO[t])}</p>`).join('')}</div>` : ''}`;
      panel.scrollTop = 0; panel.querySelectorAll('[data-k]').forEach(b => b.onclick = () => view(+b.dataset.k, true));
    };
    view(Math.max(0, at), at === 0 && log.length && board.pos.fen() !== q.fen());
    foot.innerHTML = `<button class="pri">${mode === 'review' && !St.due().length ? 'Done' : 'Next puzzle'}</button>`; $('button', foot).onclick = () => puzzle(mode, theme);
  }
}
const themeName = t => { for (const [, l] of THEMES) for (const x of l) if (x[0] === t) return x[1]; return t; };
function empty(title, h, t) { app.innerHTML = `<div class="scr">${bar(title)}<div class="wait"><div><h2>${esc(h)}</h2><br><span class="dim">${esc(t)}</span></div></div><div class="foot">${title === 'Mistakes' && S.review.length ? '<button data-go="again">Practice now</button>' : ''}<button class="pri" data-go="solve">Solve puzzles</button></div></div>`; }

/* ---------- playing against bots ---------- */
const { BOTS } = self.Bot, botPic = b => `<img class="bp" alt="" src="pieces/${S.set.pieces}/${b.pc}.svg">`;
function play() {
  const rec = id => { const r = S.bots[id]; return r ? `${r[0]} won, ${r[2]} lost${r[1] ? `, ${r[1]} drawn` : ''}` : ''; };
  const row = b => `<button class="row" data-bot="${b.id}">${botPic(b)}<div>${b.name}<span>${b.sub}</span>${rec(b.id) ? `<span class="rec">${rec(b.id)}</span>` : ''}</div>${ic('next')}</button>`;
  app.innerHTML = `<div class="scr">${bar('Play a bot')}<div class="scroll"><h3>Matches your level</h3>${row(BOTS[0])}<h3>Fixed level, easiest first</h3>${BOTS.slice(1).map(row).join('')}${S.games.length ? `<h3>Recent games</h3>${S.games.map((g, i) => { const b = BOTS.find(x => x.id === g.bot) || BOTS[0]; return `<button class="row" data-go="past/${i}">${botPic(b)}<div>${b.name}<span>${{ win: 'You won', loss: 'You lost', draw: 'Draw' }[g.result]} in ${Math.ceil(g.moves.length / 2)} moves, ${new Date(g.when).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span></div>${ic('next')}</button>`; }).join('')}` : ''}</div>${S.game ? '<div class="foot"><button class="pri" data-go="game">Resume your game</button></div>' : ''}</div>`;
  app.querySelectorAll('[data-bot]').forEach(b => b.onclick = () => setup(BOTS.find(x => x.id === b.dataset.bot)));
}
function begin(bot, you) {
  if (bot === 'adapt' && (S.echo === null || !S.bots.adapt)) S.echo = self.Bot.startLevel(St.level());
  S.game = { bot, you, moves: [], v: 0, notes: {}, undo: 0 }; St.save();
  if (location.hash === '#game') route(); else swap('#game');
}
function setup(b) {
  let side = 'w';
  const text = b.id === 'adapt' ? 'Echo eases off when you are struggling and pushes back when you are ahead. It also learns your level from game to game.' : b.sub + '.';
  openSheet(`Play ${b.name}`, text, [['Cancel'], ['Start game', () => {
    const you = side === 'r' ? (Math.random() < .5 ? 1 : -1) : side === 'w' ? 1 : -1;
    begin(b.id, you);
  }, 'pri']]);
  const ex = document.createElement('div'), opp = self.Bot.ratingOf(b, b.id === 'adapt' && (S.echo === null || !S.bots.adapt) ? self.Bot.startLevel(St.level()) : S.echo), sg = r => { const d = St.gameDelta(opp, r, 0); return d < 0 ? '−' + -d : '+' + d; };
  ex.innerHTML = `${S.set.rated ? `<p class="dim">Rated about ${Math.round(opp / 10) * 10}. Win ${sg('win')}, draw ${sg('draw')}, loss ${sg('loss')}. Hints and taking moves back make a win worth less.</p>` : ''}${S.game ? '<p class="bad">This ends your unfinished game without a result.</p>' : ''}<div class="mt seg">${[['w', 'White'], ['b', 'Black'], ['r', 'Random']].map(x => `<button data-s="${x[0]}">${x[1]}</button>`).join('')}</div><button class="row ${S.coach ? 'on' : ''}" data-coach role="switch" aria-checked="${S.coach}"><div>Coach<span>Warns you about mistakes and lets you take them back</span></div><div class="tog"></div></button>`;
  sheet.querySelector('.foot').before(ex);
  const paint = () => ex.querySelectorAll('[data-s]').forEach(x => { x.className = x.dataset.s === side ? 'on' : ''; x.setAttribute('aria-pressed', x.dataset.s === side); }); paint();
  ex.onclick = e => { e.stopPropagation(); const s = e.target.closest('[data-s]'), c = e.target.closest('[data-coach]'); if (s) { side = s.dataset.s; paint(); } if (c) { S.coach = !S.coach; St.save(); c.classList.toggle('on', S.coach); c.setAttribute('aria-checked', S.coach); } };
}
function game(old) {
  const g = old || S.game; if (!g || !g.moves) return swap('#play');
  const tk = ++token, live = () => tk === token && state !== 'over', b = BOTS.find(x => x.id === g.bot) || BOTS[0];
  let pos = self.Bot.replay(g.moves), state = 'you', clues = null, hintN = 0;
  app.innerHTML = `<div class="scr pz">${bar(b.name, '', 1)}<div class="bwrap"><div></div></div><div class="taken"></div><div class="moves" role="group" aria-label="Moves"></div><div class="panel" aria-live="polite"></div><div class="foot"></div></div>`;
  let jump = null; // set once the game is over, so the move list can be clicked
  const board = new self.Board($('.bwrap>div'), { onMove, onNote: note, confirm: true, onBlocked: () => {} }), panel = $('.panel'), foot = $('.foot');
  self.__gm = { board, g, get state() { return state; } };
  const show = (h, cls, ps) => { panel.innerHTML = `<h2 class="${cls || ''}">${h}</h2>` + ps.map(t => `<p class="${t.tip ? 'tip' : ''}">${rich(t.tip || t)}</p>`).join(''); panel.scrollTop = 0; };
  const sound = m => (pos.captured(m) ? fx.take : fx.move)();
  function material(q = pos, list = g.moves) { let d = 0; for (const s of q.pieces(1)) d += C.POINTS[q.b[s]]; for (const s of q.pieces(-1)) d -= C.POINTS[-q.b[s]]; d *= g.you; $('.bar .r').textContent = d ? (d > 0 ? `You +${d}` : `${b.name} +${-d}`) : 'Even'; taken(list); moveList(list.length); }
  function moveList(at) {
    const box = $('.moves'), q = new C.Position(), t = g.moves.map(u => { const m = q.fromUci(u), s = q.san(m); q.make(m); return s; }), tag = jump ? 'button' : 'span'; let h = '';
    t.forEach((s, i) => { h += (i % 2 ? '' : `<i>${i / 2 + 1}</i>`) + `<${tag} data-mv="${i + 1}" class="${i + 1 === at ? 'on' : ''}${g.notes[i] || jump && g.an && self.Match.grade(g.an.d[i]) > 2 ? ' slip' : ''}">${s}</${tag}>`; });
    box.innerHTML = h; if (jump) box.querySelectorAll('[data-mv]').forEach(b => { b.onclick = () => jump(+b.dataset.mv); });
    const on = $('.on', box); if (on) box.scrollTop = on.offsetTop - box.offsetTop - box.clientHeight / 2 + 14;
  }
  function taken(p) { // what each side has captured, counted from the moves so promotions do not confuse it
    const q = new C.Position(), mine = [], theirs = [];
    for (const u of p) { const m = q.fromUci(u), c = q.captured(m); if (c) (q.t === g.you ? mine : theirs).push(c); q.make(m); }
    const pic = (l, t) => l.sort((a, z) => z - a).map(c => `<img alt="" src="pieces/${S.set.pieces}/${t > 0 ? 'w' : 'b'}${C.LET[c]}.svg">`).join(''), n = l => l.length === 1 ? '1 piece' : l.length + ' pieces';
    $('.taken').innerHTML = `<span role="img" aria-label="You captured ${n(mine)}">${pic(mine, -g.you)}</span><span role="img" aria-label="${b.name} captured ${n(theirs)}">${pic(theirs, g.you)}</span>`;
  }
  function draw() { board.set(pos.fen(), g.you < 0); const l = g.moves[g.moves.length - 1]; if (l) board.cls('last', [l.slice(0, 2), l.slice(2, 4)]); material(); }
  function push(u) { const m = pos.fromUci(u); pos.make(m); g.moves.push(u); St.save(); material(); }
  const ended = () => { const o = self.Bot.over(pos); if (o) finish(o.result === 'mate' ? (pos.t === g.you ? 'loss' : 'win') : 'draw', o.why); return !!o; };
  function buttons() {
    foot.innerHTML = `<button data-u ${g.moves.length < (g.you > 0 ? 2 : 3) ? 'disabled' : ''}>Undo</button><button data-h>${ic('bulb')}Hint</button><button data-q>Resign</button>`;
    $('[data-u]').onclick = undo; $('[data-h]').onclick = hint;
    $('[data-q]').onclick = () => openSheet('Resign this game?', 'It counts as a loss, and you can look back over the moves.', [['Keep playing', null, 'pri'], ['Resign', () => { if (live()) finish('loss', 'You resigned.'); }]]);
  }
  function yours(c) { state = 'you'; clues = null; hintN = 0; board.on = true; show('Your move', '', c ? [c.head, ...(c.text.length ? c.text : [{ tip: 'It makes no direct threat. Use the time to improve your position.' }])] : [{ tip: `You have the ${g.you > 0 ? 'white' : 'dark'} pieces.` }]); buttons(); }
  function lastComment() { if (!g.moves.length) return null; const p = self.Bot.replay(g.moves.slice(0, -1)); return K.comment(p, p.fromUci(g.moves[g.moves.length - 1])); }
  async function botTurn() {
    state = 'bot'; board.on = false; foot.innerHTML = ''; show(`${b.name} is thinking`, '', []);
    const lvl = b.id === 'adapt' ? self.Bot.adaptive(S.echo, g.v) : b.lvl, t = Date.now();
    const r = await engine({ game: g.moves.slice(), ask: 'move', lvl }); await new Promise(x => setTimeout(x, Math.max(0, 650 - Date.now() + t)));
    if (!live()) return;
    const m = pos.fromUci(r.m), c = K.comment(pos, m); g.v = r.v; sound(m); board.play(m); push(r.m);
    if (!ended()) yours(c);
  }
  let tryIt = null; const sound2 = (p, m) => (p.captured(m) ? fx.take : fx.move)();
  async function onMove(m) {
    if (state === 'better') return tryIt(m);
    if (state !== 'you') return;
    const u = pos.uci(m), before = g.moves.slice(); state = 'check'; board.on = false; board.cls('hint', []); sound(m); board.play(m); push(u);
    if (!ended()) judge(before, u);
  }
  async function judge(before, u) {
    state = 'check'; board.on = false; foot.innerHTML = ''; show(`${b.name} is thinking`, '', []);
    const r = await engine({ game: before, ask: 'review', m: u }); if (!live()) return;
    if (r) { g.notes[before.length] = { head: r.head, text: r.text, reply: r.reply, loss: r.loss, kind: r.kind }; St.save(); }
    if (r && S.coach) {
      state = 'warn'; buzz([25, 60, 25]); board.cls('bad', [u.slice(2, 4)]); if (r.reply) board.arrows([[r.reply.slice(0, 2), r.reply.slice(2, 4)]], '#ff6f61');
      show(r.kind === 'missed' ? 'There was something better' : 'Careful', 'bad', [r.head, ...r.text.slice(0, -1), { tip: r.text[r.text.length - 1] }]);
      foot.innerHTML = '<button data-k>Play anyway</button><button class="pri" data-t>Take it back</button>';
      $('[data-k]').onclick = () => { g.ok = g.moves.length; St.save(); board.cls('bad', []); board.arrows([]); botTurn(); };
      $('[data-t]').onclick = () => { back1(); g.undo++; St.save(); yours(lastComment()); };
      return;
    }
    botTurn();
  }
  function back1() { g.moves.pop(); delete g.notes[g.moves.length]; pos = self.Bot.replay(g.moves); draw(); }
  function undo() { if (state !== 'you') return; back1(); back1(); g.undo++; St.save(); yours(lastComment()); }
  async function hint() {
    if (state !== 'you') return;
    if ($('.promo')) draw();
    if (!clues) { state = 'hint'; board.on = false; foot.querySelectorAll('button').forEach(x => { x.disabled = true; }); const u = await engine({ game: g.moves.slice(), ask: 'best' }); if (!live()) return; clues = K.hints(pos, u, [], 0); g.undo++; state = 'you'; board.on = true; buttons(); }
    const n = Math.min(hintN, 2); hintN = n + 1; show(`Hint ${hintN} of 3`, '', clues.slice(0, hintN).reverse().map((c, k) => k ? { tip: c.text } : c.text));
    if (clues[n].square) board.cls('hint', [clues[n].square]); if (hintN === 3) $('[data-h]').disabled = true;
  }
  let won = null; // rating change of the game that just ended
  function finish(res, why) {
    state = 'over'; board.on = false; if (g.moves.length > 1) { const d = St.recordGame(self.Bot.ratingOf(b, S.echo), res, g.undo); if (S.set.rated) won = d; } const r = S.bots[b.id] = S.bots[b.id] || [0, 0, 0]; r[res === 'win' ? 0 : res === 'draw' ? 1 : 2]++;
    if (b.id === 'adapt') { S.echo = self.Bot.afterGame(S.echo, res, g.undo > 2, S.lost || 0); S.lost = res === 'loss' ? (S.lost || 0) + 1 : 0; }
    S.days[St.day()] = S.days[St.day()] || 1; S.game = null;
    if (g.moves.length > 1) { g.result = res; g.why = why || ''; g.when = Date.now(); S.games.unshift({ bot: b.id, you: g.you, moves: g.moves, notes: g.notes, result: res, why: g.why, when: g.when }); S.games.length = Math.min(S.games.length, 10); }
    St.save(); (res === 'loss' ? fx.bad : fx.win)(); after(res, why); if (g.moves.length < 2) study();
  }
  const live2 = () => tk === token;
  function after(res, why) { // look back over a finished game
    state = 'over'; board.on = false;
    const title = res === 'win' ? 'You won' : res === 'loss' ? `${b.name} won` : 'Draw', n = g.moves.length; let notes = [], A = null, where = n;
    const ready = () => { notes = Object.keys(g.notes).map(Number).sort((a, z) => a - z); A = g.an ? self.Match.summary(g, b.name) : null; }; ready();
    const wins = (S.bots[b.id] || [0])[0], up = b.id !== 'adapt' && res === 'win' && wins > 1 && BOTS[BOTS.indexOf(b) + 1];
    const more = (h, top) => { const d = document.createElement('div'); d.className = 'mt more'; d.innerHTML = h; if (top) $('h2', panel).after(d); else panel.append(d); return d; };
    const sumUp = () => { // the match analysis
      const mt = why ? '' : `<details><summary>Why it is checkmate${ic('next')}</summary>${K.mateText(pos, res === 'win').map(t => `<p>${rich(t)}</p>`).join('')}</details>`, M = self.Match;
      const head = `<h2 class="${res === 'loss' ? '' : 'good'}"><span>${title}</span>${won === null ? '' : `<span class="delta ${won < 0 ? 'bad' : 'good'}">${won < 0 ? '−' + -won : '+' + won} <span class="dim">${S.rating}</span></span>`}</h2>`;
      if (!A) { panel.innerHTML = head + (n > 1 ? '<p class="dim">Looking through the game for your match analysis.</p><div class="prog"><u></u></div>' : `<p>${esc(why)}</p>`) + mt; return; }
      const pct = v => v === null ? 'n/a' : v + '%', X = i => (i / n * 320).toFixed(1), Y = v => (92 - v * .84).toFixed(1), pts = A.w.map((v, i) => X(i) + ',' + Y(v)).join(' ');
      panel.innerHTML = head + `<p>${esc(A.how)} ${esc(A.story)}</p>
      <h3>Accuracy</h3><div class="acc"><div><b>${pct(A.acc[0])}</b><span>You</span></div><div><b>${pct(A.acc[1])}</b><span>${b.name}</span></div></div>
      <h3>Who was ahead</h3><div class="adv"><svg viewBox="0 0 320 100" preserveAspectRatio="none" role="img" aria-label="Your winning chances through the game, from ${Math.round(A.w[0])} to ${Math.round(A.w[n])} percent"><polygon points="0,50 ${pts} 320,50"/><path d="M0 50H320"/><polyline points="${pts}"/></svg>${A.cls.map((c, i) => c > 2 && (i % 2 ? -1 : 1) === g.you ? `<i style="left:${X(i + 1) / 3.2}%;top:${Y(A.w[i + 1])}%"></i>` : '').join('')}<span>You ahead</span><span>${b.name} ahead</span></div><p class="dim">Tap the graph to jump to a move.${A.cls.some((c, i) => c > 2 && (i % 2 ? -1 : 1) === g.you) ? ' Dots are your mistakes.' : ''}</p>
      ${A.keys.length ? `<h3>Moments that mattered</h3>${A.keys.map(k => `<button class="row" data-key="${k.i + 1}"><div>${k.title}, move ${Math.floor(k.i / 2) + 1}<span>${esc(k.text)}</span></div>${ic('next')}</button>`).join('')}` : ''}
      <h3>Your moves</h3><div class="cnt"><i></i><i>You</i><i>${b.name}</i>${M.LABEL.map((l, i) => `<span class="q${i}">${l}</span><b>${A.count[0][i]}</b><b>${A.count[1][i]}</b>`).join('')}</div>
      ${A.phases.length > 1 || A.op ? `<h3>Part by part</h3>${A.op ? `<p>Opening played: ${esc(A.op)}.</p>` : ''}${A.phases.length > 1 ? A.phases.map(x => `<div class="hb"><div><span>${x[0]}</span><span>${x[1]}%</span></div><i><u style="width:${x[1]}%"></u></i></div>`).join('') : ''}` : ''}
      <h3>What to try next</h3>${A.tip ? `<p>${esc(A.tip.d)}</p><button class="sm" data-go="${A.tip.go}">${esc(A.tip.b)}</button>` : `<p>${up ? `You have beaten ${b.name} ${wins} times. ${up.name} is the next step up.` : res === 'win' ? 'There were no big mistakes to work on. Well played.' : 'Your moves held up well. Play another and see if the chances fall your way.'}</p>`}${mt}`;
      panel.querySelectorAll('[data-key]').forEach(x => { x.onclick = () => ply(+x.dataset.key); });
      $('.adv', panel).onclick = e => { const r = $('.adv svg').getBoundingClientRect(); ply(Math.max(1, Math.min(n, Math.round((e.clientX - r.left) / r.width * n)))); };
    };
    const ply = k => { // k = moves already played
      jump = ply; where = k; state = 'over'; board.on = false; app.firstElementChild.classList.toggle('sum', k === n); app.firstElementChild.scrollTop = 0;
      material(self.Bot.replay(g.moves.slice(0, k)), g.moves.slice(0, k));
      const p = self.Bot.replay(g.moves.slice(0, k)); board.set(p.fen(), g.you < 0); const l = g.moves[k - 1]; if (l) board.cls('last', [l.slice(0, 2), l.slice(2, 4)]);
      const yours = k > 0 && (k % 2 ? 1 : -1) === g.you, c = A && k ? A.cls[k - 1] : -1, tag = c < 0 ? '' : `<p class="tag q${c}">${self.Match.ONE[c]}</p>`;
      if (k === n) {
        sumUp(); panel.scrollTop = 0;
        if (!S.game) { const d = more(`<button data-re>Rematch</button><button data-pick>${up ? 'Play ' + up.name : 'Choose a bot'}</button>`, 1); $('[data-re]', d).onclick = () => begin(b.id, -g.you); $('[data-pick]', d).onclick = () => up ? setup(up) : swap('#play'); }
      } else if (k && g.notes[k - 1]) { const x = g.notes[k - 1]; board.cls('bad', [l.slice(2, 4)]); if (x.reply) board.arrows([[x.reply.slice(0, 2), x.reply.slice(2, 4)]], '#ff6f61'); show(`Your move ${Math.ceil(k / 2)}`, '', [x.head, ...x.text]); $('h2', panel).insertAdjacentHTML('afterend', tag); $('button', more('<button>Find a better move</button>', 1)).onclick = () => better(k); }
      else if (!k) show('Start of the game', '', []);
      else {
        const q = self.Bot.replay(g.moves.slice(0, k - 1)), m = q.fromUci(l), d = yours && (c < 0 || c < 2) ? K.describe(q, m) : yours ? null : K.comment(q, m);
        show(yours ? `Your move ${Math.ceil(k / 2)}` : `${b.name}'s move ${Math.ceil(k / 2)}`, '', [d ? d.head : K.words(q, m).replace(/^./, c => c.toUpperCase()) + '.', ...(d ? d.text.filter(t => !/may have been a mistake/.test(t) || c < 0) : ['Nothing went wrong here. A slightly stronger move was available, and these small ones add up over time.']), ...(!yours && c > 2 ? [{ tip: 'This gave you a chance. Before you look at the next move, see if you can spot it.' }] : [])]);
        $('h2', panel).insertAdjacentHTML('afterend', tag);
      }
      const nx = notes.find(x => x + 1 > k);
      foot.innerHTML = `<button data-a ${k ? '' : 'disabled'} aria-label="Previous move">${ic('back')}</button><button data-z ${k < n ? '' : 'disabled'} aria-label="Next move">${ic('next')}</button>${nx !== undefined || (k === n && notes.length) ? '<button class="pri" data-m>' + (k === n ? 'See mistakes' : 'Next mistake') + '</button>' : '<button class="pri" data-new>New game</button>'}`;
      $('[data-a]').onclick = () => ply(k - 1); $('[data-z]').onclick = () => ply(k + 1);
      if ($('[data-m]')) $('[data-m]').onclick = () => ply((k === n ? notes[0] : nx) + 1); else $('[data-new]').onclick = () => swap('#play');
    };
    /* Go back to just before a mistake and look for something better. */
    const better = k => {
      const was = g.moves.slice(0, k - 1); let busy = false;
      const back = t => { busy = false; state = 'better'; board.set(self.Bot.replay(was).fen(), g.you < 0); const l = was[was.length - 1]; if (l) board.cls('last', [l.slice(0, 2), l.slice(2, 4)]); material(self.Bot.replay(was), was); board.on = true; show('Find a better move', '', [t || 'This is the position just before your mistake. What would you play now?']); feet(); };
      const feet = () => { foot.innerHTML = '<button data-x>Back to the game</button><button data-show>Show me</button>'; $('[data-x]').onclick = () => ply(k); $('[data-show]').onclick = async () => { if (busy) return; busy = true; board.on = false; const u = await engine({ game: was, ask: 'best' }); if (tk !== token || state !== 'better') return; const q = self.Bot.replay(was), m = q.fromUci(u), d = K.describe(q, m); board.set(q.fen(), g.you < 0); board.arrows([[u.slice(0, 2), u.slice(2, 4)]]); show('A strong move here', '', [d.head, ...d.text]); foot.innerHTML = '<button class="pri">Back to the game</button>'; $('button', foot).onclick = () => ply(k); }; };
      tryIt = async m => {
        if (busy) return; busy = true; const q = self.Bot.replay(was), u = q.uci(m); sound2(q, m); board.on = false; board.play(m); show('Checking that move', '', []); foot.innerHTML = '';
        const r = q.make(m) && q.isMate() ? null : await engine({ game: was, ask: 'review', m: u }); if (tk !== token || state !== 'better') return;
        if (!r) { fx.good(); board.cls('good', [u.slice(2, 4)]); show('Yes, that holds up', 'good', ['That move avoids the problem.']); foot.innerHTML = '<button class="pri">Back to the game</button>'; $('button', foot).onclick = () => ply(k); return; }
        fx.bad(); board.cls('bad', [u.slice(2, 4)]); if (r.reply) board.arrows([[r.reply.slice(0, 2), r.reply.slice(2, 4)]], '#ff6f61'); show('Not this one', 'bad', [r.head, ...r.text]); foot.innerHTML = `<button data-x>Back to the game</button><button class="pri" data-t>${ic('redo')}Try again</button>`; $('[data-x]').onclick = () => ply(k); $('[data-t]').onclick = () => back();
      };
      back();
    };
    ply(n);
    if (!A && n > 1) lookBack(g, live2, x => { const u = $('.prog u'); if (u) u.style.width = Math.round(x * 100) + '%'; }).then(r => {
      if (r) { g.an = r.an; for (const i in r.notes) if (!g.notes[i]) g.notes[i] = r.notes[i]; const saved = S.games.find(x => x.when && x.when === g.when); if (saved) { saved.an = g.an; saved.notes = g.notes; } St.save(); }
      if (live2()) { if (r) { ready(); if (state === 'over') { if (where === n) ply(n); else moveList(where); } } else { const e = $('.prog'); if (e) { e.previousElementSibling.textContent = 'The analysis did not finish. Open this game again from Play a bot to retry.'; e.remove(); } } }
      study();
    });
  }
  draw();
  if (old) after(g.result, g.why);
  else if (!ended()) { if (pos.t === g.you) yours(lastComment()); else if (g.moves.length && g.ok !== g.moves.length) judge(g.moves.slice(0, -1), g.moves[g.moves.length - 1]); else botTurn(); }
}

/* ---------- themes ---------- */
function themes() {
  app.innerHTML = `<div class="scr">${bar('Practice by theme')}<div class="scroll">${THEMES.map(([g, l]) => `<h3>${g}</h3>` + l.map(t => { const s = S.themes[t[0]]; return `<button class="row" data-th="${t[0]}"><div>${t[1]}<span>${t[2]}</span></div><em>${s && s[0] >= 3 ? Math.round(s[1] / s[0] * 100) + '%' : ''}</em>${ic('next')}</button>`; }).join('')).join('')}</div></div>`;
  app.querySelectorAll('[data-th]').forEach(b => b.onclick = () => { const t = b.dataset.th, d = THEMES.flatMap(g => g[1]).find(x => x[0] === t); openSheet(d[1], THEME_INFO[t], [...(d[3] ? [['Lesson', () => { location.hash = 'lesson/' + d[3]; }]] : []), ['Practice', () => { location.hash = 'theme/' + t; }, 'pri']]); });
}

/* ---------- lessons ---------- */
function lessons() {
  const nx = LESSONS.find(l => !S.lessons[l.id]); let g = '';
  app.innerHTML = `<div class="scr">${bar('Lessons', `${LESSONS.filter(l => S.lessons[l.id]).length} of ${LESSONS.length}`)}<div class="scroll"><button class="row" data-go="words">${ic('book', 'nx2')}<div>Chess words<span>What fork, pin, skewer and the rest mean</span></div>${ic('next')}</button>${S.novice ? `<button class="row" data-go="solve">${ic('play', 'nx2')}<div>Solve puzzles<span>Matched to your level</span></div>${ic('next')}</button>` : ''}${LESSONS.map(l => (l.group !== g ? `<h3>${g = l.group}</h3>` : '') + `<button class="row" data-go="lesson/${l.id}">${S.lessons[l.id] ? ic('check', 'done') : ic('dot', l === nx ? 'nx' : 'dim')}<div>${l.title}<span>${l.sub}</span></div>${ic('next')}</button>`).join('')}</div></div>`;
  const n = $('.row .nx'); if (n && n.closest('.row').offsetTop > innerHeight * .7) n.closest('.row').scrollIntoView({ block: 'center' });
}
function words() {
  app.innerHTML = `<div class="scr">${bar('Chess words')}<div class="scroll">${Object.keys(GLOSSARY).sort().map(k => `<button class="row" data-term="${k}"><div>${GLOSSARY[k][0]}</div>${ic('next')}</button>`).join('')}</div></div>`;
}
function lesson(id) {
  const l = LESSONS.find(x => x.id === id); if (!l) return lessons();
  const tk = ++token, live = () => tk === token; let k = 0, left = [], cur = null, solved = false, misses = 0;
  app.innerHTML = `<div class="scr pz">${bar(l.title, '', 1)}<div class="bwrap"><div></div></div><div class="panel" aria-live="polite"></div><div class="foot"></div></div>`;
  const panel = $('.panel'), foot = $('.foot');
  const board = new self.Board($('.bwrap>div'), { onMove, onNote: t => note(l.steps[k].stars && /king|check|pin/i.test(t) && !/^A king/.test(t) ? '' : t), onBlocked: () => { if (wrong) { reset(); return true; } }, onTap: s => { const st = l.steps[k]; if (!st.tap || solved) return !!st.tap; if (s === st.tap) { board.cls('good', [s]); ok('Yes, that is ' + s + '.'); } else { fx.bad(); board.cls('bad', [s]); say(`That is ${s}. Look for the letter ${st.tap[0]} along the bottom, then the number ${st.tap[1]} on the left.`, 'bad'); } return true; } });
  let wrong = false;
  const say = (t, cls) => { panel.innerHTML = `<p>${rich(l.steps[k].text)}</p><p class="${cls || ''}" data-say>${rich(t)}</p>`; const n = $('[data-say]'); if (n.scrollIntoView) n.scrollIntoView({ block: 'nearest' }); };
  function buttons(can) {
    const last = k === l.steps.length - 1, nl = LESSONS[LESSONS.indexOf(l) + 1];
    foot.innerHTML = `${k ? '<button data-p>Previous</button>' : ''}<button class="pri" ${can ? '' : 'disabled'} data-n>${last ? (nl ? 'Next lesson' : 'Finish') : 'Continue'}</button>`;
    if (last && can && !S.lessons[l.id]) { S.lessons[l.id] = 1; St.save(); }
    if (k) $('[data-p]').onclick = () => { k--; step(); };
    $('[data-n]').onclick = () => { if (!last) { k++; return step(); } S.lessons[l.id] = 1; S.days[St.day()] = S.days[St.day()] || 1; St.save(); fx.win(); swap(nl ? '#lesson/' + nl.id : '#lessons'); };
  }
  function ok(t) { solved = true; board.on = false; fx.good(); say(t, 'good'); buttons(true); }
  function step() {
    const s = l.steps[k]; solved = false; wrong = false; misses = 0; $('.bar .r').textContent = `${k + 1} of ${l.steps.length}`;
    board.set(s.fen, false); panel.innerHTML = `<p>${rich(s.text)}</p>`; panel.scrollTop = 0;
    if (s.marks) board.cls('mark', s.marks); if (s.arrows) board.arrows(s.arrows);
    left = s.stars ? s.stars.slice() : []; cur = s.from; if (s.stars) board.stars(left);
    board.on = !!(s.stars || s.accept || s.mate); buttons(!(board.on || s.tap));
  }
  function reset() { wrong = false; board.set(l.steps[k].fen, false); board.on = true; panel.innerHTML = `<p>${rich(l.steps[k].text)}</p>`; buttons(false); if (misses > 1) { const s = document.createElement('button'); s.textContent = 'Show me'; s.onclick = () => { const a = answer(l.steps[k]); board.arrows([[a.slice(0, 2), a.slice(2, 4)]]); say('Play the move shown by the arrow, and look at why it works.', 'dim'); s.remove(); }; foot.prepend(s); } }
  const answer = s => { if (s.accept) return s.accept[0]; const q = new C.Position(s.fen); return q.uci(q.moves().find(x => { q.make(x); const r = q.isMate(); q.undo(); return r; })); };
  async function onMove(m) {
    const s = l.steps[k], pos = new C.Position(s.fen), u = board.pos.uci(m);
    if (s.stars) {
      if (u.slice(0, 2) !== cur) { board.set(board.pos.fen(), false); board.stars(left); return note('Use the ' + C.NAMES[Math.abs(board.pos.b[C.sq(cur)])] + ' for this one.'); }
      fx.move(); board.play(m); board.pos.t = 1; cur = u.slice(2, 4); const h = left.indexOf(cur);
      if (h >= 0) { left.splice(h, 1); board.stars(left); if (!left.length) return ok('All stars collected.'); tone([[880, .1, .1]]); }
      return;
    }
    (pos.captured(m) ? fx.take : fx.move)(); board.play(m); board.on = false;
    const mate = board.pos.isMate();
    if (mate || (s.accept && s.accept.includes(u))) { board.cls('good', [C.mTo(m)]); const d = K.describe(pos, pos.fromUci(u)); return ok(/rules|safety|Playing/.test(l.group) && !mate ? 'Correct. ' + d.head : [d.head, ...d.text].join('\n')); }
    fx.bad(); board.cls('bad', [C.mTo(m)]); wrong = true; misses++; let t = 'That is a legal move, but not the one this lesson is asking for. Read the task again and have another go.';
    if (l.group === 'Tactics' || s.mate || l.id === 'values' || l.id === 'check') { const r = await explain(s.fen, u, answer(s)); if (!live() || !wrong) return; t = r.head + ' ' + r.text.join(' '); if (r.reply) board.arrows([[r.reply.slice(0, 2), r.reply.slice(2, 4)]], '#ff6f61'); }
    say(t, ''); foot.innerHTML = `<button class="pri">${ic('redo')}Try again</button>`; $('button', foot).onclick = reset;
  }
  step();
}

/* ---------- stats ---------- */
function stats() {
  const acc = S.solved ? Math.round(S.first / S.solved * 100) : 0, all = THEMES.flatMap(g => g[1]);
  const ts = all.map(t => [t[1], S.themes[t[0]], t[0]]).filter(x => x[1] && x[1][0] >= 3).map(x => [x[0], x[1][1] / x[1][0], x[1][0], x[2]]).sort((a, b) => a[1] - b[1]);
  const bars = l => l.map(x => `<div class="hb"><div><span>${x[0]}</span><b>${Math.round(x[1] * 100)}%</b></div><i><u style="width:${Math.max(2, x[1] * 100)}%"></u></i></div>`).join('');
  const h = S.hist.slice(-100), v = h.map(x => x[1]);
  app.innerHTML = `<div class="scr">${bar('Your progress')}<div class="scroll"><button class="row" data-go="report"><div>Your coach's report<span>Your style, openings, strengths and what to try next</span></div>${ic('next')}</button><div class="kv">${S.set.rated ? `<div><b>${S.rating}</b><span>rating, best ${S.peak}</span></div>` : ''}<div><b>${S.solved ? acc + '%' : '–'}</b><span>right first time</span></div><div><b>${S.solved}</b><span>puzzles played</span></div><div><b>${St.streak()}</b><span>day streak</span></div></div>
  ${!S.set.rated ? '' : `<h3>Rating over your last ${h.length > 2 ? h.length - 1 : ''} rated puzzles</h3>${h.length > 2 ? `<div class="chart">${line(h, 130)}<div class="tipbox" hidden></div></div><p class="dim">Lowest ${Math.min(...v)}, highest ${Math.max(...v)}. Slide along the line for details.</p>` : '<p class="dim">Solve a few puzzles and your chart appears here.</p>'}`}
  ${ts.length ? `<h3>Needs work</h3>${bars(ts.slice(0, Math.min(4, Math.ceil(ts.length / 2))))}${ts.length > 1 ? `<h3>Strongest</h3>${bars(ts.slice(Math.ceil(ts.length / 2)).slice(-4).reverse())}` : ''}<p class="dim">Share of puzzles solved first time without hints, for themes you have seen at least 3 times.</p>` : '<h3>Themes</h3><p class="dim">After a few puzzles you will see which ideas you spot easily and which need practice.</p>'}</div>${ts.length ? `<div class="foot"><button class="pri" data-go="theme/${ts[0][3]}">Practice: ${ts[0][0]}</button></div>` : ''}</div>`;
  const c = $('.chart'); if (c) { const t = $('.tipbox'); c.style.touchAction = 'pan-y'; c.onpointermove = c.onpointerdown = e => { const b = c.getBoundingClientRect(), i = Math.max(0, Math.min(h.length - 1, Math.round((e.clientX - b.left) / b.width * (h.length - 1)))); t.hidden = false; t.textContent = `${h[i][1]}, ${new Date(h[i][0]).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`; t.style.left = Math.max(0, Math.min(b.width - t.offsetWidth, i / (h.length - 1) * b.width - t.offsetWidth / 2)) + 'px'; }; c.onpointerleave = () => { t.hidden = true; }; }
}

/* ---------- the coach's report ---------- */
const makeReport = () => R.report(S.prof, S.themes, Object.fromEntries(THEMES.flatMap(g => g[1]).map(t => [t[0], t[1]])));
function report() {
  const tk = ++token, todo = unread().length;
  if (todo && mkStudy && !report.tried) {
    app.innerHTML = `<div class="scr">${bar("Your coach's report")}<div class="wait"><div class="spin"></div><div><b>Looking through your games</b><br><span class="dim" data-left></span></div></div></div>`;
    const tick = () => { const n = unread().length, e = $('[data-left]'); if (e && tk === token) e.textContent = n > 1 ? `${n} games to go` : 'Nearly there'; }; tick();
    study(tick).then(() => { if (tk === token) { report.tried = true; report(); report.tried = false; } });
    return;
  }
  const r = makeReport();
  if (!r.enough) return empty("Your coach's report", 'Let\'s get to know your game', r.short ? 'Your games so far were very short. One longer game will tell me much more about how you like to play.' : 'Finish a game against a bot, or solve a handful of puzzles. Then I can tell you what you do well, how you like to play and what to try next.');
  const go = (g, b) => `<button class="sm" data-go="${g}">${esc(b)}</button>`, ps = l => l.map(t => `<p>${esc(t)}</p>`).join('');
  const op = (l, t) => l.length ? `<h3>${t}</h3>` + l.map(o => `<div class="row cr"><div>${esc(o.name)}<span>${o.line ? esc(o.line) + '. ' : ''}${o.n > 1 ? `Played ${o.n === 2 ? 'twice' : o.n + ' times'}` : 'Played once'}${o.w ? o.n === 1 ? ', and won' : `, won ${o.w}` : ''}</span></div></div>`).join('') : '';
  const m = (x, i) => `<button class="row" data-go="moment/${i}">${ic(x.kind === 'good' ? 'check' : 'bulb', x.kind === 'good' ? 'done' : 'nx2')}<div>${esc(x.title)}<span>Move ${Math.floor(x.i / 2) + 1} against ${esc((BOTS.find(b => b.id === x.bot) || BOTS[0]).name)}</span></div>${ic('next')}</button>`;
  app.innerHTML = `<div class="scr">${bar("Your coach's report", '', 1)}<div class="scroll report"><p class="dim">${esc(r.trust)}</p>
  <h3>What you do well</h3>${ps(r.good)}
  ${r.style ? `<h3>Your style${r.style.sure ? '' : ', so far'}</h3><h2>${r.style.n}</h2><p>${r.style.x}</p><p>${r.style.plus} ${r.style.tip}</p>${r.style.bars.map(b => `<div class="ax" role="img" aria-label="${b[0]} to ${b[1]}: ${b[2]} out of 100"><div><span>${b[0]}</span><span>${b[1]}</span></div><i><u style="left:${b[2]}%"></u></i></div>`).join('')}` : ''}
  ${r.moments.some(x => x.kind === 'good') ? `<h3>Moves to be proud of</h3>${r.moments.map((x, i) => x.kind === 'good' ? m(x, i) : '').join('')}` : ''}
  ${op(r.openings.w, 'Your games with white')}${op(r.openings.b, 'Your games with black')}${r.openings.note ? `<p class="gap">${r.openings.note}</p>` : ''}
  ${r.habits.length ? `<h3>Things you tend to do</h3>${ps(r.habits)}` : ''}
  ${r.work.length ? `<h3>What to try next</h3>${r.work.map(w => `<div class="try"><b>${esc(w.t)}</b><p>${esc(w.x)}</p><p>${esc(w.d)}</p>${go(w.go, w.b)}</div>`).join('')}` : ''}
  ${r.moments.some(x => x.kind === 'learn') ? `<h3>Moments worth another look</h3>${r.moments.map((x, i) => x.kind === 'learn' ? m(x, i) : '').join('')}` : ''}
  <p class="dim gap">${r.work.length ? 'Every strong player has made all of these slips, many times. ' : ''}You are doing the part that counts, which is looking at your games.</p></div>${r.work.length ? `<div class="foot"><button class="pri" data-go="${r.work[0].go}">${esc(r.work[0].b)}</button></div>` : ''}</div>`;
}
/* One move from an earlier game, played out again with an explanation. */
async function moment(i) {
  const x = makeReport().moments[i]; if (!x) return swap('#report');
  const tk = ++token, was = x.moves.slice(0, x.i), u = x.moves[x.i], p = self.Bot.replay(was), m = p.fromUci(u), good = x.kind === 'good';
  app.innerHTML = `<div class="scr pz">${bar(x.title, '', 1)}<div class="bwrap"><div></div></div><div class="panel" aria-live="polite"></div><div class="foot"><button data-r>${ic('redo')}Replay</button><button class="pri" data-back>Back to the report</button></div></div>`;
  const board = new self.Board($('.bwrap>div'), { onMove() {}, onBlocked() {} }), panel = $('.panel'), run = () => { board.set(p.fen(), x.you < 0); setTimeout(() => { if (tk === token && board.pos.fen() === p.fen()) { board.play(m); (p.captured(m) ? fx.take : fx.move)(); board.cls(good ? 'good' : 'mark', [u.slice(2, 4)]); } }, 700); };
  $('[data-r]').onclick = run; run();
  let d = good ? K.describe(p, m) : null; if (!good) d = await engine({ game: was, ask: 'review', m: u }) || { head: K.words(p, m).replace(/^./, c => c.toUpperCase()) + '.', text: ['There was a stronger idea in this position. See if you can find it on the board.'] };
  if (tk === token) panel.innerHTML = `<h2 class="${good ? 'good' : ''}">${good ? 'Well played' : 'Worth another look'}</h2><p>${rich(d.head)}</p>${d.text.map(t => `<p>${rich(t)}</p>`).join('')}`;
}

/* ---------- settings ---------- */
const PIECES = [['plum', 'Plum'], ['espresso', 'Espresso'], ['charcoal', 'Charcoal'], ['forest', 'Forest'], ['rhosgfx', 'Orange'], ['chessnut', 'Classic'], ['celtic', 'Carved'], ['fantasy', 'Ornate'], ['orbital', 'Orbital'], ['googly', 'Googly'], ['ducks', 'Ducks'], ['snacks', 'Snacks']];
const BOARDS = [['slate', 'Slate', '#a9b6cb', '#5a6b89'], ['wood', 'Wood', '#ecd3a5', '#a9713f'], ['green', 'Green', '#e6e9d2', '#6d8f5a'], ['ice', 'Ice', '#e6edf3', '#7ba0b8']];
/* Keeps the keyboard and screen reader where they were after the page is redrawn. */
const refocus = (k, v) => { const n = [...app.querySelectorAll(`[data-${k}]`)].find(b => b.dataset[k] === v); if (n) n.focus({ preventScroll: true }); };
const secs = new Set(['sound']); // groups that are open
function settings() {
  const b = BOARDS.find(x => x[0] === S.set.board), src = [['mix', 'Mix', 'Real games plus some generated ones'], ['real', 'Real games', 'Positions people actually played'], ['gen', 'Generated', 'Only puzzles made on your device']];
  const tog = (k, t, d) => `<button class="row ${S.set[k] ? 'on' : ''}" data-tog="${k}" role="switch" aria-checked="${S.set[k]}"><div>${t}${d ? `<span>${d}</span>` : ''}</div><div class="tog"></div></button>`;
  const vol = (k, t) => `<label class="vol"><span>${t}</span><b aria-hidden="true">${S.set[k] || 'Off'}</b><input type="range" min="0" max="100" step="5" aria-label="${t} volume" value="${S.set[k]}" style="--v:${S.set[k]}%" data-vol="${k}"></label>`;
  const nameOf = (l, k) => (l.find(x => (x[0] || x.id) === S.set[k]) || l[0]), tracks = [{ id: 'mix', name: 'Mix', sub: 'All of them, one after another' }, ...self.Sound.TRACKS];
  const box = (id, t, now, html) => `<details class="sec" data-sec="${id}" ${secs.has(id) ? 'open' : ''}><summary><div>${t}<span>${now}</span></div>${ic('next')}</summary>${html}</details>`;
  app.innerHTML = `<div class="scr">${bar('Settings')}<div class="scroll">
  ${box('read', 'Reading and comfort', `${{ normal: 'Normal', large: 'Large', huge: 'Extra large' }[S.set.text]} text, read aloud ${S.set.narrate ? 'on' : 'off'}`, `<h3>Text size</h3><div class="mt seg">${[['normal', 'Normal'], ['large', 'Large'], ['huge', 'Extra large']].map(x => `<button data-set="text:${x[0]}" class="${S.set.text === x[0] ? 'on' : ''}" aria-pressed="${S.set.text === x[0]}">${x[1]}</button>`).join('')}</div>${tog('confirm', 'Confirm moves', 'Tap twice to play, so a slip costs nothing')}${navigator.vibrate ? tog('vibrate', 'Vibration') : ''}<button class="row" data-go="voice"><div>Read aloud<span>${S.set.narrate ? 'On, ' + V.character().name : 'Off'}</span></div>${ic('next')}</button>`)}
  ${box('sound', 'Sound and music', S.set.music ? nameOf(tracks, 'track').name + ' music' : S.set.sfx ? 'Music off' : 'Off', `${vol('music', 'Music')}${vol('sfx', 'Sound effects')}${vol('speech', 'Voice')}<h3>Music</h3>${tracks.map(t => `<button class="row" aria-pressed="${S.set.track === t.id}" data-set="track:${t.id}">${S.set.track === t.id ? ic('check', 'done') : ic('dot', 'dim')}<div>${t.name}<span>${t.sub}</span></div></button>`).join('')}`)}
  ${box('look', 'Board and pieces', `${nameOf(PIECES, 'pieces')[1]} pieces, ${b[1].toLowerCase()} board`, `<h3>Pieces</h3><div class="opts">${PIECES.map(p => `<button data-set="pieces:${p[0]}" aria-pressed="${S.set.pieces === p[0]}" class="${S.set.pieces === p[0] ? 'on' : ''}"><span class="sw"><s style="background:url(pieces/${p[0]}/wN.svg) 0/100% 100%,${b[3]}"></s><s style="background:url(pieces/${p[0]}/bN.svg) 0/100% 100%,${b[2]}"></s></span>${p[1]}</button>`).join('')}</div><h3>Board</h3><div class="opts">${BOARDS.map(x => `<button data-set="board:${x[0]}" aria-pressed="${S.set.board === x[0]}" class="${S.set.board === x[0] ? 'on' : ''}"><span class="sw"><s style="background:${x[2]}"></s><s style="background:${x[3]}"></s></span>${x[1]}</button>`).join('')}</div>`)}
  ${box('puz', 'Rating and puzzles', `${S.set.rated ? 'Rated' : 'Casual'}, ${nameOf(src, 'source')[1].toLowerCase()} puzzles`, `${tog('rated', 'Rating', 'Puzzles and bot games change it. Turn off to play just for fun, and it is kept')}<h3>Puzzles under "Solve puzzles"</h3>${src.map(s => `<button class="row" aria-pressed="${S.set.source === s[0]}" data-set="source:${s[0]}">${S.set.source === s[0] ? ic('check', 'done') : ic('dot', 'dim')}<div>${s[1]}<span>${s[2]}</span></div></button>`).join('')}`)}
  ${box('prog', 'Your progress', 'Move to another device, or start over', `<p class="dim">Copy your progress here, then paste it on the other device.</p><div class="mt"><button data-exp>Copy progress</button><button data-imp>Paste progress</button></div><br><button data-reset>Reset all progress</button>`)}
  ${matchMedia('(hover:hover) and (pointer:fine)').matches ? `<button class="row" data-keys><div>Keyboard shortcuts<span>Play faster without reaching for the mouse</span></div>${ic('next')}</button>` : ''}
  <h3>About</h3><p class="dim">Works fully offline. Rookling never sends anything anywhere. ${self.NativeVoice ? 'If your phone backs up its apps, your progress is part of that backup.' : 'Your progress stays on this device.'}</p><button class="row" data-go="credits"><div>Credits and licenses<span>The people whose work is in this app</span></div>${ic('next')}</button></div></div>`;
  app.querySelectorAll('.sec').forEach(x => x.ontoggle = () => { if (x.open) secs.add(x.dataset.sec); else secs.delete(x.dataset.sec); });
  app.querySelectorAll('[data-set]').forEach(x => x.onclick = () => { const [k, v] = x.dataset.set.split(':'), y = $('.scroll').scrollTop; S.set[k] = v; St.save(); document.body.dataset.board = S.set.board; document.body.dataset.text = S.set.text; if (k === 'track' && !S.set.music) S.set.music = 50; St.save(); settings(); $('.scroll').scrollTop = y; self.Sound.sync(); refocus('set', k + ':' + v); });
  app.querySelectorAll('[data-vol]').forEach(x => {
    x.oninput = () => { S.set[x.dataset.vol] = +x.value; x.style.setProperty('--v', x.value + '%'); x.previousElementSibling.textContent = +x.value || 'Off'; self.Sound.wake(); self.Sound.sync(); V.volume(); };
    // A finger that starts on a slider but scrolls the page must not change it.
    let was = x.value, off = false; x.onpointerdown = () => { was = x.value; off = false; }; x.onpointercancel = () => { off = true; x.value = was; x.oninput(); };
    x.onchange = () => { St.save(); if (off) { off = false; return; } if (x.dataset.vol === 'sfx') fx.move(); if (x.dataset.vol === 'speech') { if (+x.value) V.sample(); else V.stop(); } };
  });
  app.querySelectorAll('[data-tog]').forEach(x => x.onclick = () => { const k = x.dataset.tog, y = $('.scroll').scrollTop; if (k === 'rated') setRated(!S.set.rated); else S.set[k] = !S.set[k]; St.save(); settings(); $('.scroll').scrollTop = y; fx.good(); refocus('tog', k); });
  const kb = $('[data-keys]'); if (kb) kb.onclick = showKeys;
  $('[data-exp]').onclick = async () => {
    const t = St.exportCode(); let ok = false;
    try { await navigator.clipboard.writeText(t); ok = true; } catch (e) { const a = document.createElement('textarea'); a.value = t; document.body.append(a); a.select(); try { ok = document.execCommand('copy'); } catch (x) { /* not allowed */ } a.remove(); }
    openSheet(ok ? 'Progress copied' : 'Could not copy', ok ? 'Send the copied text to your other device, for example in a note or an email to yourself. There, open Settings and choose Paste progress.' : 'Your browser blocked copying. Please try again.', [['Got it', null, 'pri']]);
  };
  $('[data-imp]').onclick = () => {
    openSheet('Paste progress', 'Paste the text you copied on your other device. It replaces the progress on this one.', [['Cancel'], ['Replace progress', () => { const d = St.readCode(val); if (d) { St.restore(d); self.Sound.sync(); fx.good(); location.hash = 'home'; } else openSheet('That text did not work', 'Nothing was changed. Copy the whole text again, starting with CHESS1, and make sure no part is missing.', [['Got it', null, 'pri']]); }, 'pri']]);
    let val = ''; const a = document.createElement('textarea'); a.setAttribute('aria-label', 'Copied progress'); a.oninput = () => { val = a.value; }; sheet.querySelector('.foot').before(a);
  };
  $('[data-reset]').onclick = () => openSheet('Reset everything?', 'This deletes your rating, streak, lessons and saved mistakes. It cannot be undone.', [['Cancel', null, 'pri'], ['Reset', St.reset]]);
}

/* ---------- voice ---------- */
const NOVOICE = () => self.NativeVoice ? 'Your phone has no offline English voice yet. Open Android Settings, search for "text-to-speech", and install English voice data.' : 'No offline English voice was found on this device. On iPhone, open Settings, Accessibility, then Read & Speak (or Spoken Content) and Voices.';
function voiceState() {
  const n = V.nat; if (!S.set.natural) return '';
  if (n.state === 'loading') return n.part < 1 ? `Getting the voices ready, ${Math.round(n.part * 100)}%` : 'Almost ready';
  if (n.state === 'failed') return "The natural voices don't work on this phone, so its own voices are used.";
  if (n.state === 'offline') return 'The voices could not be downloaded. Check your connection, then tap a voice to try again.';
  if (n.slow) return 'This phone needs a moment for each sentence. Its own voices answer faster.';
  return n.state === 'off' && self.WEB_APP ? 'The first time, this downloads about 33 MB. After that it works offline.' : 'Made on your device, no internet needed.';
}
let voiceOff = null;
function voice() {
  const c = V.character(), nat = V.natural(), has = V.available(), dv = V.voices.find(v => v.id === S.set.deviceVoice);
  app.innerHTML = `<div class="scr">${bar('Read aloud')}<div class="scroll"><button class="row ${S.set.narrate ? 'on' : ''}" data-nar role="switch" aria-checked="${S.set.narrate}"><div>Read everything aloud<span>Speaks each explanation, hint and lesson as it appears</span></div><div class="tog"></div></button>
  <h3>Kind of voice</h3><div class="mt seg"><button data-nat="1" aria-pressed="${S.set.natural}" class="${S.set.natural ? 'on' : ''}">Natural</button><button data-nat="" aria-pressed="${!S.set.natural}" class="${S.set.natural ? '' : 'on'}">Phone's own</button></div><p class="dim" data-vs role="status">${voiceState()}</p>
  ${has ? `<h3>Who reads to you</h3><p class="dim">Tap one to hear it.</p><div role="radiogroup" aria-label="Voice">${V.CHARS.map(x => `<button class="row" role="radio" aria-checked="${x === c}" data-ch="${x.id}"><img class="bp" alt="" src="${x.pc ? `pieces/${S.set.pieces}/${x.pc}.svg` : 'rookling.svg'}"><div>${x.name}<span>${x.sub}</span></div>${x === c ? ic('check', 'done') : ''}</button>`).join('')}</div>
  <h3>Speed</h3><div class="mt seg">${V.SPEEDS.map(x => `<button data-sp="${x[1]}" aria-pressed="${S.set.speed === x[1]}" class="${S.set.speed === x[1] ? 'on' : ''}">${x[0]}</button>`).join('')}</div>
  ${nat ? '' : `<h3>Accent</h3><button class="row" data-dv><div>${dv ? esc(dv.label) : 'Automatic'}<span>${dv ? 'Every character uses this voice' : `Each character picks from the ${V.voices.length} offline ${V.voices.length === 1 ? 'voice' : 'voices'} on this device`}</span></div>${ic('next')}</button>`}` : `<div class="wait"><div><b>No voice available</b><br><span class="dim">${NOVOICE()}</span></div></div>`}</div></div>`;
  if (voiceOff) voiceOff(); let was = nat; voiceOff = V.watch(() => { const e = $('[data-vs]'); if (!e) { voiceOff(); return; } const t = voiceState(); if (e.textContent !== t) e.textContent = t; if (V.natural() !== was) { was = V.natural(); again(() => {}); } });
  app.querySelectorAll('[data-nat]').forEach(b => b.onclick = () => { V.leave(); again(() => { S.set.natural = !!b.dataset.nat; }); if (V.available()) V.sample(); });
  const again = f => { const y = $('.scroll').scrollTop, d = document.activeElement && document.activeElement.dataset, k = d && ['nat', 'ch', 'sp', 'nar'].find(x => x in d), v = k && d[k]; f(); St.save(); voice(); $('.scroll').scrollTop = y; if (k) refocus(k, v); };
  $('[data-nar]').onclick = () => { self.Sound.wake(); again(() => { S.set.narrate = !S.set.narrate; }); if (S.set.narrate) V.sample(); else V.stop(); };
  app.querySelectorAll('[data-ch]').forEach(b => b.onclick = () => { again(() => { S.set.voice = b.dataset.ch; }); V.sample(); });
  app.querySelectorAll('[data-sp]').forEach(b => b.onclick = () => { again(() => { S.set.speed = +b.dataset.sp; }); V.sample(); });
  if ($('[data-dv]')) $('[data-dv]').onclick = () => {
    openSheet('Accent', '', [['Cancel']]); const d = document.createElement('div'); d.className = 'vl';
    d.innerHTML = [['', 'Automatic'], ...V.voices.map(v => [v.id, v.label])].map(([id, l]) => `<button class="row" data-v="${esc(id)}">${(S.set.deviceVoice || '') === id ? ic('check', 'done') : ic('dot', 'dim')}<div>${esc(l)}</div></button>`).join('');
    d.onclick = e => { const b = e.target.closest('[data-v]'); if (!b) return; e.stopPropagation(); closeSheet(); again(() => { S.set.deviceVoice = b.dataset.v; }); V.sample(); };
    sheet.querySelector('p').replaceWith(d);
  };
}
V.watch(() => { // keep the speaker button and the voice screen up to date
  const b = $('[data-say-it]'); if (b) { b.innerHTML = ic(V.speaking ? 'stop' : 'say'); b.setAttribute('aria-label', V.speaking ? 'Stop reading' : 'Read aloud'); }
  if (location.hash === '#voice' && !!$('[data-ch]') !== V.available()) voice();
});
function sayIt() {
  if (!S.set.speech) return openSheet('The voice is turned down', 'Voice volume is at zero, so nothing would be heard.', [['Not now'], ['Turn it up', () => { S.set.speech = 100; St.save(); V.toggle(); }, 'pri']]);
  if (!V.available()) return openSheet('No voice available', NOVOICE(), [['Got it', null, 'pri']]);
  V.toggle();
}

/* ---------- credits ---------- */
const MAKER = 'Bizz'; // the name shown under "Created by"
const LICENSES = { figtree: 'Figtree license', chessnut: 'Chessnut license', celtic: 'Celtic and Fantasy license', voices: 'Voice licenses' };
const CREDITS = [
  ['Puzzles', [['Lichess puzzle database', 'Positions from real games played on lichess.org. Public domain (CC0 1.0). This app is not affiliated with Lichess.']]],
  ['Opening names', [['Lichess chess openings', 'Public domain (CC0 1.0).']]],
  ['Chess pieces', [
    ['RhosGFX', 'Used for Plum, Espresso, Charcoal, Forest and Orange, and as the base for Googly. Most were recolored. Public domain (CC0 1.0).'],
    ['Chessnut by Alexis Luengas', 'Shown as Classic. Apache License 2.0. Unchanged.', 'chessnut'],
    ['Celtic and Fantasy by Maurizio Monge', 'Shown as Carved and Ornate. MIT License. Unchanged.', 'celtic'],
    ['Orbital, Ducks, Snacks and the icon', 'Drawn for this app.']]],
  ['Music', [['Chill lofi inspired by omfgdude, loop by qubodup', 'Public domain (CC0 1.0).'], ['Snowfall by Kistol', 'Public domain (CC0 1.0).'], ['Exploration Theme by Cleyton Kauffman', 'Public domain (CC0 1.0).'], ['Another August by The Cynic Project', 'Public domain (CC0 1.0).']]],
  ['Voices', [['Kitten TTS 2 by KittenML', 'The natural voices. Apache License 2.0. With word lists from misaki and the CMU Pronouncing Dictionary, run by ONNX Runtime.', 'voices']]],
  ['Lettering', [['Figtree by Erik Kennedy', 'SIL Open Font License 1.1.', 'figtree']]]];
function credits() {
  app.innerHTML = `<div class="scr">${bar('Credits')}<div class="scroll"><div class="about"><img alt="" src="rookling.svg"><b>Rookling</b></div>${MAKER ? `<h3>Created by</h3><p>${esc(MAKER)}</p>` : ''}${CREDITS.map(([h, l]) => `<h3>${h}</h3>` + l.map(c => c[2] ? `<button class="row" data-go="license/${c[2]}"><div>${esc(c[0])}<span>${esc(c[1])}</span></div>${ic('next')}</button>` : `<div class="row cr"><div>${esc(c[0])}<span>${esc(c[1])}</span></div></div>`).join('')).join('')}</div></div>`;
}
async function license(id) {
  if (!LICENSES[id]) return credits();
  const tk = token, t = await fetch(`licenses/${id}.txt`).then(r => r.text()).catch(() => 'This license could not be loaded.');
  if (tk === token) app.innerHTML = `<div class="scr">${bar(LICENSES[id])}<div class="scroll"><p class="lic">${esc(t)}</p></div></div>`;
}

addEventListener('hashchange', route);
Promise.all([startWorkers().catch(() => {}), St.loadPack('data/puzzles.txt')]).then(() => { self.appReady = true; route(); });
})();
