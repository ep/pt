/* qa-reimagination-lab-workshop.mjs: jsdom harness for reimagination-lab-workshop/index.html (the Reimagination Lab workshop).
   The page is built on the one behind Reimagine Work with AI, so this suite follows that page's suite.
   It runs the studio, the stage (the deck that launches each activity) and several phones against the real pt worker
   code with the fake database. It checks the room's arithmetic directly, then walks a whole session slide by slide and
   step by step with seven robot participants in three teams: the opener, the three questions and the five actions, each
   talk, each team answer typed by one person, every wall of answers, the spotlight, and the Lab notes each team leaves
   with. It covers all three ways teams form, rooms of 6, 30 and 100, the clock, the keys passing between teammates,
   late arrivals, reloads, the saved copy and its script, the downloads, ending with undo, the test drive with no
   network, the notes window and the feedback hook.
   Run: node _backend/tests/qa-reimagination-lab-workshop.mjs   (needs: npm install jsdom jsqr) */
import { JSDOM } from 'jsdom';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import vm from 'vm';
import crypto from 'crypto';
import worker from '../pt-worker.js';
import { FakeDB } from './fake-db.mjs';
const require = createRequire(import.meta.url);
const jsQR = require('jsqr');

const here = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(here, '../../reimagination-lab-workshop/index.html'), 'utf8');
const swjs = fs.readFileSync(path.join(here, '../../reimagination-lab-workshop/sw.js'), 'utf8');
let failures = 0, passes = 0;
function check(name, cond, detail){ if (cond) passes++; else failures++; console.log((cond?'PASS  ':'FAIL  ')+name+(!cond && detail !== undefined ? '  :: '+(typeof detail === 'string' ? detail : JSON.stringify(detail)) : '')); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
/* waits only as long as it has to, and up to five times the stated limit, so a slow machine (the deploy runs these) fails nothing */
const SLOW = Number(process.env.QA_SLOW || 5);
async function until(fn, ms){ const t0=Date.now(); while (Date.now()-t0 < (ms||4000)*SLOW){ try{ if (fn()) return true; }catch(e){} await sleep(10); } return false; }
const HOSTED = 'https://ep.github.io/pt/reimagination-lab-workshop/';
const env = { DB: FakeDB() };
const errors = [];
let fetchesInDrive = 0;
function mockFetch(win, e, gate){ win.down = false; win.sick = false; win.fetch = async function(url, init){ init = init || {}; if (win.down) throw new TypeError('Failed to fetch'); if (win.sick) return new Response(JSON.stringify({ error: 'unwell' }), { status: 503, headers: { 'Content-Type': 'application/json' } }); const req = new Request(String(url), { method:init.method||'GET', headers:Object.assign({ Origin:'https://ep.github.io' }, init.headers||{}), body:init.body }); return worker.fetch(req, e || env); }; }
const doms = [];
function load(url, opts){
  opts = opts || {};
  const d = new JSDOM(html, { runScripts:'dangerously', pretendToBeVisual:true, url, beforeParse(window){
    if (opts.live !== false) mockFetch(window, opts.env); else window.fetch = async () => { fetchesInDrive++; throw new Error('no network in a test drive'); };
    window.URL.createObjectURL = (b) => { window.lastBlob = b; return 'blob:x'; }; window.URL.revokeObjectURL = () => {};
    window.HTMLCanvasElement.prototype.getContext = () => null;
    window.scrollTo = () => {}; window.Element.prototype.scrollTo = () => {};
    window.HTMLAnchorElement.prototype.click = function(){ window.clickedDownload = this.download; };
    window.addEventListener('error', e => errors.push(String(e.message)));
    if (opts.before) opts.before(window);
  } });
  doms.push(d); return d;
}
/* everything runs fast: short polls, no waits for motion */
function fast(d){ const w = d.window; w.eval('App.anim=false; App.retryMs=20; App.endMs=250; App.optMs=40; App.botMs=0.004; App.holdMs=30;'); if (w.Host.on){ w.clearInterval(w.Host.pollT); w.clearInterval(w.Host.tickT); w.Host.pollT = w.setInterval(w.hostPoll, 25); w.Host.tickT = w.setInterval(w.hostTick, 25); } if (w.Pax.on && w.Pax.root === w.document.body){ w.clearInterval(w.Pax.pollT); w.clearInterval(w.Pax.tickT); w.Pax.pollT = w.setInterval(w.paxPoll, 25); w.Pax.tickT = w.setInterval(w.paxTick, 25); } }
function click(win, el){ el.dispatchEvent(new win.MouseEvent('click', { bubbles:true })); }
function type(win, el, value){ el.value = value; el.dispatchEvent(new win.Event('input', { bubbles:true })); }
function key(win, k){ win.document.dispatchEvent(new win.KeyboardEvent('keydown', { key:k, bubbles:true })); }
function q(d, sel){ return d.window.document.querySelector(sel); }
function row(code, p){ const r = env.DB._rows.get('rl-workshop:'+code+'|'+p); return r ? JSON.parse(r.value) : undefined; }
function rowsWith(code, pre){ let n=0; env.DB._rows.forEach((v,k)=>{ if (k.startsWith('rl-workshop:'+code+'|'+pre)) n++; }); return n; }
function rowsOf(code){ let n=0; env.DB._rows.forEach((v,k)=>{ if (k.startsWith('rl-workshop:'+code+'|')) n++; }); return n; }
async function call(method, p, body, sk){ const h={ 'Content-Type':'application/json', Origin:'https://ep.github.io' }; if (sk) h['X-Session-Key']=sk; const r = await worker.fetch(new Request('https://w.test'+p, { method, headers:h, body: body?JSON.stringify(body):undefined }), env); return { status:r.status, data: await r.json() }; }
function svgToMatrix(svg){
  const vb = svg.match(/viewBox="0 0 (\d+) (\d+)"/), total = parseInt(vb[1],10), quiet = 3, n = total - quiet*2;
  const m = Array.from({length:n}, () => new Array(n).fill(0));
  const rects = [...svg.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="(\d+)" height="(\d+)" rx="[\d.]+" fill="(#[0-9A-Fa-f]+)"/g)];
  for (const r of rects){ const x=parseFloat(r[1])-quiet, y=parseFloat(r[2])-quiet, w=parseInt(r[3],10), dark = r[5].toUpperCase()!=='#FFFFFF'; for (let dy=0;dy<w;dy++) for (let dx=0;dx<w;dx++) m[y+dy][x+dx]=dark?1:0; }
  const rad = 0.43;
  for (const d of svg.matchAll(/M([\d.]+) ([\d.]+)a/g)){ const cx=parseFloat(d[1])+rad, cy=parseFloat(d[2]); m[Math.round(cy-0.5)-quiet][Math.round(cx-0.5)-quiet]=1; }
  return { size:n, modules:m };
}
function decodeMatrix(qm){
  const scale=8, quiet=4, total=qm.size+quiet*2, W=total*scale, data=new Uint8ClampedArray(W*W*4); data.fill(255);
  for (let r=0;r<qm.size;r++) for (let c=0;c<qm.size;c++){ if (!qm.modules[r][c]) continue; for (let y=0;y<scale;y++) for (let x=0;x<scale;x++){ const px=((r+quiet)*scale+y)*W+((c+quiet)*scale+x); data[px*4]=0; data[px*4+1]=0; data[px*4+2]=0; } }
  const res = jsQR(data, W, W); return res ? res.data : null;
}
const qrOf = el => decodeMatrix(svgToMatrix(el.innerHTML));

/* A robot participant: does whatever the phone screen in front of it asks, through the page's own buttons and fields.
   types: this phone is the one that types for its team. Teammates answer nothing on a team activity. */
const EYE = ['The weekly status report nobody reads', 'The Monday call that could be a note', 'Three sign-offs for a small expense'];
const WHY = [['tell leaders what changed this week', 'help leaders spot risks early'], ['share what each of us is doing', 'make sure nobody starts the week blocked', 'keep projects moving'], ['Check spending.']];
const HV = ['spot risks early', 'make sure nobody starts the week blocked', 'build trust in what teams buy'], HP = ['our project leaders', 'our team', 'finance and the people who spend'];
const IDEA = ['A five-line risk note that AI drafts and each lead checks', 'A shared board of blockers, read before Monday', 'One sign-off under a set amount'];
const PEAK = ['The lead whose flag saved a week is thanked by name', 'Friday ends with a name beside every blocker', 'A thank-you from finance when a team comes in under budget'];
const CHG = [['Keep the Monday check-in to ten minutes', 'Let leads add a line by voice', 'Try it with two projects first'], ['Post blockers by Thursday noon', 'Keep one short call a month', 'Ask AI to suggest who can help'], ['Start with expenses under $100', 'Show finance the weekly summary first']];
const MOV = [['Drop the twelve-page report', 'Let AI draft the five lines', 'Spend the saved hour with the riskiest project'], ['Cut the status round from the call', 'Have AI match blockers with helpers', 'Solve one hard blocker together'], ['Remove two of the three sign-offs', 'Let AI check each claim against policy', 'Have finance coach the teams that overspend']];
const DRIVER = `window.__drive = async function (k, opts) {
  opts = opts || {};
  const D = ${JSON.stringify({ EYE, WHY, HV, HP, IDEA, PEAK, CHG, MOV })};
  const sleep = ms => new Promise(r => setTimeout(r, ms)), W = opts.wait || 1;
  const main = document.getElementById('p-main');
  const q = s => main.querySelector(s), qa = s => Array.from(main.querySelectorAll(s));
  const type = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
  const go = () => { const b = q('.go'); if (b && !b.disabled) { b.click(); return true; } return false; };
  const inputs = () => qa('input[type=text]'), areas = () => qa('textarea');
  let scr = Pax.scr; const t = Pax.team, T = opts.types, n = ((t % 3) + 3) % 3;
  /* the one who types for a team takes the keys first: “I’ll type!” */
  if (T && /-free$/.test(scr) && !(scr === 'phone-tn-free' && t === opts.late)) { const b = q('[data-act="ill-type"]'); if (b) { b.click(); scr = Pax.scr; } }
  switch (scr) {
    case 'phone-join': type(inputs()[0], opts.name || ('Pax' + k)); go(); break;
    case 'phone-team-pick': { const nn = qa('.num'); const b = nn[(opts.team != null ? opts.team : k) % nn.length]; if (b) b.click(); break; }
    case 'phone-tn': if (T && t !== opts.late && inputs().length) { type(inputs()[0], ['Oat milk lattes', 'Video doorbells', 'Rideshare', 'Air fryers'][t % 4]); go(); } break;
    case 'phone-pond': { const w = qa('.wheel'); if (w.length) { w[0].children[(8 + k) % 12].click(); w[1].children[(k * 5) % 28].click(); go(); } break; }
    case 'phone-eye': if (T && areas().length) { q('[data-act="kind-' + (t % 6) + '"]').click(); type(areas()[0], D.EYE[n]); go(); } break;
    case 'phone-why': if (T && inputs().length) { D.WHY[n].forEach((x, i) => type(inputs()[i], x)); go(); } break;
    case 'phone-hmw': if (T && areas().length && inputs().length) { type(areas()[0], D.HV[n]); type(inputs()[0], D.HP[n]); go(); } break;
    case 'phone-idea': if (T && areas().length) { type(areas()[0], D.IDEA[n]); go(); } break;
    case 'phone-peak': if (T && areas().length) { q('[data-act="spot-' + (t % 3) + '"]').click(); type(areas()[0], D.PEAK[n]); go(); } break;
    case 'phone-mov': if (T && inputs().length > 2) { D.MOV[n].forEach((x, i) => type(inputs()[i], x)); go(); } break;
    case 'phone-chg': if (T && inputs().length > 2) { D.CHG[n].forEach((x, i) => type(inputs()[i], x)); go(); } break;
    /* eight cards, one tap each: this person minds the last five, and every third person minds the fourth too */
    case 'phone-mind': { for (let i = 0; i < 8; i++) { const b = q('[data-act="' + (i > 3 || (i === 3 && k % 3 === 0) ? 'mind' : 'fine') + '"]'); if (!b) break; b.click(); await sleep(Math.max(60, 340 * W)); } break; }
    case 'phone-quiz': { const b = q('[data-act="quiz-' + (k % 3 === 2 ? 2 : k % 3 === 1 ? 1 : 0) + '"]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); break; }
  }
  return scr;
};`;
const drive = (d, k, o) => d.window.__drive(k, Object.assign({ wait: 0.04 }, o || {}));

const sayOf = x => [].concat(x.say || []).join(' '), facOf = x => [].concat(x.fac || []).join(' ');
/* ================= 1. the room's arithmetic, checked directly ================= */
{
  const d = load(HOSTED), w = d.window;
  const S = { pub: { cfg: { name: 'X', form: 'mix', size: 2 }, tf: { n: 3, at: 1, mix: 1 }, late: { 2: 'Still Generating' }, star: { eye: { t1: 1 } } },
    r: { a1: { n: 'Ann', t: 0, ts: 1 }, a2: { n: 'Al', t: 0, ts: 2 }, b1: { n: 'Ben', t: 1, ts: 3 }, b2: { n: 'Bea', t: 1, ts: 4 }, c1: { n: 'Cy', t: 2, ts: 5 }, z1: { n: 'Zed', t: -1, ts: 6 }, bad: { n: '', t: 0, ts: 7 }, far: { n: 'Far', t: 9, ts: 8 } },
    a: {
      tn: { a1: { v: 'Old name', ts: 10 }, a2: { v: 'Rideshare', ts: 20 }, b1: { v: 'Podcasts', ts: 11 } },
      pond: { a1: { d: 300 }, a2: { d: 340 }, b1: { d: 358 }, b2: { d: 362 }, c1: { d: 200 }, z1: { d: 359 }, bad: { d: 359 } },
      eye: { a1: { k: 0, v: 'older report', ts: 5 }, a2: { k: 1, v: 'The Monday call', ts: 9 }, b1: { k: 99, v: '=SUM(A1)', ts: 7 }, z1: { k: 2, v: 'from nobody’s team', ts: 8 } },
      why: { a1: { c: ['Share updates.', 'keep projects moving', '', 'never read'], ts: 1 }, b1: { c: ['one', 'two', 'three', 'four', 'five'], ts: 2 }, c1: { c: [], ts: 3 } },
      hmw: { a1: { v: 'We keep projects moving.', p: 'for our team', ts: 1 }, b1: { v: 'How else might we cut the noise', p: '', ts: 2 }, c1: { v: '', p: 'nobody', ts: 3 } },
      idea: { a2: { v: 'A shared board', ts: 4 }, c1: { v: '   ', ts: 5 } },
      peak: { a1: { m: 0, v: 'a thank-you by name', ts: 1 }, b2: { m: 7, v: 'ends on time', ts: 2 } },
      chg: { a1: { p: ['one', '', 'three', 'four'], ts: 1 }, b1: { p: 'not a list', ts: 2 }, c1: { p: ['only this'], ts: 3 } },
      mov: { a2: { p: ['cut it', 'shrink it', 'add one'], ts: 1 }, c1: { p: ['', '', ''], ts: 2 } },
      mind: { a1: { m: [0, 0, 0, 1, 1, 1, 1, 1] }, a2: { m: [0, 0, 1, 1, 0, 1, 1, 1] }, b1: { m: [0, 1, 1, 0, 1, 1, 1, 1] }, b2: { m: [1, 1, 1] }, c1: { m: 'x' }, z1: { m: [0, 0, 0, 0, 0, 0, 0, 1] } },
      quiz: { a1: { c: 0 }, a2: { c: 0 }, b1: { c: 2 }, b2: { c: 9 }, c1: { c: 'x' }, z1: { c: 1 } }
    } };
  const R = w.digest(S);
  check('the room counts people with a name, puts them on their teams and sets aside anyone on no team or on a team that does not exist', R.n === 7 && R.N === 3 && R.teams.map(t => t.m.length).join() === '2,2,1' && R.loose.length === 2 && R.live.length === 3, [R.n, R.teams.map(t => t.m.length), R.loose]);
  check('a team\'s name is the latest one any of its people sent, and a team that sent none takes its late name', R.teams.map(t => t.name).join() === 'Rideshare,Podcasts,Still Generating' && R.teams[2].late && !R.teams[0].late && R.count('tn') === 2);
  check('a team\'s answer is the latest one from its people: one item for each team, whoever typed it', R.items.eye.length === 2 && R.of('eye', 0).v === 'The Monday call' && R.of('eye', 0).who === 'Al' && R.of('eye', 0).k === 1 && R.of('eye', 1).k === w.KINDS.length - 1 && !R.of('eye', 2) && R.count('eye') === 2 && R.outOf('eye') === 3, R.items.eye);
  check('an answer the facilitator put up for everyone sorts first', R.items.eye[0].id === 't1' && R.items.eye[0].star && !R.items.eye[1].star);
  check('“in order to” stops at the first empty line, keeps at most four, and the last one reached is the purpose', R.of('why', 0).c.join('|') === 'Share updates.|keep projects moving' && R.of('why', 0).v === 'keep projects moving' && R.of('why', 1).c.length === 4 && R.of('why', 1).v === 'four' && !R.of('why', 2), R.items.why);
  check('the question is built from its two parts, and a part typed with its own lead-in is not doubled', R.of('hmw', 0).v === 'How else might we keep projects moving for our team?' && R.of('hmw', 1).v === 'How else might we cut the noise?' && !R.of('hmw', 2) && w.hmwLine('', 'x') === '' && w.hmwLine('to save time', 'For IT.') === 'How else might we save time for IT?' && w.hmwLine('I need less email', 'me') === 'How else might we I need less email for me?', R.items.hmw.map(x => x.v));
  check('a typed line reads inside a sentence: no full stop and no capital on an ordinary first word, but names and acronyms keep theirs', w.inLine('Share updates.') === 'share updates' && w.inLine('AI drafts it!') === 'AI drafts it' && w.inLine('I decide') === 'I decide' && w.inLine('  spaced out…  ') === 'spaced out');
  check('a blank idea is no idea, what a team adds is one of three kinds, and changes are up to three lines with the gaps closed', R.items.idea.length === 1 && R.of('idea', 0).v === 'A shared board' && R.of('peak', 0).m === 0 && R.of('peak', 1).m === 2 && w.SPOTS.join('|') === 'A peak|A better ending|A pothole filled' && w.SPOT_ORDER.join() === '2,0,1' && R.of('chg', 0).p.join('|') === 'one|three' && !R.of('chg', 1) && R.of('chg', 2).p.join() === 'only this', [R.items.idea, R.items.peak, R.items.chg]);
  check('three changes are asked for twice, and each set is kept apart', R.of('mov', 0).p.join('|') === 'cut it|shrink it|add one' && !R.of('mov', 2) && R.items.mov.length === 1 && R.items.chg.length === 2 && w.TEAM_ACTS.mov === 1 && w.NOTE_ACTS.join() === 'eye,why,hmw,idea,peak,mov,chg');
  check('the swipes: only a full set of eight counts, each card has the share who minded, and the card nearest an even split is named', R.mind.n === 4 && R.mind.pct.join() === '0,25,50,50,50,75,75,100' && R.mind.near === 2 && w.CARDS.length === 8 && R.count('mind') === 6, [R.mind, R.count('mind')]);
  check('the quiz: an answer that is not one of the three is not counted, and the one most chose is the top', R.quiz.n === 4 && R.quiz.c.join() === '2,1,1' && R.quiz.pct.join() === '50,25,25' && R.quiz.top === 0 && w.QUIZ.length === 3 && w.digest({}).quiz.top === -1 && w.digest({}).mind.near === -1, R.quiz);
  check('a mix makes teams of about the chosen size, and never one team once four people are in', [[4, 4, 2], [4, 8, 2], [5, 4, 2], [7, 4, 2], [8, 4, 2], [9, 4, 3], [3, 4, 1], [1, 2, 1], [0, 4, 1], [4, 2, 2], [7, 3, 3], [14, 4, 4], [100, 4, 20], [41, 2, 20]].every(x => w.mixCount(x[0], x[1]) === x[2]) && w.mixSay(4, 4) === '2 teams of 2' && w.mixSay(7, 3) === '3 teams of 2 or 3' && w.mixSay(3, 4) === 'one team' && w.mixSay(14, 4) === '4 teams of 3 or 4', [w.mixCount(4, 4), w.mixSay(7, 3)]);
  check('the pond: a team\'s guess is the average of its people, the closest team is named, and a guess from someone on no team is counted but helps no team', R.avg.pond.join() === '320,360,200' && R.win.pond.t === 1 && R.win.pond.n === 6, [R.avg.pond, R.win.pond]);
  const n0 = R.notes[0], n2 = R.notes[2], fl = w.finalList(R);
  check('a team\'s Lab notes are its seven answers, as far as it has got', n0.mov.join('|') === 'cut it|shrink it|add one' && n0.name === 'Rideshare' && n0.eye === 'The Monday call' && n0.kind === 1 && n0.why.length === 2 && n0.hmw.indexOf('How else might we') === 0 && n0.idea === 'A shared board' && n0.spot === 0 && n0.peak === 'a thank-you by name' && n0.chg.length === 2 && R.done(n0) === 7 && R.done(n2) === 1 && n2.eye === '' && n2.kind === -1, [n0, n2, R.done(n0), R.done(n2)]);
  check('the notes travel to devices as plain rows, one for each team with people on it', fl.name === 'X' && fl.teams.length === 3 && fl.teams[0].length === 11 && fl.teams[0][10].length === 3 && fl.teams[0][1] === 'Rideshare' && fl.teams[1][5] === 'How else might we cut the noise?' && JSON.stringify(fl).length < 1400, fl);
  check('nothing keeps score: the room has no lights, totals or standings', !('total' in R) && !('standing' in R) && !('lists' in R) && typeof w.award === 'undefined' && !/\bStill the brightest\b|brightest team/.test(html));
  check('every answer has a length it cannot pass, and twenty teams is the most', w.LIM.name === 24 && w.LIM.card === 120 && w.LIM.idea === 200 && w.MAXT === 20 && w.teamCount({ tf: { n: 99 } }) === 20 && w.teamCount({}) === 0);
  check('the deck is forty-five slides: the opener kept from Reimagine Work, three questions, five actions and a close', w.DECK.length === 45 && w.DECK[0].id === 'cover' && w.DECK[44].id === 'close-end' && ['join', 'find-team', 'teams', 'open-div', 'pond-ask', 'pond-reveal', 'one-percent', 'six-curves', 'curve-now', 'ready'].every((id, i) => w.DECK[2 + i].id === id) && w.DECK.filter(x => (x.cue || {}).a && w.NOTE_ACTS.includes(x.cue.a)).map(x => x.cue.a).join() === w.NOTE_ACTS.join(), w.DECK.map(x => x.id));
  check('Automate it runs in the order of the Lab\'s newest deck: the cards, some friction, baseball, the Tesla quiz and its answer, a pointless step, the four moves, then three changes', w.DECK.slice(w.IX.automate, w.IX.share).map(x => x.id).join() === 'automate,mind-ask,mind-split,friction,mlb,tesla,tesla-quiz,tesla-reveal,cut-idea,moves,automate-work' && w.IX.inspire == null && w.DECK.slice(w.IX.automate, w.IX.share).every(x => x.part === 6));
  check('every slide has a script, and every activity slide says who works, for how long and what to do', w.DECK.every(x => sayOf(x).length > 20 && facOf(x).length > 10) && w.DECK.filter(x => (x.cue || {}).work || (x.cue || {}).talk).every(x => x.cue.dur > 0 && /class="band/.test(x.h) && /^Time: /.test([].concat(x.fac)[0])), w.DECK.filter(x => !(sayOf(x).length > 20 && facOf(x).length > 10)).map(x => x.id));
  check('no slide\'s band states a time in words: the clock beside it is the one place the time shows', w.DECK.filter(x => /\brl\b/.test(x.cls || '')).every(x => !/class="do">[^<]*\b(minute|minutes)\b/i.test(x.h) && (!/class="band/.test(x.h) || /<span class="clk"><\/span>/.test(x.h))));
  check('the page and its saved-copy script carry the same build stamp', /^[a-f0-9]{10}$/.test(w.BUILD) && new RegExp('var VERSION = "' + w.BUILD + '"').test(swjs), w.BUILD);
  check('every picture the deck shows is a file in the page\'s own folder, with a code for its contents on the address', (() => { const used = [...new Set([...html.matchAll(/img\/([a-z0-9-]+\.jpg)\?h=([a-f0-9]{8})/g)].map(m => m[1] + '?' + m[2]))]; return used.length >= 18 && used.every(u => { const [f, hh] = u.split('?'); const p = path.join(here, '../../reimagination-lab-workshop/img', f); return fs.existsSync(p) && crypto.createHash('sha1').update(fs.readFileSync(p)).digest('hex').slice(0, 8) === hh; }) && fs.readdirSync(path.join(here, '../../reimagination-lab-workshop/img')).every(f => used.some(u => u.indexOf(f + '?') === 0)); })());
}

/* ================= 2. the studio ================= */
let hostDom, code, key0, joinUrl;
{
  const d = load(HOSTED), w = d.window, doc = w.document;
  check('the studio opens on its first step, with nothing fetched', w.App.role === 'studio' && w.fbScreen() === 'setup-room' && !!q(d, '#stu-main h1') && /Reimagination Lab workshop/.test(doc.body.textContent));
  const hid = sel => q(d, sel).classList.contains('hide'), on = a => q(d, '[data-act=' + a + ']').getAttribute('aria-checked') === 'true';
  check('it asks two things about teams: at random or assigned, and for random teams, one room or a video call. It starts on random, in one room', doc.querySelectorAll('#stu-main [role=radiogroup]').length === 2 && doc.querySelectorAll('#stu-main [role=radio]').length === 4 && w.Stu.cfg.form === 'mix' && on('form-random') && on('form-mix') && !hid('[data-id=step-size]'));
  for (let i = 0; i < 9; i++) click(w, q(d, '[data-act=size-less]'));
  check('a team has at least two people', w.Stu.cfg.size === 2);
  for (let i = 0; i < 9; i++) click(w, q(d, '[data-act=size-more]'));
  check('and at most eight', w.Stu.cfg.size === 8 && q(d, '.num b').textContent === '8');
  click(w, q(d, '[data-act=form-pick]'));
  for (let i = 0; i < 30; i++) click(w, q(d, '[data-act=teams-more]'));
  check('assigned teams stop at twenty', w.Stu.cfg.form === 'pick' && w.Stu.cfg.teams === 20 && q(d, '[data-id=step-teams] .num b').textContent === '20');
  click(w, q(d, '[data-act=form-random]')); click(w, q(d, '[data-act=form-mix]'));
  for (let i = 0; i < 5; i++) click(w, q(d, '[data-act=size-less]'));
  type(w, q(d, '#stu-main input'), 'Leadership offsite');
  click(w, q(d, '[data-act=next]'));
  check('the second step asks what happens after, in two optional lines, and asks for no sponsor', w.fbScreen() === 'setup-after' && doc.querySelectorAll('#stu-main input').length === 2 && /Both are optional/.test(q(d, '#stu-main').textContent) && !/sponsor/i.test(q(d, '#stu-main').textContent) && w.STEPS.join() === 'room,after,review');
  const ins = doc.querySelectorAll('#stu-main input'); type(w, ins[0], 'Your Lab notes go to the leadership team on Friday.'); type(w, ins[1], 'You’ll hear which ideas go ahead by the 15th.');
  click(w, q(d, '[data-act=next]'));
  check('the review step shows each choice and how long the session runs', w.fbScreen() === 'setup-review' && q(d, '.rev').textContent.includes('Leadership offsite') && q(d, '.rev').textContent.includes('At random in one room, about 3 on each team') && q(d, '.rev').textContent.includes('leadership team on Friday') && /About 1 hour 55 minutes, with no break built in\./.test(q(d, '#stu-main').textContent), q(d, '#stu-main').textContent);
  check('the clocked work alone comes to about an hour, inside the running time the review step states', (() => { const m = w.DECK.reduce((n, x) => n + ((x.cue || {}).dur || 0), 0) / 60; return m === 58.75; })(), w.DECK.reduce((n, x) => n + ((x.cue || {}).dur || 0), 0) / 60);
  click(w, q(d, '[data-act=edit-teams]'));
  check('a review row jumps back to its step', w.fbScreen() === 'setup-room'); w.Stu.step = 2; w.studioDraw();
  const link = w.setupLink();
  const d2 = load(link);
  check('a setup link reopens the same setup on the review step', d2.window.Stu.step === 2 && JSON.stringify(d2.window.Stu.cfg) === JSON.stringify(w.Stu.cfg), d2.window.Stu.cfg);
  check('a setup link with nonsense in it falls back to safe choices, and anything it does not know is dropped', (() => { const c = w.cleanCfg({ form: 'x', size: 99, teams: -4, name: 5, sponsor: 'Dana', next1: 7 }); return c.form === 'mix' && c.size === 8 && c.teams === 2 && c.name === '5' && !('sponsor' in c) && c.next1 === '7'; })(), w.cleanCfg({ form: 'x', size: 99, teams: -4, name: 5, sponsor: 'Dana', next1: 7 }));
  check('Test drive sits beside Start a live session', !!q(d, '[data-act=test-drive]') && q(d, '[data-act=start-live]').classList.contains('go'));

  /* a worker that does not lock this tool yet: nothing starts */
  const env2 = { DB: FakeDB(), GATED_TOOLS: 'pyc,sf' };
  const dn = load(link, { env: env2 }); dn.window.eval('App.anim=false');
  click(dn.window, q(dn, '[data-act=start-live]'));
  await until(() => q(dn, '#stu-msg'), 2000);
  check('no live session starts unless the worker locks this tool\'s sessions', !!q(dn, '#stu-msg') && /aren’t switched on/.test(q(dn, '#stu-msg').textContent) && env2.DB._rows.size === 0 && dn.window.App.role === 'studio');

  /* start it for real */
  click(w, q(d, '[data-act=start-live]'));
  await until(() => w.Host.on && w.Host.el, 3000);
  fast(d); hostDom = d; code = w.Net.code; key0 = w.Net.key; joinUrl = w.joinLink();
  check('starting a live session opens the deck on its cover', w.App.role === 'host' && w.DECK[w.Host.i].id === 'cover' && /^[A-Z]{6}$/.test(code) && key0.length === 24 && w.Host.el.querySelector('h1').getAttribute('aria-label') === 'Reimagination Lab' && /An activity to simplify, strengthen, and create new ways of working in the AI era\./.test(w.Host.el.textContent), [code, key0.length, w.Host.el.textContent]);
  check('the address becomes the facilitator\'s link, with the key after the #', w.location.hash === '#c=' + code + '&k=' + key0 + '&r=host' && joinUrl === HOSTED + '#c=' + code + '&k=' + key0 + '&r=pax');
  await until(() => row(code, 'pub/cfg') && row(code, 'pub/cue'), 2000);
  check('the session\'s setup and first cue are on the worker under the page\'s own tool id, which the worker locks, and no teams exist yet', w.TOOL_ID === 'rl-workshop' && /'[a-z0-9,-]*\brl-workshop\b[a-z0-9,-]*'/.test(fs.readFileSync(path.join(here, '../pt-worker.js'), 'utf8').match(/var GATED_TOOLS_DEFAULT = [^;]+;/)[0]) && row(code, 'pub/cfg').name === 'Leadership offsite' && row(code, 'pub/cfg').form === 'mix' && row(code, 'pub/cfg').size === 3 && row(code, 'pub/cue').i === 0 && !row(code, 'pub/tf'));
  const noKey = await call('GET', '/api/state?tool=rl-workshop&code=' + code), wrong = await call('GET', '/api/state?tool=rl-workshop&code=' + code, null, 'WRONGwrongWRONGwrong1234'), noKeySet = await call('POST', '/api/set', { tool: 'rl-workshop', code, path: 'a/eye/zzzzzzzz', value: { v: 'x' } });
  check('the session is closed: no key, no read and no write', noKey.status === 401 && wrong.status === 401 && noKeySet.status === 401, [noKey.status, wrong.status, noKeySet.status]);
  check('what this page remembers in the browser is kept apart from Reimagine Work\'s, which shares the address', !/["']rw-/.test(html) && /"rlw-snap"/.test(html) && /rlw-/.test(swjs) && !/["']rw-/.test(swjs));
}

/* ================= 3. joining, and finding a team ================= */
const H = hostDom.window, phones = [];
const NAMES = ['Priya', 'Marcus', 'Elena', 'Tomás', 'Aisha', 'Jonah', 'Mei'];
const txt = (d, sel) => { const e = q(d, sel || '#p-main'); return e ? e.textContent : ''; };
const onTeam = t => phones.filter(p => p.window.Pax.team === t);
const typist = k => phones.findIndex(p => p.window.Pax.team === phones[k].window.Pax.team) === k;
const nextLabel = () => q(hostDom, '#b-next').textContent;
{
  H.next(); await sleep(40);
  check('the second slide says where the session is going, before anyone joins', H.DECK[H.Host.i].id === 'spoil' && /We hate to spoil the ending/.test(H.Host.el.textContent) && /Hence, this workshop\./.test(H.Host.el.textContent));
  for (let i = 0; i < 6 && H.DECK[H.Host.i].id === 'spoil'; i++) { H.next(); await sleep(30); }
  check('the third slide is the join slide, once the three lines of the second have come in', H.DECK[H.Host.i].id === 'join');
  await until(() => q(hostDom, '.stg .qr svg'), 1500);
  check('the join QR decodes to the join link', qrOf(q(hostDom, '.stg .qr')) === joinUrl, qrOf(q(hostDom, '.stg .qr')));
  key(H, 'j');
  check('J opens Join info with the link and a QR', q(hostDom, '#joinovl').classList.contains('on') && q(hostDom, '#joinovl .lnk').value === joinUrl && qrOf(q(hostDom, '#joinovl .qrbig')) === joinUrl && H.fbScreen() === 'join-info');
  key(H, 'Escape');
  check('Escape closes it', !q(hostDom, '#joinovl').classList.contains('on'));
  for (let k = 0; k < 7; k++) { const d = load(joinUrl); await until(() => d.window.Pax.started, 3000); fast(d); d.window.eval(DRIVER); phones.push(d); }
  check('a phone opens on the join screen and asks for a first name, and nothing else', phones[0].window.Pax.scr === 'phone-join' && txt(phones[0]).includes('Leadership offsite') && /Join the Reimagination Lab/.test(txt(phones[0])) && phones[0].window.document.querySelectorAll('#p-main input').length === 1);
  check('nobody is in until they give a name', q(phones[0], '#p-main .go').disabled && !rowsWith(code, 'r/') && !rowsWith(code, 'a/'), rowsOf(code));
  for (let k = 0; k < 7; k++) await drive(phones[k], k, { name: NAMES[k] });
  await until(() => H.Host.R && H.Host.R.n === 7, 3000);
  check('everyone who joins is in, and on no team yet', H.Host.R.n === 7 && H.Host.R.loose.length === 7 && H.Host.R.N === 0 && row(code, 'r/' + phones[0].window.Pax.me).t === -1);
  check('each arrival is a light with a name on the join slide', H.document.querySelectorAll('.stg .rise[data-k=join] em').length === 7 && q(hostDom, '.stg .qrnote').textContent === '7 people are in');
  check('a phone\'s address now carries who it is', /&me=[a-z0-9]{8}$/.test(phones[0].window.location.hash) && phones[0].window.Pax.scr === 'phone-in');
  check('the bar counts who has joined, and a phone\'s foot has its name and a Lab notes button, with no score', q(hostDom, '#b-chip').textContent === '7 joined' && txt(phones[0], '#p-who') === 'Priya' && q(phones[0], '#p-list').textContent === 'Lab notes' && !q(phones[0], '#p-lights') && !q(phones[0], '#p-ln'));
}

/* everything in flight has landed: the stage has read twice, its writes are in, and every phone has read twice since */
async function settle() {
  for (let n = 0; n < 2; n++) { const s0 = H.Host.S; await until(() => H.Host.S !== s0 || H.Host.ended, 2000); }
  await until(() => H.Net.waiting() === 0, 2000);
  const m = phones.map(p => p.window.Pax.polls);
  await until(() => phones.every((p, i) => p.window.Pax.ended || p.window.Pax.polls >= m[i] + 2), 2000);
}
const inStep = (i, st) => phones.every(p => p.window.Pax.ended || p.window.Pax.cur.indexOf(i + ':' + st + ':') === 0);

/* ================= 4. a whole session, slide by slide and step by step ================= */
const seen = {}, counts = {};
const sAll = sel => Array.from(H.Host.el.querySelectorAll(sel));
const s1 = sel => H.Host.el.querySelector(sel);
const shown = el => !!el && H.getComputedStyle(el).display !== 'none';
const pub = k => row(code, 'pub/' + k);
const ph = t => onTeam(t)[0], mate = t => onTeam(t)[1];
const tname = t => H.Host.R.teams[t].name;
const pcls = p => q(p, '#p-ph').className;
const wallText = () => sAll('.wall .wcard').map(c => c.textContent);
/* the talk before an activity: phones are dark and still, and say what to talk about */
const talkCheck = (act, title, doing) => check('“' + title + '” starts as a talk: the slide says so, the clock runs, and every device is down with the question on it', s1('.band.act').getAttribute('data-who') === 'team' && s1('.band .do').textContent === (doing || (act === 'idea' ? 'Brainstorm out loud.' : 'Talk first.')) && /^\d+:\d\d$/.test(s1('.band .clk').textContent) && !s1('.wall') && nextLabel() === 'Open the devices' && phones.every(p => p.window.Pax.scr === 'phone-' + act + '-talk' && txt(p).includes(title) && (act === 'idea' || /\bnight\b/.test(pcls(p)))), [s1('.band .do').textContent, s1('.band .clk').textContent, nextLabel(), phones.map(p => p.window.Pax.scr), pcls(phones[0])]);
/* devices open: one typist on each team, the rest watch, and the slide counts teams */
const openCheck = (act, done) => { const p0 = ph(0), m0 = mate(0);
  check('“' + act + '”: one answer from each team, typed by one person, and the slide counts teams, not people', counts[act] === 3 && rowsWith(code, 'a/' + act + '/') === 3 && s1('.lv-in').textContent === '3 of 3 teams in' && s1('.band.act').classList.contains('open') && s1('.band .do').textContent.indexOf('Now one device') === 0 && nextLabel() === 'Show the answers', [counts[act], rowsWith(code, 'a/' + act + '/'), s1('.lv-in').textContent, s1('.band .do').textContent, nextLabel()]);
  check('“' + act + '”: the team\'s answer shows on every device on the team, with who typed it and a way to change it', txt(p0).includes(done) && txt(m0).includes(done) && txt(m0).includes(p0.window.Pax.name + ' typed it') && !!q(m0, '#p-main [data-act=change]') && /\bday\b/.test(pcls(p0)), [txt(p0), txt(m0)]); };
/* the answers on the big screen */
const wallCheck = (act, title, n) => { const cards = sAll('.wall .wcard');
  check('“' + act + '”: the slide becomes a wall of ' + n + ' notes named “' + title + '”, each signed by its team, and every device says to look up', cards.length === n && s1('h2').textContent === title && H.Host.el.classList.contains('walled') && cards.every(c => H.Host.R.teams.some(t => c.querySelector('b').textContent === t.name)) && phones.every(p => p.window.Pax.scr === 'phone-' + act + '-after' && /Every team’s answer is on the big screen/.test(txt(p))), [cards.length, s1('h2').textContent, cards.map(c => c.querySelector('b') && c.querySelector('b').textContent), phones.map(p => p.window.Pax.scr)]);
  check('“' + act + '”: the wall sizes its notes for how many there are', s1('.wall').style.getPropertyValue('--cols') === '3' && parseInt(s1('.wall').style.getPropertyValue('--h'), 10) >= 300 && nextLabel() === 'Next', [s1('.wall').getAttribute('style'), nextLabel()]); };
const AT = {
  'find-team:0': () => {
    check('before teams are made, the slide says how many are in and what happens next', nextLabel() === 'Mix the teams' && /7 people are in\. In a moment the lights mix into 3 teams of 2 or 3\./.test(H.Host.el.textContent), [nextLabel(), H.Host.el.textContent.slice(0, 200)]);
    check('and every phone says a team is coming', phones.every(p => p.window.Pax.scr === 'phone-team-wait' && /Your team is coming/.test(txt(p))));
  },
  'find-team:1': async () => {
    await until(() => phones.every(p => p.window.Pax.team >= 0 && p.window.Pax.scr === 'phone-team'), 3000);
    const tf = pub('tf'), R = H.Host.R;
    check('one press mixes everyone into teams of about the size chosen in setup', tf && tf.n === 3 && tf.mix === 1 && R.N === 3 && R.loose.length === 0 && R.teams.map(t => t.m.length).sort().join() === '2,2,3', [tf, R.teams.map(t => t.m.length)]);
    check('every phone shows its team and who else is on it', phones.every((p, k) => { const t = p.window.Pax.team, others = phones.filter((o, j) => j !== k && o.window.Pax.team === t).map(o => o.window.Pax.name); return txt(p).includes('You’re on Team ' + (t + 1) + '.') && others.every(n => txt(p).includes(n)) && row(code, 'r/' + p.window.Pax.me).t === t; }), phones.map(p => txt(p).slice(0, 60)));
    check('the slide shows every team with its people', sAll('.tcell').length === 3 && sAll('.tcell').every((c, t) => R.teams[t].m.every(pid => c.textContent.includes(R.pax[pid].n))) && /Find your team/.test(s1('h2').textContent), sAll('.tcell').map(c => c.textContent));
    check('a phone\'s foot now names its team', txt(phones[3], '#p-who') === 'Tomás · Team ' + (phones[3].window.Pax.team + 1));
  },
  'teams:0': async () => {
    const R = H.Host.R, m = mate(0), t0 = ph(0);
    check('one device on a team names it, and the name is the team\'s; a team that types nothing has no name yet', R.teams[0].named && R.teams[1].named && !R.teams[2].named && counts.tn === 2 && sAll('.tcell b').map(b => b.textContent).join() === R.teams.map(t => t.name).join() && R.teams[2].name === 'Team 3' && nextLabel() === 'Name the late teams', R.teams.map(t => t.name));
    await until(() => /Your team is /.test(txt(m)), 2500);
    click(m.window, q(m, '#p-main [data-act=change]')); type(m.window, q(m, '#p-main input'), 'Contactless'); click(m.window, q(m, '#p-main .go'));
    await until(() => H.Host.R.teams[0].name === 'Contactless' && /Your team is Contactless/.test(txt(t0)), 3000);
    check('anyone on a team can change its answer, and every phone on the team follows', H.Host.R.teams[0].name === 'Contactless' && /Your team is Contactless/.test(txt(t0)) && /Your team is Contactless/.test(txt(m)) && H.Host.R.count('tn') === 2, [H.Host.R.teams[0].name, txt(t0)]);
  },
  'teams:1': async () => {
    const R = H.Host.R, late = pub('late') || {}, nm = R.teams[2].name;
    check('closing the naming gives a team with no name a late one, from the list, and leaves the others alone', R.teams.every(t => t.named) && R.teams[2].late && !R.teams[0].late && H.LATE.includes(nm) && late[2] === nm && Object.keys(late).length === 1 && R.teams[0].name === 'Contactless', [R.teams.map(t => t.name), late]);
    await until(() => onTeam(2).every(p => /Time’s up/.test(txt(p))), 2500);
    check('the late team\'s devices say so, gently, and carry the name from then on', onTeam(2).every(p => p.window.Pax.scr === 'phone-tn-after' && txt(p).includes('Your team didn’t land on a name, so you’re now ' + nm + '.') && txt(p, '#p-who').includes(nm)), onTeam(2).map(p => txt(p)));
    check('every late name fits a team name, and there is one for each of twenty teams', H.LATE.length >= 20 && new Set(H.LATE.map(x => x.toLowerCase())).size === H.LATE.length && H.LATE.every(x => x.length <= H.LIM.name));
  },
  'open-div:0': () => check('the opener kept from Reimagine Work plays as it did, with no talk of lights to win', /We think in straight lines/.test(H.Host.el.textContent) && !/\b(a light|lights?) for\b|brightest/i.test(H.DECK.slice(H.IX['open-div'], H.IX.ready + 1).map(x => x.h + sayOf(x) + facOf(x)).join(' '))),
  'pond-ask:0': () => {
    check('a guess is made alone: the slide and the phone both say so', s1('.band.act').getAttribute('data-who') === 'solo' && s1('.band .who').textContent === 'On your own.' && nextLabel() === 'Show the answers');
    check('everyone\'s guess is in, counted by person', counts.pond === 7 && s1('.lv-in').textContent === '7 of 7 in' && /^Locked in: [A-Z][a-z]+ \d+\.$/.test(q(phones[0], '#p-main h1').textContent), [s1('.lv-in').textContent, txt(phones[0])]);
  },
  'pond-ask:1': () => check('before the answer, every guess lands on the slide as a lily pad along the year, and each phone says to look up', sAll('.guess.pads .gs-dot').length === 7 && s1('.gs-n').textContent === '7 guesses' && phones.every(p => p.window.Pax.scr === 'phone-pond-after' && /Every guess is on the big screen/.test(txt(p)) && /You said /.test(txt(p))), sAll('.guess .gs-dot').length),
  'pond-reveal:0': async () => {
    H.next(); await sleep(30); const w = H.Host.R.win.pond.t; await until(() => phones.every(p => p.window.Pax.scr === 'phone-rv-pond' && /closest/.test(txt(p))), 3000);
    check('the pond reveal names the closest team', s1('.won-t').textContent === tname(w) && s1('.won').classList.contains('visible'), s1('.won-t').textContent);
    check('a phone shows the answer, its own guess, its team\'s average and who was closest, and nobody is given a point for it', phones.every(p => /December 25/.test(txt(p)) && /You said /.test(txt(p)) && /Your team’s average: /.test(txt(p)) && (p.window.Pax.team === w ? /Your team was the closest\./.test(txt(p)) : txt(p).includes(tname(w) + ' was the closest.')) && !/light for/.test(txt(p))) && pub('res').pond === w && !('tot' in (pub('sc') || {})), [txt(phones[0]), pub('sc')]);
  },
  'six-curves:0': () => check('the six charts from the newest Reimagine Work build are in, after “1% is halfway”', H.DECK[H.Host.i - 1].id === 'one-percent' && sAll('.cv').length === 6),
  'process:0': async () => {
    check('the process arrives in the dark, on one line', !!s1('.dim') && /Fortunately, there is a way\./.test(s1('.dim').textContent) && sAll('.grp.fragment.visible').length === 0 && H.Host.groups.length === 2, H.Host.groups.length);
    H.next(); await sleep(20);
    check('the first press turns the lights up on the three questions', s1('.dim').classList.contains('visible') && sAll('.grp.fragment.visible').length === 1 && sAll('.g-q .stp b').map(b => b.textContent).join('|') === '“Isn’t there a better way?”|“Why does this exist?”|“How else might we…?”' && H.DECK[H.Host.i].id === 'process');
    H.next(); await sleep(20);
    check('the second adds the five actions, each with its own drawn icon, and there is no sixth', sAll('.grp.fragment.visible').length === 2 && sAll('.g-a .stp b').map(b => b.textContent).join('|') === 'Imagine it.|Draw it.|Reimagine it.|Automate it.|Share it.' && sAll('.g-a .stp svg').length === 5 && !/Judge it/.test(html));
  },
  'phase-2:0': () => check('a divider opens the questions', /Find an opportunity\s*to improve value/.test(H.Host.el.textContent) && /Three questions/.test(H.Host.el.textContent)),
  'q1:0': () => check('each question is taught on its own slide first, with a line that says where the session is', /Isn’t there/.test(s1('h2').textContent) && sAll('.could li').length === 7 && s1('.rail').getAttribute('aria-label') === 'Question 1, step 1 of 8' && !s1('.band') && !s1('.qn'), s1('.rail').getAttribute('aria-label')),
  'q1-work:0': () => talkCheck('eye', 'What makes you roll your eyes?'),
  'q1-work:1': async () => {
    openCheck('eye', 'That’s your team’s eye-roller.');
    const r0 = row(code, 'a/eye/' + ph(0).window.Pax.me), m = mate(1);
    check('an eye-roller is a kind of thing and a name for it', r0.k === 0 && r0.v === EYE[0] && H.Host.R.of('eye', 1).k === 1 && H.Host.R.of('eye', 2).k === 2, r0);
    click(m.window, q(m, '#p-main [data-act=change]')); await until(() => q(m, '#p-main textarea'), 1500);
    check('a teammate who taps Change gets the answer back in the fields, with its kind still chosen', q(m, '#p-main textarea').value === EYE[1] && q(m, '#p-main [data-act=kind-1]').getAttribute('aria-pressed') === 'true' && m.window.document.querySelectorAll('#p-main .kindset button').length === 6, q(m, '#p-main textarea') && q(m, '#p-main textarea').value);
    type(m.window, q(m, '#p-main textarea'), 'The Monday call that could be an email'); click(m.window, q(m, '#p-main .go'));
    await until(() => H.Host.R.of('eye', 1).v === 'The Monday call that could be an email' && txt(ph(1)).includes('could be an email'), 3000);
    check('and the change is the team\'s answer on the stage and on the first typist\'s device, still one answer for the team', H.Host.R.of('eye', 1).who === m.window.Pax.name && H.Host.R.count('eye') === 3 && txt(ph(1)).includes('could be an email'), [H.Host.R.of('eye', 1), txt(ph(1))]);
  },
  'q1-work:2': async () => {
    wallCheck('eye', 'What makes us roll our eyes', 3);
    check('the wall carries what the teams typed', wallText().some(t => t.includes(EYE[0])) && wallText().some(t => t.includes('could be an email')) && wallText().some(t => t.includes(EYE[2])), wallText());
    const c = sAll('.wall .wcard')[1]; click(H, c);
    await until(() => q(hostDom, '#spot').classList.contains('on') && pub('spot') && onTeam(pub('spot').t).every(p => q(p, '#p-spot').classList.contains('on')), 3000);
    const st = pub('spot').t;
    check('a tap on a note puts it up large on the slide, with its kind and its team, and tells that team\'s devices and no others', q(hostDom, '#spot').classList.contains('on') && H.KINDS.includes(q(hostDom, '#spot .spot-h').textContent) && q(hostDom, '#spot .spot-by').textContent === tname(st) && pub('spot').on === 1 && phones.every(p => q(p, '#p-spot').classList.contains('on') === (p.window.Pax.team === st)), [q(hostDom, '#spot').textContent, st, phones.map(p => q(p, '#p-spot').classList.contains('on'))]);
    key(H, 'Escape'); await until(() => phones.every(p => !q(p, '#p-spot').classList.contains('on')), 3000);
    check('Escape takes it down again, and the note stays marked', !q(hostDom, '#spot').classList.contains('on') && pub('spot').on === 0 && sAll('.wall .wcard.star').length === 1 && phones.every(p => !q(p, '#p-spot').classList.contains('on')));
  },
  'q2-work:0': () => talkCheck('why', 'Why does this exist?'),
  'q2-work:1': () => {
    openCheck('why', 'That’s what it’s for.');
    const R = H.Host.R;
    check('a purpose is a chain of “in order to”, as long as the team took it, and the last line is the purpose', R.of('why', 0).c.length === 2 && R.of('why', 1).c.length === 3 && R.of('why', 2).c.length === 1 && R.of('why', 0).v === WHY[0][1] && txt(ph(0)).includes('We do this in order to tell leaders what changed this week.') && txt(ph(0)).includes('In order to help leaders spot risks early.') && txt(ph(2)).includes('We do this in order to check spending.'), [R.items.why, txt(ph(0))]);
  },
  'q2-work:2': async () => {
    wallCheck('why', 'What it is really for', 3);
    check('each note names the eye-roller it came from and ends on the purpose', sAll('.wall .wcard').every(c => c.querySelector('h4') && /^…in order to /.test(c.querySelector('q').textContent)) && wallText().some(t => t.includes(EYE[0]) && t.includes('…in order to help leaders spot risks early')) && wallText().some(t => t.includes('…in order to check spending')), wallText());
    click(H, sAll('.wall .wcard')[0]); await until(() => q(hostDom, '#spot').classList.contains('on'), 2000);
    check('a purpose put up large shows the whole chain that led to it', H.document.querySelectorAll('#spot .spot-c, #spot .spot-t').length >= 1 && !!q(hostDom, '#spot .spot-h') && /in order to/.test(q(hostDom, '#spot').textContent), q(hostDom, '#spot').textContent);
    click(H, q(hostDom, '#spot [data-act=spot-close]')); await sleep(30);
  },
  'q3-work:0': () => talkCheck('hmw', 'How else might we…?'),
  'q3-work:1': () => {
    openCheck('hmw', 'That’s your team’s question.');
    check('the two parts read back as one question', H.Host.R.of('hmw', 0).v === 'How else might we spot risks early for our project leaders?' && H.Host.R.of('hmw', 2).v === 'How else might we build trust in what teams buy for finance and the people who spend?' && txt(ph(0)).includes('How else might we spot risks early for our project leaders?'), H.Host.R.items.hmw.map(x => x.v));
  },
  'q3-work:2': () => { wallCheck('hmw', 'Our questions', 3); check('every note is a question', sAll('.wall .wcard q').every(e => /^How else might we .+\?$/.test(e.textContent))); },
  'phase-3:0': () => check('a divider opens the actions, and its note says this is the place for a break', /Create a possible solution\s*to enhance value/.test(H.Host.el.textContent) && /break/.test(facOf(H.DECK[H.Host.i]))),
  'imagine:0': () => check('Imagine it shows the four prompts that stretch thinking, with the typo in the source deck put right', sAll('.stretch li').length === 4 && sAll('.stretch li').every(li => /^Could we /.test(li.textContent)) && !/Could me/.test(html)),
  'imagine-work:0': () => { talkCheck('idea', 'Imagine it.'); check('while a team brainstorms, its devices show its own question and the four prompts', phones.every(p => p.window.document.querySelectorAll('#p-main .prompts li, #p-main .prompts p').length === 4) && txt(ph(0)).includes('How else might we spot risks early for our project leaders?'), txt(ph(0))); },
  'imagine-work:1': () => openCheck('idea', 'That’s your top idea.'),
  'imagine-work:2': () => { wallCheck('idea', 'Our top ideas', 3); check('the ideas are the ones typed', IDEA.every(x => wallText().some(t => t.includes(x))), wallText()); },
  'draw:0': () => check('Draw it shows the storyboard: where the journey starts and ends, two steps before, the key thing, two steps after', sAll('.board5 .bx').length === 5 && sAll('.board5 .bx.big').length === 1 && sAll('.board5 .rim').length === 2 && sAll('.board5 .hd').map(e => e.textContent).join('|') === 'The steps before|The key thing that delivers value|The steps after'),
  'draw-work:0': () => check('drawing is done on paper: the slide gives the time, devices are down and nothing is asked of them', s1('.band.act').getAttribute('data-who') === 'talk' && s1('.band .who').textContent === 'With your team, on paper.' && /^\d+:\d\d$/.test(s1('.band .clk').textContent) && nextLabel() === 'Next' && phones.every(p => p.window.Pax.scr === 'phone-talk' && /Draw it\./.test(txt(p)) && /\bnight\b/.test(pcls(p)) && !q(p, '#p-main input, #p-main textarea')), [s1('.band .who').textContent, phones.map(p => p.window.Pax.scr), txt(phones[0])]),
  'peak-story:0': () => check('the teaching piece on the peak-end rule opens with a story, told with the lights down', /IKEA/.test(H.Host.el.textContent) && /\bnight\b/.test(H.Host.el.className)),
  'peak-rule:0': async () => {
    const n0 = sAll('.fragment.visible').length; H.next(); await sleep(15); const n1 = sAll('.fragment.visible').length; H.next(); await sleep(15);
    check('the pothole arrives on the first press and the rule on the second', n0 === 0 && n1 === 1 && sAll('.fragment.visible').length === 2 && !!s1('svg.pe .pe-h') && s1('.rule').textContent === 'Fill the potholes. Then build a peak.' && H.DECK[H.Host.i].id === 'peak-rule', [n0, n1]);
  },
  'peak-work:0': () => talkCheck('peak', 'Where is the pothole? Where could it peak?'),
  'peak-work:1': () => {
    openCheck('peak', 'Added to your journey.');
    check('a team fills a pothole, builds a peak or betters the ending, and says what happens there', H.Host.R.of('peak', 0).m === 0 && H.Host.R.of('peak', 1).m === 1 && H.Host.R.of('peak', 2).m === 2 && txt(ph(1)).includes('A better ending: ' + PEAK[1]) && txt(ph(0)).includes('A peak: ' + PEAK[0]) && txt(ph(2)).includes('A pothole filled: ' + PEAK[2]), H.Host.R.items.peak);
  },
  'peak-work:2': () => { wallCheck('peak', 'What we’ll add', 3); check('each note says which it is', sAll('.wall .wcard h4').map(e => e.textContent).sort().join('|') === 'A better ending|A peak|A pothole filled', sAll('.wall .wcard h4').map(e => e.textContent)); },
  'automate:0': async () => {
    const n0 = sAll('.fragment.visible').length; H.next(); await sleep(15);
    check('Automate it (with care) opens on the Lab deck\'s own words, and asks “Do the following bother you?” on the next press', n0 === 0 && /Congratulations! You’ve just designed a much better human experience\. Now let’s see how much you can automate away\./.test(H.Host.el.textContent) && s1('.ask2.fragment.visible').textContent === 'Do the following bother you?' && H.DECK[H.Host.i].id === 'automate');
  },
  'mind-ask:0': () => {
    check('the cards are swiped alone: the slide and every device say so, and the slide says which way is which', s1('.band.act').getAttribute('data-who') === 'solo' && s1('.band .who').textContent === 'On your own.' && /Left if you’re fine with it\. Right if you mind\./.test(H.Host.el.textContent) && sAll('.fan .fcard').length === 3 && nextLabel() === 'Next');
    check('everyone swiped all eight, counted by person, and nobody\'s own swipes are anywhere but their own row', counts.mind === 7 && s1('.lv-in').textContent === '7 of 7 in' && rowsWith(code, 'a/mind/') === 7 && row(code, 'a/mind/' + phones[0].window.Pax.me).m.join('') === '00011111' && row(code, 'a/mind/' + phones[1].window.Pax.me).m.join('') === '00001111' && phones.every(p => /That’s all eight\./.test(txt(p))), [counts.mind, s1('.lv-in').textContent, row(code, 'a/mind/' + phones[0].window.Pax.me)]);
  },
  'mind-split:0': async () => {
    await until(() => phones.every(p => p.window.Pax.scr === 'phone-rv-mind' && p.window.document.querySelectorAll('#p-main .bars .bar').length === 8), 3000);
    const R = H.Host.R, rows = sAll('.dv-r'), pc = rows.map(x => [x.querySelector('.dv-n.a').textContent, x.querySelector('.dv-n.b').textContent]);
    check('“Where we split” shows each card with the share who were fine on the left and the share who minded on the right, as the cards were swiped', sAll('.dvhead p').map(e => e.textContent).join('|') === 'Fine by me|Minded' && rows.length === 8 && R.mind.n === 7 && R.mind.pct.join() === '0,0,0,43,100,100,100,100' && pc[0].join() === '100%,0%' && pc[3].join() === '57%,43%' && pc[7].join() === '0%,100%' && rows[3].querySelector('.dv-t').textContent === H.CARDS[3], [R.mind.pct, pc]);
    check('the card nearest an even split is the one in bold, and the bigger side of every row is marked', rows.filter(x => x.classList.contains('near')).length === 1 && rows[3].classList.contains('near') && rows[0].querySelector('.dv-n.a').classList.contains('win') && rows[7].querySelector('.dv-n.b').classList.contains('win') && rows[3].querySelector('.dv-w.a').classList.contains('win'));
    check('each device shows the shares, with which way its own person went', phones.every(p => p.window.Pax.scr === 'phone-rv-mind' && /Where we split\./.test(txt(p))) && /You went the other way from most people on 0 cards\./.test(txt(phones[1])) && /on 1 card\./.test(txt(phones[0])) && pub('res').mind.join() === R.mind.pct.join(), [txt(phones[0]).slice(0, 140), pub('res')]);
  },
  'friction:0': async () => {
    const n0 = sAll('.find.fragment.visible').length; H.next(); await sleep(15); H.next(); await sleep(15);
    check('“Some friction is doing a job” gives its three reasons one press at a time, with its sources', n0 === 0 && sAll('.find').length === 3 && sAll('.find.fragment.visible').length === 2 && sAll('.find-n').map(e => e.textContent).join('|') === 'People would miss it|It keeps us sharp|We love it' && /Christensen, 2016/.test(s1('.src').textContent) && H.DECK[H.Host.i].id === 'friction');
  },
  'mlb:0': () => check('baseball comes first of the two stories: a tale of invention', /Major League Baseball/.test(s1('h2').textContent) && /A tale of invention/.test(H.Host.el.textContent) && sAll('.tale li').length === 5 && H.IX.mlb < H.IX.tesla),
  'tesla:0': () => check('then Tesla, told as far as the robot that kept failing', /Tesla Model 3/.test(s1('h2').textContent) && /A tale of subtraction/.test(H.Host.el.textContent) && sAll('.tale li').length === 2 && !/Why does this pad exist/.test(H.Host.el.textContent)),
  'tesla-quiz:0': () => {
    check('the quiz is answered alone, with one tap: three answers on the slide and on every device', s1('.band.act').getAttribute('data-who') === 'solo' && s1('.band .do').textContent === 'Choose one on your device.' && sAll('.opts li').length === 3 && sAll('.opts li span').map(e => e.textContent).join('|') === H.QUIZ.join('|') && /What would you counsel the team at Tesla to do first\?/.test(s1('h2').textContent) && nextLabel() === 'Show the answers', [s1('.band .do').textContent, nextLabel()]);
    check('everyone chose, and the slide shows no shares yet', counts.quiz === 7 && s1('.lv-in').textContent === '7 of 7 in' && sAll('.opts li em').every(e => e.textContent === '') && !H.Host.el.classList.contains('counted') && phones.every(p => p.window.document.querySelectorAll('#p-main .choices [aria-pressed=true]').length === 1 && /You can change it until the answers go up\./.test(txt(p))), [counts.quiz, sAll('.opts li em').map(e => e.textContent)]);
  },
  'tesla-quiz:1': async () => {
    const p = phones[0]; await until(() => phones.every(x => x.window.Pax.scr === 'phone-quiz-after'), 3000);
    const R = H.Host.R, em = sAll('.opts li em').map(e => e.textContent);
    check('one press shows the share who chose each answer, with the one most chose marked', H.Host.el.classList.contains('counted') && R.quiz.n === 7 && R.quiz.c.join() === '3,2,2' && em.join() === '43%,29%,29%' && sAll('.opts li.top').length === 1 && sAll('.opts li')[0].classList.contains('top') && s1('.opts li u').style.width === '43%', [R.quiz, em]);
    check('and every device says to look up, with its own choice', phones.every(x => /How we answered is on the big screen\./.test(txt(x)) && /You chose: /.test(txt(x))) && txt(p).includes('You chose: ' + H.QUIZ[0] + '.'), txt(p));
  },
  'tesla-reveal:0': async () => {
    await until(() => phones.every(x => x.window.Pax.scr === 'phone-rv-quiz'), 3000);
    H.next(); await sleep(15); H.next(); await sleep(15);
    check('the answer is none of the three: someone asked why the pad existed', /Why does this pad exist anyway\?/.test(H.Host.el.textContent) && sAll('.tale li').length === 3 && sAll('.tale li.fragment.visible').length === 2 && /Neither was correct, and the step was eliminated\./.test(H.Host.el.textContent));
    check('every device says so, with what its person chose and how many agreed', phones.every(x => /None of the three\./.test(txt(x)) && /Tesla deleted the pad, the step and the robot\./.test(txt(x))) && txt(phones[0]).includes('So did 43% of us.') && txt(phones[1]).includes('You chose: ' + H.QUIZ[1] + '. So did 29% of us.'), txt(phones[1]));
  },
  'cut-idea:0': async () => {
    H.next(); await sleep(15); H.next(); await sleep(15);
    check('“Automate a pointless step and you keep it forever”: the line with the step automated, the line with it deleted, and the question the day started with', sAll('.proc').length === 2 && sAll('.proc')[0].querySelectorAll('.pstep').length === 7 && sAll('.proc')[1].querySelectorAll('.pstep').length === 6 && sAll('.pstep.auto').length === 1 && s1('.rule.fragment.visible').textContent === 'It’s the question you started with: why does this exist?' && !/Two steps\. Find the step/.test(H.Host.el.textContent));
  },
  'moves:0': async () => {
    const n0 = sAll('.mv.fragment.visible').length; for (let i = 0; i < 3; i++) { H.next(); await sleep(15); }
    check('the four moves follow the stories: Subtract first, and the other three one press at a time', n0 === 0 && sAll('.mv').length === 4 && sAll('.mv.fragment.visible').length === 3 && sAll('.mv b').map(b => b.textContent).join('|') === 'Subtract|Shrink|Amplify|Invent' && /Now, in your judgement, what might you do to create a better experience\?/.test(H.Host.el.textContent) && H.DECK[H.Host.i].id === 'moves', [n0, sAll('.mv.fragment.visible').length]);
  },
  'automate-work:0': () => { talkCheck('mov', 'Storyboard your new workflow.', 'On paper: change your storyboard.'); check('the four moves stay up while teams change their storyboards', sAll('.mv').length === 4 && /Storyboard your new workflow\./.test(s1('.lead').textContent) && phones.every(p => /Subtract, shrink, amplify, invent/.test(txt(p)))); },
  'automate-work:1': () => {
    openCheck('mov', 'Three changes, noted.');
    check('after the four moves a team sends three things it will change', H.Host.R.of('mov', 0).p.join('|') === MOV[0].join('|') && H.Host.R.of('mov', 2).p.length === 3 && !rowsWith(code, 'a/chg/'), H.Host.R.items.mov);
  },
  'automate-work:2': () => { wallCheck('mov', 'What we’ll change', 3); check('each note is a short list of three', sAll('.wall .wcard ol').length === 3 && sAll('.wall .wcard ol li').length === 9 && s1('.wall').classList.contains('w-list'), sAll('.wall .wcard ol li').length); },
  'share:0': () => check('Share it teaches like, wish, wonder', sAll('.lww p').length === 3 && /What do you like\?/.test(H.Host.el.textContent) && /What do you wonder\?/.test(H.Host.el.textContent)),
  'share-talk:0': () => check('feedback is given face to face, devices down', s1('.band.act').getAttribute('data-who') === 'talk' && s1('.band .do').textContent === 'Like, wish, wonder.' && phones.every(p => p.window.Pax.scr === 'phone-talk' && /Share it\./.test(txt(p)))),
  'share-work:0': () => talkCheck('chg', 'What are three things you will change?'),
  'share-work:1': () => {
    openCheck('chg', 'Three changes, noted.');
    check('after the feedback a team sends up to three more changes; two is fine, and the first three stand as they were', H.Host.R.of('chg', 0).p.length === 3 && H.Host.R.of('chg', 2).p.length === 2 && row(code, 'a/chg/' + ph(2).window.Pax.me).p.length === 3 && H.Host.R.of('mov', 0).p.join('|') === MOV[0].join('|'), H.Host.R.items.chg);
  },
  'share-work:2': () => { wallCheck('chg', 'What we’ll change after feedback', 3); check('each note is a short list', sAll('.wall .wcard ol').length === 3 && sAll('.wall .wcard ol li').length === 8 && s1('.wall').classList.contains('w-list'), sAll('.wall .wcard ol li').length); },
  'close-page:0': async () => {
    await until(() => phones.every(p => p.window.Pax.scr === 'phone-rv-list' && q(p, '#p-main .ph-sheet h3')), 3000);
    check('the close shows the whole method once more, with nothing left to reveal', sAll('.g-q .stp').length === 3 && sAll('.g-a .stp').length === 5 && !s1('.fragment') && /Use them on the next thing that makes you roll your eyes/.test(s1('h2').textContent));
    const p = ph(0), t = txt(p);
    check('every device shows its team\'s Lab notes: the eye-roller, why it exists, the question, the idea, the peak, and both sets of changes, with a copy to download', phones.every(x => /: Lab notes/.test(txt(x)) && !!q(x, '#p-main [data-act=dl-mine]')) && t.includes('Contactless: Lab notes') && t.includes(EYE[0]) && t.includes('We do this in order to tell leaders what changed this week.') && t.includes('How else might we spot risks early for our project leaders?') && t.includes(IDEA[0]) && t.includes(PEAK[0]) && CHG[0].every(x => t.includes(x)) && MOV[0].every(x => t.includes(x)) && t.indexOf('What we’ll change') < t.indexOf('What we’ll change after feedback') && p.window.document.querySelectorAll('#p-main .ph-sheet h3').length === 7, t);
  },
  'close-next:0': () => check('“What happens next” carries the two lines from setup', /Your Lab notes go to the leadership team on Friday\./.test(H.Host.el.textContent) && /You’ll hear which ideas go ahead by the 15th\./.test(H.Host.el.textContent) && !/\[Where|\[When/.test(H.Host.el.textContent) && phones.every(p => p.window.Pax.scr === 'phone-rv-wrap' && /Thank you, /.test(txt(p)))),
  'close-end:0': () => check('the last slide says thank you and where to write', /Thank you\./.test(s1('h2').textContent) && /hello@experiencepoint\.com/.test(H.Host.el.textContent))
};
let steps = 0;
while (steps++ < 400) {
  const i = H.Host.i, d = H.DECK[i], c = d.cue || {}, cap = c.tk ? 1 : 0, st = H.Host.step, tag = d.id + ':' + st;
  if (!seen[tag]) {
    seen[tag] = 1;
    if (c.a || c.rv || c.talk) { const ok = await until(() => inStep(i, st), 3000); if (!ok) check('phones follow the stage to ' + tag, false, phones.map(p => p.window.Pax.cur)); }
    if (c.a && c.a !== 'join' && c.a !== 'team' && st === cap) {
      const want = c.a === 'tn' ? H.Host.R.outOf(c.a) - 1 : H.Host.R.outOf(c.a); let got = false;   /* one team never names itself, so it is given a late name */
      for (let tries = 0; tries < 8 && !got; tries++) {   /* a phone that has already answered does nothing the second time */
        await settle();
        for (let k = 0; k < phones.length; k++) await drive(phones[k], k, { types: typist(k), late: 2 });
        got = await until(() => H.Host.R.count(c.a) >= want, 600);
      }
      counts[c.a] = H.Host.R.count(c.a);
      if (!got) check('answers reach the stage for ' + tag, false, [c.a, H.Host.R.count(c.a), want, phones.map(p => p.window.Pax.scr)]);
    }
    if (AT[tag]) { await settle(); await AT[tag](); }
  }
  const last = i === H.DECK.length - 1 && H.Host.frag >= H.Host.groups.length && H.Host.step >= (c.steps || 0);
  if (last) break;
  const before = [H.Host.i, H.Host.frag, H.Host.step].join();
  key(H, 'ArrowRight'); await sleep(30);
  if ([H.Host.i, H.Host.frag, H.Host.step].join() === before) await until(() => [H.Host.i, H.Host.frag, H.Host.step].join() !== before, 1500);   /* the press that mixes the teams reads the list of people first */
  if ([H.Host.i, H.Host.frag, H.Host.step].join() === before) { check('Next always moves', false, before); break; }
}
{
  const R = H.Host.R;
  check('the walk visited every slide and every step', H.DECK.slice(H.IX.join).every(x => seen[x.id + ':0'] && Array.from({ length: (x.cue || {}).steps || 0 }, (v, n) => seen[x.id + ':' + (n + 1)]).every(Boolean)), H.DECK.slice(H.IX.join).filter(x => !seen[x.id + ':0']).map(x => x.id));
  check('every check in the walk ran', Object.keys(AT).every(k => seen[k]), Object.keys(AT).filter(k => !seen[k]));
  check('the guess, the swipes and the quiz collected an answer from each person, and every team activity one from each team', counts.pond === 7 && counts.mind === 7 && counts.quiz === 7 && counts.tn === 2 && H.NOTE_ACTS.every(a => counts[a] === 3), counts);
  check('every team finished its Lab notes', R.notes.length === 3 && R.notes.every(n => R.done(n) === 7), R.notes.map(n => R.done(n)));
  check('no row is longer than the worker allows, and the session stays far under its row cap', (() => { let max = 0; env.DB._rows.forEach((v, k) => { if (k.startsWith('rl-workshop:' + code + '|')) max = Math.max(max, v.value.length); }); return max <= 4000 && rowsOf(code) < 150; })(), rowsOf(code));
  check('phones kept in step with the stage to the last slide', phones.every(p => p.window.Pax.scr === 'phone-rv-wrap'));
  check('a phone\'s foot shows its name and its team with its number', txt(phones[3], '#p-who') === 'Tomás · ' + R.teams[phones[3].window.Pax.team].name + ' (Team ' + (phones[3].window.Pax.team + 1) + ')', txt(phones[3], '#p-who'));
}

/* ================= 5. what people keep ================= */
{
  const p = phones[1], w = p.window, t = w.Pax.team;
  click(w, q(p, '#p-list'));
  const sheet = txt(p, '#p-sheet');
  check('the Lab notes button opens this team\'s notes at any point', q(p, '#p-drawer').classList.contains('open') && sheet.includes(H.Host.R.teams[t].name + ': Lab notes') && sheet.includes(H.Host.R.of('idea', t).v) && sheet.includes(H.Host.R.of('hmw', t).v), sheet);
  click(w, q(p, '#p-sheet [data-act=dl-mine]'));
  const mine = w.mineHtml();
  check('a participant downloads one page: their own team\'s notes in full, then the other teams\' questions and ideas', /^lab-notes-\d{4}-\d\d-\d\d\.html$/.test(w.clickedDownload) && mine.includes('Marcus') && mine.includes('noindex') && mine.includes('<h1>Leadership offsite</h1>') && mine.includes('The other teams') && H.Host.R.notes.every(n => mine.includes(n.hmw.replace(/’/g, '’'))) && !/<script/i.test(mine), w.clickedDownload);
  click(w, q(p, '#p-sheet [data-act=close-list]'));
  click(H, q(hostDom, '#b-menu')); click(H, q(hostDom, '#menu [data-act=dl-report]'));
  check('the facilitator downloads the report', /^lab-notes-leadership-offsite-\d{4}-\d\d-\d\d\.html$/.test(H.clickedDownload), H.clickedDownload);
  const rep = H.reportHtml(H.reportRoom());
  check('the report names the session, then every team with its people and its seven answers, then the swipes, the quiz and the pond', rep.includes('<h1>Leadership offsite</h1>') && rep.includes('7 people in 3 teams') && H.Host.R.teams.every(tm => rep.includes('<h2>' + tm.name + '</h2>')) && NAMES.every(n => rep.includes(n)) && EYE.concat(IDEA, PEAK, MOV[0], CHG[0]).filter(x => x !== EYE[1]).every(x => rep.includes(x.replace(/\$/g, '$'))) && rep.includes('<h2>AI did it. Do you mind?</h2>') && rep.includes('43% minded') && rep.includes('What should the team at Tesla do first?') && rep.includes('The pond') && rep.includes('noindex') && !/<script/i.test(rep), rep.slice(0, 300));
  click(H, q(hostDom, '#b-menu')); click(H, q(hostDom, '#menu [data-act=dl-data]'));
  const csv = H.csvOf(H.reportRoom());
  check('and every answer as a data file, with kinds spelled out and nothing a spreadsheet would run as a formula', /^lab-notes-leadership-offsite-\d{4}-\d\d-\d\d\.csv$/.test(H.clickedDownload) && csv.split('\n')[0] === 'activity,team,name,field,answer' && csv.split('\n').length >= 30 && !/ \| (,|$|\n)/.test(csv) && /eye,[^\n]*,k,A report/.test(csv) && /peak,[^\n]*,m,A better ending/.test(csv) && /peak,[^\n]*,m,A pothole filled/.test(csv) && /quiz,[^\n]*,c,Continue to invest/.test(csv) && /mind,[^\n]*,m,AI wrote the performance review you gave someone\. \| AI wrote your performance review\./.test(csv) && /mov,[^\n]*,p,Drop the twelve-page report \| /.test(csv) && H.csvOf(H.digest({ pub: { tf: { n: 1 } }, r: { a: { n: 'A', t: 0, ts: 1 } }, a: { idea: { a: { v: '=SUM(A1)', ts: 1 } } } })).includes(",'=SUM(A1)"), [H.clickedDownload, csv.split('\n').length, csv.slice(0, 300)]);
}

/* ================= 6. the clock, the keys, late arrivals, reloads ================= */
{
  const at = H.IX['q1-work'];
  H.jump(at); await until(() => inStep(at, 0), 3000);
  check('going back to an activity starts with the talk again: phones dark, the clock running from the slide\'s own time', phones.every(p => p.window.Pax.scr === 'phone-eye-talk') && H.Host.run && /^(4:00|3:5\d)$/.test(s1('.lv-clock').textContent) && s1('.band .clk').textContent === s1('.lv-clock').textContent && !q(hostDom, '#b-clock').classList.contains('hide') && /^(4:00|3:5\d)$/.test(txt(phones[0], '#p-time')), [s1('.lv-clock').textContent, s1('.band .clk').textContent, txt(phones[0], '#p-time')]);
  key(H, 'ArrowRight'); await until(() => inStep(at, 1), 3000); await settle();
  const p = ph(1), w = p.window, m = mate(1);
  check('when its devices open again, a team sees what it sent, with a way to change it', w.Pax.scr === 'phone-eye' && /That’s your team’s eye-roller/.test(txt(p)) && !!q(p, '#p-main [data-act=change]') && H.Host.run, txt(p));
  click(w, q(p, '#p-main [data-act=change]')); type(w, q(p, '#p-main textarea'), 'A changed line, typed and not sent');
  check('the bar shows how far through the deck it is, and names each part', Math.abs(parseFloat(q(hostDom, '#b-prog').style.width) - (H.Host.i + 1) / H.DECK.length * 100) < .01 && H.partOf(H.IX['open-div']) === 'The opener' && H.partOf(0) === 'Welcome' && H.partOf(H.IX.process) === 'How it works' && H.partOf(H.IX['q2-work']) === 'Question 2' && H.partOf(H.IX['draw-work']) === 'Draw it' && H.partOf(H.IX['close-next']) === 'The close', [q(hostDom, '#b-prog').style.width, H.partOf(H.IX['open-div']), H.partOf(H.IX['q2-work'])]);
  click(H, q(hostDom, '#b-pause')); const l2 = H.Host.left; await sleep(100);
  check('the clock pauses and starts from the bar', !H.Host.run && H.Host.left === l2 && q(hostDom, '#b-pause').textContent === 'Resume'); click(H, q(hostDom, '#b-pause'));
  click(H, q(hostDom, '#b-more')); check('a minute more', H.Host.left > l2 + 50000); click(H, q(hostDom, '#b-less'));
  H.Host.left = 80; await until(() => txt(p, '#p-time') === 'Time' && s1('.lv-clock').textContent === 'Time', 3000);
  check('at zero the clock says Time, on the slide, in the band and on every device, and nothing locks: the phone can still type and send', txt(p, '#p-time') === 'Time' && s1('.lv-clock').textContent === 'Time' && s1('.band .clk').textContent === 'Time' && q(p, '#p-main textarea').value === 'A changed line, typed and not sent' && !q(p, '#p-main .go').disabled && H.Host.step === 1, [txt(p, '#p-time'), s1('.band .clk').textContent]);
  /* one typist for a team: this person asked to change the answer, so they hold the keys */
  await until(() => m.window.Pax.scr === 'phone-eye-watch' && q(m, '#p-main textarea') && q(m, '#p-main textarea').value === 'A changed line, typed and not sent', 3000);
  check('a teammate sees who is typing, a way to take over, and the typist\'s words, to read and not to touch', m.window.Pax.scr === 'phone-eye-watch' && txt(m, '[data-id=hold-watch] b') === w.Pax.name + ' is typing!' && q(m, '[data-act=take-over]').textContent === 'Take over' && q(m, '#p-main textarea').readOnly && q(m, '#p-main .hold-box').hasAttribute('inert') && !q(m, '#p-main [data-act=ill-type]'), txt(m));
  click(m.window, q(m, '[data-act=take-over]'));
  await until(() => m.window.Pax.scr === 'phone-eye' && w.Pax.scr === 'phone-eye-watch', 3000);
  check('Take over hands the keys across with the words typed so far, and the first typist now watches', m.window.Pax.scr === 'phone-eye' && q(m, '#p-main textarea').value === 'A changed line, typed and not sent' && !q(m, '#p-main textarea').readOnly && w.Pax.scr === 'phone-eye-watch' && txt(p, '[data-id=hold-watch] b') === m.window.Pax.name + ' is typing!', [m.window.Pax.scr, w.Pax.scr]);
  type(m.window, q(m, '#p-main textarea'), 'A teammate sent this'); click(m.window, q(m, '#p-main .go'));
  await until(() => H.Host.R.of('eye', 1).v === 'A teammate sent this' && txt(p).includes('A teammate sent this'), 3000);
  check('what the new typist sends is the team\'s answer on every device on the team, and the keys are free again', H.Host.R.of('eye', 1).who === m.window.Pax.name && txt(p).includes('A teammate sent this') && txt(p).includes(m.window.Pax.name + ' typed it.') && w.Pax.scr === 'phone-eye' && H.Host.R.count('eye') === 3, [txt(p), w.Pax.scr]);

  /* someone arrives late, by the same link. Teams here were mixed at random, so the facilitator's page places them. */
  const sizes0 = H.Host.R.teams.map(t => t.m.length), small = sizes0.indexOf(Math.min.apply(null, sizes0)), at0 = pub('tf').at;
  const late = load(joinUrl); await until(() => late.window.Pax.started, 3000); fast(late); late.window.eval(DRIVER);
  await drive(late, 7, { name: 'Zoe' });
  check('a late arrival gives a name and is told a team is coming, with nothing to pick', late.window.Pax.scr === 'phone-team-wait' && /Your team is coming\./.test(txt(late)) && /placed on one in a moment/.test(txt(late)) && !q(late, '#p-main .num'), [late.window.Pax.scr, txt(late)]);
  await until(() => late.window.Pax.team === small && /That’s your team’s eye-roller/.test(txt(late)) && H.Host.R.n === 8, 4000);
  check('the facilitator\'s page puts them on the smallest team, and they land in the open activity with that team\'s answer in front of them', late.window.Pax.team === small && txt(late).includes(H.Host.R.of('eye', small).v) && H.Host.R.n === 8 && H.Host.R.loose.length === 0 && H.Host.R.teams[small].m.includes(late.window.Pax.me) && H.Host.R.teams[small].m.length === sizes0[small] + 1 && pub('tf').at === at0 + 1 && pub('tf').n === 3 && H.Host.R.outOf('eye') === 3, [late.window.Pax.team, small, sizes0, txt(late)]);
  check('nobody else moved', phones.every(p => row(code, 'r/' + p.window.Pax.me).t === p.window.Pax.team) && H.Host.R.teams.map(t => t.m.length).reduce((x, y) => x + y, 0) === 8);
  phones.push(late);

  /* a phone that reloads comes back as the same person, on the same team, on the same screen */
  const url = phones[0].window.location.href, me = phones[0].window.Pax.me, tm = phones[0].window.Pax.team;
  phones[0].window.clearInterval(phones[0].window.Pax.pollT); phones[0].window.clearInterval(phones[0].window.Pax.tickT);
  const back = load(url); await until(() => back.window.Pax.started && back.window.Pax.team === tm, 3000); fast(back); back.window.eval(DRIVER);
  await until(() => /That’s your team’s eye-roller/.test(txt(back)), 3000);
  check('a phone that reloads is the same person on the same team, with no second row', back.window.Pax.me === me && back.window.Pax.name === 'Priya' && back.window.Pax.team === tm && rowsWith(code, 'r/') === 8 && /That’s your team’s eye-roller/.test(txt(back)), [back.window.Pax.me, me, rowsWith(code, 'r/')]);
  phones[0] = back;

  /* the facilitator's tab reloads */
  const hurl = H.location.href, spot = [H.Host.i, H.Host.step].join();
  const h2 = load(hurl); await until(() => h2.window.Host.on && h2.window.Host.el && h2.window.Host.R && h2.window.Host.R.n === 8, 4000);
  check('the facilitator\'s link opened again comes back to the same slide and step, with everyone still in', [h2.window.Host.i, h2.window.Host.step].join() === spot && h2.window.Host.R.count('eye') === 3 && h2.window.DECK[h2.window.Host.i].id === 'q1-work', [[h2.window.Host.i, h2.window.Host.step].join(), spot]);
  h2.window.clearInterval(h2.window.Host.pollT); h2.window.clearInterval(h2.window.Host.tickT); h2.window.eval('Host.lead = false');

  /* an activity that builds on an earlier answer shows it, even to a team that changed it */
  const a2 = H.IX['q2-work']; H.jump(a2); await until(() => inStep(a2, 0), 3000); key(H, 'ArrowRight'); await until(() => inStep(a2, 1), 3000); await settle();
  const mm = mate(1); click(mm.window, q(mm, '#p-main [data-act=change]')); await until(() => q(mm, '#p-main .from'), 2000);
  check('“Why does this exist?” shows the team the eye-roller it named, as it stands now, and brings back the lines it typed', txt(mm, '#p-main .from').includes('A teammate sent this') && mm.window.document.querySelectorAll('#p-main .rungs input').length === 4 && q(mm, '#p-main .rungs input').value === WHY[1][0] && Array.from(mm.window.document.querySelectorAll('#p-main .rungs > *')).filter(e => !e.classList.contains('hide')).length === 4, txt(mm, '#p-main .from'));
  H.jump(H.DECK.length - 1); await until(() => inStep(H.DECK.length - 1, 0), 3000);
}

/* ================= 7. the other two ways to form teams ================= */
async function liveWith(cfg) {
  const d = load(HOSTED + '#setup=' + encodeURIComponent(JSON.stringify(cfg))), w = d.window; w.eval('App.anim=false');
  click(w, q(d, '[data-act=start-live]')); await until(() => w.Host.on && w.Host.el, 3000); fast(d);
  w.jump(w.IX.join); await sleep(40); return d;
}
async function joinAll(d, names) {
  const out = [];
  for (let k = 0; k < names.length; k++) { const p = load(d.window.joinLink()); await until(() => p.window.Pax.started, 3000); fast(p); p.window.eval(DRIVER); await drive(p, k, { name: names[k] }); out.push(p); }
  await until(() => d.window.Host.R && d.window.Host.R.n === names.length, 3000); return out;
}
{
  /* four people and the default team size of four: the mix that used to make one team */
  const d = await liveWith({ name: 'Four of us', form: 'mix', size: 4 }), w = d.window, C = w.Net.code;
  /* the facilitator's page stops reading, as if its last read was just before these four joined */
  w.clearInterval(w.Host.pollT);
  const ps = await (async () => { const out = []; for (let k = 0; k < 4; k++) { const p = load(w.joinLink()); await until(() => p.window.Pax.started, 3000); fast(p); p.window.eval(DRIVER); await drive(p, k, { name: ['Ana', 'Ben', 'Chi', 'Dee'][k] }); out.push(p); } return out; })();
  await until(() => rowsWith(C, 'r/') === 4, 3000);
  w.jump(w.IX['find-team']); await sleep(40);
  check('the stage has not yet seen the four people who just joined', (w.Host.R ? w.Host.R.n : 0) < 4 && !row(C, 'pub/tf'));
  w.next(); await until(() => row(C, 'pub/tf') && w.Host.step === 1, 3000);
  const R1 = w.Host.R;
  check('the press that mixes the teams reads the list of people first, so all four are dealt in', R1.n === 4 && R1.loose.length === 0 && row(C, 'pub/tf').mix === 1, [R1.n, R1.loose]);
  check('four people make two teams of two, even with teams of about four chosen in set up', row(C, 'pub/tf').n === 2 && R1.teams.map(t => t.m.length).join() === '2,2' && w.teamSize() === 4, R1.teams.map(t => t.m.length));
  w.Host.pollT = w.setInterval(w.hostPoll, 40);
  await until(() => ps.every(p => p.window.Pax.team >= 0 && p.window.Pax.scr === 'phone-team'), 3000);
  check('every device shows its team of two', ps.every(p => /You’re on Team [12]\./.test(txt(p)) && /With [A-Z][a-z]+\./.test(txt(p))), ps.map(p => txt(p)));
  /* mixing again, from More */
  const before = ps.map(p => p.window.Pax.team).join(''), at1 = row(C, 'pub/tf').at;
  click(w, q(d, '#b-menu'));
  check('on the slide that makes the teams, More offers to mix them again', !!q(d, '#menu [data-act=remix]') && q(d, '#menu [data-act=remix]').textContent === 'Mix the teams again' && w.canRemix());
  let changed = false;
  for (let n = 0; n < 12 && !changed; n++) {
    if (!q(d, '#menu').classList.contains('on')) click(w, q(d, '#b-menu'));
    const at = row(C, 'pub/tf').at; click(w, q(d, '#menu [data-act=remix]')); await until(() => row(C, 'pub/tf').at > at, 2000);
    await until(() => ps.every(p => row(C, 'r/' + p.window.Pax.me).t === p.window.Pax.team && p.window.Pax.tfAt === row(C, 'pub/tf').at), 3000);
    changed = ps.map(p => p.window.Pax.team).join('') !== before;
  }
  check('mixing again deals everyone out afresh: still two teams of two, and every device follows', row(C, 'pub/tf').at > at1 && w.Host.R.teams.map(t => t.m.length).join() === '2,2' && w.Host.R.loose.length === 0 && ps.every(p => p.window.Pax.scr === 'phone-team') && /mixed again/.test(q(d, '#toast').textContent), [row(C, 'pub/tf'), ps.map(p => p.window.Pax.team)]);
  check('and over a few tries the teams do change', changed, before);
  /* a fifth person arrives while the facilitator's page is not reading: after a while their device offers the numbers */
  w.clearInterval(w.Host.pollT);
  const l5 = load(w.joinLink()); await until(() => l5.window.Pax.started, 3000); fast(l5); l5.window.eval('App.placeMs = 200'); l5.window.eval(DRIVER); await drive(l5, 4, { name: 'Eve' });
  check('a device waits to be placed', l5.window.Pax.scr === 'phone-team-wait' && /Your team is coming/.test(txt(l5)));
  await until(() => l5.window.Pax.scr === 'phone-team-pick', 3000);
  check('if the facilitator\'s page is not there to place it, the device offers the team numbers after a while', l5.window.Pax.scr === 'phone-team-pick' && l5.window.document.querySelectorAll('#p-main .num').length === 2 && /Pick your team\./.test(txt(l5)), [l5.window.Pax.scr, txt(l5)]);
  w.Host.pollT = w.setInterval(w.hostPoll, 40);
  await until(() => l5.window.Pax.team >= 0 && w.Host.R.n === 5, 4000);
  check('and when that page is back, it places them: two reads in a row must show them on no team first', l5.window.Pax.team >= 0 && w.Host.R.teams.map(t => t.m.length).sort().join() === '2,3' && w.Host.R.loose.length === 0, w.Host.R.teams.map(t => t.m.length));
  /* once a team has typed anything, the teams stay as they are */
  w.next(); await until(() => ps.every(p => /^phone-tn/.test(p.window.Pax.scr)), 3000);
  for (let k = 0; k < 4; k++) await drive(ps[k], k, { types: ps.findIndex(p => p.window.Pax.team === ps[k].window.Pax.team) === k });
  await until(() => w.Host.R.count('tn') === 2, 3000);
  w.jump(w.IX['find-team']); await sleep(40); click(w, q(d, '#b-menu'));
  check('once a team has a name, the teams can no longer be mixed again', !q(d, '#menu [data-act=remix]') && !w.canRemix() && w.Host.step === 0 && q(d, '#b-next').textContent === 'Next', q(d, '#b-next').textContent);
  click(w, q(d, '#b-menu'));
  w.clearInterval(w.Host.pollT); w.clearInterval(w.Host.tickT); ps.concat([l5]).forEach(p => { p.window.clearInterval(p.window.Pax.pollT); p.window.clearInterval(p.window.Pax.tickT); });
}
{
  /* a video call: the call's own breakout rooms are the teams */
  const d = await liveWith({ name: 'On a call', form: 'rooms', size: 2 }), w = d.window, C = w.Net.code;
  const ps = await joinAll(d, ['Ana', 'Ben', 'Chi', 'Dee', 'Eli']);
  w.next(); await sleep(40); await until(() => ps.every(p => p.window.Pax.scr === 'phone-team-wait'), 3000);
  const el = () => w.Host.el;
  check('breakout rooms: the slide tells the producer how many rooms to make, and phones wait', /Your breakout room is your team/.test(el().querySelector('h2').textContent) && /5 people are here\. Make 3 breakout rooms, so each has about 2\./.test(el().textContent) && q(d, '#b-next').textContent === 'Open the devices' && !row(C, 'pub/tf'), el().textContent.slice(0, 200));
  w.next(); await until(() => ps.every(p => p.window.Pax.scr === 'phone-team-pick'), 3000);
  for (let k = 0; k < 5; k++) await drive(ps[k], k, { team: [0, 0, 1, 2, 2][k] });
  await until(() => w.Host.R.loose.length === 0 && ps.every(p => p.window.Pax.scr === 'phone-team'), 3000);
  check('each person taps their room\'s number, and the room is their team', row(C, 'pub/tf').n === 3 && w.Host.R.teams.map(t => t.m.length).join() === '2,1,2' && ps.map(p => p.window.Pax.team).join() === '0,0,1,2,2' && /Room 1 is Team 1\./.test(txt(ps[0])), [w.Host.R.teams.map(t => t.m.length), txt(ps[0])]);
  w.next(); await until(() => ps.every(p => /^phone-tn/.test(p.window.Pax.scr)), 3000);
  for (let k = 0; k < 5; k++) await drive(ps[k], k, { types: ps.findIndex(p => p.window.Pax.team === ps[k].window.Pax.team) === k });
  await until(() => w.Host.R.count('tn') === 3, 3000);
  check('when every team has a name, Next moves straight on: there is nobody to give a late name to', w.Host.R.count('tn') === 3 && w.lateTeams().length === 0 && q(d, '#b-next').textContent === 'Next' && !row(C, 'pub/late'));
  /* half-typed work is sent when the stage moves on, if the team has sent nothing */
  const sh = w.IX['q1-work']; w.jump(sh); await sleep(30); w.next(); await until(() => ps.every(p => p.window.Pax.scr === 'phone-eye-free'), 3000);
  check('before anyone types, every device on a team offers “I’ll type!” over fields nobody can touch yet', ps.every(p => q(p, '[data-act=ill-type]') && q(p, '[data-act=ill-type]').textContent === 'I’ll type!' && q(p, '#p-main .hold-box').hasAttribute('inert') && q(p, '#p-main textarea').readOnly && !q(p, '[data-act=take-over]')), txt(ps[0]));
  click(ps[0].window, q(ps[0], '[data-act=ill-type]'));
  type(ps[0].window, q(ps[0], '#p-main textarea'), 'Typed, and the facilitator moved on'); w.next();
  await until(() => (row(C, 'a/eye/' + ps[0].window.Pax.me) || {}).v === 'Typed, and the facilitator moved on', 3000);
  check('moving on sends what a phone had typed when its team had sent nothing, as “something else” if no kind was chosen', (row(C, 'a/eye/' + ps[0].window.Pax.me) || {}).k === w.KINDS.length - 1 && (await until(() => w.Host.el.querySelectorAll('.wall .wcard').length === 1, 2500)), row(C, 'a/eye/' + ps[0].window.Pax.me));
  /* a team that skipped a step still gets the next one */
  const a3 = w.IX['q3-work']; w.jump(a3); await sleep(30); w.next(); await until(() => ps.every(p => p.window.Pax.scr === 'phone-hmw-free'), 3000);
  click(ps[2].window, q(ps[2], '[data-act=ill-type]')); await until(() => ps[2].window.Pax.scr === 'phone-hmw', 2000);
  check('a team that sent no purpose can still write its question: the value field is simply empty', q(ps[2], '#p-main textarea').value === '' && q(ps[2], '#p-main .built').textContent === 'How else might we… for…?' && q(ps[2], '#p-main .go').disabled, txt(ps[2]));
  w.clearInterval(w.Host.pollT); w.clearInterval(w.Host.tickT); ps.forEach(p => { p.window.clearInterval(p.window.Pax.pollT); p.window.clearInterval(p.window.Pax.tickT); });
}
{
  /* one room, and people already know their teams */
  const d = await liveWith({ name: 'Known teams', form: 'pick', teams: 5 }), w = d.window, C = w.Net.code;
  const ps = await joinAll(d, ['Ana', 'Ben', 'Chi']);
  w.next(); await until(() => ps.every(p => p.window.Pax.scr === 'phone-team-pick'), 3000);
  check('teams people already know: the team slide opens the numbers at once, with no extra press', row(C, 'pub/tf').n === 5 && w.Host.step === 0 && q(d, '#b-next').textContent === 'Next' && ps.every(p => /Which team are you on\?/.test(txt(p)) && p.window.document.querySelectorAll('#p-main .num').length === 5), [row(C, 'pub/tf'), w.Host.step]);
  for (let k = 0; k < 3; k++) await drive(ps[k], k, { team: [4, 4, 1][k] });
  await until(() => w.Host.R.loose.length === 0, 3000);
  check('each person taps their team, and a team nobody is on takes no part', w.Host.R.teams.map(t => t.m.length).join() === '0,1,0,0,2' && /You’re on Team 5\./.test(txt(ps[0])) && w.Host.R.live.length === 2 && w.Host.R.outOf('eye') === 2 && w.Host.R.notes.length === 2);
  w.clearInterval(w.Host.pollT); w.clearInterval(w.Host.tickT); ps.forEach(p => { p.window.clearInterval(p.window.Pax.pollT); p.window.clearInterval(p.window.Pax.tickT); });
}

/* ================= 8. ending ================= */
{
  const before = rowsOf(code);
  click(H, q(hostDom, '#b-menu')); click(H, q(hostDom, '#menu [data-act=end]'));
  check('End waits behind Undo', q(hostDom, '#toast').classList.contains('on') && !!q(hostDom, '#toast [data-act=undo]') && rowsOf(code) === before);
  click(H, q(hostDom, '#toast [data-act=undo]')); await sleep(350);
  check('Undo keeps the session', rowsOf(code) === before && !H.Host.ended);
  click(H, q(hostDom, '#b-menu')); click(H, q(hostDom, '#menu [data-act=end]')); await until(() => H.Host.ended, 2000);
  check('ending deletes every row of the session from the worker, and what the tab remembered', rowsOf(code) === 0 && H.Host.ended && H.fbScreen() === 'host-ended' && H.sessionStorage.getItem('rlw-snap') === null);
  check('the facilitator can still download the report and the data', !!q(hostDom, '#joinovl [data-act=dl-report]') && H.reportHtml(H.reportRoom()).includes('Leadership offsite') && H.reportHtml(H.reportRoom()).includes(IDEA[0]) && H.csvOf(H.reportRoom()).split('\n').length >= 30, H.csvOf(H.reportRoom()).split('\n').length);
  await until(() => phones.every(p => p.window.Pax.ended), 3000);
  check('every phone says the session has ended and keeps its Lab notes to download', phones.every(p => p.window.Pax.scr === 'phone-ended' && /That’s the session/.test(txt(p)) && !!q(p, '#p-main [data-act=dl-mine]')) && phones[1].window.mineHtml().includes('How else might we'), txt(phones[1]));
  const gone = load(joinUrl); await until(() => q(gone, '#gate'), 2500);
  check('a link to an ended session says it has ended', q(gone, '#gate').getAttribute('data-kind') === 'gone');
}

/* ================= 9. the test drive, and rooms from six people to a hundred ================= */
{
  const d = load(HOSTED + '#drive=' + encodeURIComponent(JSON.stringify({ form: 'mix', size: 4 })), { live: false }), w = d.window;
  await until(() => w.Host.on && w.Host.el, 2000); fast(d); w.eval(DRIVER);
  check('a test drive opens the deck with a bar that says so', w.Net.sim && q(d, '#drv').classList.contains('on') && /Test drive/.test(q(d, '#drv').textContent));
  key(w, 'j'); check('Join info in a test drive says where the code will be, with nothing to copy', q(d, '#joinovl').classList.contains('on') && !!q(d, '#joinovl .qrbig.none') && !q(d, '#joinovl .lnk')); key(w, 'Escape');
  w.jump(w.IX.join); await until(() => w.Host.R && w.Host.R.n === 14, 3000);
  check('practice people join on the join slide', w.Host.R.n === 14 && w.document.querySelectorAll('.stg .rise[data-k=join]').length === 14 && w.Host.R.N === 0);
  key(w, 'ArrowRight'); await sleep(30); key(w, 'ArrowRight'); await until(() => w.Host.R.N === 4 && w.Host.R.loose.length === 0, 3000);
  check('and the facilitator mixes them into teams of about four', w.Host.R.N === 4 && w.Host.R.teams.map(t => t.m.length).sort().join() === '3,3,4,4');
  const sh = w.IX['q1-work']; w.jump(sh); await sleep(60);
  check('practice people wait while teams talk', w.Host.R.count('eye') === 0 && w.Host.step === 0);
  key(w, 'ArrowRight'); await until(() => w.Host.R.count('eye') === 4, 3000);
  check('and one on each team answers once the devices open', w.Host.R.count('eye') === 4 && Object.keys(w.Host.S.a.eye).length === 4);
  check('practice teams never repeat one another, and each follows one thread from its eye-roller to its three changes', w.NOTE_ACTS.every(a => { const v = w.Bots.list.map(b => JSON.stringify(w.Bots.answer(a, b, w.Host.R))).filter(x => x !== 'null'); return v.length === 4 && new Set(v).size === 4; }) && w.Bots.LAB.length === 8 && w.Bots.LAB.every(x => x.eye && x.why.length >= 1 && x.why.length <= 4 && x.val && x.ppl && x.idea && x.peak && x.chg.length === 3 && x.mov.length === 3 && [0, 1, 2].includes(x.spot) && [x.eye, x.val, x.ppl].concat(x.why, x.chg, x.mov).every(y => y.length <= w.LIM.card) && x.idea.length <= w.LIM.idea && x.peak.length <= w.LIM.idea), w.Bots.LAB.length);
  click(w, q(d, '#drv-pax')); await until(() => w.Pax.on && w.Pax.scr === 'phone-team-wait', 2000);
  check('the switch shows one participant\'s view beside the stage: someone who has just arrived and waits to be placed', q(d, '#phov').classList.contains('on') && w.fbScreen() === 'phone-team-wait' && !q(d, '#phov .num') && /Your team is coming/.test(q(d, '#phov #p-main').textContent));
  w.clearInterval(w.Pax.pollT); w.Pax.pollT = w.setInterval(w.paxPoll, 25); w.clearInterval(w.Pax.tickT); w.Pax.tickT = w.setInterval(w.paxTick, 25);
  await until(() => w.Pax.team >= 0 && w.Pax.scr === 'phone-eye' && /That’s your team’s eye-roller/.test(q(d, '#phov #p-main').textContent), 4000);
  const myT = w.Pax.team;
  check('they are put on one of the two smaller teams and see its answer, which they can change', (myT === 2 || myT === 3) && w.Host.R.teams[myT].m.length === 4 && /typed it\. Anyone on your team can change it\./.test(q(d, '#phov #p-main').textContent), [myT, q(d, '#phov #p-main').textContent]);
  click(w, q(d, '#phov [data-act=change]')); type(w, q(d, '#phov textarea'), 'Sam changed the team’s line'); click(w, q(d, '#phov .go'));
  await until(() => w.Host.R.items.eye.some(x => x.v === 'Sam changed the team’s line' && x.who === 'Sam'), 2500);
  check('what that participant sends lands in the same practice room as the team\'s answer', w.Host.R.of('eye', myT).v === 'Sam changed the team’s line' && w.Host.R.count('eye') === 4);
  key(w, 'ArrowRight'); await until(() => w.Pax.scr === 'phone-eye-after', 3000);
  check('and it follows the stage', w.Pax.scr === 'phone-eye-after' && w.document.querySelectorAll('.stg .wall .wcard').length === 4);
  click(w, q(d, '#drv-fac'));
  check('back to the facilitator\'s view', !q(d, '#phov').classList.contains('on') && w.fbScreen() === 'stage-q1-work-reveal');
  w.jump(w.DECK.length - 1); await sleep(60);
  w.eval('Bots.seed(DECK.length - 1, Host.pub.cfg, true)'); w.hostPoll(); await sleep(60);
  check('a whole practice room finishes every team\'s Lab notes', w.Host.R.notes.length === 4 && w.Host.R.notes.every(n => w.Host.R.done(n) === 7) && w.Host.R.mind.n === 14 && w.Host.R.quiz.n === 14 && w.Bots.LAB.some(x => x.spot === 2), w.Host.R.notes.map(n => w.Host.R.done(n)));
  click(w, q(d, '#b-menu')); click(w, q(d, '#menu [data-act=end]')); await until(() => w.Host.ended, 2000);
  check('a test drive ends without a network', w.Host.ended && /test drive/.test(q(d, '#joinovl').textContent));
  /* the same activities in a room of six, of thirty and of a hundred */
  const t = w.EPKit.tool;
  for (const [n, teams, cols, tall] of [[4, 2, '2', 400], [6, 2, '2', 400], [30, 8, '4', 296], [100, 20, '5', 152]]) {
    w.Bots.n = n; const ok = t.restore({ screen: 'stage-q1-work-reveal' }), R = w.Host.R, wall = w.Host.el.querySelector('.wall');
    check('a room of ' + n + ': ' + teams + ' teams, one note for each, on a wall that shows them all at once with no scrolling', ok && R.n === n && R.live.length === teams && R.teams.every(x => x.m.length >= 2 && x.m.length <= 5) && wall.querySelectorAll('.wcard').length === teams && wall.style.getPropertyValue('--cols') === cols && wall.style.getPropertyValue('--h') === tall + 'px' && wall.classList.contains('w-two') === (teams === 2) && !wall.classList.contains('w-scroll') && Math.ceil(teams / +cols) * (tall + parseInt(wall.style.getPropertyValue('--gap'), 10)) <= 668 + parseInt(wall.style.getPropertyValue('--gap'), 10), [R.n, R.live.length, wall.getAttribute('style'), R.teams.map(x => x.m.length)]);
    t.restore({ screen: 'stage-share-work-reveal' });
    { const sw = w.Host.el.querySelector('.wall'), c = +sw.style.getPropertyValue('--cols'), hh = parseInt(sw.style.getPropertyValue('--h'), 10), g = parseInt(sw.style.getPropertyValue('--gap'), 10);
      check('a room of ' + n + ': every team\'s three changes fit on one wall', sw.querySelectorAll('.wcard').length === teams && sw.classList.contains('w-list') && sw.querySelectorAll('.wcard ol li').length === teams * 3 && Math.ceil(teams / c) * (hh + g) - g <= 668, sw.getAttribute('style')); }
    t.restore({ screen: 'stage-find-team-reveal' });
    check('a room of ' + n + ': the team slide shows every team', w.Host.el.querySelectorAll('.tcell').length === teams);
    t.restore({ screen: 'stage-mind-split' });
    check('a room of ' + n + ': everyone\'s swipes are in the split, and the quiz counts everyone', w.Host.R.mind.n === n && w.Host.el.querySelectorAll('.dv-r .dv-n.win').length >= 6 && t.restore({ screen: 'stage-tesla-quiz-reveal' }) && w.Host.R.quiz.n === n && w.Host.R.quiz.pct.reduce((x, y) => x + y, 0) >= 99 && w.Host.el.querySelectorAll('.opts li.top').length === 1, [w.Host.R.mind.n, w.Host.R.quiz]);
    t.restore({ screen: 'stage-close-page' });
    check('a room of ' + n + ': every team has finished Lab notes at the close, and they fit in the rows a device fetches', w.Host.R.notes.length === teams && w.Host.R.notes.every(x => w.Host.R.done(x) === 7) && Object.keys(w.blobRows('xfin', w.finalList(w.Host.R), 0)).length <= 14, Object.keys(w.blobRows('xfin', w.finalList(w.Host.R), 0)).length);
  }
  w.Bots.n = 14;
  check('nothing in a test drive touches the network', fetchesInDrive === 0, fetchesInDrive);
}

/* ================= 9b. the notes window: the only place the notes show ================= */
{
  const bus = {};
  class FakeBC { constructor(n) { this.n = n; this.onmessage = null; (bus[n] = bus[n] || []).push(this); } postMessage(m) { const data = JSON.parse(JSON.stringify(m)); bus[this.n].forEach(o => { if (o !== this) setTimeout(() => { if (o.onmessage) o.onmessage({ data }); }, 0); }); } close() {} }
  const before = win => { win.BroadcastChannel = FakeBC; };
  const d = load(HOSTED + '#drive=' + encodeURIComponent(JSON.stringify({ form: 'mix', size: 4 })), { live: false, before }), w = d.window;
  await until(() => w.Host.on && w.Host.el, 2000); fast(d);
  const nd = load(HOSTED + '#drive&r=notes', { live: false, before }), nw = nd.window, body = () => nw.document.body.textContent;
  await until(() => /1 of 45/.test(body()), 2000);
  const plain = s => { const e = nw.document.createElement('div'); e.innerHTML = s; return e.textContent; };
  check('the notes window opens on the slide the deck is on, with the script, Back and Next', nw.App.role === 'notes' && /1 of 45 · Welcome/.test(body()) && body().includes(plain([].concat(w.DECK[0].say)[0])) && !!q(nd, '[data-act=n-back]') && !!q(nd, '[data-act=n-next]') && !w.Host.el.textContent.includes(plain([].concat(w.DECK[0].say)[0])), body().slice(0, 160));
  click(nw, q(nd, '[data-act=n-next]')); await until(() => w.Host.i === 1 && /2 of 45/.test(body()), 2000);
  check('Next in the notes window moves the deck, and the notes follow', w.Host.i === 1 && /2 of 45/.test(body()));
  /* live words: what the script leaves a gap for, filled in and marked as soon as it is known */
  const marks = () => Array.from(nw.document.querySelectorAll('#n-body mark.lv')).map(m => (m.classList.contains('wait') ? '?' : '') + m.textContent);
  w.jump(w.IX.join); await until(() => w.Host.R && w.Host.R.n === 14, 3000);
  w.jump(w.IX['find-team']); await until(() => marks().includes('14 people are in'), 2000);
  check('before the mix, the notes say how many are in and what the mix will make, each marked', marks().join('|') === '14 people are in|4 teams of 3 or 4' && /Today you work in teams\. 14 people are in\./.test(body()) && /mix you into 4 teams of 3 or 4\./.test(body()), marks());
  w.next(); await until(() => w.Host.R.N === 4 && marks().includes('14 of 14 on a team'), 3000);
  check('after it, they say how many teams there are and how many people are on one', marks().join('|') === '14 people are in|4 teams|14 of 14 on a team', marks());
  w.jump(w.IX['pond-reveal']); await until(() => /of 45 · The opener/.test(body()) && marks().length === 2, 2000);
  check('a gap nobody can fill yet shows as a dashed blank with the gap\'s own words', marks().join('|') === '?Team name|?their guess' && nw.document.querySelectorAll('#n-body mark.lv.wait').length === 2 && !/\[Team name\]/.test(body()), marks());
  w.eval('Bots.seed(IX["pond-reveal"], Host.pub.cfg, true)'); w.hostPoll(); await until(() => marks().length === 2 && marks()[0].charAt(0) !== '?', 3000);
  check('once the guesses are in, the script names the closest team and its guess, marked so they stand out', marks()[0] === w.Host.R.teams[w.Host.R.win.pond.t].name && /^[A-Z][a-z]+ \d+$/.test(marks()[1]) && body().includes(marks()[0] + ' had the closest call, with an average guess of ' + marks()[1] + '.') && !nw.document.querySelector('#n-body mark.lv.wait'), marks());
  w.eval('Bots.seed(IX["mind-split"], Host.pub.cfg, true)'); w.hostPoll(); w.jump(w.IX['mind-split']); await until(() => marks().length === 2 && /minded/.test(marks()[1]), 3000);
  check('on “Where we split” the script names the card nearest an even split and how it split', marks()[0] === '“' + w.CARDS[w.Host.R.mind.near].replace(/\.$/, '') + '”' && marks()[1] === w.Host.R.mind.pct[w.Host.R.mind.near] + '% minded and ' + (100 - w.Host.R.mind.pct[w.Host.R.mind.near]) + '% were fine with it', marks());
  w.eval('Bots.seed(IX["tesla-quiz"], Host.pub.cfg, true)'); w.hostPoll(); w.jump(w.IX['tesla-quiz']); w.next(); await until(() => marks().length === 3, 3000);
  check('on the quiz it names the answer most people chose, its share, and how many are in', marks()[0] === '“' + w.QUIZ[w.Host.R.quiz.top] + '”' && marks()[1] === w.Host.R.quiz.pct[w.Host.R.quiz.top] + '% of us' && marks()[2] === '14 of 14 people', marks());
  w.jump(w.IX['close-next']); await until(() => /of 45 · The close/.test(body()), 2000);
  check('“What happens next” reads out the line from set up, or the line the slide falls back to, and leaves a blank for one that was not given', marks().join('|') === 'Your Lab notes are yours. Download a copy from your device before you go.|?when people hear back', marks());
  check('the page that draws the stage never shows these marks: they are for the notes window alone', !w.document.querySelector('.stg mark') && /mark\.lv\{[^}]*background:#FFCC00/.test(html) && w.LIVE_GAPS.length === 13 && w.DECK.every(x => (sayOf(x) + facOf(x)).split('[').slice(1).every(g => w.LIVE_GAPS.includes('[' + g.split(']')[0] + ']'))), w.DECK.map(x => (sayOf(x) + facOf(x)).match(/\[[^\]]+\]/g)).filter(Boolean));
  w.jump(w.IX['q1-work']); await until(() => /of 45 · Question 1/.test(body()), 2000);
  check('on an activity, the notes carry the script and a line for the facilitator with the time', !/In so far/.test(body()) && /Time: about six minutes\./.test(body()) && [].concat(w.DECK[w.IX['q1-work']].say).every(x => body().includes(plain(x))) && /Next: /.test(body()), body().slice(0, 200));
  w.next(); await until(() => /In so far: \d of 4 teams/.test(body()), 3000);
  check('once the devices are open, the notes count the answers as they come in', /In so far: \d of 4 teams/.test(body()) && nw.document.querySelector('#n-body .fn.in mark.lv') !== null && !/scroll/.test(body()), body().slice(-260));
  check('the notes copied from the old self-directed deck are gone: no step numbers out of six, and no “Judge it”', (t => !/step \d of 6/i.test(t) && !/\bJudge it\b/.test(t))(w.DECK.map(x => sayOf(x) + facOf(x) + x.h).join(' ')));
  w.clearInterval(w.Host.pollT); w.clearInterval(w.Host.tickT);
}

/* ================= 10. the feedback hook, and the page's own rules ================= */
{
  const d = load(HOSTED + '?feedback=K7QX2M'), w = d.window, t = w.EPKit.tool;
  const secs = t.sections(), all = secs.reduce((a, s) => a.concat(s.screens), []);
  check('the hook names the tool and lists every screen once', t.id === 'reimagination-lab-workshop' && new Set(all).size === all.length && all.length >= 90 && secs[0].name === 'Set up' && secs.some(s => s.name === 'On a device'), all.length);
  check('every slide, every step of a slide and every phone screen of an activity has a screen', w.DECK.every(x => { const c = x.cue || {}, cap = c.tk ? 1 : 0; return all.includes('stage-' + x.id) && (!c.tk || all.includes('stage-' + x.id + '-open')) && (!((c.steps || 0) > cap) || all.includes('stage-' + x.id + '-reveal')) && (!c.a || c.a === 'join' || c.a === 'team' || (all.includes('phone-' + c.a) && (!c.tk || all.includes('phone-' + c.a + '-talk')))); }) && ['phone-team-wait', 'phone-team-pick', 'phone-team', 'phone-talk', 'phone-rv-list', 'phone-rv-wrap', 'phone-rv-pond'].every(s => all.includes(s)));
  let ok = true; const bad = [];
  for (const sc of all) { let r = false; try { r = t.restore({ screen: sc, settings: {} }); } catch (e) { bad.push(sc + ' threw ' + e.message); ok = false; continue; } if (r !== true || t.screen() !== sc) { ok = false; bad.push(sc + ' -> ' + t.screen()); } }
  check('every screen rebuilds with made-up content, and names itself', ok, bad.slice(0, 8));
  t.restore({ screen: 'phone-why', settings: {} });
  check('a device is light while its team works and carries its place in the session', /\bday\b/.test(q(d, '#p-ph').className) && w.document.querySelectorAll('#p-dots circle').length === 9 && /Question 2/.test(q(d, '#p-ph').textContent), [q(d, '#p-ph').className, w.document.querySelectorAll('#p-dots circle').length]);
  { const ins = w.document.querySelectorAll('#p-main .rungs input'), vis = () => Array.from(w.document.querySelectorAll('#p-main .rungs > *')).filter(e => !e.classList.contains('hide')).length; const v0 = vis();
    type(w, ins[0], 'share updates'); const v1 = vis(); type(w, ins[1], 'keep projects moving'); const v2 = vis(); type(w, ins[0], ''); const v3 = vis();
    check('“in order to” offers one line at a time: the next appears when the one before is filled, up to four', v0 === 1 && v1 === 2 && v2 === 3 && v3 === 1 && ins.length === 4 && q(d, '#p-main .go').disabled, [v0, v1, v2, v3]); }
  t.restore({ screen: 'phone-hmw', settings: {} });
  { const a = q(d, '#p-main textarea'), i = q(d, '#p-main input'); type(w, a, 'Cut the noise.'); const half = q(d, '#p-main .built').textContent, off = q(d, '#p-main .go').disabled; type(w, i, 'our team');
    check('the question reads back as it is typed, and needs both parts before it can be sent', half === 'How else might we cut the noise?' && off && q(d, '#p-main .built').textContent === 'How else might we cut the noise for our team?' && !q(d, '#p-main .go').disabled, [half, q(d, '#p-main .built').textContent]); }
  t.restore({ screen: 'phone-peak', settings: {} });
  { const bs = w.document.querySelectorAll('#p-main .row button'); type(w, q(d, '#p-main textarea'), 'a thank-you'); const off = q(d, '#p-main .go').disabled; click(w, bs[1]);
    check('a pothole filled, a peak or a better ending is one choice of three, potholes first, and it must be made', bs.length === 3 && Array.from(bs).map(b => b.textContent).join('|') === 'A pothole filled|A peak|A better ending' && Array.from(bs).map(b => b.getAttribute('data-act')).join() === 'spot-2,spot-0,spot-1' && off && bs[1].getAttribute('aria-pressed') === 'true' && bs[0].getAttribute('aria-pressed') === 'false' && !q(d, '#p-main .go').disabled); }
  t.restore({ screen: 'phone-mind', settings: {} });
  { const fine = q(d, '#p-main [data-act=fine]'), mind = q(d, '#p-main [data-act=mind]'), card = () => q(d, '#p-main .sw');
    const first = card().textContent, order = Array.from(w.document.querySelectorAll('#p-main .row button')).map(b => b.textContent).join('|');
    click(w, mind); const tx = card().style.transform;
    check('the swipes: fine is on the left and mind on the right, on the buttons and in the way the card leaves', order === 'Fine by me|I mind' && first === w.CARDS[0] && /translateX\(340px\)/.test(tx) && /Swipe left if you’re fine with it\. Swipe right if you mind\./.test(q(d, '#p-main').textContent) && /Card 1 of 8/.test(q(d, '#p-main').textContent), [order, tx]); }
  t.restore({ screen: 'phone-quiz', settings: {} });
  { const bs = w.document.querySelectorAll('#p-main .choices button'); click(w, bs[2]); const one = Array.from(bs).map(b => b.getAttribute('aria-pressed')).join(); click(w, bs[0]);
    check('the quiz is one tap, and it can be changed', bs.length === 3 && one === 'false,false,true' && Array.from(bs).map(b => b.getAttribute('aria-pressed')).join() === 'true,false,false' && w.Pax.mine.quiz.c === 0 && !q(d, '#p-main .go'), one); }
  check('an unknown screen is refused', t.restore({ screen: 'stage-nope' }) === false && t.restore({}) === false && t.restore({ screen: 'stage-pond-ask-open' }) === false);
  check('in feedback mode, the links the page makes keep the tester code', w.fbQuery() === '?feedback=K7QX2M' && (() => { w.Net.code = 'ABCDEF'; w.Net.key = 'k'; return w.joinLink() === HOSTED + '?feedback=K7QX2M#c=ABCDEF&k=k&r=pax' && w.setupLink().includes('?feedback=K7QX2M#setup='); })());
  check('the page carries the noindex tag, the kit line and no secrets', /<meta name="robots" content="noindex, nofollow">/.test(html) && html.includes('<script src="/pt/assets/kit/feedback.js" defer></script>') && !/sk-ant-|api[_-]?key|FEEDBACK_KEY/i.test(html));
  check('the page has no em or en dashes in what it says', !/[–—]/.test(html));
  check('the page reaches only pt, the pt worker and Google Fonts', (() => { const hosts = [...new Set([...html.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)].map(m => m[1].toLowerCase()))]; return hosts.every(x => ['ep.github.io', 'fonts.googleapis.com', 'fonts.gstatic.com', 'www.w3.org'].includes(x) || /\.workers\.dev$/.test(x)); })(), [...new Set([...html.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)].map(m => m[1]))]);
  check('it is set in three families, Fraunces, Inter and Caveat, and the old page\'s two are gone', /family=Fraunces/.test(html) && /family=Inter/.test(html) && /family=Caveat/.test(html) && !/Montserrat|Cormorant/.test(html));
  check('every field a phone types into is at least 16 pixels, so no phone zooms in on it', /\.ph input\[type=text\],\.ph textarea\{[^}]*font:16px/.test(html));
  check('slides carry no small label above their titles, and name no client', !/class="(qn|eyebrow|kicker)"/.test(html) && w.DECK.every(x => !/<h2[^>]*>\s*(Question|Action|Step) \d/.test(x.h)));
}

/* ================= 11. the saved copy script (sw.js), run on its own ================= */
/* A service worker cannot run in jsdom, so its file runs here in a small stand-in for the browser: a made-up
   network, and a made-up set of saved files. The same rules are also checked in a real browser before a release. */
{
  const SITE = 'https://ep.github.io', PAGE = SITE + '/pt/reimagination-lab-workshop/';
  function world(src){
    const stores = new Map(), on = {}, w = { stores, hits: [], how: [], claimed: false, gone: false, net: null };
    const cacheOf = n => { if (!stores.has(n)) stores.set(n, new Map()); const m = stores.get(n);
      return { match: async k => { const r = m.get(String(k.url || k)); return r ? r.clone() : undefined; }, put: async (k, r) => { m.set(String(k.url || k), r); } }; };
    const self = { registration: { scope: PAGE, unregister: async () => { w.gone = true; return true; } }, location: { origin: SITE },
      addEventListener: (t, f) => { on[t] = f; }, skipWaiting(){}, clients: { claim: async () => { w.claimed = true; } } };
    vm.runInNewContext(src, { self, URL, Request, Response, Promise, setTimeout, clearTimeout,
      caches: { open: async n => cacheOf(n), keys: async () => [...stores.keys()], delete: async n => stores.delete(n) },
      fetch: (req, init) => { const u = String(req.url || req); w.hits.push(u); w.how.push((init || {}).cache || 'default'); return w.net(u); } });
    w.ask = async (url, method) => { let out = null; on.fetch({ request: new Request(url, { method: method || 'GET' }), respondWith: p => { out = p; } }); return out ? await out : null; };
    w.activate = async () => { let p; on.activate({ waitUntil: x => { p = x; } }); await p; };
    w.tell = async data => { let p; const got = []; on.message({ data, source: { postMessage: m => got.push(m) }, waitUntil: x => { p = x; } }); await p; return got; };
    w.saved = name => stores.get(name) || new Map();
    return w;
  }
  const quick = swjs.replace('WAIT_MS = 4000', 'WAIT_MS = 60'), ver = (swjs.match(/var VERSION = "([a-f0-9]{10})"/) || [])[1], MINE = 'rlw-' + ver;
  const page = (t, status) => async () => new Response(t, { status: status || 200 });
  const A = world(quick);
  check('the test can shorten the wait for a slow network', quick !== swjs && !!ver);
  A.net = page('page one');
  let r = await A.ask(PAGE), t1 = await r.text();
  A.net = async () => { throw new TypeError('no network'); };
  r = await A.ask(PAGE + 'index.html'); let t2 = await r.text();
  check('saved copy: the page comes from the network and is kept; with no network the kept page is shown, under either of its addresses', t1 === 'page one' && t2 === 'page one' && A.saved(MINE).has(PAGE), [t1, t2]);
  check('saved copy: the page is always asked for past the browser\'s own ten-minute copy', A.how.length === 2 && A.how.every(x => x === 'no-store'), A.how);
  A.net = page('page two');
  r = await A.ask(PAGE); t1 = await r.text(); A.net = async () => { throw new TypeError('no network'); }; r = await A.ask(PAGE); t2 = await r.text();
  check('saved copy: when the page changes, the new page is shown at once and replaces the kept one', t1 === 'page two' && t2 === 'page two', [t1, t2]);
  A.net = () => new Promise(() => {});
  let t0 = Date.now(); r = await A.ask(PAGE); t1 = await r.text();
  check('saved copy: a network that never answers gives way to the kept page after the wait', t1 === 'page two' && Date.now() - t0 >= 50 && Date.now() - t0 < 3000, Date.now() - t0);
  A.net = page('page three'); t0 = Date.now(); r = await A.ask(PAGE); t1 = await r.text();
  check('saved copy: a download that is stuck does not hold up the next time the page is opened', t1 === 'page three' && Date.now() - t0 < 50, [t1, Date.now() - t0]);
  A.net = page('busy', 503); r = await A.ask(PAGE); t1 = await r.text();
  const B = world(quick); B.net = page('busy', 503); const rb = await B.ask(PAGE);
  check('saved copy: a server error shows the kept page, and with nothing kept the error passes through unsaved', t1 === 'page three' && rb.status === 503 && !B.saved(MINE).has(PAGE), [t1, rb.status]);
  /* pictures: kept first, and a changed picture is a new address */
  A.net = page('dawn, first'); A.hits.length = 0; A.how.length = 0;
  r = await A.ask(PAGE + 'img/dawn.jpg?h=11111111'); t1 = await r.text(); r = await A.ask(PAGE + 'img/dawn.jpg?h=11111111'); t2 = await r.text();
  const once = A.hits.length;
  A.net = page('dawn, second'); r = await A.ask(PAGE + 'img/dawn.jpg?h=22222222'); const t3 = await r.text();
  check('saved copy: a picture is downloaded once and then comes from the kept copy; the same picture with new contents is fetched fresh', t1 === 'dawn, first' && t2 === 'dawn, first' && once === 1 && t3 === 'dawn, second' && A.how.every(x => x === 'default'), [t1, t2, once, t3, A.how]);
  A.net = async () => { await sleep(20); return new Response('ridge'); }; A.hits.length = 0;
  const both = await Promise.all([A.ask(PAGE + 'img/ridge.jpg?h=33333333'), A.ask(PAGE + 'img/ridge.jpg?h=33333333')]);
  check('saved copy: two askers for one picture share a single download', A.hits.length === 1 && (await both[0].text()) === 'ridge' && (await both[1].text()) === 'ridge', A.hits.length);
  /* fonts: kept under their whole address, shown from the kept copy, refreshed quietly */
  { const F = 'https://fonts.googleapis.com/css2?family=Inter:wght@400&display=swap', G = 'https://fonts.gstatic.com/s/inter/v1/a.woff2';
    A.net = page('font one'); A.hits.length = 0;
    const f1 = await (await A.ask(F)).text(); A.net = page('font two'); const f2 = await (await A.ask(F)).text(); await sleep(5);
    A.net = async () => { throw new TypeError('no network'); }; const f3 = await (await A.ask(F)).text(), g1 = await A.ask(G).then(x => x.status, () => 'failed');
    check('saved copy: a font comes from the kept copy, is refreshed behind the scenes, and still shows with no network', f1 === 'font one' && f2 === 'font one' && f3 === 'font two' && g1 === 'failed' && A.saved(MINE).has(F), [f1, f2, f3, g1]); }
  /* what it leaves alone */
  A.hits.length = 0;
  const alone = [await A.ask('https://pt.example.workers.dev/api/state?tool=rl-workshop&code=ABCDEF'), await A.ask(PAGE, 'POST'), await A.ask(SITE + '/pt/field-tools/pair-poll/'), await A.ask(SITE + '/pt/reimagination-lab-workshop/sw.js'), await A.ask('https://example.com/img/dawn.jpg')];
  check('saved copy: the worker, anything sent, other pt pages, its own file and other sites are never touched', alone.every(x => x === null) && A.hits.length === 0, A.hits);
  /* the list the page sends */
  A.net = async u => new Response('got ' + u); A.hits.length = 0; A.how.length = 0;
  const said = await A.tell({ save: ['./', '/pt/assets/kit/feedback.js', 'img/dawn.jpg?h=22222222', 'img/ridge.jpg?h=33333333', 'img/curve.jpg?h=44444444', 'https://example.com/x.jpg', '/pt/other/'] });
  check('saved copy: sent the list for a session, it fetches only what is missing and reports the count', said.length === 1 && said[0].saved === 5 && said[0].of === 5 && said[0].version === ver && A.hits.length === 2 && A.how.slice().sort().join() === 'default,no-store' && A.saved(MINE).has(PAGE + 'img/curve.jpg?h=44444444') && A.saved(MINE).has(SITE + '/pt/assets/kit/feedback.js'), [said, A.hits]);
  /* a new version clears the old one; other sites' files are not ours to clear */
  A.stores.set('rlw-0000000000', new Map([['x', 1]])); A.stores.set('someone-else', new Map([['x', 1]]));
  await A.activate();
  check('saved copy: a new version throws away the old copy and nothing else', !A.stores.has('rlw-0000000000') && A.stores.has(MINE) && A.stores.has('someone-else') && A.claimed && !A.gone, [...A.stores.keys()]);
  /* taken down */
  A.net = page('gone', 404); r = await A.ask(PAGE);
  check('saved copy: when the page is taken down, the reply is passed on and the kept copy is deleted', r.status === 404 && !A.stores.has(MINE) && A.stores.has('someone-else'), [r.status, [...A.stores.keys()]]);
  /* the off switch */
  const off = quick.replace('OFF = false', 'OFF = true'), C = world(off);
  C.stores.set(MINE, new Map([[PAGE, new Response('old')]])); C.stores.set('someone-else', new Map());
  C.net = page('live'); await C.activate();
  const untouched = await C.ask(PAGE), quiet = await C.tell({ save: ['./'] });
  check('saved copy: published with OFF set, it deletes every copy it made, removes itself and touches nothing', off !== quick && !C.stores.has(MINE) && C.stores.has('someone-else') && C.gone && !C.claimed && untouched === null && quiet.length === 0 && C.hits.length === 0, [[...C.stores.keys()], C.gone]);
}

doms.forEach(d => { try { d.window.close(); } catch (e) {} });
check('no page raised an error', errors.length === 0, errors.slice(0, 5));
console.log('\n' + (failures ? failures + ' FAILED, ' : '') + passes + ' passed');
process.exit(failures ? 1 : 0);
