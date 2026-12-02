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
  // the game's own event missing (a failed fetch, a moved game): a look-alike game must not be taken (review, 2026-12-01)
  const gaso = G('ncaaf-GASO-LT-2026-11-28', 'ncaaf', 'College Football', '2026-11-28T17:00:00Z', ['GASO', 'Georgia Southern Eagles'], ['LT', 'Louisiana Tech Bulldogs']);
  const g1 = fin(gaso, cfb);
  check('college: Georgia Southern v Louisiana Tech is found on its own event (41-3)', g1 && g1.h === 41 && g1.a === 3, JSON.stringify(g1));
  const noOwn = cfb.filter(e => !/Georgia Southern/.test(e.name));
  check('college: with that event missing, "Louisiana Ragin\' Cajuns at Georgia State Panthers" (one shared word a side) is not taken', matchEvent(gaso, noOwn) === null);
  // NFL: shared words like "New" never carry a match
  const T = (abbr, displayName, location, name) => ({ abbreviation: abbr, displayName, shortDisplayName: name, location, name });
  const EV = (id, date, h, a, hs, as, st = 'STATUS_FINAL', detail = 'Final') => ({ id, date, name: `${a.displayName} at ${h.displayName}`, competitions: [{ status: { type: { name: st, completed: true, detail } },
    competitors: [{ homeAway: 'home', score: String(hs), team: h }, { homeAway: 'away', score: String(as), team: a }] }] });
  const nyg = T('NYG', 'New York Giants', 'New York', 'Giants'), no = T('NO', 'New Orleans Saints', 'New Orleans', 'Saints'), nyj = T('NYJ', 'New York Jets', 'New York', 'Jets'), ne = T('NE', 'New England Patriots', 'New England', 'Patriots');
  const patsJets = G('nfl-NYJ-NE-2026-10-18', 'nfl', 'NFL', '2026-10-18T17:00:00Z', ['NYJ', 'New York Jets'], ['NE', 'New England Patriots']);
  check('NFL: Patriots at Jets is not graded on Saints at Giants when its own event is missing', matchEvent(patsJets, [EV('1', '2026-10-18T17:00Z', nyg, no, 20, 17)]) === null);
  const pj = fin(patsJets, [EV('1', '2026-10-18T17:00Z', nyg, no, 20, 17), EV('2', '2026-10-18T17:00Z', nyj, ne, 13, 27)]);
  check('NFL: with both games on the board, the right one is found (13-27)', pj && pj.h === 13 && pj.a === 27, JSON.stringify(pj));
  // a shared nickname alone never carries a side (review stress test, 2026-10-10)
  const duke = T('DUKE', 'Duke Blue Devils', 'Duke', 'Blue Devils'), gt = T('GT', 'Georgia Tech Yellow Jackets', 'Georgia Tech', 'Yellow Jackets');
  const ccsu = T('CCSU', 'Central Connecticut Blue Devils', 'Central Connecticut', 'Blue Devils'), aic = T('AIC', 'American International Yellow Jackets', 'American International', 'Yellow Jackets');
  const dukeGt = G('ncaaf-GT-DUKE-2026-10-10', 'ncaaf', 'College Football', '2026-10-10T19:30:00Z', ['GT', 'Georgia Tech Yellow Jackets'], ['DUKE', 'Duke Blue Devils']);
  check('college: Duke at Georgia Tech is not graded on American International at Central Connecticut (same two nicknames)', matchEvent(dukeGt, [EV('x', '2026-10-10T17:00Z', ccsu, aic, 51, 14)]) === null);
  const dg = fin(dukeGt, [EV('x', '2026-10-10T17:00Z', ccsu, aic, 51, 14), EV('y', '2026-10-10T19:30Z', gt, duke, 28, 25)]);
  check('…and finds its own game when it is on the board (28-25)', dg && dg.h === 28 && dg.a === 25, JSON.stringify(dg));
  check('a school name inside ESPN\'s location word still matches (University at Albany / UAlbany)', sideScore({ abbr: 'ALBY', name: 'University at Albany Great Danes' }, T('ALB', 'UAlbany Great Danes', 'UAlbany', 'Great Danes')).strong);
  // abbreviations collide across clubs: the feed's MUN is Manchester United, ESPN's MUN is Bayern
  const spo = T('SPO', 'Sporting CP', 'Sporting CP', 'Sporting CP'), mun = T('MAN', 'Manchester United', 'Manchester United', 'Manchester United'), lil = T('LILL', 'Lille', 'Lille', 'Lille'), bay = T('MUN', 'Bayern Munich', 'Bayern Munich', 'Bayern Munich');
  const spoMun = G('soccer-SPO-MUN-2026-11-25', 'soccer', 'Champions League', '2026-11-25T20:00:00Z', ['SPO', 'Sporting Lisbon'], ['MUN', 'Manchester United']);
  const sm = fin(spoMun, [EV('a', '2026-11-25T20:00Z', lil, bay, 1, 2, 'STATUS_FULL_TIME', 'FT'), EV('b', '2026-11-25T20:00Z', spo, mun, 1, 1, 'STATUS_FULL_TIME', 'FT')]);
  check('Champions League: the feed\'s MUN (Manchester United) is ESPN\'s Manchester United, not ESPN\'s MUN (Bayern)', sm && sm.h === 1 && sm.a === 1, JSON.stringify(sm));
  check('…and with that event missing, Lille v Bayern is not taken', matchEvent(spoMun, [EV('a', '2026-11-25T20:00Z', lil, bay, 1, 2, 'STATUS_FULL_TIME', 'FT')]) === null);
  // a soccer final after extra time stays ungraded (markets settle on 90 minutes)
  const aet = fin(mans, [{ ...fra.find(e => /Le Mans/.test(e.name)), competitions: [{ ...fra.find(e => /Le Mans/.test(e.name)).competitions[0], status: { type: { name: 'STATUS_FINAL_AET', completed: true, detail: 'AET' } } }] }]);
  check('soccer: a final after extra time (STATUS_FINAL_AET) is not used', aet === null);
  // a board that couldn't be fetched leaves its games ungraded
  const out2 = await espnFinals([mans], async u => null);
  check('a failed scoreboard fetch leaves the game ungraded', Object.keys(out2).length === 0);
  check('prefixes: "Bayer" is not "Bayern", "South" is not "Southern"; "Hamburger" is "Hamburg"', !sideScore({ abbr: 'B04', name: 'Bayer' }, bay).strong && !sideScore({ abbr: 'X', name: 'South Dakota State' }, T('SEMO', 'Southeast Missouri State Redhawks', 'Southeast Missouri State', 'Redhawks')).strong && sideScore({ abbr: 'HSV', name: 'Hamburger SV' }, T('HAM', 'Hamburg SV', 'Hamburg SV', 'Hamburg SV')).strong);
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
