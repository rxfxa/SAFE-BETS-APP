// ESPN final scores for games that left the feed before they were graded (tools/espn_scores.mjs, used by recs.mjs grade).
// Offline: real ESPN scoreboards for 2026-11-28, trimmed, in tests/fixtures/espn. Run: node tests/espn-scores.test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardUrls, sideScore, matchEvent, finalOf, espnFinals } from '../tools/espn_scores.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FX = n => JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/espn', n), 'utf8'));
let fails = 0;
const check = (name, ok, info = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? ' :: ' + info : ''}`); if (!ok) fails++; };
const fra = FX('fra1-20261128.json').events, usa = FX('usa1-20261128.json').events, nhl = FX('nhl-20261128.json').events, cfb = FX('cfb80-20261128.json').events;
const G = (id, sport, comp, start, h, a) => ({ id, sport, comp, start, home: { abbr: h[0], name: h[1] }, away: { abbr: a[0], name: a[1] } });
const fin = (g, evs) => { const m = matchEvent(g, evs); return m && finalOf(m.ev, m.swap, g.sport); };
try {
  // names and abbreviations that differ between the feed and ESPN
  const mans = G('soccer-MAN-LIL-2026-11-28', 'soccer', 'Ligue 1', '2026-11-28T19:45:00Z', ['MAN', 'Le Mans FC'], ['LIL', 'Lille OSC']);
  const f1 = fin(mans, fra);
  check('Le Mans FC v Lille OSC (feed MAN / LIL) matches ESPN\'s Le Mans v Lille (MNS / LILL) among three 19:45 kickoffs', f1 && f1.h === 2 && f1.a === 1, JSON.stringify(f1));
  const hac = fin(G('soccer-HAC-RCS-2026-11-28', 'soccer', 'Ligue 1', '2026-11-28T19:45:00Z', ['HAC', 'Le Havre AC'], ['RCS', 'Strasbourg Alsace']), fra);
  check('"Le" alone never matches: Le Havre AC v Strasbourg is 1-3, not Le Mans\' score', hac && hac.h === 1 && hac.a === 3, JSON.stringify(hac));
  const ang = fin(G('soccer-ANG-RCL-2026-11-28', 'soccer', 'Ligue 1', '2026-11-28T16:15:00Z', ['ANG', 'Angers SCO'], ['RCL', 'Racing Club De Lens']), fra);
  check('Racing Club De Lens matches ESPN\'s "Lens" on the distinctive word', ang && ang.h === 2 && ang.a === 5, JSON.stringify(ang));
  // a neutral ground listed the other way round: scores come back in the feed's orientation
  const swapped = fin(G('x', 'soccer', 'Ligue 1', '2026-11-28T19:45:00Z', ['LIL', 'Lille OSC'], ['MAN', 'Le Mans FC']), fra);
  check('home and away listed the other way round: the score is turned to the feed\'s orientation', swapped && swapped.h === 1 && swapped.a === 2, JSON.stringify(swapped));
  // soccer settles on 90 minutes: a game decided on penalties stays ungraded
  const pens = G('soccer-POR-DAL-2026-11-29', 'soccer', 'MLS', '2026-11-29T04:00:00Z', ['POR', 'Portland Timbers'], ['DAL', 'FC Dallas']);
  const mp = matchEvent(pens, usa);
  check('Portland v Dallas is found but, decided on penalties (FT-Pens), it is not used', mp && finalOf(mp.ev, mp.swap, 'soccer') === null);
  const hou = fin(G('soccer-HOU-SJ-2026-11-28', 'soccer', 'MLS', '2026-11-28T19:30:00Z', ['HOU', 'Houston Dynamo'], ['SJ', 'San Jose Earthquakes']), usa);
  check('Houston Dynamo v San Jose Earthquakes (MLS playoffs, settled in 90 minutes): 3-2', hou && hou.h === 3 && hou.a === 2, JSON.stringify(hou));
  const stl = fin(G('soccer-LAFC-STL-2026-11-29', 'soccer', 'MLS', '2026-11-29T01:30:00Z', ['LAFC', 'Los Angeles FC'], ['STL', 'Saint Louis City SC']), usa);
  check('"Saint Louis City SC" matches ESPN\'s "St. Louis CITY SC" (St. read as Saint)', stl && stl.h === 4 && stl.a === 1, JSON.stringify(stl));
  // kickoff must be within 3 hours
  check('the same teams four hours off the kickoff do not match', matchEvent({ ...mans, start: '2026-11-28T23:50:00Z' }, fra) === null);
  // only generic words in common: no match
  const generic = G('x', 'soccer', 'Ligue 1', '2026-11-28T19:45:00Z', ['RCS', 'Racing Club'], ['OGC', 'Olympique FC']);
  check('teams that share only generic words ("Racing", "Club", "FC") with ESPN\'s are not matched', matchEvent(generic, fra) === null);
  // two equally good events: nothing is used
  const dup = [...fra, { ...fra.find(e => /Le Mans/.test(e.name)), id: 'dup' }];
  check('two equally good matches (a duplicated event) leave the game ungraded', matchEvent(mans, dup) === null);
  // US sports: NHL abbreviations and an overtime final
  const pit = fin(G('nhl-PIT-TOR-2026-11-29', 'nhl', 'NHL', '2026-11-29T00:00:00Z', ['PIT', 'Pittsburgh Penguins'], ['TOR', 'Toronto Maple Leafs']), nhl);
  check('NHL: Pittsburgh v Toronto, decided in overtime, counts as played (3-2)', pit && pit.h === 3 && pit.a === 2 && /OT/.test(pit.note), JSON.stringify(pit));
  const njG = G('nhl-NJ-WPG-2026-11-29', 'nhl', 'NHL', '2026-11-29T00:00:00Z', ['NJ', 'New Jersey Devils'], ['WPG', 'Winnipeg Jets']), nj = fin(njG, nhl);
  check('NHL: New Jersey v Winnipeg among six games at the same time: 2-1', nj && nj.h === 2 && nj.a === 1, JSON.stringify(nj));
  // college: Miami (FL) is not Miami (OH)
  const miaG = G('ncaaf-MIA-BC-2026-11-28', 'ncaaf', 'College Football', '2026-11-28T17:00:00Z', ['MIA', 'Miami (FL) Hurricanes'], ['BC', 'Boston College Eagles']), mia = fin(miaG, cfb);
  check('college: Miami (FL) Hurricanes v Boston College: 45-11', mia && mia.h === 45 && mia.a === 11, JSON.stringify(mia));
  const ohio = { ...cfb.find(e => /Miami Hurricanes/.test(e.name)), id: 'm-oh' };
  ohio.competitions = [{ ...ohio.competitions[0], competitors: ohio.competitions[0].competitors.map(x => x.homeAway === 'home' ? { ...x, score: '7', team: { abbreviation: 'M-OH', displayName: 'Miami (OH) RedHawks', shortDisplayName: 'Miami OH', location: 'Miami (OH)', name: 'RedHawks' } } : x) }];
  const mia2 = fin(G('ncaaf-MIA-BC-2026-11-28', 'ncaaf', 'College Football', '2026-11-28T17:00:00Z', ['MIA', 'Miami (FL) Hurricanes'], ['BC', 'Boston College Eagles']), [ohio, ...cfb]);
  check('college: a Miami (OH) RedHawks game against the same opponent at the same time scores lower and is not taken', mia2 && mia2.h === 45, JSON.stringify(mia2));
  check('sideScore: an equal abbreviation alone is a strong match', sideScore({ abbr: 'PSG', name: 'Paris SG' }, { abbreviation: 'PSG', displayName: 'Paris Saint-Germain' }).strong);
  // which scoreboards are asked
  const u1 = boardUrls(miaG), u2 = boardUrls(mans), u3 = boardUrls(G('x', 'soccer', 'Copa Something', '2026-11-28T19:45:00Z', ['A', 'A'], ['B', 'B']));
  check('college asks FBS (groups=80) and FCS (groups=81) scoreboards on the US Eastern date', u1.some(u => /groups=80/.test(u)) && u1.some(u => /groups=81/.test(u)) && u1.every(u => /dates=20261128/.test(u)), u1.join(' '));
  check('Ligue 1 maps to ESPN\'s fra.1; a league ESPN slug we don\'t know asks nothing', u2.every(u => /soccer\/fra\.1\/scoreboard/.test(u)) && u3.length === 0);
  const late = boardUrls(G('x', 'soccer', 'Liga MX', '2026-11-29T03:10:00Z', ['AME', 'Club America'], ['MTY', 'Monterrey']));
  check('a late kickoff (03:10 UTC) asks both the US Eastern date (Nov 28) and the UTC date (Nov 29)', late.some(u => /dates=20261128/.test(u)) && late.some(u => /dates=20261129/.test(u)), late.join(' '));
  // end to end with a stub fetcher: boards fetched once each, results keyed by the feed's game id
  const byUrl = u => /fra\.1/.test(u) && /20261128/.test(u) ? { events: fra } : /hockey\/nhl/.test(u) && /20261128/.test(u) ? { events: nhl } : { events: [] };
  let calls = 0; const getJ = async u => { calls++; return byUrl(u); };
  const out = await espnFinals([mans, G('soccer-PSG-FCL-2026-11-28', 'soccer', 'Ligue 1', '2026-11-28T19:45:00Z', ['PSG', 'Paris Saint-Germain'], ['FCL', 'FC Lorient']), njG, G('x-none', 'soccer', 'Ligue 1', '2026-11-28T19:45:00Z', ['ZZZ', 'Nowhere Town'], ['YYY', 'Elsewhere'])], getJ);
  check('espnFinals: three games found, an unknown one left out; the Ligue 1 board is fetched once for three games (3 fetches with the NHL game\'s two dates)', out['soccer-MAN-LIL-2026-11-28'] && out['soccer-PSG-FCL-2026-11-28'].h === 2 && out['nhl-NJ-WPG-2026-11-29'] && !out['x-none'] && calls === 3, `${JSON.stringify(out)} calls ${calls}`);
} catch (e) { check('suite ran to completion', false, e.stack || e.message); }
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
