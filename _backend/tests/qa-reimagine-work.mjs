/* qa-reimagine-work.mjs: jsdom harness for reimagine-work/index.html (Reimagine Work with AI).
   Runs the studio, the stage (the deck that launches each activity) and several phones against the real pt
   worker code with the fake database. It checks the room's arithmetic directly, then walks a whole session slide by
   slide and step by step with seven robot participants in three teams: each way of working (on your own, a team talk
   with no phones, a team talk and then one team answer), every reveal, the spotlight, the sponsor's answers, and the
   screen each phone shows after each reveal. It covers all three ways teams form (mixed in the room, picked from a
   chart, breakout rooms on a call), rooms of 6, 30 and 100, the clock, late arrivals, reloads with and without a
   network, the saved copy and its script, the downloads, ending with undo, the test drive with no network, and the
   feedback hook.
   Run: node _backend/tests/qa-reimagine-work.mjs   (needs: npm install jsdom jsqr) */
import { JSDOM } from 'jsdom';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import vm from 'vm';
import worker from '../pt-worker.js';
import { FakeDB } from './fake-db.mjs';
const require = createRequire(import.meta.url);
const jsQR = require('jsqr');

const here = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(here, '../../reimagine-work/index.html'), 'utf8');
const swjs = fs.readFileSync(path.join(here, '../../reimagine-work/sw.js'), 'utf8');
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


/* A robot participant: does whatever the phone screen in front of it asks, through the page's own buttons and fields.
   types: this phone is the one that types for its team. Teammates answer nothing on a team activity. */
const DRIVER = `window.__drive = async function (k, opts) {
  opts = opts || {};
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const W = opts.wait || 1;
  const main = document.getElementById('p-main');
  const q = s => main.querySelector(s), qa = s => Array.from(main.querySelectorAll(s));
  const type = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
  const key = (el, kk) => el.dispatchEvent(new KeyboardEvent('keydown', { key: kk, bubbles: true }));
  const go = () => { const b = q('.go'); if (b && !b.disabled) { b.click(); return true; } return false; };
  const inputs = () => qa('input[type=text]'), areas = () => qa('textarea');
  const picks = () => qa('.pick:not([disabled])');
  let scr = Pax.scr; const t = Pax.team, T = opts.types;
  /* the one who types for a team takes the keys first: “I’ll type!” */
  if (T && /-free$/.test(scr) && !(scr === 'phone-tn-free' && t === opts.late)) { const b = q('[data-act="ill-type"]'); if (b) { b.click(); scr = Pax.scr; } }
  const SIG = ['A rival that quotes in an hour', 'Interns arriving fluent in AI', 'Finance built its own forecasting tool', 'Clients sending AI-written briefs'];
  switch (scr) {
    case 'phone-join': type(inputs()[0], opts.name || ('Pax' + k)); go(); break;
    case 'phone-team-pick': { const n = qa('.num'); const b = n[(opts.team != null ? opts.team : k) % n.length]; if (b) b.click(); break; }
    case 'phone-tn': if (T && t !== opts.late && inputs().length) { type(inputs()[0], ['Oat milk lattes', 'Video doorbells', 'Rideshare', 'Air fryers'][t % 4]); go(); } break;
    case 'phone-pond': { const w = qa('.wheel'); if (w.length) { w[0].children[(8 + k) % 12].click(); w[1].children[(k * 5) % 28].click(); go(); } break; }
    case 'phone-spot': if (T && areas().length) { type(areas()[0], SIG[t % SIG.length]); go(); } break;
    case 'phone-dial': if (T && areas().length) { type(areas()[0], 'What opens up, from team ' + t); go(); } break;
    case 'phone-plac': if (T && areas().length > 1) { type(areas()[0], 'The weekly status meeting, notes from team ' + t); if (t !== 2) type(areas()[1], 'The Status Meeting ' + t + '\\n\\nFor decades teams met weekly to read a page aloud.'); go(); } break;
    case 'phone-sign': if (T && areas().length) { type(areas()[0], 'The first Friday nobody asked, team ' + t); go(); } break;
    case 'phone-mind': { for (let i = 0; i < 8; i++) { const b = q('[data-act="' + ((i + k) % 3 === 0 ? 'fine' : 'mind') + '"]'); if (!b) break; b.click(); await sleep(Math.max(60, 340 * W)); } break; }
    case 'phone-piles': if (T && inputs().length > 2) { type(inputs()[0], 'The call when something goes wrong ' + t); type(inputs()[1], 'Reading the contract ourselves ' + t); type(inputs()[2], 'Friday demos ' + t); go(); } break;
    case 'phone-why': if (T && inputs().length) { type(inputs()[0], 'The weekly status deck ' + t); type(inputs()[1], 'leaders see the same picture'); const b = q('[data-act="' + (t === 2 ? 'keep' : 'snip') + '"]'); if (b) b.click(); } break;
    case 'phone-rel': { const b = q('[data-act="release"]'); if (b) b.click(); break; }
    case 'phone-peak': if (T) { const m = q('[data-act="moment-' + (t % 5) + '"]'); if (m) { m.click(); type(areas()[0], 'A real project is waiting ' + t); go(); } } break;
    case 'phone-ped': { const d = q('.track'); if (d) { for (let i = 0; i < k; i++) key(d, k % 2 ? 'ArrowRight' : 'ArrowLeft'); go(); } break; }
    case 'phone-bet': if (T) { if (!areas().length) { const p = picks(); if (p.length) p[t % p.length].click(); } if (areas().length > 2) { type(areas()[0], 'team ' + t + ' wins with a first-day project.'); type(areas()[1], 'managers have one ready'); type(areas()[2], 'try it with five hires'); go(); } } break;
    case 'phone-hunt': if (T && areas().length) { type(areas()[0], 'whether anyone checks it, says team ' + t); go(); } break;
    case 'phone-crew': if (T && inputs().length > 1) { type(inputs()[0], 'Someone from support'); key(inputs()[0], 'Enter'); type(inputs()[0], 'A new hire'); type(inputs()[1], 'The team lead'); go(); } break;
    case 'phone-stake': if (T) { const p = picks(); if (p.length) { for (let i = 0; i < 3; i++) p[i % p.length].click(); go(); } } break;
    case 'phone-pick': { const p = picks(); if (p.length) { p[k % p.length].click(); go(); } break; }
  }
  return scr;
};`;
const drive = (d, k, o) => d.window.__drive(k, Object.assign({ wait: 0.04 }, o || {}));

/* ================= 1. the room's arithmetic, checked directly ================= */
{
  const d = load(HOSTED), w = d.window;
  const S = { pub: { cfg: { name: 'X', form: 'mix', size: 2, sponsor: 'Dana' }, tf: { n: 3, at: 1, mix: 1 }, sp: { t2: 2 }, back: { 1: 1 }, star: { spot: { t1: 1 } } },
    r: { a1: { n: 'Ann', t: 0, ts: 1 }, a2: { n: 'Al', t: 0, ts: 2 }, b1: { n: 'Ben', t: 1, ts: 3 }, b2: { n: 'Bea', t: 1, ts: 4 }, c1: { n: 'Cy', t: 2, ts: 5 }, z1: { n: 'Zed', t: -1, ts: 6 }, bad: { n: '', t: 0, ts: 7 }, far: { n: 'Far', t: 9, ts: 8 } },
    a: {
      tn: { a1: { v: 'Old name', ts: 10 }, a2: { v: 'Rideshare', ts: 20 }, b1: { v: 'Podcasts', ts: 11 } },
      pond: { a1: { d: 300 }, a2: { d: 340 }, b1: { d: 358 }, b2: { d: 362 }, c1: { d: 200 }, z1: { d: 359 } },
      spot: { a1: { v: 'signal A old', ts: 5 }, a2: { v: 'signal A', ts: 9 }, b1: { v: 'signal B', ts: 7 } },
      dial: { a1: { v: 'dial zero', ts: 1 }, c1: { v: '=SUM(A1)', ts: 2 } },
      plac: { a1: { r: 'rough notes', f: '## The Status Meeting\n\nFor decades teams met.', ts: 3 }, b1: { r: 'only rough', f: '', ts: 4 } },
      sign: { a2: { v: 'first sign A', ts: 5 }, c1: { v: 'a sign with no placard', ts: 6 } },
      mind: { a1: { m: [1, 1, 1, 1, 0, 0, 0, 0] }, b1: { m: [1, 0, 1, 0, 1, 0, 1, 0] } },
      piles: { a1: { p: ['call', '', 'demos'], ts: 1 }, b1: { p: ['note', 'contract', 'mentoring'], ts: 2 } },
      why: { a1: { v: 'status deck', c: ['leaders see'], s: 1, ts: 1 }, b1: { v: 'peer review', c: ['bugs', 'trust'], s: 0, ts: 2 }, c1: { v: 'board pack', c: [], s: 1, ts: 3 } },
      peak: { a1: { m: 0, v: 'a project', ts: 1 }, b2: { m: 3, v: 'a note', ts: 2 } },
      bet: { a1: { b: 'older bet', m: 'm0', t: 't0', ts: 1 }, a2: { b: 'newer bet.', m: 'the monkey', t: 'a test', src: 'signal A', ts: 2 }, b1: { b: 'bet B', m: 'monkey B', t: '', ts: 3 } },
      hunt: { b1: { v: 'a better monkey', ts: 5 }, a1: { v: 'another monkey', ts: 6 } },
      take: { a1: { y: 1, ts: 7 }, b1: { y: 0, ts: 8 } },
      crew: { a1: { c: ['Sam', 'Lee', '', 'x', 'y'], k: 'Pat', d: 30, ts: 1000 } },
      stake: { a1: { s: { 1: 2, 0: 5 }, ts: 1 }, b1: { s: { 0: 9 }, ts: 2 }, c1: { s: { 0: 1, 1: 1 }, ts: 3 } },
      ped: { a1: { v: 10 }, a2: { v: 50 }, b1: { v: 90 }, b2: { v: 100 } },
      pick: { a1: { id: 'wt0', v: 'signal A' } }
    } };
  const R = w.digest(S);
  check('the room counts people, drops a blank name, and keeps anyone with no team, or a team that does not exist, off every team', R.n === 7 && R.N === 3 && R.loose.join() === 'z1,far' && R.teams.map(t => t.m.length).join() === '2,2,1', [R.n, R.loose, R.teams.map(t => t.m.length)]);
  check('a team takes its latest name, from whoever on it typed last', R.teams[0].name === 'Rideshare' && R.teams[1].name === 'Podcasts' && R.teams[2].name === 'Team 3' && !R.teams[2].named);
  check('a team\'s guess is the average of its people, and the closest team wins', R.avg.pond.join() === '320,360,200' && R.win.pond.t === 1 && R.win.pond.n === 6, [R.avg, R.win]);
  check('a team\'s answer is the latest one any of its people sent', R.items.spot.find(x => x.t === 0).v === 'signal A' && R.items.spot.find(x => x.t === 0).who === 'Al' && R.bets[0].b === 'newer bet.' && R.bets[0].by === 'Al');
  check('what the facilitator put up for everyone leads its list', R.items.spot[0].t === 1 && R.items.spot[0].star && R.lists.Watch[0].v === 'signal B');
  check('each team turns one of the four dials, by its number', R.items.dial.map(x => x.t + ':' + x.k).sort().join() === '0:0,2:2');
  check('a pasted placard splits into a headline and a body, and marks an AI tool adds are dropped; rough notes alone still hang', R.items.plac[0].h === 'The Status Meeting' && R.items.plac[0].b === 'For decades teams met.' && R.items.plac[0].done && R.items.plac[1].h === '' && R.items.plac[1].b === 'only rough' && !R.items.plac[1].done, R.items.plac);
  check('the Watch list is what each team spotted, then each museum piece with its first sign, then any sign with no placard', R.lists.Watch.length === 5 && R.lists.Watch.some(e => e.v === 'The Status Meeting' && e.note === 'first sign: first sign A') && R.lists.Watch.some(e => e.v === 'only rough' && e.note === 'museum piece') && R.lists.Watch.some(e => e.v === 'a sign with no placard' && e.note === 'a first sign'), R.lists.Watch);
  check('the Keep list carries each thing with its reason', R.lists.Keep.length === 5 && R.lists.Keep[0].note === 'people would miss it' && R.lists.Keep.some(e => e.v === 'demos' && e.note === 'we love it'));
  check('only what a team could stop reaches the Cut list, with the sponsor\'s answer', R.lists.Cut.length === 2 && R.lists.Cut.find(e => e.v === 'board pack').note === 'Not yet' && R.items.why.length === 3, R.lists.Cut);
  check('a taken monkey replaces the team\'s own and names who found it', R.bets[0].m === 'a better monkey' && R.bets[0].from === 'Podcasts' && R.takes.join() === '1,2,0' && R.bets[2] === null && R.huntTo(2) === 0 && R.huntTo(0) === 1, [R.bets[0], R.takes]);
  check('a team stakes at most three lights, and never on its own bet', R.bets[0].stake === 4 && R.bets[1].stake === 3, [R.bets[0].stake, R.bets[1].stake]);
  check('the first bets lead with the one the sponsor backs, each with its crew and closing date', R.lists.Bets.length === 2 && R.lists.Bets[0].bet.t === 1 && R.bets[0].crew.join() === 'Sam,Lee' && R.bets[0].checker === 'Pat' && /^[A-Z][a-z]+ \d+$/.test(R.bets[0].closes), [R.lists.Bets.map(b => b.bet.t), R.bets[0].crew, R.bets[0].closes]);
  /* lights. One light is one light: no part pays more than another. */
  const sc = R.sc.map(x => x.join());
  check('the opener: one light to the team with the closest guess', sc[0] === '0,1,0', sc[0]);
  check('Spot it: one light to each team that sent what it spotted', sc[1] === '1,1,0', sc[1]);
  check('Stretch it: one light for a placard and one for a first sign, and none for the dial', sc[2] === '2,1,1', sc[2]);
  check('Keep it, Cut it and Create it: one light to each team that finished', sc[3] === '1,1,0' && sc[4] === '1,1,1' && sc[5] === '1,1,0', [sc[3], sc[4], sc[5]]);
  check('Bet it: a bet, a crew, a monkey another team took, each light staked, and three for the sponsor\'s backing', sc[6] === '6,8,0', sc[6]);
  check('the standing adds every part, and a scoreboard counts only the parts so far', R.total.join() === '12,14,2' && R.standing().map(x => x.t).join() === '1,0,2' && R.upTo(1).join() === '3,3,1' && R.upTo(-1).join() === '0,1,0', [R.total, R.upTo(1)]);
  check('names beside a picked item', R.picks.wt0.join() === 'Ann');
  check('the split and the private check are shares of everyone who answered', R.mind.pct.join() === '100,50,100,50,50,0,50,0' && R.ped.pct.join() === '25,25,50', [R.mind.pct, R.ped.pct]);
  const fin = w.finalList(R);
  check('the finished list carries each entry\'s team and who will move it first', fin.lists.Watch.find(e => e[0] === 'wt0')[4] === 'Ann' && fin.lists.Watch.find(e => e[0] === 'wt0')[5] === 0 && fin.bets[0][1] === 'Podcasts' && fin.bets[0][8] === 1 && fin.bets[0][9] === 3 && fin.bets[0][11] === 1, fin.bets[0]);
  const csv = w.csvOf(R);
  check('the data file has a row for every field of every answer, quoted where it needs it', csv.split('\n')[0] === 'activity,team,name,field,answer' && csv.includes('bet,Rideshare,Al,b,newer bet.') && csv.includes('"[""call"","""",""demos""]"') && csv.includes('pond,,Zed,d,359'), csv.slice(0, 300));
  check('a typed answer that starts like a spreadsheet formula is made plain text in the data file', csv.includes("dial,Team 3,Cy,v,'=SUM(A1)") && !/,=SUM/.test(csv));
  const rep = w.reportHtml(R);
  check('the report escapes what people typed', w.reportHtml(w.digest({ pub: { cfg: { name: '<b>x</b>' }, tf: { n: 1, at: 1 } }, r: { z1: { n: '<i>z</i>', t: 0, ts: 1 } }, a: { spot: { z1: { v: '<script>1</script>', ts: 2 } }, plac: { z1: { r: '<img src=x>', f: '<h1>Hi</h1>\n<script>2</script>', ts: 3 } } } })).search(/<script>|<img|<i>z|<b>x|<h1>Hi/) === -1);
  check('the report lists the Ready List, every bet, what each team made, each team\'s guesses and who is on no team', rep.includes('Our Ready List') && rep.includes('We bet that newer bet.') && rep.includes('Found by Podcasts') && rep.includes('From the Ready List: signal A') && rep.includes('The Status Meeting') && rep.includes('The first sign: first sign A') && rep.includes('Dana says: Not yet') && rep.includes('The team says it earns its place') && rep.includes('Backed by Dana') && rep.includes('Not on a team: Zed, Far') && rep.includes('the closest') && rep.includes('7 people in 3 teams'), rep.length);
  check('whatever a phone needs from the facilitator\'s page travels in pieces a phone can put back together', (() => { const big = { a: 'plac', v: Array.from({ length: 25 }, (x, i) => [i, { r: 'rough notes that run on for a while, number ' + i + ' "quoted"', f: 'A Headline\n\n' + 'body '.repeat(60) }, 'Name' + i]) }; const rows = w.blobRows('xt', big, 7); const n = Object.keys(rows).length; let s = ''; for (let i = 0; i < n; i++) s += rows['xt/' + i].s; return n > 3 && rows['xt/0'].of === n && rows['xt/0'].at === 7 && Object.values(rows).every(r => JSON.stringify(r).length <= 4000) && JSON.stringify(JSON.parse(s)) === JSON.stringify(big); })());
  check('every cue names a slide in the deck, and every activity and reveal has a phone screen', w.DECK.every(x => !x.cue || !x.cue.a || x.cue.a === 'join' || typeof w.ACT[x.cue.a] === 'function') && w.DECK.every(x => !x.cue || !x.cue.rv || typeof w.RV[x.cue.rv] === 'function'));
  check('every activity says who is working: on your own, or with your team', w.DECK.every(x => { const c = x.cue || {}; if (!c.a || c.a === 'join' || c.a === 'team') return true; const band = /class="band act" data-who="(solo|team)"/.exec(x.h); return !!band && (c.who === 'solo') === (band[1] === 'solo') && (c.who === 'each' || !!w.TEAM_ACTS[c.a] === (c.who === 'team')); }), w.DECK.filter(x => (x.cue || {}).a && !/class="band act"/.test(x.h)).map(x => x.id));
  check('no activity is left for pairs, a vote or a borrowed answer', !/\b(your neighbou?r|your partner|in pairs|pair up|votes? (are|is) in|borrow)/i.test(w.DECK.map(x => x.h).join(' ')) && !w.ACT.spotv && !w.ACT.keepb && !w.ACT.cutv && !w.ACT.peakb && !w.ACT.dinner && !w.ACT.used && typeof w.MULT === 'undefined');
  check('the deck opens with the game, the join slide and the team slide, and has a break after Keep it', w.DECK[1].id === 'game' && w.DECK[2].id === 'join' && w.DECK[3].id === 'find-team' && w.DECK[w.IX['keep-say'] + 1].id === 'break' && w.DECK.length === 78 && !w.DECK.some(x => /1750/.test(x.h + x.say.join(' '))), w.DECK.length);
}

/* ================= 2. the studio ================= */
let hostDom, code, key0, joinUrl;
{
  const d = load(HOSTED), w = d.window, doc = w.document;
  check('the studio opens on its first step, with nothing fetched', w.App.role === 'studio' && w.fbScreen() === 'setup-room' && !!q(d, '#stu-main h1'));
  const hid = sel => q(d, sel).classList.contains('hide'), on = a => q(d, '[data-act=' + a + ']').getAttribute('aria-checked') === 'true';
  check('it asks two things about teams: at random or assigned, and for random teams, one room or a video call. It starts on random, in one room', doc.querySelectorAll('#stu-main [role=radiogroup]').length === 2 && doc.querySelectorAll('#stu-main [role=radio]').length === 4 && w.Stu.cfg.form === 'mix' && on('form-random') && on('form-mix') && !on('form-pick') && !on('form-rooms') && !hid('[data-id=step-size]') && hid('[data-id=step-teams]'));
  check('a switched-off button looks switched off: the entrance motion no longer holds every part of a device screen at full strength', /@keyframes p-rise\{from\{opacity:0;transform:translateY\(14px\)\}\}/.test(html) && /\.ph \.go\[disabled\]\{opacity:\.38/.test(html));
  check('the set up card has no blurred glass behind it', !/\.studio \.ph-col\{[^}]*backdrop-filter/.test(html));
  for (let i = 0; i < 9; i++) click(w, q(d, '[data-act=size-less]'));
  check('a team has at least two people', w.Stu.cfg.size === 2);
  for (let i = 0; i < 9; i++) click(w, q(d, '[data-act=size-more]'));
  check('and at most eight', w.Stu.cfg.size === 8 && q(d, '.num b').textContent === '8');
  const kept = [q(d, '#stu-main h1'), q(d, '#stu-main input'), q(d, '[data-act=form-mix]'), q(d, '[data-id=step-size]')];
  click(w, q(d, '[data-act=form-pick]'));
  check('assigned teams: it asks how many teams, and never how many people on each', w.Stu.cfg.form === 'pick' && on('form-pick') && !on('form-random') && !hid('[data-id=step-teams]') && hid('[data-id=step-size]') && hid('[aria-label="Where everyone is"]') && /Latecomers tap their team’s number too/.test(q(d, '#stu-main').textContent));
  check('a choice redraws nothing: every part of the card is the same element as before, so nothing flashes', kept.every((el, i) => el === [q(d, '#stu-main h1'), q(d, '#stu-main input'), q(d, '[data-act=form-mix]'), q(d, '[data-id=step-size]')][i] && el.isConnected));
  for (let i = 0; i < 30; i++) click(w, q(d, '[data-act=teams-more]'));
  check('teams stop at twenty', w.Stu.cfg.teams === 20 && w.MAXT === 20 && q(d, '[data-id=step-teams] .num b').textContent === '20');
  click(w, q(d, '[data-act=form-random]'));
  check('back to random remembers where everyone is', w.Stu.cfg.form === 'mix' && on('form-random') && on('form-mix') && !hid('[data-id=step-size]') && hid('[data-id=step-teams]'));
  click(w, q(d, '[data-act=form-rooms]'));
  check('random on a video call: it asks how many people in each room', w.Stu.cfg.form === 'rooms' && on('form-rooms') && !on('form-mix') && !hid('[data-id=step-size]') && hid('[data-id=step-teams]'));
  click(w, q(d, '[data-act=form-pick]')); click(w, q(d, '[data-act=form-random]'));
  check('and a trip through assigned comes back to the video call', w.Stu.cfg.form === 'rooms' && on('form-rooms'));
  click(w, q(d, '[data-act=form-mix]'));
  for (let i = 0; i < 5; i++) click(w, q(d, '[data-act=size-less]'));
  type(w, q(d, '#stu-main input'), 'Leadership offsite');
  click(w, q(d, '[data-act=next]'));
  check('the second step asks about the sponsor, and says where their answers show up', w.fbScreen() === 'setup-sponsor' && /stamped there, shown on that team’s devices and saved in the report/.test(q(d, '#stu-main').textContent));
  const ins = doc.querySelectorAll('#stu-main input'); type(w, ins[0], 'Dana'); type(w, ins[1], 'The list goes to the leadership team on Friday.');
  click(w, q(d, '[data-act=next]'));
  check('the review step shows each choice', w.fbScreen() === 'setup-review' && q(d, '.rev').textContent.includes('Leadership offsite') && q(d, '.rev').textContent.includes('Dana') && q(d, '.rev').textContent.includes('At random in one room, about 3 on each team'), q(d, '.rev').textContent);
  click(w, q(d, '[data-act=edit-teams]'));
  check('a review row jumps back to its step', w.fbScreen() === 'setup-room'); w.Stu.step = 2; w.studioDraw();
  const link = w.setupLink();
  const d2 = load(link);
  check('a setup link reopens the same setup on the review step', d2.window.Stu.step === 2 && JSON.stringify(d2.window.Stu.cfg) === JSON.stringify(w.Stu.cfg), d2.window.Stu.cfg);
  check('a setup link with nonsense in it falls back to safe choices', (() => { const c = w.cleanCfg({ form: 'x', size: 99, teams: -4, name: 5 }); return c.form === 'mix' && c.size === 8 && c.teams === 2 && c.name === '5'; })());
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
  check('the session\'s setup and first cue are on the worker, and no teams exist yet', row(code, 'pub/cfg').name === 'Leadership offsite' && row(code, 'pub/cfg').form === 'mix' && row(code, 'pub/cfg').size === 3 && row(code, 'pub/cue').i === 0 && !row(code, 'pub/tf'));
  const noKey = await call('GET', '/api/state?tool=reimagine&code=' + code), wrong = await call('GET', '/api/state?tool=reimagine&code=' + code, null, 'WRONGwrongWRONGwrong1234'), noKeySet = await call('POST', '/api/set', { tool: 'reimagine', code, path: 'a/spot/zzzzzzzz', value: { v: 'x' } });
  check('the session is closed: no key, no read and no write', noKey.status === 401 && wrong.status === 401 && noKeySet.status === 401, [noKey.status, wrong.status, noKeySet.status]);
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
  check('the second slide says how the game works, before anyone joins', H.DECK[H.Host.i].id === 'game' && /The brightest team wins/.test(H.Host.el.textContent));
  H.next(); await sleep(40);
  check('the third slide is the join slide', H.DECK[H.Host.i].id === 'join');
  await until(() => q(hostDom, '.stg .qr svg'), 1500);
  check('the join QR decodes to the join link', qrOf(q(hostDom, '.stg .qr')) === joinUrl, qrOf(q(hostDom, '.stg .qr')));
  key(H, 'j');
  check('J opens Join info with the link and a QR', q(hostDom, '#joinovl').classList.contains('on') && q(hostDom, '#joinovl .lnk').value === joinUrl && qrOf(q(hostDom, '#joinovl .qrbig')) === joinUrl && H.fbScreen() === 'join-info');
  key(H, 'Escape');
  check('Escape closes it', !q(hostDom, '#joinovl').classList.contains('on'));
  for (let k = 0; k < 7; k++) {
    const d = load(joinUrl); await until(() => d.window.Pax.started, 3000); fast(d); d.window.eval(DRIVER); phones.push(d);
  }
  check('a phone opens on the join screen and asks for a first name, and nothing else', phones[0].window.Pax.scr === 'phone-join' && txt(phones[0]).includes('Leadership offsite') && phones[0].window.document.querySelectorAll('#p-main input').length === 1 && !q(phones[0], '#p-main [data-act^="team-"]'));
  check('nobody is in until they give a name', q(phones[0], '#p-main .go').disabled && !rowsWith(code, 'r/') && !rowsWith(code, 'a/'), rowsOf(code));
  for (let k = 0; k < 7; k++) await drive(phones[k], k, { name: NAMES[k] });
  await until(() => H.Host.R && H.Host.R.n === 7, 3000);
  check('everyone who joins is in, and on no team yet', H.Host.R.n === 7 && H.Host.R.loose.length === 7 && H.Host.R.N === 0 && row(code, 'r/' + phones[0].window.Pax.me).t === -1);
  check('each arrival is a light with a name on the join slide', H.document.querySelectorAll('.stg .rise[data-k=join] em').length === 7 && q(hostDom, '.stg .qrnote').textContent === '7 people are in');
  { const sec = H.document.createElement('section'), names = Array.from({ length: 60 }, (x, i) => i % 3 ? 'Maximiliano-Jose' : 'Al'), box = [140, 486, 1030, 790];
    H.lanterns(sec, 'tst', 20, names, box, H.SKY); H.lanterns(sec, 'tst', 60, names, box, H.SKY);
    const L = Array.from(sec.querySelectorAll('.rise')).map(e => ({ x: parseFloat(e.style.left), y: parseFloat(e.style.top), w: +e.getAttribute('data-w') || 0, nm: e.querySelector('em') ? e.querySelector('em').textContent : '' }));
    const named = L.filter(o => o.nm), rowsOf = {}; named.forEach(o => { const r = Math.floor((o.y - box[1]) / 54); (rowsOf[r] = rowsOf[r] || []).push(o); });
    const clear = Object.values(rowsOf).every(r => r.sort((p, q) => p.x - q.x).every((o, i) => o.x + 30 + o.nm.length * 15.5 <= (r[i + 1] ? r[i + 1].x : box[2] + 40)));
    const loose = L.filter(o => !o.nm), inBox = o => o.x >= box[0] - 30 && o.x <= box[2] && o.y >= box[1] - 20 && o.y <= box[3];
    check('names on the join slide are set out by how wide each one is, so a long name never runs into the next, and arrivals after the rows are full are lights with no name, away from the names', L.length === 60 && named.length >= 12 && named.length < 60 && clear && Object.keys(rowsOf).length === 5 && loose.length === 60 - named.length && loose.every(o => !inBox(o)) && named.map(o => o.nm).join() === names.slice(0, named.length).join(), [named.length, clear, loose.filter(inBox).length]); }
  check('a phone\'s address now carries who it is', /&me=[a-z0-9]{8}$/.test(phones[0].window.location.hash) && phones[0].window.Pax.scr === 'phone-in');
  check('the bar counts who has joined', q(hostDom, '#b-chip').textContent === '7 joined');
  check('the lights and the Ready List stay off a phone\'s foot until there is a team', q(phones[0], '#p-lights').classList.contains('hide') && txt(phones[0], '#p-who') === 'Priya');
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
let spotT = -1, backT = -1, tookT = -1;
const AT = {
  'find-team:0': () => {
    check('before teams are made, the slide says how many are in and what happens next', nextLabel() === 'Mix the teams' && /7 people are in\. In a moment the lights mix into teams of about 3\./.test(H.Host.el.textContent), [nextLabel(), s1('.ask').textContent]);
    check('and every phone says a team is coming', phones.every(p => p.window.Pax.scr === 'phone-team-wait' && /Your team is coming/.test(txt(p))));
  },
  'find-team:1': async () => {
    await until(() => phones.every(p => p.window.Pax.team >= 0 && p.window.Pax.scr === 'phone-team'), 3000);
    const tf = pub('tf'), R = H.Host.R;
    check('one press mixes everyone into teams of about the size chosen in setup', tf && tf.n === 3 && tf.mix === 1 && R.N === 3 && R.loose.length === 0 && R.teams.map(t => t.m.length).sort().join() === '2,2,3', [tf, R.teams.map(t => t.m.length)]);
    check('every phone shows its team and who else is on it', phones.every((p, k) => { const t = p.window.Pax.team, others = phones.filter((o, j) => j !== k && o.window.Pax.team === t).map(o => o.window.Pax.name); return p.window.Pax.scr === 'phone-team' && txt(p).includes('You’re on Team ' + (t + 1) + '.') && others.every(n => txt(p).includes(n)) && row(code, 'r/' + p.window.Pax.me).t === t; }), phones.map(p => txt(p).slice(0, 60)));
    check('teams the facilitator mixed are not for a phone to change', phones.every(p => !q(p, '#p-main [data-act=change]')) && /Find them and sit together/.test(txt(phones[0])));
    check('the slide shows every team with its people', sAll('.tcell').length === 3 && sAll('.tcell').every((c, t) => R.teams[t].m.every(pid => c.textContent.includes(R.pax[pid].n))) && /Find your team/.test(s1('h2').textContent), sAll('.tcell').map(c => c.textContent));
    check('a phone\'s foot now names its team and shows its lights', txt(phones[3], '#p-who') === 'Tomás · Team ' + (phones[3].window.Pax.team + 1) && !q(phones[3], '#p-lights').classList.contains('hide'));
  },
  'teams:0': async () => {
    const R = H.Host.R, m = mate(0), t0 = ph(0);
    check('one device on a team names it, and the name is the team\'s; a team that types nothing has no name yet', R.teams[0].named && R.teams[1].named && !R.teams[2].named && counts.tn === 2 && sAll('.tcell b').map(b => b.textContent).join() === R.teams.map(t => t.name).join() && R.teams[2].name === 'Team 3' && nextLabel() === 'Name the late teams', R.teams.map(t => t.name));
    await until(() => /Your team is /.test(txt(m)), 2500);
    check('a teammate\'s phone shows the name the team sent, with a way to change it', txt(m).includes('Your team is ' + R.teams[0].name + '.') && !!q(m, '#p-main [data-act=change]') && !q(m, '#p-main input'), txt(m));
    click(m.window, q(m, '#p-main [data-act=change]')); type(m.window, q(m, '#p-main input'), 'Contactless'); click(m.window, q(m, '#p-main .go'));
    await until(() => H.Host.R.teams[0].name === 'Contactless' && /Your team is Contactless/.test(txt(t0)), 3000);
    check('anyone on a team can change its answer, and every phone on the team follows', H.Host.R.teams[0].name === 'Contactless' && /Your team is Contactless/.test(txt(t0)) && /Your team is Contactless/.test(txt(m)) && H.Host.R.count('tn') === 2, [H.Host.R.teams[0].name, txt(t0)]);
    check('the strip under the top bar says who is working, with the team\'s name', txt(t0, '#p-mode-a') === 'With your team' && /\bw-team\b/.test(pcls(t0)) && shown(q(t0, '#p-mode')));
  },
  'teams:1': async () => {
    const R = H.Host.R, late = pub('late') || {}, nm = R.teams[2].name;
    check('closing the naming gives a team with no name a late one, from the list, and leaves the others alone', R.teams.every(t => t.named) && R.teams[2].late && !R.teams[0].late && H.LATE.includes(nm) && late[2] === nm && Object.keys(late).length === 1 && R.teams[0].name === 'Contactless', [R.teams.map(t => t.name), late]);
    check('the late name is on the slide with the others', sAll('.tcell.late').length === 1 && sAll('.tcell.late b')[0].textContent === nm && nextLabel() === 'Next');
    await until(() => onTeam(2).every(p => /Time’s up/.test(txt(p))), 2500);
    check('the late team\'s devices say so, gently, and carry the name from then on', onTeam(2).every(p => p.window.Pax.scr === 'phone-tn-after' && txt(p).includes('Your team didn’t land on a name, so you’re now ' + nm + '.') && txt(p, '#p-who').includes(nm)) && onTeam(0).every(p => /Your team is Contactless\./.test(txt(p)) && !/Time’s up/.test(txt(p))), onTeam(2).map(p => txt(p)));
    check('every late name fits a team name, and there is one for each of twenty teams', H.LATE.length >= 20 && new Set(H.LATE.map(x => x.toLowerCase())).size === H.LATE.length && H.LATE.every(x => x.length <= H.LIM.name && x === H.clip(x, H.LIM.name)) && !H.LATE.some(x => /quit/i.test(x)));
  },
  'promise:0': () => check('the promise slide shows an empty Ready List with numbered slots and no sample lines, and lights up the Ready List button on every device', !s1('.board.ready.eg .slot .eg') && sAll('.board.ready.eg .slot').length === 12 && sAll('.betrow .slot').length === 3 && sAll('.slot').every(x => !x.textContent) && /\.slot:not\(\.in\):not\(\.f\)::before\{content:counter\(slot\)/.test(html) && sAll('.board .slot.in').length === 0 && phones.every(p => p.window.Pax.scr === 'phone-rv-promise' && q(p, '#p-list').classList.contains('lit'))),
  'pond-ask:0': () => {
    const p = phones[0];
    check('a guess is made alone: the slide and the phone both say so', s1('.band.act').getAttribute('data-who') === 'solo' && s1('.band .who').textContent === 'On your own.' && nextLabel() === 'Show the answers');
    check('everyone\'s guess is in, counted by person', counts.pond === 7 && s1('.lv-in').textContent === '7 of 7 in' && /^Locked in: [A-Z][a-z]+ \d+\.$/.test(q(p, '#p-main h1').textContent) && /Your team’s guess is the average/.test(txt(p)), [s1('.lv-in').textContent, txt(p)]);
    check('the date was picked on two wheels, a month and a day', row(code, 'a/pond/' + p.window.Pax.me).d === 244 && row(code, 'a/pond/' + phones[3].window.Pax.me).d === 350, [row(code, 'a/pond/' + p.window.Pax.me), row(code, 'a/pond/' + phones[3].window.Pax.me)]);
  },
  'pond-ask:1': () => {
    check('before the answer, every guess lands on the slide as a lily pad along the year', sAll('.guess.pads .gs-dot').length === 7 && sAll('.guess .gs-tick').length === 12 && s1('.gs-n').textContent === '7 guesses' && !shown(s1('.band')), sAll('.guess .gs-dot').length);
    check('and each phone says to look up, with its own guess', phones.every(p => p.window.Pax.scr === 'phone-pond-after' && /Every guess is on the big screen/.test(txt(p)) && /You said /.test(txt(p))));
  },
  'pond-reveal:0': async () => {
    H.next(); await sleep(30); const w = H.Host.R.win.pond.t; await until(() => phones.every(p => p.window.Pax.scr === 'phone-rv-pond' && /closest/.test(txt(p))), 3000);
    check('the pond reveal names the closest team', s1('.won-t').textContent === tname(w) && s1('.won').classList.contains('visible'), s1('.won-t').textContent);
    check('a phone shows the answer, its own guess, its team\'s average and who was closest', phones.every(p => /December 25/.test(txt(p)) && /You said /.test(txt(p)) && /Your team’s average: /.test(txt(p)) && (p.window.Pax.team === w ? /Your team was closest\. One light for /.test(txt(p)) : txt(p).includes(tname(w) + ' was closest.'))), txt(phones[0]));
    await until(() => txt(ph(w), '#p-ln') === '1', 2500);
    check('the closest team has its first light, on every one of its phones', onTeam(w).every(p => txt(p, '#p-ln') === '1') && phones.filter(p => p.window.Pax.team !== w).every(p => txt(p, '#p-ln') === '0'));
  },
  'stretch-play:0': () => check('a talk with no devices: every device goes dark and still and says so', phones.every(p => p.window.Pax.scr === 'phone-talk' && /\bw-talk\b/.test(pcls(p)) && /\bnight\b/.test(pcls(p)) && txt(p, '#p-mode-a') === 'With your team. Devices down.' && !q(p, '#p-main input, #p-main textarea, #p-main .go')) && s1('.band .who').textContent === 'With your team. No devices.'),
  'spot-hunt:0': () => {
    const p = phones[1];
    check('a team talks before any phone opens: the slide says so, and Next opens the phones', s1('.band .who').textContent === 'With your team.' && s1('.band .do').textContent === 'Talk first. Four minutes.' && nextLabel() === 'Open the devices' && H.Host.run && !s1('.band').classList.contains('open') && s1('.band .wic').getAttribute('data-k') === 'talk');
    check('while a team talks, its phones are dark, show the question and ask for nothing', phones.every(x => x.window.Pax.scr === 'phone-spot-talk' && /\bw-talk\b/.test(pcls(x)) && !q(x, '#p-main textarea, #p-main input, #p-main .go')) && /What in your business is at 1%\?/.test(txt(p)) && /^(4:00|3:5\d)$/.test(txt(p, '#p-time')), [txt(p), txt(p, '#p-time')]);
  },
  'spot-hunt:1': async () => {
    const m = mate(1), t = ph(1);
    check('when the phones open, the slide\'s band changes colour and says what one phone does', s1('.band').classList.contains('open') && s1('.band .do').textContent === 'Now one device: type your team’s top one.' && nextLabel() === 'Show the answers' && s1('.band .wic').getAttribute('data-k') === 'type' && !!s1('.band .wic svg'));
    check('one answer for each team, counted by team, with a light beside the clock for each', counts.spot === 3 && s1('.lv-in').textContent === '3 of 3 teams in' && sAll('.lv-lans i').length === 3 && rowsWith(code, 'a/spot/') === 3, [s1('.lv-in').textContent, rowsWith(code, 'a/spot/')]);
    await until(() => /It’s on the horizon/.test(txt(m)), 2500);
    check('a teammate sees what the team sent and who typed it', /It’s on the horizon/.test(txt(m)) && txt(m).includes(H.Host.R.items.spot.find(x => x.t === 1).v) && txt(m).includes(t.window.Pax.name + ' typed it.') && /You typed it\./.test(txt(t)) && /\bw-team\b/.test(pcls(m)) && /\bday\b/.test(pcls(m)), txt(m));
    check('the team\'s first finished piece of work is one light', H.Host.R.sc[1].join() === '1,1,1');
  },
  'spot-hunt:2': async () => {
    const cards = sAll('.wall .wcard'), R = H.Host.R;
    check('every team\'s answer goes on the slide, under its team\'s name', cards.length === 3 && cards.every(c => R.items.spot.some(it => c.querySelector('b').textContent === it.by && c.querySelector('q').textContent === it.v)) && !shown(s1('.band')) && s1('.lv-clock').classList.contains('hide'), cards.map(c => c.textContent));
    check('phones say to look up, with their own team\'s answer', phones.every(p => p.window.Pax.scr === 'phone-spot-after' && /Every team’s answer is on the big screen/.test(txt(p)) && txt(p).includes(R.items.spot.find(x => x.t === p.window.Pax.team).v)));
    const card = cards[1], it = R.items.spot[1]; spotT = it.t;
    check('a card can be reached and opened from the keyboard', card.getAttribute('role') === 'button' && card.getAttribute('tabindex') === '0');
    card.dispatchEvent(new H.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await sleep(30);
    check('opening a card puts that one answer up large, with its team', q(hostDom, '#spot').classList.contains('on') && q(hostDom, '#spot .spot-t').textContent === it.v && q(hostDom, '#spot .spot-by').textContent === it.by && H.DECK[H.Host.i].id === 'spot-hunt');
    await until(() => (pub('spot') || {}).on === 1, 2000); await settle();
    check('that team\'s phones are told they are in the spotlight, and nobody else\'s', onTeam(spotT).every(p => shown(q(p, '#p-spot'))) && phones.filter(p => p.window.Pax.team !== spotT).every(p => !shown(q(p, '#p-spot'))) && pub('spot').t === spotT);
    key(H, 'Escape'); await until(() => (pub('spot') || {}).on === 0, 2000); await settle();
    check('Escape goes back to all the answers, and the phones are let go', !q(hostDom, '#spot').classList.contains('on') && phones.every(p => !shown(q(p, '#p-spot'))) && H.DECK[H.Host.i].id === 'spot-hunt' && H.Host.step === 2);
    check('what was put up for everyone now leads the Watch list', H.Host.R.lists.Watch[0].t === spotT && H.Host.R.lists.Watch[0].star && sAll('.wall .wcard')[0].classList.contains('star') && pub('star').spot[it.id] === 1);
  },
  'spot-board:0': async () => {
    await until(() => phones.every(p => q(p, '#p-main .ph-sheet li')), 3000);
    check('the Ready List sheet fills its Watch column, starting with what was spotlighted', sAll('.board.ready .bcol.on .slot.in').length === 3 && s1('.board.ready .bcol.on .slot.in').textContent === H.Host.R.lists.Watch[0].v && sAll('.board.ready .bcol:not(.on) .slot.in').length === 0);
    check('phones show the list so far, with a light beside their own team\'s entry', phones.every(p => p.window.Pax.scr === 'phone-rv-sheet' && /Our Ready List so far/.test(txt(p)) && p.window.document.querySelectorAll('#p-main .ph-sheet li').length === 3 && p.window.document.querySelectorAll('#p-main .ph-sheet li.mine').length === 1), txt(phones[0]).slice(0, 200));
  },
  'stretch-dials:0': () => check('each team\'s phones show which dial it has, by ten', phones.every(p => p.window.Pax.scr === 'phone-dial-talk' && txt(p).includes('×10') && txt(p).includes(H.DIALS[p.window.Pax.team % 4][0] + ': ' + H.DIALS[p.window.Pax.team % 4][1]) && txt(p).includes(H.DIAL_WORK))),
  'stretch-dials:2': () => check('the answers sit under the four dials, each team under its own', sAll('.wall.grouped .wcol').length === 4 && sAll('.wall .wcard').length === 3 && [0, 1, 2].every(t => sAll('.wall .wcol')[t].querySelector('.wcard b').textContent === tname(t)) && sAll('.wall .wcol')[3].querySelectorAll('.wcard').length === 0 && H.Host.R.sc[2].join() === '0,0,0', H.Host.R.sc[2]),
  'stretch-used:1': async () => {
    const m = mate(0), r = ph(2);
    await until(() => q(m, '#p-main .placard h3'), 2500);
    check('the team\'s placard hangs on every phone of the team: a headline, then the label', /It’s in the museum/.test(txt(m)) && q(m, '#p-main .placard h3').textContent === 'The Status Meeting 0' && /For decades teams met weekly/.test(q(m, '#p-main .placard p').textContent), txt(m));
    check('a team with no AI tool to hand can hang its notes as they are, and add the placard later', /Your notes are in the museum/.test(txt(r)) && q(r, '#p-main [data-act=change]').textContent === 'Add the placard' && H.Host.R.items.plac.find(x => x.t === 2).done === false && H.Host.R.sc[2].join() === '1,1,1');
    click(r.window, q(r, '#p-main [data-act=change]'));
    const ta = r.window.document.querySelectorAll('#p-main textarea'), cp = q(r, '#p-main [data-act=copy-ai]');
    check('changing it brings back what the team typed', ta[0].value === 'The weekly status meeting, notes from team 2' && ta[1].value === '' && !cp.disabled && q(r, '#p-main .go').textContent === 'Hang our notes as they are');
    click(r.window, cp);
    check('Copy for AI makes a ready request from the team\'s notes: a short headline, a gap, a short label', /Copied\. Paste it into your AI tool/.test(txt(r)) && (() => { const s = r.window.placPrompt('our notes'); return /museum placard/.test(s) && s.includes('“our notes”') && /six words or fewer/.test(s) && /blank line/.test(s) && /40 words or fewer/.test(s) && !/[—–]/.test(s); })());
  },
  'stretch-board:1': async () => {
    const m = mate(0);
    await until(() => /On the Watch list/.test(txt(m)) && q(m, '#p-main .placard'), 2500);
    check('the first sign is for the team\'s own museum piece, which the phone shows', /On the Watch list/.test(txt(m)) && q(m, '#p-main .placard h3').textContent === 'The Status Meeting 0' && txt(m).includes('The first sign: The first Friday nobody asked, team 0'), txt(m));
  },
  'stretch-board:2': () => {
    const cards = sAll('.wall.museum .wcard');
    check('the museum opens: every placard with its first sign', cards.length === 3 && cards.filter(c => c.querySelector('h4')).length === 2 && cards.every(c => /^The first sign: /.test(c.querySelector('i').textContent)) && phones.every(p => p.window.Pax.scr === 'phone-sign-after' && /The museum is open on the big screen/.test(txt(p))), cards.map(c => c.textContent));
  },
  'q1-board:0': () => check('one list down: the Watch column holds the first three and says how many more', sAll('.board.ready .bcol.done .slot.in').length === 3 && s1('.board.ready .bcol.done .bmore').textContent === 'and 3 more' && H.Host.R.lists.Watch.length === 6, s1('.board.ready .bcol.done .bmore').textContent),
  'q1-scores:0': async () => {
    const st = H.Host.R.standing(1), up = H.Host.R.upTo(1); await until(() => phones.every(p => / has \d+ lights?\./.test(txt(p))), 2500);
    check('the first scoreboard shows the lights each team holds, brightest first, one lantern for each', sAll('.srow').length === 3 && s1('.srow .sname').textContent === st[0].name && s1('.srow .snum').textContent === String(st[0].n) && s1('.srow').querySelectorAll('.lan').length === st[0].n && st[0].n >= 4 && st[0].n <= 6, st);
    check('a phone shows its own team\'s lights', phones.every(p => txt(p).includes(tname(p.window.Pax.team) + ' has ' + up[p.window.Pax.team] + ' lights.')), txt(phones[0]));
    check('the leading team is asked to hold its light up, and only that team', onTeam(st[0].t).every(p => !!q(p, '#p-main [data-act=hold-up]') && /brightest team so far/.test(txt(p))) && phones.filter(p => p.window.Pax.team !== st[0].t).every(p => !q(p, '#p-main [data-act=hold-up]')));
  },
  'keep-split:0': () => { const m = H.Host.R.mind, ps = sAll('.dv-r').map(r => parseInt(r.querySelector('.dv-n.a').textContent, 10));
    check('the split slide draws everyone\'s own shares as two wings from one line, least minded first', m.n === 7 && ps.length === 8 && ps.every((v, i, a) => !i || a[i - 1] <= v) && sAll('.dv-r').every(r => { const a = parseInt(r.querySelector('.dv-n.a').textContent, 10), b = parseInt(r.querySelector('.dv-n.b').textContent, 10); return a + b === 100 && r.querySelectorAll('.dv-w.win').length === (a === b ? 0 : 1) && (a <= b || r.querySelector('.dv-w.a').classList.contains('win')); }), ps);
    check('a phone compares its own swipes with everyone\'s', phones[1].window.Pax.scr === 'phone-rv-mind' && /You minded|Fine by you/.test(txt(phones[1]))); },
  'keep-work:2': () => check('what each team would keep sits under the three reasons', sAll('.wall.grouped .wcol').length === 3 && sAll('.wall .wcol h3').map(x => x.textContent).join() === 'People would miss it,It keeps us sharp,We love it' && sAll('.wall .wcard').length === 9 && /On the Keep list|Every team’s answer/.test(txt(mate(0)))),
  'keep-board:0': () => check('the Keep column joins the sheet', sAll('.board.ready .bcol.on .slot.in').length === 3 && s1('.board.ready .bcol.on .bmore').textContent === 'and 6 more' && sAll('.board.ready .bcol.done .slot.in').length === 3),
  'break:0': () => check('the break runs a ten-minute clock, large on the slide and on every phone', H.Host.left > 590000 && /^(10:00|9:5\d)$/.test(s1('.bigclock').textContent) && phones[0].window.Pax.scr === 'phone-rv-break' && /^(10:00|9:5\d)$/.test(txt(phones[0], '#p-time')), [s1('.bigclock').textContent, txt(phones[0], '#p-time')]),
  'cut-work:1': async () => { await until(() => /It earns its place/.test(txt(mate(2) || ph(2))) && /On the Cut list/.test(txt(mate(0))), 2500);
    check('a team says whether it could stop the thing or it earns its place, and nothing typed is lost either way', /On the Cut list/.test(txt(mate(0))) && txt(mate(0)).includes('So that: leaders see the same picture') && /It earns its place/.test(txt(ph(2))) && H.Host.R.items.why.length === 3 && H.Host.R.lists.Cut.length === 2 && H.Host.R.sc[4].join() === '1,1,1'); },
  'cut-work:2': async () => {
    const cards = sAll('.wall .wcard'), R = H.Host.R, i0 = R.items.why.findIndex(x => x.t === 0), i2 = R.items.why.findIndex(x => x.t === 2);
    check('every eye-roller is on the slide, and the one that earns its place is set back', cards.length === 3 && sAll('.wall .wcard.dim').length === 1 && cards[i2].classList.contains('dim') && /It earns its place/.test(cards[i2].textContent));
    click(H, cards[i2]); await sleep(30);
    check('one that earns its place goes up large with the team\'s reasons, and nothing for the sponsor to answer', q(hostDom, '#spot').classList.contains('on') && /The team says it earns its place/.test(txt(hostDom, '#spot')) && !q(hostDom, '#spot [data-act^="sponsor-"]'));
    click(H, q(hostDom, '#spot [data-act=spot-close]')); await sleep(30);
    /* the answer just shown large has moved to the front, so team 0's card is found again by where it is now */
    click(H, sAll('.wall .wcard')[H.Host.R.items.why.findIndex(x => x.t === 0)]); await sleep(30);
    check('one a team could stop goes up large with its chain of reasons and the sponsor\'s three answers', H.Host.spot.t === 0 && /So that: leaders see the same picture/.test(txt(hostDom, '#spot')) && /Dana says/.test(txt(hostDom, '#spot')) && Array.from(H.document.querySelectorAll('#spot [data-act^="sponsor-"]')).map(b => b.textContent).join() === 'Stop it,Not yet,I’ll find out');
    click(H, q(hostDom, '#spot [data-act=sponsor-1]')); await until(() => (pub('sp') || {}).t0 === 1, 2000);
    check('a press records the sponsor\'s answer', pub('sp').t0 === 1 && q(hostDom, '#spot [data-act=sponsor-1]').getAttribute('aria-pressed') === 'true' && H.Host.R.lists.Cut.find(e => e.t === 0).note === 'Stop it');
    key(H, 'ArrowRight'); await sleep(40);
    check('Next closes what is up large before it moves on', !q(hostDom, '#spot').classList.contains('on') && H.DECK[H.Host.i].id === 'cut-work' && H.Host.step === 2 && sAll('.wall .wcard .stamp').length === 1 && s1('.wall .wcard .stamp').textContent === 'Stop it');
    await until(() => /Dana says: Stop it\./.test(txt(ph(0))), 3000);
    check('the sponsor\'s answer reaches that team\'s phones', onTeam(0).every(p => /Dana says: Stop it\./.test(txt(p))) && !/Dana says/.test(txt(ph(1))), txt(ph(0)));
  },
  'cut-board:0': () => check('the Cut column holds only what teams could stop', sAll('.board.ready .bcol.on .slot.in').length === 2 && s1('.board.ready .bcol.on .bmore').textContent === ''),
  'cut-release:0': async () => { await until(() => H.Host.R.count('rel') === 7 && phones.every(p => /Gone, with thanks/.test(txt(p))), 4000);
    check('each person lets one thing go, and each release is a light on the slide', H.Host.R.count('rel') === 7 && sAll('.rise[data-k=rel]').length === 7 && s1('.band .who').textContent === 'With your team.', [H.Host.R.count('rel'), sAll('.rise[data-k=rel]').length]);
    check('a phone lets go of its own team\'s cut, or of another team\'s when its own earned its place', txt(ph(0)).includes('The weekly status deck 0') && /The weekly status deck [01]/.test(txt(ph(2))) && !txt(ph(2)).includes('status deck 2'), txt(ph(2))); },
  'create-work:2': () => check('each peak sits under its moment', sAll('.wall.grouped .wcol').length === 5 && sAll('.wall .wcard').length === 3 && [0, 1, 2].every(t => sAll('.wall .wcol')[t % 5].textContent.includes('A real project is waiting ' + t))),
  'q2-board:0': () => check('four lists, all filled', sAll('.board.ready .bcol.done').length === 4 && sAll('.board.ready .bcol.done').every(c => c.querySelectorAll('.slot.in').length >= 2) && H.Host.R.lists.Create.length === 3 && H.Host.R.lists.Create[0].v.indexOf(H.MOMENTS[H.Host.R.items.peak[0].m] + ': ') === 0),
  'q2-scores:0': () => check('the second scoreboard adds five parts, still one light at a time', s1('.srow .snum').textContent === String(H.Host.R.standing(4)[0].n) && H.Host.R.standing(4)[0].n <= 10 && H.Host.R.sc.slice(1, 6).every(p => p.every(n => n <= 2))),
  'bet-check:1': () => check('the private check shows only everyone\'s shares, on the slide and on phones', /% the pedestal · /.test(s1('.lvlist[data-k=ped]').textContent) && phones[0].window.Pax.scr === 'phone-ped-after' && /All of us/.test(txt(phones[0]))),
  'bet-card:0': async () => { await until(() => phones.every(p => q(p, '#p-main .ph-sheet li')), 3000);
    check('to choose a bet, the team talks with its Ready List on the phone: the screen stays lit', phones.every(p => p.window.Pax.scr === 'phone-bet-talk' && /\bw-team\b/.test(pcls(p)) && !/\bw-talk\b/.test(pcls(p)) && p.window.document.querySelectorAll('#p-main .ph-sheet li').length >= 8 && !q(p, '#p-main textarea')), txt(phones[0]).slice(0, 120)); },
  'bet-card:1': async () => { const m = mate(0); await until(() => /That’s your team’s bet/.test(txt(m)), 2500);
    check('a bet starts from one item on the list and has three lines', /That’s your team’s bet/.test(txt(m)) && txt(m).includes('We bet that team 0 wins with a first-day project.') && txt(m).includes('The monkey: managers have one ready') && txt(m).includes('The test: try it with five hires') && H.Host.R.bets.every(b => b && b.src) && H.Host.R.sc[6].join() === '1,1,1', [txt(m), H.Host.R.bets.map(b => b && b.src)]); },
  'bet-hunt:0': async () => {
    const R = H.Host.R; await until(() => phones.every(p => q(p, '#p-main .list .card')), 3000);
    check('each team reads another team\'s bet and sends back one line', counts.hunt === 3 && R.hunts.length === 3 && phones.every((p, k) => { const to = R.huntTo(p.window.Pax.team); return to !== p.window.Pax.team && txt(p).includes(typist(k) || true ? tname(to) : ''); }) && /Sent to /.test(txt(ph(0))), R.hunts);
    await until(() => phones.every(p => q(p, '#p-main [data-act=take-theirs]')), 3000);
    const a = 0, b = 1, finder = R.hunts.find(x => x.to === a).t, before = R.sc[6][finder];
    check('the line a team was sent shows under its own bet, with two plain choices', /Your team’s bet/.test(txt(ph(a))) && txt(ph(a)).includes(tname(finder) + ' wonders') && !!q(ph(a), '#p-main [data-act=keep-ours]'));
    click(ph(a).window, q(ph(a), '#p-main [data-act=take-theirs]')); click(mate(b).window, q(mate(b), '#p-main [data-act=keep-ours]'));
    await until(() => H.Host.R.takes[a] === 1 && H.Host.R.takes[b] === 2, 3000); tookT = a;
    check('taking their monkey puts it on the bet and wins the team that found it a light; keeping ours changes nothing', H.Host.R.bets[a].from === tname(finder) && /whether anyone checks it, says team /.test(H.Host.R.bets[a].m) && H.Host.R.sc[6][finder] === before + 1 && H.Host.R.bets[b].from === '' && H.Host.R.bets[b].m === 'managers have one ready', [H.Host.R.bets[a], H.Host.R.sc[6]]);
    await until(() => /Their monkey is now on your bet/.test(txt(mate(a))) && /You kept your own monkey/.test(txt(ph(b))), 3000);
    check('and every phone on each team sees what its team chose', /Their monkey is now on your bet/.test(txt(mate(a))) && /You kept your own monkey/.test(txt(ph(b))), [txt(mate(a)).slice(-160), txt(ph(b)).slice(-120)]);
  },
  'bet-crew:1': async () => { const m = mate(0); await until(() => /The pop-up is staffed/.test(txt(m)), 2500);
    check('the crew, the checker and the closing date complete the bet, and a name typed and not yet added still counts', /The pop-up is staffed/.test(txt(m)) && txt(m).includes('Crew: Someone from support, A new hire') && txt(m).includes('Checker: The team lead') && /It closes on [A-Z][a-z]+ \d+\./.test(txt(m)) && H.Host.R.bets.every(b => b.crew.length === 2 && b.checker && b.closes), txt(m)); },
  'bet-board:0': async () => { await until(() => phones.every(p => /Staked\./.test(txt(p))), 3000);
    check('every bet is on the slide while teams decide where their three lights go', sAll('.wall .wcard').length === 3 && sAll('.wall .wcard i').length === 0 && /^We bet that /.test(s1('.wall .wcard q').textContent) && shown(s1('.band')) && counts.stake === 3);
    check('a team stakes together: every phone on it shows where the lights went', phones.every(p => /Staked\./.test(txt(p)) && / lights? on /.test(txt(p))) && H.Host.R.bets.reduce((n, b) => n + b.stake, 0) === 9, H.Host.R.bets.map(b => b.stake)); },
  'bet-board:1': async () => {
    const R = H.Host.R, cards = sAll('.wall .wcard');
    check('Next shows the lights each bet drew, most backed first', cards.length === 3 && cards.every(c => /^\d+ lights? from other teams$/.test(c.querySelector('i').textContent)) && cards.map(c => parseInt(c.querySelector('i').textContent, 10)).every((v, i, a) => !i || a[i - 1] >= v) && !shown(s1('.band')), cards.map(c => c.textContent));
    const target = R.lists.Bets[R.lists.Bets.length - 1].bet.t, card = sAll('.wall .wcard').find(c => c.querySelector('b').textContent === tname(target)), was = R.total[target]; backT = target;
    click(H, card); await sleep(30);
    check('a bet goes up large with its monkey, its test and its crew', /^We bet that /.test(q(hostDom, '#spot .spot-t').textContent) && /The monkey: /.test(txt(hostDom, '#spot')) && /The test: /.test(txt(hostDom, '#spot')) && /Crew: /.test(txt(hostDom, '#spot')) && q(hostDom, '#spot [data-act=back]').textContent === 'Dana backs it');
    click(H, q(hostDom, '#spot [data-act=back]')); await until(() => (pub('back') || {})[target] === 1, 2000);
    check('the sponsor backing a bet wins its team three lights and moves it to the top of the first bets', H.Host.R.total[target] === was + 3 && H.Host.R.lists.Bets[0].bet.t === target && q(hostDom, '#spot [data-act=back]').getAttribute('aria-pressed') === 'true', [was, H.Host.R.total[target]]);
    click(H, q(hostDom, '#spot [data-act=spot-close]')); await sleep(40);
    check('and the slide stamps it', sAll('.wall .wcard .stamp').length === 1 && sAll('.wall .wcard')[0].querySelector('b').textContent === tname(target) && s1('.wall .wcard .stamp').textContent === 'Backed');
    await until(() => /And the sponsor backs it/.test(txt(ph(target))), 3000);
    check('that team\'s phones hear it too', onTeam(target).every(p => p.window.Pax.scr === 'phone-stake-after' && /Other teams put \d+ lights? on your bet\. And the sponsor backs it\./.test(txt(p))) && !/sponsor backs/.test(txt(phones.find(p => p.window.Pax.team !== target))), txt(ph(target)));
  },
  'close-page:0': async () => { await until(() => phones.every(p => p.window.Pax.scr === 'phone-rv-list' && q(p, '#p-main .ph-sheet li')), 3000);
    check('the closing slide is the same sheet, full, with the first bets under it', sAll('.board.ready .bcol.done').length === 4 && sAll('.board.ready .slot.in').length >= 11 && sAll('.betrow .slot.in').length === 3 && s1('.betrow .slot.in').textContent.indexOf(tname(backT) + ': We bet that ') === 0, sAll('.betrow .slot.in').map(x => x.textContent));
    check('phones show the whole list with a way to keep it', phones.every(p => /Our Ready List/.test(txt(p)) && txt(p).includes(H.Host.R.lists.Keep[0].v) && /Backed by the sponsor/.test(txt(p)) && !!q(p, '#p-main [data-act=dl-mine]'))); },
  'close-pick:0': () => check('everyone picks, on their own, what they will move first', counts.pick === 7 && Object.values(H.Host.R.picks).reduce((n, a) => n + a.length, 0) === 7 && /Your name is beside it, Priya\./.test(txt(phones[0])) && s1('.band.act').getAttribute('data-who') === 'solo'),
  'close-drum:0': async () => { check('the drum roll hides first place and holds one click for every other team', s1('.rq').textContent === '?' && H.Host.groups.length === 2 && sAll('.rrow.fragment.visible').length === 0); H.next(); await sleep(20); check('the first click shows last place', sAll('.rrow.fragment.visible').length === 1 && s1('.rrow.fragment.visible .sname').textContent === H.Host.R.standing()[2].name && s1('.rrow.fragment.visible').querySelectorAll('.lan').length === H.Host.R.standing()[2].n); },
  'close-bright:0': async () => { const w = H.Host.R.standing()[0]; await until(() => phones.every(p => q(p, '#p-glow').classList.contains('open')), 2500); check('the brightest team is named with its lights', s1('h1').textContent === w.name && s1('.lead').textContent === w.n + ' lights' && w.n === H.Host.R.total[w.t], [s1('h1').textContent, s1('.lead').textContent]); check('every phone becomes a lantern', phones.every(p => q(p, '#p-glow').classList.contains('open'))); },
  'close-next:0': () => check('the last slides carry the lines from setup, and phones offer the download', /The list goes to the leadership team on Friday/.test(H.Host.el.textContent) && !!q(phones[2], '#p-main [data-act=dl-mine]') && !q(phones[2], '#p-glow').classList.contains('open'))
};
let steps = 0;
while (steps++ < 700) {
  const i = H.Host.i, d = H.DECK[i], c = d.cue || {}, cap = c.tk ? 1 : 0, st = H.Host.step, tag = d.id + ':' + st;
  if (!seen[tag]) {
    seen[tag] = 1;
    if (c.a || c.rv || c.talk) { const ok = await until(() => inStep(i, st), 3000); if (!ok) check('phones follow the stage to ' + tag, false, phones.map(p => p.window.Pax.cur)); }
    if (c.a && c.a !== 'join' && c.a !== 'team' && st === cap) {
      const want = c.a === 'rel' ? 1 : c.a === 'tn' ? H.Host.R.outOf(c.a) - 1 : H.Host.R.outOf(c.a); let got = false;   /* one team never names itself, so it is given a late name */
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
  if ([H.Host.i, H.Host.frag, H.Host.step].join() === before) { check('Next always moves', false, before); break; }
}
{
  const R = H.Host.R;
  check('the walk visited every slide and every step', H.DECK.slice(H.IX.join).filter(x => x.id !== 'spot-vote').every(x => seen[x.id + ':0'] && Array.from({ length: (x.cue || {}).steps || 0 }, (v, n) => seen[x.id + ':' + (n + 1)]).every(Boolean)), H.DECK.slice(H.IX.join).filter(x => !seen[x.id + ':0']).map(x => x.id));
  check('with three answers there is nothing to vote on: the deck passed over the vote, and every answer went on the Watch list', !seen['spot-vote:0'] && !H.Host.pub.vd && !R.vote.on && R.items.spot.every(it => R.lists.Watch.some(e => e.id === 'w' + it.id)));
  check('every activity on your own collected an answer from each person, and every team activity one from each team', ['pond', 'mind', 'ped', 'pick'].every(a => counts[a] === 7) && counts.tn === 2 && ['spot', 'dial', 'plac', 'sign', 'piles', 'why', 'peak', 'bet', 'hunt', 'crew', 'stake'].every(a => counts[a] === 3) && ['spot', 'dial', 'plac', 'sign', 'piles', 'why', 'peak', 'bet', 'crew', 'stake'].every(a => rowsWith(code, 'a/' + a + '/') === 3), counts);
  check('every check in the walk ran', Object.keys(AT).every(k => seen[k]), Object.keys(AT).filter(k => !seen[k]));
  check('the four lists and the bets are full at the end', R.lists.Watch.length === 6 && R.lists.Keep.length === 9 && R.lists.Cut.length === 2 && R.lists.Create.length === 3 && R.lists.Bets.length === 3, [R.lists.Watch.length, R.lists.Keep.length, R.lists.Cut.length, R.lists.Create.length, R.lists.Bets.length]);
  check('every light is a team\'s light, and the totals add up: one guess, six pieces of work, a bet and a crew each, one monkey, nine staked, three for the backing', R.total.reduce((a, b) => a + b, 0) === 1 + 6 * 3 + 2 * 3 + 1 + 9 + 3 && R.total.every(n => n >= 8), R.total);
  check('no row is longer than the worker allows, and the session stays far under its row cap', (() => { let max = 0; env.DB._rows.forEach((v, k) => { if (k.startsWith('reimagine:' + code + '|')) max = Math.max(max, v.value.length); }); return max <= 4000 && rowsOf(code) < 250; })(), rowsOf(code));
  check('phones kept in step with the stage to the last slide', phones.every(p => p.window.Pax.scr === 'phone-rv-wrap'));
  check('a phone\'s foot shows its name, its team with its number, and its team\'s lights', txt(phones[3], '#p-who') === 'Tomás · ' + R.teams[phones[3].window.Pax.team].name + ' (Team ' + (phones[3].window.Pax.team + 1) + ')' && txt(phones[3], '#p-ln') === String(R.total[phones[3].window.Pax.team]), txt(phones[3], '#p-who'));
}

/* ================= 5. what people keep ================= */
{
  const p = phones[1], w = p.window, t = w.Pax.team;
  click(w, q(p, '#p-list'));
  const sheet = txt(p, '#p-sheet'), mine = w.document.querySelectorAll('#p-sheet li.mine').length, all = w.document.querySelectorAll('#p-sheet li').length;
  check('the Ready List button opens everyone\'s list, with this team\'s entries marked and what this person will move first', q(p, '#p-drawer').classList.contains('open') && sheet.includes('Our Ready List') && sheet.includes('You’ll move first: ') && sheet.includes('We bet that') && sheet.includes('Your team’s entries have a light beside them.') && all === 6 + 9 + 2 + 3 + 3 && mine === H.Host.R.lists.Watch.filter(e => e.t === t).length + 3 + H.Host.R.lists.Cut.filter(e => e.t === t).length + 1 + 1, [all, mine]);
  click(w, q(p, '#p-sheet [data-act=dl-mine]'));
  check('a participant downloads the list as one page, with their team\'s entries in bold', /^ready-list-\d{4}-\d\d-\d\d\.html$/.test(w.clickedDownload) && w.mineHtml().includes('Marcus') && w.mineHtml().includes('noindex') && w.mineHtml().includes('<h1>Leadership offsite</h1>') && (w.mineHtml().match(/<li><b>/g) || []).length === mine, w.clickedDownload);
  click(w, q(p, '#p-sheet [data-act=close-list]'));
  click(H, q(hostDom, '#b-menu')); click(H, q(hostDom, '#menu [data-act=dl-report]'));
  check('the facilitator downloads the report', /^ready-list-leadership-offsite-\d{4}-\d\d-\d\d\.html$/.test(H.clickedDownload), H.clickedDownload);
  const rep = H.reportHtml(H.reportRoom());
  check('the report names the session, the lists with the team behind each entry, the sponsor\'s answers and who moves first', rep.includes('<h1>Leadership offsite</h1>') && rep.includes('Dana says: Stop it') && rep.includes('Moving it first:') && rep.includes('Backed by Dana') && rep.includes('7 people in 3 teams') && rep.includes('typed by') && rep.includes('put up for everyone'));
  click(H, q(hostDom, '#b-menu')); click(H, q(hostDom, '#menu [data-act=dl-data]'));
  check('and every answer as a data file', /\.csv$/.test(H.clickedDownload) && H.csvOf(H.reportRoom()).split('\n').length > 110, H.csvOf(H.reportRoom()).split('\n').length);
}

/* ================= 6. the clock, late arrivals, reloads ================= */
let late, again;
{
  const at = H.IX['spot-hunt'];
  H.jump(at); await until(() => inStep(at, 0), 3000);
  check('going back to an activity starts with the talk again: phones dark, the clock running', phones.every(p => p.window.Pax.scr === 'phone-spot-talk') && H.Host.run && /^(4:00|3:5\d)$/.test(s1('.lv-clock').textContent) && !q(hostDom, '#b-clock').classList.contains('hide') && /^(4:00|3:5\d)$/.test(txt(phones[0], '#p-time')), [s1('.lv-clock').textContent, txt(phones[0], '#p-time')]);
  key(H, 'ArrowRight'); await until(() => inStep(at, 1), 3000); await settle();
  const p = ph(1), w = p.window, m = mate(1);
  check('when its phones open again, a team sees what it sent, with a way to change it', w.Pax.scr === 'phone-spot' && /It’s on the horizon/.test(txt(p)) && !!q(p, '#p-main [data-act=change]') && H.Host.run);
  click(w, q(p, '#p-main [data-act=change]')); type(w, q(p, '#p-main textarea'), 'A changed line, typed and not sent');
  key(H, 'p'); await sleep(120);
  check('there is no Eyes up: P does nothing, the clock runs on and no phone can be covered', H.Host.run && !q(hostDom, '#b-eyes') && phones.every(x => !q(x, '#p-hold')) && !/"pz"/.test(JSON.stringify(H.Host.pub.cue || {})));
  check('nothing sustained plays under a slide', typeof H.Snd.bed === 'undefined' && typeof H.Snd.tick === 'undefined' && typeof H.Snd.slide === 'function' && !/BEDS|bedNow/.test(html));
  check('the bar shows how far through the deck it is, and names the opener', Math.abs(parseFloat(q(hostDom, '#b-prog').style.width) - (H.Host.i + 1) / H.DECK.length * 100) < .01 && H.partOf(H.IX['open-div']) === 'The opener' && H.partOf(0) === 'Welcome', q(hostDom, '#b-prog').style.width);
  check('the clock\'s buttons say what they do in words', q(hostDom, '#b-pause').textContent === 'Pause' && q(hostDom, '#b-less').textContent === '−1 min' && q(hostDom, '#b-more').textContent === '+1 min');
  click(H, q(hostDom, '#b-pause')); const l2 = H.Host.left; await sleep(100);
  check('the clock pauses and starts from the bar', !H.Host.run && H.Host.left === l2 && q(hostDom, '#b-pause').textContent === 'Resume'); click(H, q(hostDom, '#b-pause'));
  click(H, q(hostDom, '#b-more')); check('a minute more', H.Host.left > l2 + 50000); click(H, q(hostDom, '#b-less'));
  { const ch = [], c0 = H.Snd.chime; H.Snd.chime = n => { ch.push(n); };
    H.Host.left = 50000; click(H, q(hostDom, '#b-less')); const a = ch.join(), ran = H.Host.run, z = H.Host.left; click(H, q(hostDom, '#b-less')); const b = ch.join();
    click(H, q(hostDom, '#b-more')); const again = H.Host.run; H.Host.left = 80; await until(() => H.Host.left === 0 && ch.filter(x => x === 2).length > 1, 3000);
    check('the same end chime plays every time the clock reaches zero: taken there by “one minute less”, or counted down', a === '2' && !ran && z === 0 && b === '2' && again && ch.filter(x => x === 2).length === 2 && H.Host.left === 0 && !H.Host.run, ch);
    H.Snd.chime = c0; }
  await until(() => txt(p, '#p-time') === 'Time' && s1('.lv-clock').textContent === 'Time', 3000);
  check('at zero the clock says Time and nothing locks: the phone can still type and send', txt(p, '#p-time') === 'Time' && s1('.lv-clock').textContent === 'Time' && q(p, '#p-main textarea').value === 'A changed line, typed and not sent' && !q(p, '#p-main .go').disabled && typeof w.Pax.locked === 'undefined' && H.Host.step === 1);
  /* one typist for a team. This person asked to change the answer, so they hold the keys: their teammate sees who is typing, and the words as they are saved */
  const hp = () => row(code, 'pub/h/1/' + w.Pax.me), hm = () => row(code, 'pub/h/1/' + m.window.Pax.me);
  await until(() => m.window.Pax.scr === 'phone-spot-watch' && q(m, '#p-main textarea') && q(m, '#p-main textarea').value === 'A changed line, typed and not sent', 3000);
  check('asking to change the answer takes the keys: the typist\'s row says which activity, who, and what is typed so far', w.Pax.scr === 'phone-spot' && !!q(p, '[data-id=hold-mine]') && hp() && hp().a === 'spot' && hp().n === w.Pax.name && hp().x === 0 && hp().d.v === 'A changed line, typed and not sent', hp());
  check('a screen redrawn for a teammate\'s words does not rise in again, so nothing flashes while someone types', q(m, '#p-main').classList.contains('still') && /\.ph-main\.still>\*\{animation:none\}/.test(html));
  check('a teammate sees who is typing, a way to take over, and the typist\'s words, to read and not to touch', m.window.Pax.scr === 'phone-spot-watch' && txt(m, '[data-id=hold-watch] b') === w.Pax.name + ' is typing!' && q(m, '[data-act=take-over]').textContent === 'Take over' && q(m, '#p-main textarea').value === 'A changed line, typed and not sent' && q(m, '#p-main textarea').readOnly && q(m, '#p-main .hold-box').hasAttribute('inert') && !q(m, '#p-main [data-act=ill-type]'), txt(m));
  { const g = q(m, '#p-main .hold-box .go'), n0 = rowsWith(code, 'a/spot/'), was = H.Host.R.items.spot.find(x => x.t === 1).v; click(m.window, g); type(m.window, q(m, '#p-main textarea'), 'typed by someone who is not the typist'); await sleep(120);
    check('a teammate who is not typing can send nothing and save nothing', rowsWith(code, 'a/spot/') === n0 && H.Host.R.items.spot.find(x => x.t === 1).v === was && hp().d.v === 'A changed line, typed and not sent' && !hm()); }
  /* another team's answer arrives while this person is typing */
  const o = ph(0); click(o.window, q(o, '#p-main [data-act=change]')); type(o.window, q(o, '#p-main textarea'), 'Another team changed its line'); click(o.window, q(o, '#p-main .go'));
  await until(() => H.Host.R.items.spot.find(x => x.t === 0).v === 'Another team changed its line', 2500); await settle();
  check('another team\'s answer arriving leaves what someone is typing alone', q(p, '#p-main textarea') && q(p, '#p-main textarea').value === 'A changed line, typed and not sent' && w.Pax.scr === 'phone-spot');
  check('a team that sent its change lets go of the keys', (row(code, 'pub/h/0/' + o.window.Pax.me) || {}).x === 1 && o.window.Pax.scr === 'phone-spot' && /It’s on the horizon/.test(txt(o)));
  /* the teammate takes over, and the words come too */
  type(w, q(p, '#p-main textarea'), 'A changed line, typed and not sent, then a few more words'); await until(() => hp().d.v === 'A changed line, typed and not sent, then a few more words' && q(m, '#p-main textarea').value === hp().d.v, 3000);
  click(m.window, q(m, '[data-act=take-over]'));
  check('Take over hands the keys to the teammate at once, with everything the typist had typed', m.window.Pax.scr === 'phone-spot' && !!q(m, '[data-id=hold-mine]') && q(m, '#p-main textarea').value === 'A changed line, typed and not sent, then a few more words' && !q(m, '#p-main textarea').readOnly && !q(m, '#p-main .hold-box').hasAttribute('inert') && !q(m, '#p-main .go').disabled, [m.window.Pax.scr, txt(m)]);
  await until(() => w.Pax.scr === 'phone-spot-watch' && hm(), 3000);
  check('and the one who was typing now sees who took over, with a way to take it back', w.Pax.scr === 'phone-spot-watch' && txt(p, '[data-id=hold-watch] b') === m.window.Pax.name + ' is typing!' && !!q(p, '[data-act=take-over]') && q(p, '#p-main textarea').readOnly && hm().ts > hp().ts && hm().a === 'spot', [w.Pax.scr, txt(p)]);
  type(m.window, q(m, '#p-main textarea'), 'A teammate sent this'); click(m.window, q(m, '#p-main .go'));
  await until(() => /It’s on the horizon/.test(txt(p)) && txt(p).includes('A teammate sent this'), 3000);
  check('when the new typist sends, every device on the team shows the answer and who typed it, and the keys are free again', hm().x === 1 && w.Pax.scr === 'phone-spot' && txt(p).includes(m.window.Pax.name + ' typed it.') && /You typed it\./.test(txt(m)) && !!q(p, '#p-main [data-act=change]') && H.Host.R.items.spot.find(x => x.t === 1).v === 'A teammate sent this' && rowsWith(code, 'a/spot/') >= 3, txt(p));
  click(w, q(p, '#p-main [data-act=change]')); type(w, q(p, '#p-main textarea'), 'A change typed and never sent'); await sleep(80);
  key(H, 'ArrowRight'); await until(() => inStep(at, 2), 3000); await settle();
  check('only the facilitator\'s Next closes an activity, and a change typed and never sent does not replace the team\'s answer', H.Host.R.items.spot.find(x => x.t === 1).v === 'A teammate sent this' && w.Pax.scr === 'phone-spot-after' && txt(p).includes('A teammate sent this'), H.Host.R.items.spot);
  /* a late arrival */
  const kw = H.IX['keep-work']; H.jump(kw); await sleep(40); key(H, 'ArrowRight'); await until(() => inStep(kw, 1), 3000);
  late = load(joinUrl); await until(() => late.window.Pax.started, 3000); fast(late); late.window.eval(DRIVER); await drive(late, 2, { name: 'Sofia' });
  await until(() => late.window.Pax.scr === 'phone-team-pick' && row(code, 'r/' + late.window.Pax.me), 3000);
  check('someone who arrives after teams are named sees each team\'s number and its name', Array.from(late.window.document.querySelectorAll('#p-main .num')).map(b => b.textContent).join('|') === H.Host.R.teams.map((t, i) => (i + 1) + t.name).join('|') && !!q(late, '#p-main .nums.wide') && q(late, '#p-main [data-act=team-0]').getAttribute('aria-label') === 'Team 1, ' + H.Host.R.teams[0].name, Array.from(late.window.document.querySelectorAll('#p-main .num')).map(b => b.textContent));
  check('someone who joins after the teams are made is asked to pick one', late.window.Pax.scr === 'phone-team-pick' && late.window.document.querySelectorAll('#p-main .num').length === 3 && /The teams are already made\. Ask the facilitator which one to join\./.test(txt(late)) && (row(code, 'r/' + late.window.Pax.me) || {}).t === -1, txt(late));
  click(late.window, q(late, '#p-main [data-act=team-2]'));
  await until(() => late.window.Pax.scr === 'phone-piles' && /On the Keep list/.test(txt(late)) && H.Host.R.n === 8, 4000);
  check('and lands on what that team is doing, with the team\'s answer', late.window.Pax.team === 2 && late.window.Pax.scr === 'phone-piles' && /On the Keep list/.test(txt(late)) && H.Host.R.n === 8 && H.Host.R.teams[2].m.length === 3 && row(code, 'r/' + late.window.Pax.me).t === 2, [late.window.Pax.scr, txt(late).slice(0, 80)]);
  /* a phone with no network keeps its answer and sends it when the network returns */
  late.window.down = true; click(late.window, q(late, '#p-main [data-act=change]'));
  const f = late.window.document.querySelectorAll('#p-main input'); type(late.window, f[0], 'Sent with no network'); click(late.window, q(late, '#p-main .go')); await sleep(200);
  check('with no network a device keeps its answer, and that it took the keys, and says it is reconnecting', late.window.Net.waiting() === 2 && !row(code, 'a/piles/' + late.window.Pax.me) && !row(code, 'pub/h/2/' + late.window.Pax.me) && q(late, '#p-net').classList.contains('on'), [late.window.Net.waiting(), late.window.Net.bad]);
  late.window.down = false; await until(() => row(code, 'a/piles/' + late.window.Pax.me) && late.window.Net.waiting() === 0, 3000);
  check('the answer arrives when the network returns, as the team\'s latest', !!row(code, 'a/piles/' + late.window.Pax.me) && !q(late, '#p-net').classList.contains('on') && (await until(() => H.Host.R.items.piles.some(x => x.t === 2 && x.v === 'Sent with no network'), 2500)));
  /* reloads */
  again = load(phones[2].window.location.href); await until(() => again.window.Pax.started && again.window.Pax.name && again.window.Pax.scr === 'phone-piles', 3000); fast(again);
  check('a reloaded phone is the same person on the same team, with its answers', again.window.Pax.name === 'Elena' && again.window.Pax.me === phones[2].window.Pax.me && again.window.Pax.team === phones[2].window.Pax.team && Object.keys(again.window.Pax.mine).length >= 5 && again.window.Pax.scr === 'phone-piles', [again.window.Pax.team, Object.keys(again.window.Pax.mine).length, again.window.Pax.scr]);
  await until(() => /On the Keep list/.test(txt(again)), 3000);
  check('and it shows its team\'s answer even when a teammate typed it', /On the Keep list/.test(txt(again)), txt(again));
  key(H, 'ArrowRight'); await sleep(40);
  check('Next shows the answers before it moves on', H.Host.step === 2 && H.DECK[H.Host.i].id === 'keep-work' && nextLabel() === 'Next');
  await until(() => (row(code, 'pub/cue') || {}).st === 2, 2000);
  const host2 = load(H.location.href); await until(() => host2.window.Host.on && host2.window.Host.el, 3000);
  check('a reloaded stage comes back on its slide and its step, with everyone, the teams and the answers', host2.window.DECK[host2.window.Host.i].id === 'keep-work' && host2.window.Host.step === 2 && host2.window.Host.R.n === 8 && host2.window.Host.R.N === 3 && host2.window.document.querySelectorAll('.stg .wall .wcard').length === 9 && host2.window.Host.xv >= 1, [host2.window.Host.step, host2.window.Host.R.n, host2.window.Host.xv]);
  host2.window.clearInterval(host2.window.Host.pollT); host2.window.clearInterval(host2.window.Host.tickT);
  /* every picture is fetched when the stage opens, and the saved copy is asked for on a facilitator's device only */
  { const pics = new Set(); H.DECK.forEach(d => (d.h.match(/img\/[a-z0-9-]+\.jpg\?h=[a-f0-9]{8}/g) || []).forEach(x => pics.add(x)));
    check('the stage asks for every picture in the deck as it opens, and keeps them', H.Host.imgAll && H.Host.imgN === pics.size && pics.size >= 40 && Object.keys(H.Host.imgs).length >= 3 && Object.keys(H.Host.imgs).every(k => pics.has(k)), [H.Host.imgN, pics.size, Object.keys(H.Host.imgs).length]);
    check('a facilitator view asks for the saved copy, a phone never does, and a browser without it carries on', H.Copy.asked === true && H.Copy.on === false && phones.every(x => x.window.Copy.asked === false) && errors.length === 0, errors.slice(0, 2));
    const v = (swjs.match(/var VERSION = "([a-f0-9]{10})"/) || [])[1], bld = (html.match(/var BUILD = "([a-f0-9]{10})"/) || [])[1];
    check('the saved copy script carries the same build stamp as the page, is switched on, and never touches the worker', !!v && v === bld && H.BUILD === bld && /OFF = false/.test(swjs) && !/workers\.dev/.test(swjs) && /status === 404 \|\| r\.status === 410/.test(swjs) && !/[–—]/.test(swjs), [v, bld]);
  }
  /* a reload with no internet: the tab carries on from what it last knew */
  { await until(() => { const sn = JSON.parse(H.sessionStorage.getItem('rw-snap') || 'null'); return sn && sn.code === code && sn.S && sn.S.pub && sn.S.pub.cue && sn.S.pub.cue.i === H.Host.i && sn.S.pub.cue.st === 2; }, 3000);
    const snap = H.sessionStorage.getItem('rw-snap'), sn = JSON.parse(snap || 'null');
    check('the stage keeps what it knows in the tab: the slide, the step, the teams and every answer so far', !!sn && sn.code === code && sn.S.pub.cue.i === kw && sn.S.pub.cue.st === 2 && sn.S.pub.tf.n === 3 && Object.keys(sn.S.r || {}).length === 8 && Object.keys(sn.S.a || {}).length >= 10, sn && [sn.code, sn.S.pub.cue, Object.keys(sn.S.a || {}).length]);
    const off = load(H.location.href, { before: w => { w.down = true; w.sessionStorage.setItem('rw-snap', snap); } });
    await until(() => off.window.Host.on && off.window.Host.el, 3000); const O = off.window; O.eval('App.retryMs=20;'); O.clearInterval(O.Host.pollT); O.Host.pollT = O.setInterval(O.hostPoll, 25);
    check('reloaded with no internet, the stage opens on the same slide and step with the answers, and says it is reconnecting', O.DECK[O.Host.i].id === 'keep-work' && O.Host.step === 2 && O.Host.R.n === 8 && O.document.querySelectorAll('.stg .wall .wcard').length === 9 && !q(off, '#b-net').classList.contains('hide') && !q(off, '#gate'), [O.Host.i, O.Host.step, O.Host.R && O.Host.R.n]);
    key(O, 'ArrowRight'); await sleep(60);
    check('and the deck still moves on, with its change waiting to be sent', O.DECK[O.Host.i].id !== 'keep-work' && O.Net.waiting() > 0, [O.DECK[O.Host.i].id, O.Net.waiting()]);
    const moved = O.Host.i; O.down = false;
    await until(() => O.Net.waiting() === 0 && (row(code, 'pub/cue') || {}).i === moved && q(off, '#b-net').classList.contains('hide'), 4000);
    check('when the internet returns, the waiting change is sent and the notice goes', O.Net.waiting() === 0 && (row(code, 'pub/cue') || {}).i === moved && q(off, '#b-net').classList.contains('hide'), [(row(code, 'pub/cue') || {}).i, moved]);
    O.clearInterval(O.Host.pollT); O.clearInterval(O.Host.tickT);
    await until(() => H.Host.i === moved, 3000); H.jump(kw); await sleep(60);
    /* nothing remembered: wait, never call the session ended */
    const cold = load(H.location.href, { before: w => { w.down = true; } }); const C = cold.window;
    await until(() => q(cold, '#wait'), 3000);
    check('reloaded with no internet and nothing remembered, the stage waits and never says the session has ended', !!q(cold, '#wait') && !q(cold, '#gate') && !C.Host.on && C.fbScreen() === 'gate-wait' && /No connection yet/.test(q(cold, '#wait').textContent));
    C.down = false; C.sick = true; C.hostResume(); await sleep(80);
    check('an unwell worker is treated as no connection, never as an ended session', !!q(cold, '#wait') && !q(cold, '#gate') && !C.Host.on);
    C.sick = false; C.hostResume(); await until(() => C.Host.on && C.Host.el, 3000);
    check('and it opens as soon as the worker answers', C.Host.on && C.Host.R && C.Host.R.n === 8);
    C.clearInterval(C.Host.pollT); C.clearInterval(C.Host.tickT);
    /* a phone that opens with no internet */
    const lost = load(phones[3].window.location.href, { before: w => { w.down = true; } }); const L = lost.window;
    await until(() => L.Pax.scr === 'phone-offline', 3000);
    check('a phone that opens with no internet says so and never says the session has ended', L.Pax.scr === 'phone-offline' && /No connection yet/.test(txt(lost)) && !q(lost, '#gate') && !L.Pax.started);
    L.down = false; L.paxTry(); await until(() => L.Pax.started && L.Pax.scr !== 'phone-offline', 3000);
    check('and it is back in, as the same person on the same team, when the internet returns', L.Pax.started && L.Pax.me === phones[3].window.Pax.me && L.Pax.team === phones[3].window.Pax.team && L.Pax.scr !== 'phone-offline', L.Pax.scr);
    L.clearInterval(L.Pax.pollT); L.clearInterval(L.Pax.tickT);
  }
  /* two facilitator windows: the one that acted last leads, the other follows and writes nothing */
  H.jump(at); await until(() => (row(code, 'pub/cue') || {}).i === at && row(code, 'pub/cue').by === H.Host.tab, 2000);
  await sleep(150);
  const second = load(H.location.href); await until(() => second.window.Host.on && second.window.Host.el, 3000); fast(second); const W2 = second.window;
  check('a second facilitator window opens on the same slide with the clock still running', W2.DECK[W2.Host.i].id === 'spot-hunt' && W2.Host.step === 0 && W2.Host.run && W2.Host.left > 200000 && W2.Host.left < 240000, [W2.DECK[W2.Host.i].id, W2.Host.run, W2.Host.left]);
  await until(() => !H.Host.lead, 2500);
  check('the first window follows it, and says so once', !H.Host.lead && H.DECK[H.Host.i].id === 'spot-hunt' && H.Host.run && /follows/.test(q(hostDom, '#toast').textContent), [H.Host.lead, H.Host.run]);
  key(W2, 'ArrowRight'); await until(() => H.Host.step === 1 && phones[0].window.Pax.scr === 'phone-spot', 3000);
  check('Next in one window opens the phones, and the other window follows', H.DECK[H.Host.i].id === 'spot-hunt' && H.Host.step === 1 && !H.Host.lead && phones[0].window.Pax.scr === 'phone-spot' && s1('.band').classList.contains('open'));
  const wrote = (row(code, 'pub/cue') || {}).n; H.Host.left = 60; await sleep(200);
  check('a window that follows never writes the clock', (row(code, 'pub/cue') || {}).n === wrote && row(code, 'pub/cue').by === W2.Host.tab);
  key(H, 'ArrowRight'); await until(() => W2.Host.step === 2 && !W2.Host.lead, 3000);
  check('whichever window acted last leads', H.Host.lead && !W2.Host.lead && W2.Host.step === 2 && W2.document.querySelectorAll('.stg .wall .wcard').length === 3 && row(code, 'pub/cue').by === H.Host.tab, [H.Host.lead, W2.Host.lead, W2.Host.step]);
  W2.clearInterval(W2.Host.pollT); W2.clearInterval(W2.Host.tickT);
  /* notes */
  H.jump(kw); await sleep(40);
  { const opened = []; H.open = (u, name) => { opened.push([u, name]); return null; };
    key(H, 'n'); click(H, q(hostDom, '#b-notes'));
    check('N and the Notes button both open the notes in their own window, and the slide view has no notes panel', opened.length === 2 && opened.every(o => /#c=[A-Z]+&r=notes$/.test(o[0]) && o[1] === 'rw-notes') && !q(hostDom, '#notes') && !q(hostDom, '[data-act=notes-win]') && !q(hostDom, '#b-notes').hasAttribute('aria-pressed'), opened);
    const nh = H.notesHtml(kw);
    check('the notes give the script for the slide, then the notes for the facilitator, then what the devices are doing', /class="say"><p>.{20,}/.test(nh) && /<ul class="fn"><li>/.test(nh) && /For you/.test(nh) && /On the devices/.test(nh) && /Devices show the question while teams talk\. Next opens them\./.test(nh) && /The clock never locks a device/.test(nh) && /With more than 12 teams the answers scroll/.test(nh), nh.slice(0, 300)); }
  check('the facilitator reads plain screen type: no serif in the notes, the bar, the menu or the setup', !/\.(notes|fbar|menu|drv|toast|studio)[^{}]*\{[^}]*(Georgia|Cormorant|--serif)/.test(html));
  check('the notes fill in the sponsor\'s name and the team a line is about', H.DECK.every((x, i) => H.notesHtml(i).indexOf('[Sponsor') === -1) && H.notesHtml(H.IX['bet-board']).includes('Dana, which two or three do you back today?') && (() => { H.jump(H.IX['pond-reveal']); const s = H.notesHtml(H.Host.i); const t = H.Host.R.win.pond.t, g = H.dayName(H.Host.R.avg.pond[t]); const ok = s.includes(tname(t) + ' had the closest call, with an average guess of ' + g + '.') && s.indexOf('[Team name]') === -1 && s.indexOf('[their guess]') === -1 && H.Host.noteGuess === g; H.jump(kw); return ok; })());
  check('no facilitator note or spoken line sends people to a neighbor, a partner or a pair', !/neighbo|partner|in pairs|pair up/i.test(H.DECK.map(x => x.h.replace(/<svg[\s\S]*?<\/svg>/g, '') + ' ' + x.say.join(' ')).join(' ')));
  check('every facilitator note states its time first, and none names a tester or a client we may not name', H.DECK.every(x => !x.fac.length || /^Time: /.test(x.fac[0])) && !/\bA tester\b|\bTesters\b|tester’s/.test(H.DECK.map(x => x.fac.join(' ') + ' ' + x.say.join(' ')).join(' ')), H.DECK.filter(x => x.fac.length && !/^Time: /.test(x.fac[0])).map(x => x.id));
  /* gates */
  const bad = load(joinUrl.replace('&k=' + key0, '&k=WRONGwrongWRONGwrong1234')); await until(() => q(bad, '#gate'), 2500);
  check('a join link with the wrong key opens nothing', q(bad, '#gate').getAttribute('data-kind') === 'locked' && bad.window.fbScreen() === 'gate-locked');
  phones.push(late, again);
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
  /* a video call: the call's own breakout rooms are the teams */
  const d = await liveWith({ name: 'On a call', form: 'rooms', size: 2 }), w = d.window, C = w.Net.code;
  const ps = await joinAll(d, ['Ana', 'Ben', 'Chi', 'Dee', 'Eli']);
  w.next(); await sleep(40); await until(() => ps.every(p => p.window.Pax.scr === 'phone-team-wait'), 3000);
  const el = () => w.Host.el;
  check('breakout rooms: the slide tells the producer how many rooms to make, and phones wait', /Your breakout room is your team/.test(el().querySelector('h2').textContent) && /5 people are here\. Make 3 breakout rooms, so each has about 2\./.test(el().textContent) && el().querySelector('.radj b').textContent === '3 rooms' && q(d, '#b-next').textContent === 'Open the devices' && ps.every(p => /Your breakout room is your team/.test(txt(p))) && !row(C, 'pub/tf'), el().textContent.slice(0, 200));
  click(w, el().querySelector('[data-act=rooms-more]')); click(w, el().querySelector('[data-act=rooms-more]')); click(w, el().querySelector('[data-act=rooms-less]'));
  check('the facilitator can make one room more or fewer before the phones open', el().querySelector('.radj b').textContent === '4 rooms' && /Make 4 breakout rooms/.test(el().textContent));
  w.next(); await until(() => ps.every(p => p.window.Pax.scr === 'phone-team-pick'), 3000);
  check('Next opens the room numbers on every phone', row(C, 'pub/tf').n === 4 && row(C, 'pub/tf').mix === 0 && ps.every(p => /Which breakout room are you in\?/.test(txt(p)) && p.window.document.querySelectorAll('#p-main .num').length === 4) && /Which breakout room are you in\?/.test(el().querySelector('h2').textContent) && !el().querySelector('.radj'));
  for (let k = 0; k < 5; k++) await drive(ps[k], k, { team: [0, 0, 1, 2, 2][k] });
  await until(() => w.Host.R.loose.length === 0 && ps.every(p => p.window.Pax.scr === 'phone-team'), 3000);
  check('each person taps their room\'s number, and the room is their team', w.Host.R.teams.map(t => t.m.length).join() === '2,1,2,0' && ps.map(p => p.window.Pax.team).join() === '0,0,1,2,2' && /Room 1 is Team 1\./.test(txt(ps[0])) && /5 of 5 in a team/.test(el().querySelector('.lv-in').textContent), [w.Host.R.teams.map(t => t.m.length), txt(ps[0])]);
  await until(() => /With Ana\./.test(txt(ps[1])) && /With Ben\./.test(txt(ps[0])), 3000);
  check('a phone shows who else is in its room as they arrive', /With Ben\./.test(txt(ps[0])) && /With Ana\./.test(txt(ps[1])) && /You’re the first one on it\./.test(txt(ps[2])), [txt(ps[0]), txt(ps[2])]);
  click(ps[2].window, q(ps[2], '#p-main [data-act=change]')); await sleep(20);
  check('someone in the wrong room can change it', ps[2].window.Pax.scr === 'phone-team-pick' && q(ps[2], '#p-main .num'));
  click(ps[2].window, q(ps[2], '#p-main [data-act=team-3]')); await until(() => w.Host.R.teams[3].m.length === 1 && row(C, 'r/' + ps[2].window.Pax.me).t === 3, 3000);
  check('and the change holds on the phone and on the slide', ps[2].window.Pax.team === 3 && w.Host.R.teams.map(t => t.m.length).join() === '2,0,2,1' && el().querySelectorAll('.tcell').length === 4 && el().querySelectorAll('.tcell.empty').length === 1);
  /* a room nobody is in takes no part: nothing waits for it */
  w.next(); await until(() => ps.every(p => p.window.Pax.scr === 'phone-tn'), 3000);
  for (let k = 0; k < 5; k++) await drive(ps[k], k, { types: ps.findIndex(p => p.window.Pax.team === ps[k].window.Pax.team) === k });
  await until(() => w.Host.R.count('tn') === 3, 3000);
  check('an empty room is no team: nothing counts it or waits for it', w.Host.R.live.length === 3 && w.Host.R.outOf('tn') === 3 && el().querySelector('.lv-in').textContent === '3 of 3 teams in' && w.Host.R.standing().length === 3, el().querySelector('.lv-in').textContent);
  check('when every team has a name, Next moves straight on: there is nobody to give a late name to', w.lateTeams().length === 0 && w.stepsOf(w.cueOf(w.Host.i)) === 0 && q(d, '#b-next').textContent === 'Next' && !row(C, 'pub/late'));
  check('once teams have names, a phone no longer offers to change rooms', (() => { w.jump(w.IX['find-team']); return true; })() && (await until(() => ps.every(p => p.window.Pax.scr === 'phone-team' && !q(p, '#p-main [data-act=change]')), 3000)), txt(ps[0]));
  /* half-typed work is sent when the stage moves on, if the team has sent nothing */
  const sh = w.IX['spot-hunt']; w.jump(sh); await sleep(30); w.next(); await until(() => ps.every(p => p.window.Pax.scr === 'phone-spot-free'), 3000);
  check('before anyone types, every device on a team offers “I’ll type!” over fields nobody can touch yet', ps.every(p => q(p, '[data-act=ill-type]') && q(p, '[data-act=ill-type]').textContent === 'I’ll type!' && q(p, '#p-main .hold-box').hasAttribute('inert') && q(p, '#p-main textarea').readOnly && !q(p, '[data-act=take-over]')), txt(ps[0]));
  click(ps[0].window, q(ps[0], '[data-act=ill-type]'));
  type(ps[0].window, q(ps[0], '#p-main textarea'), 'Typed, and the facilitator moved on'); w.next();
  await until(() => (row(C, 'a/spot/' + ps[0].window.Pax.me) || {}).v === 'Typed, and the facilitator moved on', 3000);
  check('moving on sends what a phone had typed when its team had sent nothing', (row(C, 'a/spot/' + ps[0].window.Pax.me) || {}).v === 'Typed, and the facilitator moved on' && (await until(() => w.Host.el.querySelectorAll('.wall .wcard').length === 1, 2500)));
  w.clearInterval(w.Host.pollT); w.clearInterval(w.Host.tickT); ps.forEach(p => { p.window.clearInterval(p.window.Pax.pollT); p.window.clearInterval(p.window.Pax.tickT); });
}
{
  /* one room, and people already know their teams */
  const d = await liveWith({ name: 'Known teams', form: 'pick', teams: 5 }), w = d.window, C = w.Net.code;
  const ps = await joinAll(d, ['Ana', 'Ben', 'Chi']);
  check('teams people already know: nothing is asked of a phone before the team slide', ps.every(p => p.window.Pax.scr === 'phone-in') && !row(C, 'pub/tf'));
  w.next(); await until(() => ps.every(p => p.window.Pax.scr === 'phone-team-pick'), 3000);
  check('the team slide opens the numbers at once, with no extra press', row(C, 'pub/tf').n === 5 && w.Host.step === 0 && q(d, '#b-next').textContent === 'Next' && ps.every(p => /Which team are you on\?/.test(txt(p)) && p.window.document.querySelectorAll('#p-main .num').length === 5) && /Pick your team’s number on your device/.test(w.Host.el.textContent), [row(C, 'pub/tf'), w.Host.step, q(d, '#b-next').textContent, ps.map(p => txt(p).slice(0, 40)), w.Host.el.textContent.slice(0, 120)]);
  for (let k = 0; k < 3; k++) await drive(ps[k], k, { team: [4, 4, 1][k] });
  await until(() => w.Host.R.loose.length === 0, 3000);
  check('each person taps their team, and Next moves straight on', w.Host.R.teams.map(t => t.m.length).join() === '0,1,0,0,2' && /You’re on Team 5\./.test(txt(ps[0])) && (() => { w.next(); return w.DECK[w.Host.i].id === 'teams'; })());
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
  check('ending deletes every row of the session from the worker, and what the tab remembered', rowsOf(code) === 0 && H.Host.ended && H.fbScreen() === 'host-ended' && H.sessionStorage.getItem('rw-snap') === null);
  check('the facilitator can still download the report and the data', !!q(hostDom, '#joinovl [data-act=dl-report]') && H.reportHtml(H.reportRoom()).includes('Leadership offsite') && H.csvOf(H.reportRoom()).split('\n').length > 110);
  await until(() => phones.every(p => p.window.Pax.ended), 3000);
  check('every phone says the session has ended and keeps the list', phones.every(p => p.window.Pax.scr === 'phone-ended') && phones.slice(0, 7).every(p => q(p, '#p-main [data-act=dl-mine]')) && phones[1].window.mineHtml().includes('We bet that'), txt(phones[1]));
  const gone = load(joinUrl); await until(() => q(gone, '#gate'), 2500);
  check('a link to an ended session says it has ended', q(gone, '#gate').getAttribute('data-kind') === 'gone');
}

/* ================= 8c. five teams: two people reach for the keys at once, and the room votes ================= */
{
  const d = await liveWith({ name: 'A vote', form: 'pick', teams: 5 }), w = d.window, C = w.Net.code, el = () => w.Host.el;
  const ps = await joinAll(d, ['Ana', 'Ben', 'Chi', 'Dee', 'Eli', 'Fay', 'Gus']);
  w.next(); await until(() => ps.every(p => p.window.Pax.scr === 'phone-team-pick'), 3000);
  for (let k = 0; k < 7; k++) await drive(ps[k], k, { team: [0, 0, 1, 2, 3, 4, 4][k] });
  await until(() => w.Host.R.loose.length === 0 && ps.every(p => p.window.Pax.team >= 0), 3000);
  w.jump(w.IX['spot-hunt']); await sleep(30); w.next(); await until(() => ps.every(p => p.window.Pax.scr === 'phone-spot-free'), 3000);
  /* two teammates tap “I’ll type!” before either device has heard from the other */
  click(ps[0].window, q(ps[0], '[data-act=ill-type]')); click(ps[1].window, q(ps[1], '[data-act=ill-type]'));
  const both = ps[0].window.Pax.scr === 'phone-spot' && ps[1].window.Pax.scr === 'phone-spot';
  await until(() => [ps[0], ps[1]].filter(p => p.window.Pax.scr === 'phone-spot').length === 1 && [ps[0], ps[1]].filter(p => p.window.Pax.scr === 'phone-spot-watch').length === 1, 3000);
  const holder = [ps[0], ps[1]].find(p => p.window.Pax.scr === 'phone-spot'), other = [ps[0], ps[1]].find(p => p !== holder);
  { const rh = row(C, 'pub/h/0/' + holder.window.Pax.me), ro = row(C, 'pub/h/0/' + other.window.Pax.me);
    check('two teammates who tap “I’ll type!” at the same moment end with one typist, and nobody’s row is overwritten', both && !!holder && rowsWith(C, 'pub/h/0/') === 2 && rh && ro && (rh.ts > ro.ts || (rh.ts === ro.ts && holder.window.Pax.me < other.window.Pax.me)) && txt(other, '[data-id=hold-watch] b') === holder.window.Pax.name + ' is typing!', [rh, ro]); }
  type(holder.window, q(holder, '#p-main textarea'), 'Something only team one saw'); click(holder.window, q(holder, '#p-main .go'));
  for (const k of [2, 3, 4, 5]) await drive(ps[k], k, { types: true });
  await until(() => w.Host.R.count('spot') === 5, 3000);
  w.next(); await until(() => el().querySelectorAll('.wall .wcard').length === 5, 3000);
  check('five teams, five answers on the slide', w.DECK[w.Host.i].id === 'spot-hunt' && w.Host.step === 2 && w.Host.R.items.spot.length === 5);
  w.next(); await until(() => ps.every(p => p.window.Pax.scr === 'phone-vote' && p.window.Pax.blobs.xt && p.window.Pax.blobs.xt.a === 'vote'), 3000); await sleep(60);
  check('with more than three answers the deck stops on the vote: on your own, pick three', w.DECK[w.Host.i].id === 'spot-vote' && w.Host.step === 0 && el().querySelector('.band.act').getAttribute('data-who') === 'solo' && /Pick three on your device/.test(el().querySelector('.band .do').textContent) && q(d, '#b-next').textContent === 'Show the top three' && w.Host.run, q(d, '#b-next').textContent);
  check('while people vote, the slide shows every answer and no counts, and the Watch list still holds them all', el().querySelectorAll('.wall .wcard').length === 5 && !el().querySelector('.wall .wcard i') && !w.Host.R.vote.on && w.Host.R.lists.Watch.length === 5 && !row(C, 'pub/vd'));
  { const p = ps[0], items = p.window.Pax.blobs.xt.items, mine = items.find(r => r[2] === 0);
    check('a device lists every answer but its own team’s, and asks for three', /Pick three\./.test(txt(p)) && p.window.document.querySelectorAll('#p-main .pick').length === 4 && mine[1] === 'Something only team one saw' && !txt(p).includes(mine[1]) && Array.from(p.window.document.querySelectorAll('#p-main .pick')).every(b => b.textContent !== mine[1]) && q(p, '#p-main .go').disabled && /3 picks left/.test(txt(p)), txt(p)); }
  const vote = (p, ids) => { const items = p.window.Pax.blobs.xt.items.filter(r => r[2] !== p.window.Pax.team); ids.forEach(id => click(p.window, q(p, '#p-main [data-act=pick-' + items.findIndex(r => r[0] === id) + ']'))); click(p.window, q(p, '#p-main .go')); };
  { const p = ps[0], items = p.window.Pax.blobs.xt.items.filter(r => r[2] !== 0); ['t1', 't2', 't3', 't4'].forEach(id => click(p.window, q(p, '#p-main [data-act=pick-' + items.findIndex(r => r[0] === id) + ']')));
    check('a fourth tap picks nothing: three is the most', p.window.document.querySelectorAll('#p-main .pick[aria-pressed=true]').length === 3 && /That’s all three/.test(txt(p)) && !q(p, '#p-main .go').disabled);
    click(p.window, q(p, '#p-main .go')); }
  vote(ps[1], ['t1', 't2']); vote(ps[2], ['t0', 't2', 't4']); vote(ps[3], ['t1', 't0']); vote(ps[4], ['t1']); vote(ps[5], ['t2', 't3']);
  await until(() => w.Host.R.count('vote') === 6, 3000);
  check('votes are counted by person, never by team, and no count shows before the vote closes', w.Host.R.count('vote') === 6 && el().querySelector('.lv-in').textContent === '6 of 7 in' && !el().querySelector('.wall .wcard i') && /Your votes are in\./.test(txt(ps[0])) && /Your vote is in\./.test(txt(ps[4])) && /No counts show until the vote closes/.test(txt(ps[0])) && !(row(C, 'pub/res') || {}).vt, el().querySelector('.lv-in').textContent);
  w.next(); await until(() => ps.every(p => p.window.Pax.scr === 'phone-vote-after') && (row(C, 'pub/res') || {}).vt, 3000); await sleep(60);
  { const R = w.Host.R, cards = Array.from(el().querySelectorAll('.wall .wcard')), n = R.vote.n;
    check('closing the vote brings up the answers with the most votes, with their counts: a tie for third brings both', row(C, 'pub/vd') === 1 && R.vote.on && R.vote.voters === 6 && [n.t0, n.t1, n.t2, n.t3, n.t4].join() === '2,4,4,2,1' && R.vote.top.map(it => it.id).slice(0, 2).sort().join() === 't1,t2' && R.vote.top.map(it => it.id).sort().join() === 't0,t1,t2,t3' && cards.length === 4 && cards.map(c => c.querySelector('i').textContent).join() === '4 votes,4 votes,2 votes,2 votes', [n, cards.map(c => c.textContent)]);
    check('only those go on the Watch list, each with its votes; every answer stays in the report and the data file', R.lists.Watch.map(e => e.id).sort().join() === 'wt0,wt1,wt2,wt3' && R.lists.Watch[0].note === '4 votes' && R.items.spot.length === 5 && /, 1 vote, typed by /.test(w.reportHtml(R)) && /6 people voted, each for up to three\. The top four went on the Watch list/.test(w.reportHtml(R)) && w.csvOf(R).split('\n').filter(l => /^vote,/.test(l)).length === 6 && !/"\[/.test(w.csvOf(R).split('\n').filter(l => /^vote,/.test(l)).join('\n')), [R.lists.Watch.map(e => e.id), w.csvOf(R).split('\n').filter(l => /^vote,/.test(l))[0]]);
    check('each device says where to look, and whether its own team’s answer is one of them', ps.slice(0, 5).every(p => /The top four are on the big screen\./.test(txt(p)) && /Your team’s answer is one of them\./.test(txt(p))) && ps.slice(5).every(p => /The top four are on the big screen\./.test(txt(p)) && /They go on the Watch list\./.test(txt(p)) && !/one of them/.test(txt(p))), ps.map(p => txt(p))); }
  /* a vote for your own team's answer, the same answer twice, an answer that isn't there or a fourth pick counts for nothing */
  ps[6].window.Net.set('a/vote/' + ps[6].window.Pax.me, { v: ['t4', 't0', 't0', 'zz', 't1', 't2', 't3'], ts: 5 });
  await until(() => w.Host.R.vote.voters === 7, 3000);
  { const R = w.Host.R, n = R.vote.n;
    check('a ballot counts three different answers at most, and never the voter’s own team’s; one more vote breaks the tie and the Watch list follows', [n.t0, n.t1, n.t2, n.t3, n.t4].join() === '3,5,5,2,1' && R.vote.top.map(it => it.id).sort().join() === 't0,t1,t2' && R.lists.Watch.length === 3, n); }
  w.next(); await sleep(60);
  check('the next slide puts the top three on the sheet', w.DECK[w.Host.i].id === 'spot-board' && Array.from(el().querySelectorAll('.bcol.on .slot.in')).length === 3 && Array.from(el().querySelectorAll('.bcol.on .slot.in')).every(s => w.Host.R.vote.top.some(it => it.v === s.textContent)), Array.from(el().querySelectorAll('.bcol.on .slot')).map(s => s.textContent));
  w.back(); await sleep(40);
  check('Back returns to the vote, since there was one', w.DECK[w.Host.i].id === 'spot-vote');
  w.clearInterval(w.Host.pollT); w.clearInterval(w.Host.tickT); ps.forEach(p => { p.window.clearInterval(p.window.Pax.pollT); p.window.clearInterval(p.window.Pax.tickT); });
}

/* ================= 9. the test drive, and rooms from six people to a hundred ================= */
{
  const d = load(HOSTED + '#drive=' + encodeURIComponent(JSON.stringify({ form: 'mix', size: 4, sponsor: 'Dana' })), { live: false }), w = d.window;
  await until(() => w.Host.on && w.Host.el, 2000); fast(d); w.eval(DRIVER);
  check('a test drive opens the deck with a bar that says so', w.Net.sim && q(d, '#drv').classList.contains('on') && /Test drive/.test(q(d, '#drv').textContent));
  key(w, 'j'); check('Join info in a test drive says where the code will be, with nothing to copy', q(d, '#joinovl').classList.contains('on') && !!q(d, '#joinovl .qrbig.none') && !q(d, '#joinovl .lnk') && !q(d, '#joinovl [data-act=copy-join]')); key(w, 'Escape');
  click(w, q(d, '#drv [data-act=drive-exit]'));
  check('Leave asks before it throws the test drive away', w.Host.on && /Tap again to leave/.test(q(d, '#drv').textContent), q(d, '#drv').textContent);
  w.jump(w.IX.join); await until(() => w.Host.R && w.Host.R.n === 14, 3000);
  check('practice people join on the join slide', w.Host.R.n === 14 && w.document.querySelectorAll('.stg .rise[data-k=join]').length === 14 && w.Host.R.N === 0);
  key(w, 'ArrowRight'); await sleep(30); key(w, 'ArrowRight'); await until(() => w.Host.R.N === 4 && w.Host.R.loose.length === 0, 3000);
  check('and the facilitator mixes them into teams of about four', w.Host.R.N === 4 && w.Host.R.teams.map(t => t.m.length).sort().join() === '3,3,4,4' && w.document.querySelectorAll('.stg .tcell').length === 4);
  const sh = w.IX['spot-hunt']; w.jump(sh); await sleep(60);
  check('practice people wait while teams talk', w.Host.R.count('spot') === 0 && w.Host.step === 0);
  key(w, 'ArrowRight'); await until(() => w.Host.R.count('spot') === 4, 3000);
  check('and one on each team answers once the phones open', w.Host.R.count('spot') === 4 && Object.keys(w.Host.S.a.spot).length === 4);
  check('practice teams never repeat one another', ['spot', 'plac', 'why', 'peak', 'bet'].every(a => { const v = w.Bots.list.map(b => JSON.stringify(w.Bots.answer(a, b, w.Host.R))).filter(x => x !== 'null'); return v.length === 4 && new Set(v).size === 4; }));
  click(w, q(d, '#drv-pax')); await until(() => w.Pax.on && w.Pax.scr === 'phone-team-pick', 2000);
  check('the switch shows one participant\'s view beside the stage: someone who has just arrived and picks a team', q(d, '#phov').classList.contains('on') && w.fbScreen() === 'phone-team-pick' && w.document.querySelectorAll('#phov .num').length === 4);
  w.clearInterval(w.Pax.pollT); w.Pax.pollT = w.setInterval(w.paxPoll, 25); w.clearInterval(w.Pax.tickT); w.Pax.tickT = w.setInterval(w.paxTick, 25);
  click(w, q(d, '#phov [data-act=team-1]')); await until(() => w.Pax.scr === 'phone-spot' && /It’s on the horizon/.test(q(d, '#phov #p-main').textContent), 3000);
  check('and sees the team\'s answer, which they can change', w.Pax.team === 1 && /typed it\. Anyone on your team can change it\./.test(q(d, '#phov #p-main').textContent));
  click(w, q(d, '#phov [data-act=change]')); type(w, q(d, '#phov textarea'), 'Sam changed the team’s line'); click(w, q(d, '#phov .go'));
  await until(() => w.Host.R.items.spot.some(x => x.v === 'Sam changed the team’s line' && x.who === 'Sam'), 2500);
  check('what that participant sends lands in the same practice room as the team\'s answer', w.Host.R.items.spot.find(x => x.t === 1).v === 'Sam changed the team’s line' && w.Host.R.count('spot') === 4);
  key(w, 'ArrowRight'); await until(() => w.Pax.scr === 'phone-spot-after', 3000);
  check('and it follows the stage', w.Pax.scr === 'phone-spot-after' && w.document.querySelectorAll('.stg .wall .wcard').length === 4);
  click(w, q(d, '#drv-fac'));
  check('back to the facilitator\'s view', !q(d, '#phov').classList.contains('on') && w.fbScreen() === 'stage-spot-hunt-reveal');
  w.jump(w.DECK.length - 1); await sleep(60);
  w.eval('Bots.seed(DECK.length - 1, Host.pub.cfg, true)'); w.hostPoll(); await sleep(60);
  check('a whole practice room fills every list', w.Host.R.lists.Watch.length === 8 && w.Host.R.lists.Keep.length === 12 && w.Host.R.lists.Bets.length === 4 && w.Host.R.total.every(n => n >= 8), [w.Host.R.lists.Watch.length, w.Host.R.total]);
  click(w, q(d, '#b-menu')); click(w, q(d, '#menu [data-act=end]')); await until(() => w.Host.ended, 2000);
  check('a test drive ends without a network', w.Host.ended && /test drive/.test(q(d, '#joinovl').textContent));
  /* the same activities in a room of six, of thirty and of a hundred */
  const t = w.EPKit.tool;
  for (const [n, teams, wallCls, cards] of [[6, 2, 'w-mid', 6], [30, 8, 'w-scroll', 24], [100, 20, 'w-scroll', 60]]) {
    w.Bots.n = n; const ok = t.restore({ screen: 'stage-keep-work-reveal' }), R = w.Host.R, wall = w.Host.el.querySelector('.wall');
    check('a room of ' + n + ': ' + teams + ' teams, every team in every list, one answer for each team, and a wall that holds them all', ok && R.n === n && R.live.length === teams && R.teams.every(x => x.m.length >= 3 && x.m.length <= (n > 80 ? 5 : 4)) && R.items.piles.length === cards && w.Host.el.querySelectorAll('.wall .wcard').length === cards && wall.classList.contains(wallCls) && wall.classList.contains('w-scroll') === (n > 6) && !/w-(one|line|fine)\b/.test(wall.className) && Object.keys(R.A.spot).length === teams && R.items.spot.length === teams && R.total.every(x => x >= 3), [R.n, R.live.length, wall.className, R.items.piles.length]);
    t.restore({ screen: 'stage-spot-hunt-reveal' });
    { const sw = w.Host.el.querySelector('.wall');
      check('a room of ' + n + ': one answer from each team, in a list that scrolls once there are more than twelve', sw.querySelectorAll('.wcard').length === teams && sw.classList.contains('w-scroll') === (teams > 12) && (teams <= 12 || (sw.classList.contains('w-small') && sw.style.getPropertyValue('--cols') === '3' && sw.tabIndex === 0 && /20 answers\. Scroll/.test(sw.getAttribute('aria-label')))) && !sw.classList.contains('w-tiny'), sw.className); }
    t.restore({ screen: 'stage-close-drum' });
    check('a room of ' + n + ': the scoreboard is every team\'s own lights, at most five rows', w.Host.R.standing().length === teams && w.Host.el.querySelectorAll('.rrow').length === Math.min(5, teams) && w.Host.R.standing()[0].n >= 10 && w.Host.R.standing()[0].n < 12 + 3 * teams, [w.Host.R.standing()[0], w.Host.el.querySelectorAll('.rrow').length]);
    t.restore({ screen: 'stage-find-team-reveal' });
    check('a room of ' + n + ': the team slide shows every team, with names up to forty people and lights beyond', w.Host.el.querySelectorAll('.tcell').length === teams && !!w.Host.el.querySelector('.tgrid .tm ' + (n <= 40 ? 'span:not(.lan)' : '.lan')) && w.Host.el.querySelector('.tgrid').classList.contains('tg-d') === (n > 40), w.Host.el.querySelector('.tgrid').className);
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
  await until(() => /1 of 78/.test(body()), 2000);
  check('the notes window opens on the slide the deck is on, with the script, Back and Next', nw.App.role === 'notes' && /1 of 78 · Welcome/.test(body()) && /Welcome, everyone/.test(body()) && /For you/.test(body()) && !!q(nd, '[data-act=n-back]') && !!q(nd, '[data-act=n-next]'), body().slice(0, 120));
  click(nw, q(nd, '[data-act=n-next]')); await until(() => w.Host.i === 1 && /2 of 78/.test(body()), 2000);
  check('Next in the notes window moves the deck, and the notes follow', w.Host.i === 1 && /2 of 78/.test(body()));
  w.jump(w.IX.join); await until(() => w.Host.R && w.Host.R.n === 14, 3000);
  key(w, 'ArrowRight'); await sleep(30); key(w, 'ArrowRight'); await until(() => w.Host.R.N === 4 && w.Host.R.loose.length === 0, 3000);
  w.jump(w.IX['pond-ask']); await until(() => w.Host.R.count('pond') === 14, 3000);
  w.jump(w.IX['pond-reveal']); await until(() => /had the closest call, with an average guess of [A-Z][a-z]+ \d+\./.test(body()), 3000);
  { const t = w.Host.R.win.pond.t, line = w.Host.R.teams[t].name + ' had the closest call, with an average guess of ' + w.dayName(w.Host.R.avg.pond[t]) + '.';
    check('on the pond\'s answer, the notes name the closest team and its average guess', t >= 0 && body().includes(line) && !/\[Team name\]|\[their guess\]/.test(body()), [line, body().slice(0, 200)]); }
  const lone = load(HOSTED + '#drive&r=notes', { live: false }), lw = lone.window;
  check('a browser that cannot link the two windows says so, and no longer points at a panel that is gone', /can’t link the two windows/.test(lw.document.body.textContent) && !/Press N/.test(lw.document.body.textContent));
  w.clearInterval(w.Host.pollT); w.clearInterval(w.Host.tickT);
}

/* ================= 10. the feedback hook ================= */
{
  const d = load(HOSTED + '?feedback=K7QX2M'), w = d.window, t = w.EPKit.tool;
  const secs = t.sections(), all = secs.reduce((a, s) => a.concat(s.screens), []);
  check('the hook names the tool and lists every screen once', t.id === 'reimagine-work' && new Set(all).size === all.length && all.length >= 150 && secs[0].name === 'Set up' && secs.some(s => s.name === 'On a device') && !all.some(x => /trav/.test(x)), all.length);
  check('every slide, every step of a slide and every phone screen of an activity has a screen', w.DECK.every(x => { const c = x.cue || {}, cap = c.tk ? 1 : 0; return all.includes('stage-' + x.id) && (!c.tk || all.includes('stage-' + x.id + '-open')) && (!((c.steps || 0) > cap) || all.includes('stage-' + x.id + '-reveal')) && (!c.a || c.a === 'join' || c.a === 'team' || (all.includes('phone-' + c.a) && (!c.tk || all.includes('phone-' + c.a + '-talk')))); }) && ['phone-team-wait', 'phone-team-pick', 'phone-team'].every(s => all.includes(s)));
  let ok = true; const bad = [];
  for (const sc of all) { let r = false; try { r = t.restore({ screen: sc, settings: {} }); } catch (e) { bad.push(sc + ' threw ' + e.message); ok = false; continue; } if (r !== true || t.screen() !== sc) { ok = false; bad.push(sc + ' -> ' + t.screen()); } }
  check('every screen rebuilds with made-up content, and names itself', ok, bad.slice(0, 8));
  t.restore({ screen: 'phone-piles', settings: {} });
  check('a phone takes the morning of the part it is in', /\bday\b/.test(q(d, '#p-ph').className) && /\bpt2\b/.test(q(d, '#p-ph').className), q(d, '#p-ph').className);
  t.restore({ screen: 'phone-peak', settings: {} });
  { const labs = w.document.querySelectorAll('#p-main .peaklabs button'); if (labs[3]) click(w, labs[3]);
    check('Build a peak has one selector: the five moments under the line', labs.length === 5 && !q(d, '#p-main .row') && labs[3].getAttribute('aria-pressed') === 'true' && w.document.querySelectorAll('#p-main .peaklabs [aria-pressed=true]').length === 1); }
  t.restore({ screen: 'phone-ped', settings: {} });
  { const tr = q(d, '#p-main .track'), bub = () => q(d, '#p-main .track u b').textContent, go = q(d, '#p-main .go'); const b0 = bub();
    for (let i = 0; i < 3; i++) click(w, q(d, '#p-main [data-act=less]')); const b1 = bub(); for (let i = 0; i < 3; i++) click(w, q(d, '#p-main [data-act=more]'));
    check('a range is a slider with its value above the knob and a step button at each end', b0 === 'Some of each' && b1 === 'Mostly the pedestal' && bub() === b0 && q(d, '#p-main [data-act=less]').textContent === 'The pedestal' && q(d, '#p-main [data-act=more]').textContent === 'The monkey' && tr.getAttribute('role') === 'slider' && !go.disabled, [b0, b1]); }
  t.restore({ screen: 'phone-pond', settings: {} });
  { const wh = w.document.querySelectorAll('#p-main .wheel');
    check('a date is two wheels, a month and a day, starting on January 1, and a short month pulls the day back', wh.length === 2 && wh[0].children.length === 12 && wh[1].children.length === 31 && q(d, '#p-main .big').textContent === 'January 1' && q(d, '#p-main .go').disabled && (() => { click(w, wh[1].children[30]); const on = !q(d, '#p-main .go').disabled; click(w, wh[0].children[1]); return on && q(d, '#p-main .big').textContent === 'February 28'; })(), q(d, '#p-main .big').textContent);
    t.restore({ screen: 'phone-pond', settings: {} });
    { const g = q(d, '#p-main .go'), w0 = w.document.querySelector('#p-main .wheel'); const off = g.disabled; click(w, w0.children[0]);
      check('the picker opens on January 1, and nothing can be sent until the person has touched a wheel, even to choose January 1', off && !g.disabled && q(d, '#p-main .big').textContent === 'January 1'); click(w, w.document.querySelectorAll('#p-main .wheel')[1].children[30]); click(w, w.document.querySelectorAll('#p-main .wheel')[0].children[1]); }
    wh[0].scrollTop = 0; wh[0].dispatchEvent(new w.Event('scroll'));
    check('a wheel that the browser scrolls on its own keeps the date that was chosen', q(d, '#p-main .big').textContent === 'February 28' && wh[0].scrollTop === 44); }
  check('an unknown screen is refused', t.restore({ screen: 'stage-nope' }) === false && t.restore({}) === false && t.restore({ screen: 'stage-pond-ask-open' }) === false);
  check('in feedback mode, the links the page makes keep the tester code', w.fbQuery() === '?feedback=K7QX2M' && (() => { w.Net.code = 'ABCDEF'; w.Net.key = 'k'; return w.joinLink() === HOSTED + '?feedback=K7QX2M#c=ABCDEF&k=k&r=pax' && w.hostLink().includes('?feedback=K7QX2M#c=') && w.setupLink().includes('?feedback=K7QX2M#setup='); })());
  check('the page carries the noindex tag, the kit line and no secrets', /<meta name="robots" content="noindex, nofollow">/.test(html) && html.includes('<script src="/pt/assets/kit/feedback.js" defer></script>') && !/sk-ant-|api[_-]?key|FEEDBACK_KEY/i.test(html));
  check('the page has no em or en dashes in what it says', !/[–—]/.test(html));
  check('every field a phone types into is at least 16 pixels, so no phone zooms in on it', /\.ph input\[type=text\],\.ph textarea\{[^}]*font:16px/.test(html));
}

/* ================= 11. the saved copy script (sw.js), run on its own ================= */
/* A service worker cannot run in jsdom, so its file runs here in a small stand-in for the browser: a made-up
   network, and a made-up set of saved files. The same rules are also checked in a real browser before a release. */
{
  const SITE = 'https://ep.github.io', PAGE = SITE + '/pt/reimagine-work/';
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
  const quick = swjs.replace('WAIT_MS = 4000', 'WAIT_MS = 60'), ver = (swjs.match(/var VERSION = "([a-f0-9]{10})"/) || [])[1], MINE = 'rw-' + ver;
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
  const alone = [await A.ask('https://pt.example.workers.dev/api/state?tool=reimagine&code=ABCDEF'), await A.ask(PAGE, 'POST'), await A.ask(SITE + '/pt/field-tools/pair-poll/'), await A.ask(SITE + '/pt/reimagine-work/sw.js'), await A.ask('https://example.com/img/dawn.jpg')];
  check('saved copy: the worker, anything sent, other pt pages, its own file and other sites are never touched', alone.every(x => x === null) && A.hits.length === 0, A.hits);
  /* the list the page sends */
  A.net = async u => new Response('got ' + u); A.hits.length = 0; A.how.length = 0;
  const said = await A.tell({ save: ['./', '/pt/assets/kit/feedback.js', 'img/dawn.jpg?h=22222222', 'img/ridge.jpg?h=33333333', 'img/curve.jpg?h=44444444', 'https://example.com/x.jpg', '/pt/other/'] });
  check('saved copy: sent the list for a session, it fetches only what is missing and reports the count', said.length === 1 && said[0].saved === 5 && said[0].of === 5 && said[0].version === ver && A.hits.length === 2 && A.how.slice().sort().join() === 'default,no-store' && A.saved(MINE).has(PAGE + 'img/curve.jpg?h=44444444') && A.saved(MINE).has(SITE + '/pt/assets/kit/feedback.js'), [said, A.hits]);
  /* a new version clears the old one; other sites' files are not ours to clear */
  A.stores.set('rw-0000000000', new Map([['x', 1]])); A.stores.set('someone-else', new Map([['x', 1]]));
  await A.activate();
  check('saved copy: a new version throws away the old copy and nothing else', !A.stores.has('rw-0000000000') && A.stores.has(MINE) && A.stores.has('someone-else') && A.claimed && !A.gone, [...A.stores.keys()]);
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
