/* qa-first-contact.mjs: tests ../../field-tools/first-contact/index.html (First Contact, Leg 1) in a simulated browser.
   Run from the repo root, after: npm install jsdom
     node _backend/tests/qa-first-contact.mjs
   The game is one file with no backend. It checks the file itself, then the rules directly (fifteen tactics on three
   shelves, tests that follow what the crew believes, a mock-up that teaches, the three rings and the lock, the free app,
   the question at three sizes and its two-part verdict, powers, scoring, Dr. Vane's calls, and scripted crews that
   should win or lose), then plays whole sessions through the page's own buttons, and last the hook the feedback board uses. */
import { JSDOM, VirtualConsole } from 'jsdom';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';
import { execFileSync } from 'child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] || path.join(here, '../../field-tools/first-contact/index.html');
const html = fs.readFileSync(file, 'utf8');
const KEY = 'first-contact-v5';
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
ok('nothing left over from earlier versions', !/Mission: Sense|Vantage|Snackr|Ponder|Too wide|first-contact-v[1234]\b|HABITS|72% said|about a third|Doug Dietz|GE Healthcare|Second-hand so far|Allergy parents|Gym-goers|Swapped ingredients|binder/.test(visible));
ok('the satire names no real company or platform', !/\b(LinkedIn|Facebook|Instagram|TikTok|Twitter|Google|Apple|Microsoft|Amazon|Meta|Samsung|MyFitnessPal|Noom|Fitbit|OpenAI|ChatGPT|Nima)\b/.test(script));
ok('no instruction assumes a touch screen', !/\b[Tt]ap (a|any|the|one|anything)\b/.test(script));
ok('the device never calls food safe: it says found or not found', /peanut found, or not found/.test(script) && !/S1 says[^.]*\bsafe\b/i.test(script));
{ const small = [], allow = /^(#tag|\.apic \.sm|\.chart \.ev text|\.et,\.pn)$/;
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
  const tagNow = () => $('#tag').textContent;
  /* keeps pressing the screen's own forward button, and a reply once a call has been answered, until fn is true.
     It never answers a ringing call: nobody has to, and each test that wants a call picks it up itself. */
  async function on(fn, n) { for (let i = 0; i < (n || 80); i++) { let hit = false; try { hit = fn(); } catch (e) {} if (hit) return true;
      const r = $('#replies:not([hidden]) .reply'); if (r) click(r); else { const all = $$('[data-go]').filter((b) => !b.disabled && !b.closest('[hidden]')); if (all.length) click(all[all.length - 1]); }
      await sleep(8); } return false; }
  const idle = () => !!$('#hand') && !w.FC.busy();
  async function tactic(k, t) { await on(idle); const sh = w.FC.T[k].shelf; if (w.FC.state().shelf !== sh) click('[data-shelf="' + sh + '"]');
    click('.tcard[data-k="' + k + '"]'); click('#runIt'); if (t) { if (t === 'board') click('#aimCore'); else w.FC.pick(t); } await sleep(8); }
  return { w, d, $, $$, click, type, tagNow, on, idle, tactic, errors, FC: () => w.FC };
}
const crewOf = (names, ship) => JSON.stringify(Object.assign(JSON.parse(JSON.stringify(blank)), { names, ship }));
let blank = null;

/* ================= 2. the rules, checked directly ================= */
{ const b = boot(); await sleep(60); const F = b.w.FC, S = () => F.state(), reset = () => F.setState(F.fresh());
  blank = F.fresh();
  ok('nothing errors as the page opens', b.errors.length === 0, b.errors[0]);
  const GROUPS = ['fam', 'fit', 'biz', 'tech'];

  /* the shelves */
  eq('three shelves', F.SHELVES.length, 3);
  ok('five tactics on each shelf, fifteen in all', F.SHELVES.every((s) => s.ks.length === 5) && F.TK.length === 15 && new Set(F.TK).size === 15);
  eq('one of each costs $103,000', F.TK.reduce((a, k) => a + F.T[k].cost, 0), 103000);
  eq('one of each takes 15 weeks', F.TK.reduce((a, k) => a + F.T[k].weeks, 0), 15);
  ok('the crew has $60,000 and six weeks, well under what one of each needs', F.K.BUDGET === 60000 && F.K.WEEKS === 6);
  eq('four of them are tests', F.TESTK.join(','), 'survey,page,bench,demo');
  ok('every tactic has a name, a line for its card and a shelf', F.TK.every((k) => F.T[k].name && F.T[k].does && F.SHELVES.some((s) => s.id === F.T[k].shelf && s.ks.includes(k))));
  ok('every tactic that is not a test says what it can fill', F.TK.filter((k) => !F.T[k].test).every((k) => /\.$/.test(F.T[k].fills)));
  ok('every test has a line and a result for the board’s idea, for after the free app, and for each of three needs',
    F.TESTK.every((k) => ['board', 'fam', 'biz', 'fit'].every((t) => F.TESTS[k].line[t] && F.TESTS[k][t] && F.TESTS[k][t].what && F.TESTS[k][t].react) && F.TESTS[k].late && F.TESTS[k].late.what));
  ok('every result that chooses a group is written for all four groups', ['talk', 'day', 'agency'].every((k) => GROUPS.every((s) => F.BACK[k][s].what && F.BACK[k][s].react && F.GAIN[k][s] > 0))
    && ['first', 'around'].every((m) => GROUPS.every((s) => F.MOCK[m][s].what && F.MOCK[m][s].react)) && GROUPS.every((s) => F.STANDINS[s] && F.FIND[s]));
  ok('every name on the radar is short enough to read at a glance, and a need is named by the question those people ask', F.CONTACTS.every((c) => c.name.length <= 30) && ['fam2', 'fit2', 'biz2', 'tech2'].every((id) => /\?$/.test(F.CONTACTS.find((c) => c.id === id).name)));

  /* what the crew believes, and what a test may check */
  reset();
  eq('at the start a test can only check the board’s idea', F.testTargets('survey').join(','), 'board');
  ok('and the survey card says so in plain words', /exactly what is in their food/.test(F.lineFor('survey')));
  const early = F.outcome('survey', 'board');
  ok('played first, the survey returns a number about the board’s idea', early.g > 0 && /41%/.test(early.what));
  F.playNow('map');
  ok('the market map guesses at who is out there for all four groups', ['fam1', 'fit1', 'biz1', 'tech1'].every((id) => S().found[id] === 'guess'));
  ok('knowing who is out there does not open a test', F.testTargets('survey').join(',') === 'board');
  const ex = F.playNow('experts');
  ok('four experts leave four guesses, one need for each group', ['fam2', 'fit2', 'biz2', 'tech2'].every((id) => S().found[id] === 'guess' && S().src[id] === 'experts') && ex.found.join(',') === 'fam2,fit2,biz2,tech2' && ex.experts === true);
  ok('each expert speaks for one group', F.EXPERTS.map((e) => e.g).join(',') === 'fam,fit,biz,tech' && F.EXPERTS.every((e) => e.who && /\.$/.test(e.says)));
  eq('a survey or a sign-up page can count a guess', F.testTargets('survey').join(',') + '|' + F.testTargets('page').join(','), 'board,fam,biz,fit|board,fam,biz,fit');
  eq('the bench and a demo wait until a need is evidence', F.testTargets('bench').join(',') + '|' + F.testTargets('demo').join(','), 'board|board');
  ok('a new idea of what a group needs is reported once, so the tests can change', ex.learned.join(',') === 'fam,biz,fit' && ex.first === true);
  ok('what a guess says on the radar names where it came from', /What families need\. A guess, from the expert calls\./.test(F.intelSub('fam2')) && /Nobody on your crew has heard it from them yet/.test(F.intelText('fam2')));
  const r1 = F.playNow('talk', 'fam');
  ok('interviews turn who and need into evidence for that group', S().found.fam1 === 'sure' && S().found.fam2 === 'sure' && r1.found.join(',') === 'fam1,fam2' && r1.before.fam2 === 'guess' && r1.learned.length === 0);
  ok('and the radar says so', /What families need\. Evidence, from your interviews\./.test(F.intelSub('fam2')) && /food someone else made/.test(F.intelText('fam2')));
  eq('now the bench can test what families need', F.testTargets('bench').join(','), 'board,fam');
  eq('and the card shows the newest belief', F.belief('bench'), 'fam');
  ok('the survey card can ask about the need', /cannot be sure a food is safe/.test(F.lineFor('survey', 'fam')));
  ok('phone makers never become a target for a test', (F.playNow('talk', 'tech'), !F.testTargets('survey').includes('tech') && !F.testTargets('bench').includes('tech')));
  ok('there is no lock yet', !F.locked('fam'));

  /* a rough mock-up is for learning, and it is never worth nothing */
  reset(); const m1 = F.playNow('mock', 'fam');
  ok('shown to people the crew knows nothing about, a mock-up shows what they need', m1.g === 5 && S().found.fam2 === 'sure' && S().src.fam2 === 'mock' && /does it tell me if there is peanut in it/.test(m1.what));
  ok('it does not tell the crew who they are', !S().found.fam1 && !F.locked('fam'));
  ok('and it opens every test on that need', F.testTargets('bench').includes('fam') && F.testTargets('survey').includes('fam') && m1.learned.join() === 'fam');
  reset(); F.playNow('experts'); const m2 = F.playNow('mock', 'biz');
  ok('built around a guess, a mock-up turns the guess into evidence', m2.before.biz2 === 'guess' && S().found.biz2 === 'sure' && m2.found.join() === 'biz2' && /nine questions worth answering/.test(m2.what) && S().runs[1].ar === 1);
  reset(); F.playNow('talk', 'fam'); const m3 = F.playNow('mock', 'fam');
  ok('built around a need the crew has heard, it earns evidence and adds a line to that need', m3.g === 5 && m3.found.length === 0 && m3.note === 'fam' && /eleven questions/.test(F.needNotes('fam').join(' ')) && /eleven questions/.test(F.intelText('fam2')));
  ok('a mock-up can be shown to each group once', !F.aimable('mock').includes('fam') && F.aimable('mock').length === 3);
  ok('no mock-up shown to anyone earns nothing', ['first', 'around'].every((m) => GROUPS.every((s) => F.MOCK[m][s].g > 0)));

  /* time in the field */
  eq('a first day with a group is the most a crew can learn in person', (reset(), F.playNow('day', 'biz').g), 10);
  ok('and it turns up something nobody mentioned', !!S().finds.biz && /insurer/.test(F.intelText('biz2')));
  eq('interviewing a group the crew has already spent a day with adds almost nothing', F.playNow('talk', 'biz').g, 1);
  reset(); F.playNow('talk', 'fam'); const d2 = F.playNow('day', 'fam');
  ok('a day with a group the crew has interviewed adds half of a first visit, and still finds something', d2.g === 5 && d2.find === 'fam' && d2.found.length === 0);
  eq('an agency study after a day in the field adds almost nothing', (reset(), F.playNow('day', 'biz'), F.playNow('agency', 'biz').g), 1);
  ok('a tactic that chooses a group can be played again on another group, but not twice on one', (reset(), F.playNow('talk', 'fam'), !F.aimable('talk').includes('fam') && F.aimable('talk').length === 3));
  ok('a tactic that chooses nothing is played once', (reset(), F.playNow('experts'), F.done('experts') && !F.canPlay('experts')));
  ok('second-hand tactics are worth little once the crew has heard it all for itself', (reset(), F.playNow('talk', 'fam'), F.playNow('talk', 'fit'), F.outcome('posts').g === 1 && F.outcome('rivals').g === 1 && /already heard/.test(F.outcome('posts').what)));
  ok('AI stand-ins guess at one need, and add nothing to a need the crew has heard', (reset(), F.playNow('standins', 'biz').g === 1 && S().found.biz2 === 'guess' && S().src.biz2 === 'standins' && (F.playNow('talk', 'fam'), F.outcome('standins', 'fam').g === 0)));
  ok('a market map of groups the crew has met is stale', (reset(), GROUPS.forEach((s) => F.playNow('talk', s)), F.outcome('map').g === 0));

  /* the lock */
  reset(); F.playNow('talk', 'fam'); const r2 = F.playNow('survey', 'fam');
  ok('a survey aimed at a need fills how many', S().found.fam3 === 'sure' && S().src.fam3 === 'survey');
  ok('three solid rings for one group is a lock, reported once', F.locked('fam') && r2.locks.join(',') === 'fam' && F.lockList().join(',') === 'fam');
  ok('a sign-up page fills how many too, and a second count adds less', (reset(), F.playNow('talk', 'biz'), F.playNow('page', 'biz'), F.locked('biz') && F.outcome('survey', 'biz').g === 3));
  ok('counting a guess fills how many, and is not a lock', (reset(), F.playNow('experts'), F.playNow('survey', 'fam'), S().found.fam3 === 'sure' && !F.locked('fam')));
  ok('a mock-up and a count are not a lock: nobody has sat down with these people', (reset(), F.playNow('mock', 'fam'), F.playNow('survey', 'fam'), !F.locked('fam') && F.judge('fam', 'right').miss === 1));
  ok('a bench test aimed at a need earns evidence, fills no ring and adds a line to the need', (reset(), F.playNow('talk', 'fam'), F.playNow('bench', 'fam').g >= 5 && !S().found.fam3 && /trace of peanut/.test(F.needNotes('fam')[0])));
  ok('a test can be run once on each thing it can check', (reset(), F.playNow('talk', 'fam'), F.playNow('survey', 'board'), F.playNow('survey', 'fam'), F.done('survey')));
  ok('calling our best customers earns a little and fills nothing', (reset(), F.playNow('customers').g === 3 && Object.keys(S().found).length === 0));

  /* time, money, powers */
  reset();
  ok('a tactic the crew cannot afford is refused, with the reason', (S().money = 5000, !F.canPlay('talk') && F.whyNot('talk').t === 'Not enough money'));
  ok('and the power that would fix it is named', F.whyNot('talk').fix === 'auto');
  reset(); S().weeks = 5;
  ok('a tactic that will not fit in the weeks left is refused', !F.canPlay('demo') && F.whyNot('demo').t === 'Not enough weeks' && F.whyNot('demo').fix === 'tape');
  ok('duct tape gives one more week, once', F.useTape() && F.limit() === 7 && !F.useTape() && F.canPlay('demo'));
  ok('automating gives $10,000 back, once', (reset(), F.useAuto() && S().money === 70000 && !F.useAuto()));
  reset();
  ok('a second look needs a group the crew has met', F.lookTargets().length === 0 && !F.powerReady('look'));
  F.playNow('talk', 'fam');
  ok('then it turns up what nobody mentioned, for 3 evidence, once', F.lookTargets().join(',') === 'fam' && F.useLook('fam').g === 3 && !!S().finds.fam && F.lookTargets().length === 0 && !S().pow.look);

  /* the free app */
  reset();
  ok('the free app is not due at the start', !F.shockDue());
  F.playNow('survey', 'board'); F.playNow('bench', 'board'); F.playNow('talk', 'fit');
  ok('it is not due after three weeks', S().weeks === 3 && !F.shockDue());
  const pg = F.playNow('page', 'board');
  ok('it is due once week 4 ends', S().weeks === 4 && F.shockDue() && F.K.SHOCK_WEEK === 4);
  ok('a sign-up page for the board’s idea comes back as a clear no, and that is evidence', pg.g === 4 && S().doubt === true && S().pile === 2 && /44 left an address/.test(pg.what) && /sign-up page said no/.test(F.intelText('core')));
  const before = S().ev, loss = F.shockLoss();
  eq('the app takes the tests that said yes to the board’s idea, and everything about fitness', loss.map((l) => l.k + ':' + l.cat).join(','), 'survey:board,bench:board,talk:fit');
  const sh = F.landShock();
  ok('the page that said no is kept, because the app proves it right', sh.kept.length === 1 && S().ev === F.K.START + 4);
  ok('the losses add up to what was lost', -sh.loss.reduce((a, l) => a + l.g, 0) === before - S().ev);
  ok('fitness is off the radar and closed', S().found.fit1 === 'gone' && S().found.fit2 === 'gone' && !F.aimable('talk').includes('fit') && !F.needKnown('fit') && !F.needSeen('fit'));
  ok('it lands once', F.landShock().loss.length === 0 && !F.shockDue());
  ok('after it, a test of the board’s idea is worth nothing or less', F.outcome('demo', 'board').g < 0 && /free app/.test(F.outcome('demo', 'board').what) && (reset(), F.landShock(), F.outcome('page', 'board').g === 0 && F.outcome('survey', 'board').g === 0));
  ok('Vane Labs and the Bandwagon lose ground too, and Measure Twice does not', F.rivalAt(F.RIVALS[0], 4, true) < F.rivalAt(F.RIVALS[0], 4, false) && F.rivalAt(F.RIVALS[1], 4, true) < F.rivalAt(F.RIVALS[1], 4, false) && F.rivalAt(F.RIVALS[2], 4, true) === F.rivalAt(F.RIVALS[2], 4, false));
  reset(); F.playNow('talk', 'fam'); F.playNow('customers'); F.playNow('rivals'); F.playNow('mock', 'biz'); const keep = S().ev;
  ok('what the crew learned about families and kitchens, and the calls to customers, survive it', (F.landShock(), S().ev === keep));
  reset(); F.playNow('ahead'); F.playNow('talk', 'fam'); F.playNow('posts'); const pre = S().ev;
  ok('a crew that looked ahead is paid for it when the app lands', F.landShock().bonus === F.K.AHEAD_BONUS && S().ev === pre + F.K.AHEAD_BONUS && S().saw);
  ok('looking ahead after the app has landed names the next threat', (reset(), F.landShock(), /phone maker/.test(F.outcome('ahead').what)));
  reset(); F.playNow('talk', 'fit'); F.playNow('survey', 'fit');
  ok('a lock on fitness is possible before the app', F.locked('fit'));
  F.playNow('posts'); F.landShock();
  ok('and gone after it', !F.locked('fit') && F.lockList().length === 0);
  ok('experts called after the app leave no guess about fitness', (reset(), F.landShock(), F.playNow('experts').found.join() === 'fam2,biz2,tech2'));

  /* the question and its verdict */
  ok('three groups have a ladder of three questions, and phone makers have none', F.QGROUPS.join(',') === 'fam,biz,fit' && F.QGROUPS.every((g) => F.SCOPES.every((s) => /^How might we .*\?$/.test(F.LADDER[g][s]))) && !F.LADDER.tech);
  ok('each ladder is shown in its own order, and never narrow to broad', F.QGROUPS.every((g) => [...F.QSHUF[g]].sort().join() === [...F.SCOPES].sort().join() && F.QSHUF[g].join() !== F.SCOPES.join()) && new Set(F.QGROUPS.map((g) => F.QSHUF[g].join())).size === 3);
  reset(); F.playNow('talk', 'fam'); F.playNow('posts'); F.playNow('ahead'); F.landShock(); F.playNow('survey', 'fam');
  let v = F.judge('fam', 'right');
  ok('just right, with three solid rings behind it: funded', v.stamp === 'Funded' && v.v === 'good' && v.gain === 8 && v.back.every((x) => x.lv === 2));
  ok('the backing says where each ring came from', /interviewed/.test(v.back[0].text) && /Is this food safe\?/.test(v.back[1].text) && /in their own words/.test(v.back[1].text) && /1 household in 9/.test(v.back[2].text));
  v = F.judge('fam', 'broad'); ok('too broad is sent back, even with a lock', v.stamp === 'Sent back' && v.scope === 'broad' && v.gain === 2);
  v = F.judge('fam', 'narrow'); ok('too narrow is sent back, even with a lock', v.stamp === 'Sent back' && v.scope === 'narrow' && /answer is already inside/.test(v.why));
  v = F.judge('biz', 'right'); ok('just right with nothing behind it is sent back, naming what is missing', v.stamp === 'Sent back' && v.miss === 1 && /who these people are/.test(v.why) && v.gain === 1);
  v = F.judge('fit', 'right'); ok('a question about fitness is overtaken', v.stamp === 'Overtaken' && v.v === 'bad' && v.gain === 0);
  v = F.judge('brief'); ok('the board’s own idea comes back as too narrow, with no person in it', v.stamp === 'Sent back' && v.scope === 'narrow' && v.gain === 0 && /no person in it/.test(v.why) && /board’s idea/.test(v.why));
  reset(); F.playNow('talk', 'fam'); F.landShock(); v = F.judge('fam', 'right');
  ok('who and need without how many: sent back for how many', v.stamp === 'Sent back' && v.miss === 3 && /how many/.test(v.why) && v.gain === 4);
  reset(); F.playNow('experts'); F.landShock(); v = F.judge('fam', 'right');
  ok('a guess is not enough, and the verdict says it is second-hand', v.back[1].lv === 1 && /second-hand/.test(v.back[1].text) && v.stamp === 'Sent back');
  const ev0 = S().ev, got = F.lockNow('fam', 'right');
  ok('locking a question records it and adds its evidence', S().question.g === 'fam' && S().question.stamp === 'Sent back' && S().ev === ev0 + got.gain && F.qText(S().question) === F.LADDER.fam.right);

  /* scoring */
  reset(); F.playNow('talk', 'fam'); F.playNow('posts'); F.playNow('ahead'); F.landShock(); F.playNow('survey', 'fam'); F.lockNow('fam', 'right');
  const t = F.tally(), st = F.standing();
  eq('the score is evidence, lead, money, weeks and the board’s decision', t.lines.map((l) => l[0]).join('|'), 'Evidence|Lead over Vane Labs|Money left|Weeks left|The board’s decision');
  eq('and it adds up', t.total, S().ev * 100 + Math.max(0, S().ev - st.vane) * 50 + Math.round(S().money / 100) + (F.limit() - S().weeks) * 50 + F.K.FUND_BONUS);
  ok('the three lines of the result agree with the state', F.legLines().length === 3 && F.legLines()[0].ok && F.legLines()[1].ok && /lock on Families/.test(F.legLines()[1].t));
  ok('no more than three badges are handed out', F.awards().length <= 3 && F.awards().some((a) => a.id === 'called'));

  /* Dr. Vane's calls: when he rings, and that the intern keeps the punchline */
  reset(); eq('he rings first as the crew sits down', (F.callDue() || []).join(), 'hello,hello');
  S().called.hello = true; ok('then not again until a tactic has been played', F.callDue() === null);
  F.playNow('survey', 'board'); eq('after the first tactic he rings about that tactic', F.callDue().join(), 'survey,first');
  S().called.first = true; F.playNow('map'); ok('he leaves the second alone', F.callDue() === null);
  F.playNow('talk', 'fam'); eq('after the third he rings about the race', F.callDue().join(), 'trail,mid');
  S().called.mid = true; F.landShock(); eq('and once more after the free app', F.callDue().join(), 'shock,shock');
  S().called.shock = true; ok('then he stops calling until the leg is over', (F.playNow('survey', 'fam'), F.callDue() === null));
  { const calls = Object.entries(F.CALLS).filter(([k]) => k !== 'voicemail').map(([k, c]) => c), words = (s) => s.toLowerCase().replace(/[^a-z0-9’' ]/g, ' ').split(/\s+/).filter(Boolean);
    const echoes = []; calls.forEach((c) => c.r.forEach((r) => { const a = words(r.a), vv = ' ' + words(r.v).join(' ') + ' '; for (let i = 0; i + 4 <= a.length; i++) if (vv.includes(' ' + a.slice(i, i + 4).join(' ') + ' ')) echoes.push(r.a); }));
    ok('every call has three replies, each with his comeback and the intern’s last word', calls.length === 11 && calls.every((c) => c.l && c.r.length === 3 && c.r.every((r) => r.t && r.v && r.a)));
    eq('Dr. Vane never says the intern’s line before the intern does', echoes.join(' | '), '');
    ok('his plan no longer fits on one slide before the intern can say so', !/slide/.test(F.CALLS.hello.r[0].v) && /nothing between step one and step two/.test(F.CALLS.hello.r[0].a));
    const as = calls.flatMap((c) => c.r.map((r) => r.a)), vs = calls.flatMap((c) => c.r.map((r) => r.v)), posts = F.POSTS.map((p) => p.c[1]);
    ok('no punchline is used twice, in a call or under a post', new Set(as).size === as.length && new Set(vs).size === vs.length && !as.some((a) => posts.includes(a))); }

  /* scripted crews: several different routes win, and a crew that only pleases the board loses */
  function crew(steps, q) { reset();
    for (const stp of steps) { const [k, t] = stp.split(':'); if (k === 'tape') { F.useTape(); continue; } if (k === 'auto') { F.useAuto(); continue; } if (k === 'look') { if (F.lookTargets().includes(t)) F.useLook(t); continue; }
      if (F.shockDue()) F.landShock(); const tt = t || (F.T[k].test ? 'board' : undefined); if (!F.canPlay(k) || (tt && F.targets(k).length && !F.targets(k).includes(tt))) continue; F.playNow(k, tt); }
    F.landShock(); const [g, sc] = q.split(':'); F.lockNow(g, sc || 'right'); const s = F.standing(); return { ev: S().ev, funded: s.funded, ahead: s.ahead, rank: s.rank, stamp: s.stamp, score: F.score(), locks: s.locks }; }
  const wins = { 'listen, count, then build': [['map', 'talk:fam', 'survey:fam', 'bench:fam', 'mock:fam', 'talk:biz', 'survey:biz'], 'fam'], 'go deep on families': [['talk:fam', 'day:fam', 'survey:fam', 'demo:fam'], 'fam'],
    'a mock-up first': [['mock:fam', 'talk:fam', 'survey:fam', 'mock:biz', 'talk:biz', 'survey:biz'], 'fam'], 'kitchens through an agency': [['map', 'agency:biz', 'experts', 'survey:biz', 'bench:biz', 'mock:biz'], 'biz'],
    'experts, then check': [['experts', 'survey:fam', 'talk:fam', 'page:fam', 'bench:fam', 'mock:fam'], 'fam'], 'two groups and sign-up pages': [['talk:fam', 'talk:biz', 'rivals', 'page:fam', 'page:biz', 'customers'], 'fam'],
    'AI first, then people': [['map', 'standins:fam', 'posts', 'talk:fam', 'survey:fam', 'demo:fam'], 'fam'], 'a cheap no, then turn round': [['page', 'talk:fam', 'survey:fam', 'mock:fam', 'bench:fam', 'talk:biz'], 'fam'] };
  const won = Object.entries(wins).map(([n, x]) => [n, crew(x[0], x[1])]);
  won.forEach(([n, r]) => ok('a crew that plays “' + n + '” is funded and finishes ahead of Vane Labs', r.funded && r.ahead && r.rank === 1, JSON.stringify(r)));
  let r = crew(['survey', 'bench', 'demo', 'page'], 'brief');
  ok('a crew that only pleases the board is sent back and finishes last', !r.funded && r.rank === 4 && r.ev <= F.K.START && r.stamp === 'Sent back', JSON.stringify(r));
  const pleaser = r.score; ok('and every winning route outscores it many times over', won.every(([n, x]) => x.score > pleaser * 5));
  r = crew(['survey', 'bench', 'demo', 'talk:fam', 'survey:fam'], 'fam'); ok('a crew that pleases the board and then turns round can still be funded, behind Vane Labs', r.funded && !r.ahead, JSON.stringify(r));
  r = crew(['map', 'talk:fit', 'survey:fit', 'mock:fit', 'page:fit'], 'fit'); ok('a crew that bets everything on fitness is overtaken', r.stamp === 'Overtaken' && !r.ahead && r.locks.length === 0, JSON.stringify(r));
  r = crew(['map', 'standins:fam', 'experts', 'posts', 'rivals', 'customers', 'ahead'], 'fam'); ok('a crew that never meets anyone is sent back', !r.funded && !r.ahead && r.locks.length === 0, JSON.stringify(r));
  r = crew(['talk:fam', 'day:fam', 'talk:biz', 'bench:fam'], 'fam'); ok('a crew that listens and never counts is sent back', !r.funded && r.locks.length === 0, JSON.stringify(r));
  r = crew(['mock:fam', 'mock:biz', 'survey:fam', 'survey:biz'], 'fam'); ok('a crew that shows mock-ups and counts, and never sits down with anyone, is sent back', !r.funded && r.locks.length === 0, JSON.stringify(r));
  r = crew(['talk:fam', 'posts', 'survey:fam', 'bench:fam', 'mock:fam'], 'fam:broad'); ok('a crew with a lock and a question that is too broad is sent back', !r.funded && r.locks.join() === 'fam', JSON.stringify(r));
  r = crew(['talk:tech', 'day:tech', 'customers', 'demo'], 'brief'); ok('a crew that chases phone makers and customers has nothing to ask', !r.funded && r.rank === 4, JSON.stringify(r));
  /* every order of nine tactics stays inside the rules */
  { let bad = 0; const pool = ['map', 'talk:fam', 'talk:biz', 'talk:fit', 'survey', 'survey:fam', 'survey:fit', 'page', 'page:biz', 'bench', 'bench:fam', 'posts', 'ahead', 'experts', 'customers', 'mock:fam', 'mock:fit', 'mock:tech', 'day:fam', 'demo', 'standins:fit', 'rivals', 'agency:biz'];
    let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    for (let i = 0; i < 400; i++) { const steps = Array.from({ length: 9 }, () => pool[Math.floor(rnd() * pool.length)]); const x = crew(steps, ['fam', 'biz', 'fit', 'brief'][i % 4] + ':' + F.SCOPES[i % 3]);
      const s = S(); if (s.money < 0 || s.weeks > F.limit() || s.ev < 0 || (x.funded && !x.locks.length) || (x.funded && s.question.scope !== 'right') || F.tally().total !== F.tally().lines.reduce((a, l) => a + l[1], 0)
        || Object.keys(s.found).some((id) => /^fit/.test(id) && (s.found[id] === 'sure' || s.found[id] === 'guess'))) bad++; }
    eq('400 random crews never overspend, never run past the last week, keep nothing about fitness, and are only funded with a lock and a question that is just right', bad, 0); }

  /* saved games */
  eq('a save from another version is ignored', (b.w.localStorage.setItem(KEY, JSON.stringify({ v: 4, scene: 'plan' })), F.load()), null);
  eq('a save that is not a game is ignored', (b.w.localStorage.setItem(KEY, '{nope'), F.load()), null);
  { b.w.localStorage.setItem(KEY, JSON.stringify({ v: 5, scene: 'results', names: ['A', 'B', ''], ship: 'X', found: { fam1: 'sure', nope: 'sure', fit1: 'banana' }, runs: [{ k: 'talk', t: 'fam', c: 9000 }, { k: 'nope' }, { k: 'survey', t: 'tech', c: 1 }], money: 'lots', question: { g: 'tech' }, vm: [{ k: 'nope' }, { k: 'trail', seen: 1 }, 7], doubt: 'yes' }));
    const L = F.load(); ok('a damaged save is repaired, never trusted', !!L && L.scene === 'plan' && L.money === 60000 && L.runs.length === 1 && Object.keys(L.found).join() === 'fam1' && L.question === null && L.vm.length === 1 && L.vm[0].k === 'trail' && L.doubt === true); }
  b.w.close(); }

/* ================= 3. a whole session, through the page's own buttons ================= */
{ const b = boot(), { w, $, $$, click, type, on, tactic } = b, F = w.FC, S = () => F.state(); await sleep(60);
  const result = () => until(() => b.tagNow() === '11.1' && !!$('#go') && !$('#go').disabled);
  eq('it opens on the title', b.tagNow(), '1');
  ok('the title says what the game is', flat($('.title h1')) === 'First Contact' && !!$('#start') && !$('#cont'));
  ok('the camera has the title: bars, planet and faster stars', $('#stage').classList.contains('cine'));
  click('#start'); await until(() => b.tagNow() === '2');
  ok('the crew is chosen at the launch site, before dawn', !!$('.crew .world.w-far') && !$('#stage').classList.contains('cine'));
  ok('three seats, each with a power', $$('.ccard').length === 3 && flat($('.crew')).includes('Second look') && flat($('.crew')).includes('Duct tape') && flat($('.crew')).includes('Automate it'));
  click('#crewGo'); ok('a crew needs a Designer', /Designer/.test(flat($('#crewHint'))) && b.tagNow() === '2');
  type('[data-n="0"]', 'Ana'); click('#crewGo'); ok('and at least two people', /two first names/.test(flat($('#crewHint'))));
  type('[data-n="1"]', '<b>Bo</b>'); click('#crewGo'); await until(() => b.tagNow() === '2.1');
  const patch0 = $('#patchHost .patch');
  type('#shipIn', '<img src=x onerror=alert(1)>'); ok('a typed ship name shows as text and never runs', !$('#patchHost img') && !$('.shipsign img') && $('#patchHost').hasAttribute('data-feedback-private') && $('.shipsign').hasAttribute('data-feedback-private'));
  type('#shipIn', 'T'); type('#shipIn', 'Th'); type('#shipIn', 'The Long Shot');
  ok('each letter changes the words on the patch and the sign by the pad, and the patch is never drawn again', $('#patchHost .patch') === patch0 && $('#patchName').textContent === 'THE LONG SHOT' && flat($('#signT')) === 'The Long Shot' && /The Long Shot/.test(patch0.getAttribute('aria-label')));
  type('#shipIn', ''); ok('an empty name falls back to a plain one', $('#patchName').textContent === 'YOUR SHIP' && flat($('#signT')) === 'Your ship'); type('#shipIn', 'The Long Shot');
  click('#shipGo'); await until(() => b.tagNow() === '3');
  eq('two crew, two launch keys', $$('#pads .pad').length, 2);
  ok('the launch keys carry no names in their labels', $$('#pads .pad').every((p) => !/Ana|Bo/.test(p.getAttribute('aria-label'))));
  ok('the rocket stands on its pad', !!$('.launch .world.w-pad') && !!$('#lrocket') && $$('.wsmoke circle').length > 3);
  click('#solo'); $('#onePad').dispatchEvent(new w.Event('pointerdown', { bubbles: true, cancelable: true }));
  ok('holding the button launches', await until(() => /^4/.test(b.tagNow())));
  ok('the briefing opens with Jennifer and a picture of the S1', await until(() => flat($('#focus')).includes('Jennifer Smith') && /This is the S1/.test(flat($('#talkP'))) && !!$('#board .intro')));
  await on(() => b.tagNow() === '4.2'); await sleep(10);
  ok('the board’s idea sits in the centre from the first minute, as a belief nobody has tested', !!$('.contact.core.belief') && !$('#scope').classList.contains('off') && /most accurate food sensor/.test(flat($('#talkP'))) && !$('#board .intro'));
  ok('and its group is named on the radar', /that group is Fitness/.test(flat($('#talkP'))) && !$('.sname.ne').classList.contains('off') && $('.sname.nw').classList.contains('off'));
  await on(() => b.tagNow() === '4.3'); await sleep(10);
  ok('then the three groups marketing sees', $$('.sname').every((n) => !n.classList.contains('off')) && /three other groups/.test(flat($('#talkP'))));
  await on(() => b.tagNow() === '4.4'); await sleep(10);
  ok('Jennifer names the three rings, and the radar shows them', $('#scope').classList.contains('naming') && /who they are, what they need, and how many/.test(flat($('#talkP'))) && $$('#ringNames text').map((x) => x.textContent).join('|') === 'Who they are|What they need|How many');
  await on(() => b.tagNow() === '4.5'); await sleep(10);
  ok('she says what the crew has, and who else is building', /six weeks and \$60,000/.test(flat($('#talkP'))) && /Vane Labs is already building/.test(flat($('#talkP'))) && !$('#scope').classList.contains('naming') && !$('#bar').classList.contains('off'));
  await on(() => b.tagNow() === '6.1');
  ok('one card says how the leg is won and who leads it', /lock on one group/.test(flat($('.legc'))) && /more evidence than Vane Labs/.test(flat($('.legc'))) && /Ana leads this leg as the Designer/.test(flat($('.legc .lead'))) && $('.legc .lead').hasAttribute('data-feedback-private') && flat($('#legGo')) === 'Start the clock' && $('#stage').classList.contains('cine'));
  click('#legGo'); await until(() => b.tagNow() === '8' && b.idle());

  /* the board, and the first call */
  ok('the board opens on the People shelf with five cards', $$('#hand .tcard').length === 5 && $('[data-shelf="people"]').getAttribute('aria-pressed') === 'true' && !!$('.tcard[data-k="talk"]'));
  eq('the first line asks where to start', flat($('#prompt')), 'Where will your crew start?');
  ok('the first decision gets twice the time, because there are fifteen cards to read', F.clock.mode === 'plan' && F.clock.total === S().secs * 2);
  ok('Dr. Vane rings as the crew sits down, and nobody has to pick up', await until(() => F.ringing() === 'hello' && !!$('#ringYes') && !!$('#ringNo')) && !F.busy() && !!$('#hand') && !$('#ringYes').hasAttribute('data-go') && /Dr\. Vane/.test(flat($('#ringer'))));
  ok('the ship’s name is marked private on the score', $('#bug .bme b').hasAttribute('data-feedback-private') && !/Long Shot/.test($('#bug').getAttribute('aria-label')));
  click('[data-shelf="market"]'); ok('the Market shelf swaps the five cards, and he keeps ringing', $$('#hand .tcard').map((c) => c.dataset.k).join() === 'map,posts,survey,page,customers' && S().shelf === 'market' && F.ringing() === 'hello');
  click('[data-shelf="product"]'); ok('and the Product shelf', $$('#hand .tcard').map((c) => c.dataset.k).join() === 'mock,bench,demo,rivals,ahead');
  ok('the question button waits its turn', $('#toAsk').classList.contains('sec'));
  click('#ringYes');
  ok('picking up stops the clock and puts him on the console', await until(() => /Jennifer hired a crew/.test(flat($('#talkP'))) && !$('#replies').hidden) && F.busy() && !F.clock.on && !F.ringing() && b.tagNow() === '12' && !$('#ringYes'));
  click($$('#replies .reply')[0]); await until(() => !$('#aside').hidden && !$('#talkGo').hidden);
  ok('the intern has the punchline, and Dr. Vane has not already said it', /Step one/.test(flat($('#backP'))) && !/slide/.test(flat($('#backP'))) && /nothing between step one and step two/.test(flat($('#asideP'))));
  click('#talkGo'); ok('hanging up puts the crew back at the table with the clock running', await until(() => b.idle() && b.tagNow() === '8') && F.clock.on && F.clock.mode === 'plan' && S().vm.length === 0 && flat($('#prompt')) === 'Where will your crew start?');
  click('.tcard[data-k="bench"]');
  ok('a test’s card says what it would measure now, and whose belief that is', /calories, fat, sugar and protein/.test(flat($('.tdetail'))) && /only belief on the table is the board’s idea/.test(flat($('.tdetail'))) && flat($('#runIt')) === 'Do it');
  w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); ok('Escape puts a card back', !$('.tdetail'));
  /* selecting an empty ring says what would fill it */
  click('.cell[data-cell="fam3"]'); ok('an empty ring says what would fill it', /How many/.test(flat($('.intel h2'))) && /nothing to count until/.test(flat($('.intel'))));
  click('#intelVeil'); click('.cell[data-cell="fam1"]'); ok('and who would have to be met', /Who they are/.test(flat($('.intel h2'))) && /Nobody on your crew has met parents yet/.test(flat($('.intel'))));
  click('#intelVeil'); click('.contact.core .tok'); ok('the centre says what the board believes', /most accurate food sensor/.test(flat($('.intel'))) && /Nobody has tested it yet/.test(flat($('.intel')))); click('#intelVeil');

  /* one card for what each tactic brings back */
  await tactic('map'); await result();
  ok('one card says what came back and what landed on the radar', /AI drew you a market map/.test(flat($('.result h2'))) && $$('.landed li').length === 4 && $$('.landed li').every((li) => !li.hidden && /A guess/.test(flat(li)) && /Who they are/.test(flat(li))) && $$('.contact.guess').length === 4 && $$('.cell.half').length === 4);
  ok('and what Jennifer makes of it, with the evidence it earned', !$('#said').hidden && /A map I can show the board/.test(flat($('#said'))) && /\+2/.test(flat($('#gain'))) && /Thin/.test(flat($('#gain'))) && flat($('#go')) === 'Back to the board' && $$('#focus [data-go]').length === 1);
  click('#go');
  ok('Dr. Vane rings after the first tactic, about that tactic', await until(() => F.ringing() === 'map') && b.idle());
  ok('later decisions get the usual time', F.clock.mode === 'plan' && F.clock.total === S().secs);
  click('#ringNo'); ok('declining sends him to voicemail, and the phone shows it', S().vm.length === 1 && S().vm[0].k === 'map' && !F.ringing() && !$('#ringYes') && !$('#badge').hidden);
  await tactic('talk', 'fam'); await result();
  ok('interviews turn two rings solid, and the card says which one was a guess before', $$('.contact.sure').length === 2 && $$('.cell.solid').length === 2 && /Now evidence/.test(flat($$('.landed li')[0])) && /Is this food safe\?/.test(flat($$('.landed li')[1])) && /What they need/.test(flat($$('.landed li')[1])) && /Evidence/.test(flat($$('.landed li')[1])));
  ok('the card carries the group’s colour and a person’s own words', $('.result').dataset.g === 'fam' && /Maya/.test(flat($('.quote'))) && /\+6/.test(flat($('#gain'))));
  click($$('.landed .newrow')[1]); ok('a row opens that item on the radar, in plain words', /Is this food safe\?/.test(flat($('.intel h2'))) && /What families need\. Evidence, from your interviews\./.test(flat($('.intel small'))) && /food someone else made/.test(flat($('.intel')))); click('#intelVeil');
  await on(() => b.tagNow() === '11.4');
  ok('the first time the crew has an idea of a need, it is shown its tests changing what they ask', /Your tests can ask something new/.test(flat($('.tchange'))) && /exactly what is in their food/.test(flat($('.tflip .l1'))) && /cannot be sure a food is safe/.test(flat($('.tflip .l2'))));
  await on(b.idle);
  click('[data-shelf="market"]'); click('.tcard[data-k="survey"]');
  ok('the survey card now asks about the need, and offers a choice of what to test', /cannot be sure a food is safe/.test(flat($('.tdetail'))) && flat($('#runIt')) === 'Choose what to test');
  click('#runIt'); ok('the choice is the board’s idea or what a group needs', !!$('#aimCore') && $$('.wedge.can').map((x) => x.dataset.s).sort().join() === 'board,fam' && /What should the survey ask about/.test(flat($('.aimp'))));
  ok('nothing on the glass can take focus, so a click never leaves a box round a quarter', $$('#rings .wedge, #cells .cell').every((x) => !x.hasAttribute('tabindex')) && $('#rings').getAttribute('focusable') === 'false' && /\.board svg,\.board svg \*\{outline:none/.test(css));
  F.pick('biz'); ok('a group the crew knows nothing about is refused, with the reason', /no idea yet what that group needs/.test(flat($('.fmsg'))) && !!F.aim());
  click('#aimCancel'); ok('Back returns to the card', !!$('.tdetail') && !F.aim()); click('#putBack');
  await tactic('experts'); await result();
  ok('four experts, four lines, each landing on its own group', $$('.landed .exrow').map((x) => x.dataset.c).join() === 'fam2,fit2,biz2,tech2' && /An allergist:/.test(flat($$('.landed li')[0])) && /Heard before/.test(flat($$('.landed li')[0])) && $$('.landed li').slice(1).every((li) => /A guess/.test(flat(li))) && $$('.contact.guess').length === 6 && !$('.result .what'));
  click('.contact[data-g="fit"] .tok[data-c="fit2"]'); ok('a guess on the radar says it is a guess, and where it came from', /Do I have to type it all in\?/.test(flat($('.intel h2'))) && /What calorie counters need\. A guess, from the expert calls\./.test(flat($('.intel small'))) && /Nobody on your crew has heard it from them yet/.test(flat($('.intel')))); click('#intelVeil');
  click('#go'); await until(b.idle);
  ok('later ideas change the line under the clock for a moment, with no card to dismiss', b.tagNow() === '8' && /tests can now ask about what kitchen managers need/.test(flat($('#prompt'))));
  ok('after the third tactic he rings about the race', await until(() => F.ringing() === 'trail'));
  click('[data-shelf="market"]'); click('.tcard[data-k="survey"]');
  ok('opening a card lets the call ring out', !F.ringing() && S().vm.length === 2 && !$('#ringYes'));
  click('#runIt'); ok('a survey can count a guess', $$('.wedge.can').map((x) => x.dataset.s).sort().join() === 'biz,board,fam,fit');
  $('.sname.se').dispatchEvent(new w.MouseEvent('mouseenter')); ok('and the card says when a need is still a guess', /different product from the one they ordered/.test(flat($('.fmsg'))) && /still a guess/.test(flat($('.fmsg'))));
  F.pick('fam'); await on(() => b.tagNow() === '11.5');
  ok('three solid rings: the radar locks on, and says so', /You have a lock on Families/.test(flat($('.lockp'))) && $('.lockarc[data-s="fam"]').classList.contains('on') && $('.sname.nw').classList.contains('locked'));
  await on(b.idle);
  ok('the question button turns gold, and the line says why', !$('#toAsk').classList.contains('sec') && await until(() => /lock on Families/.test(flat($('#prompt')))));
  /* the phone: posts, missed calls, voicemail, and calling back */
  click('#phone');
  ok('the phone keeps his posts, the calls the crew missed and his voicemail', b.tagNow() === '8.1' && $$('[data-cb]').length === 2 && /Voicemail/.test(flat($('.flist'))) && /He practised that/.test(flat($('.flist'))) && $$('.fpost').length >= 6 && $('#badge').hidden);
  click($$('[data-cb]')[0]);
  ok('calling him back plays the call the crew missed', await until(() => !!$('#talkP') && /Still behind me/.test(flat($('#talkP')))) && F.busy() && !$('.fone'));
  await on(b.idle); ok('and it comes off the list', (click('#phone'), $$('[data-cb]').length === 1 && S().vm.length === 2)); click('#feedClose');
  click('[data-shelf="product"]'); click('.tcard[data-k="bench"]');
  ok('the bench card says what it would show for a need', /shows whether the S1 can meet that need/.test(flat($('.tdetail'))) && flat($('#runIt')) === 'Choose what to test');
  click('#runIt'); ok('the bench tests the board’s idea, or a need the crew has evidence for', $$('.wedge.can').map((x) => x.dataset.s).sort().join() === 'board,fam');
  F.pick('biz'); ok('and will not build around a guess', /still a guess/.test(flat($('.fmsg'))) && !!F.aim()); click('#aimCancel'); click('#putBack');
  await tactic('mock', 'biz'); await result();
  ok('a rough mock-up built around a guess turns it into evidence', /Now evidence/.test(flat($('.landed'))) && /Did this delivery change\?/.test(flat($('.landed'))) && /nine questions worth answering/.test(flat($('.result'))) && S().found.biz2 === 'sure' && /\+4/.test(flat($('#gain'))) && $('.result').dataset.g === 'biz');

  /* the free app lands when week 4 ends */
  click('#go');
  ok('when week 4 ends, the news arrives', await until(() => b.tagNow() === '13.1' && !$('#go').disabled) && /free app that counts calories from a photo/.test(flat($('.article'))) && S().weeks === 4 && !S().dark);
  click('#go'); await until(() => b.tagNow() === '13.2' && !$('#go').disabled);
  ok('nothing this crew learned rested on the board’s idea or on fitness, and the card says so', /takes nothing from you/.test(flat($('.impact'))) && !$('.loss') && /can’t do what families need/.test(flat($('.said'))) && S().dark);
  ok('fitness goes dark on the radar, and the centre goes out', await until(() => $('#scope').classList.contains('after') && !!$('.contact.core.out') && $('.sname.ne').classList.contains('dark')));
  click('#go'); await until(b.idle);
  ok('play carries on, with a line about the weeks left', /Two weeks left/.test(flat($('#prompt'))) && S().scene === 'plan');
  ok('and Dr. Vane rings to say it changes nothing', await until(() => F.ringing() === 'shock'));
  ok('the fitness group can no longer be chosen', (click('[data-shelf="people"]'), click('.tcard[data-k="talk"]'), click('#runIt'), F.pick('fit'), /Fitness is off the radar/.test(flat($('.fmsg')))));
  click('#aimCancel'); click('#putBack');
  /* a power, once */
  click('.pow[data-p="tape"]'); ok('a power says it works once in the whole mission', /once in the whole mission/.test(flat($('.powp')))); click('#useIt');
  ok('duct tape adds a week and the key goes dark', F.limit() === 7 && $('.pow[data-p="tape"]').disabled && $$('#pips i').length === 7);
  await tactic('bench', 'fam'); await result();
  ok('a bench test of a need adds a line to that need on the radar', /Bench-tested/.test(flat($('.landed'))) && (click('.landed .newrow'), /On the bench, the S1 found a trace of peanut/.test(flat($('.intel')))));
  click('#intelVeil'); await on(b.idle);
  await tactic('talk', 'biz'); await on(b.idle);
  /* the clock */
  { const m0 = S().money; F.clock.left = 0.5; F.step(1); F.step(F.K.LEAK_EVERY); ok('when the clock runs out, waiting costs money', S().money === m0 - F.K.LEAK && /Out of time/.test(flat($('#overnote')))); }

  /* the question */
  click('#toAsk'); await until(() => b.tagNow() === '14');
  ok('first, who the question is for: three groups and the board’s idea', $$('#ggrid .gcard').map((c) => c.dataset.qg).join() === 'fam,biz,fit,brief' && $('.gcard[data-qg="fam"]').classList.contains('lock') && $('.gcard[data-qg="fit"]').classList.contains('dark') && /board’s idea back to it/.test(flat($('.gcard.brief'))));
  ok('each group shows what the crew can put behind it', $$('.gcard[data-qg="fam"] .lv2').length === 3 && $$('.gcard[data-qg="biz"] .lv2').length === 2 && /Seen when they tried your mock-up/.test(flat($('.gcard[data-qg="biz"]'))) && /Overtaken by the free app/.test(flat($('.gcard[data-qg="fit"]'))));
  click('[data-qg="fam"]'); await until(() => b.tagNow() === '14.1');
  ok('then three sizes of the same question, with no labels on them', $$('#qgrid .qcard').length === 3 && !/Too narrow|Just right|Too broad/.test(flat($('#qgrid'))) && $('#lockQ').disabled);
  eq('in an order that is not narrow, right, broad', $$('#qgrid .qcard').map((c) => c.dataset.q).join(), F.QSHUF.fam.join());
  click('#qBack'); await until(() => b.tagNow() === '14'); click('[data-qg="brief"]');
  ok('the board’s idea is offered as it is', /most accurate food sensor on the market\?/.test(flat($('#qgrid'))) && !$('#lockQ').disabled);
  click('#qBack'); click('[data-qg="fam"]'); click('[data-q="right"]'); ok('choosing one arms the button', !$('#lockQ').disabled && $('[data-q="right"]').getAttribute('aria-pressed') === 'true');
  click('#lockQ'); await until(() => b.tagNow() === '15' && !$('#vGo').disabled);
  ok('the verdict shows the size of the question', $('#vdial').dataset.at === 'right' && $$('#vdial li').map(flat).join('|') === 'Too narrow|Just right|Too broad');
  ok('then what is behind it, ring by ring', $$('#vback li').length === 3 && $$('#vback li.lv2').length === 3 && $$('#vback li').every((li) => !li.hidden) && /1 household in 9 manages a food allergy/.test(flat($('#vback'))));
  ok('then the stamp, and why', flat($('#vstamp')) === 'Funded' && !$('#vstamp').hidden && /who it is for, what they need and how many/.test(flat($('#vwhy'))) && $('#stage').classList.contains('cine'));
  await on(() => b.tagNow() === '15.1'); ok('Jennifer says what she can do with it', /take that to the board/.test(flat($('.worth'))) && /\+8/.test(flat($('#gain'))) && $$('.worth .lane').length === 4);
  await on(() => b.tagNow() === '16'); ok('then everything that was out there, with what the crew missed', await until(() => $$('.contact.missed').length > 0) && /of 11 found/.test(flat($('.reveal'))));
  await on(() => b.tagNow() === '16.1' && !$('#go').disabled);
  ok('the result is the board’s decision, the lock and the race', flat($('#dstamp')) === 'Funded' && $$('.dlines li').length === 3 && $$('.dlines li.won').length === 3 && /finished 1st of 4/.test(flat($('#rank'))) && $('#rank').hasAttribute('data-feedback-private'));
  ok('Dr. Vane rings one last time, and can be left to ring', F.ringing() === 'ahead' && !!$('#ringYes') && !$('#go').disabled);
  click('#ringYes'); ok('answered here, he takes the middle of the screen', await until(() => !!$('#talkP') && /Altitude is temporary/.test(flat($('#talkP')))) && !!$('.focus.float'));
  await on(() => !$('#talkP') && b.tagNow() === '16.1');
  ok('hanging up leaves the result as it was', flat($('#dstamp')) === 'Funded' && !$('#go').disabled && !$('.focus.float') && $$('.dlines li').length === 3);
  await on(() => b.tagNow() === '16.3' && !$('#go').disabled); eq('the score on screen is the score', flat($('#totN')), F.tally().total.toLocaleString('en-US'));
  await on(() => b.tagNow() === '16.4' && !$('#fin').hidden); ok('badges, then Jennifer sends the crew back to Earth', $$('.award').length <= 3 && /same with your own work/.test(flat($('#signoff'))) && /Straight to voicemail/.test(flat($('.awards'))));
  click('#logB'); ok('the flight log replays the race, one event at a time', b.tagNow() === '17' && $$('.chart .ev').length === S().hist.length && /You chose your question/.test(flat($('#logCap'))));
  click('#logFlip'); ok('and says what survived the free app and what did not', /What survived the free app/.test(flat($('#lp1'))) && /interviews with families/i.test(flat($('.surv'))) && /hadn’t bet on counting calories/.test(flat($('.surv'))) && /Dr\. Vane’s plan was the board’s idea/.test(flat($('.epitaph'))) && !$('#lp1').hidden);
  click('#logClose');

  /* Earth: three steps, and the first conversation is typed, not picked */
  click('#toEarth'); await until(() => b.tagNow() === '18'); ok('the splashdown promises three short steps', /Three short steps, 8 minutes/.test(flat($('.splash')))); click('#earthGo'); await until(() => b.tagNow() === '19');
  click('#eNext'); ok('Earth asks for one piece of the crew’s own work', /Type one piece of work/.test(flat($('#ehint'))) && /Step 1 of 3/.test(flat($('.ehud'))));
  type('#workIn', 'the <i>monthly</i> report'); click('#eNext'); await until(() => b.tagNow() === '20');
  ok('what the crew typed shows as text, marked private', !$('.worktag i') && $('.worktag').hasAttribute('data-feedback-private'));
  type('.pin.who[data-i="0"]', 'a new client'); type('.pin.need[data-i="0"]', 'see their numbers the same day'); click('#eNext'); await until(() => b.tagNow() === '21');
  ok('the last step starts with the question alone', $('#sizing').hidden && /Step 3 of 3/.test(flat($('.ehud'))) && flat($('#eNext')) === 'Finish the leg');
  click('[data-pick="0"]'); ok('the crew’s own question is built from who and need', /How might we help a new client see their numbers the same day\?/.test($('#tidy').value) && !$('#sizing').hidden && $('#fcrow').hidden);
  ok('and judged on the same three sizes', $$('.stampbtn').map((x) => flat(x.querySelector('b'))).join('|') === 'Too narrow|Just right|Too broad');
  click('[data-size="right"]');
  ok('once it has a size, the same step asks who the crew will talk to first and by when, in their own words', !$('#fcrow').hidden && /Who will you talk to first\?/.test(flat($('#fcrow'))) && /By when\?/.test(flat($('#fcrow'))) && !!$('#whoIn') && !!$('#whenIn') && !$('[data-fc]') && $$('.earth .chip').length === 1);
  click('#eNext'); ok('it will not finish without a name', /who you’ll talk to first/.test(flat($('#ehint'))) && b.tagNow() === '21');
  type('#whoIn', 'Dana in <b>finance</b>'); click('#eNext'); ok('or without a day', /day you’ll do it by/.test(flat($('#ehint'))) && b.tagNow() === '21');
  type('#whenIn', 'Friday'); click('#eNext');
  ok('the leg ends on the score, the stamp and the crew’s own question', await until(() => b.tagNow() === '23') && flat($('.estamp')) === 'Funded' && /new client/.test(flat($('.note'))) && $('.note').hasAttribute('data-feedback-private') && /Legs 2 and 3 are still to come/.test(flat($('.end'))));
  ok('and the first conversation, as the crew typed it', /First contact: Dana in <b>finance<\/b>, by Friday\./.test(flat($('.first'))) && $$('.first b').length === 2 && $$('.first b').every((x) => x.hasAttribute('data-feedback-private') && !x.querySelector('b')));
  ok('finishing Earth in time with a question that is just right earns the bonus', S().earth.bonus && F.score() === F.tally().total + F.K.EARTH_BONUS);
  const txt = F.resultText();
  ok('the result to copy names the crew, the stamp, the lock, both questions and the first conversation', /The Long Shot \(Ana \(Designer\), <b>Bo<\/b> \(Astronaut\)\)/.test(txt) && /funded, 1st of 4/.test(txt) && /Lock: Families/.test(txt) && /Mock-up \(food businesses\)/.test(txt) && /Our question: How might we help a new client/.test(txt) && /First contact: Dana in <b>finance<\/b>, by Friday/.test(txt));
  ok('nothing errored in a whole session', b.errors.length === 0, b.errors.slice(0, 2).join(' | '));
  /* pick it up later */
  const saved = w.localStorage.getItem(KEY); ok('the game saves as it goes', !!saved && JSON.parse(saved).scene === 'end' && JSON.parse(saved).v === 5);
  const c = boot({ saved }); await sleep(60);
  ok('a saved game offers to continue', !!c.$('#cont') && !!c.$('#start')); c.click('#cont');
  ok('and returns to where the crew was', await until(() => c.tagNow() === '23' && /Funded/.test(flat(c.$('.end')))));
  c.click('#again'); ok('flying the leg again starts it fresh, powers back', await until(() => c.tagNow() === '6.1') && c.w.FC.state().pow.tape && c.w.FC.state().weeks === 0 && c.w.FC.state().names[0] === 'Ana' && c.w.FC.state().vm.length === 0);
  c.w.close(); b.w.close(); }

/* ================= 4. the other endings, the menu, and a browser that blocks storage ================= */
{ const b = boot({ saved: crewOf(['Ana', 'Bo', 'Cy'], 'Test Ship') }), { w, $, $$, click, on, tactic } = b, F = w.FC, S = () => F.state(); await sleep(60);
  const result = () => until(() => b.tagNow() === '11.1' && !!$('#go') && !$('#go').disabled);
  click('#start'); await until(() => b.tagNow() === '2'); F.jump('plan'); await on(b.idle);
  ok('the jump list is kept for testers', (w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'p', bubbles: true })), !!$('.menu') && !$('[data-jump]')));
  click('[data-secs="0"]'); click('[data-snd="0"]'); click('#mGo'); ok('the menu sets sound and the clock', !S().sound && S().secs === 0 && !$('.menu'));
  /* the crew that pleases the board, played through the buttons */
  await tactic('page'); await result();
  ok('a sign-up page for the board’s idea says no, and the card shows it landing in the centre', /44 left an address/.test(flat($('.result'))) && /It said no/.test(flat($('.landed'))) && !!$('.contact.core.doubt') && /\+4/.test(flat($('#gain'))));
  await on(b.idle); await tactic('survey'); await result();
  ok('a survey of the same idea says yes', /41%/.test(flat($('.result'))) && /It said yes/.test(flat($('.landed'))) && !!$('.contact.core.piled'));
  click('.contact.core .tok'); ok('and the centre keeps both answers', /the test said yes/.test(flat($('.intel'))) && /sign-up page said no/.test(flat($('.intel')))); click('#intelVeil');
  await on(b.idle); await tactic('demo');
  ok('a crew that pleases the board is ahead of nobody when the app lands', await on(() => b.tagNow() === '13.2' && !!$('#go') && !$('#go').disabled));
  ok('the tests that said yes are taken in one row, and the page that said no is kept', $$('.loss li').length === 2 && /Tests that said yes to the board’s idea/.test(flat($('.loss'))) && /Survey and working demo\./.test(flat($('.loss'))) && /−11/.test(flat($('.loss'))) && /Kept/.test(flat($('.loss li.keptrow'))) && S().ev === F.K.START + 4 && /went from 20 to 9/.test(flat($('.impact'))));
  ok('Jennifer says what is left to do', /still need to find out what a real person needs/.test(flat($('.said'))));
  await on(b.idle);
  click('#toAsk'); await until(() => b.tagNow() === '14'); click('[data-qg="brief"]'); click('#lockQ'); await until(() => b.tagNow() === '15' && !$('#vGo').disabled);
  ok('the board’s idea comes back: too narrow, nobody in it, sent back', $('#vdial').dataset.at === 'narrow' && /There is no person in the question/.test(flat($('#vback'))) && flat($('#vstamp')) === 'Sent back');
  await on(() => b.tagNow() === '16.1' && !$('#go').disabled);
  ok('and the result says so plainly', flat($('#dstamp')) === 'Sent back' && $$('.dlines li.lost').length === 3 && /sent its own idea back/.test(flat($('.dlines'))) && /finished 4th of 4/.test(flat($('#rank'))));
  ok('nothing errored', b.errors.length === 0, b.errors[0]); b.w.close();

  /* going to the question early brings the app down first, and a fitness question is overtaken */
  const c = boot({ saved: crewOf(['Ana', 'Bo', ''], 'Early') }); await sleep(60); c.click('#start'); await until(() => c.tagNow() === '2'); c.w.FC.jump('plan'); await c.on(c.idle);
  await c.tactic('talk', 'fit'); await c.on(c.idle); c.click('#toAsk');
  ok('going to the question before week 4 brings the free app down first', await c.on(() => c.tagNow() === '13.2' && !!c.$('#go') && !c.$('#go').disabled) && c.w.FC.state().shockTo === 'ask');
  ok('what the crew learned about fitness is taken in one row', c.$$('.loss li').length === 1 && /What your crew learned about Fitness/.test(flat(c.$('.loss'))) && /Interviews\./.test(flat(c.$('.loss'))));
  ok('then on to the question', await c.on(() => c.tagNow() === '14'));
  c.click('#qBack'); ok('with a way back to the board while weeks remain', await c.on(c.idle) && c.w.FC.state().scene === 'plan');
  c.click('#toAsk'); await until(() => c.tagNow() === '14'); c.click('[data-qg="fit"]'); c.click('[data-q="right"]'); c.click('#lockQ'); await until(() => c.tagNow() === '15' && !c.$('#vGo').disabled);
  ok('a well-made question about fitness is stamped Overtaken', c.$('#vdial').dataset.at === 'right' && flat(c.$('#vstamp')) === 'Overtaken' && c.$$('#vback li.gone').length >= 2);
  ok('nothing errored', c.errors.length === 0, c.errors[0]); c.w.close();

  /* a call that nobody answers */
  const v = boot({ saved: crewOf(['Ana', 'Bo', ''], 'Ringer') }); await sleep(60); v.click('#start'); await until(() => v.tagNow() === '2'); v.w.FC.jump('plan'); await v.on(v.idle);
  v.w.FC.state().called.first = false; await v.tactic('map'); await v.on(v.idle);
  ok('a call rings on the board', await until(() => v.w.FC.ringing() === 'map'));
  v.w.FC.missCall(); ok('left to ring out, it waits in the phone as a missed call', !v.w.FC.ringing() && v.w.FC.state().vm.length === 1 && !v.$('#ringYes') && !v.$('#badge').hidden);
  await v.tactic('experts'); await v.on(v.idle); v.click('[data-shelf="product"]'); v.click('.tcard[data-k="bench"]');
  ok('with only guesses on the radar, the bench card says it builds around evidence', /builds only around a need it has evidence for/.test(flat(v.$('.tdetail'))) && flat(v.$('#runIt')) === 'Do it'); v.click('#putBack');
  v.click('[data-shelf="market"]'); v.click('.tcard[data-k="page"]'); ok('while a sign-up page offers to count a guess', flat(v.$('#runIt')) === 'Choose what to test' && /counts how many of them act on it/.test(flat(v.$('.tdetail')))); v.click('#putBack');
  v.w.FC.state().called.mid = false; v.w.FC.state().moves = 3; v.w.FC.jump('title'); ok('a call never follows the crew off the board', !v.w.FC.ringing() && !v.$('#ringYes'));
  ok('nothing errored', v.errors.length === 0, v.errors[0]); v.w.close();

  const t = boot({ query: '?jump' }); await sleep(60); t.click('#start'); await until(() => t.tagNow() === '2'); t.w.FC.jump('plan'); await t.on(t.idle);
  t.w.document.dispatchEvent(new t.w.KeyboardEvent('keydown', { key: 'p', bubbles: true })); ok('a tester’s address shows the jump list', t.$$('[data-jump]').length === 12);
  for (const s of ['shock', 'ask', 'results', 'earth', 'end', 'leg', 'brief', 'plan', 'title']) { t.w.FC.jump(s); await sleep(30); }
  ok('every jump opens without an error', t.errors.length === 0 && t.tagNow() === '1', t.errors[0]);
  t.w.FC.jump('brief'); await sleep(30); t.w.FC.jump('plan'); await t.on(t.idle); ok('jumping from the briefing to the board leaves nothing of the briefing behind', !t.$('#board .intro') && !t.$('#scope').classList.contains('naming')); t.w.close();

  const n = boot({ blockStorage: true }); await sleep(60); n.click('#start'); await until(() => n.tagNow() === '2');
  ok('a browser that blocks storage still plays', n.errors.length === 0 && !!n.$('#crewGo'), n.errors[0]); n.w.close(); }

/* ================= 5. the feedback board's hook ================= */
{ const b = boot(), { w, $ } = b; await sleep(60); const t = w.EPKit.tool, all = t.sections().reduce((a, s) => a.concat(s.screens), []);
  eq('the hook names the tool', t.id, 'first-contact');
  ok('its parts list every screen once', all.length === new Set(all).size && all.length >= 35 && t.sections().every((s) => s.name && s.screens.length));
  eq('on a normal visit it names the screen that is up', t.screen(), 'title');
  let bad = [];
  for (const sc of all) { b.errors.length = 0; let okk = false; try { okk = t.restore({ screen: sc, settings: {} }); } catch (e) { b.errors.push(e.message); } await sleep(25);
    if (okk !== true || t.screen() !== sc || b.errors.length || !flat($('#stage'))) bad.push(sc + (b.errors[0] ? ' ' + b.errors[0] : '')); }
  eq('every one of the ' + all.length + ' screens opens with made-up content', bad.join(', '), '');
  ok('a screen it does not know is refused', t.restore({ screen: 'nope' }) === false);
  ok('made-up content uses the sample crew, never a saved one', w.FC.state().names.join() === 'Sam,Priya,Jo');
  ok('a call that is ringing is a screen of its own', (t.restore({ screen: 'ringing' }), w.FC.ringing() === 'talk' && !!$('#ringYes') && t.screen() === 'ringing'));
  ok('once someone takes over, it goes back to naming the screen that is really up', (t.restore({ screen: 'board' }), w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'x', bubbles: true })), t.screen() === 'board'));
  b.w.close(); }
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
