/* qa-reimagine-work.mjs: jsdom harness for reimagine-work/index.html (Reimagine Work with AI).
   Runs the studio, the stage (the deck that launches each activity) and several phones against the real pt
   worker code with the fake database. It checks the room's arithmetic directly, walks a whole session slide by
   slide with robot participants, decodes the join QR with jsQR, and covers the clock, late arrivals,
   reloads, the downloads, ending with undo, the test drive with no network, and the feedback hook.
   Run: node _backend/tests/qa-reimagine-work.mjs   (needs: npm install jsdom jsqr) */
import { JSDOM } from 'jsdom';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import worker from '../pt-worker.js';
import { FakeDB } from './fake-db.mjs';
const require = createRequire(import.meta.url);
const jsQR = require('jsqr');

const here = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(here, '../../reimagine-work/index.html'), 'utf8');
let failures = 0, passes = 0;
function check(name, cond, detail){ if (cond) passes++; else failures++; console.log((cond?'PASS  ':'FAIL  ')+name+(!cond && detail !== undefined ? '  :: '+(typeof detail === 'string' ? detail : JSON.stringify(detail)) : '')); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
/* waits only as long as it has to, and up to five times the stated limit, so a slow machine (the deploy runs these) fails nothing */
const SLOW = Number(process.env.QA_SLOW || 5);
async function until(fn, ms){ const t0=Date.now(); while (Date.now()-t0 < (ms||4000)*SLOW){ try{ if (fn()) return true; }catch(e){} await sleep(10); } return false; }
const HOSTED = 'https://ep.github.io/pt/reimagine-work/';
const env = { DB: FakeDB() };
const errors = [];
let fetchesInDrive = 0;
function mockFetch(win, e, gate){ win.down = false; win.fetch = async function(url, init){ init = init || {}; if (win.down) throw new TypeError('Failed to fetch'); const req = new Request(String(url), { method:init.method||'GET', headers:Object.assign({ Origin:'https://ep.github.io' }, init.headers||{}), body:init.body }); return worker.fetch(req, e || env); }; }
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
  } });
  doms.push(d); return d;
}
/* everything runs fast: short polls, no waits for motion */
function fast(d){ const w = d.window; w.eval('App.anim=false; App.retryMs=20; App.endMs=250; App.optMs=40; App.botMs=0.004;'); if (w.Host.on){ w.clearInterval(w.Host.pollT); w.clearInterval(w.Host.tickT); w.Host.pollT = w.setInterval(w.hostPoll, 25); w.Host.tickT = w.setInterval(w.hostTick, 25); } if (w.Pax.on && w.Pax.root === w.document.body){ w.clearInterval(w.Pax.pollT); w.clearInterval(w.Pax.tickT); w.Pax.pollT = w.setInterval(w.paxPoll, 25); w.Pax.tickT = w.setInterval(w.paxTick, 25); } }
function click(win, el){ el.dispatchEvent(new win.MouseEvent('click', { bubbles:true })); }
function type(win, el, value){ el.value = value; el.dispatchEvent(new win.Event('input', { bubbles:true })); }
function key(win, k){ win.document.dispatchEvent(new win.KeyboardEvent('keydown', { key:k, bubbles:true })); }
function q(d, sel){ return d.window.document.querySelector(sel); }
function row(code, p){ const r = env.DB._rows.get('reimagine:'+code+'|'+p); return r ? JSON.parse(r.value) : undefined; }
function rowsWith(code, pre){ let n=0; env.DB._rows.forEach((v,k)=>{ if (k.startsWith('reimagine:'+code+'|'+pre)) n++; }); return n; }
function rowsOf(code){ let n=0; env.DB._rows.forEach((v,k)=>{ if (k.startsWith('reimagine:'+code+'|')) n++; }); return n; }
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

/* A robot participant: does whatever the phone screen in front of it asks, through the page's own buttons and fields. */
const DRIVER = `window.__drive = async function (k, opts) {
  opts = opts || {};
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const W = opts.wait || 1;
  const main = document.getElementById('p-main');
  const q = s => main.querySelector(s), qa = s => Array.from(main.querySelectorAll(s));
  const type = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
  const key = (el, kk) => el.dispatchEvent(new KeyboardEvent('keydown', { key: kk, bubbles: true }));
  const go = () => { const b = q('.go'); if (b && !b.disabled) { b.click(); return true; } return false; };
  const inputs = () => qa('input[type=text]');
  const picks = () => qa('.pick:not([disabled])');
  const scr = Pax.scr, t = Pax.team;
  const SIG = ['A rival that quotes in an hour', 'Interns arriving fluent in AI', 'Finance built its own forecasting tool', 'Clients sending AI-written briefs', 'A supplier that negotiates by bot', 'New hires skipping the wiki'];
  switch (scr) {
    case 'phone-join': { type(inputs()[0], opts.name || ('Pax' + k)); const tb = qa('[data-act^="team-"]'); tb[k % tb.length].click(); go(); break; }
    case 'phone-tn': if (inputs().length) { type(inputs()[0], ['Oat milk lattes', 'Video doorbells', 'Rideshare', 'Air fryers'][t % 4]); go(); } break;
    case 'phone-pond': { const d = q('.dialwrap'); if (d) { for (let i = 0; i < 120 + k * 17; i++) key(d, 'ArrowRight'); go(); } break; }
    case 'phone-trav2': { const d = q('.track'); if (d) { for (let i = 0; i < 6 + k * 4; i++) key(d, 'ArrowRight'); go(); } break; }
    case 'phone-spot': { if (inputs().length) { type(inputs()[0], SIG[k % SIG.length]); go(); await sleep(900 * W); } const tg = q('[data-act="tag-' + (k % 2 ? 'o' : 't') + '"]'); if (tg) tg.click(); break; }
    case 'phone-spotv': case 'phone-cutv': { const p = picks(); if (p.length) { for (let i = 0; i < p.length && i < 3; i++) p[(i + k) % p.length].click(); go(); } break; }
    case 'phone-dinner': { const f = inputs()[0]; if (f) { for (const s of ['Kitchens get smaller', 'Nobody plans meals', 'Team ' + t + ' idea ' + k].slice(0, 2 + (k % 2))) { type(f, s); key(f, 'Enter'); } } break; }
    case 'phone-dial': go(); break;
    case 'phone-used': if (inputs().length > 1) { type(inputs()[0], 'chase people for status number ' + k); type(inputs()[1], 'the work reports on itself'); go(); } break;
    case 'phone-usedv': { let p = picks(); if (p.length) { p[k % p.length].click(); await sleep(600 * W); p = picks(); if (p.length) p[(k + 1) % p.length].click(); await sleep(600 * W); } break; }
    case 'phone-sign': if (inputs().length) { type(inputs()[0], 'The first client who asks, from ' + k); go(); } break;
    case 'phone-mind': { for (let i = 0; i < 8; i++) { const b = q('[data-act="' + ((i + k) % 3 === 0 ? 'fine' : 'mind') + '"]'); if (!b) break; b.click(); await sleep(Math.max(60, 340 * W)); } break; }
    case 'phone-piles': if (inputs().length > 2) { type(inputs()[0], 'The call when something goes wrong ' + k); type(inputs()[1], 'Reading the contract ourselves ' + k); type(inputs()[2], 'Friday demos ' + k); go(); } break;
    case 'phone-keepb': case 'phone-peakb': case 'phone-pick': { const p = picks(); if (p.length) { p[k % p.length].click(); go(); } break; }
    case 'phone-why': { const f = inputs()[0]; if (f) { type(f, 'The weekly status deck ' + k); key(f, 'Enter'); type(inputs()[0], 'leaders see the same picture'); key(inputs()[0], 'Enter'); await sleep(50 * W); const b = q('[data-act="' + (k % 4 === 3 ? 'keep' : 'snip') + '"]'); if (b) b.click(); await sleep(1200 * W); } break; }
    case 'phone-rel': { const b = q('[data-act="release"]'); if (b) b.click(); break; }
    case 'phone-peak': { const m = q('[data-act="moment-' + (k % 5) + '"]'); if (m) { m.click(); type(inputs()[0], 'A real project is waiting ' + k); go(); } break; }
    case 'phone-ped': { const d = q('.track'); if (d) { for (let i = 0; i < k * 3; i++) key(d, k % 2 ? 'ArrowRight' : 'ArrowLeft'); go(); } break; }
    case 'phone-bet': if (inputs().length > 2) { type(inputs()[0], 'team ' + t + ' wins with a first-day project'); type(inputs()[1], 'managers have one ready'); type(inputs()[2], 'try it with five hires'); go(); } break;
    case 'phone-hunt': { if (inputs().length) { type(inputs()[0], 'whether anyone checks it, says ' + k); go(); } break; }
    case 'phone-crew': if (inputs().length > 1) { type(inputs()[0], 'Someone from support'); key(inputs()[0], 'Enter'); type(inputs()[1], 'The team lead'); go(); } break;
    case 'phone-stake': { const p = picks(); if (p.length) { for (let i = 0; i < 3; i++) p[i % p.length].click(); go(); } break; }
  }
  return scr;
};`;
const drive = (d, k, name) => d.window.__drive(k, { wait: 0.04, name });

/* ================= 1. the room's arithmetic, checked directly ================= */
{
  const d = load(HOSTED), w = d.window, ts = (() => { let t = 1000; return () => (t += 10); })();
  const S = { pub: { cfg: { teams: 3 } }, r: {}, a: {} };
  const people = [['a1', 'Ana', 0], ['a2', 'Ben', 0], ['b1', 'Cy', 1], ['b2', 'Dee', 1], ['c1', 'Eve', 2]];
  people.forEach(([id, n, t]) => { S.r[id] = { n, t, ts: ts() }; });
  const put = (act, pid, v) => { (S.a[act] = S.a[act] || {})[pid] = Object.assign({ ts: ts() }, v); };
  put('tn', 'a1', { t: 0, v: 'Oat milk' }); put('tn', 'a2', { t: 0, v: 'Rideshare' }); put('tn', 'b1', { t: 1, v: 'Podcasts' });
  put('pond', 'a1', { d: 300 }); put('pond', 'b1', { d: 358 }); put('pond', 'c1', { d: 200 });
  put('trav2', 'c1', { b: 14000 }); put('trav2', 'a1', { b: 300 });
  ['a1', 'a2', 'b1', 'b2', 'c1'].forEach((p, i) => put('spot', p, { v: 'signal ' + i, k: i % 2 ? 'o' : 't' }));
  put('spotv', 'a1', { v: ['b1', 'c1', 'a1'] }); put('spotv', 'a2', { v: ['b1', 'c1'] }); put('spotv', 'b2', { v: ['b1', 'b1', 'a2'] }); put('spotv', 'c1', { v: ['c1'] });
  put('dinner', 'a1', { v: ['x', 'y'] }); put('dinner', 'a2', { v: ['Y', 'z'] }); put('dinner', 'b1', { v: ['one'] });
  put('used', 'a1', { a: 'wait', b: 'no waiting' }); put('used', 'b1', { a: 'type', b: 'it types' }); put('used', 'c1', { a: 'file', b: 'it files' });
  put('usedv', 'a2', { l: 'b1', d: 'b1' }); put('usedv', 'b2', { l: 'b1', d: 'c1' }); put('usedv', 'c1', { l: 'a1', d: 'b1' }); put('usedv', 'a1', { l: 'a1', d: 'c1' });
  put('sign', 'b1', { v: 'a first sign' });
  put('piles', 'a1', { p: ['calls', '', 'demos'] }); put('piles', 'b1', { p: ['notes', 'reviews', ''] });
  put('keepb', 'b2', { b: 'a1.2' }); put('keepb', 'c1', { b: 'a1.2' }); put('keepb', 'a2', { b: 'b1.0' });
  put('why', 'a1', { v: 'status deck', c: ['so leaders know'], s: 1 }); put('why', 'b1', { v: 'peer review', c: ['catches mistakes'], s: 0 }); put('why', 'c1', { v: 'board pack', c: [], s: 1 });
  put('cutv', 'a1', { v: ['c1', 'a1'] }); put('cutv', 'b1', { v: ['c1'] });
  put('peak', 'a1', { m: 0, v: 'a project waits' }); put('peak', 'b2', { m: 3, v: 'a note' });
  put('peakb', 'a1', { b: 'b2' }); put('peakb', 'c1', { b: 'b2' }); put('peakb', 'b2', { b: 'b2' });
  put('ped', 'a1', { v: 10 }); put('ped', 'a2', { v: 50 }); put('ped', 'b1', { v: 90 }); put('ped', 'c1', { v: 95 });
  put('mind', 'a1', { m: [1, 1, 1, 1, 0, 0, 0, 0] }); put('mind', 'b1', { m: [1, 0, 1, 0, 1, 0, 1, 0] });
  put('bet', 'a1', { b: 'first bet', m: 'old monkey', t: 'a test' }); put('bet', 'a2', { b: 'newer bet', m: 'our monkey', t: 'a test' }); put('bet', 'b1', { b: 'b bet', m: 'b monkey', t: '' });
  put('hunt', 'c1', { v: 'a better monkey' }); put('hunt', 'a1', { v: 'for b' }); put('take', 'a2', { f: 'c1' });
  put('crew', 'a1', { c: ['Sam', 'Lee'], k: 'Pat', d: 30 });
  put('stake', 'c1', { s: { 0: 2, 1: 1 } }); put('stake', 'b1', { s: { 0: 5, 1: 3 } }); put('stake', 'a1', { s: { 0: 3 } });
  put('pick', 'c1', { id: 'wb1', v: 'signal 2' });
  S.pub.back = { 1: 1 }; S.pub.sp = { c1: 2 };
  const R = w.digest(S);
  check('the room counts people and names each team from its latest name', R.n === 5 && R.teams[0].name === 'Rideshare' && R.teams[1].name === 'Podcasts' && R.teams[2].name === 'Team 3' && R.teams[2].named === false);
  check('the closest team wins the pond and the time traveller', R.win.pond.t === 1 && R.win.trav2.t === 2, R.win);
  check('a vote for your own signal and a repeated vote do not count', R.votes.spot.b1 === 3 && R.votes.spot.c1 === 2 && !R.votes.spot.a1 && R.votes.spot.a2 === 1, R.votes.spot);
  check('ties in a vote go to the earlier post', R.ranked.spot[0].id === 'b1' && R.ranked.spot[1].id === 'c1');
  check('the longest dinner list wins, with repeats inside a team counted once', R.dinner[0].length === 3 && R.win.dinner.t === 0, R.dinner);
  check('the two 2030 winners are different lines when the room allows it', R.usedWin.length === 2 && R.usedWin[0].it.id === 'b1' && R.usedWin[1].it.id === 'c1', R.usedWin.map(x => x.it.id));
  check('the Watch list is the top three signals, then a first sign for each winning line', R.lists.Watch.length === 5 && R.lists.Watch[0].v === 'signal 2' && R.lists.Watch[3].v === 'a first sign' && R.lists.Watch[3].note === 'first sign' && R.lists.Watch[4].note === '2030', R.lists.Watch);
  check('the Keep list ranks cards by how often they were borrowed', R.lists.Keep[0].v === 'demos' && R.lists.Keep[0].note === 'we love it' && R.lists.Keep.length === 3, R.lists.Keep);
  check('only snipped eye-rollers reach the Cut list, with the sponsor\'s answer', R.lists.Cut.length === 2 && R.lists.Cut[0].v === 'board pack' && R.lists.Cut[0].note === 'Not yet', R.lists.Cut);
  check('a vote for your own peak does not count', R.votes.peak.b2 === 2 && R.lists.Create[0].v === 'Thank-you: a note');
  check('a team\'s bet is its latest one, and a taken monkey replaces it and names who found it', R.bets[0].b === 'newer bet' && R.bets[0].m === 'a better monkey' && R.bets[0].from === 'Eve' && R.bets[2] === null, R.bets[0]);
  check('stakes cap at three a person and never count on your own team', R.bets[0].stake === 5 && R.bets[1].stake === 1, [R.bets[0].stake, R.bets[1].stake]);
  check('a backed bet makes the first bets, with its crew and closing date', R.lists.Bets.length === 1 && R.lists.Bets[0].bet.t === 1 && R.bets[0].crew.join() === 'Sam,Lee' && R.bets[0].checker === 'Pat' && /^[A-Z][a-z]+ \d+$/.test(R.bets[0].closes), R.lists.Bets);
  /* lights: warm-up 1 each; posts 1, 2, 4, 8, 16, 32 by part; voted to the top 3; backed 3 */
  const sc = R.sc.map(r => r.join());
  check('the warm-up pays one light to each winner', sc[0] === '0,1,1', sc[0]);
  check('Spot it: a light a post, three for the top signal', sc[1] === '2,5,1', sc[1]);
  check('Stretch it pays double: the longest list, each line, three for each winner', sc[2] === (1 * 2 + 1 * 2) + ',' + (1 * 2 + 3 * 2) + ',' + (1 * 2 + 3 * 2), sc[2]);
  check('Keep it pays four: each card, three for the most borrowed', sc[3] === (2 * 4 + 3 * 4) + ',' + (2 * 4) + ',0', sc[3]);
  check('Cut it pays eight: each snip, three for the top cut', sc[4] === '8,0,' + (8 + 24), sc[4]);
  check('Create it pays sixteen', sc[5] === '16,' + (16 + 48) + ',0', sc[5]);
  check('Bet it pays thirty-two: a bet, a monkey another team took, a backed bet', sc[6] === '32,' + (32 + 96) + ',32', sc[6]);
  check('the standing adds every part and breaks ties by team order', R.standing().map(x => x.t).join() === '1,0,2' && R.standing(1).map(x => x.n).join() === R.upTo(1).slice().sort((a, b) => b - a).join(), R.standing());
  check('names beside a picked item', R.picks.wb1.join() === 'Eve');
  check('the split and the private check are shares of the room', R.mind.pct.join() === '100,50,100,50,50,0,50,0' && R.ped.pct.join() === '25,25,50', [R.mind.pct, R.ped.pct]);
  const fin = w.finalList(R);
  check('the finished list carries who will move an item first', fin.lists.Watch[0][4] === 'Eve' && fin.bets[0][1] === 'Podcasts' && fin.bets[0][8] === 1);
  const csv = w.csvOf(R);
  check('the CSV has a row for every field of every answer, quoted where it needs it', csv.split('\n')[0] === 'activity,team,name,field,answer' && csv.includes('bet,Rideshare,Ben,b,newer bet') && csv.includes('"[""x"",""y""]"'));
  const rep = w.reportHtml(R);
  check('the report escapes what people typed', w.reportHtml(w.digest({ pub: { cfg: { teams: 2, name: '<b>x</b>' } }, r: { z1: { n: '<i>z</i>', t: 0, ts: 1 } }, a: { spot: { z1: { v: '<script>1</script>', k: 'o', ts: 2 } } } })).indexOf('<script>1') === -1);
  check('the report lists the Ready List, every bet and every post', rep.includes('Our Ready List') && rep.includes('We bet that newer bet') && rep.includes('Found by Eve') && rep.includes('signal 4') && rep.includes('Eye-rollers that earned their place'));
  check('a long list travels in pieces a phone can put back together', (() => { const big = Array.from({ length: 60 }, (x, i) => ['id' + i, 'a signal that is fairly long, number ' + i + ' "quoted"', i % 3]); const rows = w.blobRows('xspot', big, 7); const n = Object.keys(rows).length; let s = ''; for (let i = 0; i < n; i++) s += rows['xspot/' + i].s; return n > 1 && rows['xspot/0'].of === n && rows['xspot/0'].at === 7 && Object.values(rows).every(r => JSON.stringify(r).length <= 4000) && JSON.stringify(JSON.parse(s)) === JSON.stringify(big); })());
  check('every cue names a slide in the deck, and every activity has a phone screen', w.DECK.every(x => !x.cue || !x.cue.a || x.cue.a === 'join' || typeof w.ACT[x.cue.a] === 'function') && w.DECK.every(x => !x.cue || !x.cue.rv || typeof w.RV[x.cue.rv] === 'function'));
  check('the deck has its join slide second and a break after Keep it', w.DECK[1].id === 'join' && w.DECK[w.IX['keep-say'] + 1].id === 'break' && w.DECK.length >= 80);
}

/* ================= 2. the studio ================= */
let hostDom, code, key0, joinUrl;
{
  const d = load(HOSTED), w = d.window, doc = w.document;
  check('the studio opens on its first step, with nothing fetched', w.App.role === 'studio' && w.fbScreen() === 'setup-room' && !!q(d, '#stu-main h1'));
  for (let i = 0; i < 9; i++) click(w, q(d, '[data-act=teams-less]'));
  check('teams stop at two', w.Stu.cfg.teams === 2);
  for (let i = 0; i < 9; i++) click(w, q(d, '[data-act=teams-more]'));
  check('teams stop at eight', w.Stu.cfg.teams === 8 && q(d, '.num b').textContent === '8');
  for (let i = 0; i < 5; i++) click(w, q(d, '[data-act=teams-less]'));
  type(w, q(d, '#stu-main input'), 'Leadership offsite');
  click(w, q(d, '[data-act=next]'));
  check('the second step asks about the sponsor', w.fbScreen() === 'setup-sponsor');
  const ins = doc.querySelectorAll('#stu-main input'); type(w, ins[0], 'Dana'); type(w, ins[1], 'The list goes to the leadership team on Friday.');
  click(w, q(d, '[data-act=next]'));
  check('the review step shows each choice', w.fbScreen() === 'setup-review' && q(d, '.rev').textContent.includes('Leadership offsite') && q(d, '.rev').textContent.includes('Dana') && q(d, '.rev').textContent.includes('3'));
  click(w, q(d, '[data-act=edit-teams]'));
  check('a review row jumps back to its step', w.fbScreen() === 'setup-room'); w.Stu.step = 2; w.studioDraw();
  const link = w.setupLink();
  const d2 = load(link);
  check('a setup link reopens the same setup on the review step', d2.window.Stu.step === 2 && JSON.stringify(d2.window.Stu.cfg) === JSON.stringify(w.Stu.cfg), d2.window.Stu.cfg);
  check('Test drive sits beside Start a live session', !!q(d, '[data-act=test-drive]') && q(d, '[data-act=start-live]').classList.contains('go'));

  /* a worker that does not lock this tool yet: nothing starts */
  const env2 = { DB: FakeDB(), GATED_TOOLS: 'pyc,sf' };
  const dn = load(link, { env: env2 }); dn.window.eval('App.anim=false');
  click(dn.window, q(dn, '[data-act=start-live]'));
  await until(() => q(dn, '#stu-msg'), 2000);
  check('no live session starts until the worker locks this tool\'s sessions', !!q(dn, '#stu-msg') && /aren’t switched on/.test(q(dn, '#stu-msg').textContent) && env2.DB._rows.size === 0 && dn.window.App.role === 'studio');

  /* start it for real */
  click(w, q(d, '[data-act=start-live]'));
  await until(() => w.Host.on && w.Host.el, 3000);
  fast(d); hostDom = d; code = w.Net.code; key0 = w.Net.key; joinUrl = w.joinLink();
  check('starting a live session opens the deck on its cover', w.App.role === 'host' && w.DECK[w.Host.i].id === 'cover' && /^[A-Z]{6}$/.test(code) && key0.length === 24);
  check('the address becomes the facilitator\'s link, with the key after the #', w.location.hash === '#c=' + code + '&k=' + key0 + '&r=host' && joinUrl === HOSTED + '#c=' + code + '&k=' + key0 + '&r=pax');
  await until(() => row(code, 'pub/cfg') && row(code, 'pub/cue'), 2000);
  check('the session\'s setup and first cue are on the worker', row(code, 'pub/cfg').name === 'Leadership offsite' && row(code, 'pub/cfg').teams === 3 && row(code, 'pub/cue').i === 0);
  const noKey = await call('GET', '/api/state?tool=reimagine&code=' + code), wrong = await call('GET', '/api/state?tool=reimagine&code=' + code, null, 'WRONGwrongWRONGwrong1234'), noKeySet = await call('POST', '/api/set', { tool: 'reimagine', code, path: 'a/spot/zzzzzzzz', value: { v: 'x' } });
  check('the session is closed: no key, no read and no write', noKey.status === 401 && wrong.status === 401 && noKeySet.status === 401, [noKey.status, wrong.status, noKeySet.status]);
}

/* ================= 3. joining ================= */
const H = hostDom.window, phones = [];
const NAMES = ['Priya', 'Marcus', 'Elena', 'Tomás', 'Aisha', 'Jonah'];
{
  H.next(); await sleep(40);
  check('the second slide is the join slide', H.DECK[H.Host.i].id === 'join');
  await until(() => q(hostDom, '.stg .qr svg'), 1500);
  check('the join QR decodes to the join link', qrOf(q(hostDom, '.stg .qr')) === joinUrl, qrOf(q(hostDom, '.stg .qr')));
  key(H, 'j');
  check('J opens Join info with the link and a QR', q(hostDom, '#joinovl').classList.contains('on') && q(hostDom, '#joinovl .lnk').value === joinUrl && qrOf(q(hostDom, '#joinovl .qrbig')) === joinUrl && H.fbScreen() === 'join-info');
  key(H, 'Escape');
  check('Escape closes it', !q(hostDom, '#joinovl').classList.contains('on'));
  for (let k = 0; k < 6; k++) {
    const d = load(joinUrl); await until(() => d.window.Pax.started, 3000); fast(d); d.window.eval(DRIVER); phones.push(d);
  }
  check('a phone opens on the join screen with the session\'s name and its teams', phones[0].window.Pax.scr === 'phone-join' && q(phones[0], '#p-main').textContent.includes('Leadership offsite') && phones[0].window.document.querySelectorAll('[data-act^="team-"]').length === 3);
  check('nobody is in until they give a name and a team', q(phones[0], '#p-main .go').disabled && !rowsWith(code, 'r/') && !rowsWith(code, 'a/'), rowsOf(code));
  for (let k = 0; k < 6; k++) await drive(phones[k], k, NAMES[k]);
  await until(() => H.Host.R && H.Host.R.n === 6, 3000);
  check('everyone who joins is in the room, on the team they picked', H.Host.R.n === 6 && H.Host.R.teams.map(t => t.m.length).join() === '2,2,2');
  check('each arrival is a light with a name on the join slide', H.document.querySelectorAll('.stg .rise[data-k=join] em').length === 6 && q(hostDom, '.stg .qrnote').textContent === '6 people are in');
  check('a phone\'s address now carries who it is', /&me=[a-z0-9]{8}$/.test(phones[0].window.location.hash) && phones[0].window.Pax.scr === 'phone-in');
  check('the bar counts who has joined', q(hostDom, '#b-chip').textContent === '6 joined');
}

/* everything in flight has landed: the stage has read twice, its writes are in, and every phone has read twice since */
async function settle() {
  for (let n = 0; n < 2; n++) { const s0 = H.Host.S; await until(() => H.Host.S !== s0 || H.Host.ended, 2000); }
  await until(() => H.Net.waiting() === 0, 2000);
  const m = phones.map(p => p.window.Pax.polls);
  await until(() => phones.every((p, i) => p.window.Pax.ended || p.window.Pax.polls >= m[i] + 2), 2000);
}

/* ================= 4. a whole session, slide by slide ================= */
const seen = {}, counts = {};
const AT = {
  'teams': () => check('team names land on the stage as teams agree them', H.document.querySelectorAll('.stg .lvlist[data-k=tn] .lvrow q').length === 3 && H.Host.R.teams[0].name === 'Oat milk lattes'),
  'pond-reveal': async () => { H.next(); await sleep(30); check('the pond reveal names the closest team', /^One light to /.test(q(hostDom, '.stg .won-t').textContent) && q(hostDom, '.stg .won').classList.contains('visible')); check('a phone shows its own guess beside the answer', phones[0].window.Pax.scr === 'phone-rv-pond' && /You said /.test(q(phones[0], '#p-main').textContent)); },
  'spot-hunt': () => check('each signal is a light on the slide, and the newest is read out', H.document.querySelectorAll('.stg .rise[data-k=spot]').length === 6 && !!q(hostDom, '.stg .lvlist[data-k=last] q')),
  'spot-board': () => { check('the top three signals fill the slide and the Watch column', H.document.querySelectorAll('.stg .lvlist[data-k=top] .lvrow').length === 3 && q(hostDom, '.stg .lvlist[data-k=top] q').textContent === H.Host.R.lists.Watch[0].v && q(hostDom, '.stg .board').classList.contains('hide')); const top = H.Host.R.lists.Watch[0].id.slice(1), ph = phones.find(p => p.window.Pax.me === top); check('the author\'s phone says their signal made the list', /Your signal is on the Watch list/.test(q(ph, '#p-main').textContent)); },
  'stretch-play': () => check('the dinner lists count up by team', H.document.querySelectorAll('.stg .lvlist[data-k=din] .lvrow').length === 3 && H.Host.R.win.dinner.n >= 3),
  'stretch-board': async () => { await until(() => H.document.querySelectorAll('.stg .lvlist[data-k=win] .lvrow.lv-sub').length >= 1, 2500); check('the winning lines show with their first signs', H.document.querySelectorAll('.stg .lvlist[data-k=win] .lvrow').length >= 3 && H.Host.R.lists.Watch.length === 5, H.document.querySelectorAll('.stg .lvlist[data-k=win] .lvrow').length); },
  'q1-scores': () => { const st = H.Host.R.standing(1); check('the first scoreboard shows real lights, brightest first', q(hostDom, '.stg .srow .sname').textContent === st[0].name && q(hostDom, '.stg .srow .snum').textContent === String(st[0].n) && H.document.querySelectorAll('.stg .srow').length === 3 && st[0].n > 0); check('a phone shows its own team\'s lights', new RegExp(' has ' + H.Host.R.upTo(1)[phones[0].window.Pax.team] + ' lights').test(q(phones[0], '#p-main').textContent), q(phones[0], '#p-main').textContent); },
  'keep-split': () => { const m = H.Host.R.mind; check('the split slide draws the room\'s own shares, lowest first', m.n === 6 && Array.from(H.document.querySelectorAll('.stg .sp-n')).map(x => parseInt(x.textContent, 10)).every((v, i, a) => !i || a[i - 1] <= v) && H.document.querySelectorAll('.stg .sp-r.mid').length === 3); check('a phone compares its own swipes with the room', phones[1].window.Pax.scr === 'phone-rv-mind' && /You minded|Fine by you/.test(q(phones[1], '#p-main').textContent)); },
  'break': () => check('the break runs a ten-minute clock on the stage and on phones', H.Host.left > 590000 && phones[0].window.Pax.scr === 'phone-rv-break' && /^(10:00|9:5\d)$/.test(q(phones[0], '#p-time').textContent), q(phones[0], '#p-time').textContent),
  'cut-release': () => check('each release is a light on the slide', H.document.querySelectorAll('.stg .rise[data-k=rel]').length === H.Host.R.count('rel') && H.Host.R.count('rel') >= 1),
  'q2-scores': () => check('the second scoreboard adds five parts', q(hostDom, '.stg .srow .snum').textContent === String(H.Host.R.standing(4)[0].n)),
  'close-page': async () => { await until(() => phones[0].window.Pax.scr === 'phone-rv-list' && q(phones[0], '#p-main .ph-sheet'), 2500); check('the closing sheet holds the room\'s real list', H.document.querySelectorAll('.stg .sheet .sh-li').length >= 12 && q(hostDom, '.stg .sheet .sh-li').textContent === H.Host.R.lists.Watch[0].v); check('phones show the room\'s list', /Our Ready List/.test(q(phones[0], '#p-main').textContent) && q(phones[0], '#p-main').textContent.includes(H.Host.R.lists.Keep[0].v)); },
  'close-drum': async () => { check('the drum roll hides first place and holds one click for every other team', q(hostDom, '.stg .rq').textContent === '?' && H.Host.groups.length === 2 && H.document.querySelectorAll('.stg .rrow.fragment.visible').length === 0); H.next(); await sleep(20); check('the first click shows last place', H.document.querySelectorAll('.stg .rrow.fragment.visible').length === 1 && q(hostDom, '.stg .rrow.fragment.visible .sname').textContent === H.Host.R.standing()[2].name); },
  'close-bright': async () => { const w = H.Host.R.standing()[0]; await until(() => phones.every(p => q(p, '#p-glow').classList.contains('open')), 2500); check('the brightest team is named with its lights', H.Host.el.querySelector('h1').textContent === w.name && H.Host.el.querySelector('.lead').textContent === w.n + ' lights', [H.Host.el.querySelector('h1').textContent, H.Host.el.querySelector('.lead').textContent]); check('every phone becomes a lantern', phones.every(p => q(p, '#p-glow').classList.contains('open'))); },
  'close-next': () => check('the last slides carry the lines from setup, and phones offer the download', /The list goes to the leadership team on Friday/.test(q(hostDom, '.stg section:last-child').textContent) && !!q(phones[2], '#p-main [data-act=dl-mine]') && !q(phones[2], '#p-glow').classList.contains('open'))
};
const REVEAL = {
  'keep-board': () => check('Reveal puts the most borrowed on the slide and the Keep list', H.document.querySelectorAll('.stg .lvlist[data-k=top] .lvrow').length === 3 && /borrowed/.test(q(hostDom, '.stg .lvlist[data-k=top]').textContent) && /The most borrowed are on the Keep list/.test(q(phones[0], '#p-main').textContent)),
  'cut-board': () => { const rows = H.document.querySelectorAll('.stg .lvrow.pickable'); click(H, rows[0]); click(H, H.document.querySelectorAll('.stg .lvrow.pickable')[1]); click(H, H.document.querySelectorAll('.stg .lvrow.pickable')[1]); check('a click on a top cut stamps the sponsor\'s answer', q(hostDom, '.stg .lvrow .stamp').textContent === 'Stop it' && H.Host.R.lists.Cut[1].note === 'Not yet' && Object.keys(row(code, 'pub/sp') || H.Host.pub.sp).length === 2); },
  'create-board': () => check('Reveal puts the most borrowed peaks on the slide', H.document.querySelectorAll('.stg .lvlist[data-k=top] .lvrow').length === 3),
  'bet-check': () => check('Reveal shows only the room\'s split, on the stage and on phones', /% the pedestal · /.test(q(hostDom, '.stg .lvlist[data-k=ped]').textContent) && phones[0].window.Pax.scr === 'phone-ped-after' && /This room/.test(q(phones[0], '#p-main').textContent)),
  'bet-board': () => { const rows = H.document.querySelectorAll('.stg .lvrow.pickable'); click(H, rows[0]); check('a click on a bet backs it, and backing it again takes it back', q(hostDom, '.stg .lvrow .stamp').textContent === 'Backed' && Object.keys(H.Host.pub.back).length === 1); click(H, H.document.querySelectorAll('.stg .lvrow.pickable')[1]); click(H, H.document.querySelectorAll('.stg .lvrow.pickable')[1]); check('stakes show beside each bet after the reveal', /\d+ lights?/.test(q(hostDom, '.stg .lvlist[data-k=bets]').textContent) && Object.keys(H.Host.pub.back).length === 1); }
};
const WAITS = { spotv: 1, usedv: 1, sign: 1, keepb: 1, cutv: 1, rel: 1, peakb: 1, hunt: 1, stake: 1, pick: 1 };
let tookMonkey = false, steps = 0;
while (steps++ < 400) {
  const i = H.Host.i, d = H.DECK[i], c = d.cue || {};
  if (!seen[d.id]) {
    seen[d.id] = 1;
    if (c.a && c.a !== 'join') {
      const ok = await until(() => phones.every(p => p.window.Pax.cur === i + ':0'), 3000);
      if (!ok) check('phones follow the stage to ' + d.id, false, phones.map(p => p.window.Pax.cur));
      const want = c.a === 'sign' ? 1 : c.a === 'rel' ? 1 : H.Host.R.outOf(c.a);
      let got = false;
      for (let tries = 0; tries < 8 && !got; tries++) {   /* a phone that has already answered does nothing the second time */
        if (WAITS[c.a] || tries) await settle();
        for (let k = 0; k < phones.length; k++) await drive(phones[k], k);
        if (c.a === 'hunt' && !tookMonkey) { tookMonkey = await until(() => q(phones[0], '#p-main [data-act^="take-"]'), 1200); if (tookMonkey) click(phones[0].window, q(phones[0], '#p-main [data-act^="take-"]')); }
        got = await until(() => H.Host.R.count(c.a) >= want, 600);
      }
      counts[c.a] = H.Host.R.count(c.a);
      if (!got) check('answers reach the stage for ' + d.id, false, [c.a, H.Host.R.count(c.a), want, phones.map(p => p.window.Pax.scr)]);
    } else if (c.talk || c.rv) {
      const ok = await until(() => phones.every(p => p.window.Pax.cur === i + ':0'), 3000);
      if (!ok) check('phones follow the stage to ' + d.id, false, phones.map(p => p.window.Pax.cur));
    }
    if (AT[d.id]) { await settle(); await AT[d.id](); }
  }
  const last = i === H.DECK.length - 1 && H.Host.frag >= H.Host.groups.length && H.Host.step >= (c.steps || 0);
  if (last) break;
  const before = [H.Host.i, H.Host.frag, H.Host.step].join(), stepWas = H.Host.step;
  key(H, 'ArrowRight'); await sleep(30);
  if (H.Host.step > stepWas && REVEAL[d.id]) { await until(() => phones.every(p => p.window.Pax.cur === i + ':1'), 2500); await settle(); REVEAL[d.id](); }
  if ([H.Host.i, H.Host.frag, H.Host.step].join() === before) { check('Next always moves', false, before); break; }
}
{
  check('the walk visited every slide', Object.keys(seen).length === H.DECK.length - 1, [Object.keys(seen).length, H.DECK.length]);
  check('every activity collected answers from the whole room', ['tn', 'pond', 'trav2', 'spot', 'spotv', 'dinner', 'dial', 'used', 'usedv', 'mind', 'piles', 'keepb', 'why', 'cutv', 'peak', 'peakb', 'ped', 'bet', 'hunt', 'crew', 'stake', 'pick'].every(a => counts[a] === H.Host.R.outOf(a)), counts);
  check('each of the six checks at slides and the five reveals ran', Object.keys(AT).every(k => seen[k]) && Object.keys(REVEAL).every(k => seen[k]));
  const R = H.Host.R;
  check('the four lists and the bets are full at the end', R.lists.Watch.length === 5 && R.lists.Keep.length === 3 && R.lists.Cut.length === 3 && R.lists.Create.length === 3 && R.lists.Bets.length === 1 && R.bets.filter(Boolean).length === 3, [R.lists.Watch.length, R.lists.Keep.length, R.lists.Cut.length, R.lists.Create.length, R.lists.Bets.length]);
  check('a team took a monkey another team sent', tookMonkey && R.bets.some(b => b && b.from));
  check('every team has a crew and a closing date', R.bets.every(b => b.crew.length && b.checker && b.closes));
  check('everyone picked what they will move first', Object.values(R.picks).reduce((n, a) => n + a.length, 0) === 6);
  check('no row is longer than the worker allows, and the room stays far under its row cap', (() => { let max = 0; env.DB._rows.forEach((v, k) => { if (k.startsWith('reimagine:' + code + '|')) max = Math.max(max, v.value.length); }); return max <= 4000 && rowsOf(code) < 400; })(), rowsOf(code));
  check('phones kept in step with the stage to the last slide', phones.every(p => p.window.Pax.scr === 'phone-rv-wrap'));
  check('a phone\'s foot shows its name, its team and its team\'s lights', q(phones[3], '#p-who').textContent === 'Tomás · ' + R.teams[phones[3].window.Pax.team].name && q(phones[3], '#p-ln').textContent === String(R.total[phones[3].window.Pax.team]));
}

/* ================= 5. what people keep ================= */
{
  const p = phones[1], w = p.window;
  click(w, q(p, '#p-list'));
  const sheet = q(p, '#p-sheet').textContent;
  check('My list holds what that person posted, borrowed and picked, then the room\'s list', q(p, '#p-drawer').classList.contains('open') && sheet.includes('Interns arriving fluent in AI') && sheet.includes('(borrowed)') && sheet.includes('I’ll move first') && sheet.includes('The room’s Ready List') && sheet.includes('We bet that') );
  click(w, q(p, '#p-sheet [data-act=dl-mine]'));
  check('a participant downloads their own list as one page', /^my-ready-list-\d{4}-\d\d-\d\d\.html$/.test(w.clickedDownload) && w.mineHtml().includes('Marcus') && w.mineHtml().includes('noindex'), w.clickedDownload);
  click(w, q(p, '#p-sheet [data-act=close-list]'));
  click(H, q(hostDom, '#b-menu')); click(H, q(hostDom, '#menu [data-act=dl-report]'));
  check('the facilitator downloads the report', /^ready-list-leadership-offsite-\d{4}-\d\d-\d\d\.html$/.test(H.clickedDownload), H.clickedDownload);
  const rep = H.reportHtml(H.reportRoom());
  check('the report names the session, the lists with who posted them, the sponsor\'s answers and who moves first', rep.includes('<h1>Leadership offsite</h1>') && rep.includes('Stop it') && rep.includes('Moving it first:') && rep.includes('Backed by the sponsor') && rep.includes('6 people in 3 teams'));
  click(H, q(hostDom, '#b-menu')); click(H, q(hostDom, '#menu [data-act=dl-data]'));
  check('and every answer as a CSV', /\.csv$/.test(H.clickedDownload) && H.csvOf(H.reportRoom()).split('\n').length > 150, H.csvOf(H.reportRoom()).split('\n').length);
}

/* ================= 6. the clock, late arrivals, reloads ================= */
{
  H.jump(H.IX['spot-hunt']); await until(() => phones.every(p => p.window.Pax.cur === H.IX['spot-hunt'] + ':0'), 3000);
  const p = phones[4], w = p.window;
  check('going back to an activity shows a phone what it sent, with a way to change it', w.Pax.scr === 'phone-spot' && /It’s on the horizon/.test(q(p, '#p-main').textContent) && !!q(p, '#p-main [data-act=change]'));
  check('the clock starts on its own and shows on the stage, the bar and the phone', H.Host.run && /^(4:00|3:5\d)$/.test(q(hostDom, '.stg section:last-child .lv-clock').textContent) && !q(hostDom, '#b-clock').classList.contains('hide') && /^(4:00|3:5\d)$/.test(q(p, '#p-time').textContent), [q(hostDom, '.stg section:last-child .lv-clock').textContent, q(p, '#p-time').textContent]);
  check('the stage counts answers in for the activity', q(hostDom, '.stg section:last-child .lv-in').textContent === '6 of 6 in');
  click(w, q(p, '#p-main [data-act=change]')); type(w, q(p, '#p-main input'), 'A changed signal, typed and not sent');
  key(H, 'p'); await sleep(120);
  check('there is no Eyes up: P does nothing, the clock runs on and no phone can be covered', H.Host.run && !q(hostDom, '#b-eyes') && phones.every(x => !q(x, '#p-hold')) && !/"pz"/.test(JSON.stringify(H.Host.pub.cue || {})));
  check('nothing sustained plays under a slide', typeof H.Snd.bed === 'undefined' && typeof H.Snd.tick === 'undefined' && typeof H.Snd.slide === 'function' && !/BEDS|bedNow/.test(html));
  check('the bar shows how far through the deck it is, and names the opener', q(hostDom, '#b-prog').style.width === ((H.Host.i + 1) / H.DECK.length * 100).toFixed(2) + '%' && H.partOf(H.IX['open-div']) === 'The opener' && H.partOf(0) === 'Welcome', q(hostDom, '#b-prog').style.width);
  click(H, q(hostDom, '#b-pause')); const l2 = H.Host.left; await sleep(100);
  check('the clock pauses and starts from the bar', !H.Host.run && H.Host.left === l2); click(H, q(hostDom, '#b-pause'));
  click(H, q(hostDom, '#b-more')); check('a minute more', H.Host.left > l2 + 50000); click(H, q(hostDom, '#b-less'));
  H.Host.left = 80; await until(() => phones.every(x => x.window.Pax.locked), 2500);
  await until(() => (row(code, 'a/spot/' + w.Pax.me) || {}).v === 'A changed signal, typed and not sent', 2000);
  check('at zero every phone locks, and what was typed is sent', phones.every(x => x.window.Pax.locked) && row(code, 'a/spot/' + w.Pax.me).v === 'A changed signal, typed and not sent' && q(hostDom, '.stg section:last-child .lv-clock').textContent === 'Time' && !q(p, '#p-main input'));
  key(H, '+'); await until(() => phones.every(x => !x.window.Pax.locked) && q(p, '#p-main [data-act=tag-o]'), 2500);
  check('a minute more opens the phones again', phones.every(x => !x.window.Pax.locked) && !!q(p, '#p-main [data-act=tag-o]') && H.Host.run && H.Host.left > 50000, [phones.map(x => x.window.Pax.locked), H.Host.left, H.Host.run, q(p, '#p-main').textContent.slice(0, 80)]);
  click(w, q(p, '#p-main [data-act=tag-o]')); await until(() => (row(code, 'a/spot/' + w.Pax.me) || {}).k === 'o', 2000);
  check('and the signal that was sent at zero can still be called an opening or a threat', (row(code, 'a/spot/' + w.Pax.me) || {}).k === 'o' && row(code, 'a/spot/' + w.Pax.me).v === 'A changed signal, typed and not sent' && !!q(p, '#p-main [data-act=change]'));
  /* a late arrival */
  key(H, 'ArrowRight'); await until(() => phones[0].window.Pax.scr === 'phone-spotv', 2500);
  const late = load(joinUrl); await until(() => late.window.Pax.started, 3000); fast(late); late.window.eval(DRIVER); await drive(late, 2, 'Sofia');
  await until(() => late.window.Pax.scr === 'phone-spotv' && q(late, '#p-main .pick') && H.Host.R.n === 7, 3000);
  check('someone who joins late lands on what the room is doing, with the room\'s answers to choose from', late.window.Pax.scr === 'phone-spotv' && late.window.document.querySelectorAll('#p-main .pick').length === 6 && H.Host.R.n === 7, [late.window.Pax.scr, late.window.document.querySelectorAll('#p-main .pick').length, H.Host.R.n]);
  /* half-typed work is sent when the stage moves on */
  H.jump(H.IX['stretch-used']); await until(() => late.window.Pax.scr === 'phone-used', 2500);
  const ins = late.window.document.querySelectorAll('#p-main input'); type(late.window, ins[0], 'wait a week for sign-off'); type(late.window, ins[1], 'it signs itself');
  key(H, 'ArrowRight'); await until(() => (row(code, 'a/used/' + late.window.Pax.me) || {}).a === 'wait a week for sign-off', 2500);
  check('moving on sends what a phone had typed', (row(code, 'a/used/' + late.window.Pax.me) || {}).b === 'it signs itself');
  /* a phone with no network keeps its answer and sends it when the network returns */
  H.jump(H.IX['keep-work']); await until(() => late.window.Pax.scr === 'phone-piles', 2500);
  late.window.down = true; await drive(late, 2); await sleep(200);
  check('with no network a phone keeps its answer and says it is reconnecting', late.window.Net.waiting() === 1 && !row(code, 'a/piles/' + late.window.Pax.me) && q(late, '#p-net').classList.contains('on'), [late.window.Net.waiting(), late.window.Net.bad]);
  late.window.down = false; await until(() => row(code, 'a/piles/' + late.window.Pax.me) && late.window.Net.waiting() === 0, 3000);
  check('the answer arrives when the network returns', !!row(code, 'a/piles/' + late.window.Pax.me) && !q(late, '#p-net').classList.contains('on'));
  /* reloads */
  const again = load(phones[2].window.location.href); await until(() => again.window.Pax.started && again.window.Pax.name, 3000); fast(again);
  check('a reloaded phone is the same person, with its answers', again.window.Pax.name === 'Elena' && again.window.Pax.me === phones[2].window.Pax.me && Object.keys(again.window.Pax.mine).length >= 18 && again.window.Pax.scr === 'phone-piles' && /On the piles/.test(q(again, '#p-main').textContent), Object.keys(again.window.Pax.mine).length);
  H.jump(H.IX['keep-board']); await sleep(40); key(H, 'ArrowRight'); await sleep(40);
  check('on a slide with a reveal, Next says Reveal and reveals before it moves on', H.Host.step === 1 && H.DECK[H.Host.i].id === 'keep-board' && q(hostDom, '#b-next').textContent === 'Next');
  await until(() => (row(code, 'pub/cue') || {}).st === 1, 2000);
  const host2 = load(H.location.href); await until(() => host2.window.Host.on && host2.window.Host.el, 3000);
  check('a reloaded stage comes back on its slide and its reveal, with the room', host2.window.DECK[host2.window.Host.i].id === 'keep-board' && host2.window.Host.step === 1 && host2.window.Host.R.n === 7 && host2.window.document.querySelectorAll('.stg .lvlist[data-k=top] .lvrow').length === 3);
  host2.window.clearInterval(host2.window.Host.pollT); host2.window.clearInterval(host2.window.Host.tickT);
  /* two facilitator windows: the one that acted last leads, the other follows and writes nothing */
  H.jump(H.IX['spot-hunt']); await until(() => (row(code, 'pub/cue') || {}).i === H.IX['spot-hunt'] && row(code, 'pub/cue').by === H.Host.tab, 2000);
  await sleep(150);
  const second = load(H.location.href); await until(() => second.window.Host.on && second.window.Host.el, 3000); fast(second); const W2 = second.window;
  check('a second facilitator window opens on the same slide with the clock still running', W2.DECK[W2.Host.i].id === 'spot-hunt' && W2.Host.run && W2.Host.left > 200000 && W2.Host.left < 240000, [W2.DECK[W2.Host.i].id, W2.Host.run, W2.Host.left]);
  await until(() => !H.Host.lead, 2500);
  check('the first window follows it, and says so once', !H.Host.lead && H.DECK[H.Host.i].id === 'spot-hunt' && H.Host.run && /follows/.test(q(hostDom, '#toast').textContent), [H.Host.lead, H.Host.run]);
  key(W2, 'ArrowRight'); await until(() => H.DECK[H.Host.i].id === 'spot-vote' && phones[0].window.Pax.scr === 'phone-spotv', 3000);
  check('Next in one window moves the other window and the phones', H.DECK[H.Host.i].id === 'spot-vote' && !H.Host.lead && phones[0].window.Pax.scr === 'phone-spotv');
  const wrote = (row(code, 'pub/cue') || {}).n; H.Host.left = 60; await sleep(200);
  check('a window that follows never writes the clock', (row(code, 'pub/cue') || {}).n === wrote && row(code, 'pub/cue').by === W2.Host.tab);
  key(H, 'ArrowRight'); await until(() => W2.DECK[W2.Host.i].id === 'spot-board' && !W2.Host.lead, 3000);
  check('whichever window acted last leads', H.Host.lead && !W2.Host.lead && W2.DECK[W2.Host.i].id === 'spot-board' && row(code, 'pub/cue').by === H.Host.tab, [H.Host.lead, W2.Host.lead, W2.DECK[W2.Host.i].id]);
  W2.clearInterval(W2.Host.pollT); W2.clearInterval(W2.Host.tickT);
  /* notes */
  H.jump(H.IX['keep-work']); await sleep(40);
  key(H, 'n');
  check('N opens the notes: the script for the slide, then the notes for the facilitator', q(hostDom, '#notes').classList.contains('on') && q(hostDom, '#notes .say p').textContent.length > 20 && !!q(hostDom, '#notes ul.fn li') && /For you/.test(q(hostDom, '#notes').textContent) && /On the phones/.test(q(hostDom, '#notes').textContent));
  key(H, 'n');
  check('the facilitator reads plain screen type: no serif in the notes, the bar, the menu or the setup', !/\.(notes|fbar|menu|drv|toast|studio)[^{}]*\{[^}]*(Georgia|Cormorant|--serif)/.test(html));
  check('the notes on every slide carry no placeholder for the sponsor', H.DECK.every((x, i) => H.notesHtml(i).indexOf('[Sponsor') === -1) && /Dana answers the top three/.test(H.fillWords(H.DECK[H.IX['cut-board']].h)));
  /* gates */
  const bad = load(joinUrl.replace('&k=' + key0, '&k=WRONGwrongWRONGwrong1234')); await until(() => q(bad, '#gate'), 2500);
  check('a join link with the wrong key opens nothing', q(bad, '#gate').getAttribute('data-kind') === 'locked' && bad.window.fbScreen() === 'gate-locked');
  phones.push(late, again);
}

/* ================= 7. ending ================= */
{
  const before = rowsOf(code);
  click(H, q(hostDom, '#b-menu')); click(H, q(hostDom, '#menu [data-act=end]'));
  check('End waits behind Undo', q(hostDom, '#toast').classList.contains('on') && !!q(hostDom, '#toast [data-act=undo]') && rowsOf(code) === before);
  click(H, q(hostDom, '#toast [data-act=undo]')); await sleep(350);
  check('Undo keeps the session', rowsOf(code) === before && !H.Host.ended);
  click(H, q(hostDom, '#b-menu')); click(H, q(hostDom, '#menu [data-act=end]')); await until(() => H.Host.ended, 2000);
  check('ending deletes every row of the session from the worker', rowsOf(code) === 0 && H.Host.ended && H.fbScreen() === 'host-ended');
  check('the facilitator can still download the report and the data', !!q(hostDom, '#joinovl [data-act=dl-report]') && H.reportHtml(H.reportRoom()).includes('Leadership offsite') && H.csvOf(H.reportRoom()).split('\n').length > 150);
  await until(() => phones.every(p => p.window.Pax.ended), 3000);
  check('every phone says the session has ended and keeps its own list', phones.every(p => p.window.Pax.scr === 'phone-ended' && q(p, '#p-main [data-act=dl-mine]')) && phones[1].window.mineHtml().includes('Interns arriving fluent in AI'));
  const gone = load(joinUrl); await until(() => q(gone, '#gate'), 2500);
  check('a link to an ended session says it has ended', q(gone, '#gate').getAttribute('data-kind') === 'gone');
}

/* ================= 8. the test drive ================= */
{
  const d = load(HOSTED + '#drive=' + encodeURIComponent(JSON.stringify({ teams: 4, sponsor: 'Dana' })), { live: false }), w = d.window;
  await until(() => w.Host.on && w.Host.el, 2000); fast(d); w.eval(DRIVER);
  check('a test drive opens the deck with a bar that says so', w.Net.sim && q(d, '#drv').classList.contains('on') && /Test drive/.test(q(d, '#drv').textContent));
  key(w, 'j'); check('Join info in a test drive says where the code will be, with nothing to copy', q(d, '#joinovl').classList.contains('on') && !!q(d, '#joinovl .qrbig.none') && !q(d, '#joinovl .lnk') && !q(d, '#joinovl [data-act=copy-join]')); key(w, 'Escape');
  key(w, 'ArrowRight'); await until(() => w.Host.R && w.Host.R.n === 14, 3000);
  check('practice people join on the join slide', w.Host.R.n === 14 && w.document.querySelectorAll('.stg .rise[data-k=join]').length === 14);
  w.jump(w.IX['spot-hunt']); await until(() => w.Host.R.count('spot') === 14, 3000);
  check('and answer the open activity on their own', w.Host.R.count('spot') === 14);
  check('practice people never repeat one another', ['spot', 'used', 'why', 'peak'].every(a => { const v = w.Bots.list.map(b => JSON.stringify(w.Bots.answer(a, b, w.Host.R))); return new Set(v).size === v.length; }) && (() => { const v = []; w.Bots.list.forEach(b => w.Bots.answer('piles', b, w.Host.R).p.forEach(x => { if (x) v.push(x); })); return v.length === 14 && new Set(v).size === 14; })());
  click(w, q(d, '#drv-pax')); await until(() => w.Pax.on && w.Pax.scr === 'phone-spot', 2000);
  check('the switch shows one participant\'s view beside the stage', q(d, '#phov').classList.contains('on') && w.fbScreen() === 'phone-spot' && !!q(d, '#phov #p-main input'));
  w.clearInterval(w.Pax.pollT); w.Pax.pollT = w.setInterval(w.paxPoll, 25); w.clearInterval(w.Pax.tickT); w.Pax.tickT = w.setInterval(w.paxTick, 25);
  await drive(d, 3); await until(() => w.Host.R.items.spot.some(x => x.by === 'Sam'), 2500);
  check('what that participant posts lands in the same practice room', w.Host.R.items.spot.some(x => x.by === 'Sam') && w.Host.R.count('spot') === 15);
  key(w, 'ArrowRight'); await until(() => w.Pax.scr === 'phone-spotv' && q(d, '#phov .pick'), 3000);
  check('and it follows the stage', w.Pax.scr === 'phone-spotv' && w.document.querySelectorAll('#phov .pick').length === 15);
  click(w, q(d, '#drv-fac'));
  check('back to the facilitator\'s view', !q(d, '#phov').classList.contains('on') && w.fbScreen() === 'stage-spot-vote');
  w.jump(w.DECK.length - 1); await sleep(60);
  w.eval('Bots.seed(DECK.length - 1, Host.pub.cfg)'); w.hostPoll(); await sleep(60);
  check('a whole practice room fills every list', w.Host.R.lists.Watch.length === 5 && w.Host.R.lists.Bets.length >= 3 && w.Host.R.total.every(n => n > 0));
  click(w, q(d, '#b-menu')); click(w, q(d, '#menu [data-act=end]')); await until(() => w.Host.ended, 2000);
  check('a test drive ends without a network', w.Host.ended && /test drive/.test(q(d, '#joinovl').textContent));
  check('nothing in a test drive touches the network', fetchesInDrive === 0, fetchesInDrive);
}

/* ================= 9. the feedback hook ================= */
{
  const d = load(HOSTED + '?feedback=K7QX2M'), w = d.window, t = w.EPKit.tool;
  const secs = t.sections(), all = secs.reduce((a, s) => a.concat(s.screens), []);
  check('the hook names the tool and lists every screen once', t.id === 'reimagine-work' && new Set(all).size === all.length && all.length >= 130 && secs[0].name === 'Set up' && secs.some(s => s.name === 'On a phone'), all.length);
  check('every slide, every reveal and every activity has a screen', w.DECK.every(x => all.includes('stage-' + x.id) && (!(x.cue || {}).steps || all.includes('stage-' + x.id + '-reveal')) && (!(x.cue || {}).a || x.cue.a === 'join' || all.includes('phone-' + x.cue.a))));
  let ok = true; for (const sc of ['setup-sponsor', 'stage-keep-board-reveal', 'stage-pond-reveal', 'phone-hunt', 'phone-rv-bright', 'phone-ended', 'host-ended', 'notes-window', 'gate-gone', 'join-info']) { if (t.restore({ screen: sc, settings: {} }) !== true || t.screen() !== sc) { ok = false; console.log('   restore failed for', sc, t.screen()); } }
  check('screens of each kind rebuild one after another with made-up content', ok);
  t.restore({ screen: 'phone-piles', settings: {} });
  check('a phone takes the morning of the part it is in', /\bday\b/.test(q(d, '#p-ph').className) && /\bpt2\b/.test(q(d, '#p-ph').className), q(d, '#p-ph').className);
  t.restore({ screen: 'phone-peak', settings: {} });
  { const labs = w.document.querySelectorAll('#p-main .peaklabs button'); if (labs[3]) click(w, labs[3]);
    check('Build a peak has one selector: the five moments under the line', labs.length === 5 && !q(d, '#p-main .row') && labs[3].getAttribute('aria-pressed') === 'true' && w.document.querySelectorAll('#p-main .peaklabs [aria-pressed=true]').length === 1); }
  check('an unknown screen is refused', t.restore({ screen: 'stage-nope' }) === false && t.restore({}) === false);
  check('in feedback mode, the links the page makes keep the tester code', w.fbQuery() === '?feedback=K7QX2M' && (() => { w.Net.code = 'ABCDEF'; w.Net.key = 'k'; return w.joinLink() === HOSTED + '?feedback=K7QX2M#c=ABCDEF&k=k&r=pax' && w.hostLink().includes('?feedback=K7QX2M#c=') && w.setupLink().includes('?feedback=K7QX2M#setup='); })());
  check('the page carries the noindex tag, the kit line and no secrets', /<meta name="robots" content="noindex, nofollow">/.test(html) && html.includes('<script src="/pt/assets/kit/feedback.js" defer></script>') && !/sk-ant-|api[_-]?key|FEEDBACK_KEY/i.test(html));
  check('the page has no em or en dashes in what it says', !/[–—]/.test(html));
}

doms.forEach(d => { try { d.window.close(); } catch (e) {} });
check('no page raised an error', errors.length === 0, errors.slice(0, 5));
console.log('\n' + (failures ? failures + ' FAILED, ' : '') + passes + ' passed');
process.exit(failures ? 1 : 0);
