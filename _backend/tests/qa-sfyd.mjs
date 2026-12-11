/* qa-sfyd.mjs: jsdom harness for speak-for-your-data/index.html (Speak for Your Data).
   Runs the facilitator page and several participants against the real pt worker code (fake database):
   starting a session, the one survey link and its QR (decoded with jsQR), answering, the live Summary
   and Data tabs, the numbers against the original summary sheet, Copy and the three downloads (the
   Excel file is unzipped and read back), what the code alone can and cannot do, junk under the open
   path, reloads, changing an answer, ending with undo, the sample-data mode with no network, the
   polling cadence, the feedback screens, and the 7-day sweep.
   Run: node _backend/tests/qa-sfyd.mjs   (needs: npm install jsdom jsqr) */
import { JSDOM } from 'jsdom';
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import worker from '../pt-worker.js';
import { FakeDB } from './fake-db.mjs';
const require = createRequire(import.meta.url);
const jsQR = require('jsqr');

const here = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(here, '../../speak-for-your-data/index.html'), 'utf8');
let failures = 0;
function check(name, cond, detail){ console.log((cond?'PASS  ':'FAIL  ')+name+(!cond && detail ? '  :: '+detail : '')); if (!cond) failures++; }
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, ms){ const t0=Date.now(); while (Date.now()-t0 < (ms||4000)){ try{ if (fn()) return true; }catch(e){} await sleep(15); } return false; }
const HOSTED = 'https://ep.github.io/pt/speak-for-your-data/';
const TOOL = 'sfyd';
/* the worker's own gated list (it names this tool), and the same list without it for the ungated check */
const gatedDefault = fs.readFileSync(path.join(here, '../pt-worker.js'), 'utf8').match(/var GATED_TOOLS_DEFAULT = '([^']*)'/)[1];
const env = { DB: FakeDB() };
const ungated = { DB: FakeDB(), GATED_TOOLS: gatedDefault.split(',').filter(t => t !== TOOL).join(',') };
const errors = [];
let fetchesInSample = 0;
function mockFetch(win, E){ win.fetch = async function(url, init){ init = init || {}; win.calls.push(String(url)); const req = new Request(String(url), { method:init.method||'GET', headers:Object.assign({ Origin:'https://ep.github.io' }, init.headers||{}), body:init.body }); return worker.fetch(req, E || env); }; }
const doms = [];
const fast = 'App.pollMs=40; App.pollMax=40; App.idle1=40; App.idle2=40; App.idle3=40; App.retryMs=5; App.advMs=10; App.endMs=250; App.anim=false;';
function load(url, opts){
  opts = opts || {};
  const d = new JSDOM(html, { runScripts:'dangerously', pretendToBeVisual:true, url, beforeParse(window){
    window.calls = []; window.saved = []; window.copied = [];
    if (opts.seed) Object.keys(opts.seed).forEach(k=>window.localStorage.setItem(k, opts.seed[k]));
    if (opts.live !== false) mockFetch(window, opts.env); else window.fetch = async () => { fetchesInSample++; throw new Error('no network with sample data'); };
    Object.defineProperty(window.navigator, 'clipboard', { value:{ writeText:(t)=>{ window.copied.push(t); return Promise.resolve(); } } });
    window.URL.createObjectURL = (b) => { window.saved.push({ blob:b }); return 'blob:x'; };
    window.URL.revokeObjectURL = () => {};
    window.HTMLAnchorElement.prototype.click = function(){ if (this.download) window.saved[window.saved.length-1].name = this.download; };
    window.HTMLCanvasElement.prototype.getContext = () => null;
    window.scrollTo = () => {};
    window.addEventListener('error', e => errors.push(String(e.message)));
  } });
  d.window.eval(fast);
  doms.push(d); return d;
}
function click(win, el){ el.dispatchEvent(new win.MouseEvent('click', { bubbles:true })); }
const $ = (d, id) => d.window.document.getElementById(id);
const painted = (d, id) => d.window.getComputedStyle($(d, id)).display !== 'none';
const onlyView = (d, id) => ['vStart','vConsole','vSurvey','vData','vRest'].every(v => painted(d, v) === (v === id));
const key = (code, p) => TOOL+':'+code+'|'+p;
function row(code, p, E){ const r = (E||env).DB._rows.get(key(code, p)); return r ? JSON.parse(r.value) : undefined; }
function ballots(code){ const out = []; env.DB._rows.forEach((v,k)=>{ if (k.indexOf(key(code,'ballot/'))===0) out.push(k.split('|')[1].slice(7)); }); return out; }
function put(code, id, value, updated){ env.DB._rows.set(key(code, 'ballot/'+id), { value: JSON.stringify(value), updated }); }
async function call(method, pathAndQuery, body, headers, E){
  const req = new Request('https://pt.armand-khambatta.workers.dev'+pathAndQuery, { method, headers:Object.assign({ Origin:'https://ep.github.io', 'Content-Type':'application/json' }, headers||{}), body: body ? JSON.stringify(body) : undefined });
  const res = await worker.fetch(req, E || env); return { status: res.status, data: await res.json() };
}
function visibleBtns(d, viewId){
  const doc = d.window.document;
  return [...doc.getElementById(viewId).querySelectorAll('.btn')].filter(b => { for (let n=b; n && n.nodeType===1; n=n.parentNode) if (n.classList.contains('hide')) return false; return true; });
}
const primaries = (d, viewId) => visibleBtns(d, viewId).filter(b => !b.classList.contains('sec') && !b.classList.contains('ghost'));
const sheetText = (d, hostId) => [...$(d, hostId).querySelectorAll('tbody tr')].map(tr => [...tr.querySelectorAll('td')].map(td => td.textContent));
/* the QR is drawn as SVG: solid finder squares and one dot per dark module */
function svgToMatrix(svg){
  const vb = svg.match(/viewBox="0 0 (\d+) (\d+)"/), total = parseInt(vb[1],10), quiet = 3, n = total - quiet*2;
  const m = Array.from({length:n}, () => new Array(n).fill(0));
  const rects = [...svg.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="(\d+)" height="(\d+)" rx="[\d.]+" fill="(#[0-9A-Fa-f]+)"/g)];
  for (const r of rects){ const x=parseFloat(r[1])-quiet, y=parseFloat(r[2])-quiet, w=parseInt(r[3],10), dark = r[5].toUpperCase()!=='#FFFFFF'; for (let dy=0;dy<w;dy++) for (let dx=0;dx<w;dx++) m[y+dy][x+dx]=dark?1:0; }
  const rad = 0.43;
  for (const dd of svg.matchAll(/M([\d.]+) ([\d.]+)a/g)){ const cx=parseFloat(dd[1])+rad, cy=parseFloat(dd[2]); m[Math.round(cy-0.5)-quiet][Math.round(cx-0.5)-quiet]=1; }
  return { size:n, modules:m };
}
function decodeMatrix(q){
  const scale=8, quiet=4, total=q.size+quiet*2, W=total*scale, data=new Uint8ClampedArray(W*W*4); data.fill(255);
  for (let r=0;r<q.size;r++) for (let c=0;c<q.size;c++){ if (!q.modules[r][c]) continue; for (let y=0;y<scale;y++) for (let x=0;x<scale;x++){ const px=((r+quiet)*scale+y)*W+((c+quiet)*scale+x); data[px*4]=0; data[px*4+1]=0; data[px*4+2]=0; } }
  const res = jsQR(data, W, W); return res ? res.data : null;
}
/* read a stored (uncompressed) zip back: name, bytes, and whether each file's checksum holds */
function unzip(u8){
  const buf = Buffer.from(u8), out = {}; let ok = true;
  const eocd = buf.lastIndexOf(Buffer.from([0x50,0x4b,0x05,0x06]));
  if (eocd < 0) return { ok:false, files:out };
  const n = buf.readUInt16LE(eocd+10); let at = buf.readUInt32LE(eocd+16);
  if (buf.readUInt32LE(eocd+12) + at !== eocd) ok = false;
  for (let i=0;i<n;i++){
    if (buf.readUInt32LE(at) !== 0x02014b50) { ok = false; break; }
    const method = buf.readUInt16LE(at+10), crc = buf.readUInt32LE(at+16), size = buf.readUInt32LE(at+24), nl = buf.readUInt16LE(at+28), off = buf.readUInt32LE(at+42);
    const name = buf.slice(at+46, at+46+nl).toString('utf8');
    if (buf.readUInt32LE(off) !== 0x04034b50 || method !== 0) ok = false;
    const lnl = buf.readUInt16LE(off+26), lel = buf.readUInt16LE(off+28), data = buf.slice(off+30+lnl+lel, off+30+lnl+lel+size);
    if ((zlib.crc32(data) >>> 0) !== crc || buf.readUInt32LE(off+14) !== crc) ok = false;
    out[name] = data.toString('utf8'); at += 46 + nl;
  }
  return { ok, files: out };
}
/* the original summary sheet, cell for cell: 17 people */
const ORIGINAL = [
  ['','','','CHANGE READINESS','','','','','','','','',''],
  ['','TOTAL','%','1 = Empty','','2 = Low','','3 = Neutral','','4 = Interested','','5 = Fired Up',''],
  ['PARTICIPANTS','17','100%','3','18%','4','24%','5','29%','2','12%','3','18%'],
  ['','','','','','','','','','','','',''],
  ['RESPONSES','','','','','','','','','','','',''],
  ['Clearer priorities','14','82%','3','','4','','3','','2','','2',''],
  ['Transparency on decisions','7','41%','1','','1','','2','','1','','2',''],
  ['Visibility into upcoming changes','2','12%','0','','0','','1','','0','','1',''],
  ["Communicate what's working/ not",'11','65%','3','','2','','3','','2','','1',''],
  ['Input into decisions','6','35%','0','','2','','2','','0','','2',''],
  ['Recognize & celebrate progress','0','0%','0','','0','','0','','0','','0',''],
  ['Support or Resources','8','47%','2','','2','','2','','1','','1',''],
  ["Clarity on what's expected of me",'3','18%','0','','1','','2','','0','','0','']
];
async function answer(d, e, picks, submit){
  const w = d.window, doc = w.document;
  await until(()=>painted(d,'vSurvey') && doc.querySelector('[data-e]'));
  click(w, doc.querySelector('[data-e="'+e+'"]'));
  await until(()=>doc.querySelector('[data-h]'));
  for (const p of picks) click(w, doc.querySelector('[data-h="'+p+'"]'));
  if (submit !== false) { click(w, $(d,'sSend')); await until(()=>painted(d,'vData')); }
}

(async function(){
  /* ---------- the file ---------- */
  check('noindex is set', html.includes('<meta name="robots" content="noindex, nofollow">'));
  check('no analytics', !/clarity\.ms|googletagmanager|gtag\(|hotjar/i.test(html));
  check('the shared favicon and the feedback kit load by absolute path', html.includes('/pt/assets/favicon/favicon.svg') && html.includes('<script src="/pt/assets/kit/feedback.js" defer>'));
  check('tool id sfyd, at most 12 characters, on the worker gated list, and the shared worker', /var TOOL_ID = "sfyd";/.test(html) && TOOL.length <= 12 && gatedDefault.split(',').includes(TOOL) && html.includes('var WORKER_URL = "https://pt.armand-khambatta.workers.dev"'));
  check('one file, well under 200 KB', html.length < 200000, String(html.length));
  const urls = [...html.matchAll(/https?:\/\/[^\s"'<>)]+/g)].map(m=>m[0]).filter(u=>!/^https?:\/\/(pt\.armand-khambatta\.workers\.dev|ep\.github\.io\/pt|fonts\.googleapis\.com|fonts\.gstatic\.com|www\.w3\.org|schemas\.openxmlformats\.org)/.test(u));
  check('talks only to the worker, the fonts and its own site', urls.length===0, urls.slice(0,3).join(' '));
  check('no em dashes or en dashes in anything people read', !/[—–]/.test(html));
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
  let compiled = true; try { scripts.forEach(s => new vm.Script(s)); } catch(e){ compiled = false; }
  check('every script block compiles', compiled && scripts.length === 2);
  const lsUses = [...html.matchAll(/localStorage\.\w+\(/g)].length, lsGuarded = [...html.matchAll(/try \{ (?:return )?localStorage\.\w+\(/g)].length;
  check('every storage access is guarded', lsUses === 3 && lsGuarded === 3, lsUses+' uses, '+lsGuarded+' guarded');
  check('the house look: Montserrat and Georgia on warm paper, the sheet in plain Arial', /family=Montserrat/.test(html) && /Georgia/.test(html) && /#FBF8F3/i.test(html) && /table\.grid\{[^}]*Arial/.test(html));
  check('participants get no forward button beyond Submit', !/>Next<|>Skip<|>Finish<|>Begin</.test(html));
  check('reduced motion stops all animation', /prefers-reduced-motion:reduce\)\{\*\{animation:none !important;transition:none !important;\}\}/.test(html));

  /* ---------- start: the published page ---------- */
  const host = load(HOSTED); const hw = host.window, hdoc = hw.document;
  await until(()=>painted(host,'vStart'));
  check('the start page is the only thing painted', onlyView(host, 'vStart'));
  check('one primary on the start page: Start a session', primaries(host,'vStart').length===1 && primaries(host,'vStart')[0].id==='stGo');
  check('nothing is created by opening the page', env.DB._rows.size === 0);

  /* a worker that does not gate the tool yet starts nothing */
  const hu = load(HOSTED, { env: ungated }); await until(()=>painted(hu,'vStart'));
  click(hu.window, $(hu,'stGo'));
  await until(()=>/switched on/.test($(hu,'stErr').textContent));
  check('an ungated worker starts no session and says so', /aren't switched on/.test($(hu,'stErr').textContent) && ungated.DB._rows.size === 0 && onlyView(hu,'vStart'));

  click(hw, $(host,'stGo'));
  await until(()=>painted(host,'vConsole'));
  const code = hw.App.code, sk = hw.App.key;
  check('starting opens the facilitator page with an eight-letter code and a key', onlyView(host,'vConsole') && /^[A-HJKMNP-Z]{8}$/.test(code) && /^[A-Za-z0-9]{24}$/.test(sk), code);
  check('the session is open on the server for answers only', row(code,'_sk')===sk && JSON.stringify(row(code,'_open'))==='["ballot"]');
  check('the facilitator link (code and key) is in the address', hw.location.hash === '#c='+code+'&k='+sk);
  const joinLink = HOSTED+'#c='+code;
  check('the survey link carries the code and never the key', $(host,'joinLink').textContent === joinLink && !$(host,'join').innerHTML.includes(sk));
  check('the QR code decodes to the survey link', decodeMatrix(svgToMatrix($(host,'qr').innerHTML)) === joinLink);
  click(hw, $(host,'copyJoin')); await sleep(20);
  check('Copy link copies the survey link', hw.copied[hw.copied.length-1] === joinLink && $(host,'copyJoin').textContent === 'Copied');
  click(hw, $(host,'copyHost')); await sleep(20);
  check('Copy facilitator link copies the link with the key', hw.copied[hw.copied.length-1] === HOSTED+'#c='+code+'&k='+sk);
  check('one primary on the facilitator page: Copy link', primaries(host,'vConsole').length===1 && primaries(host,'vConsole')[0].id==='copyJoin');
  check('the facilitator page says when the data goes', /deleted about a week after the last one/.test($(host,'cHint').textContent));
  await until(()=>$(host,'cCount').textContent==='No responses yet');
  check('an empty session reads "No responses yet" with a sheet of zeros', $(host,'cCount').textContent==='No responses yet' && sheetText(host,'cSheet')[2].join('|')==='PARTICIPANTS|0|0%|0|0%|0|0%|0|0%|0|0%|0|0%');
  click(hw, $(host,'qrBtn'));
  check('the code opens full screen, in words for the room, and Escape closes it', painted(host,'qrBig') && decodeMatrix(svgToMatrix($(host,'qrBigCode').innerHTML)) === joinLink && /Scan to take the survey/.test($(host,'qrBig').textContent));
  hdoc.dispatchEvent(new hw.KeyboardEvent('keydown', { key:'Escape', bubbles:true }));
  check('Escape closes the full-screen code and focus returns to it', !painted(host,'qrBig') && hdoc.activeElement===$(host,'qrBtn'));

  /* ---------- a participant answers ---------- */
  const p1 = load(joinLink); const w1 = p1.window, doc1 = w1.document;
  await until(()=>painted(p1,'vSurvey'));
  check('the survey link opens the first question and nothing else', onlyView(p1,'vSurvey') && /how's your energy\?/.test($(p1,'sBody').textContent) && doc1.querySelectorAll('[data-e]').length===5);
  check('participants see the survey name in the tab, never the tool name', doc1.title==='Change Readiness Survey' && !/Speak for Your Data/.test(doc1.getElementById('vSurvey').textContent));
  check('the first question has no button to press: a tap is the answer', visibleBtns(p1,'vSurvey').length===0);
  check('an open survey page does not poll', (await (async()=>{ const n=w1.calls.length; await sleep(160); return w1.calls.length===n; })()));
  click(w1, doc1.querySelector('[data-e="2"]'));
  await until(()=>doc1.querySelector('[data-h]'));
  check('a tap on the first question moves to the second', /What would help you most right now\?/.test($(p1,'sBody').textContent) && /Pick your top 3\./.test($(p1,'sBody').textContent) && doc1.querySelectorAll('[data-h]').length===8);
  check('Submit waits for three picks', $(p1,'sSend').disabled && $(p1,'sPick').textContent==='0 of 3');
  click(w1, doc1.querySelector('[data-h="3"]')); click(w1, doc1.querySelector('[data-h="0"]'));
  check('two picks: still waiting', $(p1,'sSend').disabled && $(p1,'sPick').textContent==='2 of 3');
  click(w1, doc1.querySelector('[data-h="1"]'));
  check('three picks: Submit is ready, the rest step back', !$(p1,'sSend').disabled && $(p1,'sPick').textContent==='3 of 3' && doc1.querySelectorAll('.opt.off[aria-disabled="true"]').length===5);
  click(w1, doc1.querySelector('[data-h="6"]'));
  check('a fourth pick is refused', w1.App.draft.h.length===3 && doc1.querySelector('[data-h="6"]').getAttribute('aria-pressed')==='false');
  click(w1, doc1.querySelector('[data-h="1"]')); click(w1, doc1.querySelector('[data-h="6"]'));
  check('a pick can be swapped', w1.App.draft.h.slice().sort().join()==='0,3,6' && doc1.querySelector('[data-h="6"]').getAttribute('aria-pressed')==='true');
  click(w1, $(p1,'sBack'));
  check('Back returns to the first question with the answer kept', doc1.querySelector('[data-e="2"]').getAttribute('aria-pressed')==='true');
  click(w1, doc1.querySelector('[data-e="2"]')); await until(()=>doc1.querySelector('[data-h]'));
  check('the picks survive going back', w1.App.draft.h.length===3 && primaries(p1,'vSurvey').length===1 && primaries(p1,'vSurvey')[0].id==='sSend');
  click(w1, $(p1,'sSend'));
  await until(()=>painted(p1,'vData'));
  const id1 = w1.App.me;
  check('Submit writes one row of choices and nothing else', ballots(code).length===1 && JSON.stringify(row(code,'ballot/'+id1))==='{"e":2,"h":[0,3,6]}' && /^[a-z0-9]{10}$/.test(id1));
  check('the same page becomes the data', onlyView(p1,'vData') && $(p1,'dCount').textContent==='1 response' && sheetText(p1,'dSheet')[2][1]==='1');
  check('the answer rides the address and is remembered on this screen', w1.location.hash==='#c='+code+'&me='+id1 && w1.localStorage.getItem('sfyd-me-'+code)===id1);
  await until(()=>$(host,'cCount').textContent==='1 response');
  check('the facilitator sees it arrive without reloading', $(host,'cCount').textContent==='1 response' && sheetText(host,'cSheet')[5].slice(0,3).join('|')==='Clearer priorities|1|100%');

  /* ---------- reloads and second screens ---------- */
  const p1b = load(joinLink+'&me='+id1);
  await until(()=>painted(p1b,'vData'));
  check('a reload lands on the data, not the survey again', onlyView(p1b,'vData') && ballots(code).length===1);
  const p1c = load(joinLink, { seed: { ['sfyd-me-'+code]: id1 } });
  await until(()=>painted(p1c,'vData'));
  check('the plain link on a screen that already answered lands on the data', onlyView(p1c,'vData'));
  const p2 = load(joinLink); const w2 = p2.window;
  await until(()=>painted(p2,'vSurvey'));
  click(w2, $(p2,'seeData'));
  await until(()=>painted(p2,'vData'));
  check('"Already answered? See the data" opens the data without writing a row', onlyView(p2,'vData') && ballots(code).length===1 && w2.location.hash==='#c='+code+'&v=data' && /^Haven't answered yet\?/.test($(p2,'changeBtn').textContent));
  const p2b = load(joinLink+'&v=data');
  await until(()=>painted(p2b,'vData'));
  check('that screen stays on the data after a reload', onlyView(p2b,'vData'));
  click(p2b.window, $(p2b,'changeBtn'));
  check('and it can still take the survey from there', onlyView(p2b,'vSurvey') && p2b.window.location.hash==='#c='+code && ballots(code).length===1);

  /* ---------- changing an answer ---------- */
  check('Change my answer is offered to the screen that answered', $(p1,'changeBtn').textContent==='Change my answer');
  click(w1, $(p1,'changeBtn'));
  await until(()=>painted(p1,'vSurvey'));
  check('it opens the survey with the old answer filled in', doc1.querySelector('[data-e="2"]').getAttribute('aria-pressed')==='true' && w1.App.draft.h.join()==='0,3,6' && !$(p1,'seeData'));
  click(w1, doc1.querySelector('[data-e="5"]')); await until(()=>doc1.querySelector('[data-h]'));
  click(w1, doc1.querySelector('[data-h="6"]')); click(w1, doc1.querySelector('[data-h="7"]')); click(w1, $(p1,'sSend'));
  await until(()=>painted(p1,'vData'));
  check('the change overwrites the same row', ballots(code).length===1 && JSON.stringify(row(code,'ballot/'+id1))==='{"e":5,"h":[0,3,7]}' && w1.App.me===id1);
  await until(()=>sheetText(host,'cSheet')[2][11]==='1');
  check('the facilitator sees the changed answer', sheetText(host,'cSheet')[2][11]==='1' && $(host,'cCount').textContent==='1 response');

  /* ---------- what the code alone can and cannot do ---------- */
  let r = await call('POST','/api/clear',{ tool:TOOL, code });
  check('the code alone cannot delete the session', r.status===401 && ballots(code).length===1);
  r = await call('POST','/api/set',{ tool:TOOL, code, path:'meta/x', value:1 });
  check('the code alone cannot write outside the answers', r.status===401);
  r = await call('GET','/api/state?tool='+TOOL+'&code='+code);
  check('a read with the code never returns the key', r.status===200 && !JSON.stringify(r.data).includes(sk));
  r = await call('GET','/api/state?tool='+TOOL+'&code='+code, null, { 'X-Session-Key':'wrongwrongwrong' });
  check('a wrong key is refused', r.status===401);

  /* junk under the open path is ignored and never drawn */
  const junk = [['zzzzzz1',{e:9,h:[0,1,2]}],['zzzzzz2','<img src=x onerror=alert(1)>'],['zzzzzz3',{e:2,h:[1,1,2]}],['zzzzzz4',{e:2,h:[0,1]}],['zzzzzz5',{e:'2',h:[0,1,2]}],['zzzzzz6',{e:2,h:[0,1,8]}],['zzzzzz7',null],['zzzzzz8',[1,2,3]],['zzzzzz9',{e:2.5,h:[0,1,2]}]];
  for (const j of junk) await call('POST','/api/set',{ tool:TOOL, code, path:'ballot/'+j[0], value:j[1] });
  await sleep(200);
  check('malformed rows are not counted', $(host,'cCount').textContent==='1 response' && hw.App.rows.length===1);
  check('nothing from a row is ever drawn as markup', !hdoc.querySelector('#cSheet img') && !/onerror/.test($(host,'cSheet').innerHTML));
  junk.forEach(j => env.DB._rows.delete(key(code,'ballot/'+j[0])));

  /* ---------- the numbers: the original sheet's 17 answers ---------- */
  env.DB._rows.delete(key(code,'ballot/'+id1));
  const t0 = new Date(2026, 10, 6, 11, 9, 37).getTime();
  hw.DEMO.forEach((d,i)=>put(code, 'pax'+String(i+10)+'abcd', { e:d[0], h:d[1] }, t0 + d[2]*1000));
  await until(()=>$(host,'cCount').textContent==='17 responses');
  const model = hw.textRows(hw.summaryGrid(hw.App.rows));
  check('17 answers give the original summary sheet, cell for cell', JSON.stringify(model)===JSON.stringify(ORIGINAL), JSON.stringify(model.find((r,i)=>JSON.stringify(r)!==JSON.stringify(ORIGINAL[i]))));
  const drawn = sheetText(host,'cSheet');
  check('the page draws those same cells', drawn.length===13 && drawn[2].join('|')===ORIGINAL[2].join('|') && drawn[8].join('|')===ORIGINAL[8].join('|') && drawn[0].length===4 && drawn[0][3]==='CHANGE READINESS');
  check('the sheet has its letters and row numbers', [...$(host,'cSheet').querySelectorAll('thead th')].map(t=>t.textContent).join('')==='ABCDEFGHIJKLM' && $(host,'cSheet').querySelectorAll('tbody th.rh').length===13);
  check('the labels keep the original sheet\'s wording, mismatches and all', model[1][3]==='1 = Empty' && model[1][9]==='4 = Interested' && model[11][0]==='Support or Resources');
  click(hw, $(host,'cSheet').querySelector('[data-tab="data"]'));
  const dataRows = sheetText(host,'cSheet');
  check('the Data tab lists every answer in the order it arrived', dataRows.length===18 && dataRows[1].join('|')==='11/6/2026 11:09:37|2 - Running low|Clearer priorities - knowing what matters most, More transparency and clarity on the "why" behind decisions, More honest communication about what\'s working/ not working' && dataRows[17][0]==='11/6/2026 11:10:31' && dataRows[17][1]==='3 - Neutral / holding steady');
  check('its header row is the two questions', dataRows[0][0]==='Timestamp' && /how's your energy\?$/.test(dataRows[0][1]) && /^What would help you most right now\?/.test(dataRows[0][2]) && /Pick your top 3\.$/.test(dataRows[0][2]));
  check('the tab buttons say which one is showing', $(host,'cSheet').querySelector('[data-tab="data"]').getAttribute('aria-pressed')==='true' && $(host,'cSheet').querySelector('[data-tab="summary"]').getAttribute('aria-pressed')==='false');

  /* ---------- Copy and the downloads ---------- */
  const csvD = hw.csvText(hw.dataGrid(hw.App.rows)), linesD = csvD.split('\r\n');
  check('the Data CSV: a byte-order mark, quoted commas, one line per answer', csvD.charCodeAt(0)===0xFEFF && csvD.split('\r\n11/6/2026').length===18 && /^11\/6\/2026 11:09:46,3 - Neutral \/ holding steady,"Clearer priorities - knowing what matters most, More transparency and clarity on the ""why"" behind decisions, /.test(linesD.find(l=>l.indexOf('11:09:46')>-1)));
  click(hw, $(host,'cSheet').querySelector('[data-x="csv"]'));
  check('CSV downloads the tab that is showing', hw.saved.length===1 && /^change-readiness-data-\d{4}-\d\d-\d\d\.csv$/.test(hw.saved[0].name), hw.saved[0] && hw.saved[0].name);
  click(hw, $(host,'cSheet').querySelector('[data-tab="summary"]'));
  const csvS = hw.csvText(hw.summaryGrid(hw.App.rows));
  check('the Summary CSV is the sheet with its blanks', csvS.split('\r\n')[2]==='PARTICIPANTS,17,100%,3,18%,4,24%,5,29%,2,12%,3,18%' && csvS.split('\r\n')[0]==='﻿,,,CHANGE READINESS,,,,,,,,,' && csvS.split('\r\n')[3]===',,,,,,,,,,,,');
  click(hw, $(host,'cSheet').querySelector('[data-x="csv"]'));
  check('and it downloads as the summary', /^change-readiness-summary-/.test(hw.saved[1].name));
  click(hw, $(host,'cSheet').querySelector('[data-x="copy"]')); await sleep(20);
  check('Copy puts the showing tab on the clipboard, tab-separated', hw.copied[hw.copied.length-1].split('\n')[2]==='PARTICIPANTS\t17\t100%\t3\t18%\t4\t24%\t5\t29%\t2\t12%\t3\t18%' && $(host,'cSheet').querySelector('[data-x="copy"] .lb').textContent==='Copied');
  check('the Copy button keeps its icon while it says Copied', !!$(host,'cSheet').querySelector('[data-x="copy"] svg'));
  const page = hw.htmlDoc();
  check('the HTML download is both tabs as plain tables, no script, grey fills and borders kept', !/<script/i.test(page) && (page.match(/<table/g)||[]).length===2 && /background:#B7B7B7/.test(page) && /border:1px solid #000000/.test(page) && />PARTICIPANTS</.test(page) && /11\/6\/2026 11:10:31/.test(page) && /colspan="10"/.test(page));
  click(hw, $(host,'cSheet').querySelector('[data-x="html"]')); click(hw, $(host,'cSheet').querySelector('[data-x="xlsx"]'));
  check('HTML and Excel download with their names', /^change-readiness-survey-.*\.html$/.test(hw.saved[2].name) && /^change-readiness-survey-.*\.xlsx$/.test(hw.saved[3].name));
  const z = unzip(hw.xlsxBytes()), zf = z.files;
  check('the Excel file is a sound zip with the seven parts a workbook needs', z.ok && ['[Content_Types].xml','_rels/.rels','xl/workbook.xml','xl/_rels/workbook.xml.rels','xl/styles.xml','xl/worksheets/sheet1.xml','xl/worksheets/sheet2.xml'].every(n=>typeof zf[n]==='string') && Object.keys(zf).length===7 && Object.keys(zf)[0]==='[Content_Types].xml');
  const parse = x => new hw.DOMParser().parseFromString(x, 'application/xml');
  check('every part is well-formed XML', Object.keys(zf).every(n => !parse(zf[n]).getElementsByTagName('parsererror').length));
  const s1 = parse(zf['xl/worksheets/sheet1.xml']), s2 = parse(zf['xl/worksheets/sheet2.xml']);
  const cell = (docx, ref) => [...docx.getElementsByTagName('c')].find(c=>c.getAttribute('r')===ref);
  const val = c => c ? (c.getElementsByTagName('v')[0] ? c.getElementsByTagName('v')[0].textContent : c.getElementsByTagName('t')[0] ? c.getElementsByTagName('t')[0].textContent : '') : undefined;
  check('the workbook has a Summary sheet and a Data sheet', [...parse(zf['xl/workbook.xml']).getElementsByTagName('sheet')].map(s=>s.getAttribute('name')).join()==='Summary,Data');
  check('Summary: numbers are numbers, shares are percentages, the title is merged', val(cell(s1,'B3'))==='17' && !cell(s1,'B3').getAttribute('t') && Math.abs(parseFloat(val(cell(s1,'C6')))-14/17)<1e-9 && cell(s1,'C6').getAttribute('s')==='7' && val(cell(s1,'D1'))==='CHANGE READINESS' && s1.getElementsByTagName('mergeCell')[0].getAttribute('ref')==='D1:M1' && val(cell(s1,'A9'))==="Communicate what's working/ not" && val(cell(s1,'J2'))==='4 = Interested');
  const serial = ms => (ms - new Date(ms).getTimezoneOffset()*60000)/86400000 + 25569;
  check('Data: 18 rows, real date-times, the answers as text', s2.getElementsByTagName('row').length===18 && Math.abs(parseFloat(val(cell(s2,'A2')))-serial(t0))<1e-9 && cell(s2,'A2').getAttribute('s')==='8' && val(cell(s2,'B2'))==='2 - Running low' && /"why"/.test(val(cell(s2,'C2'))));
  const sty = parse(zf['xl/styles.xml']);
  check('the styles carry the grey fill, the borders, bold, and the date format', sty.getElementsByTagName('xf').length===11 && /FFB7B7B7/.test(zf['xl/styles.xml']) && /style="thin"/.test(zf['xl/styles.xml']) && /<b\/>/.test(zf['xl/styles.xml']) && /m\/d\/yyyy\\ h:mm:ss/.test(zf['xl/styles.xml']));
  check('all four actions are offered on the published page, with no note', $(host,'cSheet').querySelectorAll('.act').length===4 && !$(host,'cSheet').querySelector('.dlnote'));

  /* ---------- a participant's data page shows the same ---------- */
  const p3 = load(joinLink+'&v=data'); const w3 = p3.window;
  await until(()=>$(p3,'dCount').textContent==='17 responses');
  check('a participant sees the same summary', JSON.stringify(w3.textRows(w3.summaryGrid(w3.App.rows)))===JSON.stringify(ORIGINAL) && sheetText(p3,'dSheet')[2].join('|')===ORIGINAL[2].join('|'));
  check('the data page has no filled button and no facilitator controls', primaries(p3,'vData').length===0 && !$(p3,'vData').querySelector('#endBtn') && !/Speak for Your Data/.test($(p3,'vData').textContent));
  check('a participant can copy and download too', $(p3,'dSheet').querySelectorAll('.act').length===4);
  const reads0 = env.DB._reads.n; await w3.readState(); const cost = env.DB._reads.n - reads0;
  check('one read touches the answers and the two internal rows, nothing more', cost===19, String(cost));
  const before = sheetText(p3,'dSheet').length; const gw = $(p3,'dSheet').querySelector('.gridwrap'); const tbl = gw.firstChild;
  await sleep(200);
  check('nothing is redrawn while nothing changes', gw.firstChild===tbl && sheetText(p3,'dSheet').length===before);
  await answer(load(joinLink), 4, [2,4,5]);
  await until(()=>$(p3,'dCount').textContent==='18 responses');
  check('a new answer redraws every open page', $(p3,'dCount').textContent==='18 responses' && sheetText(p3,'dSheet')[10].slice(0,2).join('|')==='Recognize & celebrate progress|1' && gw.firstChild!==tbl);

  /* ---------- cadence ---------- */
  w3.eval('App.pollMs=2500; App.pollMax=12000; App.idle1=6000; App.idle2=15000; App.idle3=30000;');
  const cad = (n, idleMs, role) => { w3.App.rows = new Array(n).fill(0); w3.App.lastChange = Date.now()-idleMs; const was = w3.App.role; if (role) w3.App.role = role; const v = []; for (let i=0;i<40;i++) v.push(w3.cadence()); w3.App.role = was; return [Math.min(...v), Math.max(...v)]; };
  let c = cad(20, 0); check('a room of 20 reads about every 2.5 seconds, with jitter', c[0]>=2125 && c[1]<=2875 && c[1]>c[0], c.join());
  c = cad(60, 0); check('60 people: still the base cadence', c[0]>=2125 && c[1]<=2875);
  c = cad(200, 0); check('200 people: about every 6.4 seconds', c[0]>=5400 && c[1]<=7400, c.join());
  c = cad(400, 0); check('400 people: the 12-second ceiling', c[0]>=10200 && c[1]<=13800, c.join());
  c = cad(20, 90000); check('a minute with no new answers: about every 6 seconds', c[0]>=5100 && c[1]<=6900, c.join());
  c = cad(20, 6*60000); check('five quiet minutes: about every 15 seconds', c[0]>=12750 && c[1]<=17250, c.join());
  c = cad(20, 20*60000); check('fifteen quiet minutes: about every 30 seconds', c[0]>=25500 && c[1]<=34500, c.join());
  c = cad(20, 20*60000, 'host'); check('the facilitator page never slows past 6 seconds', c[0]>=5100 && c[1]<=6900, c.join());
  check('a hidden tab stops reading, and reads again when it returns', /visibilitychange/.test(html) && /if \(!App\.live \|\| App\.ended \|\| document\.hidden\) return;/.test(html));
  w3.eval(fast); w3.App.rows = []; w3.App.sig = null; w3.App.lastChange = Date.now(); w3.poll();

  /* ---------- a big room ---------- */
  const big = 'BIGGROOM'; await call('POST','/api/create',{ tool:TOOL, code:big, sk:'bigroomkey12345', open:['ballot'] });
  for (let i=0;i<400;i++) put(big, 'big'+String(1000+i)+'xyz', { e:(i%5)+1, h:[i%8,(i+1)%8,(i+3)%8] }, t0 + i*1000);
  const pb = load(HOSTED+'#c='+big+'&v=data'); await until(()=>$(pb,'dCount').textContent==='400 responses', 8000);
  click(pb.window, $(pb,'dSheet').querySelector('[data-tab="data"]'));
  check('400 answers draw as 401 rows and add up', sheetText(pb,'dSheet').length===401 && pb.window.textRows(pb.window.summaryGrid(pb.window.App.rows))[2][1]==='400' && pb.window.textRows(pb.window.summaryGrid(pb.window.App.rows))[2][3]==='80');
  check('the 400-answer workbook is still a sound zip', unzip(pb.window.xlsxBytes()).ok);

  /* ---------- off the published page ---------- */
  const off = load('https://example.com/speak/index.html', { live:false }); await until(()=>painted(off,'vStart'));
  check('off the published page: no Start, sample data is the one primary, and it says why', !painted(off,'stGo') && primaries(off,'vStart').length===1 && primaries(off,'vStart')[0].id==='stTry' && /published page/.test($(off,'stLede').textContent));
  click(off.window, $(off,'stTry'));
  await until(()=>$(off,'cCount').textContent==='17 responses');
  check('sample data: the facilitator page with the original 17 answers', onlyView(off,'vConsole') && painted(off,'simBar') && JSON.stringify(off.window.textRows(off.window.summaryGrid(off.window.App.rows)))===JSON.stringify(ORIGINAL));
  check('sample data has no link, no code and no facilitator link', !painted(off,'qrBtn') && !painted(off,'joinRow') && !painted(off,'copyHost') && /no link/.test($(off,'joinLink').textContent));
  check('where downloads cannot work there is Copy and a note, never a dead button', $(off,'cSheet').querySelectorAll('.act').length===1 && /published page/.test($(off,'cSheet').querySelector('.dlnote').textContent));
  click(off.window, $(off,'segPax'));
  await until(()=>painted(off,'vSurvey'));
  check('the participant view of the sample opens the survey', onlyView(off,'vSurvey') && $(off,'segPax').getAttribute('aria-pressed')==='true');
  await answer(off, 1, [5,6,7]);
  check('answering the sample adds an 18th row on this page only', $(off,'dCount').textContent==='18 responses' && off.window.location.hash==='');
  click(off.window, $(off,'segHost'));
  await until(()=>$(off,'cCount').textContent==='18 responses');
  check('and the facilitator view shows it', onlyView(off,'vConsole'));
  click(off.window, $(off,'endBtn'));
  check('ending the sample says nothing was saved', onlyView(off,'vRest') && /sample data/.test($(off,'rMsg').textContent) && !painted(off,'simBar'));
  click(off.window, $(off,'rNew'));
  check('Start a new session returns to the start page', onlyView(off,'vStart'));
  click(off.window, $(off,'stTry')); await until(()=>painted(off,'vConsole')); click(off.window, $(off,'simExit'));
  check('Exit leaves the sample', onlyView(off,'vStart') && !painted(off,'simBar') && off.window.App.sim===false);
  check('sample data never touches the network', fetchesInSample===0);

  /* ---------- feedback screens ---------- */
  const fb = load('https://example.com/speak/index.html', { live:false }); const fw = fb.window; await until(()=>painted(fb,'vStart'));
  const screens = fw.FB_SECTIONS.reduce((a,s)=>a.concat(s.screens), []);
  let fbOk = true, fbBad = '';
  for (const sc of screens){ const ok = fw.EPKit.tool.restore({ screen: sc, settings: { answered: true } }); await sleep(5); if (!ok || fw.EPKit.tool.screen() !== sc){ fbOk = false; fbBad += sc+'->'+fw.EPKit.tool.screen()+' '; } }
  check('the feedback board can rebuild all '+screens.length+' screens', fbOk && screens.length===11, fbBad);
  check('an unknown screen is refused', fw.EPKit.tool.restore({ screen:'nope' })===false);
  check('rebuilding screens never touches the network', fetchesInSample===0);

  /* ---------- ending ---------- */
  const rows0 = ballots(code).length;
  click(hw, $(host,'endBtn'));
  check('End session shows an undo bar and takes the controls away', painted(host,'undoBar') && !painted(host,'cFoot') && ballots(code).length===rows0);
  click(hw, $(host,'undoBtn')); await sleep(350);
  check('Undo keeps the session and every answer', !painted(host,'undoBar') && painted(host,'cFoot') && ballots(code).length===rows0 && row(code,'_sk')===sk);
  const resume = load(HOSTED, { seed: { 'sfyd-host': JSON.stringify({ code, key: sk, at: Date.now() }) } });
  await until(()=>painted(resume,'resumeBar'));
  check('the start page offers the way back to a running session', painted(resume,'resumeBar') && $(resume,'resumeLink').getAttribute('href')===HOSTED+'#c='+code+'&k='+sk);
  click(resume.window, $(resume,'resumeLink'));
  await until(()=>$(resume,'cCount').textContent===rows0+' responses');
  check('Return to it opens the same session', onlyView(resume,'vConsole') && resume.window.App.code===code);
  resume.window.stopLive();
  click(hw, $(host,'endBtn'));
  await until(()=>painted(host,'vRest'), 3000);
  check('ending deletes the whole session from the server', onlyView(host,'vRest') && /deleted from the server/.test($(host,'rMsg').textContent) && [...env.DB._rows.keys()].filter(k=>k.indexOf(TOOL+':'+code+'|')===0).length===0);
  check('the address drops the key and the browser forgets the session', hw.location.hash==='' && hw.localStorage.getItem('sfyd-host')===null && primaries(host,'vRest').length===1);
  await until(()=>painted(p3,'vRest'));
  check('an open participant page says the survey has closed', onlyView(p3,'vRest') && /This survey has closed\./.test($(p3,'rHead').textContent) && !painted(p3,'rNew'));
  const late = load(joinLink); await until(()=>painted(late,'vRest'));
  check('the old link opens a plain "not open" page', onlyView(late,'vRest') && /isn't open/.test($(late,'rHead').textContent) && /new link/.test($(late,'rMsg').textContent));
  const stale = load(HOSTED, { seed: { 'sfyd-host': JSON.stringify({ code, key: sk, at: Date.now() }) } });
  await until(()=>stale.window.localStorage.getItem('sfyd-host')===null);
  check('a remembered session that is gone is forgotten, with no way-back bar', !painted(stale,'resumeBar') && stale.window.localStorage.getItem('sfyd-host')===null);

  /* ---------- keys and the sweep ---------- */
  const k2 = 'KEYSROOM'; await call('POST','/api/create',{ tool:TOOL, code:k2, sk:'rightkey1234567', open:['ballot'] });
  const bad = load(HOSTED+'#c='+k2+'&k=wrongkey1234567'); await until(()=>painted(bad,'vRest'));
  check('a facilitator link with the wrong key opens nothing', onlyView(bad,'vRest') && /doesn't open a session/.test($(bad,'rHead').textContent));
  put(k2, 'oldanswer1', { e:1, h:[0,1,2] }, Date.now() - 8*86400000);
  env.DB._rows.get(key(k2,'_sk')).updated = Date.now() - 8*86400000; env.DB._rows.get(key(k2,'_open')).updated = Date.now() - 8*86400000;
  const fresh = 'FRESHONE'; await call('POST','/api/create',{ tool:TOOL, code:fresh, sk:'freshkey1234567', open:['ballot'] });
  put(fresh, 'newanswer1', { e:1, h:[0,1,2] }, Date.now() - 6*86400000);
  await worker.scheduled({}, env, {});
  check('the daily sweep deletes a session 7 days after its last answer, and leaves a newer one', [...env.DB._rows.keys()].filter(k=>k.indexOf(TOOL+':'+k2+'|')===0).length===0 && row(fresh,'ballot/newanswer1') !== undefined);

  await sleep(100);
  check('no page errors anywhere', errors.length===0, errors.slice(0,3).join(' | '));
  doms.forEach(d => { try { d.window.stopLive(); d.window.close(); } catch(e){} });
  console.log(failures ? '\n'+failures+' FAILED' : '\nALL PASS');
  process.exit(failures ? 1 : 0);
})();
