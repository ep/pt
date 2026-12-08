/* qa-first-contact.mjs: tests ../../field-tools/first-contact/index.html (First Contact, stage 1) in a simulated browser.
   Run from the repo root, after: npm install jsdom
     node _backend/tests/qa-first-contact.mjs
   The game is one file with no backend. It checks the file itself, then the rules directly (twelve cards on three shelves,
   a plan made in order and held to days and money, tests that follow what the crew believes, the three rings and the lock,
   the free app on day 20, the question at three sizes, the crew's own cards, scoring, and scripted plans that should win
   or lose), then plays whole sessions through the page's own buttons (the film, the plan table, the flight one card at a
   time, the news and the new plan, the board, the flight log, Earth), and last the hook the feedback board uses. */
import { JSDOM, VirtualConsole } from 'jsdom';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';
import { execFileSync } from 'child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] || path.join(here, '../../field-tools/first-contact/index.html');
const html = fs.readFileSync(file, 'utf8');
const KEY = 'first-contact-v6';
let pass = 0, fail = 0;
function ok(name, cond, extra) { if (cond) { pass++; console.log('PASS  ' + name); } else { fail++; console.log('FAIL  ' + name + (extra ? '  ' + extra : '')); } }
function eq(name, got, want) { ok(name, got === want, '(got ' + JSON.stringify(got) + ', wanted ' + JSON.stringify(want) + ')'); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < (ms || 4000)) { try { if (fn()) return true; } catch (e) {} await sleep(4); } return false; }
const flat = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');

/* ================= 1. the file itself ================= */
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const css = html.match(/<style>([\s\S]*?)<\/style>/)[1].replace(/@font-face\{[^}]*\}/g, '');
const visible = html.replace(/@font-face\{[^}]*\}/g, '');
ok('no em or en dashes anywhere in the file', !/[—–]/.test(html));
{ const tmp = path.join(os.tmpdir(), 'fc-' + process.pid + '.js'); fs.writeFileSync(tmp, script); let parses = true;
  try { execFileSync(process.execPath, ['--check', tmp], { stdio: 'pipe' }); } catch (e) { parses = false; } fs.unlinkSync(tmp); ok('the script parses', parses); }
ok('asks search engines to stay away', html.includes('<meta name="robots" content="noindex, nofollow">'));
ok('loads the feedback kit', html.includes('<script src="/pt/assets/kit/feedback.js" defer></script>'));
ok('the page title is First Contact', /<title>First Contact<\/title>/.test(html));
ok('carries no analytics', !/clarity\.ms|googletagmanager|google-analytics|gtag\(|hotjar/i.test(visible));
{ const loads = [...html.matchAll(/<(?:script|link|img|iframe)[^>]+(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
  ok('loads nothing from outside pt', loads.length > 0 && loads.every((u) => u.startsWith('/pt/')), loads.filter((u) => !u.startsWith('/pt/')).join(', ')); }
ok('makes no calls of its own', !/\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource/.test(script) && !/url\(\s*["']?https?:/i.test(html) && !/@import/i.test(html));
ok('every storage access is guarded', script.split('\n').filter((l) => /localStorage\./.test(l)).every((l) => /try\{/.test(l)));
ok('writes nothing to the console', !/console\.(log|warn|error|debug)/.test(script));
ok('uses no speech and nothing that only works inside Claude', !/window\.claude|speechSynthesis/.test(script));
eq('four font faces, all inside the file', (html.match(/src:url\(data:font\/woff2;base64,/g) || []).length, 4);
ok('the file stays under 520 KB', html.length < 520 * 1024, Math.round(html.length / 1024) + ' KB');
ok('respects reduced motion', /prefers-reduced-motion/.test(html));
ok('no copyright line', !/copyright/i.test(visible));
ok('no “it’s not X, it’s Y” turns in the copy', !/\b(?:it|this|that)[’']s not [^.?!]{1,70}[,;] (?:it|this|that)[’']s\b/i.test(script));
ok('no placeholder text left in', !/lorem ipsum|TODO|FIXME/i.test(visible));
ok('nothing left over from earlier versions', !/Mission: Sense|Vantage|Snackr|Ponder|first-contact-v[12345]\b|Second look|market map|Leads Leg|Leg 1|Fly Leg|six weeks|Week \$\{|our new chip|stand-ins card|The Bandwagon|Measure Twice|voicemail|Open the phone/.test(visible));
ok('the satire names no real company or platform', !/\b(LinkedIn|Facebook|Instagram|TikTok|Twitter|Google|Apple|Microsoft|Amazon|Meta|Samsung|MyFitnessPal|Noom|Fitbit|OpenAI|ChatGPT|Nima)\b/.test(script));
ok('no instruction assumes a touch screen', !/\b[Tt]ap (a|any|the|one|anything)\b/.test(script));
ok('the device never calls food safe: it says found or not found', /peanut found, or not found/.test(script) && !/S1 says[^.]*\bsafe\b/i.test(script));
ok('the S1 is called a sensor', /our new sensor/.test(script) && !/\bnew chip\b|\bthe chip\b/.test(script));
{ const small = [], allow = /^(#tag|\.apic \.sm|\.drow \.dn)$/;
  css.replace(/([^{}]+)\{([^{}]*)\}/g, (m, sel, body) => { sel = sel.trim(); const sizes = [];
    body.replace(/font:([^;]+)/g, (x, v) => { const s = v.match(/(\d+(?:\.\d+)?)px/); if (s) sizes.push(+s[1]); }); body.replace(/font-size:\s*(\d+(?:\.\d+)?)px/g, (x, v) => { sizes.push(+v); });
    sizes.forEach((z) => { if (z < 14 && !allow.test(sel)) small.push(sel + ' ' + z); }); return m; });
  eq('no type on the stage is smaller than 14px', small.join(' | '), ''); }

/* ================= helpers ================= */
const open = [];
function boot(opt) { opt = opt || {}; const errors = [];
  const vc = new VirtualConsole(); vc.on('jsdomError', (e) => { const m = String((e && e.message) || e); if (!/Not implemented|Could not load/.test(m)) errors.push(m.split('\n')[0]); });
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://ep.github.io/pt/field-tools/first-contact/' + (opt.query || ''), virtualConsole: vc,
    beforeParse(w) { if (!opt.slow) w.FC_FAST = true; w.scrollTo = () => {};
      if (opt.size) { w.innerWidth = opt.size[0]; w.innerHeight = opt.size[1]; }
      if (opt.feedback) w.EPKit = { feedback: { on: true } };   /* what PT's feedback kit sets for a tester */
      if (opt.saved != null) w.localStorage.setItem(KEY, opt.saved);
      if (opt.blockStorage) { const S = Object.getPrototypeOf(w.localStorage); S.setItem = () => { throw new Error('blocked'); }; S.getItem = () => { throw new Error('blocked'); }; S.removeItem = () => { throw new Error('blocked'); }; }
      w.addEventListener('error', (e) => errors.push(e.message || String(e)));
      w.addEventListener('unhandledrejection', (e) => errors.push('unhandled ' + ((e.reason && e.reason.message) || e.reason))); } });
  const w = dom.window, d = w.document; open.push(w);
  const $ = (s) => d.querySelector(s), $$ = (s) => [...d.querySelectorAll(s)];
  const click = (s) => { const el = typeof s === 'string' ? $(s) : s; if (!el) throw new Error('nothing to click: ' + s); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); };
  const type = (s, v) => { const el = $(s); el.value = v; el.dispatchEvent(new w.Event('input', { bubbles: true })); };
  const key = (k) => d.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true }));
  const tagNow = () => $('#tag').textContent;
  /* a screen is ready once its tag is up and its forward button can be pressed */
  const ready = (t) => until(() => tagNow() === t && !!$('#go') && !$('#go').disabled);
  /* keeps pressing the screen's own forward button, and a reply once a call has been answered, until fn is true.
     It never answers a ringing call, never picks a group and never runs a card: each test does those itself. */
  async function on(fn, n) { for (let i = 0; i < (n || 90); i++) { let hit = false; try { hit = fn(); } catch (e) {} if (hit) return true;
      const r = $('#replies:not([hidden]) .reply'); if (r) click(r); else { const all = $$('[data-go]').filter((b) => !b.disabled && !b.closest('[hidden]') && b.id !== 'runBtn'); if (all.length) click(all[all.length - 1]); }
      await sleep(8); } return false; }
  const nextUp = () => !!$('#runBtn') && !w.FC.busy();
  /* flies the next card: waits for it to come up, picks the group if it asks for one, and runs it */
  async function flyCard(who) { if (!(await on(nextUp))) throw new Error('no card came up, tag ' + tagNow()); const k = w.FC.nextCard(); if (who) click('#who [data-s="' + who + '"]'); click('#runBtn'); await sleep(10); return k; }
  return { w, d, $, $$, click, type, key, tagNow, ready, on, nextUp, flyCard, errors, FC: () => w.FC };
}
let blank = null;
const saved = (over) => JSON.stringify(Object.assign(JSON.parse(JSON.stringify(blank)), over));

/* ================= 2. the rules, checked directly ================= */
{ const b = boot(); await sleep(60); const F = b.w.FC, S = () => F.state(), reset = () => F.setState(F.fresh());
  blank = F.fresh();
  ok('nothing errors as the page opens', b.errors.length === 0, b.errors[0]);
  const plan = (ks) => { reset(); ks.forEach((k) => S().plan.push(k)); };
  /* runs a list of "card:group" steps the way the flight would, landing the news once day 20 has passed */
  const runAll = (steps) => { reset(); steps.forEach((st) => { const [k, s] = st.split(':'); if (k === 'tape') { F.useTape(); return; } if (k === 'auto') { F.useAuto(); return; } if (F.shockDue()) F.landShock(); if (F.canPlay(k)) F.playNow(k, s || null); }); if (!S().dark) F.landShock(); };

  /* the deck */
  eq('three shelves', F.SHELVES.length, 3);
  ok('four cards on each shelf, twelve in all', F.SHELVES.every((s) => s.ks.length === 4) && F.TK.length === 12 && new Set(F.TK).size === 12);
  eq('the shelves are named for what the crew does', F.SHELVES.map((s) => s.name).join('|'), 'Ask around|Go and see|Test it');
  eq('one of each costs $95,500', F.TK.reduce((a, k) => a + F.T[k].cost, 0), 95500);
  eq('one of each takes 50 days', F.TK.reduce((a, k) => a + F.T[k].days, 0), 50);
  ok('the crew has $60,000 and 30 days, well under what one of each needs', F.K.BUDGET === 60000 && F.K.DAYS === 30);
  ok('every card has a name, a cost, a length in days and a line of what it does', F.TK.every((k) => { const t = F.T[k]; return t.name && t.short && t.cost > 0 && t.days > 0 && t.does && t.fills; }));
  ok('a realistic plan holds eight cards or more', (() => { const cheap = F.TK.map((k) => F.T[k]).sort((a, c) => a.days - c.days); let d = 0, n = 0; for (const t of cheap) { if (d + t.days <= 30) { d += t.days; n++; } } return n >= 8; })());
  ok('four tests, and every one of them asks who it is for', F.TESTK.length === 4 && F.TESTK.every((k) => F.T[k].test && F.T[k].ask));
  ok('every card for one group asks who', F.TK.filter((k) => F.T[k].aim).every((k) => !!F.T[k].ask));
  ok('no card description is long enough to crowd the table', F.TK.every((k) => (F.T[k].name + F.T[k].does + F.T[k].fills).length < 330), F.TK.map((k) => k + ' ' + (F.T[k].name + F.T[k].does + F.T[k].fills).length).join(' '));

  /* the plan */
  reset();
  ok('a plan starts empty', S().plan.length === 0 && F.nextCard() === null);
  ok('adding a card puts it at the end', F.planAdd('experts') && F.planAdd('talk') && S().plan.join() === 'experts,talk');
  eq('a card for everyone can be in the plan once', F.whyNotAdd('experts'), 'Already in the plan.');
  ok('a card for one group can be added again, up to four times', F.planAdd('talk') && F.planAdd('talk') && F.planAdd('talk') && !F.planAdd('talk'));
  eq('and the table says why not', F.whyNotAdd('talk'), 'That is as many of these as a plan can hold.');
  ok('moving and dropping work on the cards still to come', F.planMove(1, -1) && S().plan[0] === 'talk' && F.planDrop(0) && S().plan[0] === 'experts');
  ok('the first card can’t move up, and the last can’t move down', !F.planMove(0, -1) && !F.planMove(S().plan.length - 1, 1));
  plan(['day', 'day', 'day', 'day']);
  ok('a plan can’t run past day 30', F.daysOpen() === 6 && F.whyNotAdd('agency') === 'Not enough days left.' && !F.planAdd('agency'));
  plan(['agency', 'demo']);
  ok('or cost more than the crew has', F.cashOpen() === 16000 && F.whyNotAdd('agency') === 'Not enough money left.');
  plan(['standins', 'standins', 'standins', 'standins', 'experts', 'posts', 'customers', 'mock', 'mock', 'mock', 'mock', 'survey']);
  ok('a plan holds twelve cards', F.rest().length === 12 && F.planWhy('page') === 'A plan holds twelve cards.');
  reset(); F.planAdd('experts'); F.planAdd('talk'); F.planAdd('survey'); F.playNow('experts', null); S().at = 1;
  ok('once a card is flown it can’t be moved or dropped', !F.planDrop(0) && !F.planMove(0, 1) && !F.planMove(1, -1) && F.rest().join() === 'talk,survey');
  ok('the days and money still open count what is left to fly', F.daysOpen() === 30 - 2 - 8 && F.cashOpen() === 60000 - 4000 - 15000);

  /* what each card finds */
  reset();
  ok('at the start, each group is a name from Marketing and nothing else', ['fam1', 'fit1', 'biz1', 'tech1'].every((id) => S().found[id] === 'guess') && Object.keys(S().found).length === 4);
  { const r = F.playNow('experts', null); ok('the experts give a guess at what each group needs', r.g === 3 && ['fam2', 'fit2', 'biz2', 'tech2'].every((id) => S().found[id] === 'guess') && S().days === 2 && S().money === 56000); }
  { const r = F.playNow('talk', 'fam'); ok('interviews turn who and need into evidence for one group', r.g === 6 && S().found.fam1 === 'sure' && S().found.fam2 === 'sure' && r.quote && r.who === 'maya'); }
  { const r = F.playNow('talk', 'fam'); ok('the same card on the same people brings nothing back', r.g === 0 && r.again === true && /already done this/.test(r.what) && S().days === 10); }
  { const r = F.playNow('survey', 'fam'); ok('a survey of a group whose need is known counts them', r.t === 'fam' && r.g === 7 && S().found.fam3 === 'sure'); ok('and three solid rings is a lock', F.locked('fam') && r.locks.join() === 'fam'); }
  reset();
  { const r = F.playNow('standins', 'biz'); ok('asking AI gives one guess, cheaply', r.g === 1 && S().found.biz2 === 'guess' && S().money === 59500 && S().days === 1); }
  { const r = F.playNow('day', 'biz'); ok('a day with them finds something nobody mentioned', r.g === 10 && r.find === 'biz' && S().found.biz2 === 'sure'); }
  reset();
  { const r = F.playNow('mock', 'fam'); ok('a mock-up shown first teaches what people need by what they do with it', r.g === 5 && S().found.fam2 === 'sure' && S().found.fam1 === 'guess' && !F.locked('fam')); }
  reset(); { const r = F.playNow('customers', null); ok('our best customers ask for more of the same, and nothing lands on the radar', r.g === 3 && r.found.length === 0); }

  /* tests follow what the crew believes */
  reset();
  eq('a test pointed at a group the crew knows nothing about tests the board’s idea', F.aimOf('survey', 'fam'), 'board');
  ok('and the card says so before it runs', /has not heard what families need yet, so this will test the board’s idea/.test(F.whyBoard('survey', 'fam')));
  { const r = F.playNow('survey', 'fam'); ok('it counts the board’s idea and is marked too early', r.t === 'board' && r.early && r.g === 5 && S().pile === 1 && !S().found.fam3); }
  { F.playNow('experts', null); eq('a guess is enough for a test to follow', F.aimOf('page', 'fam'), 'fam'); eq('and then the card has nothing to warn about', F.whyBoard('page', 'fam'), ''); }
  ok('the line on a test changes with what it will check', /households/.test(F.lineFor('survey', 'fam')) && /500 adults/.test(F.lineFor('survey', null)));
  ok('tests can be pointed at three groups, the others at four', F.targets('survey').join() === 'fam,fit,biz' && F.targets('talk').join() === 'fam,fit,biz,tech' && F.targets('experts').length === 0);
  reset(); { const r = F.playNow('page', 'fit'); ok('a sign-up page for the board’s idea says no, cheaply', r.t === 'board' && S().doubt === true && !r.early); }

  /* the news */
  reset();
  ok('the news is not due at the start', !F.shockDue());
  F.playNow('talk', 'fit'); F.playNow('survey', 'fit'); F.playNow('bench', null); F.playNow('day', 'fam');
  ok('it is due once day 20 has passed', S().days === 18 && !F.shockDue() && (F.playNow('posts', null), S().days === 20 && F.shockDue()));
  { const ev0 = S().ev, sh = F.landShock(); ok('it takes what rested on Fitness and on the board’s idea', sh.loss.length === 3 && S().ev === ev0 - 6 - 6 - 5, JSON.stringify(sh.loss.map((l) => l.g)));
    ok('Fitness drops off the radar', S().dark && !F.targets('talk').includes('fit') && S().found.fit1 === 'gone');
    ok('families are untouched', S().found.fam1 === 'sure' && S().found.fam2 === 'sure');
    ok('it only lands once', F.landShock().loss.length === 0 && !F.shockDue()); }
  { const r = F.playNow('survey', 'biz'); ok('after the news, a test with nothing to go on checks an idea that is already free', r.t === 'board' && r.g === 0 && /overtaken/.test(F.whyBoard('page', 'biz'))); }
  reset(); F.playNow('page', 'fit'); F.playNow('talk', 'fam'); { const ev0 = S().ev, sh = F.landShock(); ok('a sign-up page that said no is kept: the app proves it right', sh.kept.length === 1 && sh.loss.length === 0 && S().ev === ev0); }

  /* the crew's cards */
  reset();
  ok('five more days, once', F.useTape() && F.limit() === 35 && !F.useTape());
  ok('$10,000 back, once', F.useAuto() && S().money === 70000 && !F.useAuto());
  ok('one change of plan, once', F.useSwap() && !F.useSwap());
  eq('each seat has a job at the table', F.SEATS.map((s) => s.job).filter(Boolean).length, 3);
  ok('and is handed to “the person most likely to”', F.SEATS.every((s) => /^The person most likely to/.test(s.give)));

  /* the board */
  reset(); F.playNow('talk', 'fam'); F.playNow('page', 'fam'); F.landShock();
  { const j = F.judge('fam', 'right'); ok('a lock and a question that is just right are funded', j.v === 'good' && j.stamp === 'Funded' && j.gain === 8); }
  { const j = F.judge('fam', 'narrow'); ok('a question that is too narrow is sent back, lock or no lock', j.v === 'part' && j.stamp === 'Sent back'); }
  { const j = F.judge('biz', 'right'); ok('a good question with nothing behind it is sent back, and the board says what is missing', j.v === 'part' && j.miss === 1 && /who these people are/.test(j.why)); }
  { const j = F.judge('fit', 'right'); ok('a question about Fitness has been overtaken', j.v === 'bad' && j.stamp === 'Overtaken'); }
  { const j = F.judge('brief', 'narrow'); ok('the board’s own idea is always on offer, and always sent back', j.v === 'part' && j.gain === 0); }
  ok('every group has its question at three sizes, shuffled the same way every time', F.QGROUPS.every((g) => F.SCOPES.every((s) => F.LADDER[g][s]) && F.QSHUF[g].slice().sort().join() === 'broad,narrow,right'));

  /* the score, the log and the badges */
  reset(); F.playNow('talk', 'fam'); F.playNow('page', 'fam'); F.landShock(); F.lockNow('fam', 'right');
  { const t = F.tally(), s = F.standing(); eq('five lines in the score', t.lines.length, 5);
    eq('the score adds up', t.total, S().ev * 100 + Math.max(0, S().ev - s.vane) * 50 + Math.round(S().money / 100) + (30 - S().days) * 10 + 1500);
    ok('the shortest way to a lock is two cards, and the log says so', F.LEAN.n === 2 && F.LEAN.cost === 14000 && s.locks.join() === 'fam' && s.funded); }
  runAll(['survey:fam', 'talk:fam', 'talk:fam', 'survey:fit', 'experts', 'customers', 'mock:fam', 'survey:fam']);
  { const v = S().runs.map((r) => F.runVerdict(r).h); eq('the log gives every card a verdict', v.join(' | '), 'Too early | Right on time | Done twice | Done twice | A guess | The business we have | Right on time | Right on time'); }
  ok('each verdict has a line of why', S().runs.every((r) => { const v = F.runVerdict(r); return ['good', 'mid', 'bad'].includes(v.c) && v.t.length > 10; }));
  { const m = F.missLines(); ok('the log says what each group still needed', m.length === 3 && m[0].c === 'good' && /Nobody on your crew met kitchen managers/.test(m[1].t) && m[2].c === 'bad', JSON.stringify(m.map((x) => x.c))); }
  runAll(['page:fit', 'talk:fit', 'day:fam', 'talk:fam', 'standins:biz', 'standins:tech', 'experts']);
  { const v = S().runs.map((r) => F.runVerdict(r).h); eq('and the other verdicts turn up when they should', v.join(' | '), 'A cheap no | Lost to the free app | Right on time | A second look | A guess | A guess | Too late'); }
  ok('Dr. Vane’s plan never changes', F.VANE_PLAN.join() === 'Build,Build,Announce,Build,Build bigger,Announce');
  ok('at most three badges are handed out', F.awards().length <= 3 && F.AWARDS.length >= 9);
  ok('no badge mentions a call or a week', !F.AWARDS.some((a) => /voicemail|week/i.test(a.name + a.line)));

  /* plans that should win, and plans that should not */
  const end = (steps, q) => { runAll(steps); const [g, sc] = q.split(':'); F.lockNow(g, sc || 'right'); const s = F.standing(); return { ev: S().ev, vane: s.vane, funded: s.funded, ahead: s.ahead, score: F.score(), n: S().runs.length, day: S().days }; };
  const WIN = { 'listen, count, then build': [['standins:fam', 'experts', 'talk:fam', 'talk:biz', 'mock:fam', 'survey:fam', 'bench:fam', 'page:fam'], 'fam'], 'two groups': [['talk:fam', 'talk:biz', 'survey:fam', 'survey:biz', 'mock:fam', 'mock:biz', 'page:fam'], 'fam'],
    'kitchens through an agency': [['experts', 'agency:biz', 'survey:biz', 'bench:biz', 'mock:biz', 'page:biz'], 'biz'], 'a cheap no, then a pivot': [['page:fit', 'talk:fam', 'survey:fam', 'mock:fam', 'bench:fam', 'talk:biz', 'posts'], 'fam'],
    'with the crew’s cards': [['experts', 'talk:fam', 'day:biz', 'tape', 'survey:fam', 'survey:biz', 'bench:fam', 'auto', 'mock:fam', 'page:biz'], 'biz'] };
  const LOSE = { 'please the board': [['survey:fit', 'bench:fit', 'demo:fit', 'page:fit', 'customers'], 'brief'], 'fitness all the way': [['talk:fit', 'day:fit', 'survey:fit', 'mock:fit', 'bench:fit'], 'fit'],
    'build first': [['demo:fam', 'bench:fam', 'talk:fam', 'survey:fam'], 'fam'], 'the board, then a late pivot': [['survey:fit', 'bench:fit', 'demo:fit', 'talk:fam', 'survey:fam'], 'fam'] };
  let low = 1e9, high = 0;
  for (const n in WIN) { const r = end(WIN[n][0], WIN[n][1]); low = Math.min(low, r.score); ok('a plan that should win does: ' + n, r.funded && r.ahead && r.n >= 6, JSON.stringify(r)); }
  for (const n in LOSE) { const r = end(LOSE[n][0], LOSE[n][1]); high = Math.max(high, r.score); ok('a plan that should not beat Dr. Vane does not: ' + n, !r.ahead, JSON.stringify(r)); }
  ok('every winning plan outscores every losing one', low > high, low + ' against ' + high);
  { const a = end(['talk:fam', 'page:fam'], 'fam'), c = end(WIN['two groups'][0], 'fam'); ok('two cards get a lock, and a full plan still scores more', a.funded && c.score > a.score + 1000, a.score + ' against ' + c.score); }
  { const r = end(['standins:fam', 'standins:biz', 'standins:fit', 'experts', 'posts', 'customers', 'survey:fam', 'page:fam', 'survey:biz'], 'fam'); ok('a plan that never meets anyone gets no lock', !r.funded); }
  ok('Dr. Vane’s evidence only climbs, until the news', F.RIVALS[0].at.every((v, i, a) => !i || v > a[i - 1]) && F.rivalAt(F.RIVALS[0], 25, true) === F.rivalAt(F.RIVALS[0], 25, false) - F.RIVALS[0].hit);

  /* the words */
  ok('there is one rival, and it is Vane Labs', F.RIVALS.length === 1 && F.RIVALS[0].name === 'Vane Labs');
  ok('eight posts and one after the news, each with a comment from someone in the story', F.POSTS.length === 8 && F.POSTS.concat([F.POST_SHOCK]).every((p) => p.t && p.n && ['His mum', 'The intern', 'Vane Labs'].includes(p.c[0])));
  ok('six calls, three replies each, and the intern has the last word', ['hello', 'start', 'demo', 'talk', 'survey', 'shock'].every((k) => F.CALLS[k] && F.CALLS[k].l && F.CALLS[k].r.length === 3 && F.CALLS[k].r.every((r) => r.t && r.v && r.a)) && Object.keys(F.CALLS).length === 6);
  ok('every card knows which call follows it', F.TK.every((k) => !!F.CALLS[F.T[k].call]));
  ok('the film has six shots, and the last one is the call', F.FILM.length === 6 && F.FILM[5].call === true && F.FILM.slice(0, 5).every((s) => s.cap && s.art && s.cam));
  ok('every sound plays without throwing', F.sounds().length === 0, F.sounds().join(','));
  b.w.close(); }

/* ================= 3. a whole session, through the page's own buttons ================= */
{ const b = boot(), { w, $, $$, click, type, key, tagNow, ready, on } = b; await sleep(60); const F = w.FC, S = () => F.state();
  /* the title and the film */
  ok('the title shows one way in', !!$('#start') && !$('#cont') && $('#menuBtn').hidden);
  const shot = (n) => until(() => tagNow() === '1.' + n && !!$('#go') && !$('#go').disabled);
  click('#start'); await shot(1);
  ok('the film opens on Vane Labs', S().scene === 'film' && /Vane Labs/.test(flat($('#fcap'))) && !!$('.fart') && !$('#menuBtn').hidden);
  ok('the film can be skipped', !!$('#fSkip'));
  click('#go'); await shot(2); ok('shot two: the plan, framed', /He had it framed/.test(flat($('#fcap'))) && /Build\. Build\. Announce\. Build\./.test(flat($('#fsay0'))));
  click('#go'); await shot(3); ok('shot three: the intern asks, and Dr. Vane answers', /want one\?/.test(flat($('#fsay0'))) && /That’s a start/.test(flat($('#fsay1'))));
  click('#go'); await shot(4); ok('shot four: he posts', !$('#fpost').hidden && /Humbled to announce/.test(flat($('#fpost'))) && /people found this inspiring/.test(flat($('#fpost'))));
  click('#go'); await shot(5); ok('shot five: two rockets', /He started first/.test(flat($('#fcap'))));
  click('#go'); await until(() => tagNow() === '1.6');
  ok('the last shot is a call, and the only way on is to answer it', flat($('#go')) === 'Answer' && /Dr\. Vane is calling/.test(flat($('#fcall'))) && $$('[data-go]').length === 1);
  click('#go'); await until(() => tagNow() === '1.7' && !!$('#replies:not([hidden])'));
  ok('he says who he is, and the crew gets three things to say back', /Victor Vane\. Doctor\./.test(flat($('#talkP'))) && $$('#replies .reply').length === 3);
  click($$('#replies .reply')[2]); await until(() => !$('#aside').hidden);
  ok('he answers, and the intern says what is true', /had mine framed/.test(flat($('#backP'))) && /The frame cost more than I do/.test(flat($('#asideP'))));
  click('#talkGo'); await until(() => tagNow() === '2');

  /* crew and ship */
  ok('after the film, the crew', S().scene === 'crew' && S().told.film === true && $$('.ccard').length === 3);
  ok('crew cards carry a job and no power', $$('.ccard .pw').map(flat).join('|') === 'Has the last word on the plan.|Watches the days and the money.|Has the keys.' && !/Power:/.test(flat($('.ccards'))));
  click('#crewGo'); ok('the Designer has to be somebody', /Designer/.test(flat($('#crewHint'))) && tagNow() === '2');
  type('[data-n="0"]', 'Sam'); click('#crewGo'); ok('and one more name', /two first names/.test(flat($('#crewHint'))));
  type('[data-n="1"]', 'Priya'); type('[data-n="2"]', '<b>Jo</b>'); click('#crewGo'); eq('then the ship', tagNow(), '2.1');
  type('#shipIn', 'Boaty'); ok('the patch and the sign take the name as it is typed', /BOATY/.test(flat($('#patchName'))) && flat($('#signT')) === 'Boaty');
  click('#shipGo'); await until(() => /^4/.test(tagNow()));

  /* the briefing */
  ok('the briefing is on the ground, with no radar yet', S().scene === 'brief' && !$('#board') && !!$('.briefing .world'));
  ok('a ship with a famous name gets a word about it first', tagNow() === '4.0' && /Of course it is/.test(flat($('#talkP'))));
  click('#talkGo'); await until(() => tagNow() === '4.1' && !!$('#s1'));
  ok('Jennifer calls the S1 a sensor', /our new sensor\. Wave it over food/.test(flat($('#talkP'))));
  ok('the plate reads nothing until the S1 is over it', !$('#toy').classList.contains('reading'));
  $('#s1').dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await sleep(20);
  ok('moving the S1 over the plate reads it: protein, sugar, and a trace of peanut', $('#toy').classList.contains('reading') && $$('#toy .rd.on').length === 3 && /Peanut\s*a trace/.test(flat($('.reads'))));
  $('#s1').dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); ok('and moving it away clears the reading', !$('#toy').classList.contains('reading') && $$('#toy .rd.on').length === 0);
  click('#talkGo'); await until(() => tagNow() === '4.2'); ok('the board’s group lights up alone', $$('.gtile:not(.dim)').length === 1 && /Fitness/.test(flat($('.gtile:not(.dim)'))));
  click('#talkGo'); await until(() => tagNow() === '4.3'); eq('then all four', $$('.gtile:not(.dim)').length, 4);
  click('#talkGo'); await until(() => tagNow() === '4.4'); ok('a lock is named and drawn: three rings', /We call that a lock/.test(flat($('#talkP'))) && $$('.lockpic li').map(flat).join('|') === 'Who they are|What they need|How many');
  click('#talkGo'); await until(() => tagNow() === '4.5'); ok('30 days, $60,000, and the plan is locked at launch', /30 days and \$60,000/.test(flat($('#talkP'))) && /Once you launch, the plan is locked/.test(flat($('#talkP'))) && /\$60,000/.test(flat($('.means'))));
  click('#talkGo'); await until(() => tagNow() === '6.1');
  ok('the stage card names the stage and who leads it', /Stage 1: Find the right problem/.test(flat($('.legc h1'))) && /Sam leads this stage as the Designer/.test(flat($('.legc .lead'))) && $$('.lpts li').length === 3);
  click('#legGo'); await until(() => tagNow() === '8');

  /* the plan table */
  ok('the plan table is daylight, with the clock running', S().scene === 'plan' && $('#stage').classList.contains('day') && F.clock.mode === 'plan' && Math.round(F.clock.left) === 480);
  eq('twelve cards under three headings', $$('#deck li').length + '/' + $$('#deck h2').length, '12/3');
  ok('each heading says what the crew comes back with', /Second-hand\. You come back with guesses\./.test(flat($$('#deck h2')[0])) && /First-hand\. You come back with evidence\./.test(flat($$('#deck h2')[1])) && /Checks whatever you believe by then\./.test(flat($$('#deck h2')[2])));
  ok('an empty plan says how to start', /Add cards from the left/.test(flat($('#plist'))));
  click('#planGo'); ok('an empty plan can’t be locked', tagNow() === '8' && /Add at least one card/.test(flat($('#planHint'))));
  click('#deck .drow[data-k="talk"]'); ok('choosing a card reads it out', /Interview eight people\./.test(flat($('#about'))) && /You never mention the S1/.test(flat($('#about'))) && $('#deck li[data-k="talk"]').classList.contains('sel'));
  ok('reading a card does not add it', S().plan.length === 0);
  ['survey', 'experts', 'talk', 'mock', 'talk', 'bench', 'page'].forEach((k) => click('[data-add="' + k + '"]'));
  eq('adding puts cards in the plan in order', S().plan.join(), 'survey,experts,talk,mock,talk,bench,page');
  eq('the list shows them numbered', $$('#plist li').map((li) => flat(li.querySelector('i')) + ' ' + flat(li.querySelector('b'))).slice(0, 3).join('|'), '1 Survey 500 people|2 Call four experts|3 Interview eight people');
  ok('the meters add up the days and the money', flat($('#mDays b')) === '26 of 30' && flat($('#mCash b')) === '$44,000 of $60,000');
  ok('cards in the plan are marked, with a count when there are two', $('#deck li[data-k="talk"]').classList.contains('has') && flat($('#deck li[data-k="talk"] .dn')) === '2' && flat($('#deck li[data-k="mock"] .dn')) === '');
  click('[data-add="experts"]'); ok('a second copy of a card for everyone is refused, with the reason', S().plan.length === 7 && /Already in the plan\./.test(flat($('#about em'))));
  click('[data-add="demo"]'); ok('a card that will not fit is refused, with the reason', S().plan.length === 7 && /Not enough days left\./.test(flat($('#about em'))));
  click('#plist [data-down="0"]'); click('#plist [data-down="1"]'); click('#plist [data-down="2"]');
  eq('cards move down the plan', S().plan.join(), 'experts,talk,mock,survey,talk,bench,page');
  click('#plist [data-up="6"]'); click('#plist [data-down="5"]'); eq('and up, and back', S().plan.join(), 'experts,talk,mock,survey,talk,bench,page');
  click('[data-add="standins"]'); click('#plist [data-del="7"]'); ok('a card can be taken out again', S().plan.length === 7 && !$('#deck li[data-k="standins"]').classList.contains('has'));
  ok('the crew’s two cards are on the table, under their owners’ names', $$('#pcards .pcard').length === 2 && /Five more days/.test(flat($$('#pcards .pcard')[0])) && /Priya’s card, once/.test(flat($$('#pcards .pcard')[0])) && /\$10,000 back/.test(flat($$('#pcards .pcard')[1])) && /<b>Jo<\/b>’s card/.test(flat($$('#pcards .pcard')[1])) && !$$('#pcards .pcard')[1].querySelector('small b'));
  click('[data-pow="tape"]'); ok('five more days stretches the mission', F.limit() === 35 && flat($('#mDays b')) === '26 of 35' && /Plan your 35 days/.test(flat($('.plan h1'))) && $('[data-pow="tape"]').getAttribute('aria-pressed') === 'true');
  click('[data-add="day"]'); click('[data-pow="tape"]'); ok('it can’t be taken back while the plan needs the days', F.limit() === 35 && /Take a card out first/.test(flat($('#planHint'))));
  click('#plist [data-del="7"]'); click('[data-pow="tape"]'); ok('but can once the plan fits without it', F.limit() === 30 && S().pow.tape === true && flat($('#mDays b')) === '26 of 30');
  F.step(100); ok('the clock keeps running while the crew plans', Math.round(F.clock.left) <= 380);
  click('#planGo'); await until(() => tagNow() === '3');

  /* the launch */
  ok('locking the plan goes to the launch pad', S().scene === 'launch' && S().first.join() === S().plan.join() && F.clock.mode === null);
  click('#toPlan'); await until(() => tagNow() === '8'); ok('there is a way back to the plan, and the clock picks up where it was', S().scene === 'plan' && Math.round(F.clock.left) <= 380 && Math.round(F.clock.left) > 300 && S().plan.length === 7);
  click('#planGo'); await until(() => tagNow() === '3');
  eq('three keys for three people', $$('#pads .pad').length, 3);
  click('#solo'); ok('one button for one pair of hands', !!$('#onePad') && /Use the keys after all/.test(flat($('#solo'))));
  click('#solo'); ok('and a way back to the keys', $$('#pads .pad').length === 3 && !$('#onePad') && /Launch with one button/.test(flat($('#solo'))));
  click('#solo'); $('#onePad').dispatchEvent(new w.Event('pointerdown', { bubbles: true, cancelable: true }));
  await until(() => S().scene === 'fly' && !!$('#board'), 6000);

  /* in flight */
  ok('after liftoff, the radar', S().scene === 'fly' && !!$('#scope') && $('#stage').classList.contains('night'));
  await until(() => tagNow() === '7' && !!$('#talkP') && flat($('#talkP')).length > 20); ok('Jennifer says what the radar is, once', /This is your radar/.test(flat($('#talkP'))));
  click('#talkGo'); await until(() => tagNow() === '7.1' && /dashed/.test(flat($('#talkP')))); ok('and what a guess, evidence and a lock look like on it', /dashed ring is a guess/.test(flat($('#talkP'))));
  click('#talkGo'); await until(() => b.nextUp());
  ok('the first card in the plan comes up, and nothing else', flat($('.nextc h2')) === 'Call four experts' && /2 days, \$4,000/.test(flat($('.nextc .cost'))) && !$('#who') && !$('#runBtn').disabled);
  ok('the console shows the day, the money and where the crew is in its plan', flat($('#dayT')) === 'Day 1 of 30' && flat($('#moneyT')) === '$60,000' && $$('#strip li').length === 7 && $$('#strip li.next').length === 1 && $$('#strip li.flown').length === 0);
  ok('the cards that follow are named underneath', /Then\s*Interview eight people, Show a rough mock-up, Survey 500 people, and 3 more\./.test(flat($('.then'))));
  ok('the Designer’s card is offered under the Designer’s name', /Sam’s card: change the plan/.test(flat($('#swapBtn'))));
  ok('there is no file until something has come back', $('#fileBtn').hidden);
  ok('no clock runs in flight', F.clock.mode === null && !$('#clock'));
  click('#runBtn'); await ready('11.2');
  ok('the experts report at once, one line each', S().runs.length === 1 && $$('.landed li').length === 4 && /An allergist/.test(flat($('.landed'))));
  ok('Jennifer says what she makes of it, and the evidence goes up', !$('#said').hidden && flat($('#gain b')) === '+3' && flat($('#bugMe')).startsWith('8'));
  ok('the day and the money have moved', flat($('#dayT')) === 'Day 3 of 30' && flat($('#moneyT')) === '$56,000');
  click('#go'); await until(() => b.nextUp());
  ok('after the first card, Dr. Vane rings, and nobody has to answer', F.ringing() && !!$('#ringYes') && !!$('#ringNo') && flat($('.nextc h2')) === 'Interview eight people');
  ok('a card for one group asks who, and can’t run until someone says', /Who should your crew interview\?/.test(flat($('#whoQ'))) && $$('#who .whob').length === 4 && $('#runBtn').disabled);
  click('#runBtn'); ok('running without a group does nothing', S().runs.length === 1);
  click('#ringYes'); await until(() => tagNow() === '12' && !!$('#replies:not([hidden])'));
  ok('answering puts the call where the card was', /I hear your crew has made its first move|asking people things/.test(flat($('#talkP'))) && !F.ringing());
  click($$('#replies .reply')[0]); await until(() => !$('#aside').hidden); click('#talkGo'); await until(() => b.nextUp());
  ok('hanging up puts the same card back, and he doesn’t ring twice', flat($('.nextc h2')) === 'Interview eight people' && !F.ringing() && S().runs.length === 1);
  click('#who [data-s="fam"]'); ok('choosing a group marks it on the card and on the radar', $('#who [data-s="fam"]').getAttribute('aria-pressed') === 'true' && $('#aimShape').getAttribute('d').length > 10 && !$('#runBtn').disabled);
  click('.sname[data-s="biz"]'); ok('a click on the radar is the same as its button', $('#who [data-s="biz"]').getAttribute('aria-pressed') === 'true' && $('#who [data-s="fam"]').getAttribute('aria-pressed') === 'false');
  click('#who [data-s="fam"]'); click('#runBtn'); await ready('11.1');
  ok('the interviews come back with a quote and two rings of evidence', /You interviewed eight parents/.test(flat($('.result h2'))) && /I need to know if there’s any/.test(flat($('.quote'))) && $$('.landed li').length === 2 && flat($('#gain b')) === '+6');
  ok('the radar shows both as evidence', S().found.fam1 === 'sure' && S().found.fam2 === 'sure' && !!$('.contact.sure[data-g="fam"]'));
  click('#go'); await until(() => b.nextUp());
  ok('the file now holds two reports', !$('#fileBtn').hidden && S().file.length === 2);
  click('#fileBtn'); ok('the file opens on the latest report', !!$('#fileSheet') && $$('#flist li').length === 2 && /You interviewed eight parents/.test(flat($('#fpage h2'))) && /Seven of the eight/.test(flat($('#fpage'))) && tagNow() === '11.6');
  click($$('#flist button')[0]); ok('any earlier report can be read again', /You called four experts/.test(flat($('#fpage h2'))) && /An allergist/.test(flat($('#fpage'))));
  key('Escape'); ok('Escape closes the file', !$('#fileSheet') && tagNow() === '9.1', tagNow());
  await b.flyCard('fam'); await ready('11.1'); ok('a mock-up built around a need the crew has heard', /Eleven questions/.test(flat($('#said'))));
  click('#go'); await ready('12.1');
  ok('after three cards, Dr. Vane has posted', /Dr\. Vane has posted/.test(flat($('.pnote'))) && /I’m better at it than most/.test(flat($('.vpost'))) && /Great post, boss/.test(flat($('.vpost'))));
  click('#go'); await until(() => b.nextUp());
  ok('a test asks who, with three groups to choose from', flat($('.nextc h2')) === 'Survey 500 people' && $$('#who .whob').length === 3 && /Who should the survey go to\?/.test(flat($('#whoQ'))));
  click('#who [data-s="biz"]'); ok('pointed at a group the crew has only a guess about, it says what it will ask', /Ask 500 kitchen managers/.test(flat($('#whoLine'))) && $('#whoLine').classList.contains('soft'));
  click('#who [data-s="fam"]'); ok('and the line changes with the group', /Ask 500 households/.test(flat($('#whoLine'))));
  click('#runBtn'); await ready('11.1'); ok('the survey counts households', /58 of the 500 manage a food allergy/.test(flat($('.result'))) && flat($('#gain b')) === '+7');
  click('#go'); await ready('11.5');
  ok('three solid rings is a lock, and the card says what a lock is for', /You have a lock on Families/.test(flat($('.lockp h2'))) && /That is what the board funds/.test(flat($('.lockp'))) && flat($('#go')) === 'Keep flying' && $('.lockarc[data-s="fam"]').classList.contains('on'));
  click('#go'); await until(() => b.nextUp());

  /* the Designer's card */
  click('#swapBtn'); await until(() => tagNow() === '9.5');
  ok('the Designer’s card opens the plan table on the cards still to come', S().scene === 'replan' && flat($('.plan h1')) === 'Change the plan.' && $$('#plist li').length === 3 && flat($('#plist li i')) === '5' && !$('#clock'));
  ok('the meters show what is spent and what is planned', flat($('#mDays b')) === '26 of 30' && flat($('#mCash b')) === '$44,000 of $60,000');
  click('#planKeep'); await until(() => b.nextUp()); ok('keeping the old plan costs nothing', S().pow.swap === true && S().plan.length === 7 && S().changed === 0 && !!$('#swapBtn'));
  click('#swapBtn'); await until(() => tagNow() === '9.5'); click('#plist [data-del="1"]'); click('[data-add="mock"]');
  click('#planGo'); await until(() => b.nextUp());
  ok('locking a new plan uses the card', S().pow.swap === false && S().changed === 1 && S().plan.join() === 'experts,talk,mock,survey,talk,page,mock' && !$('#swapBtn'));
  eq('the plan the crew launched with is remembered', S().first.join(), 'experts,talk,mock,survey,talk,bench,page');

  /* the news */
  await b.flyCard('biz'); await ready('11.1'); click('#go'); await until(() => b.nextUp());
  ok('he posts once on the way up, and no more', S().posted === 1 && S().days === 17 && tagNow() === '9.1');
  await b.flyCard('biz'); await ready('11.1');
  ok('a sign-up page for kitchens counts districts', /200 school districts/.test(flat($('.result'))) && S().days === 22 && F.shockDue());
  click('#go'); await ready('11.5'); click('#go'); await ready('13.1');
  ok('once day 20 has passed, the news breaks', /free app that counts calories from a photo/.test(flat($('.article'))) && !S().dark);
  click('#go'); await ready('13.2');
  ok('the app takes Fitness off the radar and nothing from this crew', S().dark && /Fitness just dropped off your radar/.test(flat($('.impact'))) && /takes nothing from you/.test(flat($('.impact'))) && $('#scope').classList.contains('after'));
  click('#go'); await until(() => tagNow() === '13.3');
  ok('then the crew may plan the days it has left, once', S().scene === 'replan' && S().rmode === 'news' && flat($('.plan h1')) === 'Plan the days you have left.' && $$('#plist li').length === 1 && !$('#planKeep'));
  click('[data-add="bench"]'); click('#plist [data-up="1"]'); click('#planGo'); await ready('12.1');
  ok('after the news he posts once more, and he is fine', S().changedNews && S().changed === 2 && /This is fine/.test(flat($('.vpost'))));
  click('#go'); await until(() => b.nextUp());
  ok('Fitness can’t be chosen any more, and he rings again', $('#who [data-s="fit"]').disabled && /Off the radar/.test(flat($('#who [data-s="fit"]'))) && F.ringing());
  click('#ringNo'); ok('a call that is declined is gone', !F.ringing() && !$('#ringYes') && S().called.shock === true);
  click('#who [data-s="fam"]'); click('#runBtn'); await ready('11.1'); click('#go');
  await b.flyCard('biz'); await ready('11.1'); click('#go'); await ready('13.5');

  /* the board */
  ok('when the plan is flown, the console says so and points at the board', /Your plan is flown/.test(flat($('.donec'))) && /lock on Families and Food businesses/.test(flat($('.donec'))) && flat($('#go')) === 'Go to the board' && S().runs.length === 8);
  click('#go'); await until(() => tagNow() === '14');
  ok('the board asks who the question is for, with no clock', S().scene === 'ask' && $$('#ggrid .gcard').length === 4 && F.clock.mode === null && !$('#clock') && $$('.gcard.lock').length === 2 && $('.gcard[data-qg="fit"]').classList.contains('dark'));
  click('[data-qg="fam"]'); await until(() => tagNow() === '14.1'); ok('three sizes of the same question, and none chosen', $$('#qgrid .qcard').length === 3 && $('#lockQ').disabled);
  click('#qBack'); await until(() => tagNow() === '14'); click('[data-qg="fam"]'); click('[data-q="right"]'); ok('choosing one lets the crew lock it in', !$('#lockQ').disabled);
  click('#lockQ'); await until(() => tagNow() === '15' && !$('#vGo').disabled);
  ok('the board funds it, and says why', flat($('#vstamp')) === 'Funded' && /The board can see who it is for/.test(flat($('#vwhy'))) && $$('#vback li:not([hidden])').length === 3);
  click('#vGo'); await until(() => tagNow() === '15.1' && !$('#vGo').disabled); ok('then Jennifer, and eight more evidence', !$('#said').hidden && /can’t wave it away/.test(flat($('#said'))) && flat($('#gain b')) === '+8' && !$('#vwhy'));
  click('#vGo'); await ready('17');

  /* the flight log, the score */
  ok('the flight log lists every card with a verdict', S().scene === 'results' && $$('.logl li').length === 8 && /Expert calls/.test(flat($$('.logl li')[0])) && /A guess/.test(flat($$('.logl li')[0])) && /Interviews, families/.test(flat($$('.logl li')[1])) && /Right on time/.test(flat($$('.logl li')[1])));
  ok('the radar beside it shows everything, found or not', !!$('.contact.missed') && $('#bar').classList.contains('off'));
  click('#go'); await ready('17.1');
  ok('then what was out there: each group, the shortest way to a lock, and Dr. Vane’s plan', $$('.miss li').length === 3 && /A lock/.test(flat($$('.miss li')[0])) && /Taken by the free app on day 20/.test(flat($('.miss'))) && /Interviews, then a sign-up page\. 9 days and \$14,000\./.test(flat($('.lean'))) && /It never changed/.test(flat($('.vplan'))));
  click('#logBack'); await ready('17'); click('#go'); await ready('17.1'); click('#go');
  await ready('16.3');
  ok('the score counts up to the total', flat($('#totN')) === F.tally().total.toLocaleString('en-US') && $$('.tally .tl:not([hidden])').length === 5 && /Stage 1 score/.test(flat($('.debrief h1'))));
  ok('badges come with a line each', !$('#awrow').hidden && $$('#awrow li').length === F.awards().length && F.awards().length > 0);
  const total = F.tally().total;
  click('#go'); await until(() => tagNow() === '18');

  /* Earth */
  ok('splashdown: three steps on your own work', /Back on Earth/.test(flat($('.splash h1'))) && /Three short steps, 8 minutes/.test(flat($('.splash'))));
  click('#earthGo'); await until(() => tagNow() === '19'); ok('the clock starts on Earth', F.clock.mode === 'earth');
  click('#eNext'); ok('step one needs a piece of work', /Type one piece of work/.test(flat($('#ehint'))) && tagNow() === '19');
  type('#workIn', 'the monthly report'); click('#eNext'); await until(() => tagNow() === '20');
  ok('step two is people and needs, with no switches and no second radar', $$('.prow').length === 4 && !$('[data-heard]') && !$('.es') && !/Evidence|A guess/.test(flat($('.prows'))));
  click('#eNext'); ok('it needs one person and one need', /at least one person/.test(flat($('#ehint'))));
  type('.pin.who[data-i="0"]', 'a new client'); type('.pin.need[data-i="0"]', 'see <i>their</i> numbers the same day'); click('#eNext'); await until(() => tagNow() === '21');
  click('#eNext'); ok('step three needs a person picked', /Pick one of the people/.test(flat($('#ehint'))));
  click('[data-pick="0"]'); ok('picking writes the question', /How might we help a new client see <i>their<\/i> numbers the same day\?/.test($('#tidy').value) && !$('#sentence i'));
  click('[data-size="right"]'); ok('and the page says why the next step is a conversation', /It stays a guess until you ask the person it is about/.test(flat($('.verdictline'))) && !$('#fcrow').hidden);
  click('#eNext'); ok('who first, and by when', /who you’ll talk to first/.test(flat($('#ehint'))));
  type('#whoIn', 'Dana'); type('#whenIn', 'Friday'); click('#eNext'); await until(() => tagNow() === '23');

  /* the end */
  ok('stage 1 ends with the score and the question', /Stage 1 is done/.test(flat($('.end h1'))) && flat($('.end .score b')) === (total + 500).toLocaleString('en-US') && /Dana/.test(flat($('.end .first'))));
  ok('the end names both finishes and no rank', /Boaty finished with \d+ evidence\. Vane Labs finished with \d+\./.test(flat($('.end .rank'))) && !/of 4/.test(flat($('.end'))));
  ok('typed text is never run as markup', !$('.end .note i') && /<i>their<\/i>/.test(flat($('.end .note'))));
  ok('four ways on: a new mission, the stage again, a prompt, the result', ['#fresh', '#again', '#askAI', '#copy'].every((s) => !!$(s)) && flat($('#askAI')) === 'Copy a prompt for your AI');
  { const t = F.resultText(); ok('the result to copy has the ship, the crew, the score, the cards and the question', /^Boaty \(Sam \(Designer\), Priya \(Astronaut\), <b>Jo<\/b> \(Developer\)\)/.test(t) && /First Contact, stage 1: score/.test(t) && /Cards flown: Expert calls, Interviews \(families\)/.test(t) && /First contact: Dana, by Friday/.test(t) && !/undefined|null/.test(t)); }
  { const t = F.aiPrompt(); ok('the prompt asks an AI to help prepare the conversation and to leave the answer to the person', /I am working on this question: How might we help a new client/.test(t) && /I am going to talk to Dana by Friday/.test(t) && /which parts of my question are still guesses/.test(t) && /Do not answer the question for me/.test(t) && !/undefined/.test(t)); }
  ok('nothing errored in the whole session', b.errors.length === 0, b.errors.slice(0, 3).join(' | '));
  ok('the game was saved as it went', JSON.parse(w.localStorage.getItem(KEY)).scene === 'end');
  click('#again'); await until(() => /^4/.test(tagNow())); ok('flying the stage again keeps the crew and skips the film', S().scene === 'brief' && S().names[0] === 'Sam' && S().runs.length === 0 && S().plan.length === 0 && S().money === 60000);
  w.close(); }

/* ================= 4. other endings, saved games, the menu, and a browser that blocks storage ================= */
{ /* a short plan: the news lands on the way to the board, and the board sends its own idea back */
  const b = boot(), { w, $, $$, click, tagNow, ready, on } = b; await sleep(60); const F = w.FC, S = () => F.state();
  F.jump('plan'); await until(() => tagNow() === '8');
  ['survey', 'bench'].forEach((k) => click('[data-add="' + k + '"]')); click('#planGo'); await until(() => tagNow() === '3');
  click('#solo'); $('#onePad').dispatchEvent(new w.Event('pointerdown', { bubbles: true, cancelable: true })); await until(() => S().scene === 'fly' && !!$('#board'), 6000);
  await on(() => b.nextUp()); click('#who [data-s="fam"]');
  ok('a test run first warns that it will test the board’s idea', /has not heard what families need yet, so this will test the board’s idea/.test(flat($('#whoLine'))) && !$('#whoLine').classList.contains('soft'));
  click('#runBtn'); await ready('11.1'); ok('and it does', S().runs[0].t === 'board' && S().runs[0].early === 1 && /Five hundred adults/.test(flat($('.result h2'))));
  click('#go'); await on(() => b.nextUp()); ok('with one card left, nothing is listed after it', !$('.then'));
  await b.flyCard('fam'); await ready('11.1'); click('#go'); await ready('13.1');
  ok('a plan that ends before day 20 meets the news on the way to the board', S().days === 8 && !S().dark);
  click('#go'); await ready('13.2'); ok('and the app takes both tests', /Tests that said yes to the board’s idea/.test(flat($('.loss'))) && S().ev === 5);
  click('#go'); await ready('13.5'); ok('no new plan is offered then', S().scene === 'fly' && /no lock on any group/.test(flat($('.donec'))) && /22 days and \$46,000 left/.test(flat($('.donec'))));
  click('#go'); await until(() => tagNow() === '14'); click('[data-qg="brief"]'); await until(() => tagNow() === '14.1'); ok('the board’s idea is on offer as a question', $$('#qgrid .qcard').length === 1 && !$('#lockQ').disabled);
  click('#lockQ'); await until(() => tagNow() === '15' && !$('#vGo').disabled); ok('and is sent back', flat($('#vstamp')) === 'Sent back' && /no person in it/.test(flat($('#vwhy'))));
  click('#vGo'); await until(() => tagNow() === '15.1' && !$('#vGo').disabled); click('#vGo'); await ready('17');
  ok('the log calls both cards what they were', $$('.logl li.bad').length === 2 && /Too early/.test(flat($('.logl'))) && /The free app took it/.test(flat($('.logl'))));
  click('#go'); await ready('17.1'); ok('and says what families and kitchens still needed', /Nobody on your crew met parents/.test(flat($('.miss'))) && /Nobody on your crew met kitchen managers/.test(flat($('.miss'))));
  ok('nothing errored', b.errors.length === 0, b.errors[0]); w.close(); }

{ /* saved games */
  const mk = (over) => saved(Object.assign({ names: ['Sam', 'Priya', ''], ship: 'Tidy', told: { film: true, radar: true } }, over));
  const a = boot({ saved: mk({ scene: 'plan', plan: ['experts', 'talk'] }) }); await sleep(60);
  ok('a saved game offers to continue', !!a.$('#cont') && !!a.$('#start'));
  a.click('#cont'); await until(() => a.tagNow() === '8'); ok('and comes back to the plan table with the plan', a.$$('#plist li').length === 2 && a.FC().state().ship === 'Tidy'); a.w.close();
  const c = boot({ saved: mk({ scene: 'fly', plan: ['experts', 'talk'], first: ['experts', 'talk'] }) }); await sleep(60); c.click('#cont'); await until(() => c.nextUp());
  ok('or to the next card in flight', flat(c.$('.nextc h2')) === 'Call four experts' && flat(c.$('#bugMe')) === '5'); c.w.close();
  const d = boot({ saved: mk({ scene: 'fly', plan: ['experts'], at: 3 }) }); await sleep(60); ok('a saved game that doesn’t add up is not offered', !d.$('#cont')); d.w.close();
  const e = boot({ saved: '{"v":5,"scene":"plan"}' }); await sleep(60); ok('nor is one from an earlier version', !e.$('#cont')); e.w.close();
  const f = boot({ saved: 'not json' }); await sleep(60); ok('nor is a broken one', !f.$('#cont') && f.errors.length === 0); f.w.close();
  const g = boot({ saved: mk({ scene: 'fly', names: ['', '', ''], plan: ['experts'] }) }); await sleep(60); g.click('#cont'); await until(() => g.tagNow() === '2'); ok('a saved game with no crew goes back to the crew', g.FC().state().scene === 'crew'); g.w.close();
  const h = boot({ saved: mk({ scene: 'film', told: {} }) }); await sleep(60); h.click('#cont'); await until(() => h.tagNow() === '1.1'); h.click('#fSkip'); await until(() => h.tagNow() === '2'); ok('the film can be skipped straight to the crew', h.FC().state().told.film === true); h.w.close(); }

{ /* the menu, a tester's address, and a browser that blocks storage */
  const b = boot(), { w, $, $$, click, key, tagNow } = b; await sleep(60); const F = w.FC;
  key('p'); ok('the menu stays shut on the title', !$('.menu'));
  click('#start'); await until(() => tagNow() === '1.1'); key('p');
  ok('P opens the menu: sound, and time to plan', !!$('.menu') && $$('[data-snd]').length === 2 && $$('[data-secs]').map(flat).join('|') === '6 minutes|8 minutes|10 minutes|No clock' && !$('[data-jump]'));
  click('[data-secs="600"]'); eq('the time to plan can be changed', F.state().secs, 600); click('[data-snd="0"]'); eq('and the sound turned off', F.state().sound, false);
  key('Escape'); ok('Escape closes it', !$('.menu'));
  F.jump('plan'); await until(() => tagNow() === '8'); eq('the plan table then runs on the new time', Math.round(F.clock.left), 600);
  key('p'); click('[data-secs="0"]'); key('Escape'); ok('with no clock, nothing counts down', F.clock.mode === null);
  w.close();
  const t = boot({ query: '?test' }); await sleep(60); t.click('#start'); await until(() => t.tagNow() === '1.1'); t.key('p');
  ok('a tester’s address shows the jump list', t.$$('[data-jump]').length === 15);
  for (const s of ['crew', 'ship', 'brief', 'mission', 'plan', 'launch', 'fly', 'news', 'replan', 'ask', 'results', 'earth', 'end']) { t.FC().jump(s); await sleep(30); }
  ok('every jump lands without an error', t.errors.length === 0, t.errors.slice(0, 2).join(' | ')); eq('the last jump is the end', t.FC().state().scene, 'end'); t.w.close();
  const n = boot({ blockStorage: true }); await sleep(60); n.click('#start'); await until(() => n.tagNow() === '1.1'); n.click('#fSkip'); await until(() => n.tagNow() === '2');
  ok('with storage blocked, the game still plays', n.errors.length === 0 && n.FC().state().scene === 'crew'); n.w.close(); }

{ /* the clock runs out at the plan table */
  const b = boot(), { w, $, click, tagNow } = b; await sleep(60); const F = w.FC;
  F.jump('plan'); await until(() => tagNow() === '8'); click('[data-add="talk"]'); F.step(481);
  ok('when the time to plan runs out, the table says what it costs', /Out of time\. Every 5 seconds now costs \$250\./.test(flat($('#overnote'))) && !$('#overnote').hidden);
  F.step(10); ok('and the money goes, with the meter following', F.state().money === 59500 && flat($('#mCash b')) === '$9,000 of $59,500');
  click('#planGo'); await until(() => tagNow() === '3'); F.step(60); eq('locking the plan stops it', F.state().money, 59500); w.close(); }

/* ================= 5. the feedback board's hook ================= */
{ const b = boot({ feedback: true }), { w, $, tagNow } = b; await sleep(60); const t = w.EPKit.tool, F = w.FC;
  ok('the page tells the feedback kit what it is', t.id === 'first-contact' && t.name === 'First Contact' && t.version === 'Stage 1');
  const secs = t.sections(), all = secs.flatMap((s) => s.screens);
  eq('eight sections', secs.map((s) => s.name).join('|'), 'Opening|Briefing|The plan|In flight|The news|The board|Results|Back on Earth');
  ok('forty-two screens, each named once', all.length === 42 && new Set(all).size === 42, String(all.length));
  eq('the title reports as the title', t.screen(), 'title');
  const bad = [];
  for (const sc of all) { const okd = t.restore({ screen: sc }); await sleep(sc === 'verdict' || sc === 'score' || sc === 'launch' ? 60 : 25); const now = t.screen(); if (!okd || now !== sc) bad.push(sc + '→' + now); }
  eq('every screen can be rebuilt, and reports its own name', bad.join(' '), '');
  ok('rebuilding screens throws nothing', b.errors.length === 0, b.errors.slice(0, 3).join(' | '));
  ok('a screen the page doesn’t have is refused', t.restore({ screen: 'nope' }) === false && t.restore({}) === false);
  ok('every tag the game sets belongs to a screen', Object.values(F.TAGS).every((s) => s === 'away' || all.includes(s)));
  t.restore({ screen: 'plan-full' }); ok('a rebuilt screen uses a made-up crew, with the sound off and the clock still', F.state().names.join() === 'Sam,Priya,Jo' && F.state().sound === false && F.clock.on === false && w.FC_FAST === true);
  ok('names the crew typed are marked private for the feedback board', !!$('[data-feedback-private]'));
  t.restore({ screen: 'next-who' }); await sleep(30); w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'x', bubbles: true })); eq('once someone takes over, it names the screen that is really up', t.screen(), 'next-who');
  { const st = t.state(); ok('the state it reports is small and has nothing typed in it', Object.keys(st).join() === 'scene,day,card,appLanded' && !JSON.stringify(st).includes('Sam')); }
  w.close(); }
/* a tester sees PT's comment bar along the bottom of the window, and the stage has to leave it room */
{ const box = (w) => { const m = /translate\(([-\d.]+)px(?:,\s*([-\d.]+)px)?\) scale\(([-\d.]+)\)/.exec(w.document.querySelector('#stage').style.transform) || []; return { scale: +m[3], bottom: +(m[2] || 0) + 720 * +m[3] }; };
  const plain = boot({ size: [1280, 720] }), tester = boot({ size: [1280, 720], feedback: true }); await sleep(60);
  const a = box(plain.w), c = box(tester.w);
  ok('on a normal visit the stage fills a 1280 by 720 window', a.scale === 1 && a.bottom === 720, JSON.stringify(a));
  ok('for a tester the stage stops 64px above the bottom of the window, clear of the comment bar', c.bottom <= 656.01 && c.scale > 0.9 && c.scale < 1, JSON.stringify(c));
  eq('the comment bar is asked to sit at the bottom centre', tester.w.EPKit.tool.dot, 'bottom-center');
  plain.w.close(); tester.w.close(); }

for (const w of open) { try { w.close(); } catch (e) {} }
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
