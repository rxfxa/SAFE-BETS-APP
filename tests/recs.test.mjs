// Track record and replacements: every parlay the app made is graded the next morning (recs.json); a missed My Parlay Picks
// card gets a replacement of the same kind; legs can be swapped inside the parlay builder. Player legs of the NFL, college,
// NHL and soccer are graded from ESPN box scores (tools/box_scores.mjs; offline fixtures). Run: node tests/recs.test.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = path.join(ROOT, u === '/' ? 'index.html' : u);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/index.html`;
const F = n => fs.readFileSync(path.join(ROOT, 'tests/fixtures', n), 'utf8');
let fails = 0;
const check = (name, ok, info = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? ' :: ' + info : ''}`); if (!ok) fails++; };

// ---- NFL / college / NHL / soccer player legs graded from ESPN box scores (tools/box_scores.mjs), offline: real ESPN summaries,
// trimmed, in tests/fixtures/espn-summary-*.json, and the legs with their expected results in tests/fixtures/recs-box-legs.json
try {
  const { boxOf, gradeBoxLeg, parlayResult, settle } = await import('../tools/box_scores.mjs');
  const SUM = { nfl: ['espn-summary-nfl-401873079.json', 'nfl'], nhl: ['espn-summary-nhl.json', 'nhl'], soccer: ['espn-summary-soccer-401879229.json', 'soccer'] };
  const boxes = Object.fromEntries(Object.entries(SUM).map(([k, [f, sp]]) => [k, boxOf(JSON.parse(F(f)), sp, 'EID', 'D')]));
  // the same reduction as leg_pairs.py's extract() (whose cache the grader reads first), run on the same summaries
  const PY = `import ast, json, re, sys
from collections import defaultdict
ns = {'defaultdict': defaultdict, 're': re, 'json': json, 'API': ''}
for n in ast.parse(open(sys.argv[1]).read()).body:
    if (isinstance(n, ast.FunctionDef) and n.name == 'extract') or (isinstance(n, ast.Assign) and any(getattr(t, 'id', '') == 'num' for t in n.targets)):
        exec(compile(ast.Module([n], []), 'leg_pairs.py', 'exec'), ns)
s = json.load(open(sys.argv[2])); ns['get'] = lambda url: s
print(json.dumps(ns['extract'](sys.argv[3], 'path', 'EID', 'D')))`;
  const sorted = o => JSON.stringify(o, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(x => [x, v[x]])) : v));
  for (const [k, [f, sp]] of Object.entries(SUM)) {
    let py = null; try { py = JSON.parse(execFileSync('python3', ['-I', '-c', PY, path.join(ROOT, 'tools/leg_pairs.py'), path.join(ROOT, 'tests/fixtures', f), sp]).toString()); } catch (e) { py = { error: e.message }; }
    check(`${k}: the box score reads exactly as leg_pairs.py's extract() reads it (${boxes[k].players.length} player lines)`, boxes[k].players.length > 0 && sorted(boxes[k]) === sorted(py), sorted(py).slice(0, 160));
  }
  const X = JSON.parse(F('recs-box-legs.json'));
  for (const c of X.cases) {
    const box = boxes[c.game === 'nfl-swap' ? 'nfl' : c.game], r = gradeBoxLeg(c.leg, box, c.game === 'nfl-swap');
    check(`${c.game}: ${c.why} (${c.leg.label})`, JSON.stringify(r) === JSON.stringify(c.want), JSON.stringify(r));
  }
  // a box score missing one team's lines never voids a player who isn't in it
  const half = { ...boxes.nfl, players: boxes.nfl.players.filter(p => p.team !== 'LAR') }, nacua = X.cases.find(c => /Nacua/.test(c.leg.label)).leg;
  check('a box score with one team missing leaves a player without a line pending, not void', gradeBoxLeg(nacua, half) === null && gradeBoxLeg(X.cases[0].leg, half) === null);
  // parlay results: void and pushed legs drop out
  const R = (...res) => parlayResult({ legs: res.map(r => ({ res: r })) });
  check('a parlay with hits and a push or a void leg is won; one miss loses it; only void / pushed legs make it void; an ungraded leg keeps it pending',
    R(true, 'push') === 'won' && R(true, 'void', true) === 'won' && R(true, false, 'void') === 'lost' && R('void', 'push') === 'void' && R(true, undefined) === 'pending' && R(false, undefined) === 'lost',
    [R(true, 'push'), R(true, 'void', true), R(true, false, 'void'), R('void', 'push'), R(true, undefined), R(false, undefined)].join());
  check('settle: "N+" legs hit at N; unders push only on an exact whole-number line', settle(4, 4, false) === true && settle(3, 4, false) === false && settle(4, 4, true) === 'push' && settle(3, 4, true) === true && settle(5, 4.5, true) === false && settle(NaN, 4, false) === null);
} catch (e) { check('box-score grading checks ran', false, e.stack || e.message); }

const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
await page.clock.setFixedTime(new Date('2026-11-22T21:00:00Z'));
await page.route('**/data.json', r => r.fulfill({ status: 200, contentType: 'application/json', body: F('data-2026-11-22.json') }));
await page.route('**/recs.json', r => r.fulfill({ status: 200, contentType: 'application/json', body: F('recs-2026-11-22.json') }));
await page.route('**/mypicks.json', r => r.fulfill({ status: 404, body: 'nf' }));
try {
  await page.goto(BASE);
  await page.waitForFunction(() => window.SB && SB.firstRender && window.__fm2, null, { timeout: 60000 });
  await page.evaluate(() => SB.goTab('trending'));
  await page.click('#trSeg [data-v="picks"]');
  await page.waitForSelector('#mpNbaSeg');
  const txt = await page.textContent('#main');
  check('the picks page shows how yesterday\'s parlays did, graded leg by leg', /How our parlays did/.test(txt) && /Missed/.test(txt) && /✗ Cade Cunningham 15\+ points \(5 pts\)/.test(txt), '');
  check('a tally per parlay type with what the model expected', /Exact score/.test(txt) && /won 0 of 3 · the model expected/.test(txt));
  check('lessons: which kinds of legs lose vs what the model expected, and what to do next time', /Lessons so far/.test(txt) && /hit \d+ of \d+ \(\d+%\) vs \d+% the model expected/.test(txt));
  // the recommended swap next to each leg, with reasons
  await page.locator('[data-subrec="mp-nba15|0"]').click();
  await page.waitForSelector('[data-subuse]');
  const sheet = await page.evaluate(() => ({ rec: document.querySelectorAll('.subrec').length, first: (document.querySelector('.subrec .subwhy') || {}).textContent || '', all: [...document.querySelectorAll('.subwhy')].map(x => x.textContent) }));
  check('★ Rec next to a leg opens the swaps with one marked RECOMMENDED, on top', sheet.rec === 1 && /RECOMMENDED/.test(await page.locator('#sheet .mrow').first().textContent()), JSON.stringify(sheet.first));
  check('every swap says why (value, fit with the card, game / opponent, recent form)', sheet.all.length >= 3 && sheet.all.every(w => /same chance|likelier|longer/.test(w)) && sheet.all.some(w => /cleared \d\/\d recent games|close game|blowout risk|feed|compete/.test(w)), JSON.stringify(sheet.all.slice(0, 3)));
  await page.keyboard.press('Escape');
  // a missed pick gets a replacement of the same kind from games still to play
  const rep = await page.evaluate(() => {
    const M = __fm2.myPicks(), P = M.parlays.find(x => x.id === 'dog3'), D = __fm2.DATA, g = D.games.find(x => x.id === P.legs[0].gid);
    const keep = { status: g.status, score: g.score, start: g.start };
    g.status = 'closed'; g.start = '2026-11-22T18:00:00Z'; g.score = P.legs[0].key === 'H' ? { home: 0, away: 3 } : { home: 3, away: 0 };  // the underdog lost
    SB.render();
    const cards = [...document.querySelectorAll('#main .pc')].map(c => c.querySelector('.pctitle') && c.querySelector('.pctitle').textContent);
    const T = __fm2.autoCache['mprep-dog3'];
    const out = { cards: cards.filter(t => /Replacement/.test(t || '')), n: T ? T.legs.length : 0, open: T ? T.legs.every(L => { const x = D.games.find(y => y.id === L.gid); return x && Date.parse(x.start) > Date.now(); }) : false, ml: T ? T.legs.every(L => L.key === 'H' || L.key === 'A') : false };
    Object.assign(g, keep); if (!keep.score) delete g.score; SB.render();
    return out;
  });
  check('a missed pick gets a "Replacement" card of the same kind (3 underdog moneylines)', rep.cards.some(t => /Replacement · Underdog moneylines · 3 legs/.test(t)) && rep.n === 3 && rep.ml, JSON.stringify(rep));
  check('the replacement only uses games still to play', rep.open);
  // swap a leg inside the parlay builder
  await page.locator('[data-addp="mp-dog3"]').click();
  await page.waitForSelector('[data-sub="slip|0"]');
  const before = await page.evaluate(() => __fm2.slip.map(L => L.gid + '|' + L.key));
  await page.locator('[data-sub="slip|0"]').click();
  await page.waitForSelector('[data-subuse]');
  const n = await page.locator('[data-subuse]').count();
  await page.locator('[data-subuse]').first().click();
  await page.waitForSelector('[data-sub="slip|0"]');
  const after = await page.evaluate(() => __fm2.slip.map(L => L.gid + '|' + L.key));
  check('the builder offers 3+ swaps for a leg', n >= 3, String(n));
  check('picking one replaces that leg in the slip and the builder reopens', after.length === before.length && after[0] !== before[0] && after.slice(1).join() === before.slice(1).join(), JSON.stringify({ before: before[0], after: after[0] }));
  // Past Slips reads the same results: a pushed leg drops out like a void one
  const ps = await page.evaluate(() => { const t = Date.parse('2026-11-23T12:00:00Z'), L = (res) => ({ res, start: '2026-11-22T01:00:00Z' });
    return window.__pastslips ? [__pastslips.resultOf({ legs: [L(true), L('push')] }, t), __pastslips.resultOf({ legs: [L('push'), L('void')] }, t), __pastslips.settled({ parlays: [{ id: 'x', legs: [L(true), L('push')] }] }, t).length].join() : 'no __pastslips'; });
  check('Past Slips: a slip with a pushed leg and the rest hit is a hit; all pushed / void is void', ps === 'won,void,1', ps);
  check('no page errors', errors.length === 0, errors.slice(0, 2).join(' | '));
} catch (e) { check('suite ran to completion', false, e.stack || e.message); }
await browser.close(); server.close();
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
