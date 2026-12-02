// Final scores from ESPN scoreboards (site.api.espn.com) for games that left the app's feed before they were graded,
// for example when a morning run was skipped. Used by tools/recs.mjs grade.
//
// A game is matched by league, kickoff (within 3 hours) and BOTH team names (or abbreviations). The best match must beat
// the next one, and each side must match on more than a generic word such as "FC" or "Real". Anything weaker stays ungraded.
// Soccer games decided after extra time or on penalties stay ungraded: the app's soccer markets settle on 90 minutes, and
// ESPN's score then includes extra-time goals. Postponed, cancelled or unfinished games stay ungraded too.
//
// Exports: SOCCER (feed league -> ESPN slug), boardUrls(game), sideScore(feedTeam, espnTeam), matchEvent(game, events),
// finalOf(event, swap, sport), espnFinals(games, getJ).
const API = 'https://site.api.espn.com/apis/site/v2/sports/';
export const SOCCER = {
  'Premier League': 'eng.1', Championship: 'eng.2', 'La Liga': 'esp.1', 'Serie A': 'ita.1', Bundesliga: 'ger.1', 'Ligue 1': 'fra.1',
  Eredivisie: 'ned.1', 'Primeira Liga': 'por.1', 'Scottish Premiership': 'sco.1', MLS: 'usa.1', 'Liga MX': 'mex.1',
  'Champions League': 'uefa.champions', 'Europa League': 'uefa.europa', 'Conference League': 'uefa.europa.conf',
};
const US = { nba: ['basketball/nba', ''], nhl: ['hockey/nhl', ''], nfl: ['football/nfl', ''],
  ncaaf: ['football/college-football', '&groups=80&limit=500', '&groups=81&limit=500'] };  // FBS (80) and FCS (81)

// ESPN's dates= is the US Eastern date; the UTC date is asked too when it differs (cheap, and covers either convention)
const ymd = ms => new Date(ms).toISOString().slice(0, 10).replace(/-/g, '');
export function boardUrls(g) {
  const t = Date.parse(g.start); if (!Number.isFinite(t)) return [];
  const days = [...new Set([ymd(t - 5 * 3600e3), ymd(t)])];
  let base, extras;
  if (g.sport === 'soccer') { const sl = SOCCER[g.comp]; if (!sl) return []; base = `soccer/${sl}`; extras = ['']; }
  else if (US[g.sport]) { [base, ...extras] = US[g.sport]; }
  else return [];
  return days.flatMap(d => extras.map(x => `${API}${base}/scoreboard?dates=${d}${x}`));
}

const GENERIC = new Set(['fc', 'cf', 'sc', 'ac', 'afc', 'cd', 'ud', 'sd', 'rc', 'rcd', 'ss', 'ssc', 'as', 'us', 'sv', 'fsv', 'vfb', 'vfl', 'tsg',
  'bv', 'fk', 'sk', 'if', 'bk', 'club', 'de', 'del', 'la', 'le', 'les', 'el', 'the', 'and', 'of', 'at', 'university', 'calcio', 'city', 'united',
  'real', 'sporting', 'athletic', 'atletico', 'deportivo', 'olympique', 'stade', 'racing', 'inter', 'cfc', 'sco', 'osc', 'state', 'saint']);
const words = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\bst\.?(?=\s)/g, 'saint')
  .replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(w => w && !/^\d+$/.test(w));
const same = (a, b) => a === b || (a.length >= 5 && b.length >= 5 && (a.startsWith(b) || b.startsWith(a)));
// how well a feed team ({abbr, name}) matches an ESPN team: an equal abbreviation 2, each shared distinctive word 1, a shared
// generic word 0.25. `strong` says whether anything beyond generic words matched.
export function sideScore(f, e) {
  const fw = words(f.name), ew = new Set([e.displayName, e.shortDisplayName, e.location, e.name].flatMap(words));
  let s = 0, strong = false;
  const ab = x => String(x || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (ab(f.abbr) && ab(f.abbr) === ab(e.abbreviation)) { s += 2; strong = true; }
  const used = new Set();
  for (const w of new Set(fw)) { const hit = [...ew].find(x => !used.has(x) && same(w, x)); if (!hit) continue; used.add(hit);
    if (GENERIC.has(w) && GENERIC.has(hit)) s += 0.25; else { s += 1; strong = true; } }
  return { s, strong };
}
const team = c => c.team || {};
// the ESPN event for feed game g ({sport, comp, start, home:{abbr,name}, away:{abbr,name}}), and whether its home side is the
// feed's away side (neutral grounds), or null
export function matchEvent(g, events) {
  const t = Date.parse(g.start), cands = [];
  for (const ev of events || []) {
    const c = ev.competitions && ev.competitions[0]; if (!c || !c.competitors || c.competitors.length !== 2) continue;
    if (!(Math.abs(Date.parse(ev.date || c.date) - t) <= 3 * 3600e3)) continue;
    const H = c.competitors.find(x => x.homeAway === 'home'), A = c.competitors.find(x => x.homeAway === 'away'); if (!H || !A) continue;
    for (const swap of [false, true]) {
      const a = sideScore(g.home, team(swap ? A : H)), b = sideScore(g.away, team(swap ? H : A));
      if (a.strong && b.strong) cands.push({ ev, swap, s: a.s + b.s });
    }
  }
  cands.sort((x, y) => y.s - x.s);
  if (!cands.length || (cands[1] && cands[1].s >= cands[0].s)) return null;
  return { ev: cands[0].ev, swap: cands[0].swap };
}
const NOT_PLAYED = /POSTPONED|CANCEL|ABANDON|SUSPEND|FORFEIT|DELAY/;
// {h, a, note} in the feed's orientation, or null when the game isn't a usable final
export function finalOf(ev, swap, sport) {
  const c = ev.competitions[0], st = (c.status && c.status.type) || (ev.status && ev.status.type) || {};
  if (!st.completed || NOT_PLAYED.test(st.name || '')) return null;
  if (sport === 'soccer' && (/AET|PEN/.test(st.name || '') || /AET|Pen/i.test(st.detail || st.shortDetail || ''))) return null;
  const H = c.competitors.find(x => x.homeAway === 'home'), A = c.competitors.find(x => x.homeAway === 'away');
  const hs = parseInt(H.score && H.score.value != null ? H.score.value : H.score, 10), as = parseInt(A.score && A.score.value != null ? A.score.value : A.score, 10);
  if (!Number.isFinite(hs) || !Number.isFinite(as)) return null;
  return swap ? { h: as, a: hs, note: st.detail || '' } : { h: hs, a: as, note: st.detail || '' };
}
// finals for many games at once: {gid: {h, a, note, espnId}}; getJ(url) returns parsed JSON or null. Boards are fetched once each.
export async function espnFinals(games, getJ) {
  const boards = new Map(), out = {};
  for (const g of games) {
    const evs = [];
    for (const u of boardUrls(g)) { if (!boards.has(u)) boards.set(u, await getJ(u)); const b = boards.get(u); if (b && b.events) evs.push(...b.events); }
    const seen = new Set(), uniq = evs.filter(e => !seen.has(e.id) && seen.add(e.id));
    const m = matchEvent(g, uniq); if (!m) continue;
    const f = finalOf(m.ev, m.swap, g.sport); if (f) out[g.id] = { ...f, espnId: m.ev.id };
  }
  return out;
}
