// Final scores from ESPN scoreboards (site.api.espn.com) for games that left the app's feed before they were graded,
// for example when a morning run was skipped. Used by tools/recs.mjs grade.
//
// Each side of the game is first resolved to ONE ESPN team: the strict best among every team on the league's boards for those
// dates, matching at least half of the feed name's distinctive words (generic words such as "FC", "Real" or "State" don't count)
// or the same abbreviation. The game is then the one event, kicking off within 3 hours, that holds both resolved teams. So when
// the game's own event is missing (a failed fetch, a moved game), nothing is graded rather than a look-alike game. A failed
// board fetch leaves the game ungraded. Anything weaker stays ungraded.
// Soccer games decided after extra time or on penalties stay ungraded: the app's soccer markets settle on 90 minutes, and
// ESPN's score then includes extra-time goals. Postponed, cancelled or unfinished games stay ungraded too.
//
// Exports: SOCCER (feed league -> ESPN slug), boardUrls(game), sideScore(feedTeam, espnTeam), matchEvent(game, events),
// finalOf(event, swap, sport), espnEvents(games, getJ, boards) (each game's event, used for box scores too), espnFinals(games, getJ, boards).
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
  'real', 'sporting', 'athletic', 'atletico', 'deportivo', 'olympique', 'stade', 'racing', 'inter', 'cfc', 'sco', 'osc', 'state', 'saint',
  'new', 'north', 'south', 'east', 'west', 'central', 'northern', 'southern', 'eastern', 'western', 'tech', 'university', 'college']);
const words = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\bst\.?(?=\s)/g, 'saint')
  .replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(w => w && !/^\d+$/.test(w));
// equal words, or one word a long prefix of the other (Hamburger / Hamburg), never a short or partial one (Bayer / Bayern,
// South / Southern, Jackson / Jacksonville)
const same = (a, b) => { if (a === b) return true; const [x, y] = a.length <= b.length ? [a, b] : [b, a];
  return x.length >= 6 && y.startsWith(x) && x.length >= 0.75 * y.length; };
const ab = x => String(x || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
// how well a feed team ({abbr, name}) matches an ESPN team: each shared distinctive word 1, a pair with a generic word 0.25, an
// equal abbreviation 0.5 (codes collide across clubs: MUN is Manchester United in the feed and Bayern at ESPN). `strong`: the
// same abbreviation, or at least half of the feed name's distinctive words matched including one of ESPN's location (school /
// city) words, so a shared nickname alone never carries it (Duke Blue Devils is not Central Connecticut Blue Devils). A
// location word may sit inside a longer one (Albany / UAlbany).
export function sideScore(f, e) {
  const fw = [...new Set(words(f.name))], ew = new Set([e.displayName, e.shortDisplayName, e.location, e.name].flatMap(words));
  const loc = words(e.location).filter(w => !GENERIC.has(w));
  const distinct = fw.filter(w => !GENERIC.has(w)).length;
  let s = 0, dm = 0; const abbr = !!ab(f.abbr) && ab(f.abbr) === ab(e.abbreviation);
  if (abbr) s += 0.5;
  const used = new Set();
  for (const w of fw) { const hit = [...ew].find(x => !used.has(x) && same(w, x)); if (!hit) continue; used.add(hit);
    if (GENERIC.has(w) || GENERIC.has(hit)) s += 0.25; else { s += 1; dm++; } }
  const locHit = !loc.length || fw.some(w => !GENERIC.has(w) && loc.some(x => same(w, x) || (w.length >= 5 && x.length > w.length && x.includes(w))));
  return { s, strong: abbr || (dm >= 1 && dm * 2 >= distinct && locHit) };
}
const team = c => c.team || {};
const tkey = t => t.id ? 'id:' + t.id : ab(t.abbreviation) + '|' + String(t.displayName || '').toLowerCase();
// the one ESPN team on the boards that feed team f is: the strict best, and a strong match; else null
function resolve(f, teams) {
  const sc = teams.map(t => ({ t, r: sideScore(f, t) })).filter(x => x.r.strong).sort((a, b) => b.r.s - a.r.s);
  if (!sc.length) return null;
  const best = sc[0].r.s, second = teams.map(t => tkey(t) === tkey(sc[0].t) ? -1 : sideScore(f, t).s).reduce((m, v) => Math.max(m, v), -1);
  return second >= best ? null : tkey(sc[0].t);
}
// the ESPN event for feed game g ({sport, comp, start, home:{abbr,name}, away:{abbr,name}}) among a league's events, and whether
// its home side is the feed's away side (neutral grounds), or null
export function matchEvent(g, events) {
  const t = Date.parse(g.start), evs = [], teams = new Map();
  for (const ev of events || []) {
    const c = ev.competitions && ev.competitions[0]; if (!c || !c.competitors || c.competitors.length !== 2) continue;
    const H = c.competitors.find(x => x.homeAway === 'home'), A = c.competitors.find(x => x.homeAway === 'away'); if (!H || !A) continue;
    for (const x of [H, A]) teams.set(tkey(team(x)), team(x));
    if (Math.abs(Date.parse(ev.date || c.date) - t) <= 3 * 3600e3) evs.push({ ev, h: tkey(team(H)), a: tkey(team(A)) });
  }
  const all = [...teams.values()], h = resolve(g.home, all), a = resolve(g.away, all);
  if (!h || !a || h === a) return null;
  const hits = evs.filter(e => (e.h === h && e.a === a) || (e.h === a && e.a === h));
  if (hits.length !== 1) return null;
  return { ev: hits[0].ev, swap: hits[0].h === a };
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
// the ESPN event of each game: {gid: {ev, swap}}; getJ(url) returns parsed JSON or null. Boards are fetched once each (pass the
// same `boards` Map to later calls to share them).
export async function espnEvents(games, getJ, boards = new Map()) {
  const out = {};
  for (const g of games) {
    const evs = [], urls = boardUrls(g); let failed = !urls.length;
    for (const u of urls) { if (!boards.has(u)) boards.set(u, await getJ(u)); const b = boards.get(u); if (b && Array.isArray(b.events)) evs.push(...b.events); else failed = true; }
    if (failed) continue;  // a board that couldn't be fetched may hold the game's own event: leave it ungraded
    const seen = new Set(), uniq = evs.filter(e => !seen.has(e.id) && seen.add(e.id));
    const m = matchEvent(g, uniq); if (m) out[g.id] = m;
  }
  return out;
}
// finals for many games at once: {gid: {h, a, note, espnId}}
export async function espnFinals(games, getJ, boards = new Map()) {
  const evs = await espnEvents(games, getJ, boards), out = {};
  for (const g of games) { const m = evs[g.id]; if (!m) continue; const f = finalOf(m.ev, m.swap, g.sport); if (f) out[g.id] = { ...f, espnId: m.ev.id }; }
  return out;
}
