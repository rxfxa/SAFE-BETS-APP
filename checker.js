// Parlay Checker ('checker', betting section; spec docs/checker.md). Owner, 2026-12-08: "can you also run the same checker of
// your parlays and other peoples and suggests parlays for next day like NBA games etc." ... "i didnt mean it for fantasy i meant
// for the betting section". Owner's choice on prices: "Wait for the feed fix": next-day parlays and our chances cover ONLY games
// in the game feed (data.json), never backup prices from ESPN or Polymarket. Two views:
//  - Next day: the next Los Angeles day's parlays of the same kinds as My Parlay Picks (SB.engine.buildPicks, cards 'nd-<kind>'
//    with swaps, 500,000 runs, builder, My Parlays), unless My Parlay Picks are already for that day (then a link instead); the
//    followed bettors' open picks on that day's feed games with our chance next to the price they paid; a copy parlay of the
//    sides they hold (2+ of them, else the 3 largest stakes by different bettors), priced by our model, holders named.
//    When the feed has no games that day it says so (from DATA.updated) and lists their picks with "no model price".
//  - Ours vs theirs: before the games (our open parlays, their open picks and Polymarket parlays, each leg on our model when its
//    game is in the feed, the gap to their price and a flag 3+ points under it), after the games (graded, newest first, the leg
//    that broke each) and the track record side by side (ours by kind: won / graded and legs hit vs expected; theirs per bettor:
//    won / settled, profit per $1 at their prices, combos), with small samples labelled.
// fantasy2.json (the followed bettors, tools/fantasy2.py) loads only when the tab opens (SB.json); a failed load is said with a
// retry while the next-day parlays still show. Every string from it is escaped (usernames and market titles are untrusted) and
// links go only to https://polymarket.com.
// window.__checker = { day, skipped, cards(), load() } is read by tools/recs.mjs (snapshot saves the 'nd-*' cards as tab
// 'nextday' under that day) and by tests/checker.test.mjs.
(function () {
  'use strict';
  const SB = window.SB;
  if (!SB || !(SB.version >= 2) || typeof SB.registerTab !== 'function' || !SB.ui || !SB.engine) { console.warn('checker.js: window.SB v2 API (with SB.ui and SB.engine) not found'); return; }
  const U = SB.ui, E = SB.engine, esc = U.esc, KEY = 'checker', FILE = 'fantasy2.json', TZ = 'America/Los_Angeles';
  const FLAG = 0.03, SMALL = 20, PAGE = 20, WINDOW_DAYS = 30;
  const num = x => typeof x === 'number' && isFinite(x);
  const arr = x => (Array.isArray(x) ? x : []);
  const VIEWS = [{ k: 'next', label: 'Next day' }, { k: 'check', label: 'Ours vs theirs' }];
  const LEAGUE = { nba: 'NBA', nfl: 'NFL', ncaaf: 'College FB', cfb: 'College FB', nhl: 'NHL', soccer: 'Soccer', ufc: 'UFC' };
  // the kinds of our saved parlays (recs.json tab), as Past Slips names them
  const KIND = { picks: 'My Parlay Picks', parlays: 'Best Parlays', upsets: 'Upset Parlays', pattern: 'Weekend Patterns', fantasy: 'Fantasy Parlay', fantasy2: 'Fantasy 2.0', nextday: 'Next day parlays', props: 'NBA Props', soccer: 'Soccer Parlays' };
  // a saved parlay's kind. tools/recs.mjs saves every card on Trending as tab 'picks', so that tab goes by id (as index.html's
  // REC_TYPE does): 'mp-*' are My Parlay Picks, 'trend-mixed' is Trending's parlay of the day, a replacement ('mprep-*') isn't
  // a pick of its own (null: left out); 'nd-*' are the next-day parlays whatever the tab
  function kindOf(P) {
    const id = String((P && P.id) || ''), tab = P && P.tab;
    if (tab === 'nextday' || /^nd-/.test(id)) return KIND.nextday;
    if (tab === 'picks') return /^mp-/.test(id) ? KIND.picks : /^mprep-/.test(id) ? null : id === 'trend-mixed' ? 'Trending parlay of the day' : 'Other';
    return KIND[tab] || 'Other';
  }
  // the 'Expected' column sums each leg's saved chance; Upset Parlays save Polymarket's midpoint (tools/recs.mjs: p = mid) and
  // Fantasy 2.0 its box-score estimate, so those rows say whose number it is
  const EXP_SRC = { upsets: 'Polymarket prices, not our model', fantasy2: 'box-score estimate' };
  // the next-day cards, in the order and groups of My Parlay Picks
  const GROUPS = [['Exact score parlays', 'soccer correct scores', ['exact1', 'exact2', 'exact3']], ['Same game parlay', '5 legs, priced together', ['sgp5']],
    ['Every sport, every league', '10 legs', ['mixed10']], ['NBA player props', 'player legs only', ['nba15', 'nba15up']], ['Underdog parlays', 'moneylines only', ['dog3', 'dog5']]];
  const EMPTY_WHY = { exact: 'no soccer game priced that day', sgp5: 'no game with 5 legs that fit together', mixed10: 'not enough legs across the leagues', nba: 'no NBA game with player data that day', dog: 'not enough underdogs priced 25-46%' };
  const STAKE_RANK = { '$50k+': 4, '$10k-50k': 3, '$1k-10k': 2, 'under $1k': 1 };
  const LS = { get: (k, d) => { try { return SB.store.get(k, d); } catch (e) { return d; } }, set: (k, v) => { try { SB.store.set(k, v); } catch (e) { /* private mode */ } } };
  const st = { view: 'next', shown: PAGE };
  { const v = LS.get('ck.view', 'next'); if (VIEWS.some(x => x.k === v)) st.view = v; }

  // ---------- formatting ----------
  const pct = p => (!num(p) ? '—' : p > 0 && p < 0.01 ? '<1%' : p > 0.99 && p < 1 ? '>99%' : Math.round(p * 100) + '%');
  const cents = x => (num(x) ? Math.round(x * 100) + '¢' : '—');
  const pts = d => (num(d) ? `${d >= 0 ? '+' : '−'}${Math.abs(Math.round(d * 100))} pts` : '');
  const fair = p => U.fair(p);
  const dayName = d => { try { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' }); } catch (e) { return String(d || ''); } };
  const shortDay = d => { try { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }); } catch (e) { return String(d || ''); } };
  const whenFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short', hour: 'numeric', minute: '2-digit' });
  const whenOf = ms => (num(ms) ? whenFmt.format(new Date(ms)) + ' PT' : '');
  // the feed's last update in words ("Sunday, Nov 22, 12:58 AM PT (27 hours ago)")
  function sinceWords(iso) {
    const t = Date.parse(iso || ''); if (!isFinite(t)) return 'a time the feed doesn\'t say';
    const s = new Date(t).toLocaleString('en-US', { timeZone: TZ, weekday: 'long', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' PT';
    const h = (Date.now() - t) / 3600e3, n = h < 36 ? Math.round(h) : Math.round(h / 24);
    return `${s} (${h < 1 ? 'under an hour ago' : h < 36 ? `${n} hour${n === 1 ? '' : 's'} ago` : `${n} days ago`})`;
  }
  const bucket = s => (typeof s === 'string' ? s : !num(s) ? '' : s < 1e3 ? 'under $1k' : s < 1e4 ? '$1k-10k' : s < 5e4 ? '$10k-50k' : '$50k+');
  const stakeRank = s => STAKE_RANK[bucket(s)] || 0;
  // links: https only, to polymarket.com; anything else is shown as text
  function safeUrl(u, kind) {
    try {
      const x = new URL(String(u || '')); if (x.protocol !== 'https:') return null;
      const h = x.hostname.toLowerCase(); if (!(h === 'polymarket.com' || h === 'www.polymarket.com')) return null;
      if (kind === 'profile' && !/^\/profile\/[A-Za-z0-9_.@-]+\/?$/.test(x.pathname)) return null;
      return x.href;
    } catch (e) { return null; }
  }
  const ext = (href, label, aria) => `<a class="ck-a" href="${esc(href)}" target="_blank" rel="noopener noreferrer" aria-label="${esc((aria || label) + ' (opens in a new tab)')}">${esc(label)} ↗</a>`;
  const today = () => E.dayOf(Date.now());
  const addDays = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 86400e3).toISOString().slice(0, 10);
  const nextDayOf = () => E.nextDay(today());
  const FROZEN_MS = 48 * 3600e3;   // a feed this old is broken, not late: next-day parlays wait for it
  const isDay = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);

  // ---------- fantasy2.json: the followed bettors ----------
  let F2 = null, ST = 'idle', AT = 0, WAIT = null, FAILAT = 0;
  const valid = d => !!d && typeof d === 'object' && !Array.isArray(d) && (Array.isArray(d.bettors) || (d.tracked && typeof d.tracked === 'object'));
  function load() {
    if (WAIT) return WAIT;
    const had = !!F2; ST = 'loading';
    const req = SB.json ? SB.json(FILE) : fetch(FILE, { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).catch(() => null);
    WAIT = Promise.resolve(req).catch(() => null).then(d => {
      WAIT = null;
      let changed = false;
      if (valid(d)) { if (!F2 || F2.updated !== d.updated || F2.day !== d.day) { F2 = d; changed = true; } ST = 'ok'; AT = Date.now(); }
      else if (had) ST = 'ok';  // a failed re-read keeps the last good copy
      else { ST = 'fail'; FAILAT = Date.now(); }  // said, with Try again; tried again on its own 30+ s later (sharpsState)
      if (SB.tab === KEY && (!had || changed)) { rerender(); if (!had) announce(ST === 'ok' ? 'The followed bettors\' picks have loaded.' : 'The followed bettors\' picks didn\'t load. Try again is on the page.'); }
      return F2;
    });
    return WAIT;
  }
  const bettors = () => arr(F2 && F2.bettors).filter(b => b && typeof b === 'object');
  const nameOf = b => String((b && b.name) || 'Unnamed');
  const profileOf = b => safeUrl(b && b.profile, 'profile') || (b && /^0x[0-9a-fA-F]{40}$/.test(String(b.wallet || '')) ? `https://polymarket.com/profile/${b.wallet}` : null);

  // ---------- our model's chance on one side of a game in the feed ----------
  // -> {st: 'ok' | 'nofeed' | 'noprice' | 'done', p?, key?, g?, why?}. 'ok' carries the engine key when the side is one of the
  // engine's own markets (moneyline, a ladder line, a player line): those can go in a parlay card.
  const gameOf = x => (x && x.gid && SB.gameById ? SB.gameById(String(x.gid)) || null : null);
  const mkHas = (g, k) => { try { return SB.marketsFor(g).some(m => m.key === k); } catch (e) { return false; } };
  const lower = s => String(s == null ? '' : s).toLowerCase().trim();
  function ladderSpread(g, side, L) {
    const H = side === 'home' ? 'H' : 'A';
    if (g.sport === 'soccer') return L === -1.5 ? H + '2' : L === 1.5 ? H + '+1.5' : L === -0.5 ? H : L === 0.5 ? (side === 'home' ? 'DC1X' : 'DCX2') : null;
    if (g.sport === 'nhl') return L === -1.5 ? H + '2' : null;
    if (L < 0) { const k = H + (-L); return mkHas(g, k) ? k : null; }
    return null;
  }
  // the share of the game's own model where every one of the legs fs lands (each f(margin, total) > 0 wins, 0 pushes, < 0
  // loses): margin sports from the 100,000 simulations, soccer / NHL from the exact score grid. A pushed leg comes off, as a
  // book refunds it: a run counts when no leg loses and one wins; a run where every leg pushes is left out
  function jointShare(g, fs) {
    const m = SB.fit(g); if (!m || !fs.length) return null;
    const one = (d, t) => { let win = false; for (const f of fs) { const v = f(d, t); if (!(v >= 0)) return -1; if (v > 0) win = true; } return win ? 1 : 0; };
    if (m.kind === 'margin') {
      const S = SB.simGame(g); if (!S) return null; let w = 0, push = 0;
      for (let i = 0; i < S.N; i++) { const v = one(S.mg[i], S.tt[i]); if (v > 0) w++; else if (v === 0) push++; }
      return S.N - push > 0 ? w / (S.N - push) : null;
    }
    const O = SB.outcomes(g); if (!O) return null; let w = 0, push = 0;
    for (let i = 0; i < O.n; i++) { const v = one(O.h[i] - O.a[i], O.h[i] + O.a[i]); if (v > 0) w += O.p[i]; else if (v === 0) push += O.p[i]; }
    return push > 0 ? (push < 1 ? w / (1 - push) : null) : w;
  }
  const shareOf = (g, f) => jointShare(g, [f]);
  // an engine market as a leg of jointShare: its own settle rule (index.html marketsFor f: (h, a) for soccer / NHL, (margin,
  // total) for the margin sports)
  function keyF(g, key) {
    let mk = null; try { mk = SB.marketsFor(g).find(m => m.key === key) || null; } catch (e) { mk = null; }
    if (!mk || typeof mk.f !== 'function') return null;
    return g.sport === 'soccer' || g.sport === 'nhl' ? (d, t) => (mk.f((t + d) / 2, (t - d) / 2) ? 1 : -1) : (d, t) => (mk.f(d, t) ? 1 : -1);
  }
  // the stat tools/fantasy2.py wrote -> the engine's (DATA.players stat): NBA points / rebounds / assists, NFL / college catches
  // and receiving, rushing and passing yards. Anything else (threes '3pm', touchdowns, steals ...) has no model price.
  const STAT = { pts: 'pts', points: 'pts', reb: 'reb', rebounds: 'reb', ast: 'ast', assists: 'ast', rec: 'rec', receptions: 'rec',
    recyds: 'recyd', recyd: 'recyd', rushyds: 'ryd', ryd: 'ryd', passyds: 'pyd', pyd: 'pyd' };
  // with no stat written, the question's own stat words right before "O/U" ("Ja Morant: Points O/U 24.5"; "3-Pointers Made O/U"
  // is not points)
  const TITLE_STAT = [[/:\s*points\s+o\/u\b/i, 'pts'], [/:\s*rebounds\s+o\/u\b/i, 'reb'], [/:\s*assists\s+o\/u\b/i, 'ast'], [/:\s*receptions\s+o\/u\b/i, 'rec'],
    [/:\s*receiving yards\s+o\/u\b/i, 'recyd'], [/:\s*rushing yards\s+o\/u\b/i, 'ryd'], [/:\s*passing yards\s+o\/u\b/i, 'pyd']];
  const statOf = x => (x.stat != null && x.stat !== '' ? STAT[lower(x.stat)] || null : (TITLE_STAT.find(([rx]) => rx.test(String(x.title || ''))) || [])[1] || null);
  function propPrice(x, g) {
    const side = lower(x.side), dirs = ['over', 'under', 'yes', 'no'];
    const name = x.player || (side && !dirs.includes(side) && !['home', 'away', 'draw'].includes(side) ? x.side : null);
    const stat = statOf(x);
    const L = +x.line, under = side === 'under' || side === 'no' || /^(under|no)$/i.test(String(x.outcome || ''));
    if (!name || !stat || !(L > 0)) return { st: 'noprice', g, why: 'a player line the model doesn\'t carry' };
    const k = E.nameKey(String(name)), pl = (SB.DATA.players || []).find(p => p && p.gid === g.id && p.stat === stat && p.status === 'active' && E.nameKey(p.name) === k);
    if (!pl || !E.playerById(pl.id)) return { st: 'noprice', g, why: 'a player line the model doesn\'t carry' };
    const key = under ? `U:${pl.id}:${L}` : `P:${pl.id}:${Math.floor(L) + 1}`;
    const p = SB.p1(g, key);
    return p > 0 && p < 1 ? { st: 'ok', g, key, p } : { st: 'noprice', g, why: 'a player line the model doesn\'t carry' };
  }
  // -> as model(), with st 'live' (and the pre-game chance) once the game has started: the model's number is from before the
  // game, so it is shown as that and never compared with their price
  function priceOf(x) {
    if (!x || typeof x !== 'object') return { st: 'nofeed' };
    const g = gameOf(x);
    if (!g) return { st: 'nofeed' };
    if (SB.isFinal(g) || SB.isVoid(g)) return { st: 'done', g };
    const r = model(x, g);
    return r.st === 'ok' && SB.started(g) ? { ...r, st: 'live' } : r;
  }
  function model(x, g) {
    const mk = lower(x.market), side = lower(x.side), L = x.line == null || x.line === '' ? NaN : +x.line;
    if (mk === 'prop') return propPrice(x, g);
    const m = SB.fit(g);
    if (!m) return { st: 'noprice', g, why: 'in the feed without prices yet' };
    // a total needs the game's own total line: without one the model has only a league average, which is no price to compare
    if (mk === 'total' && ((m.kind === 'margin' && m.genTotal) || (g.sport === 'nhl' && !(g.total > 0)))) return { st: 'noprice', g, why: 'no game total in the feed, only a league average' };
    // the engine key tools/fantasy2.py worked out for the pick (index.html marketsFor), while the game still offers it: a
    // moneyline, a double chance ("No" on a soccer win or draw), a ladder spread or total
    if (typeof x.key === 'string' && x.key && mkHas(g, x.key)) return { st: 'ok', g, key: x.key, p: SB.p1(g, x.key) };
    if (mk === 'ml') {
      const k = side === 'home' ? 'H' : side === 'away' ? 'A' : side === 'draw' ? 'D' : null;
      if (!k || !mkHas(g, k)) return { st: 'noprice', g, why: 'a market the model doesn\'t price' };
      return { st: 'ok', g, key: k, p: SB.p1(g, k) };
    }
    if (mk === 'spread' && (side === 'home' || side === 'away') && isFinite(L)) {
      const k = ladderSpread(g, side, L);
      if (k && mkHas(g, k)) return { st: 'ok', g, key: k, p: SB.p1(g, k) };
      const s = side === 'home' ? 1 : -1, f = d => s * d + L, p = shareOf(g, f);
      return num(p) ? { st: 'ok', g, p, f } : { st: 'noprice', g, why: 'a market the model doesn\'t price' };
    }
    if (mk === 'total' && (side === 'over' || side === 'under') && isFinite(L)) {
      const k = (side === 'over' ? 'O' : 'U') + L;
      if (mkHas(g, k)) return { st: 'ok', g, key: k, p: SB.p1(g, k) };
      const f = (d, t) => (side === 'over' ? t - L : L - t), p = shareOf(g, f);
      return num(p) ? { st: 'ok', g, p, f } : { st: 'noprice', g, why: 'a market the model doesn\'t price' };
    }
    return { st: 'noprice', g, why: 'a market the model doesn\'t price' };
  }
  // their price against ours: the gap in points (ours minus theirs) and the flag when ours is 3+ points under it
  const gapOf = (p, avg) => (num(p) && num(avg) && avg > 0 && avg < 1 ? p - avg : null);
  const flagOf = (p, avg) => { const d = gapOf(p, avg); return d != null && -d >= FLAG - 1e-9; };
  // a Polymarket parlay on our model, game by game. A game whose legs all have an engine key joins SB.parlayProb with the others
  // (priced together); a game with a leg off the engine's ladder is priced as one share of its own model (the 100,000 runs or
  // the score grid) with every game-market leg on it, so a cover that implies the win isn't counted twice; a player leg on such a
  // game can't join that share, so it is priced on its own and the chance says those legs are treated as unlinked. A leg on a
  // game that has started counts at its pre-game chance (`live`: then the joint is a pre-game chance, never set against their price).
  function comboPrice(c) {
    // a leg Polymarket has already settled (res won / lost / void) counts as over, whatever the feed says yet
    const settled = l => l.res === true || l.res === false || l.res === 'void';
    const legs = arr(c && c.legs).filter(l => l && typeof l === 'object').map(l => ({ l, r: settled(l) ? { st: 'done', g: gameOf(l) } : priceOf(l) }));
    const ok = legs.filter(x => x.r.st === 'ok' || x.r.st === 'live'), byG = new Map();
    for (const x of ok) { const id = x.r.g.id; if (!byG.has(id)) byG.set(id, []); byG.get(id).push(x); }
    let p = ok.length ? 1 : null, unlinked = false;
    const keyed = [];
    for (const [id, xs] of byG) {
      if (xs.every(x => x.r.key)) { keyed.push(...xs.map(x => ({ gid: id, key: x.r.key }))); continue; }
      const g = xs[0].r.g, inShare = [], fs = [];
      for (const x of xs) { const f = x.r.key ? (E.isP(x.r.key) ? null : keyF(g, x.r.key)) : x.r.f; if (f) { fs.push(f); inShare.push(x); } }
      const s = inShare.length ? jointShare(g, fs) : null;
      const rest = xs.filter(x => !inShare.includes(x) || !num(s));
      if (num(s)) p *= s;
      if (rest.length && inShare.length) unlinked = true;
      for (const x of rest) { if (x.r.key) keyed.push({ gid: id, key: x.r.key }); else p *= x.r.p; }
    }
    if (keyed.length) p *= SB.parlayProb(keyed).p;
    const live = ok.filter(x => x.r.st === 'live').length, done = legs.filter(x => x.r.st === 'done').length;
    return { legs, n: legs.length, k: ok.length, feed: legs.filter(x => x.r.g).length, p, all: !!legs.length && ok.length === legs.length, live, done, unlinked,
      lost: legs.some(x => x.l.res === false || (x.r.st === 'done' && x.r.g && SB.isFinal(x.r.g) && x.l.key && x.r.g.score && SB.evalMarket(x.r.g, x.l.key, x.r.g.score.home, x.r.g.score.away) === false)) };
  }
  // the Los Angeles day of a pick: its feed game, else its start, else the slug's game date (the local date of the game, as
  // tools/fantasy2.py's pick_day), else the day its market ends (Polymarket's end date: the next UTC day for a US evening game)
  function pickDay(x) {
    const g = gameOf(x); if (g) return { d: E.dayOf(Date.parse(g.start)), sure: true };
    const t = Date.parse(x && x.start || ''); if (isFinite(t)) return { d: E.dayOf(t), sure: true };
    if (isDay(x && x.date)) return { d: x.date, sure: true };
    return { d: isDay(x && x.end) ? x.end : null, sure: false };
  }
  const pickStart = x => { const g = gameOf(x); const t = g ? Date.parse(g.start) : Date.parse(x && x.start || ''); return isFinite(t) ? t : NaN; };

  // ---------- next day: the same kinds as My Parlay Picks, for the next Los Angeles day ----------
  let ND = null;  // {data, day, skipped, games, B, cards: [{id, kind, title, sub, legs, p, need}], empty: [kind ids]}
  function mpDay() { try { const M = E.myPicks(); return M && M.day ? M : null; } catch (e) { return null; } }
  function nextDay() {
    const day = nextDayOf();
    if (ND && ND.data === SB.DATA && ND.day === day) return ND;
    const M = mpDay(), games = E.dayGames(day);
    // the owner's choice (2026-12-08, the feed frozen since Dec 3): "Wait for the feed fix". A feed that hasn't updated for 2 days
    // is broken, not just late, so no next-day parlays are built on its old prices until it updates (nothing saved for grading either)
    const upd = Date.parse((SB.DATA && SB.DATA.updated) || '');
    ND = { data: SB.DATA, day, skipped: !!M && M.day === day, games: games.length, frozen: isFinite(upd) && Date.now() - upd > FROZEN_MS, B: null, cards: [], empty: [] };
    if (ND.skipped || ND.frozen || !games.length) return ND;
    let B = null; try { B = E.buildPicks(day); } catch (e) { console.error(e); }
    ND.B = B;
    for (const P of arr(B && B.parlays)) {
      const legs = arr(P.legs).filter(L => L && L.gid && SB.gameById(L.gid));
      // a short card's title says the legs it has ("2-leg mix", not "10-leg mix"): tools/recs.mjs saves it as titled
      const n = legs.length, title = String(P.title || P.id), short = P.need && n < P.need;
      if (n >= 2) ND.cards.push({ id: 'nd-' + P.id, kind: P.id, title: short ? title.replace(/\b\d+-leg\b/, `${n}-leg`).replace(/· \d+ legs\b/, `· ${n} legs`) : title, sub: String(P.sub || ''), legs, p: P.p > 0 ? P.p : SB.parlayProb(legs).p, need: P.need || 0 });
      else ND.empty.push(P.id);
    }
    return ND;
  }
  const emptyWhy = k => EMPTY_WHY[k] || EMPTY_WHY[/^exact/.test(k) ? 'exact' : /^nba/.test(k) ? 'nba' : /^dog/.test(k) ? 'dog' : k] || 'not enough legs';
  const kindName = k => (/^exact/.test(k) ? 'exact score parlays' : k === 'sgp5' ? 'same game parlay' : k === 'mixed10' ? '10-leg mix' : /^nba/.test(k) ? 'NBA player props' : /^dog/.test(k) ? 'underdog parlays' : k);
  // the legs a card drew (after swaps), as SB.ticketCard left them
  function drawn(c) {
    const T = E.card ? E.card(c.id) : null, legs = T && Array.isArray(T.legs) && T.legs.length ? T.legs : c.legs;
    return { legs: legs.map(L => ({ gid: L.gid, key: L.key, label: String(L.label || ''), p: +(+L.p || 0).toFixed(4), sport: L.sport || (SB.gameById(L.gid) || {}).sport })), p: T && num(T.p) ? T.p : c.p };
  }
  function ndCardHTML(c) {
    const short = c.need && c.legs.length < c.need ? ` Only ${c.legs.length} legs qualified (${c.need} wanted).` : '';
    return SB.ticketCard(c.id, esc(c.title), { legs: c.legs, p: c.p, n: c.legs.length }, esc(c.sub + short));
  }

  // ---------- the sharps: their open picks, priced ----------
  // every open single as {b (bettor), i, x (the pick), r (our price), day}
  function openPicks() {
    const out = [];
    for (const b of bettors()) arr(b.open).forEach((x, i) => { if (x && typeof x === 'object') out.push({ b, i, x, r: priceOf(x), day: pickDay(x) }); });
    return out;
  }
  // the copy parlay: sides held by 2+ followed bettors on the day's feed games (one side a game); with fewer than 2 such sides,
  // the 3 largest stakes by different bettors. Only sides that are one of the engine's own legs (a card can price them).
  function copyParlay(day) {
    const grp = new Map();
    for (const o of openPicks()) {
      if (o.r.st !== 'ok' || !o.r.key || o.day.d !== day || !SB.openG(o.r.g)) continue;
      const k = o.r.g.id + '|' + o.r.key;
      if (!grp.has(k)) grp.set(k, { gid: o.r.g.id, key: o.r.key, p: o.r.p, holders: [] });
      const G = grp.get(k); if (!G.holders.some(h => h.b === o.b)) G.holders.push({ b: o.b, x: o.x });
    }
    const sides = [...grp.values()].map(s => ({ ...s, top: Math.max(0, ...s.holders.map(h => stakeRank(h.x.stake))) }));
    const byGame = (list, pick) => { const out = [], used = new Set(), usedB = new Set(); for (const s of list) { if (used.has(s.gid)) continue; if (pick && s.holders.every(h => usedB.has(h.b))) continue; out.push(s); used.add(s.gid); if (pick) usedB.add((s.holders.find(h => !usedB.has(h.b)) || s.holders[0]).b); if (pick && out.length >= 3) break; } return out; };
    let legs = byGame(sides.filter(s => s.holders.length >= 2).sort((a, b) => b.holders.length - a.holders.length || b.top - a.top || b.p - a.p), false), mode = 'consensus';
    if (legs.length < 2) { legs = byGame(sides.slice().sort((a, b) => b.top - a.top || b.holders.length - a.holders.length || b.p - a.p), true); mode = 'stakes'; }
    if (legs.length < 2) return null;
    const L = legs.map(s => { const g = SB.gameById(s.gid); return { gid: s.gid, key: s.key, label: SB.legLabel({ gid: s.gid, key: s.key, label: s.key }), p: +s.p.toFixed(4), sport: g.sport, holders: s.holders }; });
    return { mode, legs: L, p: SB.parlayProb(L).p };
  }
  function holdersHTML(hs) {
    return hs.map(h => { const u = profileOf(h.b); return u ? ext(u, nameOf(h.b), `${nameOf(h.b)}'s Polymarket profile`) : `<b>${esc(nameOf(h.b))}</b>`; }).join(', ');
  }
  // one of their picks with our price next to theirs
  function pickHTML(o, attr) {
    const x = o.x, r = o.r, u = safeUrl(x.url, 'pm'), lg = LEAGUE[lower(x.league)] || String(x.league || '').toUpperCase(), t = pickStart(x);
    const d = r.st === 'ok' ? gapOf(r.p, +x.avg) : null, fl = r.st === 'ok' && flagOf(r.p, +x.avg);
    const ours = r.st === 'ok' ? `<span>Our chance <b>${pct(r.p)}</b> (${esc(fair(r.p))})</span>${d != null ? `<span class="ck-gap ${d >= 0 ? 'good' : 'bad'}">${esc(pts(d))} vs their price</span>` : ''}${fl ? '<span class="ui-badge bad">We rate this below what they paid</span>' : ''}`
      : r.st === 'live' ? `<span><span class="ui-badge mid">Started</span> our pre-game chance <b>${pct(r.p)}</b> <span class="ck-nm">(from before the game, so not set against their price)</span></span>`
      : r.st === 'nofeed' ? '<span class="ck-nm">not in the feed: no model price</span>' : r.st === 'done' ? '<span class="ck-nm">game over: in the results once graded</span>' : `<span class="ck-nm">${esc(r.why || 'no model price')}: no model price</span>`;
    return `<li class="ck-pk" ${attr} data-ck-st="${r.st}" data-ck-p="${r.st === 'ok' || r.st === 'live' ? r.p.toFixed(6) : ''}" data-ck-flag="${fl ? 1 : 0}">
      <div class="ck-pkt"><b>${esc(x.outcome)}</b> <span>${esc(x.title)}</span></div>
      <div class="ck-pkm">${esc([lg, isFinite(t) ? whenOf(t) : (o.day.d ? shortDay(o.day.d) : ''), `paid ${cents(+x.avg)}`, bucket(x.stake)].filter(Boolean).join(' · '))}</div>
      <div class="ck-pkv">${ours}</div>
      ${u || (r.g && SB.openG(r.g)) ? `<div class="ui-row">${u ? ext(u, 'On Polymarket', `${x.title}: ${x.outcome} on Polymarket`) : ''}${r.g && SB.openG(r.g) ? `<button type="button" class="ui-link" data-open="${esc(r.g.id)}">Open game</button>` : ''}</div>` : ''}</li>`;
  }
  function comboHTML(b, c, j) {
    // a gap and a flag only when every leg is priced before its game: a started leg's chance is from before the game
    const C = comboPrice(c), u = safeUrl(c.url, 'pm'), avg = +c.avg, cmp = C.all && !C.live, d = cmp ? gapOf(C.p, avg) : null, fl = cmp && flagOf(C.p, avg);
    const legTxt = (l, r) => (r.st === 'ok' ? pct(r.p) : r.st === 'live' ? `started · ${pct(r.p)} pre-game` : r.st === 'nofeed' ? 'not in the feed' : r.st === 'done' ? (l.res === true ? '✓ game over, hit' : l.res === false ? '✗ game over, missed' : 'game over') : 'no model price');
    const legRows = C.legs.map(({ l, r }) => `<li data-ck-cleg data-ck-st="${r.st}" data-ck-p="${r.st === 'ok' || r.st === 'live' ? r.p.toFixed(6) : ''}"><span>${esc(l.outcome)} <small>${esc(l.title)}</small></span><b>${esc(legTxt(l, r))}</b></li>`).join('');
    const joint = C.lost ? `<span class="ui-badge bad">Lost</span> <span class="ck-nm">a leg missed: in the results once graded</span>` : C.k === 0 ? `<span class="ck-nm">${C.done && C.done === C.n ? 'its games are over: in the results once graded' : C.done ? `${C.done} of its games ${C.done === 1 ? 'is' : 'are'} over and no other leg has a model price` : C.feed ? 'no leg has a model price yet: no model price' : 'no leg is in the feed: no model price'}</span>`
      : `<span>Our ${C.live ? 'pre-game ' : ''}joint chance <b>${pct(C.p)}</b> (${esc(fair(C.p))})${C.all ? '' : ` <span class="ck-nm">covers only the ${C.k} of ${C.n} legs our model prices${C.done ? ` (${C.done} game${C.done === 1 ? ' is' : 's are'} over)` : ''}</span>`}${C.live ? ' <span class="ck-nm">(a game has started, so it isn\'t set against their price)</span>' : ''}${C.unlinked ? ' <span class="ck-nm">(a player leg and a line off our ladder on the same game are treated as unlinked)</span>' : ''}</span>${d != null ? `<span class="ck-gap ${d >= 0 ? 'good' : 'bad'}">${esc(pts(d))} vs their price</span>` : ''}${fl ? '<span class="ui-badge bad">We rate this below what they paid</span>' : ''}`;
    return `<li class="ck-pk ck-combo" data-ck-combo="${esc(b.wallet || '')}|${j}" data-ck-k="${C.k}" data-ck-n="${C.n}" data-ck-p="${num(C.p) ? C.p.toFixed(6) : ''}" data-ck-flag="${fl ? 1 : 0}">
      <div class="ck-pkt"><b>${C.n}-leg Polymarket parlay</b></div><ul class="ck-cl">${legRows}</ul>
      <div class="ck-pkm">${esc([`paid ${cents(avg)}`, bucket(c.stake)].filter(Boolean).join(' · '))}</div><div class="ck-pkv">${joint}</div>
      ${u ? `<div class="ui-row">${ext(u, 'On Polymarket', 'This parlay on Polymarket')}</div>` : ''}</li>`;
  }
  function bettorHead(b) {
    const u = profileOf(b), r = b.record || {};
    return `<div class="ck-bh"><div class="ck-bn">${esc(nameOf(b))}</div>${u ? ext(u, 'Polymarket profile', `${nameOf(b)}'s Polymarket profile`) : ''}</div>
      ${num(r.n) && r.n > 0 ? `<div class="ck-sub">${esc(`${r.n} settled sports bets in our leagues`)}${num(r.roi) ? esc(`, ${r.roi >= 0 ? '+' : '−'}${Math.abs(Math.round(r.roi * 100))}% on money staked`) : ''}${r.n < 50 ? ' (a small sample)' : ''}</div>` : ''}`;
  }
  // loads fantasy2.json when the tab first needs it, re-reads it hourly, and after a failed read tries again on its own once 30+ s
  // have passed (the next render: a view switch, reopening the tab, the 10-minute refresh); one read at a time (load's WAIT)
  function sharpsState() {
    if (ST === 'idle' || (ST === 'ok' && Date.now() - AT > 3600e3) || (ST === 'fail' && Date.now() - FAILAT > 30e3)) load();
    if (F2) return 'ok';
    return ST === 'fail' ? 'fail' : 'loading';
  }
  // the failure card is not an alert: it is drawn again on every render, so the outcome is announced once (announce) instead
  const failHTML = what => `<div class="ui-card ck-fail"><b>The followed bettors' picks didn't load.</b><p class="ui-muted">${esc(what)} couldn't be read (fantasy2.json, written each morning by about 4 AM Pacific), so nothing is shown rather than an empty list.</p><button type="button" class="ui-cta sm" data-ck-retry="1">Try again</button></div>`;
  const loadingHTML = () => '<div class="ui-empty" aria-busy="true">Loading the followed bettors\' picks…</div>';
  // the sharps' part of a view: one region that keyboard focus can land on after Try again, while the file loads
  const sharpsBox = (v, html) => `<div class="ck-sh" data-ck-sh="${v}" tabindex="-1" aria-busy="${ST === 'loading' && !F2 ? 'true' : 'false'}">${html}</div>`;
  // a polite live region outside the page's redrawn content, so a load's outcome is announced once, not on every redraw
  function announce(msg) {
    let el = document.getElementById('ck-live');
    if (!el) { el = document.createElement('div'); el.id = 'ck-live'; el.className = 'ck-sr'; el.setAttribute('aria-live', 'polite'); el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.textContent = ''; setTimeout(() => { el.textContent = msg; }, 50);
  }
  // a feed that hasn't updated for a day: every chance from it may be out of date (Next day and Ours vs theirs)
  function staleHTML(what) {
    const upd = Date.parse((SB.DATA && SB.DATA.updated) || '');
    return isFinite(upd) && Date.now() - upd > 24 * 3600e3 ? `<div class="ui-card ck-wait" data-ck-stale="1" role="note"><b>The game feed hasn't updated since ${esc(sinceWords(SB.DATA.updated))}.</b><p class="ui-muted">${esc(what)} They come only from games in the feed: no backup prices from elsewhere.</p></div>` : '';
  }

  // ---------- view 1: next day ----------
  function nextView() {
    const N = nextDay(), day = N.day, ss = sharpsState();
    let top;
    if (N.skipped) {
      top = `<div class="ui-card ck-skip" data-ck-skip="1"><b>My Parlay Picks are already for ${esc(dayName(day))}.</b><p class="ui-muted">On a thin day the daily run picks the next day, so this tab doesn't build a second set for the same day.</p><button type="button" class="ui-cta sm" data-ck-picks="1">Open My Parlay Picks</button></div>`;
    } else if (N.frozen) {
      top = `<div class="ui-card ck-wait" data-ck-wait="1" data-ck-frozen="1" role="note"><b>Next-day parlays are waiting for the game feed: it hasn't updated since ${esc(sinceWords(SB.DATA && SB.DATA.updated))}.</b><p class="ui-muted">Parlays built now would use prices and injuries from then. They come only from games in the feed (no backup prices from elsewhere), so they appear once the feed updates.</p></div>`;
    } else if (!N.games) {
      top = `<div class="ui-card ck-wait" data-ck-wait="1" role="note"><b>The game feed has no games for ${esc(dayName(day))} yet: it hasn't updated since ${esc(sinceWords(SB.DATA && SB.DATA.updated))}.</b><p class="ui-muted">Next-day parlays appear once it does. They come only from games in the feed: no backup prices from elsewhere.</p></div>`;
    } else {
      const by = new Map(N.cards.map(c => [c.kind, c]));
      // a feed that hasn't updated for a day: its prices (and the games it lists) may be out of date, so say so above the cards
      top = staleHTML('These parlays use its prices and injury report from then, so they may be out of date.')
        + GROUPS.map(([h, sm, ids]) => { const cs = ids.map(k => by.get(k)).filter(Boolean); return cs.length ? `<h2 class="ck-h2">${esc(h)} <small>${esc(sm)}</small></h2><div class="grid">${cs.map(ndCardHTML).join('')}</div>` : ''; }).join('')
        + (N.cards.length ? '' : U.empty(`The feed has ${N.games} game${N.games === 1 ? '' : 's'} for ${dayName(day)}, but not enough priced legs for any of these parlays yet.`))
        + (N.empty.length ? `<p class="ui-muted" data-ck-empty>No ${esc([...new Set(N.empty.map(kindName))].join(', '))} for ${esc(dayName(day))}: ${esc([...new Set(N.empty.map(emptyWhy))].join('; '))}.</p>` : '')
        + '<p class="ui-note" role="note">Picks for tomorrow use today\'s prices and injury report. The daily run rebuilds tomorrow\'s My Parlay Picks in the morning, so their legs may differ from these. Chances are the model\'s estimates, never guarantees.</p>';
    }
    // the sharps on that day's games
    let sh;
    if (ss === 'fail') sh = failHTML('Their picks');
    else if (ss === 'loading') sh = loadingHTML();
    else {
      const all = openPicks().filter(o => o.day.d === day), inFeed = all.filter(o => o.r.g), out = all.filter(o => !o.r.g);
      const row = o => pickHTML(o, `data-ck-nd="${esc(o.b.wallet || '')}|${o.i}"`);
      const C = copyParlay(day);
      let copy = '';
      if (C) {
        const card = SB.ticketCard('ck-copy', esc(`Copy parlay · ${C.legs.length} legs`), { legs: C.legs.map(({ holders, ...L }) => L), p: C.p, n: C.legs.length },
          esc(`${C.mode === 'consensus' ? 'Sides held by 2 or more of the bettors we follow' : 'Fewer than 2 sides are held by 2 or more of them, so these are the largest stakes, each by a different bettor'}, on ${dayName(day)}'s feed games. Priced by our model, not by their prices.`));
        const T = E.card ? E.card('ck-copy') : null, now = new Set(arr(T && T.legs).map(L => L.gid + '|' + L.key));
        copy = `<div class="ck-copy" data-ck-copy="${C.mode}">${card}<ul class="ck-holders">${C.legs.map(L => `<li data-ck-copyleg="${esc(L.gid + '|' + L.key)}"><b>${esc(L.label)}</b>${now.size && !now.has(L.gid + '|' + L.key) ? ' <small>(swapped out of the card)</small>' : ''}<span>held by ${holdersHTML(L.holders)}</span></li>`).join('')}</ul></div>`;
      } else copy = `<p class="ui-muted" data-ck-nocopy>No copy parlay: fewer than 2 of their sides on ${esc(dayName(day))}'s feed games are lines the model prices as a leg.</p>`;
      sh = `${inFeed.length ? `<ul class="ck-pks">${inFeed.map(row).join('')}</ul>` : `<p class="ui-muted">None of their open picks is on a feed game ${esc(dayName(day))}.</p>`}
        ${out.length ? `<h3 class="ck-h3">Their other picks for ${esc(dayName(day))}</h3><p class="ui-muted">Not in the feed, so there is no model price: the price they paid is all there is.</p><ul class="ck-pks">${out.map(row).join('')}</ul>` : ''}
        ${N.games ? `<h3 class="ck-h3">Copy parlay</h3>${copy}` : ''}`;
    }
    return `<p class="ck-day">Parlays for <b>${esc(dayName(day))}</b></p>${top}
      <h2 class="ck-h2">The sharps on ${esc(dayName(day))}'s games <small>Polymarket bettors we follow</small></h2>
      <p class="ui-muted">Their open picks on games in our feed, with our model's chance on the same side next to the price they paid. A gap is a disagreement, not an edge; past profit doesn't make the next pick safe.</p>
      ${sharpsBox('next', sh)}`;
  }

  // ---------- view 2: ours vs theirs ----------
  // our open parlays: My Parlay Picks (today's or tomorrow's) and the next-day parlays, as the app made them (their own legs,
  // before any swaps made on this device: what tools/recs.mjs saves and grades, and the same rule for both kinds). Each leg:
  // open (priced on our model now), started, final (settled on the score: a missed leg means the parlay is lost), void, no longer
  // listed, or ruled out (a player who has dropped off the board since the pick: books usually void that leg, so it is left out
  // of the chance, as My Parlay Picks' own card does)
  function oursOpen() {
    const out = [], t = today(), tom = nextDayOf(), M = mpDay();
    const legOf = L => {
      const g = SB.gameById(L.gid) || null, st = !g ? 'gone' : SB.isFinal(g) ? 'final' : SB.isVoid(g) ? 'void' : SB.started(g) ? 'live' : 'open';
      let res = null; if (st === 'final' && g.score) { try { res = SB.evalMarket(g, L.key, g.score.home, g.score.away); } catch (e) { res = null; } }
      const out_ = st === 'open' && E.isP(String(L.key)) && !E.pLegInfo(String(L.key)), open = st === 'open' && !out_;
      return { L, g, st, res, out: out_, open, p: open ? SB.p1(g, L.key) : +L.p || 0 };
    };
    const add = (id, kind, day, title, legs) => { if (legs.some(x => x.open)) out.push({ id, kind, day, title, legs, lost: legs.some(x => x.res === false) }); };
    if (M && (M.day === t || M.day === tom)) for (const P of arr(M.parlays)) add('mp-' + P.id, 'My Parlay Picks', M.day, String(P.title || P.id), arr(P.legs).map(legOf));
    const N = nextDay();
    if (!N.skipped) for (const c of N.cards) add(c.id, 'Next day parlays', N.day, c.title, c.legs.map(legOf));
    return out;
  }
  function oursHTML(o) {
    const open = o.legs.filter(x => x.open), nOut = o.legs.filter(x => x.out).length, all = open.length === o.legs.length;
    const p = !o.lost && open.length ? SB.parlayProb(open.map(x => ({ gid: x.L.gid, key: x.L.key }))).p : null;
    const missed = o.legs.filter(x => x.res === false).map(x => x.L.label);
    const legSt = x => (x.out ? 'ruled out since the pick' : x.st === 'open' ? '' : x.st === 'live' ? 'started' : x.st === 'final' ? (x.res === true ? '✓ hit' : x.res === false ? '✗ missed' : 'final') : x.st === 'void' ? 'void' : 'no longer listed');
    const head = o.lost ? `<div class="ck-po"><span class="ui-badge bad">Lost</span><small>${esc(`missed: ${missed.join(', ')}`)}</small></div>`
      : `<div class="ck-po"><b>${pct(p)}</b><span>${esc(fair(p))}</span><small>${all ? 'our chance' : `the ${open.length} of ${o.legs.length} legs still to play`}${nOut ? `; ${nOut} ruled out, left out` : ''}</small></div>`;
    return `<article class="ui-card ck-par" data-ck-ours="${esc(o.id)}" data-ck-lost="${o.lost ? 1 : 0}" data-ck-p="${num(p) ? p.toFixed(6) : ''}"><div class="ck-ph"><div class="ck-pht"><div class="ck-kind">${esc(o.kind)} · ${esc(shortDay(o.day))}</div><div class="ck-pt">${esc(o.title)}</div></div>
      ${head}</div>${nOut && !o.lost ? `<p class="ck-sub">${nOut} player leg${nOut === 1 ? ' has' : 's have'} dropped off the board since the pick (ruled out): books usually void such a leg, so the chance leaves ${nOut === 1 ? 'it' : 'them'} out.</p>` : ''}
      <details class="ck-det" data-ck-det="${esc(o.id)}"><summary>${o.legs.length} legs</summary><ul class="ck-legs">${o.legs.map(x => `<li data-ck-leg="${esc(x.out ? 'out' : x.st)}"><span>${esc(x.L.label)}${x.g ? ` <small>${esc(x.g.away.abbr)} @ ${esc(x.g.home.abbr)}</small>` : ''}</span><b>${x.open ? `${pct(x.p)} <small>${esc(fair(x.p))}</small>` : esc(legSt(x))}</b></li>`).join('')}</ul></details></article>`;
  }
  // their open picks and parlays for today and tomorrow (a game already over is in the results instead)
  function theirsOpen() {
    const t = today(), tom = nextDayOf(), keep = o => o.r.st !== 'done' && (!o.day.d || (o.day.sure ? o.day.d === t || o.day.d === tom : o.day.d >= t));
    const by = new Map();
    for (const o of openPicks()) if (keep(o)) { if (!by.has(o.b)) by.set(o.b, []); by.get(o.b).push(o); }
    // a Polymarket parlay already lost (a leg missed) or whose games are all over is in the results once graded, as a single is
    const comboOpen = c => { if (!c || !arr(c.legs).length) return false; const C = comboPrice(c); return !C.lost && C.done < C.n; };
    return bettors().map(b => ({ b, picks: by.get(b) || [], combos: arr(b.combos).filter(comboOpen) })).filter(x => x.picks.length || x.combos.length);
  }
  // graded results, newest first: ours from recs.json, theirs from our tracking of their picks
  const recDays = () => { const R = SB.DATA && SB.DATA.recs; return R && Array.isArray(R.days) ? R.days.filter(d => d && isDay(d.day) && Array.isArray(d.parlays)) : null; };
  const trackedPicks = () => arr(F2 && F2.tracked && F2.tracked.picks).filter(p => p && typeof p === 'object');
  // a tracked pick's result: won / lost, 'void' (a market resolved 50-50, or a parlay whose legs all went void), else open
  // a saved parlay's name as Past Slips gives it (recs.json titles some by id: 'hy5' is "High-yield 5-leg")
  const titleOf = P => { try { if (window.__pastslips && typeof __pastslips.titleOf === 'function') return String(__pastslips.titleOf(P)); } catch (e) { /* plain title below */ } return String(P.title || P.id || 'Parlay'); };
  const pickRes = p => (p.res === true ? 'won' : p.res === false ? 'lost' : p.res === 'void' ? 'void' : null);
  function results() {
    const out = [], t = today();
    for (const d of recDays() || []) if (d.day <= t) for (const P of d.parlays) {
      if (!P || (P.result !== 'won' && P.result !== 'lost')) continue;
      const kind = kindOf(P); if (!kind) continue;
      // legs hit of those decided: a void leg (a player who didn't play) or a push comes off the slip, as for theirs
      const legs = arr(P.legs).filter(L => L && typeof L === 'object'), dec = legs.filter(L => L.res === true || L.res === false);
      out.push({ day: d.day, who: 'ours', kind, title: titleOf(P), res: P.result, id: String(P.id || ''), n: dec.length, hit: dec.filter(L => L.res === true).length,
        vd: legs.filter(L => L.res === 'void').length, pu: legs.filter(L => L.res === 'push').length, ng: legs.length - dec.length - legs.filter(L => L.res === 'void' || L.res === 'push').length,
        broke: legs.filter(L => L.res === false).map(L => `${L.label || ''}${L.actual != null ? ` (${L.actual})` : ''}`) });
    }
    for (const p of trackedPicks()) {
      const res = pickRes(p); if (!res) continue;
      const combo = p.kind === 'combo' || Array.isArray(p.legs), legs = arr(p.legs);
      out.push({ day: isDay(p.end) ? p.end : String(p.day || ''), who: 'theirs', kind: String(p.name || 'Bettor'), wallet: p.wallet, title: combo ? `${legs.length}-leg Polymarket parlay` : `${p.outcome} (${p.title})`, res, price: +p.price, combo,
        n: combo ? legs.filter(l => l && l.res !== 'void').length : 1, vd: combo ? legs.filter(l => l && l.res === 'void').length : 0, hit: combo ? legs.filter(l => l && l.res === true).length : res === 'won' ? 1 : 0,
        broke: res !== 'lost' ? [] : combo ? legs.filter(l => l && l.res === false).map(l => `${l.outcome} (${l.title})`) : [`${p.outcome} (${p.title})`] });
    }
    return out.sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : a.who === b.who ? 0 : a.who === 'ours' ? -1 : 1));
  }
  // "(1 void, 1 pushed, off the slip; 1 not graded)"
  const offSlip = r => { const a = [r.vd ? `${r.vd} void` : '', r.pu ? `${r.pu} pushed` : ''].filter(Boolean).join(', '); const b = a ? `${a}, off the slip` : '';
    return b || r.ng ? ` (${[b, r.ng ? `${r.ng} not graded` : ''].filter(Boolean).join('; ')})` : ''; };
  function resultHTML(r) {
    return `<li class="ck-res" data-ck-res="${r.who}" data-ck-r="${r.res}"><span class="ck-rb ${r.res === 'won' ? 'good' : r.res === 'lost' ? 'bad' : 'void'}">${r.res === 'won' ? '✓ won' : r.res === 'lost' ? '✗ lost' : '– void'}</span>
      <div class="ck-rt"><div><b>${esc(r.title)}</b></div><div class="ck-sub">${esc(shortDay(r.day))} · ${r.who === 'ours' ? `ours · ${esc(r.kind)} · ${r.hit} of ${r.n} legs hit${esc(offSlip(r))}` : `theirs · ${esc(r.kind)}${num(r.price) ? ` · paid ${cents(r.price)}` : ''}${r.combo ? ` · ${r.hit} of ${r.n} legs hit${esc(offSlip(r))}` : ''}`}</div>
      ${r.res === 'lost' && r.broke.length ? `<div class="ck-broke">${r.broke.length === 1 ? 'Broke on' : 'Missed'}: ${esc(r.broke.join(', '))}</div>` : r.res === 'lost' ? '<div class="ck-broke">Missed (the leg that broke it isn\'t recorded)</div>' : ''}</div></li>`;
  }
  // our record by kind, last 30 days: parlays won / graded, and legs hit vs the sum of the chances we gave them
  function oursRecord() {
    const t = today(), cut = addDays(t, -WINDOW_DAYS), m = new Map();
    for (const d of recDays() || []) {
      if (d.day > t || d.day <= cut) continue;
      for (const P of d.parlays) {
        const k = P && kindOf(P); if (!k) continue; const x = m.get(k) || { kind: k, tab: P.tab, n: 0, won: 0, legs: 0, hit: 0, exp: 0 };
        if (P.result === 'won' || P.result === 'lost') { x.n++; if (P.result === 'won') x.won++; }
        for (const L of arr(P.legs)) if (L && (L.res === true || L.res === false)) { x.legs++; if (L.res === true) x.hit++; x.exp += num(+L.p) && +L.p > 0 && +L.p < 1 ? +L.p : 0; }
        m.set(k, x);
      }
    }
    return [...m.values()].filter(x => x.n || x.legs).sort((a, b) => b.n - a.n || b.legs - a.legs);
  }
  // each followed bettor, from our tracking: picks won / decided (singles and parlays; a void pick is counted apart), profit
  // per $1 at the prices they paid (one share of each settled pick: a win pays $1, a void single its payout share `pay`, a void
  // parlay its price back), and their Polymarket parlays won / decided. The money matches tools/fantasy2.py's tracked.byBettor.
  function theirsRecord() {
    const m = new Map();
    for (const p of trackedPicks()) {
      const w = String(p.wallet || ''); if (!w) continue;
      const x = m.get(w) || { wallet: w, name: String(p.name || ''), n: 0, won: 0, void: 0, open: 0, staked: 0, returned: 0, cn: 0, cwon: 0 };
      const res = pickRes(p), combo = p.kind === 'combo' || Array.isArray(p.legs), price = +p.price, priced = num(price) && price > 0 && price < 1;
      if (!res) x.open++;
      else if (res === 'void') { x.void++; if (priced) { x.staked += price; x.returned += combo ? price : num(+p.pay) ? +p.pay : price; } }
      else { x.n++; if (res === 'won') { x.won++; x.returned += 1; } if (priced) x.staked += price; if (combo) { x.cn++; if (res === 'won') x.cwon++; } }
      m.set(w, x);
    }
    const B = bettors();
    return [...m.values()].map(x => { const b = B.find(y => y.wallet === x.wallet); return { ...x, b: b || { wallet: x.wallet, name: x.name }, name: b ? nameOf(b) : x.name || x.wallet.slice(0, 6) + '…', per: x.staked > 0 ? (x.returned - x.staked) / x.staked : null }; })
      .filter(x => x.n || x.void || x.open).sort((a, b) => b.n - a.n);
  }
  const money1 = v => (num(v) ? `${v >= 0 ? '+' : '−'}$${Math.abs(v).toFixed(2)}` : '—');
  function checkView() {
    const ss = sharpsState(), Rd = recDays();
    // before the games
    const ours = oursOpen();
    let theirs;
    if (ss === 'fail') theirs = failHTML('Their open picks');
    else if (ss === 'loading') theirs = loadingHTML();
    else {
      const T = theirsOpen();
      theirs = T.length ? `<div class="ck-grid">${T.map(({ b, picks, combos }) => `<article class="ui-card ck-bet" data-ck-bettor="${esc(b.wallet || '')}">${bettorHead(b)}
        ${picks.length ? `<ul class="ck-pks">${picks.map(o => pickHTML(o, `data-ck-pick="${esc(b.wallet || '')}|${o.i}"`)).join('')}</ul>` : ''}
        ${combos.length ? `<div class="ui-lbl">Their Polymarket parlays</div><ul class="ck-pks">${combos.map((c, j) => comboHTML(b, c, arr(b.combos).indexOf(c) >= 0 ? arr(b.combos).indexOf(c) : j)).join('')}</ul>` : ''}</article>`).join('')}</div>`
        : '<p class="ui-muted">None of the bettors we follow holds an open pick in our leagues for today or tomorrow.</p>';
    }
    // after the games
    let after;
    const R = results(), shown = R.slice(0, st.shown);
    if (!Rd && ss !== 'ok') after = `<div data-ck-norecs>${U.empty('No graded parlays yet: our record (recs.json) hasn\'t loaded, and neither has our tracking of their picks.')}</div>`;
    else after = `${!Rd ? '<p class="ui-muted" data-ck-norecs>No graded parlays of ours yet: the record (recs.json) hasn\'t loaded. It is graded each morning by about 4 AM Pacific.</p>' : ''}
      ${ss === 'fail' ? '<p class="ui-muted">Their results didn\'t load (see above).</p>' : ''}
      ${R.length ? `<ul class="ck-rl">${shown.map(resultHTML).join('')}</ul>${R.length > shown.length ? `<button type="button" class="ui-ghost sm" data-ck-more="1">Show ${Math.min(PAGE, R.length - shown.length)} more</button>` : ''}` : U.empty('Nothing graded yet. Parlays and picks are graded the morning after their games.')}`;
    // the record side by side
    const OR = oursRecord(), TR = ss === 'ok' ? theirsRecord() : [], since = F2 && F2.tracked && isDay(F2.tracked.since) ? F2.tracked.since : null;
    const oursT = OR.length ? `<div class="ui-tablewrap"><table class="ui-table ck-tab"><thead><tr><th scope="col">Kind</th><th scope="col">Parlays won</th><th scope="col">Legs hit</th><th scope="col">Expected</th></tr></thead><tbody>${OR.map(x => `<tr data-ck-kind="${esc(x.kind)}" data-ck-n="${x.n}" data-ck-won="${x.won}" data-ck-legs="${x.legs}" data-ck-hit="${x.hit}" data-ck-exp="${x.exp.toFixed(3)}"><td>${esc(x.kind)}${x.n < SMALL ? ' <span class="ui-badge mid">small sample</span>' : ''}</td><td>${x.won} of ${x.n}</td><td>${x.hit} of ${x.legs}</td><td>${x.exp.toFixed(1)}${EXP_SRC[x.tab] ? ` <small>${esc(EXP_SRC[x.tab])}</small>` : ''}</td></tr>`).join('')}</tbody></table></div>`
      : U.empty(Rd ? 'Nothing of ours graded in the last 30 days yet.' : 'No graded parlays yet: our record (recs.json) hasn\'t loaded.');
    const theirsT = ss === 'fail' ? '<p class="ui-muted">Their record didn\'t load (see above).</p>' : ss === 'loading' ? loadingHTML() : TR.length ? `<div class="ui-tablewrap"><table class="ui-table ck-tab"><thead><tr><th scope="col">Bettor</th><th scope="col">Picks won</th><th scope="col">Per $1</th><th scope="col">Parlays won</th></tr></thead><tbody>${TR.map(x => { const u = profileOf(x.b); return `<tr data-ck-tb="${esc(x.wallet)}" data-ck-n="${x.n}" data-ck-won="${x.won}" data-ck-per="${num(x.per) ? x.per.toFixed(4) : ''}" data-ck-cn="${x.cn}" data-ck-cwon="${x.cwon}" data-ck-void="${x.void}"><td>${u ? ext(u, x.name, `${x.name}'s Polymarket profile`) : esc(x.name)}${x.n < SMALL ? ' <span class="ui-badge mid">small sample</span>' : ''}${x.open ? ` <small>${x.open} open</small>` : ''}</td><td>${x.won} of ${x.n}${x.void ? ` <small>(${x.void} void)</small>` : ''}</td><td>${esc(money1(x.per))}</td><td>${x.cn ? `${x.cwon} of ${x.cn}` : '—'}</td></tr>`; }).join('')}</tbody></table></div>`
      : U.empty('Nothing of theirs settled since we started following.');
    return `<h2 class="ck-h2">Before the games <small>today and tomorrow</small></h2>
      ${staleHTML('Every chance below (ours and on their picks), every gap and every flag uses its prices and injury report from then, so they may be out of date.')}
      <h3 class="ck-h3">Ours</h3><p class="ui-muted">As the app made them: the legs it saves and grades, before any swaps made on a card. A started leg keeps the chance it had; a missed one means the parlay is lost.</p>${ours.length ? `<div class="ck-grid">${ours.map(oursHTML).join('')}</div>` : '<p class="ui-muted">No open parlay of ours for today or tomorrow.</p>'}
      <h3 class="ck-h3">Theirs</h3><p class="ui-muted">Each pick with our model's chance on the same side, its fair odds, and the gap to the price they paid. Flagged when we rate it 3+ points under their price. Only games in our feed get a model price; once a game has started, our chance is the one from before it and isn't set against their price.</p>${sharpsBox('check', theirs)}
      <h2 class="ck-h2">After the games <small>graded, newest first</small></h2>${after}
      <h2 class="ck-h2">Track record, side by side</h2>
      <p class="ui-note" role="note">Their singles at market prices vs our multi-leg parlays aren't the same bet: compare hit rate against the price, not wins. Past results don't make the next pick safe. Under 20 settled is a small sample.</p>
      <h3 class="ck-h3">Ours <small>last 30 days</small></h3><p class="ui-muted">Parlays won of those graded, and legs hit vs the hits the model expected (the sum of its chances), so a long-shot parlay isn't judged by wins alone. Upset Parlays save Polymarket's prices, not our model's chances, so their row's "expected" is the market's.</p>${oursT}
      <h3 class="ck-h3">Theirs <small>${since ? `since we started following, ${esc(dayName(since))}` : 'since we started following'}</small></h3><p class="ui-muted">Picks won of those decided (singles and their Polymarket parlays; a market that resolved 50-50 is void and counted apart), and profit per $1 staked at the prices they paid (one share of each pick; a win pays $1 a share, a void pick pays back its share). Our tracking keeps 30 days.</p>${theirsT}`;
  }

  // ---------- render ----------
  const CSS_TXT = `.ck-root{gap:14px}.ck-seg .ui-seg{display:grid;grid-template-columns:1fr 1fr;width:100%;border-radius:18px}.ck-seg .ui-seg button{min-height:40px;border-radius:14px;padding:0 8px;white-space:normal;line-height:1.15}
@media(min-width:700px){.ck-seg .ui-seg{display:inline-flex;width:auto;border-radius:999px}.ck-seg .ui-seg button{border-radius:999px;padding:0 16px}}
.ck-h2{font:700 18px/1.25 'Rubik',sans-serif;margin:12px 0 0}.ck-h2::before{display:none!important}.ck-h2 small,.ck-h3 small{font:500 12.5px var(--fui);color:#ffffff8c;margin-left:4px}.ck-h3{font:700 15px/1.3 var(--fui);margin:8px 0 0}
.ck-day{margin:0;font:500 14px var(--fui);color:#ffffffb3}.ck-day b{color:#fff}
.ck-skip,.ck-wait,.ck-fail{display:flex;flex-direction:column;gap:8px;align-items:flex-start}.ck-skip p,.ck-wait p,.ck-fail p{margin:0}
.ck-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,360px),1fr));gap:12px;align-items:start}
.ck-pks{list-style:none;margin:0;padding:0;display:flex;flex-direction:column}.ck-pk{padding:10px 0;border-top:1px solid var(--hair);display:flex;flex-direction:column;gap:3px;min-width:0}
.ck-pkt{font:500 14px/1.4 var(--fui);overflow-wrap:anywhere}.ck-pkt span{color:#ffffffb3}.ck-pkm{font:500 12px/1.4 var(--fui);color:#ffffff99;overflow-wrap:anywhere}
.ck-pkv{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;font:500 13px/1.4 var(--fui)}.ck-pkv b{font-weight:800}.ck-nm{color:#ffffff8c;font-size:12.5px}
.ck-gap{font:700 12px var(--fmono)}.ck-gap.good{color:var(--good)}.ck-gap.bad{color:#ff5aa8;background:none}
.ck-cl{list-style:none;margin:2px 0;padding:0}.ck-cl li{display:flex;justify-content:space-between;gap:8px;font:500 12.5px/1.4 var(--fui);padding:2px 0}.ck-cl li span{min-width:0;overflow-wrap:anywhere}.ck-cl small{color:#ffffff8c}.ck-cl b{flex:none;font:700 12px var(--fmono)}
.ck-bet{display:flex;flex-direction:column;gap:6px}.ck-bh{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}.ck-bn{font:700 16px/1.25 'Rubik',sans-serif;min-width:0;overflow-wrap:anywhere}
.ck-sub{font:500 12.5px/1.4 var(--fui);color:#ffffffa6;overflow-wrap:anywhere}
.ck-a{display:inline-flex;align-items:center;min-height:40px;color:var(--acc2);font:600 13.5px var(--fui);text-decoration:none;overflow-wrap:anywhere}.ck-a:hover{text-decoration:underline}
.ck-copy{display:flex;flex-direction:column;gap:8px}.ck-holders{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:2px}
.ck-holders li{display:flex;flex-direction:column;padding:6px 0;border-top:1px solid var(--hair);font:500 13px/1.4 var(--fui);overflow-wrap:anywhere}.ck-holders li span{color:#ffffffb3}
.ck-par{display:flex;flex-direction:column;gap:6px;padding:14px}.ck-ph{display:flex;justify-content:space-between;gap:10px}.ck-pht{min-width:0}.ck-kind{font:600 11.5px var(--fmono);color:#ffffff8c}.ck-pt{font:700 15px/1.3 var(--fui);overflow-wrap:anywhere}
.ck-po{flex:none;display:flex;flex-direction:column;align-items:flex-end}.ck-po b{font:800 20px 'Rubik',sans-serif;color:var(--acc2)}.ck-po span{font:700 12px var(--fmono)}.ck-po small{font:500 11px var(--fui);color:#ffffff8c;text-align:right;max-width:120px}
.ck-det summary{cursor:pointer;min-height:36px;display:flex;align-items:center;font:600 13px var(--fui);color:var(--acc2)}
.ck-legs{list-style:none;margin:0;padding:0}.ck-legs li{display:flex;justify-content:space-between;gap:10px;padding:6px 0;border-top:1px solid var(--hair);font:500 13px/1.35 var(--fui)}.ck-legs li span{min-width:0;overflow-wrap:anywhere}.ck-legs small{color:#ffffff8c;font-size:11.5px}.ck-legs b{flex:none;font:700 12.5px var(--fmono);text-align:right}
.ck-rl{list-style:none;margin:0;padding:0;display:flex;flex-direction:column}.ck-res{display:flex;gap:10px;padding:8px 0;border-top:1px solid var(--hair);font:500 13.5px/1.4 var(--fui)}.ck-rt{min-width:0;overflow-wrap:anywhere}
.ck-rb{flex:none;min-width:60px;font:700 12px var(--fmono)}.ck-rb.good{color:var(--good)}.ck-rb.bad{color:#ff5aa8;background:none}.ck-rb.void{color:#ffffff8c}.ck-broke{font:500 12.5px/1.4 var(--fui);color:#ffb3d6}
.ck-tab td,.ck-tab th{padding-left:8px;padding-right:8px}.ck-tab td:first-child{white-space:normal;min-width:110px;overflow-wrap:anywhere}.ck-tab td small{color:#ffffff8c;font-size:11px}.ck-tab .ck-a{min-height:32px}
.ck-root .grid{align-items:start}.ck-sh{display:flex;flex-direction:column;gap:8px;border-radius:12px}.ck-sh:focus{outline:none}.ck-sh:focus-visible{outline:2px solid var(--acc2);outline-offset:4px}
.ck-sr{position:absolute!important;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}`;
  function css() { if (!document.getElementById('ck-css')) { const s = document.createElement('style'); s.id = 'ck-css'; s.textContent = CSS_TXT; document.head.appendChild(s); } }
  let seenP = null;
  function render(main, params) {
    css();
    if (params && typeof params === 'object' && Object.keys(params).length && params !== seenP) { seenP = params; if (VIEWS.some(v => v.k === params.view)) { st.view = params.view; LS.set('ck.view', st.view); } }
    const nd = nextDayOf();
    const head = U.page({ kicker: `Parlay Checker · ${dayName(today())}`, title: 'Parlay', accent: 'checker',
      sub: 'Our parlays for the next day, the sharp bettors we follow on the same games, and how both have done: every chance from our model on games in our feed.' });
    let body = '';
    try { body = st.view === 'check' ? checkView() : nextView(); } catch (e) { console.error(e); body = U.empty('This view could not be built right now. Try again after the next refresh.'); }
    // a redraw (the file arriving, a refresh, Show more) keeps keyboard focus where it was and the open leg lists open
    const was = focusSel(main), opened = [...main.querySelectorAll('.ck-root details[open][data-ck-det]')].map(d => d.getAttribute('data-ck-det'));
    main.innerHTML = `<div class="ui-page ck-root" data-ck-view="${esc(st.view)}" data-ck-sharps="${esc(F2 ? 'ok' : ST === 'fail' ? 'fail' : 'loading')}" data-ck-day="${esc(nd)}">${head}
      <div class="ck-seg">${U.seg(VIEWS, st.view, 'ck-view')}</div>
      ${body}
      <p class="ui-muted ck-src">Game feed updated ${esc(sinceWords(SB.DATA && SB.DATA.updated))}. ${F2 && F2.updated ? `Bettors' picks from Polymarket's public records, read ${esc(new Date(F2.updated).toLocaleString('en-US', { timeZone: TZ, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))} PT. ` : ''}We show only what they hold publicly; we never claim a pick they didn't make and never place bets. Chances are estimates, never guarantees.</p></div>`;
    for (const id of opened) { const d = main.querySelector('.ck-root ' + attrSel('data-ck-det', id)); if (d) d.open = true; }
    if (was) { try { const el = main.querySelector('.ck-root ' + was); if (el) el.focus({ preventScroll: true }); } catch (e) { /* focus is a nicety */ } }
  }
  const attrSel = (a, v) => `[${a}="${String(v).replace(/["\\]/g, '\\$&')}"]`;
  // the focused control inside the tab as a selector that finds it again after a redraw (buttons by their data attribute, a leg
  // list's summary, a link by its address, the sharps' region)
  const FOCUS_ATTRS = ['data-ui-seg', 'data-sim5', 'data-simp', 'data-savep', 'data-addp', 'data-sub', 'data-subrec', 'data-unsub', 'data-open', 'data-ck-retry', 'data-ck-more', 'data-ck-picks', 'data-ck-sh'];
  function focusSel(main) {
    const a = document.activeElement;
    if (!a || a === document.body || !main.contains(a) || !a.closest('.ck-root')) return null;
    for (const n of FOCUS_ATTRS) if (a.hasAttribute(n)) return attrSel(n, a.getAttribute(n));
    if (a.tagName === 'SUMMARY') { const d = a.closest('[data-ck-det]'); if (d) return attrSel('data-ck-det', d.getAttribute('data-ck-det')) + ' > summary'; }
    if (a.tagName === 'A' && a.getAttribute('href')) return 'a' + attrSel('href', a.getAttribute('href'));
    return null;
  }
  function rerender(sel) {
    if (SB.tab !== KEY) return;
    const y = window.scrollY; SB.render(); window.scrollTo(0, y);
    if (sel) { try { const el = document.querySelector('#main .ck-root ' + sel); if (el) el.focus({ preventScroll: true }); } catch (e) { /* focus is a nicety */ } }
  }

  // ---------- events ----------
  document.addEventListener('click', e => {
    const t = e.target.closest && e.target.closest('button'); if (!t || !t.closest('.ck-root')) return;
    const seg = t.getAttribute('data-ui-seg');
    if (seg && seg.startsWith('ck-view|')) { const v = seg.split('|')[1]; if (VIEWS.some(x => x.k === v)) { st.view = v; st.shown = PAGE; LS.set('ck.view', v); rerender(attrSel('data-ui-seg', seg)); } return; }
    // Try again: focus moves to the sharps' region (the button goes while the file loads) and stays there when it arrives
    if (t.hasAttribute('data-ck-retry')) { ST = 'idle'; load(); rerender('[data-ck-sh]'); return; }
    if (t.hasAttribute('data-ck-picks')) { SB.goTab('trending', { view: 'picks' }); return; }
    if (t.hasAttribute('data-ck-more')) { const n0 = st.shown; st.shown += PAGE; rerender(); const r = document.querySelectorAll('#main .ck-root .ck-res')[n0]; if (r) { r.setAttribute('tabindex', '-1'); r.focus(); } }
  });

  SB.registerTab({ key: KEY, label: 'Parlay Checker', render });
  // read by tools/recs.mjs (snapshot) and the tests: the next-day cards as drawn (after swaps)
  window.__checker = {
    get day() { const N = nextDay(); return !N.skipped && N.cards.length ? N.day : null; },
    get skipped() { return nextDay().skipped; },
    get frozen() { return !!nextDay().frozen; },
    cards() { const N = nextDay(); if (N.skipped) return []; return N.cards.map(c => { const D = drawn(c); return { id: c.id, title: c.title, legs: D.legs, p: D.p }; }); },
    load,
    // read-only helpers for tests
    priceOf, comboPrice, copyParlay, results, oursRecord, theirsRecord, oursOpen, pickDay, kindOf, jointShare, safeUrl, get data() { return F2; }, get status() { return ST; }, get state() { return { ...st }; },
    reload() { F2 = null; ST = 'idle'; WAIT = null; return load(); },
  };
})();
