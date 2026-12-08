// Player legs graded from ESPN box scores for tools/recs.mjs grade: NFL, college football, NHL and soccer (NBA player legs have
// their own path in recs.mjs).
//
// A game's box score is read from the cache tools/leg_pairs.py keeps (.work/box/<sport>/<event>.json) when the game is there,
// else from .work/recbox (this module's own cache), else fetched once from ESPN's summary (site.api.espn.com) and reduced to
// the same compact shape by boxOf(), a port of leg_pairs.py's extract() (tests/recs.test.mjs checks the two agree on saved
// summaries). Fetched games go to .work/recbox, not to leg_pairs.py's cache, so its measurements and season.json keep the games
// it chose. .work/ is not committed: a fresh checkout fetches what it needs.
//
// Grading, the rules the Chat breakdowns use (ask.js):
//   - a player's value is his line in that game; a stat he has no row for counts 0 (a back with no catches);
//   - anytime TD = the rushing + receiving TDs he scored; a QB's passing TDs count only on a passing-TD leg (stat ptd);
//   - NHL points = goals + assists; NHL shots = ESPN's S column (its SOG column is shootout goals), as leg_pairs.py reads it;
//   - an under exactly on a whole-number line is a push: res 'push', its own status (the parlay drops it, like a void leg);
//   - no line in a final box score = did not play: res 'void', never a miss. ESPN's football box scores list only players with
//     passing, rushing or receiving numbers, so a player who took the field and did nothing there also has no line. Only when
//     both teams' boxes are there and nobody in the game shares his last name (or its first 4 letters), so a name spelt
//     differently stays pending instead.
// Exports: boxOf, gameBox, legSpec, settle, gradeBoxLeg, parlayResult, nameWords.
import fs from 'node:fs';
import path from 'node:path';
import { SOCCER } from './espn_scores.mjs';

const API = 'https://site.api.espn.com/apis/site/v2/sports/';
const PATH = { nfl: 'football/nfl', ncaaf: 'football/college-football', nhl: 'hockey/nhl', nba: 'basketball/nba' };
export const BOX_SPORTS = new Set(['nfl', 'ncaaf', 'nhl', 'soccer']);

// leg_pairs.py's num(): a plain number, else 0
const num = x => { const s = String(x || '').trim(); return /^-?\d+(\.\d+)?$/.test(s) ? +s : 0; };

// one game's summary -> {id, sport, date, teams: {abbr: {id, pts, win, home}}, players: [{team, name, ...stats}]}, the shape of
// leg_pairs.py's extract() (football: pa pyd ptd ra ryd rtd rec recyd ctd tgt; NHL: g a sog; soccer: pos g sot sh; NBA: min pts
// reb ast)
export function boxOf(s, sport, eid, d) {
  const comp = ((s && s.header && s.header.competitions) || [{}])[0] || {}, teams = {};
  for (const c of comp.competitors || []) {
    const t = c.team || {};
    teams[t.abbreviation || t.id] = { id: t.id, pts: num(c.score), win: !!c.winner, home: c.homeAway === 'home' };
  }
  const P = new Map(), at = (ab, name) => { const k = ab + '\u0000' + name; if (!P.has(k)) P.set(k, { team: ab, name, v: {} }); return P.get(k).v; };
  if (sport === 'soccer') {
    for (const side of (s && s.rosters) || []) {
      const ab = (side.team || {}).abbreviation;
      for (const p of side.roster || []) {
        const st = {}; for (const x of p.stats || []) st[x.name] = x.value;
        if (!st.appearances) continue;
        Object.assign(at(ab, p.athlete.displayName), { pos: (p.position || {}).abbreviation ?? null, g: st.totalGoals || 0, sot: st.shotsOnTarget || 0, sh: st.totalShots || 0 });
      }
    }
  } else {
    for (const side of ((s && s.boxscore) || {}).players || []) {
      const ab = (side.team || {}).abbreviation;
      for (const cat of side.statistics || []) {
        const lab = cat.labels || [], name = cat.name;
        for (const a of cat.athletes || []) {
          const st = a.stats || [], v = {};
          for (let i = 0; i < Math.min(lab.length, st.length); i++) v[lab[i]] = st[i];
          if (!Object.keys(v).length) continue;
          const nm = a.athlete.displayName, pos = (a.athlete.position || {}).abbreviation;
          if (pos) at(ab, nm).pos = pos;
          if (sport === 'nfl' || sport === 'ncaaf') {
            if (name === 'passing') { const att = String(v['C/ATT'] ?? '0/0').split('/'); Object.assign(at(ab, nm), { pa: num(att[att.length - 1]), pyd: num(v.YDS), ptd: num(v.TD) }); }
            else if (name === 'rushing') Object.assign(at(ab, nm), { ra: num(v.CAR), ryd: num(v.YDS), rtd: num(v.TD) });
            else if (name === 'receiving') Object.assign(at(ab, nm), { rec: num(v.REC), recyd: num(v.YDS), ctd: num(v.TD), tgt: num(v.TGTS) });
          } else if (sport === 'nba') {
            if (['', '0', '--'].includes(String(v.MIN ?? '').trim()) || a.didNotPlay) continue;
            Object.assign(at(ab, nm), { min: num(v.MIN), pts: num(v.PTS), reb: num(v.REB), ast: num(v.AST) });
          } else if (sport === 'nhl' && 'S' in v && 'G' in v) Object.assign(at(ab, nm), { g: num(v.G), a: num(v.A), sog: num(v.S) });
        }
      }
    }
  }
  return { id: eid, sport, date: d, teams, players: [...P.values()].filter(x => Object.keys(x.v).length).map(x => ({ team: x.team, name: x.name, ...x.v })) };
}

const usable = b => b && b.teams && Object.keys(b.teams).length === 2 && Array.isArray(b.players) && b.players.length > 0;
// the box score of game g ({id, sport, comp}) whose final ESPN event is ev: from a cache, else fetched (getJ(url) -> JSON or
// null); null when it can't be had. Call it only for a final game: a cached box is never fetched again.
export async function gameBox(g, ev, getJ, root) {
  const dirs = [path.join(root, '.work', 'box', g.sport), path.join(root, '.work', 'recbox', g.sport)];
  for (const d of dirs) { try { const b = JSON.parse(fs.readFileSync(path.join(d, `${ev.id}.json`), 'utf8')); if (usable(b)) return b; } catch (e) {} }
  const p = g.sport === 'soccer' ? (SOCCER[g.comp] ? `soccer/${SOCCER[g.comp]}` : null) : PATH[g.sport];
  if (!p) return null;
  const s = await getJ(`${API}${p}/summary?event=${ev.id}`);
  if (!s) return null;
  const b = boxOf(s, g.sport, String(ev.id), String(ev.date || '').slice(0, 10));
  if (!usable(b)) return null;
  try { fs.mkdirSync(dirs[1], { recursive: true }); fs.writeFileSync(path.join(dirs[1], `${ev.id}.json`), JSON.stringify(b)); } catch (e) {}
  return b;
}

// names compared without accents, punctuation or suffixes (Jr., III): "J. Michael Sturdivant" = "J.Michael Sturdivant"
const SUFFIX = /^(jr|sr|ii|iii|iv|v)$/;
export const nameWords = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(w => w && !SUFFIX.test(w));
const nameKey = s => nameWords(s).join('');

// what a leg asks of whom: {name, team (the feed's abbreviation), stat, thr, under}, or null for a leg that isn't a player's
export function legSpec(L) {
  const k = String((L && L.key) || '');
  if (/^[PU]:/.test(k) && L.player && L.player.name) return { name: L.player.name, team: String(L.player.team || ''), stat: L.player.stat, thr: +L.player.thr, under: !!L.player.under };
  const m = /^TD:A:([^:]+):(.+)$/.exec(k);
  if (m) { const lb = /^(.+?) \(([A-Za-z0-9.&'-]+)\) anytime TD$/.exec(String(L.label || '')); return { name: lb ? lb[1] : m[2].replace(/-/g, ' '), team: m[1], stat: 'td', thr: 1, under: false }; }
  return null;
}

// a P key is "thr or more"; a U key is "under thr", a push when he lands exactly on a whole-number line (as the Chat breakdowns
// read it)
export function settle(v, thr, under) {
  if (!Number.isFinite(v) || !Number.isFinite(thr)) return null;
  return under ? (v < thr ? true : v === thr ? 'push' : false) : v >= thr;
}

// a stat's value in a player's line; a line means he played, so a category he has no row in counts 0
const FIELDS = new Set(['pa', 'pyd', 'ptd', 'ra', 'ryd', 'rtd', 'tgt', 'rec', 'recyd', 'ctd', 'g', 'a', 'sog', 'sot', 'sh', 'min', 'pts', 'reb', 'ast']);
const DERIVED = { td: x => (+x.rtd || 0) + (+x.ctd || 0), hpts: x => (+x.g || 0) + (+x.a || 0) };
const valueOf = (x, stat) => (DERIVED[stat] ? DERIVED[stat](x) : FIELDS.has(stat) ? +x[stat] || 0 : NaN);
const MIN_LINES = { nfl: 3, ncaaf: 3, nhl: 10, soccer: 11 };

// one leg against its game's box score -> {res: true | false | 'push' | 'void', actual} or null (left pending). swap: ESPN lists
// the game the other way round from the feed (neutral grounds), as espn_scores.mjs matchEvent() says.
export function gradeBoxLeg(L, box, swap = false) {
  const s = legSpec(L); if (!s || !usable(box)) return null;
  const teams = Object.entries(box.teams);
  // the leg's team on ESPN's side: the feed's home team is ESPN's home team unless the event is listed the other way round
  const feedHome = s.team === L.home ? true : s.team === L.away ? false : null;
  const tAb = feedHome == null ? null : ((teams.find(([, t]) => !!t.home === (feedHome !== !!swap)) || [])[0] ?? null);
  const k = nameKey(s.name); if (!k) return null;
  const same = box.players.filter(p => nameKey(p.name) === k), mine = tAb ? same.filter(p => p.team === tAb) : same;
  if (mine.length === 1) {
    const v = valueOf(mine[0], s.stat), res = settle(v, s.thr, s.under);
    return res == null ? null : { res, actual: `${v} ${s.stat === 'td' ? 'TD' : s.stat}` };
  }
  if (same.length) return null;  // two of that name, or only on the other team: leave it to a person
  // no line: did not play, when the box is whole and no one in the game could be him under another spelling
  const per = teams.map(([ab]) => box.players.filter(p => p.team === ab).length);
  const last = nameWords(s.name).pop() || '', l4 = last.slice(0, 4);
  const alike = box.players.some(p => nameWords(p.name).some(w => w === last || (l4.length === 4 && w.startsWith(l4))));
  if (last && per.every(n => n >= (MIN_LINES[box.sport] || 3)) && !alike) return { res: 'void', actual: 'did not play (no line in the box score)' };
  return null;
}

// a parlay's result from its legs: a missed leg loses it; void and pushed legs drop out; all the rest hit wins it
export function parlayResult(P) {
  const legs = P.legs || [], live = legs.filter(L => L.res !== 'void' && L.res !== 'push');
  return live.some(L => L.res === false) ? 'lost' : live.length && live.every(L => L.res === true) ? 'won' : legs.length && !live.length ? 'void' : 'pending';
}
