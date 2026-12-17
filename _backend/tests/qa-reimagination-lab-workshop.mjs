/* qa-reimagination-lab-workshop.mjs: jsdom harness for reimagination-lab-workshop/index.html (the Reimagination Lab workshop).
   The page is built on the one behind Reimagine Work with AI, so this suite follows that page's suite.
   It runs the studio, the stage (the deck that launches each activity) and several phones against the real pt worker
   code with the fake database. It checks the room's arithmetic directly, then walks a whole session slide by slide and
   step by step with seven robot participants in three teams: the opener, the three questions and the four actions, the
   extra module switched on part way, each team answer typed by one person, every wall of answers, the spotlight, the pairs for sharing, and the Lab
   notes each team leaves with. It covers Back and opening an activity again, team names that cannot repeat, all three
   ways teams form, rooms of 4, 6, 30 and 100, the clock, the keys passing between teammates, late arrivals, reloads,
   the saved copy and its script, the downloads, ending with undo, the test drive with no network, the notes window
   and the feedback hook.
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
function fast(d){ const w = d.window; w.eval('App.anim=false; App.guardMs=0; App.retryMs=20; App.endMs=250; App.optMs=40; App.botMs=0.004; App.holdMs=30;'); if (w.Host.on){ w.clearInterval(w.Host.pollT); w.clearInterval(w.Host.tickT); w.Host.pollT = w.setInterval(w.hostPoll, 25); w.Host.tickT = w.setInterval(w.hostTick, 25); } if (w.Pax.on && w.Pax.root === w.document.body){ w.clearInterval(w.Pax.pollT); w.clearInterval(w.Pax.tickT); w.Pax.pollT = w.setInterval(w.paxPoll, 25); w.Pax.tickT = w.setInterval(w.paxTick, 25); } }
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
const WK = [1, 1, 0];   /* the line each team picks as the real purpose */
const HV = ['spot risks early', 'start the week unblocked', 'trust what teams buy'], HP = ['our project leaders', 'our team', 'finance and the people who spend'];
const IDEA = ['A five-line risk note that AI drafts and each lead checks', 'A shared board of blockers, read before Monday', 'One sign-off under a set amount'];
const STEPS = [['Leads log what changed', 'AI drafts five lines', 'Each lead checks the draft', 'Leaders read it on Monday', 'The riskiest project gets a call'], ['Blockers go up by Thursday', 'AI suggests who can help', 'People pair up on Friday', 'Monday starts with no call'], ['Someone submits a receipt', 'AI checks it against policy', 'One manager taps to approve']];
const PEAK = ['The lead whose flag saved a week is thanked by name', 'Friday ends with a name beside every blocker', 'Approval comes back before the coffee is finished'];
const BOTH = 'The week ends with every flag answered';   /* the better ending the first team adds beside its peak, with time left over */
const PAT = [3, -1, 1];   /* the step a team's peak sits on; the second team betters the ending instead */
const MV = [1, 0, 2];   /* the move each team makes on its first step: shrink, subtract, amplify */
const FRESH = ['AI flags a risk nobody listed', 'One short call a month to solve a hard one together', ''];
const CHG = [['Keep the Monday read to ten minutes', 'Let leads add a line by voice', 'Try it with two projects first'], ['Post blockers by Thursday noon', 'Keep one short call a month', 'Ask AI to suggest who can help'], ['Start with expenses under $100', 'Show finance the weekly summary first']];
const DRIVER = `window.__drive = async function (k, opts) {
  opts = opts || {};
  const D = ${JSON.stringify({ EYE, WHY, WK, HV, HP, IDEA, STEPS, PEAK, PAT, MV, FRESH, CHG })};
  const sleep = ms => new Promise(r => setTimeout(r, ms)), W = opts.wait || 1;
  const main = document.getElementById('p-main');
  const q = s => main.querySelector(s), qa = s => Array.from(main.querySelectorAll(s));
  const type = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
  const go = () => { const b = q('.go:not([data-act="ill-type"])'); if (b && !b.disabled) { b.click(); return true; } return false; };
  const inputs = () => qa('input[type=text]'), areas = () => qa('textarea');
  const addAll = list => list.filter(Boolean).forEach(x => { type(q('.lb-row input'), x); q('[data-act="add-line"]').click(); });
  let scr = Pax.scr; const t = Pax.team, T = opts.types, n = ((t % 3) + 3) % 3;
  /* the one who types for a team takes the keys first: “We’re ready” */
  if (T && /-free$/.test(scr) && !(scr === 'phone-tn-free' && t === opts.late)) { const b = q('[data-act="ill-type"]'); if (b) { b.click(); scr = Pax.scr; } }
  switch (scr) {
    case 'phone-join': type(inputs()[0], opts.name || ('Pax' + k)); go(); break;
    case 'phone-team-pick': { const nn = qa('.num'); const b = nn[(opts.team != null ? opts.team : k) % nn.length]; if (b) b.click(); break; }
    case 'phone-tn': if (T && t !== opts.late && inputs().length) { type(inputs()[0], ['Oat milk lattes', 'Video doorbells', 'Rideshare', 'Air fryers'][t % 4]); go(); } break;
    case 'phone-pond': { const w = qa('.wheel'); if (w.length) { w[0].children[(8 + k) % 12].click(); w[1].children[(k * 5) % 28].click(); go(); } break; }
    case 'phone-eye': if (T && areas().length) { type(areas()[0], D.EYE[n]); go(); } break;
    /* one line, then “Ask again” for each line after it, then the pick */
    case 'phone-why': if (T && q('.rungs')) { D.WHY[n].forEach((x, i) => { if (i) q('[data-act="ask-again"]').click(); const ins = qa('.rungs input'); type(ins[ins.length - 1], x); }); go(); const pk = q('[data-act="pick-' + D.WK[n] + '"]'); if (pk) pk.click(); } break;
    case 'phone-hmw': if (T && areas().length && inputs().length) { type(inputs()[0], D.HP[n]); type(areas()[0], D.HV[n]); go(); } break;
    case 'phone-idea': if (T && areas().length) { type(areas()[0], D.IDEA[n]); go(); } break;
    case 'phone-map': if (T && q('.lb-row input')) { addAll(D.STEPS[n]); go(); } break;
    case 'phone-peak': if (T && q('[data-act="spot-0"]')) { q('[data-act="spot-' + (D.PAT[n] < 0 ? 1 : 0) + '"]').click(); if (D.PAT[n] >= 0) { const b = q('[data-act="step-' + D.PAT[n] + '"]'); if (b) b.click(); } if (areas().length) { type(areas()[0], D.PEAK[n]); go(); } } break;
    case 'phone-mov': if (T && q('.lb-row input')) { const b = q('[data-act="step-0"]'); if (b) { b.click(); q('[data-act="move-' + D.MV[n] + '"]').click(); } addAll([D.FRESH[n]]); go(); } break;
    case 'phone-chg': if (T && q('.lb-row input')) { addAll(D.CHG[n]); go(); } break;
    /* eight cards, one tap each: this person minds the last five, and every third person minds the fourth too */
    case 'phone-mind': { for (let i = 0; i < 8; i++) { const b = q('[data-act="' + (i > 3 || (i === 3 && k % 3 === 0) ? 'mind' : 'fine') + '"]'); if (!b) break; b.click(); await sleep(Math.max(60, 340 * W)); } break; }
    /* three rows, put in the order this person would try them with the arrow keys on each handle, then locked in */
    case 'phone-ord': { const want = k % 3 === 2 ? [2, 0, 1] : k % 3 === 1 ? [1, 0, 2] : [0, 2, 1], cur = () => qa('.sort.ordl > li > span').map(x => QUIZ.indexOf(x.textContent));
      if (!q('.sort.ordl')) break;
      want.forEach((x, i) => { let p = cur().indexOf(x); while (p > i) { q('[data-act="grip-' + p + '"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true })); p--; } });
      const b = q('[data-act="lock"]'); if (b && !b.disabled) b.click(); break; }
    /* one tap: every third person minds */
    case 'phone-ump': { const b = q('[data-act="' + (k % 3 === 0 ? 'mind' : 'fine') + '"]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); break; }
  }
  return scr;
};`;
const drive = (d, k, o) => d.window.__drive(k, Object.assign({ wait: 0.04 }, o || {}));

const h2ms = s => +((s.match(/nudgeMs:\s*(\d+)/) || [])[1]);
const sayOf = x => [].concat(x.say || []).join(' '), facOf = x => [].concat(x.fac || []).join(' ');
/* ================= 1. the room's arithmetic, checked directly ================= */
{
  const d = load(HOSTED), w = d.window;
  const S = { pub: { cfg: { name: 'X', form: 'mix', size: 2 }, tf: { n: 3, at: 1, mix: 1 }, late: { 2: 'Still Generating' }, star: { eye: { t1: 1 } } },
    r: { a1: { n: 'Ann', t: 0, ts: 1 }, a2: { n: 'Al', t: 0, ts: 2 }, b1: { n: 'Ben', t: 1, ts: 3 }, b2: { n: 'Bea', t: 1, ts: 4 }, c1: { n: 'Cy', t: 2, ts: 5 }, z1: { n: 'Zed', t: -1, ts: 6 }, bad: { n: '', t: 0, ts: 7 }, far: { n: 'Far', t: 9, ts: 8 } },
    a: {
      tn: { a1: { v: 'Old name', ts: 10 }, a2: { v: 'Rideshare', ts: 20 }, b1: { v: 'Podcasts', ts: 11 }, c1: { v: 'ride-share!', ts: 30 } },
      pond: { a1: { d: 300 }, a2: { d: 340 }, b1: { d: 358 }, b2: { d: 362 }, c1: { d: 200 }, z1: { d: 359 }, bad: { d: 359 } },
      eye: { a1: { v: 'older report', ts: 5 }, a2: { v: 'The Monday call', ts: 9 }, b1: { v: '=SUM(A1)', ts: 7 }, z1: { v: 'from nobody’s team', ts: 8 } },
      why: { a1: { c: ['Share updates.', 'keep projects moving', '', 'never read'], k: 1, ts: 1 }, b1: { c: ['one', 'two', 'three', 'four', 'five'], k: 3, ts: 2 }, c1: { c: ['lines but no pick', 'a second line'], ts: 3 } },
      hmw: { a1: { v: 'We keep projects moving.', p: 'for our team', ts: 1 }, b1: { v: 'How else might we cut the noise', p: '', ts: 2 }, c1: { v: '', p: 'nobody', ts: 3 } },
      idea: { a2: { v: 'A shared board', ts: 4 }, c1: { v: '   ', ts: 5 } },
      map: { a1: { s: ['one', '', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'], ts: 1 }, b1: { s: 'not a list', ts: 2 }, c1: { s: ['only step'], ts: 3 } },
      peak: { a1: { m: 0, i: 2, v: 'a thank-you by name', st: 'four', o: { v: '   ', i: 4 }, ts: 1 }, b2: { m: 7, v: 'ends on time', o: 'x', ts: 2 }, c1: { m: 1, i: 5, v: 'a better last step', o: { v: 'and a thank-you too', i: 1, st: 'two', m: 9, junk: 1 }, ts: 3 } },
      mov: { a2: { m: [0, -1, 2, 9, 1], n: ['add one', '', 'x', 'y', 'z'], ts: 1 }, c1: { m: [-1, -1], n: [], ts: 2 } },
      chg: { a1: { p: ['one', '', 'three', 'four'], ts: 1 }, b1: { p: 'not a list', ts: 2 }, c1: { p: ['only this'], ts: 3 } },
      mind: { a1: { m: [0, 0, 0, 1, 1, 1, 1, 1] }, a2: { m: [0, 0, 1, 1, 0, 1, 1, 1] }, b1: { m: [0, 1, 1, 0, 1, 1, 1, 1] }, b2: { m: [1, 1, 1] }, c1: { m: 'x' }, z1: { m: [0, 0, 0, 0, 0, 0, 0, 1] } },
      ord: { a1: { o: [0, 2, 1] }, a2: { o: [0, 2, 1] }, b1: { o: [2, 0, 1] }, b2: { o: [0, 0, 1] }, c1: { o: 'x' }, z1: { o: [1, 0, 2] } }
    } };
  const R = w.digest(S);
  check('the room counts people with a name, puts them on their teams and sets aside anyone on no team or on a team that does not exist', R.n === 7 && R.N === 3 && R.teams.map(t => t.m.length).join() === '2,2,1' && R.loose.length === 2 && R.live.length === 3, [R.n, R.teams.map(t => t.m.length), R.loose]);
  check('a team\'s name is the latest one any of its people sent, and a team that holds none takes its late name', R.teams.map(t => t.name).join() === 'Rideshare,Podcasts,Still Generating' && R.teams[2].late && !R.teams[0].late && R.count('tn') === 2, [R.teams.map(t => t.name), R.count('tn')]);
  check('two teams cannot hold one name: the team that sent it first keeps it, however the second one spells it, and the second is asked for another', R.taken[2] === 'ride-share!' && R.taken[0] == null && R.taken[1] == null && w.nameKey('Oat Milk  Lattes!') === w.nameKey('oat milk lattes') && w.nameKey('Rideshare') !== w.nameKey('Rideshare 2') && w.digest({ pub: { tf: { n: 2 } }, r: { a: { n: 'A', t: 0, ts: 1 }, b: { n: 'B', t: 1, ts: 2 } }, a: { tn: { a: { v: 'Same', ts: 9 }, b: { v: 'same', ts: 4 } } } }).teams.map(t => t.name).join() === 'Team 1,same', [R.taken, w.digest({ pub: { tf: { n: 2 } }, r: { a: { n: 'A', t: 0, ts: 1 }, b: { n: 'B', t: 1, ts: 2 } }, a: { tn: { a: { v: 'Same', ts: 9 }, b: { v: 'same', ts: 4 } } } }).teams.map(t => t.name)]);
  check('a team\'s answer is the latest one from its people: one item for each team, whoever captured it', R.items.eye.length === 2 && R.of('eye', 0).v === 'The Monday call' && R.of('eye', 0).who === 'Al' && !('k' in R.of('eye', 0)) && !R.of('eye', 2) && R.count('eye') === 2 && R.outOf('eye') === 3, R.items.eye);
  check('an answer the facilitator put up for everyone sorts first', R.items.eye[0].id === 't1' && R.items.eye[0].star && !R.items.eye[1].star);
  check('“in order to” stops at the first empty line and keeps at most four, and the purpose is the line the team picked: lines with no pick are not an answer yet', R.of('why', 0).c.join('|') === 'Share updates.|keep projects moving' && R.of('why', 0).k === 1 && R.of('why', 0).v === 'keep projects moving' && R.of('why', 1).c.length === 4 && R.of('why', 1).v === 'four' && !R.of('why', 2) && w.digest({ pub: { tf: { n: 1 } }, r: { a: { n: 'A', t: 0, ts: 1 } }, a: { why: { a: { c: ['just one line'], ts: 1 } } } }).of('why', 0).v === 'just one line', R.items.why);
  check('the question names who it is for and what they should be able to do, and a part typed with its own lead-in is not doubled', R.of('hmw', 0).v === 'How else might we help our team to keep projects moving?' && !R.of('hmw', 1) && !R.of('hmw', 2) && w.hmwLine('', 'x') === '' && w.hmwLine('x', '') === '' && w.hmwLine('to save time', 'For IT.') === 'How else might we help IT to save time?' && w.hmwLine('How else might we see where deals are getting stuck', 'help sales leaders') === 'How else might we help sales leaders to see where deals are getting stuck?', [R.items.hmw.map(x => x.v), w.hmwLine('to save time', 'For IT.')]);
  check('the value in a team\'s question starts from the purpose it picked, without a lead-in that only points at people', w.valueOf('Help them see where deals are getting stuck.') === 'see where deals are getting stuck' && w.valueOf('help us to decide faster') === 'decide faster' && w.valueOf('Help leaders spot risks early.') === 'help leaders spot risks early' && w.valueOf('keep projects moving') === 'keep projects moving' && w.valueOf('') === '', [w.valueOf('Help them see where deals are getting stuck.'), w.valueOf('help us to decide faster')]);
  check('a typed line reads inside a sentence: no full stop and no capital on an ordinary first word, but names and acronyms keep theirs', w.inLine('Share updates.') === 'share updates' && w.inLine('AI drafts it!') === 'AI drafts it' && w.inLine('I decide') === 'I decide' && w.inLine('  spaced out…  ') === 'spaced out');
  check('a team\'s steps are up to eight with the gaps closed, and a blank idea is no idea', R.of('map', 0).s.join('|') === 'one|three|four|five|six|seven|eight|nine' && !R.of('map', 1) && R.of('map', 2).s.length === 1 && R.items.idea.length === 1 && R.of('idea', 0).v === 'A shared board' && w.LIM.steps === 8 && w.LIM.step === 120 && w.LIM.how === 120, R.items.map);
  check('what a team adds in the extra module is a peak on one step or a better ending, and nothing else; a peak keeps the words of its step, so it reads without the team\'s list', w.SPOTS.join('|') === 'A peak|A better ending' && R.of('peak', 0).m === 0 && R.of('peak', 0).i === 2 && R.of('peak', 0).st === 'four' && R.of('peak', 1).st === '' && R.of('peak', 1).m === 0 && R.of('peak', 1).i === -1 && R.of('peak', 2).m === 1 && typeof w.SPOT_ORDER === 'undefined' && typeof w.KINDS === 'undefined', R.items.peak);
  check('a team with time left can add the other kind too: the second part is kept beside the first with its own kind and, for a peak, its step; an empty or malformed one is dropped', R.of('peak', 0).o === null && R.of('peak', 1).o === null && JSON.stringify(R.of('peak', 2).o) === JSON.stringify({ m: 0, v: 'and a thank-you too', i: 1, st: 'two' }) && R.of('peak', 2).m === 1 && R.of('peak', 2).v === 'a better last step', [R.of('peak', 0).o, R.of('peak', 2).o]);
  check('the four moves: subtract, shrink or amplify on any step, and up to three new steps; a move that is none of the three is no move', w.MOVES.join('|') === 'Subtract|Shrink|Amplify|Invent' && R.of('mov', 0).rows.map(r => r.m).join() === '0,-1,2,-1,1,-1,-1,-1,-1,-1,-1' && R.of('mov', 0).rows.filter(r => r.o < 0).map(r => r.t).join('|') === 'add one|x|y' && R.of('mov', 0).rows.slice(0, 8).map(r => r.o).join() === '0,1,2,3,4,5,6,7' && R.of('mov', 0).c.join() === '1,1,1,3' && R.of('mov', 0).v === '1 subtracted, 1 shrunk, 1 amplified, 3 invented' && !R.of('mov', 2) && R.items.mov.length === 1, R.items.mov);
  check('changes are up to three lines with the gaps closed, and the answers of a team\'s Lab notes come in the order the session asks for them, the extra module\'s last', R.of('chg', 0).p.join('|') === 'one|three|four' && !R.of('chg', 1) && R.of('chg', 2).p.join() === 'only this' && w.NOTE_ACTS.join() === 'eye,why,hmw,idea,map,mov,chg,peak' && w.NOTE_ACTS.every(a => w.TEAM_ACTS[a] === 1));
  check('the swipes: only a full set of eight counts, each card has the share who minded, and the card nearest an even split is named', R.mind.n === 4 && R.mind.pct.join() === '0,25,50,50,50,75,75,100' && R.mind.near === 2 && w.CARDS.length === 8 && R.count('mind') === 6, [R.mind, R.count('mind')]);
  check('the order: only all three, each once, counts; the share is who would try each first, and the commonest order is kept', R.ord.n === 4 && R.ord.c.join() === '2,1,1' && R.ord.pct.join() === '50,25,25' && R.ord.top === 0 && R.ord.best.join() === '0,2,1' && w.QUIZ.length === 3 && w.digest({}).ord.top === -1 && w.digest({}).mind.near === -1 && !('quiz' in R), R.ord);
  check('a mix makes teams of about the chosen size, and never one team once four people are in', [[4, 4, 2], [4, 8, 2], [5, 4, 2], [7, 4, 2], [8, 4, 2], [9, 4, 3], [3, 4, 1], [1, 2, 1], [0, 4, 1], [4, 2, 2], [7, 3, 3], [14, 4, 4], [100, 4, 20], [41, 2, 20]].every(x => w.mixCount(x[0], x[1]) === x[2]) && w.mixSay(4, 4) === '2 teams of 2' && w.mixSay(7, 3) === '3 teams of 2 or 3' && w.mixSay(3, 4) === 'one team' && w.mixSay(14, 4) === '4 teams of 3 or 4', [w.mixCount(4, 4), w.mixSay(7, 3)]);
  check('each team shares with one other team: pairs in team order, and the last three together when the count is odd', JSON.stringify(w.sharePairs([0, 1, 2, 3])) === '{"0":[1],"1":[0],"2":[3],"3":[2]}' && JSON.stringify(w.sharePairs([0, 1, 2])) === '{"0":[1,2],"1":[0,2],"2":[0,1]}' && JSON.stringify(w.sharePairs([4, 6, 7, 8, 9])) === '{"4":[6],"6":[4],"7":[8,9],"8":[7,9],"9":[7,8]}' && JSON.stringify(w.sharePairs([3])) === '{}' && JSON.stringify(w.sharePairs([])) === '{}', w.sharePairs([4, 6, 7, 8, 9]));
  check('the pond: a team\'s guess is the average of its people, the closest team is named, and a guess from someone on no team is counted but helps no team', R.avg.pond.join() === '320,360,200' && R.win.pond.t === 1 && R.win.pond.n === 6, [R.avg.pond, R.win.pond]);
  const n0 = R.notes[0], n2 = R.notes[2], fl = w.finalList(R), st0 = w.notesStory(fl.teams[0]);
  check('a team\'s Lab notes are its seven answers and the extra module\'s, as far as it has got', n0.pst === 'four' && n0.name === 'Rideshare' && n0.eye === 'The Monday call' && n0.why.length === 2 && n0.purpose === 'keep projects moving' && n0.hmw.indexOf('How else might we help') === 0 && n0.idea === 'A shared board' && n0.steps.length === 8 && n0.spot === 0 && n0.at === 2 && n0.peak === 'a thank-you by name' && n0.flow.length === 11 && n0.chg.length === 3 && R.done(n0) === 8 && R.done(n2) === 3 && n2.eye === '' && n2.spot === 1, [n0, n2, R.done(n0), R.done(n2)]);
  check('the notes travel to devices as plain rows, one for each team with people on it', fl.name === 'X' && fl.teams.length === 3 && fl.teams[0].length === 16 && fl.teams[0][13] === 'four' && fl.teams[0][14] === '' && fl.teams[0][15] === '' && fl.teams[2][14] === 'and a thank-you too' && fl.teams[2][15] === 'two' && fl.teams[0][1] === 'Rideshare' && fl.teams[0][7].length === 8 && fl.teams[0][11].length === 11 && fl.teams[0][11][0].join('|') === 'one|0||0' && fl.teams[0][11][8].join('|') === 'add one|-1||-1' && fl.teams[0][12].length === 3 && JSON.stringify(fl).length < 2700, fl);
  check('they read as a short story, in the order the team made them: what made it roll its eyes, what it is really for, the question, the idea, the workflow and what changes next; a team that built a peak has it last, with the step it sits on, a team that added both has both, and the workflow itself carries no mark from it', st0.map(g => g[1]).join('|') === 'It made us roll our eyes|What it’s really for|So we asked|Our idea|Our new workflow|What we’ll change next|A peak, at “four”' && st0.map(g => g[0]).join() === 'line,line,q,line,story,list,line' && st0[1][2] === 'Keep projects moving' && !('at' in st0[4][2]) && !('end' in st0[4][2]) && w.notesStory(fl.teams[2]).map(g => g[1]).join('|') === 'Our steps|What we’ll change next|A better ending|A peak, at “two”' && !('end' in w.notesStory(fl.teams[2])[0][2]) && w.notesStory(fl.teams[1]).map(g => g[1]).join('|') === 'It made us roll our eyes|What it’s really for|A peak' && !/storyboard/i.test(JSON.stringify([st0, w.notesStory(fl.teams[2])])), [st0.map(g => g[1]), w.notesStory(fl.teams[2]).map(g => g[1]), w.notesStory(fl.teams[1])]);
  check('nothing keeps score: the room has no lights, totals or standings', !('total' in R) && !('standing' in R) && !('lists' in R) && typeof w.award === 'undefined' && !/\bStill the brightest\b|brightest team/.test(html));
  check('every answer has a length it cannot pass, and twenty teams is the most', w.LIM.name === 24 && w.LIM.card === 120 && w.LIM.idea === 200 && w.LIM.fresh === 3 && w.MAXT === 20 && w.teamCount({ tf: { n: 99 } }) === 20 && w.teamCount({}) === 0);
  /* the new workflow as one ordered list, the cards worth talking about, the referee question, a question a team rewrote, and names to choose from */
  { const base = ['one', 'two', 'three', 'four'], rows = w.flowRows({ f: [[2, 1, 'AI drafts it'], [0, 0, 'nobody reads it'], [-1, -1, 'a person calls', 'brand new'], [1, -1, 'ignored'], [9, 1, 'no such step'], [2, 2, 'twice'], [-1, -1, '', ''], 'junk'] }, base);
    check('a new workflow is the team\'s steps in the order it left them: a changed step keeps its move and its how, a new step sits where it was put, a step named twice or not on the map is ignored, and a step the device left out goes on the end', rows.map(r => r.t).join('|') === 'three|one|brand new|two|four' && rows.map(r => r.o).join() === '2,0,-1,1,3' && rows.map(r => r.m).join() === '1,0,-1,-1,-1' && rows.map(r => r.h).join('|') === 'AI drafts it|nobody reads it|a person calls||' && w.endRow(rows) === 4 && w.endRow(w.flowRows({ f: [[0, -1, ''], [1, -1, ''], [2, -1, ''], [3, 0, '']] }, base)) === 2 && w.stepRows(base).map(r => r.o + ':' + r.m).join() === '0:-1,1:-1,2:-1,3:-1' && w.flowRows({ f: [[-1, -1, '', 'a'], [-1, -1, '', 'b'], [-1, -1, '', 'c'], [-1, -1, '', 'd']] }, base).filter(r => r.o < 0).length === 3, rows);
    const S2 = JSON.parse(JSON.stringify(S)); S2.a.mov = { a2: { f: [[1, 1, 'AI drafts it'], [0, -1, ''], [-1, -1, '', 'brand new']], ts: 5 }, c1: { f: [[0, -1, 'x']], ts: 6 } };
    const R2 = w.digest(S2), it = R2.of('mov', 0), fl2 = w.finalList(R2).teams[0], st2 = w.notesStory(fl2).filter(g => g[0] === 'story')[0];
    check('its summary counts each move and says when the steps changed order; a team that changed nothing has no new workflow; and the Lab notes carry the new order with each how', it.v === '1 shrunk, 1 invented, reordered' && it.c.join() === '0,1,0,1' && it.rows.slice(0, 3).map(r => r.t).join('|') === 'three|one|brand new' && it.rows.length === 9 && !R2.of('mov', 2) && R2.items.mov.length === 1 && fl2[11][0].join('|') === 'three|1|AI drafts it|1' && st2[1] === 'Our new workflow' && st2[2].rows[0].h === 'AI drafts it' && st2[2].rows[2].o === -1 && !('at' in st2[2]) && !('end' in st2[2]), [it, fl2[11]]);
    const li = w.storyList(it.rows, { at: 1, end: true }), sh = w.storyShape(it.rows, { at: 1, end: true });
    check('a workflow reads as a list with each move, its how and its marks, and as a shape with one bar for each step', li.tagName === 'OL' && li.children.length === 9 && li.children[0].className.trim() === 'm1 pk' && li.children[0].querySelector('small').textContent === 'AI drafts it' && li.children[0].textContent.includes('Shrink') && li.children[0].textContent.includes('Peak') && li.children[2].className.trim() === 'm3' && li.children[2].querySelector('em').textContent === 'New' && li.children[8].classList.contains('en') && !w.storyList(it.rows, { how: false }).querySelector('small') && sh.children.length === 9 && sh.children[0].className.trim() === 'm1 g' && sh.children[2].className.trim() === 'm3' && sh.children[8].className.trim() === 'g' && sh.getAttribute('role') === 'img', [li.outerHTML.slice(0, 300), sh.outerHTML]);
    const mk = arr => { const o = {}; arr.forEach((m, i) => { o['p' + i] = { m, ts: i + 1 }; }); return o; }, room = minds => { const S3 = { pub: { tf: { n: 1 } }, r: {}, a: { mind: mk(minds) } }; minds.forEach((m, i) => { S3.r['p' + i] = { n: 'P' + i, t: 0, ts: i + 1 }; }); return w.digest(S3); };
    const band = room([[1, 0, 0, 1, 1, 0, 1, 1], [0, 0, 1, 1, 1, 0, 1, 1], [0, 0, 0, 0, 1, 0, 0, 1], [0, 0, 1, 0, 0, 0, 1, 1], [1, 0, 0, 1, 0, 0, 0, 1]]).mind, tie = room([[1, 0, 0, 0, 1, 1, 1, 1], [0, 0, 0, 0, 1, 1, 1, 1], [0, 0, 0, 0, 0, 1, 1, 1]]).mind;
    check('every card where between 40 and 60 in a hundred minded is one to talk about; with none in that band it is the nearest card, and any that tie with it', band.pct.join() === '40,0,40,60,60,0,60,100' && band.talk.join() === '0,2,3,4,6' && tie.pct.join() === '33,0,0,0,67,100,100,100' && tie.talk.join() === '0,4' && tie.near === 0 && room([]).mind.talk.length === 0, [band.pct, band.talk, tie.pct, tie.talk]);
    const S4 = { pub: { tf: { n: 1 } }, r: { a: { n: 'A', t: 0, ts: 1 }, b: { n: 'B', t: 0, ts: 2 }, c: { n: 'C', t: 0, ts: 3 }, e: { n: 'E', t: -1, ts: 4 } }, a: { ump: { a: { m: 1, ts: 1 }, b: { m: 0, ts: 2 }, c: { m: 0, ts: 3 }, e: { m: 7, ts: 4 } } } }, R4 = w.digest(S4);
    check('the referee question counts one answer a person, minded or fine, and nothing else', R4.ump.n === 3 && R4.ump.mind === 1 && R4.ump.pct === 33 && w.digest({ pub: {}, r: {}, a: {} }).ump.n === 0 && !w.TEAM_ACTS.ump && w.DECK[w.IX['ump-ask']].cue.a === 'ump' && w.DECK[w.IX['ump-ask']].cue.who === 'solo');
    check('a team that rewrites its question keeps its own words, up to 200 characters; otherwise the question is built from who and what', w.hmwQ({ v: 'see risks', p: 'our leads', q: '  How could leads see risks sooner?  ' }) === 'How could leads see risks sooner?' && w.hmwQ({ v: 'see risks', p: 'our leads' }) === 'How else might we help our leads to see risks?' && w.hmwQ({ v: '', p: '', q: '' }) === '' && w.hmwQ({ q: 'x'.repeat(300) }).length === 200 && w.digest({ pub: { tf: { n: 1 } }, r: { a: { n: 'A', t: 0, ts: 1 } }, a: { hmw: { a: { v: 'x', p: 'y', q: 'Our own question?', ts: 1 } } } }).of('hmw', 0).v === 'Our own question?');
    const all = []; for (let k = 0; k < 20; k++) w.ideasFor(k).forEach(x => all.push(x));
    check('sixty things to name a team after, three for each of twenty teams and no two teams offered the same one; every one fits a team name', w.IDEAS.length === 60 && new Set(w.IDEAS.map(x => w.nameKey(x))).size === 60 && all.length === 60 && new Set(all).size === 60 && w.IDEAS.every(x => x.length <= w.LIM.name && w.clip(x, w.LIM.name) === x) && w.ideasFor(0).join('|') === 'Video doorbells|Oat milk lattes|Rideshare' && w.ideasFor(20).join('|') === w.ideasFor(0).join('|') && w.ideasFor(-1).length === 3, w.IDEAS.filter(x => x.length > w.LIM.name)); }
  check('the deck is forty-seven slides: the opener kept from Reimagine Work, three questions, four actions, the extra module and a close', w.DECK.length === 47 && w.DECK[0].id === 'cover' && w.DECK[46].id === 'close-end' && ['join', 'find-team', 'teams', 'open-div', 'pond-ask', 'pond-reveal', 'one-percent', 'six-curves', 'curve-now', 'ready'].every((id, i) => w.DECK[2 + i].id === id) && w.DECK.filter(x => (x.cue || {}).a && w.NOTE_ACTS.includes(x.cue.a)).map(x => x.cue.a).join() === w.NOTE_ACTS.join(), w.DECK.map(x => x.id));
  check('the model is three questions and four actions: Reimagine it, Map it, Automate it, Share it. The extra module is named after them, and no slide, script or screen still says “Imagine it.”, “five actions” or “storyboard”', w.PARTS.join('|') === 'Question 1|Question 2|Question 3|Reimagine it|Map it|Automate it|Share it|Build a peak' && w.IX.map != null && w.IX['map-work'] != null && w.IX.draw == null && !/Draw it/.test(html) && !/storyboard/i.test(html) && !/five actions/i.test(html) && !/[^e]Imagine it/.test(html) && (html.match(/I’ll type/g) || []).length === 1 && /act === "tn" \? "I’ll type" : "We’re ready"/.test(html) && /Three questions, then four actions\./.test(w.DECK[w.IX.process].h) && (w.DECK[w.IX.process].h.match(/class="a5/g) || []).length === 4 && (w.DECK[w.IX['close-page']].h.match(/class="a5/g) || []).length === 4, [w.PARTS, (w.DECK[w.IX.process].h.match(/class="a5/g) || []).length]);
  check('no swish plays when a slide changes or the answers come up: a plain slide is silent, an activity opens on two bells, a talk on one, a build on one and the answers on three, and no slide in this deck reaches the older sounds that still carry one', (() => { const sl = html.match(/\n  slide: function \(d, cue\) \{[\s\S]*?\n  \},/), rv = html.match(/\n  reveal: function \(\) \{[^\n]*/); return !!sl && !!rv && !/else Snd\.noise/.test(sl[0]) && /else if \(cue\.a && cue\.a !== "join"\) \{ Snd\.bell\(N\.E4, 0, \.09\); Snd\.bell\(N\.A4, \.16, \.09\); \}\n    else if \(cue\.talk\) Snd\.bell\(N\.Cs4, 0, \.07\);\n  \},/.test(sl[0]) && !/noise/.test(rv[0]) && (rv[0].match(/Snd\.bell/g) || []).length === 1 && /\[N\.E4, N\.A4, N\.Cs5\]\.forEach/.test(rv[0]) && w.DECK.every(x => !/-map$|-shift$|-scores$/.test(x.id) && ['framework', 'close-drum', 'close-bright'].indexOf(x.id) < 0); })());
  check('Build a peak is the extra module: it teaches from a flight and two patients, sits after Share it and before the close, every slide of it is marked as extra and no other slide is', w.DECK.slice(w.IX['peak-story'], w.IX['close-page']).map(x => x.id).join() === 'peak-story,peak-study,peak-rule,peak-work' && w.IX['peak-story'] === w.IX['share-work'] + 1 && w.DECK.filter(x => x.opt).map(x => x.id).join() === 'peak-story,peak-study,peak-rule,peak-work' && w.DECK.filter(x => x.opt).every(x => x.opt === 'peak' && x.part === 7) && !/IKEA|pothole filled/i.test(html) && /memorable moment from a flight/.test(w.DECK[w.IX['peak-story']].h) && /Redelmeier and Kahneman, Pain, 1996/.test(w.DECK[w.IX['peak-study']].h) && /Forrester research with more than 120,000 customers across 16 industries/.test(w.DECK[w.IX['peak-rule']].h));
  check('Automate it runs in this order: the cards and where the room split, the referee question, baseball, some friction, Tesla with its three things to put in order and its answer, a pointless step, the four moves, then the steps changed; it follows Map it and depends on nothing from the extra module', w.DECK.slice(w.IX.automate, w.IX.share).map(x => x.id).join() === 'automate,mind-ask,mind-split,ump-ask,mlb,friction,tesla,tesla-order,tesla-reveal,cut-idea,moves,automate-work' && w.IX['tesla-quiz'] == null && w.DECK.slice(w.IX.automate, w.IX.share).every(x => x.part === 5) && w.IX.automate === w.IX['map-work'] + 1 && !/\bpeak/i.test(JSON.stringify(w.DECK.slice(w.IX.automate, w.IX['share-work'] + 1).map(x => [x.h, x.say, x.fac]))));
  check('every slide has a script, and every activity slide says who works, for how long and what to do', w.DECK.every(x => sayOf(x).length > 20 && facOf(x).length > 10) && w.DECK.filter(x => (x.cue || {}).work || (x.cue || {}).talk).every(x => x.cue.dur > 0 && /class="band/.test(x.h) && /^Time: /.test([].concat(x.fac)[0])), w.DECK.filter(x => !(sayOf(x).length > 20 && facOf(x).length > 10)).map(x => x.id));
  check('no slide\'s band states a time in words: the clock beside it is the one place the time shows, and every band\'s words are short enough to sit clear of the count and the clock', w.DECK.filter(x => /\brl\b/.test(x.cls || '')).every(x => !/class="do">[^<]*\b(minute|minutes)\b/i.test(x.h) && (!/class="band/.test(x.h) || /<span class="clk"><\/span>/.test(x.h))) && w.DECK.every(x => [...x.h.matchAll(/class="do">([^<]*)</g), ...x.h.matchAll(/data-do2="([^"]*)"/g)].every(m => m[1].length <= 44)), w.DECK.map(x => [...x.h.matchAll(/class="do">([^<]*)</g), ...x.h.matchAll(/data-do2="([^"]*)"/g)].map(m => m[1]).filter(t => t.length > 44)).filter(a => a.length));
  check('the lanterns and the night plates are gone: no slide, style or script still draws one', !/lantern/i.test(html) && !/night-|lanterns-calm|pond\.jpg|week\.jpg|rise\.jpg|curve\.jpg/.test(html) && typeof w.lanterns === 'undefined' && typeof w.teamGrid === 'undefined' && typeof w.burst === 'undefined');
  check('the page and its saved-copy script carry the same build stamp', /^[a-f0-9]{10}$/.test(w.BUILD) && new RegExp('var VERSION = "' + w.BUILD + '"').test(swjs), w.BUILD);
  check('every picture the deck shows is a file in the page\'s own folder, with a code for its contents on the address', (() => { const used = [...new Set([...html.matchAll(/img\/([a-z0-9-]+\.jpg)\?h=([a-f0-9]{8})/g)].map(m => m[1] + '?' + m[2]))]; return used.length === 14 && used.every(u => { const [f, hh] = u.split('?'); const p = path.join(here, '../../reimagination-lab-workshop/img', f); return fs.existsSync(p) && crypto.createHash('sha1').update(fs.readFileSync(p)).digest('hex').slice(0, 8) === hh; }); })());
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
  check('the review step shows each choice and how long the session runs', w.fbScreen() === 'setup-review' && q(d, '.rev').textContent.includes('Leadership offsite') && q(d, '.rev').textContent.includes('At random in one room, about 3 on each team') && q(d, '.rev').textContent.includes('leadership team on Friday') && /About 1 hour 40 minutes, with no break built in\./.test(q(d, '#stu-main').textContent) && q(d, '[data-act="edit-extra"]').textContent === 'Extra moduleBuild a peak, about 15 minutes' && !w.Stu.cfg.peak, q(d, '#stu-main').textContent);
  { const sw0 = q(d, '[data-act="edit-extra"]'), off0 = [sw0.getAttribute('role'), sw0.getAttribute('aria-checked'), !!sw0.querySelector('i.tgl')].join(); sw0.click(); const on = [w.Stu.cfg.peak, q(d, '[data-act="edit-extra"]').textContent, /About 1 hour 55 minutes, with no break built in\./.test(q(d, '#stu-main').textContent), q(d, '[data-act="edit-extra"]').getAttribute('aria-checked'), q(d, '[data-act="edit-extra"]') === sw0, off0]; q(d, '[data-act="edit-extra"]').click();
    check('the extra module is a switch on the review step, drawn as one: on adds Build a peak and the running time says so, a second tap takes it out again, and the step is not drawn again for either', on[0] === 1 && on[1] === 'Extra moduleBuild a peak, about 15 minutes' && on[2] && on[3] === 'true' && on[4] && on[5] === 'switch,false,true' && q(d, '[data-act="edit-extra"]').getAttribute('aria-checked') === 'false' && !w.Stu.cfg.peak && /About 1 hour 40 minutes/.test(q(d, '#stu-main').textContent) && /\.swrow\[aria-checked="true"\] \.tgl\{[^}]*background:var\(--gold\)/.test(html) && w.cleanCfg({ peak: 1 }).peak === 1 && !w.cleanCfg({}).peak, on); }
  check('the clocked work alone comes to under an hour, inside the running time the review step states, and the extra module adds five minutes of it; naming the eye-roller is four minutes, the brainstorm seven and the steps six', (() => { const m = w.DECK.reduce((n, x) => n + ((x.cue || {}).dur || 0), 0) / 60, core = w.DECK.reduce((n, x) => n + (x.opt ? 0 : (x.cue || {}).dur || 0), 0) / 60; return m === 57.75 && core === 52.75 && w.DECK[w.IX['q1-work']].cue.dur === 240 && w.DECK[w.IX['imagine-work']].cue.dur === 420 && w.DECK[w.IX['map-work']].cue.dur === 360; })(), w.DECK.reduce((n, x) => n + ((x.cue || {}).dur || 0), 0) / 60);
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
  check('starting a live session opens the deck on its cover', w.App.role === 'host' && w.DECK[w.Host.i].id === 'cover' && /^[A-Z]{6}$/.test(code) && key0.length === 24 && w.Host.el.querySelector('h1').getAttribute('aria-label') === 'Reimagination Lab' && !!w.Host.el.querySelector('.pane .veil') && !!w.Host.el.querySelector('.ep') && /An activity to simplify, strengthen, and create new ways of working in the AI era\./.test(w.Host.el.textContent), [code, key0.length, w.Host.el.textContent]);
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
  /* Back shows the slide before as it was left: its lines are still up, and Next goes straight on */
  key(H, 'ArrowLeft'); await sleep(30);
  const backOn = H.DECK[H.Host.i].id, backFrag = [H.Host.frag, H.Host.groups.length, H.Host.el.querySelectorAll('.fragment.visible').length].join();
  key(H, 'ArrowRight'); await sleep(30);
  check('Back shows the slide before as it was left, with everything it had revealed still up, and one press of Next moves on again', backOn === 'spoil' && backFrag === '2,2,2' && H.DECK[H.Host.i].id === 'join', [backOn, backFrag, H.DECK[H.Host.i].id]);
  await until(() => q(hostDom, '.stg .qr svg'), 1500);
  check('the join QR decodes to the join link', qrOf(q(hostDom, '.stg .qr')) === joinUrl, qrOf(q(hostDom, '.stg .qr')));
  key(H, 'j');
  check('J opens Join info with the link and a QR', q(hostDom, '#joinovl').classList.contains('on') && q(hostDom, '#joinovl .lnk').value === joinUrl && qrOf(q(hostDom, '#joinovl .qrbig')) === joinUrl && H.fbScreen() === 'join-info');
  key(H, 'Escape');
  check('Escape closes it', !q(hostDom, '#joinovl').classList.contains('on'));
  for (let k = 0; k < 7; k++) { const d = load(joinUrl); await until(() => d.window.Pax.started, 3000); fast(d); d.window.eval(DRIVER); phones.push(d); }
  check('a phone opens on the join screen and asks for a first name, and nothing else', phones[0].window.Pax.scr === 'phone-join' && txt(phones[0]).includes('Leadership offsite') && /What’s your first name\?/.test(txt(phones[0])) && q(phones[0], '#p-main .go').textContent === 'Join' && !!q(phones[0], '#p-ph .ph-bg') && phones[0].window.document.querySelectorAll('#p-main input').length === 1);
  check('nobody is in until they give a name', q(phones[0], '#p-main .go').disabled && !rowsWith(code, 'r/') && !rowsWith(code, 'a/'), rowsOf(code));
  for (let k = 0; k < 7; k++) await drive(phones[k], k, { name: NAMES[k] });
  await until(() => H.Host.R && H.Host.R.n === 7, 3000);
  check('everyone who joins is in, and on no team yet', H.Host.R.n === 7 && H.Host.R.loose.length === 7 && H.Host.R.N === 0 && row(code, 'r/' + phones[0].window.Pax.me).t === -1);
  check('each arrival is a first name on the join slide, in the order they joined, with the count beside the title', Array.from(H.document.querySelectorAll('.stg .gl .gn')).map(e => e.textContent).join() === NAMES.join() && q(hostDom, '.stg .cnt b').textContent === '7' && q(hostDom, '.stg .cnt span').textContent === 'people are in' && q(hostDom, '.stg .gnone').classList.contains('hide') && !H.document.querySelector('.stg .rise'), Array.from(H.document.querySelectorAll('.stg .gl .gn')).map(e => e.textContent));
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
const cap1 = s => s.charAt(0).toUpperCase() + s.slice(1);
/* a team activity is one block for talking and capturing: every device shows the question and one button, and whoever taps it types for the team */
const readyCheck = (act, doing) => check('“' + act + '” is one block of time for talking and capturing: the band says to talk first, the clock runs, the devices are open, and each one shows the question and one button, “We’re ready”', s1('.band.act').getAttribute('data-who') === 'team' && s1('.band .do').textContent === doing && /^Talk first\. Then one device/.test(doing) && /^\d+:\d\d$/.test(s1('.band .clk').textContent) && s1('.band.act').classList.contains('open') && !s1('.wall') && nextLabel() === 'Show the answers' && !H.DECK[H.Host.i].cue.tk && H.DECK[H.Host.i].cue.steps === 1 && phones.every(p => p.window.Pax.scr === 'phone-' + act + '-free' && !!q(p, '#p-main h1') && q(p, '#p-main [data-act="ill-type"]').textContent === 'We’re ready' && /Talk it over first\. Whoever taps this types for the team\./.test(txt(p)) && q(p, '#p-main .hold-box').classList.contains('freeq') && q(p, '#p-main .hold-box').hasAttribute('inert') && !q(p, '[data-act=take-over]')), [s1('.band .do').textContent, s1('.band .clk').textContent, nextLabel(), phones.map(p => p.window.Pax.scr), txt(phones[0])]);
/* devices open: one typist on each team, the rest watch, and the band counts teams */
const openCheck = (act, done, doing) => { const p0 = ph(0), m0 = mate(0);
  check('“' + act + '”: one answer from each team, typed by one person, and the band counts teams, not people', counts[act] === 3 && rowsWith(code, 'a/' + act + '/') === 3 && s1('.lv-in').textContent === '3 of 3 teams in' && s1('.lv-lans').children.length === 3 && s1('.band.act').classList.contains('open') && s1('.band .do').textContent === doing && nextLabel() === 'Show the answers', [counts[act], rowsWith(code, 'a/' + act + '/'), s1('.lv-in').textContent, s1('.band .do').textContent, nextLabel()]);
  check('“' + act + '”: the team\'s answer shows on every device on the team, with who captured it and a way to change it', txt(p0).includes(done) && txt(m0).includes(done) && txt(m0).includes(p0.window.Pax.name + ' captured it.') && txt(p0).includes('You captured it.') && !/typed it/.test(txt(m0)) && !!q(m0, '#p-main [data-act=change]'), [txt(p0), txt(m0)]); };
/* the answers on the big screen */
const wallCheck = (act, title, n) => { const cards = sAll('.wall .wcard');
  check('“' + act + '”: the slide makes way for a header named “' + title + '” and ' + n + ' panes, each signed by its team and in its team\'s colour, and every device says to look up', cards.length === n && s1('.whd h2').textContent === title && s1('.whd .cnt b').textContent === String(n) && s1('.whd .cnt span').textContent === 'of 3 teams' && H.Host.el.classList.contains('walled') && s1('.band.act').classList.contains('shut') && cards.every(c => { const t = H.Host.R.teams.find(x => c.querySelector('b').textContent === x.name); return t && c.classList.contains('c' + (t.i % 4)); }) && phones.every(p => p.window.Pax.scr === 'phone-' + act + '-after' && /Look up at the big screen\./.test(txt(p))), [cards.length, s1('.whd h2').textContent, s1('.whd .cnt').textContent, cards.map(c => c.className), phones.map(p => p.window.Pax.scr)]);
  check('“' + act + '”: the wall sizes its panes for how many there are', s1('.wall').style.getPropertyValue('--cols') === '3' && parseInt(s1('.wall').style.getPropertyValue('--h'), 10) >= 300 && nextLabel() === 'Next', [s1('.wall').getAttribute('style'), nextLabel()]); };
const AT = {
  'find-team:0': () => {
    check('before teams are made, the slide says what the mix will make, and the names wait in one list', nextLabel() === 'Mix the teams' && s1('.hd h2').textContent === 'Now, your team.' && s1('.hd .lede').textContent === 'In a moment, everyone is mixed into 3 teams of 2 or 3.' && sAll('.gl .gn').length === 7 && s1('.cnt b').textContent === '7' && sAll('.tgrid .tp').length === 0, [nextLabel(), s1('.hd').textContent]);
    check('and every phone says a team is coming', phones.every(p => p.window.Pax.scr === 'phone-team-wait' && /Your team is coming/.test(txt(p))));
  },
  'find-team:1': async () => {
    await until(() => phones.every(p => p.window.Pax.team >= 0 && p.window.Pax.scr === 'phone-team'), 3000);
    const tf = pub('tf'), R = H.Host.R;
    check('one press mixes everyone into teams of about the size chosen in setup', tf && tf.n === 3 && tf.mix === 1 && R.N === 3 && R.loose.length === 0 && R.teams.map(t => t.m.length).sort().join() === '2,2,3', [tf, R.teams.map(t => t.m.length)]);
    check('every phone shows its team as a picture: a circle for each person on it, its own first and in gold', phones.every((p, k) => { const t = p.window.Pax.team, others = phones.filter((o, j) => j !== k && o.window.Pax.team === t).map(o => o.window.Pax.name), tp = Array.from(p.window.document.querySelectorAll('#p-main .teampic .tp')); return q(p, '#p-main h1').textContent === 'Team ' + (t + 1) && /You’re on/.test(txt(p)) && tp.length === others.length + 1 && tp[0].textContent === p.window.Pax.name && tp[0].classList.contains('you') && tp.filter(e => e.classList.contains('you')).length === 1 && others.every(n => tp.some(e => e.textContent === n)) && /Find .+, and sit together\./.test(txt(p)) && row(code, 'r/' + p.window.Pax.me).t === t; }), phones.map(p => txt(p).slice(0, 70)));
    check('the slide gives every team a pane with its people, and the list of names makes way', sAll('.tgrid .tp').length === 3 && sAll('.tgrid .tp').every((c, t) => R.teams[t].m.every(pid => Array.from(c.querySelectorAll('.gn')).some(e => e.textContent === R.pax[pid].n)) && c.querySelector('b').textContent === 'Team ' + (t + 1)) && s1('.hd h2').textContent === 'Find your team.' && H.Host.el.classList.contains('made') && s1('.cnt span').textContent === 'people in 3 teams', sAll('.tgrid .tp').map(c => c.textContent));
    check('a phone\'s foot now names its team', txt(phones[3], '#p-who') === 'Tomás, Team ' + (phones[3].window.Pax.team + 1), txt(phones[3], '#p-who'));
  },
  'teams:0': async () => {
    const R = H.Host.R, m = mate(0), t0 = ph(0);
    check('one device on a team names it, and the name is the team\'s; a team that types nothing has no name yet', R.teams[0].named && R.teams[1].named && !R.teams[2].named && counts.tn === 2 && sAll('.tgrid .tp b').map(b => b.textContent).join() === R.teams.map(t => t.name).join() && R.teams[2].name === 'Team 3' && nextLabel() === 'Name the late teams' && s1('.lv-in').textContent === '2 of 3 teams in', [R.teams.map(t => t.name), s1('.lv-in').textContent]);
    await until(() => /Your team is /.test(txt(m)), 2500);
    click(m.window, q(m, '#p-main [data-act=change]')); type(m.window, q(m, '#p-main input'), 'Contactless'); click(m.window, q(m, '#p-main .go'));
    await until(() => H.Host.R.teams[0].name === 'Contactless' && /Your team is Contactless/.test(txt(t0)), 3000);
    check('anyone on a team can change its answer, and every phone on the team follows', H.Host.R.teams[0].name === 'Contactless' && /Your team is Contactless/.test(txt(t0)) && /Your team is Contactless/.test(txt(m)) && H.Host.R.count('tn') === 2, [H.Host.R.teams[0].name, txt(t0)]);
    /* two teams cannot hold one name */
    await settle();
    const p1 = ph(1), w1 = p1.window, had = H.Host.R.teams[1].name;
    click(w1, q(p1, '#p-main [data-act=change]')); type(w1, q(p1, '#p-main input'), 'contactless!');
    check('a device will not send a name another team already holds, however it is spelled, and says which team has it', q(p1, '#p-main .go').disabled && /Another team is already Contactless\. Choose a different name\./.test(txt(p1)) && !Array.from(w1.document.querySelectorAll('#p-main .loose button')).some(b => /^contactless$/i.test(b.textContent)), txt(p1));
    w1.send('tn', { v: 'CONTACTLESS' }); w1.paxDraw(true);
    await until(() => H.Host.R.taken[1] === 'CONTACTLESS' && /Another team is already Contactless\. Choose a different name\./.test(txt(p1)) && !!q(p1, '#p-main input'), 3000);
    check('if two teams send one name in the same moment, the first keeps it and the second team\'s devices ask for another', H.Host.R.teams[0].name === 'Contactless' && !H.Host.R.teams[1].named && H.Host.R.teams[1].name === 'Team 2' && (pub('sc').x || {})[1] === 'CONTACTLESS' && H.Host.R.count('tn') === 1 && !!q(p1, '#p-main input') && q(p1, '#p-main input').value === '' && /Another team is already Contactless\. Choose a different name\./.test(txt(p1)) && sAll('.tgrid .tp b').map(b => b.textContent).filter(x => /contactless/i.test(x)).length === 1, [H.Host.R.teams.map(t => t.name), pub('sc'), txt(p1)]);
    type(w1, q(p1, '#p-main input'), had); click(w1, q(p1, '#p-main .go'));
    await until(() => H.Host.R.teams[1].name === had && H.Host.R.taken[1] == null, 3000);
    check('a different name puts it right', H.Host.R.teams[1].name === had && H.Host.R.count('tn') === 2 && new Set(H.Host.R.teams.filter(t => t.named).map(t => H.nameKey(t.name))).size === 2, H.Host.R.teams.map(t => t.name));
  },
  'teams:1': async () => {
    const R = H.Host.R, late = pub('late') || {}, nm = R.teams[2].name;
    check('closing the naming gives a team with no name a late one, from the list, and leaves the others alone', R.teams.every(t => t.named) && R.teams[2].late && !R.teams[0].late && H.LATE.includes(nm) && late[2] === nm && Object.keys(late).length === 1 && R.teams[0].name === 'Contactless', [R.teams.map(t => t.name), late]);
    await until(() => onTeam(2).every(p => /Time’s up/.test(txt(p))), 2500);
    check('the late team\'s devices say so, gently, and carry the name from then on', onTeam(2).every(p => p.window.Pax.scr === 'phone-tn-after' && txt(p).includes('Your team didn’t land on a name, so you’re now ' + nm + '.') && txt(p, '#p-who').includes(nm)), onTeam(2).map(p => txt(p)));
    check('every late name fits a team name, and there is one for each of twenty teams', H.LATE.length >= 20 && new Set(H.LATE.map(x => x.toLowerCase())).size === H.LATE.length && H.LATE.every(x => x.length <= H.LIM.name));
  },
  'open-div:0': () => check('the opener kept from Reimagine Work plays on the same panes as the rest, with no talk of lights to win', /We think in\s*straight lines/.test(H.Host.el.textContent) && !!s1('.pane .veil') && !!s1('svg.twoln') && !/\b(a light|lights?) for\b|brightest/i.test(H.DECK.slice(H.IX['open-div'], H.IX.ready + 1).map(x => x.h + sayOf(x) + facOf(x)).join(' '))),
  'pond-ask:0': () => {
    check('a guess is made alone: the band says so, and its mark is gold because the devices are open', s1('.band.act').getAttribute('data-who') === 'solo' && s1('.band .who').textContent === 'On your own.' && s1('.band.act').classList.contains('open') && nextLabel() === 'Show the answers');
    check('everyone\'s guess is in, counted by person', counts.pond === 7 && s1('.lv-in').textContent === '7 of 7 in' && /^Locked in: [A-Z][a-z]+ \d+\.$/.test(q(phones[0], '#p-main h1').textContent), [s1('.lv-in').textContent, txt(phones[0])]);
  },
  'pond-ask:1': () => check('before the answer, every guess lands on the slide as a dot along the year, the band steps aside, and each phone says to look up', sAll('.guess.pads .gs-dot').length === 7 && s1('.gs-n').textContent === '7 guesses' && s1('.band.act').classList.contains('shut') && s1('.band .clk').textContent === '' && phones.every(p => p.window.Pax.scr === 'phone-pond-after' && /Look up at the big screen\./.test(txt(p)) && /You said /.test(txt(p))), [sAll('.guess .gs-dot').length, s1('.band.act').className]),
  'pond-reveal:0': async () => {
    check('the answer shows the last week of the year as seven circles, each twice the one before', sAll('.week .wkd').length === 7 && sAll('.week .wkd b').map(e => e.textContent).join() === 'Dec 25,Dec 26,Dec 27,Dec 28,Dec 29,Dec 30,Dec 31' && sAll('.week .wkd.first').length === 1 && /Christmas Day\./.test(s1('h2').textContent));
    H.next(); await sleep(30); const w = H.Host.R.win.pond.t; await until(() => phones.every(p => p.window.Pax.scr === 'phone-rv-pond' && /closest/.test(txt(p))), 3000);
    check('the pond reveal names the closest team', s1('.won-t').textContent === tname(w) && s1('.won').classList.contains('visible'), s1('.won-t').textContent);
    check('a phone shows the answer, its own guess, its team\'s average and who was closest, and nobody is given a point for it', phones.every(p => /December 25/.test(txt(p)) && /You said /.test(txt(p)) && /Your team’s average: /.test(txt(p)) && (p.window.Pax.team === w ? /Your team was the closest\./.test(txt(p)) : txt(p).includes(tname(w) + ' was the closest.')) && !/light for/.test(txt(p))) && pub('res').pond === w && !('tot' in (pub('sc') || {})), [txt(phones[0]), pub('sc')]);
  },
  'one-percent:0': () => check('“1% is halfway” grows eight circles from 1% to 100%', sAll('.pcts .pct').length === 8 && sAll('.pcts .pct b').map(e => e.textContent).join() === '1%,2%,4%,8%,16%,32%,64%,100%' && sAll('.pcts .pct.last').length === 1),
  'six-curves:0': () => check('the six charts from Reimagine Work are in, after “1% is halfway”, on a pane of their own', H.DECK[H.Host.i - 1].id === 'one-percent' && sAll('.cv').length === 6 && !!s1('.pane.full .veil')),
  'process:0': async () => {
    check('the method arrives in two beats: first only the title', sAll('.qs3.fragment.visible').length === 0 && sAll('.as5.fragment.visible').length === 0 && H.Host.groups.length === 2 && !s1('.dim'), H.Host.groups.length);
    H.next(); await sleep(20);
    check('the first press shows the three questions, each on one line with one line under it', sAll('.qs3.fragment.visible').length === 1 && sAll('.as5.fragment.visible').length === 0 && sAll('.q3 b').map(b => b.textContent).join('|') === 'Isn’t there a better way?|Why does this exist?|How else might we…?' && sAll('.q3 span').map(b => b.textContent).join('|') === 'Find something worth fixing|Find its real purpose|Turn it into a question' && H.DECK[H.Host.i].id === 'process');
    H.next(); await sleep(20);
    check('the second adds the four actions, each with its own drawn icon and two words under it, and there is no fifth', sAll('.as5.fragment.visible').length === 1 && sAll('.a5 b').map(b => b.textContent).join('|') === 'Reimagine it|Map it|Automate it|Share it' && sAll('.a5 span').map(b => b.textContent).join('|') === 'Many answers|Step by step|With care|Get feedback' && sAll('.a5 svg').length === 4 && sAll('.a5').length === 4 && !/Judge it/.test(html));
  },
  'phase-2:0': () => check('a divider opens the questions, and reads as one sentence', /Find an opportunity\s*to improve value/.test(s1('h2').textContent) && s1('.lede').textContent === 'in three questions' && H.Host.el.classList.contains('turn')),
  'q1:0': () => check('each question is taught on its own slide first: question 1 has a pair of eyes that roll, and a row of dots says where the session is', /Isn’t there/.test(s1('h2').textContent) && sAll('.eyes i').length === 2 && /gl-roll/.test(html) && sAll('.egs li').length === 6 && s1('.rail').getAttribute('aria-label') === 'Question 1, step 1 of 7' && sAll('.rail i').length === 7 && sAll('.rail i.on').length === 1 && !s1('.band') && !s1('.qn'), s1('.rail').getAttribute('aria-label')),
  'q1-work:0': async () => {
    openCheck('eye', 'That’s your team’s eye-roller.', 'Talk first. Then one device names it.');
    const r0 = row(code, 'a/eye/' + ph(0).window.Pax.me), m = mate(1);
    check('an eye-roller is one line, with nothing to choose first', r0.v === EYE[0] && !('k' in r0) && !/kindset|data-act="kind-/.test(html), r0);
    click(m.window, q(m, '#p-main [data-act=change]')); await until(() => q(m, '#p-main textarea'), 1500);
    check('a teammate who taps Change gets the answer back in the field', q(m, '#p-main textarea').value === EYE[1] && m.window.Pax.scr === 'phone-eye', q(m, '#p-main textarea') && q(m, '#p-main textarea').value);
    type(m.window, q(m, '#p-main textarea'), 'The Monday call that could be an email'); click(m.window, q(m, '#p-main .go'));
    await until(() => H.Host.R.of('eye', 1).v === 'The Monday call that could be an email' && txt(ph(1)).includes('could be an email'), 3000);
    check('and the change is the team\'s answer on the stage and on the first typist\'s device, still one answer for the team', H.Host.R.of('eye', 1).who === m.window.Pax.name && H.Host.R.count('eye') === 3 && txt(ph(1)).includes('could be an email'), [H.Host.R.of('eye', 1), txt(ph(1))]);
  },
  'q1-work:1': async () => {
    wallCheck('eye', 'What makes us roll our eyes', 3);
    check('the wall carries what the teams typed', wallText().some(t => t.includes(EYE[0])) && wallText().some(t => t.includes('could be an email')) && wallText().some(t => t.includes(EYE[2])), wallText());
    const c = sAll('.wall .wcard')[1], col = (c.className.match(/\bc[0-3]\b/) || [''])[0]; click(H, c);
    await until(() => q(hostDom, '#spot').classList.contains('on') && pub('spot') && onTeam(pub('spot').t).every(p => q(p, '#p-spot').classList.contains('on')), 3000);
    const st = pub('spot').t;
    check('a tap on a pane puts it up large in the same colour, with its team, and tells that team\'s devices and no others', q(hostDom, '#spot').classList.contains('on') && !!col && q(hostDom, '#spot .spot-card').classList.contains(col) && col === 'c' + (st % 4) && q(hostDom, '#spot .spot-by').textContent === tname(st) && pub('spot').on === 1 && phones.every(p => q(p, '#p-spot').classList.contains('on') === (p.window.Pax.team === st)), [q(hostDom, '#spot .spot-card').className, col, st, phones.map(p => q(p, '#p-spot').classList.contains('on'))]);
    key(H, 'Escape'); await until(() => phones.every(p => !q(p, '#p-spot').classList.contains('on')), 3000);
    check('Escape takes it down again, and the pane stays marked', !q(hostDom, '#spot').classList.contains('on') && pub('spot').on === 0 && sAll('.wall .wcard.star').length === 1 && phones.every(p => !q(p, '#p-spot').classList.contains('on')));
  },
  'q2:0': async () => {
    const n0 = sAll('.rung.pick.visible').length; H.next(); await sleep(15);
    check('question 2 is taught with one worked example, and one press marks the line that is its real purpose', n0 === 0 && sAll('.rung').length === 3 && sAll('.rung.pick.visible').length === 1 && /help them see where deals are getting stuck/.test(s1('.rung.pick').textContent) && s1('.rung.pick .pk').textContent === 'Its real purpose' && /the value this work is meant to create/.test(s1('.defn.fragment.visible').textContent) && H.DECK[H.Host.i].id === 'q2');
  },
  'q2-work:0': () => {
    check('question 2 runs the same way: one block, with the devices open as the slide arrives', s1('.band.act').classList.contains('open') && s1('.band .do').textContent === 'Talk first. Then one device asks why.' && !H.DECK[H.Host.i].cue.tk && nextLabel() === 'Show the answers' && counts.why === 3 && s1('.lv-in').textContent === '3 of 3 teams in', [s1('.band .do').textContent, nextLabel(), counts.why]);
    const R = H.Host.R, p0 = ph(0), m0 = mate(0);
    check('a team asks “in order to?” as often as it needs, then picks the line that is its real purpose', R.of('why', 0).c.join('|') === WHY[0].join('|') && R.of('why', 0).k === 1 && R.of('why', 0).v === WHY[0][1] && R.of('why', 1).c.length === 3 && R.of('why', 1).k === 1 && R.of('why', 1).v === WHY[1][1] && R.of('why', 2).c.length === 1 && R.of('why', 2).k === 0, R.items.why);
    check('the pick shows on every device on the team, with who captured it and a way to change it', [p0, m0].every(p => /That’s its real purpose\./.test(txt(p)) && txt(p).includes(cap1(WHY[0][1])) && !!q(p, '#p-main [data-act=change]')) && txt(m0).includes(p0.window.Pax.name + ' captured it.') && txt(ph(2)).includes('Check spending'), [txt(p0), txt(m0)]);
  },
  'q2-work:1': async () => {
    wallCheck('why', 'What it’s really for', 3);
    check('each pane names the eye-roller it came from and gives the purpose the team picked', sAll('.wall .wcard').every(c => c.querySelector('h4') && c.querySelector('q')) && wallText().some(t => t.includes(EYE[0]) && t.includes(cap1(WHY[0][1]))) && wallText().some(t => t.includes('Check spending')) && !wallText().some(t => t.includes(WHY[1][2])), wallText());
    click(H, sAll('.wall .wcard').find(c => c.textContent.includes(cap1(WHY[1][1])))); await until(() => q(hostDom, '#spot').classList.contains('on'), 2000);
    check('a purpose put up large shows the whole chain that led to it, with the line the team picked standing out', H.document.querySelectorAll('#spot .spot-c').length === 2 && H.document.querySelectorAll('#spot .spot-t').length === 1 && q(hostDom, '#spot .spot-t').textContent === 'in order to ' + WHY[1][1] && !!q(hostDom, '#spot .spot-h') && /We do this in order to/.test(q(hostDom, '#spot').textContent), q(hostDom, '#spot').textContent);
    click(H, q(hostDom, '#spot [data-act=spot-close]')); await sleep(30);
  },
  'q3:0': async () => {
    H.next(); await sleep(15);
    check('question 3 is “How else might we help who to what?”, and its example follows suit', sAll('.craft .cw').map(e => e.textContent).join('|') === 'How else might we help|to|?' && sAll('.craft .cf').map(e => e.textContent).join('|') === 'who it’s for|get the value it’s meant to create' && s1('.eg.fragment.visible').textContent === 'How else might we help sales leaders to see where deals are getting stuck?');
  },
  'q3-work:0': () => {
    check('question 3 opens the devices at once too', s1('.band.act').classList.contains('open') && s1('.band .do').textContent === 'Talk first. Then one device: your question.' && nextLabel() === 'Show the answers' && counts.hmw === 3);
    check('the two parts read back as one question', H.Host.R.of('hmw', 0).v === 'How else might we help our project leaders to spot risks early?' && H.Host.R.of('hmw', 2).v === 'How else might we help finance and the people who spend to trust what teams buy?' && txt(ph(0)).includes('How else might we help our project leaders to spot risks early?') && /That’s your team’s question\./.test(txt(mate(0))), H.Host.R.items.hmw.map(x => x.v));
  },
  'q3-work:1': () => { wallCheck('hmw', 'Our questions', 3); check('every pane is a question in the one form', sAll('.wall .wcard q').every(e => /^How else might we help .+ to .+\?$/.test(e.textContent)), sAll('.wall .wcard q').map(e => e.textContent)); },
  'phase-3:0': () => check('a divider opens the actions, and its note says this is the place for a break', /Create a possible solution\s*to enhance value/.test(s1('h2').textContent) && s1('.lede').textContent === 'with four actions' && /break/.test(facOf(H.DECK[H.Host.i]))),
  'imagine:0': () => check('Reimagine it, the first action, shows the four prompts that stretch thinking: one lead-in, and four short endings, each with a picture', s1('.could').textContent === 'Could we make this…' && sAll('.stretch li').length === 4 && sAll('.stretch li').every(li => /^…/.test(li.textContent) && /\?$/.test(li.textContent) && !!li.querySelector('svg.pic')) && sAll('.stretch li b').map(b => b.textContent.replace(/\u2060/g, '')).join('|') === '…ridiculously easy?|…more meaningful?|…something to look forward to?|…unnecessary?' && /^Come up with many answers to your “How else might we…\?” question\.$/.test(s1('.lede').textContent) && /Reimagine it\./.test(s1('h2').textContent) && s1('.rail').getAttribute('aria-label') === 'Reimagine it, step 4 of 7', [s1('h2').textContent, s1('.rail').getAttribute('aria-label')]),
  'imagine-work:0': () => openCheck('idea', 'That’s your top idea.', 'Talk first. Then one device: your top idea.'),
  'imagine-work:1': () => { wallCheck('idea', 'Our top ideas', 3); check('the ideas are the ones typed', IDEA.every(x => wallText().some(t => t.includes(x))), wallText()); },
  'map:0': () => check('Map it asks for the way the user experiences the idea in 3-8 steps, and shows four blank step cards between a start and an end, with no card marked out', /Map it\./.test(s1('h2').textContent) && s1('.lede').textContent === 'Describe the way your user experiences your idea in 3-8 steps.' && sAll('.sboard .sbx').length === 4 && sAll('.sboard .sbx').every(e => e.textContent === '' && !e.classList.contains('key')) && sAll('.ends span').map(e => e.textContent).join('|') === 'Start|End' && s1('.rail').getAttribute('aria-label') === 'Map it, step 5 of 7' && !/delivers the value/.test(H.DECK[H.Host.i].h + sayOf(H.DECK[H.Host.i]) + facOf(H.DECK[H.Host.i])), [s1('.lede').textContent, sAll('.sboard .sbx').length]),
  'map-work:0': () => {
    openCheck('map', 'Those are your steps.', 'Talk first. Then one device lists the steps.');
    check('one device lists the team\'s steps, one at a time, and every device on the team shows them in order', H.Host.R.of('map', 0).s.join('|') === STEPS[0].join('|') && H.Host.R.of('map', 2).s.length === 3 && Array.from(mate(0).window.document.querySelectorAll('#p-main .story li span')).map(e => e.textContent).join('|') === STEPS[0].join('|'), H.Host.R.items.map);
  },
  'map-work:1': async () => {
    wallCheck('map', 'Our ideas, step by step', 3);
    check('each pane is a team\'s list of steps, in order', sAll('.wall .wcard.sb').length === 3 && sAll('.wall .wcard .story li').length === 12 && STEPS[1].every(x => wallText().some(t => t.includes(x))), sAll('.wall .wcard .story li').length);
    click(H, sAll('.wall .wcard')[0]); await until(() => q(hostDom, '#spot').classList.contains('on'), 2000);
    check('a list of steps put up large shows every step', H.document.querySelectorAll('#spot .story li').length >= 3 && !!q(hostDom, '#spot .spot-by'), q(hostDom, '#spot').textContent);
    click(H, q(hostDom, '#spot [data-act=spot-close]')); await sleep(30);
  },
  'peak-story:0': async () => {
    const n0 = sAll('.fragment.visible').length; H.next(); await sleep(15);
    check('Build a peak, switched on from More, follows Share it and opens with a question for the room, told on dark glass, and one press adds what it shows', n0 === 0 && s1('.ask1').textContent === 'What’s a memorable moment from a flight you’ve been on?' && H.Host.el.classList.contains('story') && sAll('.fragment.visible').length === 1 && /colour the whole memory/.test(H.Host.el.textContent) && H.DECK[H.Host.i].id === 'peak-story' && H.partOf(H.Host.i) === 'Build a peak' && !s1('.rail'));
  },
  'peak-study:0': async () => {
    const n0 = sAll('.fragment.visible').length; H.next(); await sleep(15); const n1 = sAll('.fragment.visible').length; H.next(); await sleep(15);
    check('the two patients are drawn minute by minute: one press marks the worst moment and the end on each, the next gives the finding', n0 === 0 && n1 === 2 && sAll('.fragment.visible').length === 3 && sAll('svg.pts .ln').length === 2 && sAll('svg.pts .mk').length === 4 && sAll('svg.pts text.pn').map(e => e.textContent).join() === 'Patient A,Patient B' && sAll('svg.pts text.pm').map(e => e.textContent).join() === '8 minutes,24 minutes' && /Patient A rated it much worse/.test(s1('.lede.fragment.visible').textContent) && H.DECK[H.Host.i].id === 'peak-study', [n0, n1]);
  },
  'peak-rule:0': async () => {
    const n = [sAll('.fragment.visible').length]; for (let i = 0; i < 4; i++) { H.next(); await sleep(15); n.push(sAll('.fragment.visible').length); }
    check('the rule arrives one move at a time: fix the worst moment, leave the small potholes, build a peak, end well', n.join() === '0,1,2,3,4' && sAll('svg.jr text').map(e => e.textContent).join('|') === 'Fix the worst moment first|You’re already on it: that’s your eye-roller|Leave the small potholes for now|Build a peak|End well' && H.DECK[H.Host.i].id === 'peak-rule', n);
  },
  'peak-work:0': async () => {
    check('the slide offers two things to add, and only two: a peak, or a better ending', sAll('.duo .optn b').map(e => e.textContent).join('|') === 'A peak|A better ending' && s1('.band .do').textContent === 'Talk first. Then one device: your peak.' && s1('.band.act').classList.contains('open') && counts.peak === 3);
    const R = H.Host.R;
    check('a team builds a peak on one of its own steps, or betters the ending, and says what happens there', R.of('peak', 0).m === 0 && R.of('peak', 0).i === PAT[0] && R.of('peak', 1).m === 1 && R.of('peak', 1).i === -1 && R.of('peak', 2).m === 0 && R.of('peak', 2).i === PAT[2] && txt(ph(1)).includes('A better ending: ' + PEAK[1]) && txt(ph(0)).includes('A peak: ' + PEAK[0]) && R.of('peak', 0).st === STEPS[0][PAT[0]] && R.of('peak', 1).st === '', R.items.peak);
    check('the steps a team chose from are its new workflow, without any step it took out, and every device on the team shows what was added and the step it sits on: nothing is drawn back onto the workflow', /Added\./.test(txt(mate(0))) && txt(mate(0)).includes('At this step: ' + STEPS[0][PAT[0]]) && !mate(0).window.document.querySelector('#p-main .story') && /Added\./.test(txt(ph(1))) && !/At this step/.test(txt(ph(1))) && H.Host.R.of('mov', 0).rows.every(r => !('pk' in r)) && JSON.stringify(row(code, 'a/mov/' + ph(0).window.Pax.me)) === movBefore, [txt(mate(0)), txt(ph(1))]);
    /* with time left, a team adds the other kind too */
    { const p0 = mate(0), w0 = p0.window, also = () => q(p0, '#p-main [data-act=also]'), labels = [also() && also().textContent, q(ph(1), '#p-main [data-act=also]') && q(ph(1), '#p-main [data-act=also]').textContent].join('|');
      click(w0, also()); await until(() => q(p0, '#p-main textarea') && !q(p0, '#p-main textarea').readOnly, 3000);
      const tabs = Array.from(w0.document.querySelectorAll('#p-main .row.two button')).map(b => b.textContent + ':' + b.getAttribute('aria-pressed') + (b.classList.contains('has') ? ':has' : '')).join('|'), box0 = q(p0, '#p-main textarea').value, mine = /You’re typing for your team\./.test(txt(p0));
      check('a team that has added one kind is offered the other: “Add a better ending too” after a peak, “Add a peak too” after a better ending. A tap takes the typing and opens the other kind with an empty box, and the kind already added keeps its words', labels === 'Add a better ending too|Add a peak too' && tabs === 'A peak:false:has|A better ending:true' && box0 === '' && mine && /\.row\.two \.ghost\.has::after/.test(html), [labels, tabs, box0, mine]);
      type(w0, q(p0, '#p-main textarea'), BOTH); click(w0, q(p0, '#p-main .go'));
      await until(() => H.Host.R.of('peak', 0) && H.Host.R.of('peak', 0).o && /A better ending: /.test(txt(ph(0))) && /A better ending: /.test(txt(p0)), 3000);
      const a = H.Host.R.of('peak', 0), seen = [ph(0), p0].map(x => txt(x));
      check('the team now has both, the peak first and the better ending second, on every device on the team, and nothing more is offered', a.m === 0 && a.v === PEAK[0] && a.i === PAT[0] && a.st === STEPS[0][PAT[0]] && JSON.stringify(a.o) === JSON.stringify({ m: 1, v: BOTH, i: -1, st: '' }) && seen.every(t => /Added\./.test(t) && t.includes('At this step: ' + STEPS[0][PAT[0]]) && t.indexOf('A peak: ' + PEAK[0]) < t.indexOf('A better ending: ' + BOTH) && t.indexOf('A peak: ' + PEAK[0]) >= 0) && !also() && !q(ph(0), '#p-main [data-act=also]') && !!q(ph(1), '#p-main [data-act=also]') && counts.peak === 3 && JSON.stringify(row(code, 'a/mov/' + ph(0).window.Pax.me)) === movBefore, [a, seen]); }
  },
  'peak-work:1': () => { wallCheck('peak', 'What we’ll add', 3); check('each pane says which of the two it is, and the team that added both has both on its pane, the peak first', sAll('.wall .wcard h4').map(e => e.textContent).sort().join('|') === 'A better ending|A better ending|A peak|A peak' && sAll('.wall .wcard.twopart').length === 1 && sAll('.wall .wcard.twopart h4').map(e => e.textContent).join('|') === 'A peak|A better ending' && sAll('.wall .wcard.twopart q').map(e => e.textContent).join('|') === PEAK[0] + '|' + BOTH && sAll('.wall .wcard.twopart b')[0].textContent === H.Host.R.teams[0].name && !/\.wcard\.duo/.test(html), sAll('.wall .wcard h4').map(e => e.textContent)); },
  'automate:0': async () => {
    const n0 = sAll('.fragment.visible').length; H.next(); await sleep(15);
    check('Automate it (with care) asks “Do the following bother you?” on the first press', n0 === 0 && /You’ve just designed a much better human experience\./.test(H.Host.el.textContent) && s1('.ask2.fragment.visible').textContent === 'Do the following bother you?' && H.DECK[H.Host.i].id === 'automate');
  },
  'mind-ask:0': () => {
    check('the cards are swiped alone: the band and every device say so, and the slide says which way is which', s1('.band.act').getAttribute('data-who') === 'solo' && s1('.band .who').textContent === 'On your own.' && /Left if you’re fine with it\. Right if you mind\./.test(H.Host.el.textContent) && sAll('.fan .fcard').length === 3 && nextLabel() === 'Next');
    check('everyone swiped all eight, counted by person, and nobody\'s own swipes are anywhere but their own row', counts.mind === 7 && s1('.lv-in').textContent === '7 of 7 in' && rowsWith(code, 'a/mind/') === 7 && row(code, 'a/mind/' + phones[0].window.Pax.me).m.join('') === '00011111' && row(code, 'a/mind/' + phones[1].window.Pax.me).m.join('') === '00001111' && phones.every(p => /That’s all eight\./.test(txt(p))), [counts.mind, s1('.lv-in').textContent, row(code, 'a/mind/' + phones[0].window.Pax.me)]);
  },
  'mind-split:0': async () => {
    await until(() => phones.every(p => p.window.Pax.scr === 'phone-rv-mind' && p.window.document.querySelectorAll('#p-main .sp .sp-r').length === 8), 3000);
    const R = H.Host.R, rows = sAll('.dv-r'), pc = rows.map(x => [x.querySelector('.dv-n.a').textContent, x.querySelector('.dv-n.b').textContent]);
    check('“Where we split” shows each card with the share who were fine on the left and the share who minded on the right, as the cards were swiped', sAll('.dvhead p').map(e => e.textContent).join('|') === 'Fine by me|Minded' && rows.length === 8 && R.mind.n === 7 && R.mind.pct.join() === '0,0,0,43,100,100,100,100' && pc[0].join() === '100%,0%' && pc[3].join() === '57%,43%' && pc[7].join() === '0%,100%' && rows[3].querySelector('.dv-t').textContent === H.CARDS[3] && rows[3].querySelector('.dv-w.a i').style.width === '57%' && rows[3].querySelector('.dv-w.b i').style.width === '43%', [R.mind.pct, pc]);
    check('the card nearest an even split is the one marked', rows.filter(x => x.classList.contains('near')).length === 1 && rows[3].classList.contains('near'));
    check('each device shows the same chart as the big screen, fine on the left and minded on the right, with a dot on the side its own person chose', phones.every(p => { const rs = Array.from(p.window.document.querySelectorAll('#p-main .sp .sp-r')); return /Where we split\./.test(txt(p)) && rs.map(r => r.querySelector('p').textContent).join('|') === rows.map(r => r.querySelector('.dv-t').textContent).join('|') && rs.every((r, i) => r.querySelector('.sp-b em').textContent === pc[i][0] && r.querySelector('.sp-b em:last-child').textContent === pc[i][1] && r.querySelector('i.a u').style.width === pc[i][0] && r.querySelector('i.b u').style.width === pc[i][1]) && rs.filter(r => r.classList.contains('me-a') || r.classList.contains('me-b')).length === 8; }) && Array.from(phones[0].window.document.querySelectorAll('#p-main .sp .sp-r')).map(r => r.classList.contains('me-b') ? 1 : 0).join('') === '00011111' && pub('res').mind.join() === R.mind.pct.join() && !q(phones[0], '#p-main .bars'), [txt(phones[0]).slice(0, 140), pub('res')]);
  },
  'ump-ask:0': async () => {
    await until(() => phones.every(p => p.window.Pax.scr === 'phone-ump' && p.window.Pax.mine.ump), 3000);
    check('before baseball, one question for everyone, alone: the referee keeps getting calls wrong, so do you mind if AI takes over?', H.IX['ump-ask'] === H.IX.mlb - 1 && H.IX['mind-split'] === H.IX['ump-ask'] - 1 && s1('.band.act').getAttribute('data-who') === 'solo' && s1('.band .do').textContent === 'Fine by me, or I mind? One tap.' && /The referee keeps getting big calls wrong/.test(s1('.tell .lede').textContent) && s1('.tell .askq').textContent === 'Do you mind if AI takes over?' && !!s1('svg.art') && !H.Host.el.classList.contains('counted') && s1('.umpbar p.a b').textContent === '' && counts.ump === 7 && nextLabel() === 'Show the answers', [s1('.band .do').textContent, counts.ump, nextLabel()]);
    check('each device asks it with two buttons, keeps the one tapped pressed, and lets its person change it', phones.every((p, k) => /Do you mind if AI takes over\?/.test(txt(p)) && p.window.document.querySelectorAll('#p-main .pickone .ghost').length === 2 && q(p, '#p-main [data-act=' + (k % 3 === 0 ? 'mind' : 'fine') + ']').getAttribute('aria-pressed') === 'true' && /Tap the other one to change it\./.test(txt(p)) && /Nobody sees your answer\./.test(txt(p))) && row(code, 'a/ump/' + phones[0].window.Pax.me).m === 1 && row(code, 'a/ump/' + phones[1].window.Pax.me).m === 0, txt(phones[0]));
  },
  'ump-ask:1': async () => {
    await until(() => phones.every(p => p.window.Pax.scr === 'phone-ump-after'), 3000);
    const R = H.Host.R;
    check('one press shows how the room split, and every device says what its person said and the share who would mind', H.Host.el.classList.contains('counted') && R.ump.n === 7 && R.ump.mind === 3 && R.ump.pct === 43 && s1('.umpbar p.a b').textContent === '57%' && s1('.umpbar p.b b').textContent === '43%' && s1('.umpbar .ub i.a').style.width === '57%' && s1('.umpbar .ub i.b').style.width === '43%' && pub('res').ump === 43 && pub('res').un === 7 && phones.every(p => /Look up at the big screen\./.test(txt(p)) && /43% of us would mind\./.test(txt(p))) && /You said: I mind\./.test(txt(phones[0])) && /You said: fine by me\./.test(txt(phones[1])), [R.ump, txt(phones[0])]);
  },
  'friction:0': async () => {
    const n0 = sAll('.find.fragment.visible').length; H.next(); await sleep(15); H.next(); await sleep(15);
    check('“Some friction is doing a job” gives its three reasons one press at a time, with its sources', n0 === 0 && sAll('.find').length === 3 && sAll('.find.fragment.visible').length === 2 && sAll('.find-n').map(e => e.textContent).join('|') === 'People would miss it|It keeps us sharp|We love it' && /Christensen, 2016/.test(s1('.src').textContent) && H.DECK[H.Host.i].id === 'friction');
  },
  'mlb:0': async () => {
    const n0 = sAll('.tale li.fragment.visible').length; H.next(); await sleep(15);
    check('baseball comes first of the two stories, before the three reasons friction can be doing a job, one line to a press on dark glass: a tale of invention', H.IX.mlb < H.IX.friction && !!s1('svg.art') && n0 === 0 && /Major League Baseball/.test(s1('.tell h2').textContent) && /A tale of invention/.test(s1('.tell h2 span').textContent) && sAll('.tale li').length === 5 && sAll('.tale li.fragment.visible').length === 1 && H.Host.el.classList.contains('story') && H.IX.mlb < H.IX.tesla && H.DECK[H.Host.i].id === 'mlb');
  },
  'tesla:0': () => check('then Tesla, told as far as the robot that kept failing', /Tesla Model 3/.test(s1('.tell h2').textContent) && /A tale of subtraction/.test(H.Host.el.textContent) && sAll('.tale li').length === 3 && /What would you try first\?/.test(H.Host.el.textContent) && !!s1('svg.art') && !/Why does this pad exist/.test(H.Host.el.textContent)),
  'tesla-order:0': () => {
    check('the three things Tesla could try are put in order, alone: they are on the slide and on every device', s1('.band.act').getAttribute('data-who') === 'solo' && s1('.band .do').textContent === 'Drag them into the order you’d try them.' && s1('.opts').tagName === 'UL' && sAll('.opts li').length === 3 && sAll('.opts li span').map(e => e.textContent).join('|') === H.QUIZ.join('|') && !/\d/.test(s1('.opts').textContent) && s1('.tell .lede').textContent === 'What would you try first?' && nextLabel() === 'Show the order', [s1('.band .do').textContent, nextLabel()]);
    check('everyone put the three in order and locked it in, and the slide shows no shares yet', counts.ord === 7 && s1('.lv-in').textContent === '7 of 7 in' && sAll('.opts li em').every(e => e.textContent === '') && !H.Host.el.classList.contains('counted') && phones.every(p => p.window.document.querySelectorAll('#p-main .sort.ordl > li').length === 3 && /Drag to change it, then lock it in again\./.test(txt(p)) && q(p, '#p-main [data-act=lock]').disabled && q(p, '#p-main [data-act=lock]').textContent === 'Locked in') && row(code, 'a/ord/' + phones[0].window.Pax.me).o.join() === '0,2,1' && row(code, 'a/ord/' + phones[2].window.Pax.me).o.join() === '2,0,1', [counts.ord, sAll('.opts li em').map(e => e.textContent)]);
    check('each device lists the three in its own person\'s order, first at the top, with a handle on each row and no numbers', Array.from(phones[1].window.document.querySelectorAll('#p-main .sort.ordl > li > span')).map(b => b.textContent).join('|') === [H.QUIZ[1], H.QUIZ[0], H.QUIZ[2]].join('|') && phones[1].window.document.querySelectorAll('#p-main .sort.ordl .grip').length === 3 && !/\d/.test(q(phones[1], '#p-main .sort.ordl').textContent) && /first at the top/.test(txt(phones[1])), txt(phones[1]));
  },
  'tesla-order:1': async () => {
    const p = phones[0]; await until(() => phones.every(x => x.window.Pax.scr === 'phone-ord-after'), 3000);
    const R = H.Host.R, em = sAll('.opts li em').map(e => e.textContent);
    check('one press shows the share who would try each one first, with the one most would start with marked', H.Host.el.classList.contains('counted') && R.ord.n === 7 && R.ord.c.join() === '3,2,2' && em.join() === '43%,29%,29%' && sAll('.opts li.top').length === 1 && sAll('.opts li')[0].classList.contains('top') && sAll('.opts li').map(li => li.style.order).join() === '0,1,2' && s1('.opts li u').style.width === '43%' && /would try each one first/.test(s1('.ofoot').textContent), [R.ord, em]);
    check('and every device says to look up, with what its own person would try first', phones.every(x => /Look up at the big screen\./.test(txt(x)) && /You’d first: /.test(txt(x))) && txt(p).includes('You’d first: ' + H.QUIZ[0].charAt(0).toLowerCase() + H.QUIZ[0].slice(1) + '.'), txt(p));
  },
  'tesla-reveal:0': async () => {
    await until(() => phones.every(x => x.window.Pax.scr === 'phone-rv-ord'), 3000);
    H.next(); await sleep(15); H.next(); await sleep(15);
    check('the answer is none of the three: someone asked why the pad existed', /why does this pad exist anyway\?/.test(H.Host.el.textContent) && sAll('.tale li').length === 3 && sAll('.tale li.fragment.visible').length === 2 && /Tesla deleted the pad, the step and the robot\./.test(H.Host.el.textContent));
    check('every device says so, with what its person would have tried first and how many agreed', phones.every(x => /None of the three\./.test(txt(x)) && /Tesla deleted the pad, the step and the robot\./.test(txt(x))) && txt(phones[0]).includes('So would 43% of us.') && txt(phones[1]).includes('You’d first: give up on automating this step, and use people. So would 29% of us.'), txt(phones[1]));
  },
  'cut-idea:0': async () => {
    H.next(); await sleep(15); H.next(); await sleep(15);
    check('“Automate a pointless step and you keep it forever”: the line with the step automated, the line with it deleted, and the question the day started with', sAll('.proc').length === 2 && sAll('.proc')[0].querySelectorAll('.pstep').length === 7 && sAll('.proc')[1].querySelectorAll('.pstep').length === 6 && sAll('.pstep.auto').length === 1 && s1('.rule1.fragment.visible').textContent === 'It’s the question you started with: why does this exist?');
  },
  'moves:0': async () => {
    const n0 = sAll('.mv.fragment.visible').length; for (let i = 0; i < 3; i++) { H.next(); await sleep(15); }
    check('the four moves follow the stories: Subtract first, and the other three one press at a time', n0 === 0 && sAll('.mv').length === 4 && sAll('.mv.fragment.visible').length === 3 && sAll('.mv b').map(b => b.textContent).join('|') === 'Subtract|Shrink|Amplify|Invent' && H.DECK[H.Host.i].id === 'moves', [n0, sAll('.mv.fragment.visible').length]);
  },
  'automate-work:0': () => {
    check('the four moves stay up while each team changes its steps on a device', sAll('.mv').length === 4 && s1('.band .do').textContent === 'Talk first. Then one device: the new steps.' && s1('.band.act').classList.contains('open') && counts.mov === 3 && nextLabel() === 'Show the answers');
    const R = H.Host.R;
    check('a team makes a move on one of its own steps and can add a step that is new', R.of('mov', 0).rows.map(r => r.m).join() === '1,-1,-1,-1,-1,-1' && R.of('mov', 0).rows.filter(r => r.o < 0).map(r => r.t).join() === FRESH[0] && R.of('mov', 1).rows[0].m === 0 && R.of('mov', 2).rows[0].m === 2 && R.of('mov', 2).rows.every(r => r.o >= 0) && Array.isArray(row(code, 'a/mov/' + ph(0).window.Pax.me).f) && !rowsWith(code, 'a/chg/') && !rowsWith(code, 'a/peak/'), R.items.mov);
    check('every device on the team shows the new workflow: the move on its step and the new step, with no mark for a peak or an ending', (() => { const a = Array.from(mate(0).window.document.querySelectorAll('#p-main .story li')), b = Array.from(ph(1).window.document.querySelectorAll('#p-main .story li')); return /That’s your new workflow\./.test(txt(mate(0))) && a.length === 6 && a[0].classList.contains('m1') && /Shrink/.test(a[0].textContent) && a[5].classList.contains('m3') && a[5].textContent.includes(FRESH[0]) && b[0].classList.contains('m0') && a.concat(b).every(x => !x.classList.contains('pk') && !x.classList.contains('en')) && !/Peak|ending/i.test(txt(mate(0)) + txt(ph(1))); })(), txt(mate(0)));
  },
  'automate-work:1': async () => {
    wallCheck('mov', 'Our new workflows', 3);
    check('each pane is a team\'s new workflow: a subtracted step struck through, a new step marked, and no peak or ending marked on any of them', sAll('.wall .wcard.sb').length === 3 && sAll('.wall .wcard .story li.m0').length === 1 && sAll('.wall .wcard .story li.m1').length === 1 && sAll('.wall .wcard .story li.m2').length === 1 && sAll('.wall .wcard .story li.m3').length === 2 && sAll('.wall .wcard .story li.pk').length === 0 && sAll('.wall .wcard .story li.en').length === 0, sAll('.wall .wcard .story li').map(e => e.className));
  },
  'share:0': async () => {
    check('Share it teaches like, wish, wonder, with one other team', sAll('.lww p').length === 3 && /What do you like\?/.test(H.Host.el.textContent) && /What do you wonder\?/.test(H.Host.el.textContent) && /one other team/.test(s1('.lede').textContent) && !/three people/.test(H.DECK[H.Host.i].h));
    /* the extra module was left off at set up. The facilitator adds it now, from More */
    const off = [H.skips(H.IX['peak-story']), H.skips(H.IX['peak-work']), H.skips(H.IX['close-page']), H.nextShown(H.IX['share-work']).id, pub('opt')];
    click(H, q(hostDom, '#b-menu')); const ob = q(hostDom, '[data-act="opt-peak"]'), lab = ob && ob.textContent, jumps = Array.from(H.document.querySelectorAll('#menu [data-act^="jump-"], .menu [data-act^="jump-"]')).map(b => b.textContent);
    click(H, ob); await until(() => pub('opt') && pub('opt').peak === 1, 3000);
    check('the extra module can be added on the day, from More: until then its four slides are passed over and the close follows Share it, and one tap puts them back for every device', off[0] && off[1] && !off[2] && off[3] === 'close-page' && off[4] == null && lab === 'Add Build a peak, about 15 minutes' && pub('opt').peak === 1 && !H.skips(H.IX['peak-story']) && H.nextShown(H.IX['share-work']).id === 'peak-story' && /Build a peak is on/.test(q(hostDom, '#toast').textContent) && H.optOn('peak'), [off, lab, pub('opt'), jumps]);
    click(H, q(hostDom, '#b-menu')); const ob2 = q(hostDom, '[data-act="opt-peak"]');
    check('and the same place takes it out again, for as long as the session has not reached it', !!ob2 && /^Leave out Build a peak/.test(ob2.textContent), ob2 && ob2.textContent);
    if (q(hostDom, '#b-menu').getAttribute('aria-expanded') === 'true') click(H, q(hostDom, '#b-menu'));
  },
  'share-talk:0': async () => {
    const pr = pub('pr');
    await until(() => phones.every(p => p.window.Pax.scr === 'phone-talk' && /Show your new workflow to /.test(txt(p))), 3000);
    check('each team is paired with one other team, and with three teams the three share together: the slide shows who is with whom', JSON.stringify(pr) === '{"0":[1,2],"1":[0,2],"2":[0,1]}' && sAll('.pairs .pair').length === 1 && sAll('.pairs .pair b').map(e => e.textContent).join('|') === H.Host.R.teams.map(t => t.name).join('|') && s1('.band.act').getAttribute('data-who') === 'talk' && s1('.band .do').textContent === 'Like, wish, wonder. Then swap.' && /^\d+:\d\d$/.test(s1('.band .clk').textContent), [pr, sAll('.pairs .pair').map(e => e.textContent)]);
    check('every device names the teams to share with and says where the new workflow is, with nothing to type', phones.every(p => { const t = p.window.Pax.team, others = H.Host.R.teams.filter(x => x.i !== t).map(x => x.name); return others.every(n => txt(p).includes(n)) && !txt(p).includes(' to ' + H.Host.R.teams[t].name) && /under Lab notes/.test(txt(p)) && /\bw-talk\b/.test(pcls(p)) && !q(p, '#p-main input, #p-main textarea'); }), txt(phones[0]));
  },
  'share-work:0': () => {
    check('after the feedback, one device on each team lists what the team will change, one line at a time', s1('.band.act').classList.contains('open') && s1('.band .do').textContent === 'Talk first. Then one device: three changes.' && counts.chg === 3 && H.Host.R.of('chg', 0).p.join('|') === CHG[0].join('|') && H.Host.R.of('chg', 2).p.length === 2 && /Noted\./.test(txt(mate(0))) && CHG[0].every(x => txt(mate(0)).includes(x)), H.Host.R.items.chg);
  },
  'share-work:1': () => { wallCheck('chg', 'What we’ll change', 3); check('each pane is a short list', sAll('.wall .wcard ol').length === 3 && sAll('.wall .wcard ol li').length === 8, sAll('.wall .wcard ol li').length); },
  'close-page:0': async () => {
    await until(() => phones.every(p => p.window.Pax.scr === 'phone-rv-list' && q(p, '#p-main .ph-sheet h3')), 3000);
    check('the close is the whole method as one picture to keep, the same picture the session opened with: three questions, then four actions, with nothing left to reveal', sAll('.method .q3').length === 3 && sAll('.method .a5').length === 4 && sAll('.q3 b').map(e => e.textContent).join('|') === 'Isn’t there a better way?|Why does this exist?|How else might we…?' && sAll('.a5 b').map(e => e.textContent).join('|') === 'Reimagine it|Map it|Automate it|Share it' && s1('.pane h2').textContent === 'Three questions, then four actions.' && (() => { const tmp = H.document.createElement('div'); tmp.innerHTML = H.DECK[H.IX.process].h; return tmp.querySelector('.method').innerHTML.replace(/ fragment/g, '') === s1('.method').innerHTML; })() && !s1('.fragment') && /Use them on the next thing that makes you roll your eyes\./.test(s1('.use').textContent) && sAll('.use .eyes i').length === 2);
    const p = ph(0), t = txt(p), heads = Array.from(p.window.document.querySelectorAll('#p-main .ph-sheet h3')).map(e => e.textContent);
    check('every device shows its team\'s Lab notes as the story of its session: the eye-roller, its real purpose, the question, the idea, the new workflow and what changes next, then what it built in the extra module, both kinds if it added both, with a copy to download', phones.every(x => !!q(x, '#p-main [data-act=dl-mine]')) && q(p, '#p-main .ph-sheet h2').textContent === 'Contactless' && heads.join('|') === 'It made us roll our eyes|What it’s really for|So we asked|Our idea|Our new workflow|What we’ll change next|A peak, at “' + STEPS[0][PAT[0]] + '”|A better ending' && t.includes(BOTH) && t.includes(EYE[0]) && t.includes(cap1(WHY[0][1])) && !t.includes(WHY[0][0]) && t.includes('How else might we help our project leaders to spot risks early?') && t.includes(IDEA[0]) && t.includes(PEAK[0]) && STEPS[0].every(x => t.includes(x)) && t.includes(FRESH[0]) && CHG[0].every(x => t.includes(x)) && p.window.document.querySelectorAll('#p-main .ph-sheet .story li').length === 6 && p.window.document.querySelectorAll('#p-main .ph-sheet .story li.pk').length === 0 && Array.from(ph(1).window.document.querySelectorAll('#p-main .ph-sheet h3')).map(e => e.textContent).pop() === 'A better ending' && !/storyboard/i.test(t), [heads, t]);
  },
  'close-next:0': () => check('“What happens next” carries the two lines from setup', /Your Lab notes go to the leadership team on Friday\./.test(H.Host.el.textContent) && /You’ll hear which ideas go ahead by the 15th\./.test(H.Host.el.textContent) && !/\[Where|\[When/.test(H.Host.el.textContent) && phones.every(p => p.window.Pax.scr === 'phone-rv-wrap' && /Thank you, /.test(txt(p)))),
  'close-end:0': () => {
    const pads = sAll('.lpond .pads circle:not(.ring)'), waves = {}; pads.forEach(c => { const w = c.style.getPropertyValue('--w'); if (w) waves[w] = (waves[w] || 0) + 1; });
    check('the last slide is the pond again: “1% is halfway.”, then “What you made today is the first 1%.”, beside a pond of 64 pads with one in gold', s1('h2').textContent === '1% is halfway.' && s1('.lede').textContent === 'What you made today is the first 1%.' && pads.length === 64 && sAll('.lpond .pads circle.au').length === 1 && sAll('.lpond .pads circle.ring').length === 1 && !!s1('.lpond .water') && H.Host.el.classList.contains('lastp') && !/Thank you/.test(H.Host.el.textContent) && !s1('.ep') && !/hello@/.test(H.Host.el.textContent) && s1('.lpond svg').getAttribute('aria-hidden') === 'true', [s1('h2').textContent, pads.length]);
    check('the gold pad is first, then the pond doubles until it is full: 1, 2, 4, 8, 16 and 32 pads, each wave after the one before, drifting slowly once they are in and still for anyone who asks for less motion', [1, 2, 3, 4, 5, 6].map(k => waves[k]).join() === '1,2,4,8,16,32' && pads.filter(c => !c.classList.contains('au')).every(c => c.style.getPropertyValue('--k') !== '' && c.style.getPropertyValue('--n') !== '' && c.style.getPropertyValue('--x') !== '') && /@keyframes lp-in/.test(html) && /@keyframes lp-drift/.test(html) && /@keyframes lp-ring/.test(html) && /\(var\(--w\) - 1\)\*620ms/.test(html) && /prefers-reduced-motion:reduce\)\{\.stg \.rl \.lpond \.pads circle\{animation:none\}/.test(html), waves);
    check('the facilitator still says thank you and where to write, in the script, and the real logo is still in the page for the screens that carry it', [].concat(H.DECK[H.Host.i].say).some(x => /hello@experiencepoint\.com/.test(x)) && [].concat(H.DECK[H.Host.i].say).some(x => /^Thank you\./.test(x)) && H.DECK[H.Host.i].cue.rv === 'wrap' && /--epw:url\(data:image\/png;base64,/.test(html) && /--epd:url\(data:image\/png;base64,/.test(html) && H.DECK[H.DECK.length - 1].id === 'close-end');
  }
};
/* before any answer is in: what a team activity looks like as it opens */
let movBefore = '';
const PRE = {
  'q1-work:0': () => readyCheck('eye', 'Talk first. Then one device names it.'),
  'q2-work:0': () => readyCheck('why', 'Talk first. Then one device asks why.'),
  'q3-work:0': () => readyCheck('hmw', 'Talk first. Then one device: your question.'),
  'imagine-work:0': () => readyCheck('idea', 'Talk first. Then one device: your top idea.'),
  'map-work:0': () => readyCheck('map', 'Talk first. Then one device lists the steps.'),
  'automate-work:0': () => readyCheck('mov', 'Talk first. Then one device: the new steps.'),
  'share-work:0': () => readyCheck('chg', 'Talk first. Then one device: three changes.'),
  'peak-work:0': () => { movBefore = JSON.stringify(row(code, 'a/mov/' + ph(0).window.Pax.me)); readyCheck('peak', 'Talk first. Then one device: your peak.'); }
};
let steps = 0;
while (steps++ < 400) {
  const i = H.Host.i, d = H.DECK[i], c = d.cue || {}, cap = c.tk ? 1 : 0, st = H.Host.step, tag = d.id + ':' + st;
  if (!seen[tag]) {
    seen[tag] = 1;
    if (c.a || c.rv || c.talk) { const ok = await until(() => inStep(i, st), 3000); if (!ok) check('phones follow the stage to ' + tag, false, phones.map(p => p.window.Pax.cur)); }
    if (PRE[tag]) { await settle(); await PRE[tag](); seen['pre ' + tag] = 1; }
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
  check('every check in the walk ran', Object.keys(AT).every(k => seen[k]) && Object.keys(PRE).every(k => seen['pre ' + k]), Object.keys(AT).filter(k => !seen[k]).concat(Object.keys(PRE).filter(k => !seen['pre ' + k])));
  check('the guess, the swipes and the order collected an answer from each person, and every team activity one from each team', counts.pond === 7 && counts.mind === 7 && counts.ord === 7 && counts.tn === 2 && H.NOTE_ACTS.every(a => counts[a] === 3), counts);
  check('every team finished its Lab notes, the extra module included', R.notes.length === 3 && R.notes.every(n => R.done(n) === 8), R.notes.map(n => R.done(n)));
  check('no row is longer than the worker allows, and the session stays far under its row cap', (() => { let max = 0; env.DB._rows.forEach((v, k) => { if (k.startsWith('rl-workshop:' + code + '|')) max = Math.max(max, v.value.length); }); return max <= 4000 && rowsOf(code) < 170; })(), rowsOf(code));
  check('phones kept in step with the stage to the last slide', phones.every(p => p.window.Pax.scr === 'phone-rv-wrap'));
  check('a phone\'s foot shows its name and its team\'s name', txt(phones[3], '#p-who') === 'Tomás, ' + R.teams[phones[3].window.Pax.team].name, txt(phones[3], '#p-who'));
}

/* ================= 5. what people keep ================= */
{
  const p = phones[1], w = p.window, t = w.Pax.team;
  await until(() => !!q(p, '#p-main [data-act=dl-mine]'), 3000);
  check('at the end a device thanks its person by name and offers the Lab notes to download or to see', /Thank you, Marcus\./.test(txt(p)) && !!q(p, '#p-main [data-act=dl-mine]') && !!q(p, '#p-main [data-act=my-list]'), txt(p));
  click(w, q(p, '#p-list'));
  const sheet = txt(p, '#p-sheet');
  check('the Lab notes button opens this team\'s notes at any point', q(p, '#p-drawer').classList.contains('open') && q(p, '#p-sheet h2').textContent === H.Host.R.teams[t].name && sheet.includes(H.Host.R.of('idea', t).v) && sheet.includes(H.Host.R.of('hmw', t).v) && p.window.document.querySelectorAll('#p-sheet .story li').length >= 3, sheet);
  click(w, q(p, '#p-sheet [data-act=dl-mine]'));
  const mine = w.mineHtml();
  check('a participant downloads one page that opens on their team\'s name: their own team\'s notes in full, steps included, then the other teams\' questions and ideas', /^lab-notes-\d{4}-\d\d-\d\d\.html$/.test(w.clickedDownload) && mine.includes('Marcus') && mine.includes('noindex') && mine.includes('<h1>' + H.Host.R.teams[t].name + '</h1>') && !mine.includes('<h2>' + H.Host.R.teams[t].name + '</h2>') && /<p class="meta">Marcus\. Leadership offsite\. Reimagination Lab workshop\. \d{1,2} [A-Z][a-z]+ \d{4}\.<\/p>/.test(mine) && mine.includes(BOTH) === (t === 0) && mine.includes('The other teams') && mine.includes('<ol class="story">') && mine.includes('<h3>Our new workflow</h3>') && H.Host.R.notes.every(n => mine.includes(n.hmw)) && !/<script/i.test(mine), w.clickedDownload);
  check('the download is a page worth keeping: soft circles behind a glass card, the question in its own tinted box, the workflow as numbered steps with their moves, a gold dot to end on, one gentle arrival that is off for anyone who asks for less motion, and a clean print. Montserrat from Google Fonts is the only thing it asks the web for, and it runs no script', /<div class="bg" aria-hidden="true"><i><\/i><i><\/i><i><\/i><i><\/i><\/div>/.test(mine) && /<div class="mark" aria-hidden="true">/.test(mine) && /<i class="end" aria-hidden="true"><\/i><\/main>/.test(mine) && /<p class="q">How else might we/.test(mine) && /<li class="m\d[^"]*" style="--i:\d">/.test(mine) && /backdrop-filter:blur/.test(mine) && /@media \(prefers-reduced-motion:reduce\)\{\*\{animation:none!important\}\}/.test(mine) && /@media print\{[^@]*\.bg\{display:none\}/.test(mine) && (mine.match(/https?:\/\/[^"'\s)]+/g) || []).every(u => u.indexOf('https://fonts.googleapis.com/css2?family=Montserrat') === 0) && (mine.match(/https?:\/\//g) || []).length === 1 && !/<script|<img|<iframe|javascript:|\son[a-z]+=/i.test(mine), mine.slice(0, 400));
  click(w, q(p, '#p-sheet [data-act=close-list]'));
  click(H, q(hostDom, '#b-menu')); click(H, q(hostDom, '#menu [data-act=dl-report]'));
  check('the facilitator downloads the report', /^lab-notes-leadership-offsite-\d{4}-\d\d-\d\d\.html$/.test(H.clickedDownload), H.clickedDownload);
  const rep = H.reportHtml(H.reportRoom());
  check('the report names the session, then every team with its people and its answers, the peak it built last and apart from its workflow, then the swipes, the order and the pond', rep.includes('<h1>Leadership offsite</h1>') && /<p class="meta">Reimagination Lab workshop\. \d{1,2} [A-Z][a-z]+ \d{4}\. 7 people in 3 teams\./.test(rep) && rep.includes(BOTH) && /class="bg"/.test(rep) && (rep.match(/https?:\/\//g) || []).length === 1 && rep.includes('7 people in 3 teams') && H.Host.R.teams.every(tm => rep.includes('<h2>' + tm.name + '</h2>')) && NAMES.every(n => rep.includes(n)) && EYE.concat(IDEA, PEAK, STEPS[0], STEPS[2], CHG[0], [FRESH[0]]).filter(x => x !== EYE[1]).every(x => rep.includes(x)) && rep.includes('<em>Shrink</em>') && !rep.includes('<em>Peak</em>') && !rep.includes('<em>Better ending</em>') && rep.includes('A peak, at “' + STEPS[0][PAT[0]] + '”') && rep.includes('A better ending') && !/storyboard/i.test(rep) && rep.includes('<em>New</em>') && rep.includes('<h2>AI did it. Do you mind?</h2>') && rep.includes('43% minded') && rep.includes('Do you mind if AI takes over?</h2>') && rep.includes('<td>I mind</td><td>43%</td>') && rep.includes('What would you try first at Tesla?') && rep.includes('43% would try it first') && rep.includes('The pond') && rep.includes('noindex') && !/<script/i.test(rep) && !/Fraunces|Inter,|Caveat/.test(rep), rep.slice(0, 300));
  click(H, q(hostDom, '#b-menu')); click(H, q(hostDom, '#menu [data-act=dl-data]'));
  const csv = H.csvOf(H.reportRoom());
  const cw = { name: /^lab-notes-leadership-offsite-\d{4}-\d\d-\d\d\.csv$/.test(H.clickedDownload), head: csv.split('\n')[0] === 'activity,team,name,field,answer', rows: csv.split('\n').length >= 40, gaps: !/ \| (,|$|\n)/.test(csv),
    ending: /peak,[^\n]*,m,A better ending/.test(csv), peak: /peak,[^\n]*,m,A peak/.test(csv), both: csv.split('\n').filter(l => /^peak,[^\n]*,o,/.test(l)).length === 1 && csv.includes(',o,A better ending: ' + BOTH), step: /peak,[^\n]*,i,step 4/.test(csv), line: /why,[^\n]*,k,line 2/.test(csv),
    order: /ord,[^\n]*,o,"Keep refining how the robot handles the material \| Look for a material a robot can handle \| Give up on automating this step, and use people"/.test(csv), cards: /mind,[^\n]*,m,AI wrote the performance review you gave someone\. \| AI wrote your performance review\./.test(csv),
    move: /mov,[^\n]*,f,1\. Leads log what changed \(Shrink\) \| 2\. AI drafts five lines \| /.test(csv) && /mov,[^\n]*,f,[^\n]*6\. AI flags a risk nobody listed \(New\)/.test(csv), ump: /ump,[^\n]*,m,I mind/.test(csv) && /ump,[^\n]*,m,Fine by me/.test(csv), map: /map,[^\n]*,s,Leads log what changed \| AI drafts five lines \| /.test(csv),
    formula: H.csvOf(H.digest({ pub: { tf: { n: 1 } }, r: { a: { n: 'A', t: 0, ts: 1 } }, a: { idea: { a: { v: '=SUM(A1)', ts: 1 } } } })).includes(",'=SUM(A1)") };
  check('and every answer as a data file, with choices spelled out and nothing a spreadsheet would run as a formula', Object.values(cw).every(Boolean), Object.keys(cw).filter(k => !cw[k]).concat(csv.split('\n').filter(l => /^(peak|why|ord|mov|map|mind),/.test(l)).slice(0, 14)));
}

/* ================= 6. Back, the clock, the keys, late arrivals, reloads ================= */
{
  const at = H.IX['q1-work'], eyes0 = JSON.stringify(H.Host.R.items.eye.map(x => [x.t, x.v])), rows0 = rowsWith(code, 'a/eye/');
  /* Back goes to the slide before, as it was left. It never starts an activity again. */
  H.jump(H.IX.q2); await until(() => H.DECK[H.Host.i].id === 'q2', 2000); await sleep(40);
  /* Back takes back what this slide had shown first, one press for each, and then leaves it */
  const backOut = async W => { const i0 = W.Host.i; for (let k = 0; k < 12 && W.Host.i === i0; k++) { key(W, 'ArrowLeft'); await sleep(30); } };
  const q2Builds = H.Host.frag; key(H, 'ArrowLeft'); await sleep(30); const q2After = [H.DECK[H.Host.i].id, H.Host.frag].join(':');
  check('on a slide that has shown its lines, Back takes the last line back before it leaves the slide', q2Builds >= 1 && q2After === 'q2:' + (q2Builds - 1), [q2Builds, q2After]);
  await backOut(H); await until(() => inStep(at, 1), 3000); await settle();
  check('Back from the slide after an activity shows the activity as it was left: its answers still up, its clock stopped, and every device still looking up', H.DECK[H.Host.i].id === 'q1-work' && H.Host.step === 1 && sAll('.wall .wcard').length === 3 && !H.Host.run && s1('.band.act').classList.contains('shut') && nextLabel() === 'Next' && phones.every(p => p.window.Pax.scr === 'phone-eye-after'), [H.Host.step, sAll('.wall .wcard').length, H.Host.run, phones.map(p => p.window.Pax.scr)]);
  check('and nothing a team sent is lost or sent again', JSON.stringify(H.Host.R.items.eye.map(x => [x.t, x.v])) === eyes0 && rowsWith(code, 'a/eye/') === rows0 && H.Host.R.count('eye') === 3, [H.Host.R.items.eye.map(x => x.v), rowsWith(code, 'a/eye/')]);
  key(H, 'ArrowRight'); await until(() => H.DECK[H.Host.i].id === 'q2', 2000);
  check('one press of Next goes on from there, to the slide as it was left: its line taken back, ready to show again', H.DECK[H.Host.i].id === 'q2' && H.Host.frag === 0 && sAll('.rung.pick.visible').length === 0 && H.Host.groups.length >= 1, [H.DECK[H.Host.i].id, H.Host.frag]);
  await backOut(H); await until(() => inStep(at, 1), 3000); await settle();
  /* opening an activity again is a choice, made from More */
  click(H, q(hostDom, '#b-menu'));
  const ro = q(hostDom, '#menu [data-act=reopen]');
  check('More offers to open a finished activity again', !!ro && ro.textContent === 'Open this activity again' && H.canReopen());
  click(H, ro); await until(() => inStep(at, 0), 3000); await settle();
  const p = ph(1), w = p.window, m = mate(1);
  check('which takes the answers down, opens the devices and starts the clock with at least a minute on it', H.Host.step === 0 && H.Host.run && H.Host.left >= 58000 && !s1('.wall') && !H.Host.el.classList.contains('walled') && s1('.band.act').classList.contains('open') && /^\d+:\d\d$/.test(s1('.band .clk').textContent) && /devices are open again/.test(q(hostDom, '#toast').textContent) && !H.canReopen(), [H.Host.step, H.Host.run, H.Host.left, s1('.band .clk').textContent]);
  check('when its devices open again, a team sees what it sent, with a way to change it', w.Pax.scr === 'phone-eye' && /That’s your team’s eye-roller/.test(txt(p)) && !!q(p, '#p-main [data-act=change]'), txt(p));
  click(w, q(p, '#p-main [data-act=change]')); type(w, q(p, '#p-main textarea'), 'A changed line, typed and not sent');
  check('the bar shows how far through the deck it is, and names each part', Math.abs(parseFloat(q(hostDom, '#b-prog').style.width) - (H.Host.i + 1) / H.DECK.length * 100) < .01 && q(hostDom, '#b-where').textContent === (H.Host.i + 1) + ' of 47, Question 1' && H.partOf(H.IX['open-div']) === 'The opener' && H.partOf(0) === 'Welcome' && H.partOf(H.IX.process) === 'How it works' && H.partOf(H.IX['q2-work']) === 'Question 2' && H.partOf(H.IX['map-work']) === 'Map it' && H.partOf(H.IX['close-next']) === 'The close', [q(hostDom, '#b-prog').style.width, q(hostDom, '#b-where').textContent, H.partOf(H.IX['map-work'])]);
  click(H, q(hostDom, '#b-pause')); const l2 = H.Host.left; await sleep(100);
  check('the clock pauses and starts from the bar', !H.Host.run && H.Host.left === l2 && q(hostDom, '#b-pause').textContent === 'Resume'); click(H, q(hostDom, '#b-pause'));
  click(H, q(hostDom, '#b-more')); check('a minute more', H.Host.left > l2 + 50000); click(H, q(hostDom, '#b-less'));
  const bw = () => [s1('.band .clk').textContent, txt(p, '#p-time')];
  H.Host.left = 80; await until(() => txt(p, '#p-time') === 'Time' && s1('.band .clk').textContent === 'Time', 3000);
  check('at zero the clock says Time, in the band and on every device, and nothing locks: the phone can still type and send', bw().join() === 'Time,Time' && q(p, '#p-main textarea').value === 'A changed line, typed and not sent' && !q(p, '#p-main .go').disabled && H.Host.step === 0, bw());
  /* one typist for a team: this person asked to change the answer, so they hold the keys */
  await until(() => m.window.Pax.scr === 'phone-eye-watch' && q(m, '#p-main textarea') && q(m, '#p-main textarea').value === 'A changed line, typed and not sent', 3000);
  check('a teammate sees who is typing, with three small dots that move beside the name, a way to take over, and the typist\'s words, to read and not to touch', m.window.Pax.scr === 'phone-eye-watch' && txt(m, '[data-id=hold-watch] b') === w.Pax.name + ' is typing' && q(m, '[data-id=hold-watch] .tdots').children.length === 3 && q(m, '[data-id=hold-watch] .tdots').getAttribute('aria-hidden') === 'true' && /@keyframes tdot/.test(html) && q(m, '[data-act=take-over]').textContent === 'Take over' && q(m, '#p-main textarea').readOnly && q(m, '#p-main .hold-box').hasAttribute('inert') && !q(m, '#p-main [data-act=ill-type]'), txt(m));
  click(m.window, q(m, '[data-act=take-over]'));
  await until(() => m.window.Pax.scr === 'phone-eye' && w.Pax.scr === 'phone-eye-watch', 3000);
  check('Take over hands the keys across with the words typed so far, and the first typist now watches', m.window.Pax.scr === 'phone-eye' && q(m, '#p-main textarea').value === 'A changed line, typed and not sent' && !q(m, '#p-main textarea').readOnly && /You’re typing for your team\./.test(txt(m)) && w.Pax.scr === 'phone-eye-watch' && txt(p, '[data-id=hold-watch] b') === m.window.Pax.name + ' is typing', [m.window.Pax.scr, w.Pax.scr]);
  type(m.window, q(m, '#p-main textarea'), 'A teammate sent this'); click(m.window, q(m, '#p-main .go'));
  await until(() => H.Host.R.of('eye', 1).v === 'A teammate sent this' && txt(p).includes('A teammate sent this'), 3000);
  check('what the new typist sends is the team\'s answer on every device on the team, and the keys are free again', H.Host.R.of('eye', 1).who === m.window.Pax.name && txt(p).includes('A teammate sent this') && txt(p).includes(m.window.Pax.name + ' captured it.') && w.Pax.scr === 'phone-eye' && H.Host.R.count('eye') === 3, [txt(p), w.Pax.scr]);

  /* raise a hand: anyone on a team, while a team activity is open. It goes to the facilitator's bar, never to the slide */
  { const hb = () => q(p, '#p-hand'), bar = () => q(hostDom, '#b-hand'), card = () => q(hostDom, '#handcard'), up = () => !bar().classList.contains('hide'), open = () => card().classList.contains('on');
    await until(() => phones.every(x => q(x, '#p-hand')), 3000);
    check('while a team activity is open, every device has one button to raise a hand, and nobody\'s is up', phones.every(x => !q(x, '#p-hand').classList.contains('hide') && q(x, '#p-hand').getAttribute('aria-pressed') === 'false' && q(x, '#p-hand').getAttribute('aria-label') === 'Raise a hand') && !up() && H.handsUp().length === 0 && !open());
    click(w, hb()); await until(() => up(), 3000);
    const hr = row(code, 'hand/' + w.Pax.team + '/' + w.Pax.me);
    check('a raised hand shows on the facilitator\'s bar as one gold hand, with no names on the bar, and the device shows its hand is up; the hand stays gold under the pointer and while its card is open, and the card\'s shadow falls away from it', !!hr && hr.on === 1 && hr.i === H.Host.i && bar().tagName === 'BUTTON' && !!bar().querySelector('svg') && bar().textContent === '' && bar().classList.contains('new') && bar().getAttribute('aria-label') === 'A hand is up. Show who' && bar().getAttribute('aria-expanded') === 'false' && !open() && hb().classList.contains('up') && hb().getAttribute('aria-pressed') === 'true' && H.handsUp().map(x => x.t).join() === String(w.Pax.team) && !H.Host.el.querySelector('#b-hand, .hands, #handcard') && /\.fbar \.hands\.new\{animation:hand-new/.test(html) && /@keyframes hand-new/.test(html) && /\.fbar \.hands\{[^}]*background:#FFCC00;color:#293851/.test(html) && /\.fbar button\.hands:hover,\.fbar button\.hands\[aria-expanded="true"\]\{background:#FFE165;color:#293851\}/.test(html) && /\.menu\.handcard\{[^}]*box-shadow:0 -6px 40px -8px/.test(html), [hr, bar().className]);
    click(H, bar());
    const rows = () => Array.from(card().querySelectorAll('.hrow')), r0 = rows()[0];
    check('a click on the hand opens a small card above it, the way More opens: each team with a hand up by its full name, who raised it, and a button to lower it', open() && bar().getAttribute('aria-expanded') === 'true' && card().classList.contains('menu') && rows().length === 1 && r0.querySelector('b').textContent === tname(w.Pax.team) && r0.querySelector('span').textContent === w.Pax.name && r0.querySelector('button').textContent === 'Lower' && r0.querySelector('button').getAttribute('data-act') === 'hand-' + w.Pax.team && r0.querySelector('button').getAttribute('aria-label') === 'Lower the hand of ' + tname(w.Pax.team) && r0.hasAttribute('data-feedback-private') && /\.menu\.handcard \.hrow p\{[^}]*overflow-wrap:anywhere/.test(html), card().textContent);
    click(H, bar()); const shut1 = !open() && bar().getAttribute('aria-expanded') === 'false' && up();
    click(H, bar()); key(H, 'Escape'); const shut2 = !open() && up(); click(H, bar()); click(H, q(hostDom, '#b-menu')); const shut3 = !open() && q(hostDom, '#menu').classList.contains('on'); click(H, q(hostDom, '#b-menu'));
    check('a second click on the hand closes the card, and so does Escape or opening More; the hand stays up', shut1 && shut2 && shut3, [shut1, shut2, shut3]);
    click(H, bar()); click(H, card().querySelector('[data-act^="hand-"]')); await until(() => !up() && !hb().classList.contains('up'), 3000);
    check('“Lower” lowers the hand, on the bar and on the device, and with no hands left the card closes', !up() && !open() && (pub('hx/' + w.Pax.team) > 0 || (pub('hx') || {})[w.Pax.team] > 0) && !hb().classList.contains('up') && hb().getAttribute('aria-pressed') === 'false' && H.handsUp().length === 0, [bar().className, hb().className]);
    click(w, hb()); await until(() => up(), 3000); click(m.window, q(m, '#p-hand')); await until(() => H.handsUp().length === 1 && row(code, 'hand/' + w.Pax.team + '/' + m.window.Pax.me), 3000);
    await until(() => H.handNames(w.Pax.team).length === 2, 3000); H.handDraw(); click(H, bar());
    check('two hands on one team are one hand on the bar and one line on the card, naming both people', H.handsUp().length === 1 && bar().textContent === '' && rows().length === 1 && rows()[0].querySelector('span').textContent.split(', ').sort().join() === [w.Pax.name, m.window.Pax.name].sort().join(), card().textContent);
    click(H, bar());
    click(w, hb()); click(m.window, q(m, '#p-hand')); await until(() => !up(), 3000);
    check('and each person can lower their own', !up() && !hb().classList.contains('up') && row(code, 'hand/' + w.Pax.team + '/' + w.Pax.me).on === 0);
    /* a second team: the bar counts the teams, and the card lists them */
    { const o = phones.find(x => x.window.Pax.team !== w.Pax.team && x.window.Pax.team >= 0);
      click(w, hb()); click(o.window, q(o, '#p-hand')); await until(() => H.handsUp().length === 2, 3000); H.handDraw(); click(H, bar());
      check('with hands up on two teams the bar shows the hand and the number two, and the card lists both teams', bar().querySelector('b').textContent === '2' && bar().getAttribute('aria-label') === '2 hands are up. Show who' && rows().length === 2 && rows().map(r => r.querySelector('b').textContent).sort().join('|') === [tname(w.Pax.team), tname(o.window.Pax.team)].sort().join('|'), card().textContent);
      click(H, card().querySelector('[data-act="hand-' + o.window.Pax.team + '"]')); await until(() => H.handsUp().length === 1, 3000);
      check('lowering one team\'s hand leaves the other up, and the card stays open on it', open() && rows().length === 1 && rows()[0].querySelector('b').textContent === tname(w.Pax.team) && !bar().querySelector('b'), card().textContent);
      click(H, bar()); click(w, hb()); await until(() => !up(), 3000); }
    click(w, hb()); await until(() => up(), 3000); const st0 = H.Host.step; H.Host.step = 1; const shut = H.handsUp().length; H.Host.step = st0;
    check('a hand does not outlast its activity: once the answers are showing, no hand is up', shut === 0 && H.handsUp().length === 1, shut);
    click(w, hb()); await until(() => !up(), 3000); }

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
  const a2 = H.IX['q2-work']; H.jump(a2); await until(() => inStep(a2, 1), 3000); H.reopen(); await until(() => inStep(a2, 0), 3000); await settle();
  const mm = mate(1); click(mm.window, q(mm, '#p-main [data-act=change]')); await until(() => q(mm, '#p-main .from'), 2000);
  const ins = Array.from(mm.window.document.querySelectorAll('#p-main .rungs input'));
  check('“Why does this exist?” shows the team the eye-roller it named, as it stands now, and brings back every line it typed', txt(mm, '#p-main .from').includes('A teammate sent this') && ins.map(e => e.value).join('|') === WHY[1].join('|') && !q(mm, '#p-main [data-act=to-pick]').disabled, [txt(mm, '#p-main .from'), ins.map(e => e.value)]);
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
  await until(() => ps.every(p => p.window.Pax.team >= 0 && p.window.Pax.scr === 'phone-team' && p.window.document.querySelectorAll('#p-main .teampic .tp').length === 2), 3000);
  check('every device shows its team of two', ps.every(p => /^Team [12]$/.test(q(p, '#p-main h1').textContent) && p.window.document.querySelectorAll('#p-main .teampic .tp').length === 2 && /Find [A-Z][a-z]+, and sit together\./.test(txt(p))), ps.map(p => txt(p)));
  /* mixing again, from More */
  const before = ps.map(p => p.window.Pax.team).join(''), at1 = row(C, 'pub/tf').at;
  click(w, q(d, '#b-menu'));
  check('on the slide that makes the teams, More offers to mix them again', !!q(d, '#menu [data-act=remix]') && q(d, '#menu [data-act=remix]').textContent === 'Mix the teams again' && w.canRemix() && !q(d, '#menu [data-act=reopen]'));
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
  check('once a team has a name, the teams can no longer be mixed again', !q(d, '#menu [data-act=remix]') && !w.canRemix() && q(d, '#b-next').textContent === 'Next', q(d, '#b-next').textContent);
  click(w, q(d, '#b-menu'));
  w.clearInterval(w.Host.pollT); w.clearInterval(w.Host.tickT); ps.concat([l5]).forEach(p => { p.window.clearInterval(p.window.Pax.pollT); p.window.clearInterval(p.window.Pax.tickT); });
}
{
  /* a video call: the call's own breakout rooms are the teams */
  const d = await liveWith({ name: 'On a call', form: 'rooms', size: 2 }), w = d.window, C = w.Net.code;
  const ps = await joinAll(d, ['Ana', 'Ben', 'Chi', 'Dee', 'Eli']);
  w.next(); await sleep(40); await until(() => ps.every(p => p.window.Pax.scr === 'phone-team-wait'), 3000);
  const el = () => w.Host.el;
  check('breakout rooms: the slide tells the producer how many rooms to make, and phones wait', /Your breakout room is your team/.test(el().querySelector('h2').textContent) && el().querySelector('.lede').textContent === 'Make 3 breakout rooms, so each has about 2.' && el().querySelector('.cnt b').textContent === '5' && q(d, '#b-next').textContent === 'Open the devices' && !row(C, 'pub/tf') && ps.every(p => /Your breakout room is your team\./.test(txt(p))), el().textContent.slice(0, 200));
  w.next(); await until(() => ps.every(p => p.window.Pax.scr === 'phone-team-pick'), 3000);
  for (let k = 0; k < 5; k++) await drive(ps[k], k, { team: [0, 0, 1, 2, 2][k] });
  await until(() => w.Host.R.loose.length === 0 && ps.every(p => p.window.Pax.scr === 'phone-team'), 3000);
  check('each person taps their room\'s number, and the room is their team', row(C, 'pub/tf').n === 3 && w.Host.R.teams.map(t => t.m.length).join() === '2,1,2' && ps.map(p => p.window.Pax.team).join() === '0,0,1,2,2' && /Room 1 is\s*Team 1/.test(txt(ps[0])) && w.Host.el.querySelectorAll('.tgrid .tp').length === 3, [w.Host.R.teams.map(t => t.m.length), txt(ps[0])]);
  w.next(); await until(() => ps.every(p => /^phone-tn/.test(p.window.Pax.scr)), 3000);
  for (let k = 0; k < 5; k++) await drive(ps[k], k, { types: ps.findIndex(p => p.window.Pax.team === ps[k].window.Pax.team) === k });
  await until(() => w.Host.R.count('tn') === 3, 3000);
  check('when every team has a name, Next moves straight on: there is nobody to give a late name to', w.Host.R.count('tn') === 3 && w.lateTeams().length === 0 && q(d, '#b-next').textContent === 'Next' && !row(C, 'pub/late') && new Set(w.Host.R.teams.map(t => w.nameKey(t.name))).size === 3);
  /* nobody has the keys yet: the question, one button, and a nudge by halfway through the time */
  ps.forEach(p => p.window.eval('App.nudgeMs = 500; App.halfK = 0'));
  const sh = w.IX['q1-work']; w.jump(sh); await until(() => ps.every(p => p.window.Pax.scr === 'phone-eye-free'), 3000);
  check('before anyone types, every device on a team shows the question and one button, “We’re ready”, over a field nobody can touch yet', w.Host.step === 0 && ps.every(p => q(p, '[data-act=ill-type]') && q(p, '[data-act=ill-type]').textContent === 'We’re ready' && q(p, '#p-main .hold-box').classList.contains('freeq') && q(p, '#p-main .hold-box').hasAttribute('inert') && q(p, '#p-main textarea').readOnly && !q(p, '[data-act=take-over]') && /Talk it over first\. Whoever taps this types for the team\./.test(txt(p)) && /What makes your team roll its eyes\?/.test(txt(p))), txt(ps[0]));
  check('the button is still at first: a device waits until halfway through the activity\'s time, and never less than twenty seconds, before it nudges', ps.every(p => !q(p, '[data-act=ill-type]').classList.contains('pulse')) && h2ms(html) === 20000 && /halfK:\s*500,/.test(html) && /qd \* App\.halfK/.test(html), h2ms(html));
  await until(() => ps.every(p => q(p, '[data-act=ill-type]') && q(p, '[data-act=ill-type]').classList.contains('pulse')), 3000);
  check('with no typist after that wait, “We’re ready” pulses on every device on the team', ps.every(p => q(p, '[data-act=ill-type]').classList.contains('pulse')) && /\.go\.pulse\{[^}]*animation/.test(html));
  /* half-typed work is sent when the stage moves on, if the team has sent nothing */
  click(ps[0].window, q(ps[0], '[data-act=ill-type]'));
  type(ps[0].window, q(ps[0], '#p-main textarea'), 'Typed, and the facilitator moved on'); w.next();
  await until(() => (row(C, 'a/eye/' + ps[0].window.Pax.me) || {}).v === 'Typed, and the facilitator moved on', 3000);
  check('moving on sends what a phone had typed when its team had sent nothing', (row(C, 'a/eye/' + ps[0].window.Pax.me) || {}).v === 'Typed, and the facilitator moved on' && (await until(() => w.Host.el.querySelectorAll('.wall .wcard').length === 1, 2500)) && w.Host.el.querySelector('.whd .cnt b').textContent === '1' && w.Host.el.querySelector('.whd .cnt span').textContent === 'of 3 teams', row(C, 'a/eye/' + ps[0].window.Pax.me));
  /* a team that skipped a step still gets the next one */
  const a3 = w.IX['q3-work']; w.jump(a3); await until(() => ps.every(p => p.window.Pax.scr === 'phone-hmw-free'), 3000);
  click(ps[2].window, q(ps[2], '[data-act=ill-type]')); await until(() => ps[2].window.Pax.scr === 'phone-hmw', 2000);
  check('a team that sent no purpose can still write its question: both parts are simply empty', q(ps[2], '#p-main textarea').value === '' && q(ps[2], '#p-main input').value === '' && q(ps[2], '#p-main .built').value === '' && q(ps[2], '#p-main .built').getAttribute('placeholder') === 'How else might we help … to …?' && q(ps[2], '#p-main .go').disabled, txt(ps[2]));
  /* and a team that did pick a purpose finds it already in its question */
  ps[0].window.send('why', { c: ['share what changed', 'help leaders spot risks early'], k: 1 });
  await until(() => w.Host.R.of('why', 0), 3000); w.jump(a3 - 1); await sleep(40); w.jump(a3);
  await until(() => ps[0].window.Pax.scr === 'phone-hmw-free', 3000); click(ps[0].window, q(ps[0], '[data-act=ill-type]'));
  await until(() => ps[0].window.Pax.scr === 'phone-hmw' && q(ps[0], '#p-main textarea') && q(ps[0], '#p-main textarea').value !== '', 3000);
  { const P0 = ps[0], W0 = P0.window, ta = q(P0, '#p-main textarea'), who = q(P0, '#p-main input'), had = ta.value, off0 = q(P0, '#p-main .go').disabled;
    type(W0, who, 'our project leaders'); const built = q(P0, '#p-main .built').value, on1 = !q(P0, '#p-main .go').disabled;
    type(W0, ta, 'see risks a week sooner');
    check('question 3 arrives with the value already in it, from the purpose the team picked; the team adds who it is for, and can edit every word', had === 'help leaders spot risks early' && off0 && built === 'How else might we help our project leaders to help leaders spot risks early?' && on1 && q(P0, '#p-main .built').value === 'How else might we help our project leaders to see risks a week sooner?' && q(P0, '#p-main .built').tagName === 'TEXTAREA' && q(P0, '#p-main .built').getAttribute('data-act') === 'edit-question' && q(P0, '#p-main label').textContent === 'Who does it, or who is it for?' && who.getAttribute('placeholder') === 'our sales leaders' && ta.getAttribute('placeholder') === 'see where deals are getting stuck', [had, built, q(P0, '#p-main .built').value]); }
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
  check('each person taps their team, and a team nobody is on takes no part', w.Host.R.teams.map(t => t.m.length).join() === '0,1,0,0,2' && /You’re on\s*Team 5/.test(txt(ps[0])) && w.Host.R.live.length === 2 && w.Host.R.outOf('eye') === 2 && w.Host.R.notes.length === 2 && JSON.stringify(w.sharePairs(w.Host.R.live.map(t => t.i))) === '{"1":[4],"4":[1]}');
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

/* ================= 9. the test drive, and rooms from four people to a hundred ================= */
{
  const d = load(HOSTED + '#drive=' + encodeURIComponent(JSON.stringify({ form: 'mix', size: 4 })), { live: false }), w = d.window;
  await until(() => w.Host.on && w.Host.el, 2000); fast(d); w.eval(DRIVER);
  check('a test drive opens the deck with a bar that says so', w.Net.sim && q(d, '#drv').classList.contains('on') && /Test drive/.test(q(d, '#drv').textContent));
  key(w, 'j'); check('Join info in a test drive says where the code will be, with nothing to copy', q(d, '#joinovl').classList.contains('on') && !!q(d, '#joinovl .qrbig.none') && !q(d, '#joinovl .lnk')); key(w, 'Escape');
  w.jump(w.IX.join); await until(() => w.Host.R && w.Host.R.n === 14, 3000);
  check('practice people join on the join slide', w.Host.R.n === 14 && w.document.querySelectorAll('.stg .gl .gn').length === 14 && w.Host.R.N === 0 && w.Host.el.querySelector('.cnt b').textContent === '14');
  key(w, 'ArrowRight'); await sleep(30); key(w, 'ArrowRight'); await until(() => w.Host.R.N === 4 && w.Host.R.loose.length === 0, 3000);
  check('and the facilitator mixes them into teams of about four', w.Host.R.N === 4 && w.Host.R.teams.map(t => t.m.length).sort().join() === '3,3,4,4');
  const sh = w.IX['q1-work']; w.jump(sh); await until(() => w.Host.R.count('eye') === 4, 3000);
  check('the activity slide opens the devices, and one practice person on each team answers', w.Host.R.count('eye') === 4 && Object.keys(w.Host.S.a.eye).length === 4 && w.Host.step === 0 && q(d, '#b-next').textContent === 'Show the answers', [w.Host.R.count('eye'), w.Host.step]);
  check('practice teams never repeat one another, and each follows one thread from its eye-roller to its three changes', w.NOTE_ACTS.every(a => { const v = w.Bots.list.map(b => JSON.stringify(w.Bots.answer(a, b, w.Host.R))).filter(x => x !== 'null'); return v.length === 4 && new Set(v).size === 4; }) && w.Bots.LAB.length === 8 && w.Bots.LAB.every(x => x.eye && x.why.length >= 1 && x.why.length <= 4 && x.k >= 0 && x.k < x.why.length && x.val && x.ppl && x.idea && x.peak && x.chg.length === 3 && x.steps.length >= 3 && x.steps.length <= w.LIM.steps && x.mv.length === x.steps.length && x.mv.some(v => v >= 0) && x.fresh.length <= w.LIM.fresh && (x.spot === 1 ? x.at === -1 : x.spot === 0 && x.at >= 0 && x.at < x.steps.length) && [x.eye, x.val, x.ppl].concat(x.why, x.chg).every(y => y.length <= w.LIM.card) && x.steps.concat(x.fresh).every(y => y.length <= w.LIM.step) && x.idea.length <= w.LIM.idea && x.peak.length <= w.LIM.idea) && w.Bots.LAB.some(x => x.spot === 1) && w.Bots.LAB.some(x => x.spot === 0), w.Bots.LAB.length);
  check('no two practice teams share a name, in a room of any size up to twenty teams', (() => { const R = { N: 21, teamOf: () => 0 }; const names = []; for (let t = 0; t < 20; t++) { const L = w.Bots.TEAMS.length; names.push(w.Bots.TEAMS[t % L] + (t >= L ? ' ' + (Math.floor(t / L) + 1) : '')); } return new Set(names.map(w.nameKey)).size === 20 && names.every(n => n.length <= w.LIM.name); })());
  click(w, q(d, '#drv-pax')); await until(() => w.Pax.on && w.Pax.scr === 'phone-team-wait', 2000);
  check('the switch shows one participant\'s view beside the stage: someone who has just arrived and waits to be placed', q(d, '#phov').classList.contains('on') && w.fbScreen() === 'phone-team-wait' && !q(d, '#phov .num') && /Your team is coming/.test(q(d, '#phov #p-main').textContent));
  w.clearInterval(w.Pax.pollT); w.Pax.pollT = w.setInterval(w.paxPoll, 25); w.clearInterval(w.Pax.tickT); w.Pax.tickT = w.setInterval(w.paxTick, 25);
  await until(() => w.Pax.team >= 0 && w.Pax.scr === 'phone-eye' && /That’s your team’s eye-roller/.test(q(d, '#phov #p-main').textContent), 4000);
  const myT = w.Pax.team;
  check('they are put on one of the two smaller teams and see its answer, which they can change', (myT === 2 || myT === 3) && w.Host.R.teams[myT].m.length === 4 && /captured it\./.test(q(d, '#phov #p-main').textContent) && !!q(d, '#phov [data-act=change]'), [myT, q(d, '#phov #p-main').textContent]);
  click(w, q(d, '#phov [data-act=change]')); type(w, q(d, '#phov textarea'), 'Sam changed the team’s line'); click(w, q(d, '#phov .go'));
  await until(() => w.Host.R.items.eye.some(x => x.v === 'Sam changed the team’s line' && x.who === 'Sam'), 2500);
  check('what that participant sends lands in the same practice room as the team\'s answer', w.Host.R.of('eye', myT).v === 'Sam changed the team’s line' && w.Host.R.count('eye') === 4);
  key(w, 'ArrowRight'); await until(() => w.Pax.scr === 'phone-eye-after', 3000);
  check('and it follows the stage', w.Pax.scr === 'phone-eye-after' && w.document.querySelectorAll('.stg .wall .wcard').length === 4);
  click(w, q(d, '#drv-fac'));
  check('back to the facilitator\'s view', !q(d, '#phov').classList.contains('on') && w.fbScreen() === 'stage-q1-work-reveal');
  w.jump(w.DECK.length - 1); await sleep(60);
  w.eval('Bots.seed(DECK.length - 1, Host.pub.cfg, true)'); w.hostPoll(); await sleep(60);
  check('a whole practice room finishes every team\'s Lab notes: seven parts, with the extra module left out as it was at set up', w.Host.R.notes.length === 4 && w.Host.R.notes.every(n => w.Host.R.done(n) === 7 && !n.peak) && !w.Host.S.a.peak && w.Host.R.mind.n === 14 && w.Host.R.ord.n === 14, w.Host.R.notes.map(n => w.Host.R.done(n)));
  click(w, q(d, '#b-menu')); click(w, q(d, '#menu [data-act=end]')); await until(() => w.Host.ended, 2000);
  check('a test drive ends without a network', w.Host.ended && /test drive/.test(q(d, '#joinovl').textContent));
  /* the same activities in a room of four, of six, of thirty and of a hundred */
  const t = w.EPKit.tool, fitsWall = wl => { const c = +wl.style.getPropertyValue('--cols'), hh = parseInt(wl.style.getPropertyValue('--h'), 10), n = wl.querySelectorAll('.wcard').length; return Math.ceil(n / c) * (hh + 22) - 22 <= 820; };
  for (const [n, teams, cols, tall] of [[4, 2, '2', 620], [6, 2, '2', 620], [30, 8, '4', 399], [100, 20, '5', 188]]) {
    w.Bots.n = n; const ok = t.restore({ screen: 'stage-q1-work-reveal' }), R = w.Host.R, wall = w.Host.el.querySelector('.wall');
    check('a room of ' + n + ': ' + teams + ' teams, one pane for each, on a wall that shows them all at once with no scrolling', ok && R.n === n && R.live.length === teams && R.teams.every(x => x.m.length >= 2 && x.m.length <= 5) && wall.querySelectorAll('.wcard').length === teams && wall.style.getPropertyValue('--cols') === cols && wall.style.getPropertyValue('--h') === tall + 'px' && wall.classList.contains('w-two') === (teams === 2) && fitsWall(wall) && w.Host.el.querySelector('.whd .cnt b').textContent === String(teams), [R.n, R.live.length, wall.getAttribute('style'), R.teams.map(x => x.m.length)]);
    check('a room of ' + n + ': no two teams hold the same name', new Set(R.live.map(x => w.nameKey(x.name))).size === teams && Object.keys(R.taken).length === 0, R.live.map(x => x.name));
    for (const sc of ['stage-map-work-reveal', 'stage-automate-work-reveal', 'stage-share-work-reveal']) { t.restore({ screen: sc }); const sw = w.Host.el.querySelector('.wall');
      check('a room of ' + n + ': ' + (sc === 'stage-share-work-reveal' ? 'every team\'s three changes fit' : sc === 'stage-map-work-reveal' ? 'every team\'s list of steps fits' : 'every team\'s new workflow fits') + ' on one wall', sw.querySelectorAll('.wcard').length === teams && fitsWall(sw) && (sc === 'stage-share-work-reveal' ? sw.querySelectorAll('.wcard ol li').length === teams * 3 : sc === 'stage-automate-work-reveal' ? sw.querySelectorAll('.wcard.sb .shape').length === teams && (teams > 10 ? sw.querySelectorAll('.wcard .fsum').length === teams && !sw.querySelector('.wcard .story') : sw.querySelectorAll('.wcard.sb .story').length === teams) : sw.querySelectorAll('.wcard.sb .story').length === teams), sw.getAttribute('style')); }
    t.restore({ screen: 'stage-find-team-reveal' });
    check('a room of ' + n + ': the team slide shows every team and every name', w.Host.el.querySelectorAll('.tgrid .tp').length === teams && w.Host.el.querySelectorAll('.tgrid .tp .gn').length === n && +w.Host.el.querySelector('.tgrid').style.getPropertyValue('--cols') >= 1, w.Host.el.querySelector('.tgrid').getAttribute('style'));
    t.restore({ screen: 'stage-share-talk' });
    { const prs = w.Host.pub.pr || {}, rows = w.Host.el.querySelectorAll('.pairs .pair');
      check('a room of ' + n + ': every team shares with one other team', Object.keys(prs).length === teams && Object.keys(prs).every(k => prs[k].length === 1 && prs[prs[k][0]][0] === +k) && rows.length === teams / 2 && Array.from(rows).every(r => r.querySelectorAll('b').length === 2), [prs, rows.length]); }
    t.restore({ screen: 'stage-mind-split' });
    check('a room of ' + n + ': everyone\'s swipes are in the split, and the order counts everyone', w.Host.R.mind.n === n && w.Host.el.querySelectorAll('.dv-r').length === 8 && t.restore({ screen: 'stage-tesla-order-reveal' }) && w.Host.R.ord.n === n && w.Host.R.ord.pct.reduce((x, y) => x + y, 0) >= 99 && w.Host.el.querySelectorAll('.opts li.top').length === 1, [w.Host.R.mind.n, w.Host.R.ord]);
    t.restore({ screen: 'stage-close-page' });
    check('a room of ' + n + ': every team has finished Lab notes at the close, and they fit in the rows a device fetches', w.Host.R.notes.length === teams && w.Host.R.notes.every(x => w.Host.R.done(x) === 7) && Object.keys(w.blobRows('xfin', w.finalList(w.Host.R), 0)).length <= 14, Object.keys(w.blobRows('xfin', w.finalList(w.Host.R), 0)).length);
  }
  /* an odd number of teams: the last three share together */
  w.Bots.n = 11; t.restore({ screen: 'stage-share-talk' });
  check('with an odd number of teams, the last three share together and nobody is left out', w.Host.R.live.length === 3 && w.Host.el.querySelectorAll('.pairs .pair').length === 1 && w.Host.el.querySelectorAll('.pairs .pair b').length === 3, [w.Host.R.live.length, w.Host.el.querySelector('.pairs').textContent]);
  w.Bots.n = 14;
  /* Back undoes the last press: the answers come down and the devices open again, and only then does it leave the slide */
  t.restore({ screen: 'stage-q1-work-reveal' });
  { const at = () => w.DECK[w.Host.i].id + ':' + w.Host.step, n0 = w.Host.R.count('eye'), wall0 = w.Host.el.querySelectorAll('.wall .wcard').length;
    w.next(); const a = at(); w.back(); const b = at(), walled = w.Host.el.classList.contains('walled'), can = w.canReopen();
    w.back(); const c = at(), open = w.Host.el.querySelector('.band.act').classList.contains('open') && !w.Host.el.querySelector('.wall .wcard') && !w.Host.el.classList.contains('walled'), toast = q(d, '#toast').textContent, kept = w.Host.R.count('eye') === n0 && w.Host.run && w.Host.left >= 58000 && w.Host.pub.cue.st === 0;
    w.back(); const e = at();
    check('Back undoes the last press: from the next slide it shows the activity with its answers up, once more opens its devices again with every answer kept and a minute on the clock, and once more goes to the slide before', a === 'q2:0' && b === 'q1-work:1' && walled && can && wall0 === 4 && c === 'q1-work:0' && open && /devices are open again/.test(toast) && kept && e === 'q1:0', [a, b, c, e, toast, kept]);
    t.restore({ screen: 'stage-tesla-order-reveal' }); const o0 = w.Host.R.ord.n, shown0 = w.Host.el.classList.contains('counted'); w.back(); const s1 = at(), shown = w.Host.el.classList.contains('counted'), cue = w.Host.pub.cue.st; w.back(); const s2 = at();
    check('the same on a slide people answer alone: one Back takes the shares down and opens the devices, the next goes to the story before it', shown0 && s1 === 'tesla-order:0' && !shown && cue === 0 && w.Host.R.ord.n === o0 && o0 === 14 && s2 === 'tesla:0', [s1, shown, cue, s2]);
    t.restore({ screen: 'stage-share-work-reveal' }); w.eval('Object.keys(Sim.rows).forEach(function (k) { if (k.indexOf("a/chg/") === 0) delete Sim.rows[k]; }); var S9 = Sim.read().state; Host.S = S9; Host.S.pub = Host.pub; Host.R = digest(S9); Host.lv = {}; liveRender(true);');
    check('a wall with nothing on it says how to open the devices again', w.Host.el.querySelector('.wall .wnone').textContent === 'Nothing has come in yet. Back opens the devices again.' && !w.Host.el.querySelector('.wall .wcard') && w.canReopen()); }
  /* on every wall a team's name comes first, and a wall that is drawn again does not play its arrival again */
  t.restore({ screen: 'stage-q2-work-reveal' });
  { const cards = () => Array.from(w.Host.el.querySelectorAll('.wall .wcard')), names = w.Host.R.teams.map(x => x.name), first = cards().every(c => c.firstElementChild.tagName === 'B' && names.includes(c.firstElementChild.textContent) && c.children[1].tagName === 'H4' && c.lastElementChild.tagName === 'Q'), fresh = !w.Host.el.querySelector('.wall').classList.contains('still');
    w.Host.lv = {}; w.liveRender(); const still = w.Host.el.querySelector('.wall').classList.contains('still') && cards().length === 4;
    click(w, cards()[0]); const by = q(d, '#spot .spot-card').firstElementChild;
    check('on every wall a team\'s name is the first thing on its pane, and on the answer put up large; a wall drawn again keeps still', cards().length === 4 && first && fresh && still && !!w.Host.spot && by.classList.contains('spot-by') && names.includes(by.textContent.replace(/^.*? · /, '')) , [first, fresh, still, by.outerHTML]); key(w, 'Escape'); }
  /* the new workflows: a shape for each, the how of each change when one or two teams are up, and always when one is put up large */
  w.Bots.n = 8; t.restore({ screen: 'stage-automate-work-reveal' });
  { const two = w.Host.el.querySelectorAll('.wall .wcard').length, hows2 = w.Host.el.querySelectorAll('.wall .wcard .story small').length, bars = Array.from(w.Host.el.querySelectorAll('.wall .wcard')).every(c => c.querySelectorAll('.shape i').length === c.querySelectorAll('.story li').length && c.querySelectorAll('.shape i').length >= 4);
    w.Bots.n = 14; t.restore({ screen: 'stage-automate-work-reveal' }); const four = w.Host.el.querySelectorAll('.wall .wcard').length, hows4 = w.Host.el.querySelectorAll('.wall .wcard .story small').length, newAt = Array.from(w.Host.el.querySelector('.wall .wcard').querySelectorAll('.story li')).findIndex(li => li.classList.contains('m3'));
    click(w, w.Host.el.querySelector('.wall .wcard')); const big = q(d, '#spot .spot-card'), bigHow = big.querySelectorAll('.story small').length, bigShape = big.querySelectorAll('.shape i').length;
    check('each new workflow leads with its shape, one bar for each step; one or two teams also show how each change is made, and an answer put up large always does; a new step sits where the team put it', two === 2 && hows2 >= 2 && bars && four === 4 && hows4 === 0 && newAt === 2 && bigHow >= 1 && bigShape >= 5 && /AI drafts it from what leads already log/.test(big.textContent), [two, hows2, bars, four, hows4, newAt, bigHow, bigShape]); key(w, 'Escape'); }
  /* the join slide's wording follows the format chosen in set up */
  { t.restore({ screen: 'stage-join' }); const room = [w.Host.el.querySelector('[data-id="team-lead"]').textContent, w.Host.el.querySelector('[data-id="join-how"]').textContent], dots = Array.from(w.Host.el.querySelectorAll('.gl .gn')), dotted = dots.length === 14 && dots.every((e, i) => e.classList.contains('d' + (i % 5)));
    w.eval('Host.pub.cfg.form = "rooms"; Host.lv = {}; liveRender(true);'); const call = [w.Host.el.querySelector('[data-id="team-lead"]').textContent, w.Host.el.querySelector('[data-id="join-how"]').textContent];
    check('in a room the join slide says to scan the code; on a call it points to the link in the chat; and each name that arrives has a dot of its own', room.join('|') === 'Scan the code and add your first name.|Scan the code with your phone’s camera.' && call.join('|') === 'Open the link in the chat and add your first name.|Or scan the code with your phone’s camera.' && dotted && /press J, copy the link and paste it there/.test(facOf(w.DECK[w.IX.join])), [room, call, dotted]); }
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
  await until(() => /1 of 43/.test(body()), 2000);
  const plain = s => { const e = nw.document.createElement('div'); e.innerHTML = s; return e.textContent; };
  check('the notes window opens on the slide the deck is on, with the script, Back and Next', nw.App.role === 'notes' && /1 of 43, Welcome/.test(body()) && body().includes(plain([].concat(w.DECK[0].say)[0])) && !!q(nd, '[data-act=n-back]') && !!q(nd, '[data-act=n-next]') && !w.Host.el.textContent.includes(plain([].concat(w.DECK[0].say)[0])), body().slice(0, 160));
  click(nw, q(nd, '[data-act=n-next]')); await until(() => w.Host.i === 1 && /2 of 43/.test(body()), 2000);
  check('Next in the notes window moves the deck, and the notes follow; the count is of the slides that will run, so the extra module left out at set up is not in it', w.Host.i === 1 && /2 of 43/.test(body()) && w.shownAll(1) === 43 && w.shownAt(w.DECK.length - 1) === 43 && w.shownAt(w.IX['close-page']) === w.shownAt(w.IX['share-work']) + 1);
  /* live words: what the script leaves a gap for, filled in and marked as soon as it is known */
  const marks = () => Array.from(nw.document.querySelectorAll('#n-body mark.lv')).map(m => (m.classList.contains('wait') ? '?' : '') + m.textContent);
  w.jump(w.IX.join); await until(() => w.Host.R && w.Host.R.n === 14, 3000);
  w.jump(w.IX['find-team']); await until(() => marks().includes('14 people are in'), 2000);
  check('before the mix, the notes say how many are in and what the mix will make, each marked', marks().join('|') === '14 people are in|4 teams of 3 or 4', marks());
  w.next(); await until(() => w.Host.R.N === 4 && marks().includes('14 of 14 on a team'), 3000);
  check('after it, they say how many teams there are and how many people are on one', marks().join('|') === '14 people are in|4 teams|14 of 14 on a team', marks());
  w.jump(w.IX['pond-reveal']); await until(() => /of 43, The opener/.test(body()) && marks().length === 2, 2000);
  check('a gap nobody can fill yet shows as a dashed blank with the gap\'s own words', marks().join('|') === '?Team name|?their guess' && nw.document.querySelectorAll('#n-body mark.lv.wait').length === 2 && !/\[Team name\]/.test(body()), marks());
  w.eval('Bots.seed(IX["pond-reveal"], Host.pub.cfg, true)'); w.hostPoll(); await until(() => marks().length === 2 && marks()[0].charAt(0) !== '?', 3000);
  check('once the guesses are in, the script names the closest team and its guess, marked so they stand out', marks()[0] === w.Host.R.teams[w.Host.R.win.pond.t].name && /^[A-Z][a-z]+ \d+$/.test(marks()[1]) && !nw.document.querySelector('#n-body mark.lv.wait'), marks());
  w.eval('Bots.seed(IX["mind-split"], Host.pub.cfg, true)'); w.hostPoll(); w.jump(w.IX['mind-split']); await until(() => marks().length === 2 && /minded/.test(marks()[1]), 3000);
  check('on “Where we split” the script names the card nearest an even split and how it split', marks()[0] === '“' + w.CARDS[w.Host.R.mind.near].replace(/\.$/, '') + '”' && marks()[1] === w.Host.R.mind.pct[w.Host.R.mind.near] + '% minded and ' + (100 - w.Host.R.mind.pct[w.Host.R.mind.near]) + '% were fine with it', marks());
  w.eval('Bots.seed(IX["tesla-order"], Host.pub.cfg, true)'); w.hostPoll(); w.jump(w.IX['tesla-order']); w.next(); await until(() => /of 46, Automate it/.test(body()) && marks().length >= 2 && /% of us$/.test(marks()[1]), 3000);
  check('on the order it names what most people would try first, and its share', marks()[0] === '“' + w.QUIZ[w.Host.R.ord.top] + '”' && marks()[1] === w.Host.R.ord.pct[w.Host.R.ord.top] + '% of us', marks());
  w.jump(w.IX['close-next']); await until(() => /of 46, The close/.test(body()), 2000);
  check('“What happens next” reads out the line from set up, or the line the slide falls back to, and leaves a blank for one that was not given', marks().join('|') === 'Your Lab notes are yours. Download a copy from your device before you go.|?when people hear back', marks());
  check('the page that draws the stage never shows these marks: they are for the notes window alone', !w.document.querySelector('.stg mark') && w.LIVE_GAPS.length === 15 && w.DECK.every(x => (sayOf(x) + facOf(x)).split('[').slice(1).every(g => /^(room|call)\]/.test(g) || w.LIVE_GAPS.includes('[' + g.split(']')[0] + ']'))) && w.DECK.every(x => [].concat(x.say || [], x.fac || []).every(l => !/\[(room|call)\]/.test(l.replace(/^\[(room|call)\] /, '')))), w.DECK.map(x => (sayOf(x) + facOf(x)).match(/\[[^\]]+\]/g)).filter(Boolean));
  /* the slide before an activity says so at the top of its notes */
  w.jump(w.IX.q1); await until(() => /of 43, Question 1/.test(body()) && /Coming up/.test(body()), 2000);
  const roomQ1 = body();
  check('the slide before an activity leads its notes with what is coming: the activity, the time on its clock and who works', nw.document.querySelector('#n-body .up b').textContent === 'Coming up: an activity' && nw.document.querySelector('#n-body .up span').textContent === 'What makes you roll your eyes?, 4:00 on the clock, in teams.' && nw.document.querySelector('#n-body .up').previousElementSibling.tagName === 'H2' && w.comingUp(w.IX['q1-work']) === '' && w.comingUp(w.IX.cover) === '' && /each person on their own device/.test(w.comingUp(w.IX['pond-ask'] - 1)) && w.DECK.every((x, i) => { const nx = w.nextShown(i), c = (nx && nx.cue) || {}; return !!w.comingUp(i) === !!((c.a || c.talk) && c.a !== 'join' && !(x.cue || {}).a); }), roomQ1.slice(0, 200));
  w.jump(w.IX['q1-work']); await until(() => /of 43, Question 1/.test(body()) && /In so far/.test(body()), 3000);
  check('on an activity, the notes carry the script and a line for the facilitator with the time', /Time: about five minutes\./.test(body()) && [].concat(w.DECK[w.IX['q1-work']].say).every(x => body().includes(plain(x))) && /Next: /.test(body()) && /“We’re ready”/.test(body()) && !nw.document.querySelector('#n-body .up'), body().slice(0, 200));
  check('the devices open as the slide arrives, so the notes count the answers as they come in', /In so far: \d of 4 teams/.test(body()) && nw.document.querySelector('#n-body .fn.in mark.lv') !== null && !/scroll/.test(body()), body().slice(-260));
  check('the script speaks of mapping, of the steps in a user\'s experience and of one other team, and never of drawing, lanterns, storyboards or five actions', (t => !/storyboard/i.test(t) && !/five actions/i.test(t) && !/I’ll type/.test(t) && !/on paper/i.test(t) && /Describe the way your user experiences your idea in 3-8 steps\./.test(t) && !/step \d of 6/i.test(t) && !/\bJudge it\b/.test(t) && !/\bDraw it\b/.test(t) && !/lantern/i.test(t) && !/pothole filled/i.test(t) && /one other team/.test(t) && /Map it/.test(t))(w.DECK.map(x => sayOf(x) + facOf(x) + x.h).join(' ')));
  /* the count follows the extra module as it is added and taken out again, on the bar and in the notes window, and so does what comes next */
  { w.jump(w.IX['share-work']); await until(() => /of 43, Share it/.test(body()), 2000); const off = [q(d, '#b-where').textContent, /Next: Three questions, then four actions|Next: The whole method/.test(body()) || /Next: /.test(body()), w.nextShown(w.Host.i).id];
    w.optSet('peak', true); await until(() => /of 47, Share it/.test(body()), 2000); const on = [q(d, '#b-where').textContent, w.nextShown(w.Host.i).id, body().match(/Slide \d+ of \d+/)[0]];
    w.optSet('peak', false); await until(() => /of 43, Share it/.test(body()), 2000);
    check('adding the extra module from More changes the slide count on the bar and in the notes window at once, and what the notes say comes next; taking it out changes them back', /^\d+ of 43, Share it$/.test(off[0]) && off[2] === 'close-page' && /^\d+ of 47, Share it$/.test(on[0]) && on[1] === 'peak-story' && /of 47$/.test(on[2]) && /of 43, Share it/.test(body()) && /Build a peak is off\./.test(q(d, '#toast').textContent), [off, on]); }
  /* in a room or on a call: the notes are written for the format chosen at set up */
  { w.jump(w.IX['automate-work']); await until(() => /Automate it/.test(body()) && /Walk the tables\./.test(body()), 2000); const roomAw = body();
    w.eval('Host.pub.cfg.form = "rooms"');
    w.jump(w.IX.q1); await until(() => /Have the breakout rooms ready\./.test(body()), 2000); const callQ1 = body();
    w.jump(w.IX['automate-work']); await until(() => /Drop in on the breakout rooms\./.test(body()), 2000); const callAw = body();
    w.jump(w.IX['share-talk']); await until(() => /one for each pair of teams/.test(body()), 2000); const callSh = body();
    w.jump(w.IX.join); await until(() => /Open the link in the chat/.test(body()), 2000); const callJoin = body();
    w.jump(w.IX.teams); await until(() => /still in their breakout rooms/.test(body()), 2000); const callTn = body();
    w.eval('Host.pub.cfg.form = "mix"'); w.jump(w.IX.cover); await until(() => /Leave this slide up/.test(body()), 2000); const roomCover = body();
    check('the notes are written for the format chosen at set up: in a room they say to walk the tables; on a call they say to drop in on the breakout rooms, when to open them and to have them ready; and a line written for the other format never shows', /Walk the tables\./.test(roomAw) && !/breakout/i.test(roomAw) && !/breakout/i.test(roomQ1) && !/breakout|Share this window/i.test(roomCover) && /Drop in on the breakout rooms\./.test(callAw) && !/Walk the tables/.test(callAw) && /Open the breakout rooms now\. Bring everyone back when the clock ends\./.test(callAw) && /Have the breakout rooms ready\./.test(callQ1) && /Open the breakout rooms now, one for each pair of teams\. The slide shows the pairs\./.test(callSh) && /Teams are still in their breakout rooms from the last slide\. Bring everyone back once the naming is closed\./.test(callTn) && !/Open the breakout rooms now/.test(callTn) && /Open the link in the chat/.test(callJoin) && !/Take out a phone or a laptop and scan/.test(callJoin) && !/\[(room|call)\]/.test(roomAw + callAw + roomQ1 + callQ1 + callSh + callJoin + roomCover), [roomAw.slice(0, 120), callAw.slice(0, 120)]);
    check('every line that only makes sense with people in one room has a line beside it for a call, and no untagged line sends anyone to a table, a flip chart or a show of hands', w.DECK.every(x => ['say', 'fac'].every(k => { const L = [].concat(x[k] || []); return L.filter(l => /^\[room\]/.test(l)).length === 0 || L.some(l => /^\[call\]/.test(l)) || /sketch a rough one|Mixing:|Anyone who joins after the mix|Teams people already know|If you already know your team/.test(L.filter(l => /^\[room\]/.test(l)).join(' ')); })) && w.DECK.every(x => [].concat(x.say || [], x.fac || []).filter(l => !/^\[(room|call)\]/.test(l)).every(l => !/walk the tables|flip chart|show of hands|on paper|sit together/i.test(l))), w.DECK.map(x => [x.id, [].concat(x.say || [], x.fac || []).filter(l => /^\[room\]/.test(l)).length, [].concat(x.say || [], x.fac || []).filter(l => /^\[call\]/.test(l)).length]).filter(r => r[1] !== r[2])); }
  /* a raised hand is named in the notes window too */
  { w.jump(w.IX['q1-work']); await until(() => /of 43, Question 1/.test(body()) && w.Host.R && w.Host.R.teams.length === 4, 3000);
    w.eval('Sim.set("hand/1/x1", { on: 1, i: Host.i, ts: Net.wnow() + 5, n: "Ana" })'); w.hostPoll(); await until(() => nw.document.querySelector('#n-body .up.hand'), 3000);
    const hp = nw.document.querySelector('#n-body .up.hand');
    check('a raised hand shows on the bar and is named at the top of the notes window, and never on the slide', !!hp && hp.querySelector('b').textContent === 'Hand up' && hp.querySelector('span').textContent === w.Host.R.teams[1].name && !q(d, '#b-hand').classList.contains('hide') && !w.Host.el.textContent.includes('Hand up'), hp && hp.textContent);
    click(w, q(d, '#b-hand')); const cardRow = q(d, '#handcard .hrow'), cardSays = cardRow && cardRow.querySelector('b').textContent + '|' + cardRow.querySelector('span').textContent;
    check('the card on the bar names the team and the person', cardSays === w.Host.R.teams[1].name + '|Ana', cardSays);
    click(w, q(d, '#handcard [data-act="hand-1"]')); await until(() => !nw.document.querySelector('#n-body .up.hand'), 3000);
    check('and lowering it on the bar clears it from the notes', !nw.document.querySelector('#n-body .up.hand') && q(d, '#b-hand').classList.contains('hide')); }
  w.clearInterval(w.Host.pollT); w.clearInterval(w.Host.tickT);
}

/* ================= 10. the feedback hook, the phone's own screens, and the page's own rules ================= */
{
  const d = load(HOSTED + '?feedback=K7QX2M'), w = d.window, t = w.EPKit.tool;
  const secs = t.sections(), all = secs.reduce((a, s) => a.concat(s.screens), []);
  check('the hook names the tool and lists every screen once', t.id === 'reimagination-lab-workshop' && new Set(all).size === all.length && all.length >= 110 && secs[0].name === 'Set up' && secs.some(s => s.name === 'On a device'), all.length);
  check('every slide, every step of a slide and every phone screen of an activity has a screen', w.DECK.every(x => { const c = x.cue || {}, cap = c.tk ? 1 : 0; return all.includes('stage-' + x.id) && (!c.tk || all.includes('stage-' + x.id + '-open')) && (!((c.steps || 0) > cap) || all.includes('stage-' + x.id + '-reveal')) && (!c.a || c.a === 'join' || c.a === 'team' || (all.includes('phone-' + c.a) && (!c.tk || all.includes('phone-' + c.a + '-talk')))); }) && ['phone-team-wait', 'phone-team-pick', 'phone-team', 'phone-talk', 'phone-rv-list', 'phone-rv-wrap', 'phone-rv-pond', 'phone-rv-mind', 'phone-rv-ord', 'phone-ord', 'phone-map', 'phone-mov', 'phone-eye-free', 'phone-eye-watch'].every(s => all.includes(s)) && !all.some(s => /quiz|draw|placing/.test(s)), all.filter(s => /quiz|draw/.test(s)));
  let ok = true; const bad = [];
  for (const sc of all) { let r = false; try { r = t.restore({ screen: sc, settings: {} }); } catch (e) { bad.push(sc + ' threw ' + e.message); ok = false; continue; } if (r !== true || t.screen() !== sc) { ok = false; bad.push(sc + ' -> ' + t.screen()); } }
  check('every screen rebuilds with made-up content, and names itself', ok, bad.slice(0, 8));
  t.restore({ screen: 'phone-why', settings: {} });
  { const cur = w.fbScreen ? w.fbScreen() : '', dots = () => q(d, '#p-dots');
    t.restore({ screen: 'phone-join' }); await sleep(30);
    const jm = q(d, '#p-main .jmast'), join = [!!jm && jm.firstElementChild.textContent, !!jm && jm.querySelector('.ep').getAttribute('aria-label'), !!jm && jm.querySelector('.ep').getAttribute('role'), dots().classList.contains('wait')].join('|');
    t.restore({ screen: 'phone-tn-free' }); await sleep(30); const tnWait = dots().classList.contains('wait');
    t.restore({ screen: 'phone-eye-free' }); await sleep(30); const q1Wait = dots().classList.contains('wait');
    check('the join card carries the workshop\'s name and the ExperiencePoint logo, the real one, and the seven steps in a device\'s header stay out of sight until Question 1', join === 'Reimagination Lab workshop|ExperiencePoint|img|true' && tnWait && !q1Wait && /\.ph-steps\.wait\{visibility:hidden\}/.test(html) && /\.ph \.jmast \.ep\{[^}]*background:var\(--epd\)/.test(html) && /\.ph-col:has\(\.jmast\)\{width:min\(660px,calc\(100vw - 96px\)\)\}/.test(html), [join, tnWait, q1Wait]);
    t.restore({ screen: 'phone-team' }); await sleep(30);
    w.eval('Pax.name = "Maximiliano Jose"; paxDraw(true);'); await sleep(30);
    const tps = Array.from(w.document.querySelectorAll('#p-main .teampic .tp')).map(e => [e.textContent.length, e.classList.contains('xl') ? 'xl' : e.classList.contains('lg') ? 'lg' : '']);
    check('a long first name gets smaller type in its circle, so it stays clear of the edge: over eight letters a step down, over twelve another', tps.length >= 2 && tps[0][0] === 16 && tps[0][1] === 'xl' && tps.every(x => x[1] === (x[0] > 12 ? 'xl' : x[0] > 8 ? 'lg' : '')) && /\.ph \.teampic \.tp\.lg\{font-size:calc\(var\(--f,16px\)\*\.84\)\}/.test(html) && /\.ph \.teampic \.tp\.xl\{font-size:calc\(var\(--f,16px\)\*\.68\)\}/.test(html), tps);
    check('four things testers saw are put right in the styles: the number on set up is plain text between its two buttons, the A, B and C on a laptop sit clear of their lines, the three questions on Share it stay on one line each, and the last slide keeps its two lines to one line each', /\.studio \.num,\.studio \.num:active\{min-height:0;border:0;border-radius:0;background:none;color:inherit;cursor:default\}/.test(html) && /body>\.ph:not\(\.studio\) \.ph-main \.choices \.ghost:has\(\.abc\)\{padding-left:76px\}/.test(html) && /\.stg \.rl \.lww p\{font-size:44px;white-space:nowrap\}/.test(html) && /\.stg \.rl \.lww span\{white-space:normal\}/.test(html) && /\.stg \.rl \.lp h2\{[^}]*white-space:nowrap\}/.test(html) && /\.stg \.rl \.lp \.lede\{[^}]*white-space:nowrap/.test(html));
    check('a device\'s header keeps one height whether or not the clock is showing, so the card under it does not shift when an activity opens or closes: the step\'s name holds the clock\'s height, on a phone and on a laptop', /\.ph \.ph-where\{display:flex;align-items:flex-end;min-height:21px\}/.test(html) && /body>\.ph:not\(\.studio\) \.ph-where\{min-height:25px\}/.test(html) && /\.ph-time\{font:700 17px\/1 var\(--sans\)/.test(html) && /\.ph-time\{border-radius:14px;padding:2px 8px;margin-right:-8px\}/.test(html) && /body>\.ph:not\(\.studio\) \.ph-time\{font-size:21px\}/.test(html));
    if (cur) { t.restore({ screen: cur }); await sleep(30); } }
  check('a device is one glass card over a soft picture, with a quiet header: the step it is on, the clock, and seven thin steps', !!q(d, '#p-ph .ph-bg') && w.document.querySelectorAll('#p-ph .ph-bg i').length === 3 && !!q(d, '#p-ph .ph-main') && q(d, '#p-where').textContent === 'Question 2' && w.document.querySelectorAll('#p-dots i').length === 7 && w.document.querySelectorAll('#p-dots i.on').length >= 1 && !q(d, '#p-dots circle'), [q(d, '#p-where').textContent, w.document.querySelectorAll('#p-dots i').length, q(d, '#p-ph').className]);
  { const rg = () => Array.from(w.document.querySelectorAll('#p-main .rungs input')), more = () => q(d, '#p-main [data-act=ask-again]'), go = () => q(d, '#p-main [data-act=to-pick]');
    const n0 = rg().length, off0 = go().disabled && more().disabled;
    type(w, rg()[0], 'share updates'); const one = go().textContent, canMore = !more().disabled;
    click(w, more()); const n1 = rg().length; type(w, rg()[1], 'keep projects moving'); const two = go().textContent;
    click(w, more()); click(w, more()); const n3 = rg().length; type(w, rg()[2], 'ship on time'); click(w, more()); const n4 = rg().length; type(w, rg()[3], 'keep customers'); const gone = more().classList.contains('hide');
    click(w, go());
    const picks = Array.from(w.document.querySelectorAll('#p-main .choices button')), head = q(d, '#p-main h1').textContent, sub = txt(d, '#p-main');
    check('“in order to?” is asked one line at a time, as often as a team needs, up to four', n0 === 1 && off0 && canMore && n1 === 2 && n3 === 3 && n4 === 4 && gone && one === 'That’s its real purpose' && two === 'Next: pick its real purpose', [n0, off0, canMore, n1, n3, n4, gone, one, two]);
    check('then the team picks the line that is its real purpose: broad enough for many ideas, specific enough to design around; each line carries a letter, A to D, so people can say which they mean', head === 'Which line is its real purpose?' && /Broad enough for many ideas\. Specific enough to design around\./.test(sub) && picks.length === 4 && picks.map(b => b.querySelector('.abc').textContent).join('') === 'ABCD' && picks.every(b => b.querySelector('.abc').getAttribute('aria-hidden') === 'true' || /^[A-D]/.test(b.textContent)) && picks[0].textContent === 'AWe do this in order toshare updates' && picks[3].textContent === 'Din order tokeep customers' && !!q(d, '#p-main [data-act=back-lines]'), [head, picks.map(b => b.textContent)]);
    click(w, picks[2]);
    check('the pick is the team\'s answer, with a pop of bubbles as it lands', w.Pax.mine.why && w.Pax.mine.why.k === 2 && w.Pax.mine.why.c.length === 4 && /That’s its real purpose\./.test(txt(d, '#p-main')) && /Ship on time/.test(txt(d, '#p-main')) && !!q(d, '#p-ph .bub') && w.document.querySelectorAll('#p-ph .bub i').length === 18, [w.Pax.mine.why, txt(d, '#p-main')]); }
  t.restore({ screen: 'phone-hmw', settings: {} });
  { const a = q(d, '#p-main textarea'), i = q(d, '#p-main input'); type(w, i, ''); type(w, a, 'To cut the noise.'); const B = () => q(d, '#p-main .built'), half = B().getAttribute('placeholder'), empty = B().value, off = q(d, '#p-main .go').disabled; type(w, i, 'for our team');
    check('the question reads back as it is typed, in the one form, and needs both parts before it can be sent', half === 'How else might we help … to cut the noise?' && empty === '' && off && B().value === 'How else might we help our team to cut the noise?' && !q(d, '#p-main .go').disabled && q(d, '#p-main h1').textContent === 'How else might we…?' && q(d, '#p-main [data-act=rebuild]').classList.contains('hide'), [half, B().value]);
    /* the built question is a box of its own: a team can rewrite it, go back to the built one, and send its own words */
    type(w, B(), 'How else could our team cut the noise by Friday?'); const own = !q(d, '#p-main [data-act=rebuild]').classList.contains('hide'); type(w, i, 'for everyone'); const kept = B().value;
    click(w, q(d, '#p-main [data-act=rebuild]')); const back = B().value, hid = q(d, '#p-main [data-act=rebuild]').classList.contains('hide');
    type(w, B(), 'How else could our team cut the noise by Friday?'); click(w, q(d, '#p-main .go'));
    check('a team can rewrite the question itself: its own words are kept while the boxes change, one tap builds it from the boxes again, and what it sends is what it wrote', own && kept === 'How else could our team cut the noise by Friday?' && back === 'How else might we help everyone to cut the noise?' && hid && w.Pax.mine.hmw.q === 'How else could our team cut the noise by Friday?' && w.Pax.mine.hmw.p === 'for everyone' && w.hmwQ(w.Pax.mine.hmw) === 'How else could our team cut the noise by Friday?' && w.hmwQ({ v: 'cut noise', p: 'us' }) === 'How else might we help us to cut noise?' && /How else could our team cut the noise by Friday\?/.test(txt(d, '#p-main')), [own, kept, back, hid, w.Pax.mine.hmw]); }
  t.restore({ screen: 'phone-map', settings: {} });
  { const inp = () => q(d, '#p-main .lb-row input'), plus = () => q(d, '#p-main [data-act=add-line]'), items = () => Array.from(w.document.querySelectorAll('#p-main .lb-list li span')).map(e => e.textContent);
    Array.from(w.document.querySelectorAll('#p-main [data-act=drop-line]')).forEach(() => click(w, q(d, '#p-main [data-act=drop-line]')));
    const empty = items().length === 0 && plus().disabled && q(d, '#p-main .go').disabled && inp().getAttribute('placeholder') === 'What happens first?';
    type(w, inp(), 'A request comes in'); const can = !plus().disabled; click(w, plus()); const after1 = [items().join('|'), inp().value, inp().getAttribute('placeholder'), q(d, '#p-main .go').disabled].join('~');
    type(w, inp(), 'Someone answers it'); inp().dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); const two = items().join('|'), notYet = q(d, '#p-main .go').disabled;
    type(w, inp(), 'They hear back'); click(w, plus()); const sendable = notYet && !q(d, '#p-main .go').disabled && items().length === 3 && q(d, '#p-main h1').textContent === 'Describe the way your user experiences your idea in 3-8 steps.';
    click(w, q(d, '#p-main [data-act=drop-line]')); const dropped = items().join('|');
    for (let k = 0; k < 9; k++) { if (inp().disabled) break; type(w, inp(), 'Step ' + k); click(w, plus()); }
    check('the steps of a user\'s experience are built one line at a time: one box and a plus, each line joining the list above, with a way to take one out, and three steps are the fewest a team can send', empty && can && after1 === 'A request comes in~~What happens next?~true' && two === 'A request comes in|Someone answers it' && sendable && dropped === 'Someone answers it|They hear back', [empty, can, after1, two, sendable, dropped]);
    check('and it stops at eight steps', items().length === 8 && inp().disabled && plus().disabled && /That’s all 8\./.test(inp().getAttribute('placeholder')), [items().length, inp().getAttribute('placeholder')]); }
  t.restore({ screen: 'phone-peak', settings: {} }); await until(() => w.document.querySelectorAll('#p-main .story li').length >= 3, 3000);
  { const bs = () => Array.from(w.document.querySelectorAll('#p-main .row.two button')), story = () => Array.from(w.document.querySelectorAll('#p-main .story li'));
    const names = bs().map(b => b.textContent).join('|'), acts = bs().map(b => b.getAttribute('data-act')).join(), n = story().length;
    click(w, bs()[0]); const tappable = w.document.querySelectorAll('#p-main .story li button').length, hint = /Tap the step where it happens\./.test(txt(d, '#p-main'));
    type(w, q(d, '#p-main textarea'), 'a thank-you by name'); const needsStep = q(d, '#p-main .go').disabled;
    click(w, q(d, '#p-main [data-act=step-1]')); const marked = story().map(li => li.classList.contains('pk') ? 1 : 0).join(''), kept = q(d, '#p-main textarea').value, ready = !q(d, '#p-main .go').disabled;
    click(w, bs()[1]); const ending = story().map(li => li.classList.contains('en') ? 1 : 0).join(''), noTap = w.document.querySelectorAll('#p-main .story li button').length;
    check('what a team adds is one choice of two, a peak or a better ending, and the third choice is gone', names === 'A peak|A better ending' && acts === 'spot-0,spot-1' && !/pothole/i.test(txt(d, '#p-main')), [names, acts]);
    check('the team\'s steps are on the peak screen: for a peak the team taps the step where it happens, and for a better ending the last step is marked', n >= 3 && tappable === n && hint && needsStep && marked.indexOf('1') === 1 && marked.split('1').length === 2 && kept === 'a thank-you by name' && ready && ending === '0'.repeat(n - 1) + '1' && noTap === 0 && /How does it end now\?/.test(txt(d, '#p-main')), [n, tappable, hint, needsStep, marked, kept, ready, ending, noTap]);
    /* each kind keeps its own words, and a team can send both */
    const dot = bs()[0].classList.contains('has') && !bs()[1].classList.contains('has'), emptyBox = q(d, '#p-main textarea').value === '', endTag = Array.from(w.document.querySelectorAll('#p-main .story li.en > em')).map(e => e.textContent).join();
    type(w, q(d, '#p-main textarea'), 'the week ends on time'); click(w, q(d, '#p-main .go'));
    await until(() => /Added\./.test(txt(d, '#p-main')), 2000);
    const both = txt(d, '#p-main'), noAlso = !q(d, '#p-main [data-act=also]');
    check('each kind keeps its own words: the other kind opens with an empty box and the first is marked as filled in. A team that fills in both sends both, and the peak always comes first', dot && emptyBox && endTag === 'Better ending' && /A peak: a thank-you by name/.test(both) && /A better ending: the week ends on time/.test(both) && both.indexOf('A peak:') < both.indexOf('A better ending:') && /At this step: /.test(both) && noAlso && /\.ph \.story\.tap li>em\{position:absolute;right:12px/.test(html), both);
    click(w, q(d, '#p-main [data-act=change]')); await until(() => q(d, '#p-main textarea') && !q(d, '#p-main textarea').readOnly, 2000);
    const seeded = q(d, '#p-main textarea').value === 'a thank-you by name' && bs()[0].getAttribute('aria-pressed') === 'true' && bs()[1].classList.contains('has') && story()[1].classList.contains('pk');
    type(w, q(d, '#p-main textarea'), ''); const blocked = q(d, '#p-main .go').disabled; click(w, bs()[1]); const endWords = q(d, '#p-main textarea').value, free = !q(d, '#p-main .go').disabled; click(w, q(d, '#p-main .go'));
    await until(() => /Added\./.test(txt(d, '#p-main')) && !!q(d, '#p-main [data-act=also]'), 2000);
    const one = txt(d, '#p-main'), offer = q(d, '#p-main [data-act=also]') && q(d, '#p-main [data-act=also]').textContent;
    check('“Change it” opens both again with their words and the step; a kind emptied out is dropped when the other is sent, and the team is offered it again', seeded && blocked && endWords === 'the week ends on time' && free && !/A peak:/.test(one) && /A better ending: the week ends on time/.test(one) && offer === 'Add a peak too', [seeded, blocked, endWords, one, offer]);
    click(w, q(d, '#p-main [data-act=also]')); await until(() => q(d, '#p-main textarea') && !q(d, '#p-main textarea').readOnly, 2000);
    const back = bs().map(b => b.getAttribute('aria-pressed') + (b.classList.contains('has') ? ':has' : '')).join('|'), stepAsked = (() => { type(w, q(d, '#p-main textarea'), 'a call the same day'); const off = q(d, '#p-main .go').disabled; click(w, q(d, '#p-main [data-act=step-2]')); return off && !q(d, '#p-main .go').disabled; })();
    click(w, q(d, '#p-main .go')); await until(() => /A peak: a call the same day/.test(txt(d, '#p-main')), 2000);
    const fin = txt(d, '#p-main');
    check('“Add a peak too” opens the peak with the better ending kept; the peak still asks for its step, and once added it sits first', back === 'true|false:has' && stepAsked && fin.indexOf('A peak: a call the same day') < fin.indexOf('A better ending: the week ends on time') && fin.indexOf('A peak: a call the same day') >= 0 && !q(d, '#p-main [data-act=also]'), [back, stepAsked, fin]); }
  t.restore({ screen: 'phone-mov', settings: {} }); await until(() => w.document.querySelectorAll('#p-main .story.moves > li').length >= 3, 3000);
  { const li = () => Array.from(w.document.querySelectorAll('#p-main .story.moves > li')), key = (el, k) => el.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })), words = () => li().map(e => e.querySelector('.stepb span').textContent);
    const off = q(d, '#p-main .go').disabled, n = li().length, base = words(), grips = w.document.querySelectorAll('#p-main .story.moves .grip').length;
    click(w, q(d, '#p-main [data-act=step-0]')); const row3 = Array.from(w.document.querySelectorAll('#p-main .mvrow button')).map(b => b.textContent).join('|'), icons = w.document.querySelectorAll('#p-main .mvrow button svg').length, noHow = !q(d, '#p-main input.how');
    click(w, q(d, '#p-main [data-act=move-0]')); const cut = li()[0].classList.contains('m0') && /Subtract/.test(li()[0].textContent) && !!q(d, '#p-main .mvrow') && q(d, '#p-main input.how').getAttribute('placeholder') === 'Why can it go?', on = !q(d, '#p-main .go').disabled;
    click(w, q(d, '#p-main [data-act=move-1]')); const howPh = q(d, '#p-main input.how').getAttribute('placeholder'); type(w, q(d, '#p-main input.how'), 'AI drafts it from what leads already log');
    click(w, q(d, '#p-main [data-act=step-0]')); const shut = !q(d, '#p-main .mvrow') && li()[0].classList.contains('m1') && li()[0].querySelector('small').textContent === 'AI drafts it from what leads already log';
    check('on the moves screen a team taps one of its own steps, picks subtract, shrink or amplify, each with a small drawing, and says how in a few words', off && n >= 3 && grips === n && row3 === 'Subtract|Shrink|Amplify' && icons === 3 && noHow && cut && on && howPh === 'How? Say what AI does here' && shut && /Invent: add a new step/.test(txt(d, '#p-main')) && !!q(d, '#p-main .lb-row input'), [off, n, grips, row3, icons, noHow, cut, on, howPh, shut]);
    /* a new step goes on the end, opens for a line of its own, and moves with the arrow keys on its handle; so does any step */
    type(w, q(d, '#p-main .lb-row input'), 'AI flags a risk nobody listed'); click(w, q(d, '#p-main [data-act=add-line]'));
    const added = li().length === n + 1 && li()[n].classList.contains('m3') && /New/.test(li()[n].textContent) && li()[n].classList.contains('open') && !!q(d, '#p-main [data-act=drop-step]') && !li()[n].querySelector('.mvrow');
    key(q(d, '#p-main [data-act=grip-' + n + ']'), 'ArrowUp'); key(q(d, '#p-main [data-act=grip-' + (n - 1) + ']'), 'ArrowUp'); const up2 = words().indexOf('AI flags a risk nobody listed') === n - 2, focus = w.document.activeElement && w.document.activeElement.getAttribute('data-act') === 'grip-' + (n - 2);
    key(q(d, '#p-main [data-act=grip-0]'), 'ArrowDown'); const swapped = words()[0] === base[1] && words()[1] === base[0]; key(q(d, '#p-main [data-act=grip-0]'), 'ArrowUp'); const edge = words()[0] === base[1];
    click(w, q(d, '#p-main .go')); const f = (w.Pax.mine.mov || {}).f || [];
    check('a new step is added and moved to where it belongs, any step can be moved, and what is sent is the new order with each move and its how', added && up2 && focus && swapped && edge && f.length === n + 1 && f[0].join('|') === '1|-1|' && f[1].join('|') === '0|1|AI drafts it from what leads already log' && f[n - 2].join('|') === '-1|-1||AI flags a risk nobody listed' && /That’s your new workflow\./.test(txt(d, '#p-main')) && w.document.querySelectorAll('#p-main .story li').length === n + 1 && w.document.querySelector('#p-main .story li.m3 em').textContent === 'New', [added, up2, focus, swapped, edge, JSON.stringify(f)]); }
  t.restore({ screen: 'phone-chg', settings: {} });
  { Array.from(w.document.querySelectorAll('#p-main [data-act=drop-line]')).forEach(() => click(w, q(d, '#p-main [data-act=drop-line]')));
    const inp = () => q(d, '#p-main .lb-row input'), plus = () => q(d, '#p-main [data-act=add-line]'); const boxes = w.document.querySelectorAll('#p-main input[type=text], #p-main textarea').length;
    ['one', 'two', 'three'].forEach(x => { type(w, inp(), x); click(w, plus()); });
    check('three changes are one text box and a plus, building a list of up to three', boxes === 1 && w.document.querySelectorAll('#p-main .lb-list li').length === 3 && inp().disabled && /That’s all 3\./.test(inp().getAttribute('placeholder')) && !q(d, '#p-main .go').disabled, [boxes, w.document.querySelectorAll('#p-main .lb-list li').length]); }
  t.restore({ screen: 'phone-mind', settings: {} });
  { const fine = q(d, '#p-main [data-act=fine]'), mind = q(d, '#p-main [data-act=mind]'), card = () => q(d, '#p-main .sw');
    const first = card().textContent, order = Array.from(w.document.querySelectorAll('#p-main .row button')).map(b => b.textContent).join('|');
    click(w, mind); const tx = card().style.transform;
    check('the swipes: fine is on the left and mind on the right, on the buttons and in the way the card leaves', order === 'Fine by me|I mind' && first === w.CARDS[0] && /translateX\(340px\)/.test(tx) && /1 of 8/.test(q(d, '#p-main').textContent) && /Nobody sees your answers\./.test(q(d, '#p-main').textContent), [order, tx]); }
  t.restore({ screen: 'phone-ord', settings: {} });
  { const rows = () => Array.from(w.document.querySelectorAll('#p-main .sort.ordl > li')), cur = () => rows().map(li => w.QUIZ.indexOf(li.querySelector('span').textContent)), key = (el, k) => el.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
    const lock = () => q(d, '#p-main [data-act=lock]'), start = cur(), n0 = rows().length, grips = w.document.querySelectorAll('#p-main .sort.ordl .grip').length, open0 = !lock().disabled && lock().textContent === 'Lock it in', none = !w.Pax.mine.ord, same = w.Pax.ordStart.join() === start.join();
    /* put the three in the order 2, 0, 1 with the arrow keys on the handles */
    [2, 0, 1].forEach((x, at) => { let p = cur().indexOf(x); while (p > at) { key(q(d, '#p-main [data-act=grip-' + p + ']'), 'ArrowUp'); p--; } });
    const made = cur().join(), unsent = !w.Pax.mine.ord; click(w, lock()); const sent = w.Pax.mine.ord && w.Pax.mine.ord.o.join(), locked = lock().disabled && lock().textContent === 'Locked in' && /Drag to change it, then lock it in again\./.test(txt(d, '#p-main'));
    /* and by hand: the last row is picked up and let go above the first. jsdom has no layout, so each row is given a place. */
    rows().forEach((li, k) => { li.getBoundingClientRect = () => ({ top: k * 60, bottom: k * 60 + 52, height: 52, left: 0, right: 300, width: 300 }); });
    const last = rows()[2], ev = (type, y) => last.dispatchEvent(new w.MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: 150, clientY: y }));
    ev('pointerdown', 146); ev('pointermove', 90); const lifted = last.classList.contains('drag') && q(d, '#p-main .sort.ordl').classList.contains('dragging') && /translateY\(-56px\)/.test(last.style.transform); ev('pointermove', 12); const made2 = rows().map(li => li.style.transform).join('|'); ev('pointerup', 12);
    const dragged = cur().join(), again = !lock().disabled && lock().textContent === 'Lock it in' && w.Pax.mine.ord.o.join() === '2,0,1'; click(w, lock());
    check('the order is three rows to drag, first at the top: each person starts from a shuffle of their own, nothing is sent until they lock it in, and it can be changed and locked in again', n0 === 3 && grips === 3 && start.slice().sort().join() === '0,1,2' && same && open0 && none && made === '2,0,1' && unsent && sent === '2,0,1' && locked && lifted && /translateY\(60px\)/.test(made2) && dragged === '1,2,0' && again && w.Pax.mine.ord.o.join() === '1,2,0' && !/\d/.test(q(d, '#p-main .sort.ordl').textContent) && /Drag them into your order, first at the top\./.test(txt(d, '#p-main')), [start, made, sent, locked, lifted, made2, dragged, again]); }
  /* the steps of a list of steps can be put in a new order while they are listed */
  t.restore({ screen: 'phone-map', settings: {} });
  { const inp = () => q(d, '#p-main .lb-row input'), words = () => Array.from(w.document.querySelectorAll('#p-main .lb-list > li > span')).map(e => e.textContent), key2 = (el, k) => el.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
    Array.from(w.document.querySelectorAll('#p-main [data-act=drop-line]')).forEach(() => click(w, q(d, '#p-main [data-act=drop-line]')));
    ['one', 'two', 'three'].forEach(x => { type(w, inp(), x); click(w, q(d, '#p-main [data-act=add-line]')); }); const max = +inp().getAttribute('maxlength');
    key2(q(d, '#p-main [data-act=grip-2]'), 'ArrowUp'); key2(q(d, '#p-main [data-act=grip-1]'), 'ArrowUp'); const moved = words().join('|'), hint = /Drag a step to move it\./.test(txt(d, '#p-main')), grips3 = w.document.querySelectorAll('#p-main .lb-list .grip').length; click(w, q(d, '#p-main .go'));
    check('a list of steps\'s steps can be twice as long as before, and each has a handle to move it while the list is built: what is sent is the new order', max === 120 && grips3 === 3 && moved === 'three|one|two' && w.Pax.mine.map.s.join('|') === 'three|one|two' && hint, [max, moved, hint, w.Pax.mine.map]); }
  /* small things on a device: the join screen, the lab, the team's names to choose from, a person's guess beside their team's, who is on the team, and notes that open at the top */
  t.restore({ screen: 'phone-join', settings: {} }); const joinTxt = txt(d, '#p-main');
  t.restore({ screen: 'phone-in', settings: {} }); const inTxt = txt(d, '#p-main'), whoOff = q(d, '#p-who').disabled && q(d, '#p-who').tagName === 'BUTTON';
  t.restore({ screen: 'phone-tn', settings: {} }); const ideas = Array.from(w.document.querySelectorAll('#p-main .loose .ghost')).map(b => b.textContent), mineT = w.Pax.team;
  t.restore({ screen: 'phone-why', settings: {} }); const phs = Array.from(w.document.querySelectorAll('#p-main .rungs input')).map(i => i.getAttribute('placeholder'));
  t.restore({ screen: 'phone-pond-after', settings: {} }); const pondTxt = txt(d, '#p-main'), avg = w.Pax.pub.res.pa[w.Pax.team];
  check('small things on a device: joining asks for a first name and nothing more, “You’re in the lab”, three names to choose from that are this team\'s own, placeholders short enough for a phone, and a person\'s guess beside their team\'s average', !/That’s all we need/.test(joinTxt) && /You’re joining Leadership offsite\./.test(joinTxt) && /You’re in the lab, Sam\./.test(inTxt) && whoOff && ideas.length <= 3 && ideas.length >= 1 && ideas.every(x => w.ideasFor(mineT).includes(x)) && phs.every(x => x.length <= 24) && /You said December 7\./.test(pondTxt) && avg != null && pondTxt.includes('Your team’s average: ' + w.dayName(w.clamp(avg, 1, 365)) + '.'), [joinTxt, inTxt, ideas, phs, pondTxt]);
  t.restore({ screen: 'phone-chg', settings: {} });
  { const who = q(d, '#p-who'); click(w, who); const open1 = q(d, '#p-drawer').classList.contains('open'), sheet1 = txt(d, '#p-sheet'), lab1 = q(d, '#p-drawer').getAttribute('aria-label'), names = Array.from(w.document.querySelectorAll('#p-sheet .mates li')).map(e => e.textContent);
    w.drawerFill(); const keptMates = q(d, '#p-sheet').getAttribute('data-k') === 'mates' && /Your lab partners/.test(txt(d, '#p-sheet'));
    click(w, q(d, '#p-sheet [data-act=close-list]')); const shut = !q(d, '#p-drawer').classList.contains('open');
    click(w, q(d, '#p-list')); const sh = q(d, '#p-sheet'); sh.scrollTop = 300; click(w, q(d, '#p-sheet [data-act=close-list]')); click(w, q(d, '#p-list'));
    check('a tap on your own name shows who is on your team, and notes that arrive do not replace it; Lab notes always open at the top, with the cursor on Close', !who.disabled && /See who is on your team/.test(who.getAttribute('aria-label')) && open1 && lab1 === 'Your team' && names[0] === 'Sam (you)' && names.length === 1 + w.Pax.mates.length && names.length >= 3 && /Your lab partners/.test(sheet1) && keptMates && shut && q(d, '#p-drawer').classList.contains('open') && q(d, '#p-drawer').getAttribute('aria-label') === 'Lab notes' && sh.scrollTop === 0 && !sh.getAttribute('data-k') && w.document.activeElement.getAttribute('data-act') === 'close-list' && /sh\.scrollTop = 0/.test(String(w.sheetOpen)) && /preventScroll: true/.test(String(w.sheetOpen)), [open1, lab1, names, keptMates, shut, sh.scrollTop]);
    click(w, q(d, '#p-sheet [data-act=close-list]')); }
  t.restore({ screen: 'phone-ump', settings: {} });
  { const bs = Array.from(w.document.querySelectorAll('#p-main .pickone .ghost')), none = !w.Pax.mine.ump && bs.every(b => b.getAttribute('aria-pressed') === 'false'); click(w, bs[1]); const a1 = w.Pax.mine.ump.m, p1 = bs.map(b => b.getAttribute('aria-pressed')).join(); click(w, bs[0]);
    check('the referee question is one tap of two, and the other one changes it', bs.length === 2 && bs.map(b => b.textContent).join('|') === 'Fine by me|I mind' && none && a1 === 1 && p1 === 'false,true' && w.Pax.mine.ump.m === 0 && bs.map(b => b.getAttribute('aria-pressed')).join() === 'true,false' && /Tap the other one to change it\./.test(txt(d, '#p-main')), [none, a1, p1, w.Pax.mine.ump]); }
  t.restore({ screen: 'phone-rv-list', settings: {} }); await until(() => q(d, '#p-main .ph-sheet h3'), 3000);
  { const sheet = q(d, '#p-main .ph-sheet'), heads = Array.from(sheet.querySelectorAll('h3')).map(e => e.textContent);
    check('Lab notes read as the story of a team\'s session, with its new workflow drawn step by step and a copy to download', heads[0] === 'It made us roll our eyes' && heads.includes('What it’s really for') && heads.includes('So we asked') && heads.includes('Our idea') && heads.includes('Our new workflow') && heads[heads.length - 1] === 'What we’ll change next' && sheet.querySelectorAll('.story li').length >= 3 && !!q(d, '#p-main [data-act=dl-mine]') && !/^\s*(Eye-roller|Purpose|Question)\s*$/m.test(heads.join('\n')), heads); }
  check('an unknown screen is refused', t.restore({ screen: 'stage-nope' }) === false && t.restore({}) === false && t.restore({ screen: 'stage-pond-ask-open' }) === false && t.restore({ screen: 'phone-quiz' }) === false);
  check('in feedback mode, the links the page makes keep the tester code', w.fbQuery() === '?feedback=K7QX2M' && (() => { w.Net.code = 'ABCDEF'; w.Net.key = 'k'; return w.joinLink() === HOSTED + '?feedback=K7QX2M#c=ABCDEF&k=k&r=pax' && w.setupLink().includes('?feedback=K7QX2M#setup='); })());
  check('the page carries the noindex tag, the kit line and no secrets', /<meta name="robots" content="noindex, nofollow">/.test(html) && html.includes('<script src="/pt/assets/kit/feedback.js" defer></script>') && !/sk-ant-|api[_-]?key|FEEDBACK_KEY/i.test(html));
  check('the page has no em or en dashes in what it says', !/[–—]/.test(html));
  check('the page reaches only pt, the pt worker and Google Fonts', (() => { const hosts = [...new Set([...html.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)].map(m => m[1].toLowerCase()))]; return hosts.every(x => ['ep.github.io', 'fonts.googleapis.com', 'fonts.gstatic.com', 'www.w3.org'].includes(x) || /\.workers\.dev$/.test(x)); })(), [...new Set([...html.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)].map(m => m[1]))]);
  check('it is set in the two brand families, Montserrat and Georgia, and loads no other', /family=Montserrat:wght@400;500;600;700/.test(html) && (html.match(/fonts\.googleapis\.com\/css2\?[^"']*/g) || []).every(u => !/family=(?!Montserrat)/.test(u)) && /Georgia/.test(html) && !/Fraunces|Caveat|Cormorant|Inter\b|Playfair|Poppins|Roboto/.test(html), (html.match(/fonts\.googleapis\.com\/css2\?[^"']*/g) || []));
  check('every field a phone types into is at least 16 pixels, and taps do not zoom the page', /\.ph input\[type=text\],\.ph textarea\{[^}]*font:[^;}]*16px/.test(html) && /touch-action:manipulation/.test(html), (html.match(/\.ph input\[type=text\],\.ph textarea\{[^}]*\}/) || [''])[0]);
  check('on a laptop the device view has its own layout, and slow motion stops for anyone who asks for less of it', /@media \(min-width:700px\)[^{]*\{[^@]*body>\.ph/.test(html) && /@media \(prefers-reduced-motion:reduce\)/.test(html) && /gl-drift/.test(html));
  check('on a laptop the card is wide with larger type; the rules for a list of steps stay inside lists, so no story slide picks them up; a handle never scrolls the page; and leaving a test drive goes back to set up with the choices that were made', /@media \(min-width:700px\) and \(min-height:520px\)\{\s*body>\.ph:not\(\.studio\) \.ph-col\{width:min\(820px,calc\(100vw - 96px\)\)/.test(html) && /body>\.ph:not\(\.studio\) \.ph-main h1\{font-size:40px\}/.test(html) && !/^\.story/m.test(html) && /^ol\.story li\{/m.test(html) && /\.ph \.grip\{[^}]*touch-action:none/.test(html) && /location\.hash = "setup=" \+ encodeURIComponent\(JSON\.stringify\(kc\)\)/.test(html) && /@media \(prefers-reduced-motion:reduce\)\{\.stg section\.rl::before\{animation:none\}\}/.test(html));
  check('what arrives with a slide is drawn with keyframes, so it plays the moment the slide shows: the rows of the split and their bars, and the chart facts one chart at a time', /\.stg \.rl\.splitv\.in \.dv-r\{animation:gl-row/.test(html) && /\.stg \.rl\.splitv\.in \.dv-w i\{animation:gl-grow/.test(html) && /@keyframes gl-grow\{from\{transform:scaleX\(0\)\}\}/.test(html) && /\.stg \.rl\.sixc\.six-on \.cv-f\{transition-delay:calc\(2300ms \+ var\(--i\)\*520ms\)\}/.test(html) && /prefers-reduced-motion:reduce\)\{\.stg \.rl\.splitv\.in \.dv-r,/.test(html));
  { const slide = id => { const e = w.document.createElement('div'); e.innerHTML = w.DECK[w.IX[id]].h; return e; }, pads = Array.from(slide('pond-reveal').querySelectorAll('.wkd')).map(k => k.querySelectorAll('.pads circle').length);
    check('the opener\'s pictures: seven ponds of one size, each with twice the lily pads of the day before; six charts under “The moment we’re in”, with a short fact each; and the line that ends the opener', pads.join() === '1,2,4,8,16,32,64' && slide('pond-reveal').querySelectorAll('.wkd svg .water').length === 7 && slide('pond-reveal').querySelector('.wkd.first b').textContent === 'Dec 25' && slide('six-curves').querySelector('h2').textContent === 'The moment we’re in' && w.DECK[w.IX['six-curves']].t === 'The moment we’re in' && Array.from(slide('six-curves').querySelectorAll('.cv-f')).length === 6 && Array.from(slide('six-curves').querySelectorAll('.cv-f')).every(e => e.textContent.length <= 60) && /But we can get ready to adapt and invent\.$/.test(slide('ready').querySelector('.lede').textContent) && /Nobody can tell us with certainty who will be able to do what/.test(slide('ready').querySelector('.lede').textContent), [pads, Array.from(slide('six-curves').querySelectorAll('.cv-f')).map(e => e.textContent)]);
    check('pictures carry the teaching: a drawing beside each story, a picture for each reason friction does a job, four blank step cards on Map it with none marked out, and the two patients\' marks are small', ['ump-ask', 'mlb', 'tesla', 'tesla-order', 'tesla-reveal'].every(id => slide(id).querySelectorAll('svg.art').length === 1) && slide('friction').querySelectorAll('.find svg.pic').length === 3 && !slide('map').querySelector('.sbx.key') && !slide('map').querySelector('.sbx em') && slide('map').querySelectorAll('.sbx.blank').length === 4 && Array.from(slide('peak-study').querySelectorAll('circle.mk')).every(c => c.getAttribute('r') === '10') && slide('peak-study').querySelectorAll('circle.mk').length === 4 && /You’re already on it: that’s your eye-roller/.test(slide('peak-rule').textContent) && /the value this work is meant to create/.test(slide('q2').querySelector('.defn').textContent));
    check('the notes keep step with the screens: Back is explained on the first slide, the order is dragged and never tapped, and the split names every card worth talking about', /Back undoes your last press/.test(facOf(w.DECK[0])) && /opens the devices again and every answer is kept/.test(facOf(w.DECK[0])) && w.DECK.every(x => !/tap all three|taps the three|in what order/i.test(sayOf(x) + facOf(x) + x.h)) && /Drag them into the order/.test(sayOf(w.DECK[w.IX['tesla-order']])) && /\[cards to discuss\]/.test(facOf(w.DECK[w.IX['mind-split']])) && /\[share who mind\]/.test(sayOf(w.DECK[w.IX['ump-ask']])) && /Baseball just showed us one/.test(sayOf(w.DECK[w.IX.friction])) && /drag/i.test(facOf(w.DECK[w.IX['automate-work']])) && /how/i.test(facOf(w.DECK[w.IX['automate-work']]))); }
  check('the band\'s clock has a fixed place and width with digits of equal width, so the band never shifts as the time changes', /\.band \.clk\{[^}]*position:absolute[^}]*width:150px[^}]*tabular-nums/.test(html));
  check('slides carry no small label above their titles, and name no client', !/class="(qn|eyebrow|kicker)"/.test(html) && w.DECK.every(x => !/<h2[^>]*>\s*(Question|Action|Step) \d/.test(x.h)));
  /* ---- found in the QA pass of 16 December 2026 ---- */
  { const sec = w.document.createElement('section'); sec.className = 'rl naming'; w.document.body.appendChild(sec); const lv0 = w.Host.lv; w.Host.lv = {};
    const R1 = { pax: { a: { n: 'Ann' }, b: { n: 'Bo' }, c: { n: 'Cy' } }, loose: [], teams: [{ name: '', named: false, late: false, m: ['a', 'b'] }, { name: '', named: false, late: false, m: ['c'] }] };
    w.teamPanes(sec, R1, true); const p1 = Array.from(sec.querySelectorAll('.tp')), g1 = Array.from(sec.querySelectorAll('.gn')), sub1 = p1.map(p => (p.querySelector('i') || {}).textContent);
    R1.teams[0].name = 'Oat milk lattes'; R1.teams[0].named = true; w.teamPanes(sec, R1, true);
    const p2 = Array.from(sec.querySelectorAll('.tp')), g2 = Array.from(sec.querySelectorAll('.gn')), still2 = sec.querySelector('.tgrid').classList.contains('still');
    R1.pax.d = { n: 'Di' }; R1.teams.push({ name: '', named: false, late: false, m: ['d'] }); w.teamPanes(sec, R1, true); const p3 = Array.from(sec.querySelectorAll('.tp')), fresh3 = !!p3[2] && p3[2].classList.contains('fresh');
    R1.teams[1].m = ['c', 'a']; R1.teams[0].m = ['b']; w.teamPanes(sec, R1, true); const names4 = Array.from(sec.querySelectorAll('.tp')).map(p => Array.from(p.querySelectorAll('.gn')).map(g => g.textContent).join('+')).join('|');
    check('team panes change in place: a name arriving or a team turning up late rebuilds nothing that was already there, the line under a name is there from the start so nothing moves, and people still move between teams', p1.length === 2 && p2.length === 2 && p2.every((n, i) => n === p1[i]) && g2.every((n, i) => n === g1[i]) && p2[0].querySelector('b').textContent === 'Oat milk lattes' && p2[0].classList.contains('pop') && !p2[1].classList.contains('pop') && sub1.every(x => x === ' ') && p2[0].querySelector('i').textContent === 'Team 1' && still2 && p3.length === 3 && p3[0] === p1[0] && p3[1] === p1[1] && fresh3 && !p3[2].classList.contains('fresh') && names4 === 'Bo|Cy+Ann|Di', [p2.every((n, i) => n === p1[i]), g2.every((n, i) => n === g1[i]), p2[0].querySelector('b').textContent, p2[0].className, p2[1].className, sub1.map(x => x === '\u00a0'), (p2[0].querySelector('i') || {}).textContent, still2, p3.length, p3[2] && p3[2].className, names4]);
    sec.remove(); w.Host.lv = lv0; }
  t.restore({ screen: 'phone-wait', settings: {} });
  { const m = q(d, '#p-main'); w.Pax.pub = Object.assign({}, w.Pax.pub, { cue: { n: 1, i: w.IX['one-percent'], st: 0 } }); w.paxRender(); const n0 = m.firstElementChild, cur0 = w.Pax.cur, scr0 = w.Pax.scr;
    w.Pax.pub = Object.assign({}, w.Pax.pub, { cue: { n: 2, i: w.IX['curve-now'], st: 0 } }); w.paxRender();
    check('a device that is asked nothing new by a new slide keeps its screen exactly as it is: nothing is rebuilt, so nothing flashes', !!n0 && n0.getAttribute('data-qk') === 'eyes' && m.firstElementChild === n0 && w.Pax.cur !== cur0 && scr0 === 'phone-wait' && w.Pax.scr === 'phone-wait', [scr0, w.Pax.scr, cur0, w.Pax.cur, n0 && n0.getAttribute('data-qk'), m.firstElementChild === n0]); }
  t.restore({ screen: 'stage-moves', settings: {} });
  { const H = w.Host, id0 = w.DECK[H.i].id, g = H.groups.length; w.next(); w.next(); const f2 = H.frag, v2 = H.el.querySelectorAll('.fragment.visible').length; w.back(); const f1 = H.frag, same = w.DECK[H.i].id === id0, v1 = H.el.querySelectorAll('.fragment.visible').length; w.back(); const f0 = H.frag, still0 = w.DECK[H.i].id === id0; w.back(); const prev = w.DECK[H.i].id, full = H.frag === H.groups.length;
    check('Back undoes the last press: a build that was just shown is taken back first, and only then does Back leave the slide, landing on the one before with everything on it', g >= 2 && f2 === 2 && f1 === 1 && same && v1 < v2 && f0 === 0 && still0 && prev !== id0 && full, [g, f2, f1, same, v1, v2, f0, still0, prev, full]); }
  check('small fixes hold: a team name that cannot be measured yet is fitted a moment later, the count never says “in 0 teams”, the Next button keeps one width, the two sheets cover the slide fully, clocks and counts use figures of one width, a pairing never cuts a name, the dots beside a count are decided by the size of the room, and the six charts take their facts back with the build', /\.fbar \.next\{min-width:212px/.test(html) && /\.ovl\{background:#293851\}/.test(html) && /\.stg \.rl \.lv,[^{]*\{font-variant-numeric:tabular-nums\}/.test(html) && /\.pair\.wrap b\{white-space:normal/.test(html) && html.includes('R.outOf(c.a) <= 12 ? R.count(c.a) : 0') && html.includes('sec.classList.remove("six-on")') && html.includes('row.classList.add("wrap")') && html.includes('fitTeamNames(box, tries + 1)') && html.includes('never "in 0 teams"'));
  check('on a device nothing typed in is under 16 pixels and nothing pressed is under 44; watchers can read what is typed; and the answers file opens in Excel with accents intact', /\.ph \.mvbox input\.how\{font-size:16px\}/.test(html) && /\.ph \.lb-x\{width:44px;height:44px\}/.test(html) && /\.ph \.hold-bar \.text\{[^}]*min-height:44px/.test(html) && /\.ph \.grip,\.ph \.sort>li>button\.grip\{width:44px\}/.test(html) && /\.ph \.hold-box\.held\{opacity:\.82\}/.test(html) && html.includes('"\\uFEFF" + csvOf(R)'));
}

/* ================= 11. 2.4: the double press, the device shown in the window, the clock's two signals, examples that rotate, and the extra module in a test drive ================= */
{
  const d = load(HOSTED + '#drive=' + encodeURIComponent(JSON.stringify({ form: 'mix', size: 4, peak: 1 })), { live: false }), w = d.window;
  await until(() => w.Host.on && w.Host.el, 2000); fast(d);
  click(w, q(d, '#b-menu')); const names = Array.from(w.document.querySelectorAll('#menu button')).map(b => b.textContent); click(w, q(d, '#b-menu'));
  check('a test drive set up with the extra module runs all forty-seven slides: the count says so, the jump list names it after Share it, and More offers to leave it out', w.hostCfg().peak === 1 && w.optOn('peak') && !w.skips(w.IX['peak-story']) && w.shownAll(0) === 47 && w.nextShown(w.IX['share-work']).id === 'peak-story' && names.indexOf('Build a peak') === names.indexOf('Share it') + 1 && names.includes('Leave out Build a peak') && /^1 of 47, /.test(q(d, '#b-where').textContent), [names, q(d, '#b-where').textContent]);
  /* left out: its four slides are passed over in both directions, and the jump list drops it */
  w.optSet('peak', false); w.jump(w.IX['share-work']); await until(() => w.DECK[w.Host.i].id === 'share-work', 2000);
  for (let k = 0; k < 4 && w.DECK[w.Host.i].id === 'share-work'; k++) { w.next(); await sleep(20); }
  const fwd = w.DECK[w.Host.i].id; for (let k = 0; k < 6 && w.DECK[w.Host.i].id === 'close-page'; k++) { w.back(); await sleep(20); } const bwd = w.DECK[w.Host.i].id;
  click(w, q(d, '#b-menu')); const names2 = Array.from(w.document.querySelectorAll('#menu button')).map(b => b.textContent); click(w, q(d, '#b-menu'));
  check('left out, the module is passed over going forward and coming back, the jump list no longer names it, and once the session is past it More stops offering it', fwd === 'close-page' && bwd === 'share-work' && !names2.includes('Build a peak') && names2.includes('Add Build a peak, about 15 minutes') && w.shownAll(0) === 43 && (() => { w.jump(w.IX['close-page']); click(w, q(d, '#b-menu')); const n3 = Array.from(w.document.querySelectorAll('#menu button')).map(b => b.textContent); click(w, q(d, '#b-menu')); return !n3.some(x => /Build a peak/.test(x)); })(), [fwd, bwd, names2]);
  /* a double press cannot open an activity and close it in one go */
  w.jump(w.IX.q1); await sleep(30); for (let k = 0; k < 6 && w.Host.frag < w.Host.groups.length; k++) w.next();
  w.eval('Host.guardAt = 0; App.guardMs = 400'); key(w, 'ArrowRight'); key(w, 'ArrowRight'); const g1 = w.DECK[w.Host.i].id + ':' + w.Host.step; await sleep(460); key(w, 'ArrowRight'); const g2 = w.DECK[w.Host.i].id + ':' + w.Host.step; w.eval('App.guardMs = 0');
  check('a second press within four tenths of a second of an activity opening does nothing, so a double press cannot close the activity it has just opened; the next press works as usual', g1 === 'q1-work:0' && g2 === 'q1-work:1' && /guardMs:\s*400,/.test(html), [g1, g2]);
  /* show a device: only when an activity is here or close, and on the screen that activity opens with */
  const scr = i => w.eval('(function () { var i0 = Host.i, s0 = Host.step; Host.i = ' + i + '; Host.step = 0; var r = demoScreen(); Host.i = i0; Host.step = s0; return r; })()');
  const acts = w.DECK.map((x, i) => [i, (x.cue || {}).a]).filter(r => r[1]);
  w.jump(w.IX.q1); await sleep(30); const db = q(d, '#b-demo'), near = !db.classList.contains('hide'), nearScr = w.demoScreen();
  w.jump(w.IX['curve-now']); await sleep(30); const far = db.classList.contains('hide') && w.demoScreen() === '';
  check('the bar offers to show a participant\'s device while an activity is on the slide or within three slides, and not otherwise; it opens on the screen that activity starts with, the ready screen for a team activity', near && nearScr === 'phone-eye-free' && far && db.getAttribute('aria-label') === 'Show a participant’s device' && !!db.querySelector('svg') && acts.every(r => { const s = scr(r[0]); return !!w.PHONE_AT[s] && s === (r[1] === 'join' ? 'phone-join' : r[1] === 'team' ? 'phone-team' : 'phone-' + r[1] + (w.TEAM_ACTS[r[1]] ? '-free' : '')); }) && scr(w.IX.q1) === 'phone-eye-free' && scr(w.IX['share']) === 'phone-chg-free', [near, nearScr, far, acts.map(r => scr(r[0]))]);
  w.jump(w.IX.q1); await sleep(30); const at0 = [w.Host.i, w.Host.frag, w.Host.step].join(), rows0 = JSON.stringify(Object.keys(w.Sim.rows).sort());
  click(w, db); const ov = q(d, '#demov'), fr = ov && ov.querySelector('iframe');
  const src = fr && fr.getAttribute('src'), btns = ov ? Array.from(ov.querySelectorAll('button')).map(b => b.textContent).join('|') : '';
  key(w, 'ArrowRight'); const shut1 = !q(d, '#demov') && [w.Host.i, w.Host.frag, w.Host.step].join() === at0;
  click(w, db); key(w, 'Escape'); const shut2 = !q(d, '#demov'); click(w, db); click(w, q(d, '[data-act=demo-close]')); const shut3 = !q(d, '#demov');
  check('it puts a phone up over the slide, in a frame of its own that opens this page as a device on that screen; Next, Escape or its own button takes it down, and the slide and the session are as they were', !!fr && /#demo=phone-eye-free$/.test(src) && src.indexOf(w.location.pathname) === 0 && !!ov.querySelector('.demo-phone') && btns === 'Fill in an example|Back to the slide' && /This is what your device shows\./.test(ov.textContent) && shut1 && shut2 && shut3 && JSON.stringify(Object.keys(w.Sim.rows).sort()) === rows0, [src, btns, shut1, shut2, shut3]);
  /* the page that runs inside that frame */
  const n0 = fetchesInDrive, dm = load(HOSTED + '#demo=phone-eye-free', { live: false }), dw = dm.window;
  await until(() => dw.Pax && dw.Pax.on && dw.Pax.scr === 'phone-eye-free', 4000);
  dw.lsSet('rlw-x', '1'); dw.ssSet('rlw-y', '1');
  check('opened that way, the page is a test drive that goes straight to the device screen: made-up people, nothing fetched, nothing kept in the browser and no line to any other window', dw.App.demo === true && dw.Net.sim && dw.Pax.scr === 'phone-eye-free' && dw.document.documentElement.classList.contains('demo') && fetchesInDrive === n0 && dw.localStorage.getItem('rlw-x') == null && dw.sessionStorage.getItem('rlw-y') == null && dw.localStorage.length === 0 && dw.sessionStorage.length === 0 && !dw.Host.bc && /html\.demo \.drv,html\.demo \.fbar/.test(html) && q(dm, '[data-act=ill-type]').textContent === 'We’re ready', [dw.Pax.scr, dw.localStorage.length, dw.sessionStorage.length]);
  const can0 = w.demoCanFill({ contentWindow: dw });
  const rdy = [w.demoReady({ contentWindow: dw }, 'phone-eye-free'), w.demoReady({ contentWindow: dw }, 'phone-why-free'), w.demoReady({}, 'phone-eye-free'), w.demoReady({ contentWindow: { document: { readyState: 'loading', querySelector: () => null } } }, 'phone-eye-free')];
  click(dw, q(dm, '[data-act=ill-type]')); await until(() => dw.Pax.scr === 'phone-eye' && q(dm, '#p-main textarea'), 2000);
  const can1 = w.demoCanFill({ contentWindow: dw });
  const ph0 = q(dm, '#p-main textarea').getAttribute('placeholder'); w.demoFill({ contentWindow: dw }); const filled = q(dm, '#p-main textarea').value, canSend = !q(dm, '#p-main .go').disabled, can2 = w.demoCanFill({ contentWindow: dw });
  click(dw, q(dm, '#p-main .go')); await until(() => /captured it/.test(q(dm, '#p-main').textContent), 2000);
  check('“Fill in an example” types an example into each empty box of the screen that is up, so the facilitator can show sending without typing', ph0 === 'The weekly status report nobody reads' && filled === dw.EG[ph0][0] && canSend && /You captured it\./.test(q(dm, '#p-main').textContent) && q(dm, '#p-main').textContent.includes(filled), [ph0, filled]);
  { w.jump(w.IX.q1); await sleep(30); w.eval('App.demoMs = 15'); click(w, q(d, '#b-demo')); const fb = q(d, '[data-act=demo-fill]'), hid0 = fb.classList.contains('hide'), ticking = !!w.Host.demoT; await sleep(60); const hid1 = fb.classList.contains('hide'); key(w, 'Escape');
    check('“Fill in an example” is offered only while the device on show has an empty box to fill: not on a screen with only a button, there once someone is typing, and gone again when the box is full. No message is left behind, and closing the device stops the watching', can0 === false && can1 === true && can2 === false && hid0 && hid1 && ticking && !w.Host.demoT && !q(d, '#demov') && !/Nothing to fill in/.test(html) && /\.demo-side button\.hide\{display:none\}/.test(html), [can0, can1, can2, hid0, hid1, ticking]); }
  /* 2.5.1: the room never watches the frame load */
  { w.jump(w.IX.q1); await sleep(30); w.eval('App.demoWait = 150');
    click(w, q(d, '#b-demo')); const fr = q(d, '#demov iframe'), dark0 = fr.classList.contains('wait'), polling = !!w.Host.demoR;
    await until(() => !fr.classList.contains('wait'), 3000); const lit = !fr.classList.contains('wait'), done = !w.Host.demoR, still = !!q(d, '#demov') && !!w.Host.demoT;
    key(w, 'Escape'); click(w, q(d, '#b-demo')); const again = q(d, '#demov iframe').classList.contains('wait') && !!w.Host.demoR; key(w, 'Escape'); const shut = !w.Host.demoR && !w.Host.demoT && !q(d, '#demov');
    w.eval('App.demoWait = 0');
    check('the device on show stays dark while its frame loads and lights up once the screen that was asked for is drawn with its type in, so the room never watches it load: ready means that screen and no other, a frame that cannot be read is not ready, the wait has a limit after which the frame is shown as it is, and closing the device stops the waiting', rdy.join() === 'true,false,false,false' && dark0 && polling && lit && done && still && again && shut && /\.demo-phone iframe\{transition:opacity \.22s ease\}/.test(html) && /\.demo-phone iframe\.wait\{opacity:0;pointer-events:none\}/.test(html) && /@media \(prefers-reduced-motion:reduce\)\{\.demo-phone iframe\{transition:none\}\}/.test(html) && /Date\.now\(\) - t0 < \(App\.demoWait \|\| 3500\)/.test(html) && /\.demo-phone\{[^}]*background:#101623/.test(html), [rdy, dark0, polling, lit, done, still, again, shut]); }
  const bad = load(HOSTED + '#demo=' + encodeURIComponent('phone-<img src=x>'), { live: false });
  check('anything else after demo= is ignored: the page opens on set up as usual', bad.window.App.role === 'studio' && !bad.window.App.demo && !bad.window.document.querySelector('img[src=x]'));
  w.clearInterval(w.Host.pollT); w.clearInterval(w.Host.tickT); dw.clearInterval(dw.Host.pollT); dw.clearInterval(dw.Host.tickT); if (dw.Pax.pollT) { dw.clearInterval(dw.Pax.pollT); dw.clearInterval(dw.Pax.tickT); }
}
{
  /* on one device: the clock's two signals, the examples in an empty box, Enter and letters in “Why does this exist?”, and a sent answer that opens with a tap */
  const d = load(HOSTED + '#drive=' + encodeURIComponent(JSON.stringify({ form: 'mix', size: 4 })), { live: false }), w = d.window;
  await until(() => w.Host.on && w.Host.el, 2000); fast(d);
  const t = w.EPKit.tool, clk = () => q(d, '#p-time'), at = left => { w.Pax.pub.cue = Object.assign({}, w.Pax.pub.cue, { left, run: 0 }); w.Pax.readAt = Date.now(); w.paxTick(); return clk().className; };
  t.restore({ screen: 'phone-eye-free' }); await sleep(30);
  const dur = w.DECK[w.IX['q1-work']].cue.dur * 1000, c0 = at(dur), c1 = at(dur * 0.8), c2 = at(dur / 2 - 400), c3 = at(dur / 2 - 900); clk().classList.remove('half'); const c4 = at(dur * 0.3), c5 = at(25000), c6 = at(15000);
  check('the clock on a device gives one short pulse as it crosses halfway, once, on any activity planned for more than a minute', !/half/.test(c0) && !/half/.test(c1) && /\bhalf\b/.test(c2) && /\bhalf\b/.test(c3) && !/half/.test(c4) && /@keyframes clk-half/.test(html) && /\.ph-time\.half/.test(html) && dur > 60000, [c0, c1, c2, c3, c4]);
  check('with twenty seconds left on a team activity planned for more than three minutes, a team that has captured nothing sees the clock pulse until it does', !/urge/.test(c5) && /\burge\b/.test(c6) && /@keyframes clk-urge/.test(html) && dur > 180000, [c5, c6]);
  click(w, q(d, '[data-act=ill-type]')); await until(() => q(d, '#p-main textarea') && !q(d, '#p-main textarea').readOnly, 2000);
  const p0 = q(d, '#p-main textarea').getAttribute('placeholder'), u0 = at(15000); w.eval('App.phMs = 15; paxDraw(true);');
  const ta = q(d, '#p-main textarea'); await until(() => ta.getAttribute('placeholder') !== p0, 1500); const p1 = ta.getAttribute('placeholder');
  type(w, ta, 'The weekly'); await sleep(60); const p2 = ta.getAttribute('placeholder'); await sleep(80); const p3 = ta.getAttribute('placeholder'), u1 = at(15000);
  check('an empty box runs through its examples, each one something people recognise, and stops the moment someone types; a team with a line under way is not hurried by the clock', p0 === 'The weekly status report nobody reads' && w.EG[p0].includes(p1) && w.EG[p0].length >= 6 && p2 === p3 && /\burge\b/.test(u0) && !/urge/.test(u1) && /phMs \|\| 2500/.test(html) && Object.keys(w.EG).every(k => w.EG[k].length >= 3 && w.EG[k].every(x => typeof x === 'string' && x.length <= 120)), [p0, p1, p2, p3, u0, u1]);
  { const t60 = w.DECK[w.IX.teams].cue.dur * 1000; t.restore({ screen: 'phone-tn-free' }); await sleep(30); const a0 = at(t60 * 0.9), a1 = at(t60 / 2 - 300), a2 = at(8000);
    check('an activity of a minute or less gives neither signal', t60 <= 60000 && !/half/.test(a0) && !/half/.test(a1) && !/urge/.test(a2), [a0, a1, a2]);
    const tb = q(d, '[data-act=ill-type]'), tnSays = txt(d, '#p-main');
    check('naming a team is one tap on “I’ll type”, with no line about talking it over first; every other team activity keeps “We’re ready” and its line', !!tb && tb.textContent === 'I’ll type' && !/Talk it over first/.test(tnSays) && !/We’re ready/.test(tnSays) && /Name your team\./.test(tnSays) && (() => { t.restore({ screen: 'phone-eye-free' }); const b = q(d, '[data-act=ill-type]'); return !!b && b.textContent === 'We’re ready' && /Talk it over first\. Whoever taps this types for the team\./.test(txt(d, '#p-main')); })(), tnSays); }
  t.restore({ screen: 'phone-idea' }); await sleep(30);
  { const f = q(d, '#p-main textarea'), first = f.getAttribute('placeholder'), key0 = 'Could we make this ' + w.STRETCH[0], all = [key0].concat(w.EG[key0]); await until(() => f.getAttribute('placeholder') !== first, 1500);
    check('the box for a team\'s top idea prompts with the four stretches from the slide before: easier, more meaningful, something to look forward to, unnecessary', all.includes(first) && w.STRETCH.length === 4 && all.length === 4 && all.includes(f.getAttribute('placeholder')) && f.getAttribute('placeholder') !== first && /ridiculously easy/.test(key0) && !q(d, '#p-main .prompts') && /At least three ideas before you choose one\./.test(q(d, '#p-main').textContent), [first, f.getAttribute('placeholder')]); }
  t.restore({ screen: 'phone-why' }); await until(() => w.document.querySelector('#p-main .rungs input'), 3000);
  { const ins = () => Array.from(w.document.querySelectorAll('#p-main .rungs input')), enter = el => el.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    const n0 = ins().length, v0 = ins().map(i => i.value).join('|'); type(w, ins()[0], 'tell leaders what changed'); enter(ins()[0]); const n1 = ins().length, f1 = w.document.activeElement === ins()[n1 - 1];
    type(w, ins()[1], 'help leaders spot risks early'); enter(ins()[1]); const n3 = ins().length, f3 = w.document.activeElement === ins()[n3 - 1];
    enter(ins()[n3 - 1]); const head = q(d, '#p-main h1').textContent, picks = w.document.querySelectorAll('#p-main .choices .abc').length;
    check('in “Why does this exist?” Enter keeps the line and asks again, with the new line ready to type in; Enter on an empty last line goes on to the pick', n0 === 1 && v0 === '' && n1 === 2 && f1 && n3 === 3 && f3 && head === 'Which line is its real purpose?' && picks === 2, [n0, v0, n1, f1, n3, f3, head, picks]); }
  t.restore({ screen: 'phone-eye' }); await sleep(30);
  { type(w, q(d, '#p-main textarea'), 'The form that asks for everything twice'); click(w, q(d, '#p-main .go')); await until(() => q(d, '#p-main .said'), 2000);
    const box = q(d, '#p-main .said'), tap = box.classList.contains('tap') && box.getAttribute('role') === 'button' && box.tabIndex === 0, lab = box.getAttribute('aria-label'), chg = q(d, '#p-main [data-act=change]');
    click(w, box); await until(() => q(d, '#p-main textarea'), 2000);
    check('a captured answer opens again with a tap on the answer itself, which is marked with a pencil, as well as with “Change it”', tap && lab === 'Change it: The form that asks for everything twice' && box.title === 'Change it' && !!chg && chg.classList.contains('edit') && q(d, '#p-main textarea').value === 'The form that asks for everything twice' && /\.said\.tap/.test(html), [tap, lab]); }
  /* on a call there is no big screen to look up at */
  t.restore({ screen: 'phone-eye-after' }); await sleep(30); const room = q(d, '#p-main h1').textContent;
  w.eval('Pax.pub.cfg = Object.assign({}, Pax.pub.cfg, { form: "rooms" }); paxDraw(true);'); const call = q(d, '#p-main h1').textContent;
  check('the foot of a device gives the person\'s name over their team\'s, each on its own line so neither is cut short beside the other buttons, and still reads as “Name, Team”', q(d, '#p-who b').textContent === 'Sam' && q(d, '#p-who span').textContent === w.teamName(w.Pax.team) && q(d, '#p-who').textContent === 'Sam, ' + w.teamName(w.Pax.team) && q(d, '#p-who').getAttribute('aria-label') === 'Sam, ' + w.teamName(w.Pax.team) + '. See who is on your team.' && /\.ph-foot #p-who\{display:flex;flex-direction:column/.test(html), q(d, '#p-who').innerHTML);
  check('a device says to look up at the big screen in a room, and at the shared screen on a call', room === 'Look up at the big screen.' && call === 'Look at the shared screen.' && w.onScr('x') === 'x', [room, call]);
  /* the question wall marks who and what, quietly */
  t.restore({ screen: 'stage-q3-work-reveal' }); await sleep(30);
  { const qs = Array.from(w.Host.el.querySelectorAll('.wall .wcard q'));
    check('on the wall of questions, the words a team filled in are marked, lightly: who it is for in one tint and what they should be able to do in another, and the sentence still reads as written', qs.length === 4 && qs.every(e => e.querySelectorAll('mark.hi0').length === 1 && e.querySelectorAll('mark.hi1').length === 1 && /^How else might we help .+ to .+\?$/.test(e.textContent) && e.textContent.indexOf(e.querySelector('mark.hi0').textContent) < e.textContent.indexOf(e.querySelector('mark.hi1').textContent)) && /mark\.hi0\{background:linear-gradient\(transparent/.test(html), qs.map(e => e.innerHTML)); }
  { const card = w.Host.el.querySelector('.wall .wcard'), said = card.querySelector('q').textContent, m0 = card.querySelector('mark.hi0').textContent, m1 = card.querySelector('mark.hi1').textContent;
    click(w, card); const big = q(d, '#spot .spot-t');
    check('put up large, a question keeps the same two marks under the same words', q(d, '#spot').classList.contains('on') && !!big && big.textContent === said && big.querySelectorAll('mark').length === 2 && big.querySelector('mark.hi0').textContent === m0 && big.querySelector('mark.hi1').textContent === m1 && /\.spot-t mark\.hi0\{background:linear-gradient\(transparent 66%/.test(html) && /\.spot-t mark\.hi1\{background:linear-gradient\(transparent 66%/.test(html), big && big.innerHTML);
    w.spotClose(); }
  /* a list is moved by its whole card, not only by its handle */
  t.restore({ screen: 'phone-map' }); await sleep(30);
  { ['A request comes in', 'Someone answers it'].forEach(x => { type(w, q(d, '#p-main .lb-row input'), x); click(w, q(d, '#p-main [data-act=add-line]')); });
    const li = Array.from(w.document.querySelectorAll('#p-main .lb-list li'));
    check('a step can be picked up anywhere on its card, and the handle still takes the arrow keys', li.length >= 2 && li.every(x => !!x.querySelector('.grip') && x.parentNode.classList.contains('sort')) && /\.ph ol\.sort>li\{cursor:grab\}/.test(html) && /armed = true; li.classList.add\("drag"\); \}, 220\)/.test(html) && /pointerdown/.test(html), li.length); }
  check('small things in 2.4: the set up steps and the panes of cross-faded slides no longer slide in, source lines are smaller and sit lower, and the caption under each chart is one size down with no word picked out', /\.studio \.ph-main>\*\{animation:none\}/.test(html) && /@keyframes gl-frost-still\{from\{opacity:0\}\}/.test(html) && /\.t-fade \.pane\{animation-name:gl-frost-still\}/.test(html) && /\.src\{[^}]*font-size:19px|\.src\{[^}]*19px/.test(html) && /\.cv-m\.gold\{color:var\(--ink2\);font-weight:500;box-shadow:none\}/.test(html) && /\.cv-f\{font-size:25\.5px\}/.test(html) && /\.foot\{font-size:18px;bottom:78px\}/.test(html), 1);
  w.clearInterval(w.Host.pollT); w.clearInterval(w.Host.tickT); if (w.Pax.pollT) { w.clearInterval(w.Pax.pollT); w.clearInterval(w.Pax.tickT); }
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
  { const F = 'https://fonts.googleapis.com/css2?family=Montserrat:wght@400&display=swap', G = 'https://fonts.gstatic.com/s/montserrat/v1/a.woff2';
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
