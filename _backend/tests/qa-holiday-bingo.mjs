/* qa-holiday-bingo.mjs: jsdom harness for holiday-bingo-2026/index.html (Workshop Bingo, the 30th holiday card).
   The card is built in Claude's design canvas, so it draws with a runtime kept in three files beside it
   (vendor/react.js, vendor/react-dom.js, support.js); this harness reads them into the page so jsdom can run it.
   It plays the community card against the real pt worker code (fake database): the team's one-time setup,
   visitors adding moments and seeing each other's appear without a reload, the 3-per-visitor limit, the link
   and word checks, the team hiding a moment, what a stranger without the key can't do, a card past 29 moments,
   the room staying alive, the canvas copy saving nothing, and the feedback board rebuilding every screen.
   Run: node _backend/tests/qa-holiday-bingo.mjs   (needs: npm install jsdom) */
import { JSDOM, VirtualConsole } from 'jsdom';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import worker from '../pt-worker.js';
import { FakeDB } from './fake-db.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.join(here, '../../holiday-bingo-2026/');
const SITE = 'https://ep.github.io/pt/holiday-bingo-2026/';
const RAW = fs.readFileSync(DIR + 'index.html', 'utf8');
let HTML = RAW;
for (const f of ['vendor/react.js', 'vendor/react-dom.js', 'support.js']) {
  const code = fs.readFileSync(DIR + f, 'utf8').replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--').replace(/<script/gi, '<\\script');
  const tag = '<script src="./' + f + '"></script>';
  if (!HTML.includes(tag)) throw new Error('the page no longer loads ' + f + ' the way this harness expects');
  HTML = HTML.replace(tag, () => '<script>' + code + '</script>');
}

let failures = 0;
function check(name, cond, detail) { console.log((cond ? 'PASS  ' : 'FAIL  ') + name + (!cond && detail !== undefined ? '  :: ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : '')); if (!cond) failures++; }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < (ms || 4000)) { try { if (fn()) return true; } catch (e) {} await sleep(15); } return false; }

const env = { DB: FakeDB() };
const errors = [], doms = [];
const TOOL = 'bingo', CODE = 'HOLIDAYS';
function load(url, o) {
  o = o || {};
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => { const m = String((e && e.message) || e); if (!/Not implemented/.test(m)) errors.push(m.split('\n')[0]); });
  const dom = new JSDOM(HTML, { url, runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc, beforeParse(w) {
    w.calls = [];
    w.fetch = async (u, init) => {
      init = init || {};
      w.calls.push((init.method || 'GET') + ' ' + String(u));
      if (o.net === false) throw new Error('no network here');
      return worker.fetch(new Request(String(u), { method: init.method || 'GET', headers: Object.assign({ Origin: 'https://ep.github.io' }, init.headers || {}), body: init.body }), env);
    };
    w.scrollTo = () => {};
    if (o.replay) w.EPKitReplay = { screen: 'welcome', settings: {} };
    w.addEventListener('error', (e) => errors.push(String(e.message)));
  } });
  doms.push(dom);
  return dom.window;
}
async function boot(w) { await until(() => w.document.querySelector('button.start'), 6000); if (w.BINGO) w.BINGO.pollMs = 60; }
const $ = (w, sel) => w.document.querySelector(sel);
const $$ = (w, sel) => [...w.document.querySelectorAll(sel)];
const btn = (w, label) => $$(w, 'button, a').find((b) => b.textContent.replace(/\s+/g, ' ').trim() === label && b.getClientRects !== undefined);
function click(w, el) { if (typeof el === 'string') el = $(w, el); if (!el) throw new Error('nothing to click'); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); }
function type(w, el, v) {
  const proto = el.tagName === 'TEXTAREA' ? w.HTMLTextAreaElement.prototype : w.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v);
  el.dispatchEvent(new w.Event('input', { bubbles: true }));
}
const rows = (prefix) => { const out = {}; env.DB._rows.forEach((v, k) => { const [r, p] = k.split('|'); if (r === TOOL + ':' + CODE && p.startsWith(prefix)) out[p] = JSON.parse(v.value); }); return out; };
const squares = (w) => $$(w, '.c-screen .c-cell').map((c) => c.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean);
const count = (w) => { const el = $(w, '.c-screen .b-count'); return el ? el.textContent.trim() : ''; };
async function call(p, body, sk) {
  const h = { 'Content-Type': 'application/json', Origin: 'https://ep.github.io' };
  if (sk) h['X-Session-Key'] = sk;
  const r = await worker.fetch(new Request('https://w.test' + p, body ? { method: 'POST', headers: h, body: JSON.stringify(body) } : { headers: h }), env);
  return { status: r.status, data: await r.json() };
}
async function toForm(w) {
  /* the runtime draws the page first and wires its buttons a moment later, so keep pressing until it answers */
  await until(() => { if ($(w, 'button.start')) click(w, 'button.start'); return $(w, 'button.b-add'); }, 6000);
  await until(() => { if ($(w, 'button.b-add')) click(w, 'button.b-add'); return $$(w, '.scr-m input').length === 3; }, 6000);
}
async function toCommunity(w) { await toForm(w); click(w, btn(w, 'See the live community card')); await until(() => $(w, '.c-screen')); }
async function addMoment(w, t, n, o) {
  const ins = $$(w, '.scr-m input');
  type(w, ins[0], t); type(w, ins[1], n); type(w, ins[2], o);
  await sleep(20);
  click(w, $$(w, '.scr-m button').find((b) => /Add to card/.test(b.textContent)));
  await until(() => $(w, '.c-screen') || formError(w), 3000);
  await sleep(40);
}
const formError = (w) => { const el = $$(w, '.scr-m div').find((d) => /FDECEA|253, 236, 234/i.test(d.getAttribute('style') || '')); return el ? el.textContent.trim() : ''; };
/* the canvas runtime re-reads its own page once (support.js: fetch(location.href)); everything else counts */
const sent = (w) => w.calls.filter((c) => !c.endsWith(' ' + w.location.href));

/* ---- the page carries what pt needs ---- */
check('robots tag keeps the card out of search', /<meta name="robots" content="noindex, nofollow">/.test(RAW));
check('the feedback kit line is there', RAW.includes('<script src="https://ep.github.io/pt/assets/kit/feedback.js" defer></script>'));
check('the hook names the tool', /\.tool\s*=\s*\{\s*id:\s*"holiday-bingo"/.test(RAW));
check('the session id is written as TOOL_ID', /\bTOOL_ID:\s*"bingo"/.test(RAW));
const WORKER_SRC = fs.readFileSync(path.join(here, '../pt-worker.js'), 'utf8');
const GATED = (/GATED_TOOLS_DEFAULT\s*=\s*'([^']*)'/.exec(WORKER_SRC) || [])[1].split(',');
check('bingo is on the worker\'s gated list', GATED.includes('bingo'), GATED);
check('the share link and the LinkedIn picture point to the new addresses',
  RAW.includes('content="https://ep.github.io/pt/holiday-bingo-2026/?card=holiday"') && (RAW.match(/og-image-holiday\.png/g) || []).length === 3
  && fs.existsSync(DIR + 'og-image-holiday.png'));

/* ---- before the team sets the card up, a visitor is told it isn't open, and nothing is written ---- */
const early = load(SITE); await boot(early);
await toForm(early);
await addMoment(early, 'Too early', 'Riley Chen', 'Oakline');
check('before setup, a moment is refused with a plain reason', /isn.t open yet/.test(formError(early)), formError(early));
check('before setup, nothing is stored', Object.keys(rows('')).length === 0, rows(''));

/* ---- the team's one-time setup through ?team ---- */
const KEY = 'TeamKey2026xyz';
const team = load(SITE + '?team'); await boot(team);
await toCommunity(team);
check('the team panel shows only with ?team', !!$(team, '.c-team') && !$(early, '.c-team'));
type(team, $(team, '.c-team input'), 'short'); await sleep(20);
click(team, btn(team, 'Unlock')); await sleep(60);
check('a key that is too short is caught before anything is sent', /8 to 32/.test($(team, '.c-team').textContent));
type(team, $(team, '.c-team input'), KEY); await sleep(20);
click(team, btn(team, 'Unlock'));
await until(() => /set up/.test($(team, '.c-team').textContent));
const room = (p) => { const v = env.DB._rows.get(TOOL + ':' + CODE + '|' + p); return v ? JSON.parse(v.value) : undefined; };
check('setup creates the room with the team key', room('_sk') === KEY);
check('visitors may write only moments and the keep-alive', JSON.stringify(room('_open')) === JSON.stringify(['m', 'here']), room('_open'));
check('setup tells the team to keep the key', /Keep this key somewhere safe/.test($(team, '.c-team').textContent));

/* ---- visitors add moments and see each other's without reloading ---- */
const a = load(SITE); await boot(a);
await toForm(a);
await addMoment(a, 'Said circle back unironically', 'Alex Rivera', 'Maple Works');
check('a visitor\'s moment is saved', Object.values(rows('m/')).some((v) => v.t === 'Said circle back unironically' && v.n === 'Alex Rivera' && v.s === 'Alex R.' && v.o === 'Maple Works'), rows('m/'));
await until(() => squares(a).length === 1);
check('it lands on the card with their name and organization', squares(a).some((s) => /Said circle back unironically.*Alex R\..*Maple Works/.test(s)), squares(a));
check('the card tells them they\'re on it', /You.re on the card!/.test($(a, '.c-screen').textContent));
check('the counter shows 1 of 29', count(a) === '1' && /\/ 29/.test($(a, '.c-screen .b-prog').textContent), count(a));
check('the visit keeps the room alive', typeof room('here/beat') === 'number');

const b = load(SITE); await boot(b);
await toCommunity(b);
await until(() => squares(b).length === 1);
check('another visitor sees it', squares(b).length === 1 && /Alex R\./.test(squares(b)[0]), squares(b));
check('to them it invites a moment of their own', /Add your moment to fill the community card/.test($(b, '.c-screen').textContent));
click(a, btn(a, 'Add another moment')); await until(() => $$(a, '.scr-m input').length === 3);
await addMoment(a, 'The projector needed a reboot. Twice.', 'Alex Rivera', 'Maple Works');
const live = await until(() => squares(b).length === 2, 3000);
check('the other visitor\'s card updates on its own, without a reload', live, squares(b));
check('newer moments come after older ones', /circle back/.test(squares(b)[0]) && /projector/.test(squares(b)[1]), squares(b));

/* ---- each visitor may add three ---- */
click(a, btn(a, 'Add another moment')); await until(() => $$(a, '.scr-m input').length === 3);
await addMoment(a, 'Lunch arrived during the debrief', 'Alex Rivera', 'Maple Works');
click(a, btn(a, 'Add another moment')); await until(() => $$(a, '.scr-m input').length === 3);
await addMoment(a, 'One more for good luck', 'Alex Rivera', 'Maple Works');
check('a fourth moment from the same visitor is refused', /added 3 moments already/.test(formError(a)), formError(a));
check('and only three were stored', Object.values(rows('m/')).filter((v) => v.n === 'Alex Rivera').length === 3);

/* ---- links and words ---- */
click(b, btn(b, 'Add your moment')); await until(() => $$(b, '.scr-m input').length === 3);
await addMoment(b, 'see www.example.com', 'Jamie Lee', 'Northwind');
check('a link is refused', /Links aren.t allowed/.test(formError(b)), formError(b));
await addMoment(b, 'what the hell happened', 'Jamie Lee', 'Northwind');
check('a word on the list is refused', /word filter/.test(formError(b)), formError(b));
await addMoment(b, 'A cat joined the breakout room', 'Jamie Lee', 'Northwind');
check('a clean moment from the second visitor saves', Object.values(rows('m/')).some((v) => v.s === 'Jamie L.'));
const before = Object.keys(rows('m/')).length;
check('nothing refused was stored', before === 4, before);

/* ---- the team hides a moment, and it leaves every card ---- */
await until(() => squares(team).length === 4, 3000);
const hides = $$(team, '.c-screen .c-hide');
check('the team sees a Hide button on each moment', hides.length === 4, hides.length);
check('visitors don\'t', $$(b, '.c-screen .c-hide').length === 0);
const target = Object.keys(rows('m/')).find((p) => rows('m/')[p].t === 'Lunch arrived during the debrief').slice(2);
const idx = squares(team).findIndex((s) => /Lunch arrived/.test(s));
click(team, $$(team, '.c-screen .c-cell')[idx].querySelector('.c-hide'));
await until(() => room('h/' + target) === true);
check('hiding writes a hide mark with the team key', room('h/' + target) === true);
const gone = await until(() => squares(b).length === 3 && !squares(b).some((s) => /Lunch arrived/.test(s)), 3000);
check('the hidden moment leaves the other visitor\'s card on its own', gone, squares(b));
check('the moment itself is kept, only hidden', Object.values(rows('m/')).some((v) => v.t === 'Lunch arrived during the debrief'));
check('the counter drops with it', count(b) === '3', count(b));

/* ---- a wrong key, and what a stranger can't do ---- */
const wrong = load(SITE + '?team'); await boot(wrong);
await toCommunity(wrong);
type(wrong, $(wrong, '.c-team input'), 'NotTheKey123'); await sleep(20);
click(wrong, btn(wrong, 'Unlock'));
await until(() => /doesn.t match/.test($(wrong, '.c-team').textContent));
check('a wrong key is turned away', /doesn.t match/.test($(wrong, '.c-team').textContent));
check('and shows no Hide buttons', $$(wrong, '.c-screen .c-hide').length === 0);
check('without the key, nobody can hide a moment', (await call('/api/set', { tool: TOOL, code: CODE, path: 'h/' + target, value: false })).status === 401);
check('or clear the card', (await call('/api/clear', { tool: TOOL, code: CODE })).status === 401);
check('or set the room up again with another key', (await call('/api/create', { tool: TOOL, code: CODE, sk: 'SomeoneElse99', open: ['m', 'h', 'here'] })).data.ok === false && room('_sk') === KEY);
check('the room survives those tries', Object.keys(rows('m/')).length === 4);

/* ---- past 29 moments: the newest 29 show, and the counter keeps the full total ---- */
const t0 = Date.now() - 100000;
for (let i = 0; i < 30; i++) env.DB._rows.set(TOOL + ':' + CODE + '|m/zz' + String(i).padStart(3, '0'), { value: JSON.stringify({ t: 'Seeded moment ' + i, n: 'Test Person', s: 'Test P.', o: 'Testing Co' }), updated: t0 + i });
const c = load(SITE); await boot(c);
await toCommunity(c);
await until(() => squares(c).length === 29, 3000);
check('a full card shows 29 moments', squares(c).length === 29, squares(c).length);
check('the counter keeps the full total, without "of 29"', count(c) === '33' && !/\/ 29/.test($(c, '.c-screen .b-prog').textContent), count(c));
check('the newest moments are the ones showing', squares(c).some((s) => /A cat joined/.test(s)) && !squares(c).some((s) => /Seeded moment 0\b/.test(s)), squares(c).slice(0, 3));

/* ---- in Claude's canvas (any address that isn't ep.github.io) nothing leaves the page ---- */
const canvas = load('https://claude.ai/design/holiday', { net: false }); await boot(canvas);
await toForm(canvas);
await addMoment(canvas, 'Canvas only moment', 'Pat Kim', 'Elm Street Co');
check('in the canvas, a moment still lands on the card', squares(canvas).some((s) => /Canvas only moment/.test(s)), squares(canvas));
check('and nothing is sent anywhere', sent(canvas).length === 0, canvas.calls);

/* ---- the feedback board can rebuild every screen, with no network ---- */
const rp = load('https://ep.github.io/pt/holiday-bingo-2026/', { replay: true, net: false }); await boot(rp);
const t = rp.EPKit && rp.EPKit.tool;
const screens = t.sections().reduce((x, s) => x.concat(s.screens), []);
const prints = {};
for (const sc of screens) {
  const ok = t.restore({ screen: sc, settings: {} });
  /* wait for the screen to finish drawing: the same picture twice, 80 ms apart */
  const snap = () => { const body = rp.document.body.cloneNode(true); body.querySelectorAll('script, style').forEach((n) => n.remove()); return crypto.createHash('sha1').update(body.innerHTML).digest('hex'); };
  let last = '', now = snap();
  for (let i = 0; i < 40 && now !== last; i++) { await sleep(80); last = now; now = snap(); }
  const same = t.screen() === sc;
  prints[sc] = now;
  check('rebuilds screen "' + sc + '"', ok === true && same, { ok, said: t.screen() });
}
const groups = {}; Object.entries(prints).forEach(([sc, p]) => { (groups[p] = groups[p] || []).push(sc); });
const twins = Object.values(groups).filter((g) => g.length > 1);
check('every rebuilt screen looks different from the others', twins.length === 0, twins);
check('rebuilding reaches for no network', sent(rp).length === 0, rp.calls);
check('an unknown screen is refused', t.restore({ screen: 'nope' }) === false);

check('no page errors', errors.length === 0, errors.slice(0, 5));
doms.forEach((d) => d.window.close());
console.log(failures ? failures + ' FAILED' : 'all passed');
process.exit(failures ? 1 : 0);
