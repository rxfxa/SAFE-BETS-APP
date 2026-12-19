// Track record and replacements: every parlay the app made is graded the next morning (recs.json); a missed My Parlay Picks
// card gets a replacement of the same kind; legs can be swapped inside the parlay builder. Football / NHL / soccer player legs
// are graded from the game's ESPN box score first (tools/box_scores.mjs; real summaries, offline), then what that left pending
// from season.json's box-score logs (tools/season_grade.mjs, on a slice of the real file); both use season_grade.mjs's rules.
// The snapshot's merges (tools/recs_merge.mjs) and its next-day step (the Parlay Checker's cards saved as tab 'nextday', run on
// a copy of recs.json with the feed pinned and a stand-in window.__checker). Run: node tests/recs.test.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
import { gradeFromSeason, parlayResult, settle } from '../tools/season_grade.mjs';
import { mergeTab, mergeSnapshot, nextDayParlays, ndTitle, OWN_TABS } from '../tools/recs_merge.mjs';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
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
  const { boxOf, gradeBoxLeg } = await import('../tools/box_scores.mjs');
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
  // a leg graded from the box score is left alone by the season.json pass that follows it in recs.mjs
  const first = { ...X.cases[0].leg, ...gradeBoxLeg(X.cases[0].leg, boxes.nfl) }, before = JSON.stringify(first);
  gradeFromSeason([first], JSON.parse(F('season-grade-2026-12-07.json')), Date.parse('2026-12-08T08:00:00Z'));
  check('season.json fills only what the box scores left pending', JSON.stringify(first) === before && first.res === true, before);
} catch (e) { check('box-score grading checks ran', false, e.stack || e.message); }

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
  check('settle: N+ needs N; under N hits below, pushes on N', settle(2, 2, false) === true && settle(1, 2, false) === false && settle(1, 2, true) === true && settle(2, 2, true) === 'push' && settle(3, 2, true) === false && settle(12, 12.5, true) === true && settle(NaN, 2, false) === null);
  const pr = (...r) => parlayResult(r.map(x => ({ res: x })));
  check('a parlay: a void or pushed leg comes off the slip; all off is void; a miss loses; an ungraded leg keeps it pending',
    pr(true, 'push') === 'won' && pr(true, 'void', true) === 'won' && pr('void', 'push') === 'void' && pr(true, false, undefined) === 'lost' && pr(true, undefined) === 'pending' && pr() === 'pending',
    JSON.stringify([pr(true, 'push'), pr('void', 'push'), pr(true, false, undefined), pr(true, undefined)]));
}
// ---- recs.mjs snapshot merges (tools/recs_merge.mjs, no browser): Fantasy 2.0's and the Parlay Checker's next-day parlays
// are saved on their own, so the main snapshot keeps them; the next-day merge replaces only its own pending parlays
{
  const P = (id, tab, result = 'pending', title = id) => ({ id, tab, title, p: .3, result, legs: [] });
  const R = () => ({ updated: null, days: [{ day: '2026-12-09', made: 'x', parlays: [P('mp-a', 'picks'), P('mp-b', 'picks', 'won'), P('f2-bench3', 'fantasy2'), P('nd-sgp5', 'nextday'), P('nd-dog3', 'nextday', 'lost')] }] });
  const ids = r => r.days.find(d => d.day === '2026-12-09').parlays.map(x => x.id + (x.result === 'pending' ? '' : ':' + x.result)).join();
  const a = mergeSnapshot(R(), '2026-12-09', [P('mp-c', 'picks'), P('mp-b', 'picks')]);
  check('main snapshot: the day\'s pending parlays are replaced, graded ones kept, Fantasy 2.0\'s and the next-day parlays left alone',
    ids(a) === 'mp-b:won,f2-bench3,nd-sgp5,nd-dog3:lost,mp-c' && OWN_TABS.join() === 'fantasy2,nextday', ids(a));
  const b = mergeTab(R(), '2026-12-09', [P('nd-sgp5', 'nextday', 'pending', 'new'), P('nd-dog3', 'nextday'), P('nd-mixed10', 'nextday')], 'nextday');
  check('next-day merge: its pending parlays replaced, a graded one kept and not added again, other tabs untouched',
    ids(b) === 'mp-a,mp-b:won,f2-bench3,nd-dog3:lost,nd-sgp5,nd-mixed10' && b.days[0].parlays.find(x => x.id === 'nd-sgp5').title === 'new', ids(b));
  const many = { days: Array.from({ length: 30 }, (_, i) => ({ day: `2026-11-${String(i + 1).padStart(2, '0')}`, made: 'x', parlays: [] })) };
  const c = mergeTab(many, '2026-12-01', [P('nd-sgp5', 'nextday')], 'nextday', 'when');
  check('next-day merge: a day not saved yet is added (made stamped), days sorted, 30 kept', c.days.length === 30 && c.days[29].day === '2026-12-01' && c.days[29].made === 'when' && c.days[0].day === '2026-11-02');
  const L1 = { gid: 'nba-CHA-MEM-2026-11-24', key: 'H', label: 'CHA win', p: .45, sport: 'nba' }, L2 = { gid: 'soccer-ARS-BVB-2026-11-24', key: 'D', label: 'Draw', p: .26, sport: 'soccer' };
  const n = nextDayParlays({ day: '2026-11-24', skipped: false, cards: [{ id: 'nd-dog3', title: 'Underdogs', p: .12, legs: [L1, L2] }, { id: 'nd-one', title: 'One leg', p: .45, legs: [L1] },
    { id: 'mp-x', title: 'Not ours', p: .1, legs: [L1, L2] }, { id: 'nd-nogame', title: 'No game', p: .1, legs: [L1, { ...L2, gid: null }] }, { id: 'nd-noprice', title: 'No p', legs: [L1, L2] }] });
  check('next-day parlays: nd-* cards with 2+ legs, each with a game, key and chance, saved as tab "nextday", pending',
    n.day === '2026-11-24' && n.keep.map(x => x.id).join() === 'nd-dog3,nd-noprice' && n.keep.every(x => x.tab === 'nextday' && x.result === 'pending' && x.legs.length === 2) &&
    n.keep[0].p === .12 && Math.abs(n.keep[1].p - .45 * .26) < 1e-12, JSON.stringify(n.keep && n.keep.map(x => [x.id, x.p])));
  check('next-day parlays are titled "Next day · <title>" (My Parlay Picks\' titles are saved under the same day), once; no title gives the id',
    n.keep[0].title === 'Next day · Underdogs' && n.keep[1].title === 'Next day · No p' && ndTitle('Next day test') === 'Next day test' && ndTitle('next day · x') === 'next day · x' &&
    nextDayParlays({ day: '2026-11-24', skipped: false, cards: [{ id: 'nd-z', p: .1, legs: [L1, L2] }] }).keep[0].title === 'Next day · nd-z', JSON.stringify(n.keep.map(x => x.title)));
  const sk = [nextDayParlays({ day: null, skipped: true, cards: [] }), nextDayParlays({ err: 'the checker tab did not load' }), nextDayParlays(null), nextDayParlays({ day: '2026-11-24', skipped: false, cards: [] }), nextDayParlays({ day: 'soon', skipped: false, cards: [{ id: 'nd-dog3', legs: [L1, L2], p: .1 }] })];
  check('next-day parlays: nothing saved when the checker skipped them, could not load, has no cards or no day', sk.every(x => x.skip && !x.keep) && sk[1].skip === 'the checker tab did not load', JSON.stringify(sk.map(x => x.skip)));
}
// ---- recs.mjs snapshot end to end on a copy of recs.json (RECS_FILE), the feed pinned to the 2026-11-23 fixture and a stand-in
// window.__checker (RECS_INIT): the next-day cards are saved under the checker's day with each leg's facts from the feed
{
  const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'recs-nd-')), RF = path.join(TMP, 'recs.json'), FEEDF = F('data-2026-11-23.json'), FEED = JSON.parse(FEEDF).games;
  const stub = cfg => { const f = path.join(TMP, `stub-${cfg.skipped ? 'skip' : 'cards'}.js`);
    fs.writeFileSync(f, `(() => {
  const FEED = ${JSON.stringify(FEEDF)}, CFG = ${JSON.stringify(cfg)}, of = window.fetch.bind(window);
  window.fetch = (u, o) => /(^|\\/)data\\.json(\\?|$)/.test(String((u && u.url) || u)) ? Promise.resolve(new Response(FEED, { status: 200, headers: { 'content-type': 'application/json' } })) : of(u, o);
  const STUB = { day: CFG.day, skipped: CFG.skipped, load: () => new Promise(r => setTimeout(r, 50)),
    cards() {
      const D = window.__fm2.DATA, g = D.games.find(x => x.id === 'nba-CHA-MEM-2026-11-24');
      if (!(D.players || []).some(p => p.id === 'rt-test-player~' + g.id)) (D.players = D.players || []).push({ id: 'rt-test-player~' + g.id, gid: g.id, name: 'Test Player', stat: 'pts', team: 'CHA', avg: 12 });
      return [{ id: 'nd-test', title: 'Next day test', p: .2, legs: [{ gid: g.id, key: 'H', label: 'CHA win', p: .45, sport: 'nba' }, { gid: 'soccer-ARS-BVB-2026-11-24', key: 'D', label: 'Draw', p: .26, sport: 'soccer' },
        { gid: g.id, key: 'P:rt-test-player~' + g.id + ':10', label: 'Test Player 10+ points', p: .6, sport: 'nba' }] }, { id: 'nd-one', title: 'One leg', p: .45, legs: [{ gid: g.id, key: 'H', label: 'CHA win', p: .45, sport: 'nba' }] }];
    } };
  Object.defineProperty(window, '__checker', { get: () => STUB, set: () => {}, configurable: false });
})();`); return f; };
  const run = init => spawnSync('node', ['tools/recs.mjs', 'snapshot'], { cwd: ROOT, encoding: 'utf8', timeout: 240000, env: { ...process.env, RECS_FILE: RF, F2_FILE: path.join(TMP, 'none.json'), RECS_INIT: init } });
  const P = (id, tab, result = 'pending', title = id) => ({ id, tab, title, p: .3, result, legs: [] });
  fs.writeFileSync(RF, JSON.stringify({ updated: null, days: [{ day: '2026-12-31', made: 'x', parlays: [P('nd-test', 'nextday', 'pending', 'old'), P('nd-won', 'nextday', 'won'), P('mp-x', 'picks')] }] }));
  const r1 = run(stub({ day: '2026-12-31', skipped: false })), R1 = JSON.parse(fs.readFileSync(RF, 'utf8'));
  const d31 = (R1.days.find(d => d.day === '2026-12-31') || { parlays: [] }).parlays, nd = d31.find(x => x.id === 'nd-test');
  check('snapshot runs with the next-day step (stand-in checker, pinned feed)', r1.status === 0 && /snapshot nextday 2026-12-31: 1 parlays \(nd-test\)/.test(r1.stdout), (r1.stdout + r1.stderr).slice(-400));
  check('snapshot: the checker\'s nd-* cards saved as tab "nextday" under its day, replacing its pending ones; graded ones and other tabs kept; a 1-leg card left out',
    !!nd && nd.tab === 'nextday' && nd.result === 'pending' && nd.title === 'Next day test' && nd.p === .2 && d31.map(x => x.id).sort().join() === 'mp-x,nd-test,nd-won' && d31.find(x => x.id === 'nd-won').result === 'won', JSON.stringify(d31.map(x => [x.id, x.title])));
  const factsOk = !!nd && nd.legs.length === 3 && nd.legs.every(L => { const g = FEED.find(x => x.id === L.gid);
    return g && L.sport === g.sport && L.comp === g.comp && L.home === g.home.abbr && L.away === g.away.abbr && L.start === g.start && L.key && L.label && L.p > 0; });
  check('snapshot: each next-day leg carries gid, key, label, p and the feed\'s sport, comp, home, away and start (like the other tabs)', factsOk, JSON.stringify(nd && nd.legs[0]));
  const pl = nd && nd.legs.find(L => /^P:/.test(L.key));
  check('snapshot: a P: leg carries its player (name, team, stat, line) for grading', !!pl && JSON.stringify(pl.player) === JSON.stringify({ name: 'Test Player', team: 'CHA', stat: 'pts', thr: 10, under: false }), JSON.stringify(pl));
  // the main snapshot's own day keeps a pending next-day parlay saved there; a skipped checker saves nothing and changes nothing
  const mainDay = (/snapshot (\d{4}-\d{2}-\d{2}): /.exec(r1.stdout) || [])[1];
  const md = R1.days.find(d => d.day === mainDay); if (md) md.parlays.push(P('nd-keep', 'nextday'), P('f2-keep', 'fantasy2')); else R1.days.push({ day: mainDay, made: 'x', parlays: [P('nd-keep', 'nextday'), P('f2-keep', 'fantasy2')] });
  fs.writeFileSync(RF, JSON.stringify(R1));
  const r2 = run(stub({ day: null, skipped: true })), R2 = JSON.parse(fs.readFileSync(RF, 'utf8')), md2 = (R2.days.find(d => d.day === mainDay) || { parlays: [] }).parlays;
  check('snapshot: a skipped checker saves nothing (said in the log) and the saved next-day parlays stay as they were', r2.status === 0 && /nextday: the checker skipped its next-day parlays, nothing saved/.test(r2.stdout) &&
    JSON.stringify(R2.days.find(d => d.day === '2026-12-31')) === JSON.stringify(R1.days.find(d => d.day === '2026-12-31')), (r2.stdout + r2.stderr).slice(-300));
  check('snapshot: the main snapshot\'s day keeps the pending next-day and Fantasy 2.0 parlays saved there', !!mainDay && md2.some(x => x.id === 'nd-keep' && x.result === 'pending') && md2.some(x => x.id === 'f2-keep'), `${mainDay} ${md2.map(x => x.id).join()}`);
  fs.rmSync(TMP, { recursive: true, force: true });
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
