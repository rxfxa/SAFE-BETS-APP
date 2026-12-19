// Player legs graded from this season's box scores: season.json (tools/season_tables.py, built from the ESPN box-score cache
// tools/leg_pairs.py keeps in .work/box, so this fetches nothing). Used by `node tools/recs.mjs grade` for NFL / college
// receptions and rushing / receiving / passing yards, anytime TDs, NHL points / goals / assists / shots, soccer goals / shots.
// recs.mjs grades these legs from the game's own ESPN box score first (tools/box_scores.mjs, the same rules, using settle,
// legInfo, FIELD and actualOf from here); this fills what that left pending, e.g. when ESPN couldn't be reached. NBA player legs
// stay on the ESPN summaries recs.mjs reads (the same morning).
//
// The same rules as the Chat breakdowns (ask.js gradeLeg):
//   - the game's line is the player's log row dated the UTC day of the leg's start (season.json dates are UTC start dates);
//   - an anytime TD counts the TDs he scored, rushing + receiving; passing TDs only when the leg says so;
//   - "N+" needs N or more; "under N" hits below N, and exactly N is a push (res 'push', its own status);
//   - a player with no box-score line in a game whose box score is in season.json did not play: res 'void', never a miss.
// A leg stays pending (res untouched) when the box score isn't in season.json yet (it is refreshed by the 7:32 AM run), the
// player can't be found by name, or two players could be him.
// res / actual match the NBA legs: res true | false | 'void' | 'push', actual like "6 rec", "87 rec yds", "1 TD".

export const SPORTS = ['nfl', 'ncaaf', 'nhl', 'soccer'];
// the feed's team codes where ESPN's differ, checked first: a feed code can be another school's at ESPN (the feed's BSU is
// Boise State, ESPN's is Buffalo State). Soccer has none on purpose: its feed and ESPN club codes clash too often, so soccer
// players are matched by name, date and home / away only.
const FIX = { nfl: { WAS: 'WSH', LA: 'LAR', JAC: 'JAX' }, ncaaf: { ALBY: 'UALB', NW: 'NU', JVST: 'JXST', BSU: 'BOIS', PEAY: 'APSU', TARL: 'TAR' } };
const FB = { rec: ['rec'], recyd: ['recyd'], ryd: ['ryd'], pyd: ['pyd'], ptd: ['ptd'], rtd: ['rtd'], ctd: ['ctd'], ra: ['ra'], pa: ['pa'], tgt: ['tgt'], td: ['rtd', 'ctd'] };
export const FIELD = {
  nfl: FB, ncaaf: FB,
  nhl: { pts: ['g', 'a'], hpts: ['g', 'a'], point: ['g', 'a'], g: ['g'], goal: ['g'], a: ['a'], ast: ['a'], sog: ['sog'] },
  soccer: { g: ['g'], goal: ['g'], sot: ['sot'], sh: ['sh'] },
};
const UNIT = { rec: 'rec', recyd: 'rec yds', ryd: 'rush yds', pyd: 'pass yds', ptd: 'pass TD', rtd: 'rush TD', ctd: 'rec TD', ra: 'carries', pa: 'pass att', tgt: 'targets',
  td: 'TD', pts: 'pts', hpts: 'pts', point: 'pts', g: 'goal', goal: 'goal', a: 'ast', ast: 'ast', sog: 'SOG', sot: 'SOT', sh: 'shots' };
const PLURAL = new Set(['pass TD', 'rush TD', 'rec TD', 'TD', 'goal']);
const WORD = { receptions: 'rec', 'rushing yards': 'ryd', 'receiving yards': 'recyd', 'passing yards': 'pyd', 'passing tds': 'ptd', 'passing td': 'ptd',
  points: 'pts', assists: 'ast', 'shots on goal': 'sog', 'shots on target': 'sot', goals: 'g', goal: 'g' };
const WORDS = Object.keys(WORD).sort((a, b) => b.length - a.length).join('|');
const LBL_P = new RegExp(`^(.+?) (\\d+(?:\\.\\d+)?)\\+ (${WORDS})$`, 'i'), LBL_U = new RegExp(`^(.+?) under (\\d+(?:\\.\\d+)?) (${WORDS})$`, 'i');

// names as tools/season_tables.py keys them (accents dropped, Jr. / III dropped), and index.html's tdSlug for TD keys
export const nk = s => String(s || '').normalize('NFKD').replace(/[^\x00-\x7f]/g, '').toLowerCase().replace(/\b(jr|sr|ii|iii|iv)\b\.?/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const tdSlug = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\b(jr|sr|ii|iii|iv)\b\.?/g, '').replace(/[^a-z0-9]+/g, ' ').trim().replace(/ /g, '-');
const dayOf = ms => new Date(ms).toISOString().slice(0, 10);

// one leg's settle rule: "N+" (over) needs v >= N; "under N" hits below N and pushes on exactly N; null when v or N isn't a number
export function settle(v, thr, under) {
  if (!Number.isFinite(v) || !Number.isFinite(thr)) return null;
  return under ? (v < thr ? true : v === thr ? 'push' : false) : v >= thr;
}
// a graded leg's actual: "6 rec", "87 rec yds", "1 TD", "0 TDs"; and the words for a player with no line in the game
export const actualOf = (v, stat) => { const u = UNIT[stat] || stat; return `${v} ${u}${PLURAL.has(u) && v !== 1 ? 's' : ''}`; };
export const DNP = 'did not play (no box-score line)';

// a parlay from its legs: a void or pushed leg comes off the slip (as at the books); every leg off: void
export function parlayResult(legs) {
  const live = (legs || []).filter(L => L.res !== 'void' && L.res !== 'push');
  if (live.some(L => L.res === false)) return 'lost';
  if (live.length && live.every(L => L.res === true)) return 'won';
  if ((legs || []).length && !live.length) return 'void';
  return 'pending';
}

// what a saved leg asks of a player: {sp, name, slug?, team (feed code), stat, thr, under}, or null for a game leg / a leg box
// scores can't settle (first scorers, half-time, ...)
export function legInfo(L) {
  const k = String(L.key || ''), lb = String(L.label || ''), sp = String(L.sport || String(L.gid || '').split('-')[0]);
  if (/^[PU]:/.test(k)) {
    const P = L.player;
    if (P && typeof P.name === 'string' && P.name && P.stat && Number.isFinite(+P.thr)) return { sp, name: P.name, team: String(P.team || ''), stat: String(P.stat), thr: +P.thr, under: !!P.under };
    const mp = LBL_P.exec(lb), mu = mp ? null : LBL_U.exec(lb), m = mp || mu;
    if (m) return { sp, name: m[1], team: '', stat: WORD[m[3].toLowerCase()], thr: +m[2], under: !!mu };
    return null;
  }
  if (/^TD:A:/.test(k)) {  // "Jahmyr Gibbs (DET) anytime TD": the TDs he scored; passing TDs only when the leg says so
    const [, , team, slug] = k.split(':'), m = /^(.+?) \(([A-Za-z0-9]+)\) anytime TD$/i.exec(lb);
    return { sp, name: m ? m[1] : '', slug: slug || '', team: team || '', stat: /\bpassing\b|\bthr(?:ew|ows?)\b/i.test(lb) ? 'ptd' : 'td', thr: 1, under: false };
  }
  if (/^G:(?!1st:)[^:]+$/.test(k)) {  // a soccer anytime scorer: "Harry Kane (BMU) to score"
    const m = /^(.+?)(?: \(([A-Za-z0-9]+)\))? to score$/i.exec(lb);
    if (m) return { sp, name: m[1], team: m[2] || '', stat: 'g', thr: 1, under: false };
  }
  return null;
}

// grade every pending player leg season.json can settle; legs are changed in place. Returns counts for the log line.
export function gradeFromSeason(legs, S, now = Date.now()) {
  const out = { graded: 0, void: 0, push: 0 };
  if (!S || !S.sports) return out;
  const names = new Map();  // sport -> Map(name key -> players)
  const byName = (sp, X) => {
    if (!names.has(sp)) { const m = new Map(), add = (k, p) => { if (!k) return; if (!m.has(k)) m.set(k, []); if (!m.get(k).includes(p)) m.get(k).push(p); };
      for (const p of X.players) if (p && typeof p.n === 'string' && Array.isArray(p.log)) { add('n:' + nk(p.n), p); add('s:' + tdSlug(p.n), p); }
      names.set(sp, m); }
    return names.get(sp);
  };
  for (const L of legs) {
    if (!L || L.res != null) continue;
    const I = legInfo(L); if (!I || !SPORTS.includes(I.sp)) continue;
    const st = Date.parse(L.start || ''); if (!Number.isFinite(st) || st > now - 4 * 3600e3) continue;
    const X = S.sports[I.sp]; if (!X || !Array.isArray(X.players) || !Array.isArray(X.fields)) continue;
    const F = (FIELD[I.sp] || {})[I.stat]; if (!F) continue;
    const ix = F.map(f => X.fields.indexOf(f)); if (ix.some(i => i < 0)) continue;
    const has = a => !!((X.teams && X.teams[a]) || (X.results && X.results[a]));
    const res = a => { if (!a || I.sp === 'soccer') return null; const f = (FIX[I.sp] || {})[a]; return f && has(f) ? f : has(a) ? a : null; };
    const T = res(I.team), H = res(L.home), A = res(L.away), both = !!(H && A);
    const side = I.team && I.team === L.home ? 1 : I.team && I.team === L.away ? 0 : null;  // his team at home (1) or away (0)
    const M = byName(I.sp, X), C = [...new Set([...(M.get('n:' + nk(I.name)) || []), ...(I.slug ? M.get('s:' + I.slug) || [] : [])])];
    if (!C.length) continue;  // not in the box scores by that name: a spelling difference stays pending
    const d = dayOf(st), near = [dayOf(st - 86400e3), dayOf(st + 86400e3)];
    // a log row on the game's day belongs to this game when it is his team's (a team plays once a day); without his team's
    // code, when the teams agree as far as the codes resolve; with no code resolved (soccer), the name must be the only one
    // in the sport and the home / away side must agree
    const pair = (p, opp) => [p.t, opp].sort().join() === [H, A].sort().join();
    const fits = (p, opp, home) => (T ? p.t === T : both ? pair(p, opp) : H || A ? [p.t, opp].includes(H || A) : C.length === 1 && (side == null || home === side));
    let R = [];
    for (const p of C) for (const r of p.log) if (Array.isArray(r) && r[0] === d && fits(p, r[1], r[2])) R.push({ p, r });
    // a kickoff that moved across midnight UTC: the day either side, only when both teams' codes pin the game
    if (!R.length && both) for (const p of C) for (const r of p.log) if (Array.isArray(r) && near.includes(r[0]) && pair(p, r[1]) && (!T || p.t === T)) R.push({ p, r });
    if (R.length > 1) continue;  // two players could be him: leave it
    if (R.length === 1) {
      const vals = ix.map(i => +R[0].r[3 + i]); if (vals.some(v => !Number.isFinite(v))) continue;
      const v = vals.reduce((a, b) => a + b, 0);
      L.res = settle(v, I.thr, I.under); L.actual = actualOf(v, I.stat);
      out.graded++; if (L.res === 'push') out.push++;
      continue;
    }
    // no line for him: he did not play, but only when it is surely him and his team's box score for this game is there
    const CT = C.filter(p => (T ? p.t === T : both ? p.t === H || p.t === A : C.length === 1));
    if (CT.length !== 1) continue;
    const p = CT[0], opp = both ? (p.t === H ? A : H) : null;
    const games = (days, ok) => ((X.results || {})[p.t] || []).filter(r => Array.isArray(r) && days.includes(r[0]) && ok(r));
    let game = games([d], r => (T ? true : opp ? r[1] === opp : side == null || r[2] === side));
    if (!game.length && both) game = games(near, r => r[1] === opp);
    if (game.length !== 1) continue;  // the game isn't in the box scores yet (or can't be told apart)
    const gd = game[0][0];
    if (!p.log.length || (p.log.length < (+p.gp || 0) && p.log[0][0] > gd)) continue;  // his log (NHL / soccer keep 15 games) doesn't reach back that far
    if (p.log.some(r => r[0] === gd)) continue;  // he has a line that day, just not one that fits: leave it
    if (!X.players.some(q => q !== p && q.t === p.t && Array.isArray(q.log) && q.log.some(r => r[0] === gd))) continue;  // his team's lines that day are missing
    L.res = 'void'; L.actual = DNP; out.void++;
  }
  return out;
}
