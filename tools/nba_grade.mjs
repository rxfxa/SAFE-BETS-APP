// NBA player legs graded from an ESPN game summary (site.api.espn.com .../summary?event=<id>), and Fantasy 2.0's parlays
// (fantasy2.json, tools/fantasy2.py) as saved legs. Used by `node tools/recs.mjs grade | snapshot`; pure, so the tests
// can run them on saved summaries (tests/fantasy2-tool.test.mjs).
//   - stats: pts, reb, ast, and the sums pra (points + rebounds + assists) and pr (points + rebounds);
//   - a player listed as not playing (DNP) is void; one missing from a full box score (inactive) is void too, unless
//     someone in the game shares his last name (a spelling difference: the leg stays pending);
//   - "N+" needs N or more (settle in season_grade.mjs).
import { settle } from './season_grade.mjs';

export const nbaKey = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
export const STAT_SUM = { pts: ['pts'], reb: ['reb'], ast: ['ast'], pra: ['pts', 'reb', 'ast'], pr: ['pts', 'reb'] };

// one stat (or a sum) from a box-score line {pts, reb, ast}; null when the stat is unknown or a part is missing
export function nbaStat(line, stat) {
  const parts = STAT_SUM[stat]; if (!parts || !line) return null;
  let v = 0; for (const p of parts) { if (!Number.isFinite(line[p])) return null; v += line[p]; }
  return v;
}

// a saved NBA player leg against one game's summary: {res, actual} or null (still pending)
export function gradeNbaLeg(L, box) {
  if (!L || !L.player || !box || !box.boxscore) return null;
  let line = null, dnp = false;
  for (const side of box.boxscore.players || []) {
    const st = (side.statistics || [])[0]; if (!st) continue; const lab = st.labels || st.names || [];
    for (const a of st.athletes || []) if (nbaKey(a.athlete && a.athlete.displayName) === nbaKey(L.player.name)) {
      if (a.didNotPlay || !a.stats || !a.stats.length) dnp = true;
      else line = { pts: +a.stats[lab.indexOf('PTS')], reb: +a.stats[lab.indexOf('REB')], ast: +a.stats[lab.indexOf('AST')] };
    }
  }
  if (dnp) return { res: 'void', actual: 'did not play' };
  if (!line) {
    // not in the box score at all (inactive): void, as a player who didn't play. Only when both teams' boxes are there and
    // nobody in the game shares his last name, so a spelling difference stays pending instead.
    const last = nbaKey(L.player.name).split(' ').filter(w => !/^(jr|sr|ii|iii|iv|v)$/.test(w)).pop();
    const all = (box.boxscore.players || []).flatMap(side => ((side.statistics && side.statistics[0] && side.statistics[0].athletes) || []).map(a => nbaKey(a.athlete && a.athlete.displayName)));
    if ((box.boxscore.players || []).length === 2 && all.length >= 16 && last && !all.some(n => n.split(' ').includes(last))) return { res: 'void', actual: 'did not play (not in the box score)' };
    return null;
  }
  const v = nbaStat(line, L.player.stat); if (!Number.isFinite(v)) return null;
  return { res: settle(v, L.player.thr, L.player.under), actual: `${v} ${L.player.stat}` };
}

// Fantasy 2.0's parlays as recs.json parlays (tab 'fantasy2') for fantasy2.json's day. A leg's gid is the feed's game id,
// or 'espn:<eventId>' when the feed doesn't have the game; key 'P:<name key>-<stat>~<gid>:<line>'
const WORDS = { pts: 'points', reb: 'rebounds', ast: 'assists', pra: 'points + rebounds + assists', pr: 'points + rebounds' };
export function f2Parlays(f2) {
  if (!f2 || !Array.isArray(f2.parlays) || !Array.isArray(f2.lines)) return [];
  const byId = new Map(f2.lines.map(o => [o.id, o])), games = new Map((f2.games || []).map(g => [g.espn, g]));
  const out = [];
  for (const P of f2.parlays) {
    const legs = [];
    for (const id of P.legs || []) {
      const o = byId.get(id), g = o && games.get(o.game); if (!o || !g) { legs.length = 0; break; }
      const gid = g.gid || `espn:${g.espn}`, nkey = String(o.player || '').split('|')[1] || '';
      legs.push({ gid, key: `P:${nkey}-${o.stat}~${gid}:${o.line}`, label: `${o.name} ${o.line}+ ${WORDS[o.stat] || o.stat}`, p: +(+o.p || 0).toFixed(4), sport: 'nba', comp: 'NBA',
        home: g.home, away: g.away, start: g.start, player: { name: o.name, team: o.team, stat: o.stat, thr: o.line, under: false } });
    }
    if (legs.length >= 2) out.push({ id: P.id, tab: 'fantasy2', title: P.title || P.id, p: +(+P.p || 0).toFixed(4), legs, result: 'pending' });
  }
  return out;
}
