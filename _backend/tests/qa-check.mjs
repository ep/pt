/* qa-check.mjs: jsdom harness for check/index.html (the pt network check).
   The page asks the worker and GitHub Pages a few small questions and times the answers. Here the network is made up:
   each scenario says how the worker, the sample file and the fonts behave, and a made-up clock moves forward by the
   time each answer "took", so a slow network costs the test no real time.
   Run: node _backend/tests/qa-check.mjs   (needs: npm install jsdom) */
import { JSDOM } from 'jsdom';
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const file = path.join(here, '../../check/index.html');
const html = fs.readFileSync(file, 'utf8');
let failures = 0, passes = 0;
function check(name, cond, detail){ if (cond) passes++; else failures++; console.log((cond?'PASS  ':'FAIL  ')+name+(!cond && detail !== undefined ? '  :: '+(typeof detail === 'string' ? detail : JSON.stringify(detail)) : '')); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const SLOW = Number(process.env.QA_SLOW || 5);
async function until(fn, ms){ const t0=Date.now(); while (Date.now()-t0 < (ms||3000)*SLOW){ try{ if (fn()) return true; }catch(e){} await sleep(10); } return false; }
const HOSTED = 'https://ep.github.io/pt/check/', WORKER = 'https://pt.armand-khambatta.workers.dev';
const errors = [];

/* ---------- the made-up network ---------- */
const GOOD = () => ({ health: { ms: 80 }, state: { ms: 90 }, sample: { mbps: 10, wait: 60 }, fonts: { ms: 50 } });
function world(url, net0){
  const W = { net: net0 || GOOD(), calls: [], clock: 1000, copied: null, stateN: 0 };
  const json = (o, status) => new Response(JSON.stringify(o), { status: status || 200, headers: { 'Content-Type': 'application/json' } });
  const hang = o => new Promise((_, no) => { if (o && o.signal) o.signal.addEventListener('abort', () => no(new Error('aborted'))); });
  W.fetch = (u, o) => {
    u = String(u); W.calls.push({ u, method: (o && o.method) || 'GET', body: !!(o && o.body) });
    const N = W.net;
    if (u === WORKER + '/api/health') {
      const h = N.health; if (h === 'fail') return Promise.reject(new TypeError('Failed to fetch')); if (h === 'hang') return hang(o);
      W.clock += h.ms || 0; if (h.status) return Promise.resolve(new Response(h.body || 'no', { status: h.status }));
      return Promise.resolve(json({ ok: true, gatedTools: ['pyc'], feedback: true }));
    }
    if (u.indexOf(WORKER + '/api/state?') === 0) {
      const i = W.stateN++, s = Array.isArray(N.state) ? N.state[i % N.state.length] : N.state;
      if (s === 'fail') return Promise.reject(new TypeError('Failed to fetch')); if (s === 'hang') return hang(o);
      W.clock += s.ms || 0; if (s.status) return Promise.resolve(new Response('no', { status: s.status }));
      return Promise.resolve(json({ state: null }));
    }
    if (u.indexOf(HOSTED.replace('https://ep.github.io', '') + 'sample.bin') === 0 || u.indexOf('/pt/check/sample.bin') === 0) {
      const s = N.sample; if (s === 'fail') return Promise.reject(new TypeError('Failed to fetch'));
      W.clock += s.wait || 0; let i = 0; const per = 32768 * 8 / (s.mbps * 1e6) * 1000;
      return Promise.resolve(new Response(new ReadableStream({ pull(c){ W.clock += per; c.enqueue(new Uint8Array(32768)); if (++i === 8) c.close(); } }, { highWaterMark: 0 }), { status: 200 }));   /* a piece is only made when it is read, so each piece has its own time */
    }
    if (u.indexOf('https://fonts.googleapis.com/') === 0) { const f = N.fonts; if (f === 'fail') return Promise.reject(new TypeError('Failed to fetch')); W.clock += f.ms || 0; return Promise.resolve(new Response('@font-face{}', { status: 200 })); }
    return Promise.reject(new TypeError('unexpected address: ' + u));
  };
  const d = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: url || HOSTED, beforeParse(w){
    w.fetch = (u, o) => W.fetch(u, o);
    Object.defineProperty(w, 'performance', { value: { now: () => W.clock }, configurable: true });
    w.matchMedia = () => ({ matches: true, addEventListener(){}, removeEventListener(){} });   /* reduced motion: the answer is not held back for the animation */
    Object.defineProperty(w.navigator, 'clipboard', { value: { writeText: async t => { W.copied = t; } }, configurable: true });
    w.addEventListener('error', e => errors.push(String(e.message || e.error)));
  }});
  W.d = d; W.w = d.window; W.q = s => d.window.document.querySelector(s); W.qa = s => [...d.window.document.querySelectorAll(s)];
  W.click = el => el.dispatchEvent(new d.window.MouseEvent('click', { bubbles: true }));
  W.done = () => until(() => W.w.Check.res && W.w.Check.scr !== 'checking', 6000);
  W.again = async net => { if (net) W.net = net; W.stateN = 0; W.calls.length = 0; W.w.Check.T.gap = 0; W.w.Check.open = false; return W.w.Check.run(); };
  W.head = () => W.q('#head').textContent; W.said = () => (W.q('#say') || {}).textContent || '';
  return W;
}

/* ================= 1. the file ================= */
{
  const js = (html.match(/<script>([\s\S]*?)<\/script>/) || [])[1] || '';
  let parses = true; try { new vm.Script(js); } catch (e) { parses = false; }
  check('the script parses', parses && js.length > 5000);
  check('no em or en dashes anywhere in the file', !/[–—]/.test(html));
  check('the page asks search engines to stay away, and carries the kit line', /<meta name="robots" content="noindex, nofollow">/.test(html) && html.includes('<script src="/pt/assets/kit/feedback.js" defer></script>'));
  check('the shared favicon set is linked', html.includes('href="/pt/assets/favicon/favicon.svg"'));
  check('no analytics, and nothing kept on the device', !/clarity|hotjar|gtag|googletagmanager/i.test(html) && !/localStorage|sessionStorage|indexedDB|document\.cookie/.test(html));
  check('the page never writes HTML from strings', !/innerHTML|insertAdjacentHTML|document\.write/.test(html));
  const hosts = [...new Set((html.match(/https?:\/\/[a-zA-Z0-9.-]+/g) || []))].sort();
  check('the only addresses in the file are the worker, the fonts and the SVG namespace', hosts.every(x => ['https://pt.armand-khambatta.workers.dev', 'https://fonts.googleapis.com', 'https://fonts.gstatic.com', 'http://www.w3.org'].includes(x)), hosts);
  check('it only ever reads: no route that writes is named', !/api\/(set|create|clear|feedback)/.test(html) && !/method\s*:/.test(js));
  check('no secrets in the file', !/sk-ant-|api[_-]?key|FEEDBACK_KEY|X-Session-Key/i.test(html));
  const bin = fs.statSync(path.join(here, '../../check/sample.bin'));
  check('the sample file sits beside the page and is 256 KB', bin.size === 262144);
  check('buttons are big enough to tap', /\.btn\{min-height:46px/.test(html) && /\.more\{[^}]*min-height:44px/.test(html));
  check('motion stops for people who ask for less of it', /prefers-reduced-motion:reduce/.test(html));
}

/* ================= 2. a good connection ================= */
const A = world();
{
  check('it starts by itself: a light, one line, and nothing to press', A.head() === 'Checking this connection…' && /\bchecking\b/.test(A.q('#orb').getAttribute('class')) && A.qa('button').length === 0 && A.q('#orb').getAttribute('role') === 'img');
  await A.done();
  check('a good connection is ready for a room of 100', A.head() === 'This connection is ready for a room of 100.' && A.w.Check.res.verdict === 'ready' && A.w.EPKit.tool.screen() === 'ready', A.head());
  check('the light turns to its ready state, with a name a screen reader can say', /\bready\b/.test(A.q('#orb').getAttribute('class')) && /\bdone\b/.test(A.q('#orb').getAttribute('class')) && A.q('#orb').getAttribute('aria-label') === 'Ready');
  check('with nothing to do, no filled button: only Check again and What was checked', A.qa('.btn.gold').length === 0 && A.qa('button').map(b => b.textContent.trim()).join('|') === 'Check again|What was checked');
  check('a big room is told to check once more when it is full', A.said() === 'Worth one more check when the room is full.');
  check('the tab title carries the answer', A.w.document.title === 'This connection is ready for a room of 100.');
  const calls = A.calls, st = calls.filter(c => c.u.indexOf(WORKER + '/api/state?') === 0);
  check('it asked the health route once and read a made-up session eight times', calls.filter(c => c.u === WORKER + '/api/health').length === 1 && st.length === 8 && st.every(c => c.u === WORKER + '/api/state?tool=check&code=PING&prefix=pub'), st.length);
  check('every request was a read with nothing sent', calls.every(c => c.method === 'GET' && !c.body) && calls.length === 11, calls.length);
  check('the sample is asked for fresh each time, and the fonts are asked once', calls.filter(c => /^\/pt\/check\/sample\.bin\?t=\d+$/.test(c.u)).length === 1 && calls.filter(c => c.u.indexOf('https://fonts.googleapis.com/') === 0).length === 1);
  const R = A.w.Check.res;
  check('the numbers are the ones the network gave', Math.round(R.mid) === 90 && Math.round(R.worst) === 90 && R.lost === 0 && R.db === true && R.reach === true && Math.abs(R.speed.mbps - 10) < .5 && R.speed.bytes === 262144 && R.need === 3, [R.mid, R.worst, R.lost, R.speed.mbps, R.need]);
  /* what was checked */
  A.click(A.q('#b-more'));
  const rows = A.qa('#det .row');
  check('What was checked opens seven rows, and says it is open', rows.length === 7 && A.q('#b-more').getAttribute('aria-expanded') === 'true' && A.w.EPKit.tool.screen() === 'details-ready');
  const text = k => { const r = rows.find(x => x.querySelector('.k').textContent === k); return r ? [r.querySelector('.v').textContent, r.querySelector('.n').textContent, r.getAttribute('class')] : []; };
  check('each row gives the measured number and the bar it was held to', text('The session server answers')[0] === 'in 80 ms' && text('The database answers')[0] === 'yes' && text('A question and its answer')[0] === 'about 90 ms' && /none of 8 lost\. Ready when under 500 ms\./.test(text('A question and its answer')[1]) && text('Download speed')[0] === 'at least 10 Mbps' && /A room of 100 needs about 3 Mbps/.test(text('Download speed')[1]) && text('Fonts load')[0] === 'yes', rows.map(r => r.querySelector('.v').textContent));
  check('the rows that passed are marked as passed', ['Pages open', 'The session server answers', 'The database answers', 'A question and its answer', 'Download speed', 'Fonts load'].every(k => /\bok\b/.test(text(k)[2])));
  check('the limits of one device are said plainly, with how to size it for another room', /One device can’t see how the wifi copes once 100 phones are on it/.test(A.q('#det').textContent) && /\?people=30/.test(A.q('#det').textContent));
  A.click(A.q('#b-copy')); await until(() => A.copied, 1000);
  check('Copy these results puts the whole check on the clipboard, and says so', /^pt network check, \d{4}-\d\d-\d\dT/.test(A.copied || '') && A.copied.includes('This connection is ready for a room of 100.') && A.copied.includes('A question and its answer: about 90 ms') && /Browser: /.test(A.copied) && /Copied\./.test(A.q('#det').textContent), (A.copied || '').slice(0, 80));
  A.click(A.q('#b-more'));
  check('and closes again', !A.q('#det') && A.q('#b-more').getAttribute('aria-expanded') === 'false' && A.w.EPKit.tool.screen() === 'ready');
}

/* ================= 3. the other answers ================= */
{
  let n = GOOD(); n.sample.mbps = 1; await A.again(n);
  check('a slow line is slow for a room of 100, with what to do', A.head() === 'This connection is slow for a room of 100.' && /join as they arrive/.test(A.said()) && /\bcare\b/.test(A.q('#orb').getAttribute('class')) && A.qa('.btn.gold').length === 0, A.head());
  n = GOOD(); n.state = { ms: 800 }; await A.again(n);
  check('slow answers are a delay of a second or two', A.head() === 'This connection is working, with a delay.' && /a second or two late/.test(A.said()), A.said());
  n = GOOD(); n.state = { ms: 2000 }; await A.again(n);
  check('and of several seconds when they are slower still', A.w.Check.res.verdict === 'delay' && /several seconds late/.test(A.said()), A.said());
  n = GOOD(); n.state = [{ ms: 90 }, 'fail', { ms: 90 }, { ms: 90 }, 'fail', { ms: 90 }, { ms: 90 }, { ms: 90 }]; await A.again(n);
  check('two lost answers of eight is a connection dropping in and out', A.head() === 'This connection is dropping in and out.' && A.w.Check.res.lost === 2, [A.head(), A.w.Check.res.lost]);
  n = GOOD(); n.state = [{ ms: 90 }, { ms: 90 }, { ms: 4500 }, { ms: 90 }, { ms: 90 }, { ms: 90 }, { ms: 90 }, { ms: 90 }]; await A.again(n);
  check('one answer that takes over four seconds is too', A.w.Check.res.verdict === 'unsteady' && Math.round(A.w.Check.res.worst) === 4500);
  n = GOOD(); n.state = [{ ms: 90 }, 'fail', { ms: 90 }, { ms: 90 }, { ms: 90 }, { ms: 90 }, { ms: 90 }, { ms: 90 }]; await A.again(n);
  check('one lost answer alone does not change a good result', A.w.Check.res.verdict === 'ready' && A.w.Check.res.lost === 1);
  /* blocked: pages open, the worker does not */
  n = GOOD(); n.health = 'fail'; await A.again(n);
  check('a network that blocks the worker says so, and what to try', A.head() === 'This network can’t reach our sessions.' && /another network or a phone’s hotspot/.test(A.said()) && /\bstop\b/.test(A.q('#orb').getAttribute('class')) && A.q('#orb').getAttribute('aria-label') === 'Not working', A.head());
  check('it stops asking once the worker is out of reach', A.calls.filter(c => c.u.indexOf('/api/state') > -1).length === 0);
  check('the one filled button copies a note for IT', A.qa('.btn.gold').length === 1 && A.q('.btn.gold').textContent === 'Copy a note for IT');
  A.click(A.q('#b-note')); await until(() => A.copied && /Please allow/.test(A.copied), 1000);
  check('the note names both addresses and what was seen', /pt\.armand-khambatta\.workers\.dev/.test(A.copied) && /ep\.github\.io/.test(A.copied) && /pages opened, and the session server could not be reached/.test(A.copied) && A.q('#b-note').textContent === 'Copied', A.copied);
  A.click(A.q('#b-more'));
  check('What was checked shows which part failed and which was not asked', /\bbad\b/.test(A.qa('#det .row')[1].getAttribute('class')) && A.qa('#det .row')[2].querySelector('.v').textContent === 'not asked' && /\bok\b/.test(A.qa('#det .row')[0].getAttribute('class')));
  n = GOOD(); n.health = 'hang'; A.w.Check.T.reach = 60; await A.again(n); A.click(A.q('#b-more'));
  check('a worker that never answers is the same, after the time limit', A.w.Check.res.verdict === 'blocked' && A.qa('#det .row')[1].querySelector('.v').textContent === 'no answer in 60 ms', A.qa('#det .row')[1].querySelector('.v').textContent);
  A.w.Check.T.reach = 6000;
  n = GOOD(); n.health = { ms: 40, status: 403, body: '<html>Blocked by your administrator</html>' }; await A.again(n);
  check('a block page in place of the worker is the same', A.w.Check.res.verdict === 'blocked');
  n = GOOD(); n.health = 'fail'; n.sample = 'fail'; n.fonts = 'fail'; await A.again(n);
  check('with nothing reachable, the device is not online', A.head() === 'This device isn’t online.' && A.q('.btn.gold').textContent === 'Check again' && A.qa('.btn.gold').length === 1, A.head());
  n = GOOD(); n.health = { ms: 120, status: 503 }; await A.again(n);
  check('an error from the worker is on our side, and says so', A.head() === 'Our session server isn’t answering.' && /on our side, not this network/.test(A.said()) && A.q('.btn.gold').textContent === 'Check again');
  n = GOOD(); n.state = { ms: 60, status: 500 }; await A.again(n);
  check('so is a database that answers with an error', A.w.Check.res.verdict === 'server' && A.calls.filter(c => c.u.indexOf('/api/state') > -1).length === 3);
  n = GOOD(); n.fonts = 'fail'; await A.again(n); A.click(A.q('#b-more'));
  check('fonts that do not load leave the answer alone and are noted', A.w.Check.res.verdict === 'ready' && A.qa('#det .row')[5].querySelector('.v').textContent === 'no' && /still work/.test(A.qa('#det .row')[5].querySelector('.n').textContent));
  n = GOOD(); n.sample = 'fail'; await A.again(n);
  check('a sample that cannot be fetched is not called a slow line', A.w.Check.res.verdict === 'ready' && A.w.Check.res.speed.bytes === 0);
}

/* ================= 4. Check again, and two runs at once ================= */
{
  A.click(A.q('#b-again'));
  check('Check again goes back to the one line and the light', A.head() === 'Checking this connection…' && /\bchecking\b/.test(A.q('#orb').getAttribute('class')) && A.qa('button').length === 0 && A.w.EPKit.tool.screen() === 'checking');
  await A.done();
  const n = GOOD(); n.health = 'hang'; A.net = n; A.w.Check.T.reach = 400; const first = A.w.Check.run();
  await sleep(20); const m = GOOD(); m.state = { ms: 800 }; await A.again(m); const late = await first;
  check('when a second check starts before the first ends, only the second one answers', A.w.Check.res.verdict === 'delay' && late === null && A.head() === 'This connection is working, with a delay.');
  A.w.Check.T.reach = 6000;
  check('the light is the same element throughout, so it changes state without being swapped', A.qa('#orb').length === 1 && A.qa('#orb .disc').length === 1);
}

/* ================= 5. room size from the address ================= */
{
  const n = GOOD(); n.sample.mbps = 2;
  const B = world(HOSTED + '?people=30', n); await B.done();
  check('?people=30 sizes the answer for a room of 30', B.head() === 'This connection is ready for a room of 30.' && B.w.Check.res.need === 1.5 && B.w.EPKit.tool.state().people === 30, B.head());
  check('a small room is not told to check again when full', B.said() === '' && !B.q('#say'));
  const n2 = GOOD(); n2.sample.mbps = 2; const C = world(HOSTED + '?people=100', n2); await C.done();
  check('the same line is slow for a room of 100', C.w.Check.res.verdict === 'slow' && C.w.Check.res.need === 3);
  const D = world(HOSTED + '?people=0'); await D.done(); const E = world(HOSTED + '?people=abc&x=1'); await E.done();
  check('a room size that makes no sense falls back to 100', D.w.Check.people === 100 && E.w.Check.people === 100 && /room of 100/.test(D.head()));
  [B, C, D, E].forEach(x => x.w.close());
}

/* ================= 6. the feedback hook ================= */
{
  const t = A.w.EPKit.tool, secs = t.sections(), all = secs.reduce((a, s) => a.concat(s.screens), []);
  check('the hook names the tool and lists every screen once', t.id === 'check' && t.name === 'Network check' && all.length === 15 && new Set(all).size === 15 && secs.length === 3);
  const before = A.calls.length, prints = new Set(); let ok = true;
  for (const scr of all) { if (t.restore({ screen: scr, settings: { people: 100 } }) !== true || t.screen() !== scr) { ok = false; console.log('   restore failed for', scr, t.screen()); } prints.add(A.q('#app').textContent + '|' + A.q('#orb').getAttribute('class')); }
  check('every screen rebuilds with made-up measurements, and each one is different', ok && prints.size === 15, prints.size);
  check('rebuilding a screen asks the network nothing', A.calls.length === before);
  check('on every screen there is at most one filled button', all.every(scr => { t.restore({ screen: scr }); return A.qa('.btn.gold').length <= 1; }));
  t.restore({ screen: 'details-unsteady', settings: { people: 60 } });
  check('a rebuilt screen takes the room size from its settings', /dropping in and out/.test(A.head()) && /2 of 8 lost/.test(A.q('#det').textContent) && /once 60 phones are on it/.test(A.q('#det').textContent));
  check('an unknown screen is refused', t.restore({ screen: 'nope' }) === false && t.restore({}) === false);
  const n = GOOD(); n.health = 'hang'; A.net = n; A.w.Check.T.reach = 300; const p = A.w.Check.run(); await sleep(20); t.restore({ screen: 'ready' }); const r = await p;
  check('rebuilding a screen stops a check that was under way from painting over it', r === null && A.head() === 'This connection is ready for a room of 100.');
}

/* ================= 7. opened by the feedback board ================= */
{
  const R = world(HOSTED, GOOD());   /* an ordinary open asks the network; the same page framed by the board must not */
  await R.done(); const asked = R.calls.length; R.w.close();
  const calls = [];
  const d = new JSDOM(html.replace('<main id="app"></main>', '<script>window.EPKitReplay = { screen: "ready" };</script><main id="app"></main>'), { runScripts: 'dangerously', pretendToBeVisual: true, url: HOSTED, beforeParse(w){ w.fetch = (u) => { calls.push(String(u)); return Promise.reject(new TypeError('no network')); }; w.matchMedia = () => ({ matches: true }); } });
  await sleep(60);
  check('framed by the feedback board, the page shows its first screen and asks the network nothing', asked === 11 && calls.length === 0 && d.window.document.querySelector('#head').textContent === 'Checking this connection…' && d.window.EPKit.tool.restore({ screen: 'blocked' }) === true && calls.length === 0, calls);
  check('the tool id is written where the page-rules test can read it', /var TOOL_ID = "check";/.test(html));
  d.window.close();
}

A.w.close();
check('no page raised an error', errors.length === 0, errors.slice(0, 5));
console.log('\n' + (failures ? failures + ' FAILED, ' : '') + passes + ' passed');
process.exit(failures ? 1 : 0);
