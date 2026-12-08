// Track record and replacements: every parlay the app made is graded the next morning (recs.json); a missed My Parlay Picks
// card gets a replacement of the same kind; legs can be swapped inside the parlay builder. Football / NHL / soccer player legs
// are graded from season.json's box-score logs (tools/season_grade.mjs, on a slice of the real file). Run: node tests/recs.test.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
import { gradeFromSeason, parlayResult, settle } from '../tools/season_grade.mjs';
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
// ---- player legs graded from season.json (no browser): the morning run's `node tools/recs.mjs grade` uses the same function
{
  const S = JSON.parse(F('season-grade-2026-12-07.json')), NOW = Date.parse('2026-12-08T08:00:00Z');
  const LAGB = { gid: 'nfl-LA-GB-2026-11-26', sport: 'nfl', comp: 'NFL', home: 'LA', away: 'GB', start: '2026-11-26T01:00:00Z' };
  const pl = (g, name, team, stat, thr, label, under = false) => ({ ...g, key: `${under ? 'U' : 'P'}:${name.toLowerCase().replace(/[^a-z]+/g, '-')}-${stat}~${g.gid}:${thr}`, label, p: .8, player: { name, team, stat, thr, under } });
  const td = (g, team, slug, label) => ({ ...g, key: `TD:A:${team}:${slug}`, label, p: .5 });
  const MISS = { gid: 'ncaaf-MISS-MSST-2026-11-27', sport: 'ncaaf', comp: 'College Football', home: 'MISS', away: 'MSST', start: '2026-11-27T17:00:00Z' };
  const NHL = { gid: 'nhl-ANA-SJ-2026-11-26', sport: 'nhl', comp: 'NHL', home: 'ANA', away: 'SJ', start: '2026-11-26T03:00:00Z' };
  const SOC = { gid: 'soccer-RMA-ALA-2026-11-28', sport: 'soccer', comp: 'La Liga', home: 'RMA', away: 'ALA', start: '2026-11-28T15:15:00Z' };
  const L = {
    rec: pl(LAGB, 'Colby Parkinson', 'LA', 'rec', 2, 'Colby Parkinson 2+ receptions'),
    recyd: pl(LAGB, 'Christian Watson', 'GB', 'recyd', 30, 'Christian Watson 30+ receiving yards'),
    pyd: pl(LAGB, 'Jordan Love', 'GB', 'pyd', 200, 'Jordan Love 200+ passing yards'),
    dnp: pl(LAGB, 'Puka Nacua', 'LA', 'rec', 7, 'Puka Nacua 7+ receptions'),
    tdRec: td(LAGB, 'GB', 'christian-watson', 'Christian Watson (GB) anytime TD'),
    tdQb: td(LAGB, 'GB', 'jordan-love', 'Jordan Love (GB) anytime TD'),
    tdPass: td(LAGB, 'GB', 'jordan-love', 'Jordan Love (GB) passing TD'),
    tdGibbs: td({ gid: 'nfl-DET-CHI-2026-11-26', sport: 'nfl', home: 'DET', away: 'CHI', start: '2026-11-26T18:00:00Z' }, 'DET', 'jahmyr-gibbs', 'Jahmyr Gibbs (DET) anytime TD'),
    push: pl(LAGB, 'Colby Parkinson', 'LA', 'rec', 2, 'Colby Parkinson under 2 receptions', true),
    under: pl(LAGB, 'Blake Corum', 'LA', 'ryd', 150.5, 'Blake Corum under 150.5 rushing yards', true),
    byLabel: { ...LAGB, key: 'P:feed-12345:30', label: 'Blake Corum 30+ rushing yards', p: .7 },
    notIn: pl({ gid: 'nfl-SEA-DAL-2026-12-08', sport: 'nfl', home: 'SEA', away: 'DAL', start: '2026-12-08T01:15:00Z' }, 'Javonte Williams', 'DAL', 'ryd', 50, 'Javonte Williams 50+ rushing yards'),
    early: pl({ ...LAGB, start: '2026-12-08T06:00:00Z' }, 'Colby Parkinson', 'LA', 'rec', 2, 'Colby Parkinson 2+ receptions'),
    noName: pl(LAGB, 'Nobody Atall', 'LA', 'rec', 2, 'Nobody Atall 2+ receptions'),
    done: { ...pl(LAGB, 'Jordan Love', 'GB', 'pyd', 150, 'Jordan Love 150+ passing yards'), res: false, actual: 'kept' },
    col: pl(MISS, 'Anthony Evans III', 'MSST', 'recyd', 20, 'Anthony Evans III 20+ receiving yards'),
    col2: pl(MISS, 'Deuce Alexander', 'MISS', 'rec', 2, 'Deuce Alexander 2+ receptions'),
    nhlPts: pl(NHL, 'Alex Killorn', 'ANA', 'pts', 2, 'Alex Killorn 2+ points'),
    nhlSog: pl(NHL, 'Alex Killorn', 'ANA', 'sog', 4, 'Alex Killorn 4+ shots on goal'),
    nhlOld: pl({ gid: 'nhl-VAN-ANA-2026-11-04', sport: 'nhl', home: 'VAN', away: 'ANA', start: '2026-11-04T03:00:00Z' }, 'Alex Killorn', 'ANA', 'sog', 2, 'Alex Killorn 2+ shots on goal'),
    goal: { ...SOC, key: 'G:toni-martinez', label: 'Toni Martínez (ALA) to score', p: .3 },
    noGoal: { ...SOC, key: 'G:denis-suarez', label: 'Denis Suárez (ALA) to score', p: .2 },
    first: { ...SOC, key: 'G:1st:toni-martinez', label: 'Toni Martínez (ALA) first goalscorer', p: .1 },
    socDnp: { gid: 'soccer-SEV-ALA-2026-11-06', sport: 'soccer', home: 'SEV', away: 'ALA', start: '2026-11-06T20:00:00Z', key: 'G:denis-suarez', label: 'Denis Suárez (ALA) to score', p: .2 },
  };
  const n = gradeFromSeason(Object.values(L), S, NOW), got = k => [L[k].res, L[k].actual];
  const is = (k, res, actual) => L[k].res === res && L[k].actual === actual;
  check('NFL receptions leg graded from the box score (the feed\'s LA is ESPN\'s LAR)', is('rec', true, '2 rec'), JSON.stringify(got('rec')));
  check('yards legs: receiving yards hit, passing yards missed by 2', is('recyd', true, '65 rec yds') && is('pyd', false, '198 pass yds'), JSON.stringify([got('recyd'), got('pyd')]));
  check('a player with no box-score line in his team\'s game did not play: void, never a miss', is('dnp', 'void', 'did not play (no box-score line)'), JSON.stringify(got('dnp')));
  check('anytime TD = TDs he scored: a receiving TD counts, 3 rushing TDs count', is('tdRec', true, '1 TD') && is('tdGibbs', true, '3 TDs'), JSON.stringify([got('tdRec'), got('tdGibbs')]));
  check('a QB\'s anytime TD leaves out the TD he threw; a passing TD leg counts it', is('tdQb', false, '0 TDs') && is('tdPass', true, '1 pass TD'), JSON.stringify([got('tdQb'), got('tdPass')]));
  check('under legs: exactly the line is a push (its own status), over it a miss', is('push', 'push', '2 rec') && is('under', false, '184 rush yds'), JSON.stringify([got('push'), got('under')]));
  check('a leg saved without its player is read from its label', is('byLabel', true, '184 rush yds'), JSON.stringify(got('byLabel')));
  check('pending stays pending: box score not in season.json yet, game not over, name not found', ['notIn', 'early', 'noName'].every(k => L[k].res === undefined && L[k].actual === undefined), JSON.stringify(['notIn', 'early', 'noName'].map(got)));
  check('a leg already graded is left alone', is('done', false, 'kept'));
  check('college legs (Mississippi State at Ole Miss)', is('col', false, '15 rec yds') && is('col2', true, '7 rec'), JSON.stringify([got('col'), got('col2')]));
  check('NHL: points are goals + assists, shots on goal', is('nhlPts', true, '2 pts') && is('nhlSog', false, '3 SOG'), JSON.stringify([got('nhlPts'), got('nhlSog')]));
  check('NHL logs keep 15 games: a game before the window stays pending, not void', L.nhlOld.res === undefined, JSON.stringify(got('nhlOld')));
  check('soccer anytime scorer by name (accents) and side; first scorer left alone', is('goal', true, '1 goal') && is('noGoal', false, '0 goals') && L.first.res === undefined, JSON.stringify([got('goal'), got('noGoal'), got('first')]));
  check('soccer: not in the box score of a game his club played: void', is('socDnp', 'void', 'did not play (no box-score line)'), JSON.stringify(got('socDnp')));
  check('the counts say what was graded', n.graded === 16 && n.void === 2 && n.push === 1, JSON.stringify(n));
  check('settle: N+ needs N; under N hits below, pushes on N', settle(2, 2, false) === true && settle(1, 2, false) === false && settle(1, 2, true) === true && settle(2, 2, true) === 'push' && settle(3, 2, true) === false && settle(12, 12.5, true) === true);
  const pr = (...r) => parlayResult(r.map(x => ({ res: x })));
  check('a parlay: a void or pushed leg comes off the slip; all off is void; a miss loses; an ungraded leg keeps it pending',
    pr(true, 'push') === 'won' && pr(true, 'void', true) === 'won' && pr('void', 'push') === 'void' && pr(true, false, undefined) === 'lost' && pr(true, undefined) === 'pending' && pr() === 'pending',
    JSON.stringify([pr(true, 'push'), pr('void', 'push'), pr(true, false, undefined), pr(true, undefined)]));
}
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
  const ps = await page.evaluate(() => { const r = (...x) => __pastslips.resultOf({ legs: x.map(res => ({ res, start: '2026-11-21T20:00:00Z' })) }, Date.parse('2026-11-22T21:00:00Z')); return [r(true, 'push'), r('push', 'void'), r(false, 'push'), r(true, null)]; });
  check('Past Slips: a pushed leg comes off the slip (hit + push is a hit, all off is void)', ps.join() === 'won,void,lost,nograde', JSON.stringify(ps));
  check('no page errors', errors.length === 0, errors.slice(0, 2).join(' | '));
} catch (e) { check('suite ran to completion', false, e.stack || e.message); }
await browser.close(); server.close();
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
