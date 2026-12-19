// tools/feed_build.py (the game feed since 2026-12-14) on saved ESPN scoreboard events (tests/fixtures/espn-feed-2026-12-14.json):
// odds maths (American -> chance, no-vig, soccer expected goals from the over / under), team codes matching the old feed
// (GS -> GSW, NO -> NOP, ...; soccer clubs by name), the books read from an event, and the shape of the repo's data.json.
// No network. Run: node tests/feed-build.test.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

let fails = 0;
const check = (name, ok, info = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? ' · ' + info : ''}`); if (!ok) fails++; };

const py = `
import json, sys
sys.path.insert(0, 'tools')
import feed_build as F
fx = json.load(open('tests/fixtures/espn-feed-2026-12-14.json'))
teams = F.load_teams()
out = {}
out['am'] = [F.american('-110'), F.american('+102'), F.american(-121), F.american('EVEN'), F.american(''), F.american(None)]
out['nv'] = F.novig([F.american(-121), F.american(102)])
out['nvNone'] = F.novig([0.5, None])
out['xg'] = F.xg_from_total(2.5, 0.5)
out['xgHi'] = F.xg_from_total(2.5, 0.6)
out['xgQuarter'] = F.xg_from_total(2.25, 0.5)
out['pov'] = F.poisson_over(2.674, 2.5)
mk = lambda sport, abbr, name, short='': {'team': {'abbreviation': abbr, 'displayName': name, 'shortDisplayName': short}}
out['codes'] = [F.team('nba', mk('nba', a, n), teams) for a, n in [('GS', 'Golden State Warriors'), ('NO', 'New Orleans Pelicans'), ('UTAH', 'Utah Jazz'), ('SA', 'San Antonio Spurs'), ('NY', 'New York Knicks'), ('WSH', 'Washington Wizards')]]
out['nfl'] = [F.team('nfl', mk('nfl', a, n), teams)['abbr'] for a, n in [('JAX', 'Jacksonville Jaguars'), ('LAR', 'Los Angeles Rams'), ('WSH', 'Washington Commanders')]]
out['nhl'] = [F.team('nhl', mk('nhl', a, n), teams)['abbr'] for a, n in [('UTAH', 'Utah Mammoth'), ('WSH', 'Washington Capitals'), ('NJ', 'New Jersey Devils')]]
out['soc'] = F.team('soccer', mk('soccer', 'XXX', 'Tottenham Hotspur'), teams)
for k in ('nba', 'soccer'):
    c = fx[k]['competitions'][0]
    out['books_' + k] = F.book_lines(c)
print(json.dumps(out))
`;
const r = JSON.parse(execFileSync('python3', ['-I', '-c', py], { encoding: 'utf8' }));
const near = (a, b, e = 1e-3) => a != null && Math.abs(a - b) < e;

check('American odds to chance', near(r.am[0], 0.5238) && near(r.am[1], 0.4950) && near(r.am[2], 0.5475) && near(r.am[3], 0.5) && r.am[4] === null && r.am[5] === null, JSON.stringify(r.am));
check('no-vig sums to 1 and keeps the favourite', near(r.nv[0] + r.nv[1], 1) && r.nv[0] > r.nv[1], JSON.stringify(r.nv));
check('a missing side gives no price', r.nvNone === null);
check('soccer expected goals: 50% over 2.5 is about 2.67', near(r.xg, 2.674, 0.01), r.xg);
check('a dearer over means more goals', r.xgHi > r.xg, `${r.xgHi} > ${r.xg}`);
check('quarter lines give no expected goals', r.xgQuarter === null);
check('Poisson round trip', near(r.pov, 0.5, 0.005), r.pov);
check('NBA codes match the old feed', JSON.stringify(r.codes.map(t => t.abbr)) === JSON.stringify(['GSW', 'NOP', 'UTA', 'SAS', 'NYK', 'WAS']), r.codes.map(t => t.abbr).join(' '));
check('NBA names come from the old feed', r.codes[0].name === 'Golden State Warriors');
check('NFL codes match the old feed', r.nfl.join() === 'JAC,LA,WAS', r.nfl.join());
check('NHL codes match the old feed', r.nhl.join() === 'UTA,WSH,NJ', r.nhl.join());
check('a soccer club keeps its old code by name', r.soc.abbr === 'TOT', JSON.stringify(r.soc));
const bn = r.books_nba[0], bs = r.books_soccer[0];
check('NBA event: DraftKings moneyline and total read', bn && bn.book === 'DraftKings' && near(bn.h, 0.495) && near(bn.a, 0.5475) && bn.total === 210.5 && near(bn.over, 0.5238), JSON.stringify(bn));
check('soccer event: draw price read', bs && bs.d != null && near(bs.d, 100 / 360) && bs.total === 2.5, JSON.stringify(bs));

// the repo's data.json, as the app reads it
const D = JSON.parse(readFileSync('data.json', 'utf8'));
const G = D.games || [];
const bad = G.filter(g => !(g.id && g.sport && g.comp && /Z$/.test(g.start) && g.home?.abbr && g.away?.abbr && g.status));
check('data.json: every game has the fields the engine reads', G.length >= 20 && !bad.length, `${G.length} games, ${bad.length} bad`);
const priced = G.filter(g => g.prob);
const badP = priced.filter(g => { const s = g.prob.home + g.prob.away + (g.prob.draw || 0); return Math.abs(s - 1) > 0.01 || (g.sport === 'soccer') !== (g.prob.draw != null); });
check('data.json: chances add to 1, draws only in soccer', !badP.length, badP.slice(0, 2).map(g => g.id).join(' '));
const closedNoScore = G.filter(g => g.status === 'closed' && !g.score);
check('data.json: finished games carry a score', !closedNoScore.length, closedNoScore.slice(0, 3).map(g => g.id).join(' '));
const badTot = G.filter(g => g.total != null && !(g.total > 0 && g.total < 400));
check('data.json: totals are plausible', !badTot.length);

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
