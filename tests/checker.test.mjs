// Parlay Checker ('checker', checker.js; spec docs/checker.md) on the 2026-11-23 slate (clock fixed at 2026-11-23T12:00Z, the Los
// Angeles day 2026-11-23; the fixture feed has games on 23 and 24 Nov): the sidebar wiring (right after Trending, betting mode only),
// fantasy2.json loaded only when the tab opens, the Next day view (cards only from 24 Nov games, the same kinds as
// SB.engine.buildPicks('2026-11-24'), swaps kept in __checker.cards(); the link instead when My Parlay Picks are already for 24 Nov;
// the waiting message when the feed has no 24 Nov games), the bettors' picks on our model (the engine key tools/fantasy2.py wrote =
// SB.p1, and the checker's own reading of market / side / line agrees with it; other spreads / totals = the share of the game's own
// model recomputed here; a game the feed has no prices for, a total with no game line or a player the engine lacks = "no model
// price"; a game not in the feed = "not in the feed"), the 3-point flag, Polymarket parlays priced jointly, the copy parlay (feed legs
// only, holders named and linked; consensus, else the largest stakes by different bettors), Ours vs theirs (before / after the
// games, void picks and void legs, the track record recomputed from recs.json and tracked picks and matching tools/fantasy2.py's
// tracked.byBettor money, small-sample labels), the records wiring in index.html (Next day parlays as their own type, out of the
// lessons and Fantasy's record) and Past Slips, escaping of hostile usernames / titles and safe links, the failed-load state with
// retry, 390 and 1280 px with no horizontal scroll, no page errors, and the tiers: Free sees the blurred preview, Mid opens it.
// The bettors are tools/fantasy2.py's own offline run, tests/fixtures/fantasy2-2026-11-23.json (3 bettors with picks on the fixture
// feed's 23 / 24 Nov games, combos, tracked singles and combos with a void single and a void leg), plus two small additions made
// below for what that run doesn't have: one more bettor (a hostile username, titles and links; a 24 Nov pick not in the feed; an
// off-ladder college spread and a soccer total priced from the game's own model; a college total with no game line; a player the
// engine lacks; a Polymarket parlay partly in the feed) and, for the consensus copy parlay, fixture-sharp-b also holding
// fixture-sharp-c's Western Michigan -6.5. The recs.json variant adds three 'nextday' parlays to tests/fixtures/recs-2026-11-25.json.
// Run: node tests/checker.test.mjs
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { open, check, done, FX, ROOT } from './lib/harness.mjs';

const TODAY = '2026-11-23', TOM = '2026-11-24';
const J = x => JSON.parse(JSON.stringify(x));
// ---------- fantasy2.json: the tool's fixture plus a hostile bettor (and one shared side for the consensus copy parlay) ----------
const F0 = JSON.parse(FX('fantasy2-2026-11-23.json'));
const B5 = F0.bettors.find(b => b.wallet.endsWith('205')), B6 = F0.bettors.find(b => b.name === 'fixture-sharp-b'), B7 = F0.bettors.find(b => b.name === 'fixture-sharp-c');
const W5 = B5.wallet, W6 = B6.wallet, W7 = B7.wallet, WC = 'x" onmouseover="window.__pwned=3';
const PM = s => `https://polymarket.com/event/${s}`;
// the fields tools/fantasy2.py writes on an open pick
const pick = (o) => ({ league: 'soccer', stake: '$1k-10k', now: null, url: PM('x'), cond: '0xc', oi: 0, line: null, key: null, ...o });
const S24 = '2026-11-24T20:00:00Z', K25 = '2026-11-25T00:00:00Z';
const HOST_NAME = '<img src=x onerror="window.__pwned=1">', HOST_TITLE = '<script>window.__pwned=2</script> Slovan vs. Leipzig';
const C_OPEN = [
  pick({ title: HOST_TITLE, outcome: 'Leipzig <b>bold</b>', market: 'ml', side: 'away', gid: 'soccer-SLO-RBB-2026-11-24', key: 'A', start: S24, avg: 0.70, stake: 25000, url: 'https://evil.example.com/x' }),
  pick({ title: 'Some game', outcome: 'Yes', market: 'other', gid: null, start: S24, avg: 0.40, url: 'https://polymarket.com.evil.com/x' }),
  pick({ title: 'Eastern Michigan vs. Kent State: Spread +10.5', outcome: 'Kent State', market: 'spread', side: 'away', line: 10.5, league: 'ncaaf', gid: 'ncaaf-EMU-KENT-2026-11-25', start: K25, avg: 0.52 }),
  pick({ title: 'Galatasaray vs. Aston Villa: O/U 5.5', outcome: 'Over', market: 'total', side: 'over', line: 5.5, gid: 'soccer-GAL-AVL-2026-11-24', start: '2026-11-24T17:45:00Z', avg: 0.05 }),
  pick({ title: 'Western Michigan vs. Miami (OH): O/U 52.5', outcome: 'Over', market: 'total', side: 'over', line: 52.5, league: 'ncaaf', gid: 'ncaaf-WMU-M-OH-2026-11-25', start: K25, avg: 0.50 }),
  pick({ title: 'Nobody Here: Points O/U 20.5', outcome: 'Over', market: 'prop', side: 'over', player: 'Nobody Here', stat: 'pts', line: 20.5, league: 'ncaaf', gid: 'ncaaf-EMU-KENT-2026-11-25', start: K25, avg: 0.55 }),
];
const XB = { wallet: WC, name: HOST_NAME, profile: 'javascript:alert(1)', x: null, board: { month: { rank: 3, pnl: 1e5, volume: 1e6 }, all: null },
  record: { n: 60, won: 35, lost: 25, cost: 1e5, pnl: 9000, roi: 0.09, leagues: { soccer: 60 } }, open: C_OPEN, why: 'fixture', combos: [{ legs: [
    { title: 'Arsenal vs. Dortmund', outcome: 'Arsenal', market: 'ml', side: 'home', line: null, gid: 'soccer-ARS-BVB-2026-11-24', key: 'H', start: S24, res: null },
    { title: 'Slovan vs. Leipzig', outcome: 'Leipzig', market: 'ml', side: 'away', line: null, gid: 'soccer-SLO-RBB-2026-11-24', key: 'A', start: S24, res: null },
    { title: 'Some other game', outcome: 'Over', market: 'total', side: 'over', line: 2.5, gid: null, key: null, start: null, res: null } ], avg: 0.30, stake: '$1k-10k', url: 'javascript:alert(1)', end: TOM },
  { legs: [{ title: 'Islanders vs. Red Wings', outcome: 'Islanders', market: 'ml', side: 'away', line: null, gid: 'nhl-DET-NYI-2026-11-22', key: 'A', start: '2026-11-22T00:00:00Z', res: null },
    { title: 'Blue Jackets vs. Maple Leafs', outcome: 'Blue Jackets', market: 'ml', side: 'away', line: null, gid: 'nhl-TOR-CBJ-2026-11-22', key: 'A', start: '2026-11-22T00:00:00Z', res: null }], avg: 0.25, stake: 'under $1k', url: PM('x'), end: TODAY }] };
const X_TRACKED = [{ day: '2026-11-18', end: '2026-11-19', kind: 'single', wallet: WC, name: HOST_NAME, title: HOST_TITLE, outcome: 'Leipzig', price: 0.5, league: 'soccer', url: PM('x'), cond: '0xd', oi: 0, res: false }];
const withX = f => { const v = J(f); v.bettors.push(J(XB)); v.tracked.picks.push(...J(X_TRACKED)); return v; };
// V2: the tool's fixture and the hostile bettor; only one side (the Arsenal-Dortmund draw) is held by 2+ on 24 Nov
const V2 = withX(F0);
// V: also fixture-sharp-b on Western Michigan -6.5, so two sides are held by 2+ (the consensus copy parlay)
const V = withX(F0); V.bettors.find(b => b.wallet === W6).open.push({ ...J(B7.open.find(x => x.key === 'H6.5')), avg: 0.5, stake: 'under $1k' });
// ---------- the recs.json variant: three graded 'nextday' parlays ----------
const R = J(JSON.parse(FX('recs-2026-11-25.json')));
{ const d22 = R.days.find(d => d.day === '2026-11-22'), d23 = R.days.find(d => d.day === '2026-11-23'), clone = (P, id) => ({ ...J(P), id, tab: 'nextday' });
  d22.parlays.push(clone(d22.parlays.find(P => P.id === 'mp-exact1'), 'nd-exact1'));
  d23.parlays.push(clone(d23.parlays.find(P => P.id === 'sgp'), 'nd-sgp5'), clone(d23.parlays.find(P => P.id === 'mp-dog3'), 'nd-dog3'));
  // a won slip with a void leg (a player who didn't play): it comes off the slip
  d23.parlays.find(P => P.id === 'fs0').legs.push({ gid: 'nba-CHA-MEM-2026-11-24', key: 'P:void-player-pts~nba-CHA-MEM-2026-11-24:10', label: 'Void Player 10+ points', p: 0.6, res: 'void' }); }
// My Parlay Picks locked on this device for a day (myPicks reads it before building any)
const MP = day => ({ v: 1, day, tz: 'America/Los_Angeles', made: '2026-11-23T11:00:00Z', parlays: [{ id: 'dog3', title: 'Underdog moneylines · 3 legs', sub: 'fixture', need: 3, p: 0.1, legs: day === TODAY ? [
  { gid: 'soccer-BRE-EVE-2026-11-23', key: 'A', label: 'Everton win', p: 0.32, sport: 'soccer', comp: 'Premier League', home: 'BRE', away: 'EVE', start: '2026-11-23T20:00:00Z' },
  { gid: 'soccer-LEV-ELC-2026-11-23', key: 'A', label: 'Elche win', p: 0.3, sport: 'soccer', comp: 'La Liga', home: 'LEV', away: 'ELC', start: '2026-11-23T20:00:00Z' }] : [
  { gid: 'soccer-GAL-AVL-2026-11-24', key: 'H', label: 'GAL win', p: 0.36, sport: 'soccer', comp: 'Champions League', home: 'GAL', away: 'AVL', start: '2026-11-24T17:45:00Z' },
  { gid: 'soccer-FEY-FCP-2026-11-24', key: 'H', label: 'FEY win', p: 0.35, sport: 'soccer', comp: 'Champions League', home: 'FEY', away: 'FCP', start: '2026-11-24T20:00:00Z' }] }] });
// My Parlay Picks for today with a leg already missed (Portland lost at New York on 22 Nov, 97-96: the parlay is lost) and one with a
// player who has dropped off the board since the pick (ruled out: left out of the chance, as My Parlay Picks' own card does)
const LG = (gid, key, label, p, home, away, start, sport = 'soccer') => ({ gid, key, label, p, sport, comp: 'x', home, away, start });
const MP_LOST = { v: 1, day: TODAY, tz: 'America/Los_Angeles', made: '2026-11-23T11:00:00Z', parlays: [
  { id: 'dog3', title: 'Underdog moneylines · 3 legs', sub: 'fixture', need: 2, p: 0.1, legs: [LG('nba-NYK-POR-2026-11-22', 'A', 'POR win', 0.35, 'NYK', 'POR', '2026-11-22T00:30:00Z', 'nba'), LG('soccer-BRE-EVE-2026-11-23', 'DC1X', 'BRE or draw', 0.68, 'BRE', 'EVE', '2026-11-23T20:00:00Z')] },
  { id: 'mixed10', title: '10-leg mix · every sport and league', sub: 'fixture', need: 3, p: 0.1, legs: [LG('nba-CHA-MEM-2026-11-24', 'P:ghost-player-pts~nba-CHA-MEM-2026-11-24:10', 'Ghost Player 10+ points', 0.7, 'CHA', 'MEM', '2026-11-24T00:00:00Z', 'nba'),
    LG('soccer-LEV-ELC-2026-11-23', 'A', 'Elche win', 0.3, 'LEV', 'ELC', '2026-11-23T20:00:00Z'), LG('soccer-BRE-EVE-2026-11-23', 'A', 'Everton win', 0.32, 'BRE', 'EVE', '2026-11-23T20:00:00Z')] }] };
const json = body => async r => r.fulfill({ status: 200, contentType: 'application/json', body: typeof body === 'string' ? body : JSON.stringify(body) });
const routes = (m) => async pg => { for (const [rx, h] of m) await pg.route(rx, h); };

const conErr = [];
const watch = page => page.on('console', m => { if (m.type() === 'error' && /checker/i.test(m.text() + ((m.location() || {}).url || ''))) conErr.push(m.text()); });
const noHScroll = page => page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
const view = async (page, v) => { await page.click(`[data-ui-seg="ck-view|${v}"]`); await page.waitForSelector(`.ck-root[data-ck-view="${v}"]`, { timeout: 5000 }); };
const near = (a, b, e = 2e-6) => Math.abs(a - b) <= e;
const ALL_PAGE_ERRORS = [];

// ---------- 1. the main page: 390 px, My Parlay Picks for today, the variant bettors and records ----------
{
  const asked = [];
  const { page, errors, browser } = await open({ width: 390, tab: 'slate', notFound: ['mypicks.json'], init: { 'fm2.mypicks': MP(TODAY) },
    before: routes([[/\/fantasy2\.json(\?.*)?$/, json(V)], [/\/recs\.json(\?.*)?$/, json(R)]]) });
  watch(page); page.on('request', r => { if (/fantasy2\.json/.test(r.url())) asked.push(r.url()); });
  await page.waitForTimeout(400);
  let t = await page.evaluate(() => { const B = [...document.querySelectorAll('#tabs .tab[data-t]')].map(b => b.dataset.t), b = document.querySelector('#tabs [data-t="checker"]');
    let sep = b && b.previousElementSibling; while (sep && !sep.classList.contains('tsep')) sep = sep.previousElementSibling;
    return { i: B.indexOf('checker'), tr: B.indexOf('trending'), label: b && b.textContent.trim(), svg: !!(b && b.querySelector('svg')), group: sep && sep.dataset.g, need: window.__tiers ? __tiers.needOf('checker') : null }; });
  check('sidebar: Parlay Checker sits right after Trending in Safe Bets picks, with an icon; it needs Mid', t.i > 0 && t.i === t.tr + 1 && t.label === 'Parlay Checker' && t.svg && t.group === 'Safe Bets picks' && t.need === 2, JSON.stringify(t));
  check('fantasy2.json is not downloaded before the tab opens', asked.length === 0, asked.join(','));
  t = await page.evaluate(() => { SB.setMode('fantasy'); const r = !!document.querySelector('#tabs [data-t="checker"]'); SB.setMode('betting'); return { fant: r, bet: !!document.querySelector('#tabs [data-t="checker"]') }; });
  check('betting mode only: not listed in fantasy mode', !t.fant && t.bet, JSON.stringify(t));
  await page.evaluate(() => SB.goTab('checker', {}));
  await page.waitForSelector('.ck-root[data-ck-sharps="ok"]', { timeout: 20000 });
  check('opening the tab loads fantasy2.json once', asked.length === 1, String(asked.length));

  // --- Next day: the same kinds as My Parlay Picks, built for 24 Nov from 24 Nov games only
  t = await page.evaluate(day => {
    const C = __checker.cards(), B = SB.engine.buildPicks(day), want = B.parlays.filter(P => P.legs.length >= 2);
    return { day: __checker.day, skipped: __checker.skipped, ids: C.map(c => c.id), want: want.map(P => 'nd-' + P.id), empty: B.parlays.filter(P => P.legs.length < 2).map(P => P.id),
      same: want.every(P => { const c = C.find(x => x.id === 'nd-' + P.id); return c && c.legs.length === P.legs.length && c.legs.every((L, i) => L.gid === P.legs[i].gid && L.key === P.legs[i].key && Math.abs(L.p - P.legs[i].p) < 1e-3); }),
      days: [...new Set(C.flatMap(c => c.legs.map(L => SB.engine.dayOf(Date.parse(SB.gameById(L.gid).start)))))],
      shape: C.every(c => c.title && c.p > 0 && c.p < 1 && c.legs.every(L => L.gid && L.key && L.label && L.p > 0 && L.sport)),
      dom: C.every(c => !!document.querySelector(`#main [data-sim5="${c.id}"]`) && !!document.querySelector(`#main [data-savep="${c.id}"]`)),
      emptyTxt: (document.querySelector('[data-ck-empty]') || {}).textContent || '', note: document.querySelector('.ck-root').innerText };
  }, TOM);
  check('Next day: built for 24 Nov (not skipped), the same non-empty kinds as SB.engine.buildPicks', t.day === TOM && !t.skipped && t.ids.length >= 3 && t.ids.join() === t.want.join() && t.same, JSON.stringify({ ids: t.ids, want: t.want }));
  check('Next day: every leg of every card is on a 24 Nov game', t.days.length === 1 && t.days[0] === TOM, t.days.join());
  check('Next day: each card is the app\'s own card (500,000 runs, My Parlays), ids nd-<kind>, legs {gid,key,label,p,sport}', t.dom && t.shape && t.ids.every(id => /^nd-/.test(id)));
  check('Next day: the kinds with no games are named (no NBA on 24 Nov)', t.empty.includes('nba15') && /NBA player props/.test(t.emptyTxt), t.emptyTxt);
  check('Next day: the note says tomorrow\'s picks use today\'s prices and are rebuilt in the morning', /today's prices and injury report/.test(t.note) && /rebuilds tomorrow's My Parlay Picks in the morning/.test(t.note));
  t = await page.evaluate(() => ({ stale: (document.querySelector('[data-ck-stale]') || {}).innerText || '', titles: __checker.cards().map(c => ({ t: c.title, n: c.legs.length })) }));
  check('Next day: a feed not updated for a day is said above the cards (its prices may be out of date)', /The game feed hasn't updated since Sunday, Nov 22, 12:58 AM PT/.test(t.stale) && /may be out of date/.test(t.stale), t.stale.slice(0, 160));
  check('Next day: a card\'s title says the legs it has (a short "10-leg mix" with 2 legs is titled "2-leg mix")', t.titles.every(c => { const m = /(\d+)-leg|· (\d+) legs/.exec(c.t); return !m || +(m[1] || m[2]) === c.n; }), JSON.stringify(t.titles));

  // --- the sharps on 24 Nov's games: our chance vs the price paid, recomputed here
  const nd = await page.evaluate(() => [...document.querySelectorAll('[data-ck-nd]')].map(li => ({ id: li.dataset.ckNd, st: li.dataset.ckSt, p: li.dataset.ckP === '' ? null : +li.dataset.ckP, flag: li.dataset.ckFlag === '1', txt: li.innerText })));
  // the fixture feed's NBA and NHL games these picks are on carry no prices (no model fit): "no model price"
  const UNPRICED = ['nba-HOU-LAC-2026-11-24', 'nba-CHA-MEM-2026-11-24', 'nba-TOR-MIL-2026-11-24', 'nba-PHI-POR-2026-11-24', 'nhl-EDM-VGK-2026-11-25'];
  const oracle = await page.evaluate(UP => {
    const g = id => SB.gameById(id), out = {};
    // the engine keys tools/fantasy2.py wrote (and the hostile bettor's moneyline)
    for (const [id, k] of [['soccer-ARS-BVB-2026-11-24', 'D'], ['ncaaf-WMU-M-OH-2026-11-25', 'H6.5'], ['soccer-BRE-EVE-2026-11-23', 'DCX2'], ['soccer-SLO-RBB-2026-11-24', 'A']]) out[`${id}|${k}`] = SB.p1(g(id), k);
    // off the engine's ladder: the game's own model (the exact score grid, the 100,000 simulations)
    { const Og = SB.outcomes(g('soccer-GAL-AVL-2026-11-24')); let s = 0; for (let i = 0; i < Og.n; i++) if (Og.h[i] + Og.a[i] > 5.5) s += Og.p[i]; out['soccer-GAL-AVL-2026-11-24|over5.5'] = s; }
    { const S = SB.simGame(g('ncaaf-EMU-KENT-2026-11-25')); let w = 0; for (let i = 0; i < S.N; i++) if (-S.mg[i] + 10.5 > 0) w++; out['ncaaf-EMU-KENT-2026-11-25|away10.5'] = w / S.N; }
    out.unpriced = UP.every(id => g(id) && !SB.fit(g(id)));
    return out;
  }, UNPRICED);
  check('the fixture feed: the NBA / NHL games the tool\'s picks are on have no prices (so those picks have no model price)', oracle.unpriced);
  const byW = Object.fromEntries(V.bettors.map(b => [b.wallet, b.open]));
  const expect = x => { if (!x.gid) return { st: 'nofeed' }; if (UNPRICED.includes(x.gid) || x.market === 'prop' || (x.market === 'total' && x.league === 'ncaaf')) return { st: 'noprice' };
    return { st: 'ok', p: oracle[x.key ? `${x.gid}|${x.key}` : `${x.gid}|${x.side}${Math.abs(x.line)}`] }; };
  let ok = true, info = '', nFlag = 0, nNo = 0;
  const fmtLA = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }), onTom = x => !!x.start && fmtLA.format(new Date(x.start)) === TOM;
  const wantNd = [], wantOut = []; for (const [w, L] of Object.entries(byW)) L.forEach((x, i) => { if (onTom(x)) (x.gid ? wantNd : wantOut).push(`${w}|${i}`); });
  const ndOut = nd.filter(r => r.st === 'nofeed'); nd.splice(0, nd.length, ...nd.filter(r => r.st !== 'nofeed'));
  for (const r of nd) {
    const k = r.id.lastIndexOf('|'), w = r.id.slice(0, k), i = +r.id.slice(k + 1), x = byW[w] && byW[w][i], e = x ? expect(x) : null;
    if (!e) { ok = false; info += `unknown ${r.id}; `; continue; }
    if (r.st !== e.st) { ok = false; info += `${x.title} st ${r.st} vs ${e.st}; `; continue; }
    if (e.st === 'ok') { if (!(e.p > 0) || !near(r.p, e.p)) { ok = false; info += `${x.title} p ${r.p} vs ${e.p}; `; } const fl = x.avg - e.p >= 0.03 - 1e-9; if (fl !== r.flag) { ok = false; info += `${x.title} flag ${r.flag}; `; } if (fl) nFlag++;
      if (fl !== /We rate this below what they paid/.test(r.txt)) { ok = false; info += `${x.title} flag text; `; } }
    else { nNo++; if (!/no model price/.test(r.txt)) { ok = false; info += `${x.title} says ${r.txt.slice(0, 80)}; `; } }
  }
  check('sharps on 24 Nov: every feed pick that day is listed (today\'s and unmatched ones are not)', nd.length === wantNd.length && wantNd.length >= 8 && wantNd.every(id => nd.some(r => r.id === id)), `${nd.length} vs ${wantNd.length}: ${nd.map(r => r.id.slice(-12)).join(',')}`);
  check('sharps: our chance = SB.p1 on the tool\'s engine key, or the model\'s own share (other spreads / totals), recomputed here', ok, info.slice(0, 400));
  check('sharps: the flag appears exactly when ours is 3+ points under the price paid (some flagged, some not)', ok && nFlag >= 2 && nFlag < nd.length - nNo, `${nFlag} flagged`);
  const noP = nd.filter(r => r.st === 'noprice');
  check('sharps: a game the feed hasn\'t priced, a total with no game line in the feed and a player the engine lacks say "no model price"', noP.length === 3 && noP.every(r => /no model price/.test(r.txt)) && noP.some(r => /no game total in the feed/.test(r.txt)) && noP.some(r => /in the feed without prices yet/.test(r.txt)), JSON.stringify(noP.map(r => r.txt.slice(-80))));
  check('sharps: their picks for 24 Nov that aren\'t in the feed are listed apart, as "not in the feed: no model price"', ndOut.length === wantOut.length && wantOut.length === 1 && ndOut.every(x => wantOut.includes(x.id) && /not in the feed: no model price/.test(x.txt)), JSON.stringify(ndOut).slice(0, 200));
  // the tool and the tab agree on what each pick is
  t = await page.evaluate(B => { const bad = []; let n = 0, own = 0;
    for (const b of B) for (const x of [...b.open, ...(b.combos || []).flatMap(c => c.legs)]) {
      if (!x.key) continue; n++;
      const g = SB.gameById(x.gid); if (!g || !SB.marketsFor(g).some(m => m.key === x.key)) { bad.push(`${x.title}: ${x.key} is not an engine market`); continue; }
      if (x.market === 'other' || !SB.fit(g)) continue;
      own++; const r = __checker.priceOf({ ...x, key: null }); if (r.key !== x.key) bad.push(`${x.title}: ${x.key} vs ${r.key}`);
    }
    return { n, own, bad }; }, F0.bettors);
  check('the engine keys tools/fantasy2.py wrote are the engine\'s own markets for those games, and the tab\'s own reading of market / side / line gives the same key', t.n >= 10 && t.own >= 5 && !t.bad.length, JSON.stringify(t).slice(0, 300));
  // what each kind of pick is priced as, on the engine
  t = await page.evaluate(() => {
    const C = window.__checker, g = id => SB.gameById(id), P = x => C.priceOf(x), out = {};
    // both teams to score (the tool's key BTTS / BTTSN): the engine's BTTS, never the home win
    const ars = g('soccer-ARS-BVB-2026-11-24');
    out.btts = { y: P({ title: 'Arsenal FC vs. BV Borussia 09 Dortmund: Both Teams to Score', outcome: 'Yes', market: 'other', side: null, gid: ars.id, key: 'BTTS' }), n: P({ title: 'x', outcome: 'No', market: 'other', side: null, gid: ars.id, key: 'BTTSN' }),
      want: SB.p1(ars, 'BTTS'), wantN: SB.p1(ars, 'BTTSN'), home: SB.p1(ars, 'H') };
    // a threes prop (stat '3pm', the real question "<Player>: 3-Pointers Made O/U 1.5") has no model price, with or without the stat;
    // "Points O/U" with no stat is points
    const nba = SB.DATA.players.find(p => p.gid === 'nba-CHA-MEM-2026-11-24' && p.stat === 'pts' && p.status === 'active');
    out.threes = [P({ title: `${nba.name}: 3-Pointers Made O/U 1.5`, outcome: 'Yes', market: 'prop', side: 'over', player: nba.name, stat: '3pm', line: 1.5, gid: nba.gid }),
      P({ title: `${nba.name}: 3-Pointers Made O/U 1.5`, outcome: 'Over', market: 'prop', side: 'over', player: nba.name, line: 1.5, gid: nba.gid })].map(r => r.st);
    const pts = P({ title: `${nba.name}: Points O/U 9.5`, outcome: 'Over', market: 'prop', side: 'over', player: nba.name, line: 9.5, gid: nba.gid });
    out.pts = { key: pts.key, p: pts.p, want: SB.p1(g(nba.gid), `P:${nba.id}:10`) };
    // NFL props: receiving / rushing / passing yards and catches, over and under, priced on the engine's own player line
    out.nfl = [['recYds', 'recyd', 'Receiving Yards'], ['rushYds', 'ryd', 'Rushing Yards'], ['passYds', 'pyd', 'Passing Yards'], ['rec', 'rec', 'Receptions']].map(([st, es, words]) => {
      const pl = SB.DATA.players.find(p => p.stat === es && p.status === 'active' && g(p.gid) && g(p.gid).sport === 'nfl' && SB.engine.playerById(p.id) && SB.engine.playerLegs(p).length); if (!pl) return { st, none: true };
      const L = SB.engine.playerLegs(pl)[0].thr - 0.5, o = P({ title: `${pl.name}: ${words} O/U ${L}`, outcome: 'Over', market: 'prop', side: 'over', player: pl.name, stat: st, line: L, gid: pl.gid }),
        u = P({ title: `${pl.name}: ${words} O/U ${L}`, outcome: 'Under', market: 'prop', side: 'under', player: pl.name, stat: st, line: L, gid: pl.gid });
      return { st, o: o.st, ok: o.key === `P:${pl.id}:${Math.floor(L) + 1}` && Math.abs(o.p - SB.p1(g(pl.gid), o.key)) < 1e-9, u: u.key === `U:${pl.id}:${L}` && Math.abs(u.p - SB.p1(g(pl.gid), u.key)) < 1e-9 };
    });
    // a parlay of a win and an off-ladder cover on the same college game: one share of the same runs (a cover implies the win)
    const ms = g('ncaaf-MISS-MSST-2026-11-27'), S = SB.simGame(ms); let w = 0; for (let i = 0; i < S.N; i++) if (S.mg[i] > 7.5) w++;
    const cm = C.comboPrice({ legs: [{ title: 'Ole Miss', outcome: 'Ole Miss', market: 'ml', side: 'home', gid: ms.id, key: 'H' }, { title: 'Spread: Ole Miss (-7.5)', outcome: 'Ole Miss', market: 'spread', side: 'home', line: -7.5, gid: ms.id, key: null }] });
    out.margin = { p: cm.p, want: w / S.N, indep: SB.p1(ms, 'H') * w / S.N };
    // soccer: a win and an off-ladder total on one game, on the exact score grid; plus a leg on another game priced together
    const ga = g('soccer-GAL-AVL-2026-11-24'), O = SB.outcomes(ga); let s = 0; for (let i = 0; i < O.n; i++) if (O.h[i] > O.a[i] && O.h[i] + O.a[i] > 5.5) s += O.p[i];
    const cs = C.comboPrice({ legs: [{ title: 'GAL', outcome: 'Galatasaray', market: 'ml', side: 'home', gid: ga.id, key: 'H' }, { title: 'O/U 5.5', outcome: 'Over', market: 'total', side: 'over', line: 5.5, gid: ga.id, key: null },
      { title: 'Draw', outcome: 'Yes', market: 'ml', side: 'draw', gid: ars.id, key: 'D' }] });
    out.soccer = { p: cs.p, want: s * SB.parlayProb([{ gid: ars.id, key: 'D' }]).p };
    // a pick with no feed game and no start goes under its slug's game date, as tools/fantasy2.py files it (not Polymarket's UTC end date)
    out.day = C.pickDay({ gid: null, start: null, date: '2026-11-23', end: '2026-11-24' });
    return out;
  });
  check('a both-teams-to-score pick is priced as BTTS / BTTSN on the engine, not as the home win', t.btts.y.st === 'ok' && t.btts.y.key === 'BTTS' && near(t.btts.y.p, t.btts.want) && t.btts.n.key === 'BTTSN' && near(t.btts.n.p, t.btts.wantN) && Math.abs(t.btts.want - t.btts.home) > 0.01, JSON.stringify(t.btts).slice(0, 300));
  check('a threes prop ("3-Pointers Made O/U", stat 3pm or none) has no model price; "Points O/U" with no stat is his points line', t.threes.every(x => x === 'noprice') && !!t.pts.key && near(t.pts.p, t.pts.want), JSON.stringify([t.threes, t.pts]));
  check('NFL props (receiving, rushing and passing yards, catches) are priced on the engine\'s player line, over (P:id:L+1) and under (U:id:L)', t.nfl.length === 4 && t.nfl.every(x => !x.none && x.o === 'ok' && x.ok && x.u), JSON.stringify(t.nfl));
  check('a Polymarket parlay with a win and an off-ladder cover on one game is one share of the same 100,000 runs (not multiplied as unlinked)', near(t.margin.p, t.margin.want, 1e-9) && Math.abs(t.margin.p - t.margin.indep) > 0.02, JSON.stringify(t.margin));
  check('soccer: a win and an off-ladder total on one game are one share of the score grid, times the other game\'s leg', near(t.soccer.p, t.soccer.want, 1e-9), JSON.stringify(t.soccer));
  check('a pick with no feed game or start is filed under its slug\'s game date (2026-11-23), not Polymarket\'s UTC end date', t.day.d === '2026-11-23', JSON.stringify(t.day));

  // --- the copy parlay: consensus sides on feed games, holders named and linked
  t = await page.evaluate(() => { const C = __checker.copyParlay('2026-11-24'), T = SB.engine.card('ck-copy');
    return { mode: C && C.mode, legs: C ? C.legs.map(L => L.gid + '|' + L.key) : [], inFeed: C ? C.legs.every(L => !!SB.gameById(L.gid)) : false, p: C && C.p, pp: C ? SB.parlayProb(C.legs.map(L => ({ gid: L.gid, key: L.key }))).p : 0,
      card: !!document.querySelector('[data-ck-copy] [data-sim5="ck-copy"]'), cardLegs: T ? T.legs.map(L => L.gid + '|' + L.key) : [],
      rows: [...document.querySelectorAll('[data-ck-copyleg]')].map(li => ({ k: li.dataset.ckCopyleg, txt: li.innerText, links: [...li.querySelectorAll('a')].map(a => ({ href: a.getAttribute('href'), t: a.textContent })) })) }; });
  const HOLD = { 'soccer-ARS-BVB-2026-11-24|D': [B5, B6], 'ncaaf-WMU-M-OH-2026-11-25|H6.5': [B7, B6] };
  check('copy parlay: the two sides 2 followed bettors hold on 24 Nov (the Arsenal-Dortmund draw, Western Michigan -6.5), feed legs only, priced by our model', t.mode === 'consensus' && t.legs.slice().sort().join() === Object.keys(HOLD).sort().join() && t.inFeed && near(t.p, t.pp) && t.card && t.cardLegs.length === 2, JSON.stringify(t).slice(0, 300));
  check('copy parlay: each leg names who holds it, linked to their Polymarket profiles', t.rows.length === 2 && t.rows.every(r => /held by/.test(r.txt) && r.links.length === 2 && HOLD[r.k].every(b => r.links.some(a => a.t.startsWith(b.name) && a.href === `https://polymarket.com/profile/${b.wallet}`))), JSON.stringify(t.rows).slice(0, 300));
  // --- a swap on a next-day card shows in __checker.cards() (the contract with tools/recs.mjs)
  const sid = (await page.evaluate(() => __checker.cards().find(c => /dog3|mixed10/.test(c.id)) || __checker.cards()[0])).id;
  const before = await page.evaluate(id => __checker.cards().find(c => c.id === id).legs[0], sid);
  await page.click(`[data-sub="${sid}|0"]`); await page.waitForSelector('[data-subuse]', { timeout: 5000 });
  await page.click(`[data-subuse^="${sid}|0|"]`); await page.waitForTimeout(300);
  t = await page.evaluate(id => { const c = __checker.cards().find(x => x.id === id), L = c.legs[0]; return { L, day: SB.engine.dayOf(Date.parse(SB.gameById(L.gid).start)), swapped: !!document.querySelector(`#main [data-unsub="${id}|0"]`), view: document.querySelector('.ck-root').dataset.ckView }; }, sid);
  check('a swap on a next-day card: cards() returns the swapped leg (still a 24 Nov game), the card shows the undo', (t.L.gid !== before.gid || t.L.key !== before.key) && t.day === TOM && t.swapped && t.view === 'next', JSON.stringify({ before, after: t.L }).slice(0, 300));

  // --- Ours vs theirs
  await view(page, 'check');
  t = await page.evaluate(() => ({ ours: [...document.querySelectorAll('[data-ck-ours]')].map(a => a.dataset.ckOurs), nd: __checker.cards().map(c => c.id) }));
  check('before the games, ours: today\'s My Parlay Picks and every next-day parlay', t.ours.includes('mp-dog3') && t.nd.every(id => t.ours.includes(id)) && t.ours.length === t.nd.length + 1, t.ours.join());
  // the swap made above stays in cards() (what a snapshot would read), but Ours shows the parlay as the app made it, as it does for
  // My Parlay Picks: the same list whether or not the Next day view was drawn since the last data load
  t = await page.evaluate(id => { const o = __checker.oursOpen().find(x => x.id === id), shown = () => [...document.querySelectorAll(`[data-ck-ours="${id}"] .ck-legs li span`)].map(x => x.textContent);
    const a = { leg: o && o.legs[0].L, shown: shown() }; __fm2.refreshTick && __fm2.refreshTick(); return { ...a, after: __checker.oursOpen().find(x => x.id === id).legs[0].L, swapped: __checker.cards().find(c => c.id === id).legs[0] }; }, sid);
  check('Ours vs theirs: a next-day parlay shows its own legs (not the swap made on this device), before and after a data refresh', !!t.leg && t.leg.gid === before.gid && t.leg.key === before.key && t.after.gid === before.gid && t.after.key === before.key &&
    (t.swapped.gid !== before.gid || t.swapped.key !== before.key), JSON.stringify({ before, t }).slice(0, 300));
  t = await page.evaluate(() => (document.querySelector('.ck-root[data-ck-view="check"] [data-ck-stale]') || {}).innerText || '');
  check('Ours vs theirs: a feed not updated for a day is said at the top of "before the games" (every chance, gap and flag may be out of date)', /The game feed hasn't updated since Sunday, Nov 22, 12:58 AM PT/.test(t) && /Every chance below/.test(t) && /may be out of date/.test(t), t.slice(0, 200));
  const pk = await page.evaluate(() => [...document.querySelectorAll('[data-ck-pick]')].map(li => ({ id: li.dataset.ckPick, st: li.dataset.ckSt, p: li.dataset.ckP === '' ? null : +li.dataset.ckP, flag: li.dataset.ckFlag === '1', txt: li.innerText })));
  ok = true; info = '';
  for (const r of pk) { const k = r.id.lastIndexOf('|'), w = r.id.slice(0, k), i = +r.id.slice(k + 1), x = byW[w] && byW[w][i], e = x && expect(x);
    if (!e || r.st !== e.st || (e.st === 'ok' && (!near(r.p, e.p) || r.flag !== (x.avg - e.p >= 0.03 - 1e-9)))) { ok = false; info += `${r.id.slice(-6)} ${r.st} ${r.p}; `; } }
  // the tool's "No" on Brentford winning (a double chance, key DCX2), a 23 Nov game: priced on our model, the gap to the 58¢ paid
  const breI = B7.open.findIndex(x => x.key === 'DCX2'), bre = pk.find(r => r.id === `${W7}|${breI}`), breD = oracle['soccer-BRE-EVE-2026-11-23|DCX2'] - B7.open[breI].avg;
  check('before the games, theirs: today\'s and tomorrow\'s picks with our chance, the gap and the flag (recomputed)', ok && pk.length === V.bettors.reduce((a, b) => a + b.open.length, 0), info.slice(0, 300));
  check('before the games, theirs: a "No" on a soccer win is priced as its double chance (the tool\'s DCX2), with the gap to the price paid', bre && bre.st === 'ok' && near(bre.p, oracle['soccer-BRE-EVE-2026-11-23|DCX2']) && bre.txt.includes(`${breD >= 0 ? '+' : '−'}${Math.abs(Math.round(breD * 100))} pts vs their price`), JSON.stringify(bre).slice(0, 200));
  t = await page.evaluate(() => ({ rows: [...document.querySelectorAll('[data-ck-combo]')].map(li => ({ id: li.dataset.ckCombo, k: +li.dataset.ckK, n: +li.dataset.ckN, p: li.dataset.ckP === '' ? null : +li.dataset.ckP, flag: li.dataset.ckFlag === '1', txt: li.innerText })),
    a: SB.parlayProb([{ gid: 'soccer-ARS-BVB-2026-11-24', key: 'H' }, { gid: 'soccer-SLO-RBB-2026-11-24', key: 'A' }]).p,
    b: SB.parlayProb([{ gid: 'soccer-RMA-PSV-2026-11-24', key: 'O2.5' }, { gid: 'soccer-MCI-NAP-2026-11-24', key: 'H' }, { gid: 'soccer-ARS-BVB-2026-11-24', key: 'H2' }]).p }));
  const ca = t.rows.find(c => c.id === `${WC}|0`), cb = t.rows.find(c => c.id === `${W5}|0`), cc = t.rows.find(c => c.id === `${W6}|0`), cbAvg = B5.combos[0].avg;
  check('a Polymarket parlay partly in the feed: our joint chance on the legs we price (SB.parlayProb), saying it covers only those', ca && ca.k === 2 && ca.n === 3 && near(ca.p, t.a) && /covers only the 2 of 3 legs our model prices/.test(ca.txt) && !ca.flag && !/vs their price/.test(ca.txt), JSON.stringify(ca).slice(0, 200));
  check('the tool\'s 3-leg Champions League parlay (every leg in the feed): joint chance, gap and flag against its price', cb && cb.k === 3 && cb.n === 3 && near(cb.p, t.b) && cb.flag === (cbAvg - t.b >= 0.03 - 1e-9) && /vs their price/.test(cb.txt), JSON.stringify(cb).slice(0, 200));
  check('a Polymarket parlay with no priced leg (one on an unpriced feed game, one not in the feed) says so, with no chance', cc && cc.k === 0 && cc.n === 2 && cc.p === null && /no leg has a model price yet: no model price/.test(cc.txt), JSON.stringify(cc).slice(0, 200));
  t = await page.evaluate(W => { const b = __checker.data.bettors.find(x => x.wallet === W), C = __checker.comboPrice(b.combos[1]); return { done: C.done, n: C.n, k: C.k, lost: C.lost, row: !!document.querySelector(`[data-ck-combo="${CSS.escape(W)}|1"]`) }; }, WC);
  check('a Polymarket parlay whose games are all over (not resolved yet) is not under "before the games" (no "model price yet" wording); its legs count as over', !t.row && t.done === 2 && t.n === 2 && t.k === 0 && !t.lost, JSON.stringify(t));

  // after the games: ours from recs.json, theirs from tracked, newest first, the leg that broke each
  const res = await page.evaluate(() => { const L = () => [...document.querySelectorAll('.ck-res')].map(li => ({ who: li.dataset.ckRes, r: li.dataset.ckR, txt: li.innerText })); const a = L();
    for (let i = 0; i < 10; i++) { const more = document.querySelector('[data-ck-more]'); if (!more) break; more.click(); } return { first: a, all: L(), list: __checker.results() }; });
  const wantOurs = R.days.filter(d => d.day <= TODAY).flatMap(d => d.parlays.filter(P => P.result === 'won' || P.result === 'lost').map(P => ({ ...P, day: d.day })));
  const wantTheirs = V.tracked.picks.filter(p => p.res === true || p.res === false || p.res === 'void');
  const days = res.list.map(x => x.day);
  check('after the games: every graded parlay of ours and settled pick of theirs (void ones too), newest first, 20 at a time', res.first.length === 20 && res.all.length === wantOurs.length + wantTheirs.length && days.every((d, i) => i === 0 || days[i - 1] >= d), `${res.first.length} / ${res.all.length} vs ${wantOurs.length}+${wantTheirs.length}`);
  ok = true; info = '';
  for (const P of wantOurs.filter(P => P.result === 'lost')) { const r = res.list.find(x => x.who === 'ours' && x.id === P.id && x.day === P.day); const miss = P.legs.filter(L => L.res === false).map(L => L.label);
    if (!r || miss.some(m => !r.broke.some(b => b.startsWith(m)))) { ok = false; info += `${P.day} ${P.id}; `; } }
  const nug = res.all.find(x => x.who === 'theirs' && /Nuggets/.test(x.txt));
  check('after the games: each lost one names the leg(s) that broke it (ours and their parlays)', ok && nug && nug.r === 'lost' && /Broke on: Nuggets \(Nuggets vs\. Rockets\)/.test(nug.txt), info.slice(0, 300));
  t = await page.evaluate(() => { const bad = [], R = __checker.results().filter(r => r.who === 'ours');
    for (const r of R) { const d = SB.DATA.recs.days.find(x => x.day === r.day), P = d && d.parlays.find(x => x.id === r.id); if (!P || r.title !== __pastslips.titleOf(P)) bad.push(r.day + ' ' + r.id); }
    const raw = R.filter(r => { const P = SB.DATA.recs.days.find(x => x.day === r.day).parlays.find(x => x.id === r.id); return P.title === P.id; });
    return { bad, raw: raw.length, named: raw.every(r => r.title !== r.id), eg: raw.slice(0, 3).map(r => r.id + ' = ' + r.title) }; });
  check('after the games: our parlays are named as Past Slips names them (recs.json titles some by id: "fs0" is "NBA props slip 1")', !t.bad.length && t.raw > 0 && t.named, JSON.stringify(t).slice(0, 200));
  // an open leg list stays open, and the focused control keeps focus, when the page is drawn again (a refresh, Show more)
  t = await page.evaluate(() => { const d = document.querySelector('[data-ck-det]'), id = d.dataset.ckDet, sm = d.querySelector('summary'); sm.focus(); sm.click(); const was = d.open;
    SB.render(); const d2 = document.querySelector(`[data-ck-det="${CSS.escape(id)}"]`), a = document.activeElement;
    return { was, now: !!d2 && d2.open, fresh: d2 !== d, focus: !!d2 && a === d2.querySelector('summary'), body: a === document.body }; });
  check('a redraw keeps an open leg list open and keyboard focus on the same control (its summary)', t.was && t.now && t.fresh && t.focus && !t.body, JSON.stringify(t));
  const fsv = res.list.find(x => x.who === 'ours' && x.id === 'fs0' && x.day === '2026-11-23'), fsvT = (res.all.find(x => x.who === 'ours' && /^✓ won/.test(x.txt) && /\(1 void, off the slip\)/.test(x.txt)) || {}).txt || '';
  check('after the games: a void leg of ours comes off the slip ("3 of 3 legs hit (1 void, off the slip)"), as for theirs', !!fsv && fsv.n === 3 && fsv.hit === 3 && fsv.vd === 1 && /3 of 3 legs hit \(1 void, off the slip\)/.test(fsvT), JSON.stringify(fsv).slice(0, 200) + fsvT.slice(0, 120));
  const tw2 = res.all.find(x => x.who === 'theirs' && /Twente/.test(x.txt)), vleg = res.all.find(x => x.who === 'theirs' && x.r === 'won' && /void, off the slip/.test(x.txt));
  check('after the games: a void single shows as void, and a parlay won with a void leg counts that leg off the slip', tw2 && tw2.r === 'void' && /– void/.test(tw2.txt) && vleg && /1 of 1 legs hit \(1 void, off the slip\)/.test(vleg.txt), JSON.stringify([tw2, vleg]).slice(0, 300));

  // track record, side by side, recomputed here
  const rec = await page.evaluate(() => ({ ours: [...document.querySelectorAll('[data-ck-kind]')].map(tr => ({ k: tr.dataset.ckKind, n: +tr.dataset.ckN, won: +tr.dataset.ckWon, legs: +tr.dataset.ckLegs, hit: +tr.dataset.ckHit, exp: +tr.dataset.ckExp, txt: tr.innerText })),
    theirs: [...document.querySelectorAll('[data-ck-tb]')].map(tr => ({ w: tr.dataset.ckTb, n: +tr.dataset.ckN, won: +tr.dataset.ckWon, vd: +tr.dataset.ckVoid, per: tr.dataset.ckPer === '' ? null : +tr.dataset.ckPer, cn: +tr.dataset.ckCn, cwon: +tr.dataset.ckCwon, txt: tr.innerText, links: [...tr.querySelectorAll('a')].map(a => a.getAttribute('href')) })),
    root: document.querySelector('.ck-root').innerText }));
  const KN = { picks: 'My Parlay Picks', fantasy: 'Fantasy Parlay', props: 'NBA Props', upsets: 'Upset Parlays', pattern: 'Weekend Patterns', nextday: 'Next day parlays' };
  // Trending's cards are all saved as tab 'picks': only mp-* are My Parlay Picks ('trend-mixed' is Trending's parlay of the day)
  const KO = P => (P.tab === 'nextday' || /^nd-/.test(P.id) ? KN.nextday : P.tab === 'picks' ? (/^mp-/.test(P.id) ? KN.picks : P.id === 'trend-mixed' ? 'Trending parlay of the day' : 'Other') : KN[P.tab] || 'Other');
  const want = {}; for (const d of R.days) { if (d.day > TODAY || d.day <= '2026-10-24') continue; for (const P of d.parlays) { const k = KO(P), x = want[k] || (want[k] = { n: 0, won: 0, legs: 0, hit: 0, exp: 0 });
    if (P.result === 'won' || P.result === 'lost') { x.n++; if (P.result === 'won') x.won++; } for (const L of P.legs) if (L.res === true || L.res === false) { x.legs++; if (L.res) x.hit++; x.exp += L.p > 0 && L.p < 1 ? L.p : 0; } } }
  ok = Object.keys(want).filter(k => want[k].n || want[k].legs).length === rec.ours.length; info = '';
  for (const r of rec.ours) { const w = want[r.k]; if (!w || w.n !== r.n || w.won !== r.won || w.legs !== r.legs || w.hit !== r.hit || Math.abs(w.exp - r.exp) > 1e-3 || !r.txt.includes(`${w.won} of ${w.n}`) || !r.txt.includes(`${w.hit} of ${w.legs}`) || (r.n < 20) !== /small sample/.test(r.txt)) { ok = false; info += `${r.k} ${JSON.stringify(r)} vs ${JSON.stringify(w)}; `; } }
  check('track record, ours: by kind, parlays won / graded, legs hit vs expected (sum of p), recomputed from recs.json', ok && rec.ours.some(r => r.k === 'Next day parlays' && r.n === 3 && r.won === 1), info.slice(0, 400));
  { const mp = rec.ours.find(r => r.k === 'My Parlay Picks'); let legs = 0; for (const d of R.days) if (d.day <= TODAY) for (const P of d.parlays) if (P.tab === 'picks' && /^mp-/.test(P.id)) for (const L of P.legs) if (L.res === true || L.res === false) legs++;
    check('track record, ours: My Parlay Picks count only the mp-* parlays (Trending\'s parlay of the day, saved under the same tab, is its own row)', !!mp && mp.legs === legs && rec.ours.some(r => r.k === 'Trending parlay of the day'), JSON.stringify({ mp, legs })); }
  { const up = rec.ours.find(r => r.k === 'Upset Parlays');
    check('track record, ours: Upset Parlays\' "expected" is labelled as Polymarket prices (what they save), not our model', !!up && /Polymarket prices, not our model/.test(up.txt) && /Upset Parlays save Polymarket's prices/.test(rec.root), up && up.txt); }
  // theirs: won / decided, void apart; money at one share each (a win pays 1, a void single its `pay`, a void parlay its price)
  const tw = {}; for (const p of V.tracked.picks) { const x = tw[p.wallet] || (tw[p.wallet] = { n: 0, won: 0, vd: 0, st: 0, ret: 0, cn: 0, cwon: 0 }), combo = p.kind === 'combo';
    if (p.res === 'void') { x.vd++; x.st += p.price; x.ret += combo ? p.price : p.pay; } else if (p.res === true || p.res === false) { x.n++; x.st += p.price; if (p.res) { x.won++; x.ret += 1; } if (combo) { x.cn++; if (p.res) x.cwon++; } } }
  ok = rec.theirs.length === Object.keys(tw).length; info = '';
  for (const r of rec.theirs) { const w = tw[r.w], per = w && (w.ret - w.st) / w.st; if (!w || r.n !== w.n || r.won !== w.won || r.vd !== w.vd || r.cn !== w.cn || r.cwon !== w.cwon || Math.abs(r.per - per) > 1e-4 || !/small sample/.test(r.txt) || (w.vd > 0) !== new RegExp(`\\(${w.vd} void\\)`).test(r.txt)) { ok = false; info += `${r.w.slice(0, 8)} ${JSON.stringify(r).slice(0, 120)}; `; } }
  const ra = rec.theirs.find(r => r.w === W6);
  check('track record, theirs: won / decided (void apart), profit per $1 at their prices, parlays won / decided, small samples labelled (recomputed from tracked)', ok && ra && ra.n === 2 && ra.won === 2 && ra.vd === 1 && /\+\$1\.14/.test(ra.txt) && ra.links[0] === `https://polymarket.com/profile/${W6}`, info.slice(0, 300));
  ok = true; info = '';
  for (const [w, bb] of Object.entries(F0.tracked.byBettor)) { const r = rec.theirs.find(x => x.w === w), per = (bb.returned - bb.staked) / bb.staked;
    if (!r || Math.abs(r.per - per) > 1e-4 || r.won !== bb.won + bb.combos.won || r.n !== bb.won + bb.lost + bb.combos.won + bb.combos.lost || r.vd !== bb.void + bb.combos.void) { ok = false; info += `${w.slice(-4)} ${JSON.stringify(r).slice(0, 100)} vs ${JSON.stringify(bb)}; `; } }
  check('track record, theirs: the same money, wins and voids as tools/fantasy2.py\'s tracked.byBettor', ok && Object.keys(F0.tracked.byBettor).length === 3, info.slice(0, 400));
  check('the honest labels: not the same bet, past results, small samples; never "guaranteed", "lock" or "due"', /aren't the same bet: compare hit rate against the price, not wins/.test(rec.root) && /Past results don't make the next pick safe/.test(rec.root) && /Under 20 settled is a small sample/.test(rec.root) && !/guaranteed|\block\b|\bdue\b/i.test(rec.root));

  // escaping and links
  t = await page.evaluate(() => { const root = document.querySelector('.ck-root'); return { pwned: window.__pwned || null, tags: root.querySelectorAll('img,script').length, imgTxt: root.innerText.includes('<img src=x onerror='), scriptTxt: root.innerText.includes('<script>window.__pwned=2</script>'),
    links: [...root.querySelectorAll('a')].map(a => ({ h: a.getAttribute('href'), t: a.target, r: a.rel })), attrs: [...root.querySelectorAll('[onmouseover],[onerror]')].length }; });
  check('hostile usernames and titles are shown as text, never run', !t.pwned && t.tags === 0 && t.imgTxt && t.scriptTxt && t.attrs === 0, JSON.stringify({ ...t, links: t.links.length }));
  check('links go only to https://polymarket.com, open in a new tab with noopener noreferrer', t.links.length > 5 && t.links.every(a => /^https:\/\/(www\.)?polymarket\.com\//.test(a.h) && a.t === '_blank' && /noopener/.test(a.r) && /noreferrer/.test(a.r)) && !t.links.some(a => /evil|javascript/.test(a.h)), JSON.stringify(t.links.filter(a => !/^https:\/\/polymarket\.com\//.test(a.h))).slice(0, 200));
  let s = await noHScroll(page);
  check('390px Ours vs theirs: no horizontal scroll', s.sw <= s.cw, JSON.stringify(s));
  await view(page, 'next'); s = await noHScroll(page);
  check('390px Next day: no horizontal scroll', s.sw <= s.cw, JSON.stringify(s));

  // the records wiring in index.html, Chat's types and Past Slips
  t = await page.evaluate(() => {
    const h = __fm2.recsHTML(), Ls = SB.engine.lessons(), n = Ls.reduce((a, x) => a + x.n, 0);
    let want = 0; for (const d of SB.DATA.recs.days) for (const P of d.parlays) { if (P.tab === 'fantasy2' || P.tab === 'nextday' || /^(f2|nd)-/.test(P.id)) continue; for (const L of P.legs) if (L.res === true || L.res === false) want++; }
    // the last graded day's grid: the next-day copies (saved with My Parlay Picks' titles by older runs) are titled "Next day · ..."
    const last = SB.DATA.recs.days.filter(d => d.parlays.some(P => P.result === 'won' || P.result === 'lost')).pop();
    const nd = last.parlays.filter(P => /^nd-/.test(P.id)), titles = [...new DOMParser().parseFromString(h, 'text/html').querySelectorAll('.grid .pctitle')].map(e => e.textContent.trim());
    return { row: /Next day parlays<small>won \d+ of \d+ · the model expected/.test(h), repl: /Today's Next day parlays parlay/.test(h), n, want, titles, nd: nd.map(P => P.title), day: last.day };
  });
  check('How our parlays did: Next day parlays are their own type, with no "replacement" line', t.row && !t.repl, JSON.stringify(t).slice(0, 300));
  check('How our parlays did: no two cards of the day share a title; a next-day copy reads "Next day · <title>"',
    t.nd.length >= 1 && t.titles.length === new Set(t.titles).size && t.nd.every(x => t.titles.includes(`Next day · ${x}`) && t.titles.includes(x)), JSON.stringify({ day: t.day, nd: t.nd, titles: t.titles }).slice(0, 400));
  check('Lessons so far leave the next-day parlays out (the next morning\'s picks repeat their legs)', t.n === t.want && t.n > 0, `${t.n} vs ${t.want}`);
  await page.evaluate(() => SB.goTab('fantasy', {})); await page.waitForTimeout(800);
  t = await page.evaluate(() => document.getElementById('main').innerText);
  check('Fantasy Parlay\'s record leaves the next-day parlays out', /How our parlays did/.test(t) && !/Next day parlays/.test(t));
  await page.evaluate(() => SB.goTab('pastslips', {})); await page.waitForTimeout(500);
  t = await page.evaluate(() => ({ heads: [...document.querySelectorAll('#main h2')].map(h => h.textContent.trim()), ids: [...document.querySelectorAll('.ps-card')].map(c => c.dataset.psId) }));
  check('Past Slips: yesterday\'s next-day parlay under its own heading "Next day parlays"', t.heads.some(h => /^Next day parlays\s*1$/.test(h)) && t.ids.includes('nd-exact1'), JSON.stringify(t.heads));
  check('page 1: no page errors', !errors.length, errors.join(' | ').slice(0, 300));
  await browser.close();
}

// ---------- 2. My Parlay Picks already for 24 Nov: a link instead; the copy parlay by the largest stakes ----------
{
  const { page, errors, browser } = await open({ width: 390, tab: 'checker', notFound: ['mypicks.json', 'recs.json'], init: { 'fm2.mypicks': MP(TOM) }, before: routes([[/\/fantasy2\.json(\?.*)?$/, json(V2)]]) });
  watch(page);
  await page.waitForSelector('.ck-root[data-ck-sharps="ok"]', { timeout: 20000 });
  let t = await page.evaluate(() => ({ day: __checker.day, skipped: __checker.skipped, cards: __checker.cards().length, nd: document.querySelectorAll('#main [data-sim5^="nd-"]').length, skip: (document.querySelector('[data-ck-skip]') || {}).innerText || '' }));
  check('My Parlay Picks already for 24 Nov: no second set (no nd- cards, cards() empty, skipped), says so', t.skipped && t.day === null && t.cards === 0 && t.nd === 0 && /My Parlay Picks are already for Tuesday, Nov 24/.test(t.skip), JSON.stringify(t));
  t = await page.evaluate(() => { const C = __checker.copyParlay('2026-11-24'); return C && { mode: C.mode, legs: C.legs.map(L => L.gid + '|' + L.key), holders: C.legs.map(L => L.holders.map(h => h.b.name)) }; });
  // 24 Nov's sides with an engine key: Leipzig (the hostile bettor, $10k-50k), the draw (two bettors, $1k-10k at most), Western
  // Michigan -6.5 (fixture-sharp-c, $1k-10k); the Oilers' game has no prices, so it can't be a leg
  check('copy parlay with only one shared side: the 3 largest stakes, each by a different bettor', t && t.mode === 'stakes' && t.legs.join() === ['soccer-SLO-RBB-2026-11-24|A', 'soccer-ARS-BVB-2026-11-24|D', 'ncaaf-WMU-M-OH-2026-11-25|H6.5'].join() && new Set(t.holders.map(h => h[0])).size === 3, JSON.stringify(t));
  await page.click('[data-ck-picks]'); await page.waitForTimeout(500);
  t = await page.evaluate(() => ({ tab: SB.tab, picks: !!document.querySelector('#trSeg [data-v="picks"].on') }));
  check('the link opens Trending on My Parlay Picks', t.tab === 'trending' && t.picks, JSON.stringify(t));
  check('page 2: no page errors', !errors.length, errors.join(' | ').slice(0, 300));
  await browser.close();
}

// ---------- 3. a feed with no 24 Nov games; fantasy2.json failing first, then retried; no recs.json ----------
{
  const D = JSON.parse(FX('data-2026-11-23.json')), fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' });
  D.games = D.games.filter(g => fmt.format(new Date(g.start)) !== TOM);
  // fantasy2.json: a 404 first; then, after Try again, held until the test releases it
  let f2mode = 'fail', nReq = 0, release = null;
  const { page, errors, browser } = await open({ width: 390, tab: 'checker', notFound: ['mypicks.json', 'recs.json'], init: { 'fm2.mypicks': MP(TODAY) },
    before: routes([[/\/data\.json(\?.*)?$/, json(D)], [/\/fantasy2\.json(\?.*)?$/, async r => { nReq++; if (f2mode === 'fail') return r.fulfill({ status: 404, body: 'nf' });
      if (f2mode === 'hold') await new Promise(ok => { release = ok; }); return json(V)(r); }]]) });
  watch(page);
  await page.waitForSelector('.ck-root[data-ck-sharps="fail"]', { timeout: 20000 }); await page.waitForTimeout(150);
  let t = await page.evaluate(() => ({ wait: (document.querySelector('[data-ck-wait]') || {}).innerText || '', nd: document.querySelectorAll('#main [data-sim5^="nd-"]').length, cards: __checker.cards().length, day: __checker.day,
    fail: (document.querySelector('.ck-fail') || {}).innerText || '', retry: !!document.querySelector('[data-ck-retry]'), alerts: document.querySelectorAll('.ck-root [role="alert"]').length,
    live: (document.getElementById('ck-live') || {}).textContent || '' }));
  check('no 24 Nov games in the feed: the waiting message from the feed\'s last update, no cards', /The game feed has no games for Tuesday, Nov 24 yet: it hasn't updated since Sunday, Nov 22, 12:58 AM PT/.test(t.wait) && /Next-day parlays appear once it does/.test(t.wait) && t.nd === 0 && t.cards === 0 && t.day === null, JSON.stringify(t).slice(0, 300));
  check('fantasy2.json failed: the sharps part says so with a retry (never an empty list)', /didn't load/.test(t.fail) && t.retry, t.fail.slice(0, 120));
  check('the failure is announced once (a live region outside the redrawn page), not as an alert drawn again on every render', t.alerts === 0 && /didn't load/.test(t.live), JSON.stringify(t).slice(0, 200));
  await page.evaluate(() => { SB.goTab('slate', {}); SB.goTab('checker', {}); }); await page.waitForTimeout(300);
  t = await page.evaluate(() => document.querySelector('.ck-root').dataset.ckSharps);
  check('reopening the tab within 30 s of the failure doesn\'t read the file again (one read so far)', t === 'fail' && nReq === 1, `${t}, ${nReq} requests`);
  await view(page, 'check');
  t = await page.evaluate(() => ({ norecs: !!document.querySelector('[data-ck-norecs]'), txt: document.querySelector('.ck-root').innerText }));
  check('no recs.json: "no graded parlays yet" (never an empty record)', t.norecs && /No graded parlays (of ours )?yet/.test(t.txt), t.txt.slice(0, 200));
  await view(page, 'next');
  // Try again from the keyboard: focus lands on the sharps' region while the file loads, and stays there when it arrives
  f2mode = 'hold'; await page.focus('[data-ck-retry]'); await page.keyboard.press('Enter');
  for (let i = 0; i < 50 && !release; i++) await page.waitForTimeout(100);
  t = await page.evaluate(() => { const a = document.activeElement; return { sh: a && a.getAttribute && a.getAttribute('data-ck-sh'), busy: a && a.getAttribute && a.getAttribute('aria-busy'), sharps: document.querySelector('.ck-root').dataset.ckSharps }; });
  check('Try again (keyboard): focus moves to the sharps\' region, marked busy while the file loads (not lost to the page)', t.sh === 'next' && t.busy === 'true' && t.sharps === 'loading' && !!release, JSON.stringify(t));
  release();
  await page.waitForSelector('.ck-root[data-ck-sharps="ok"]', { timeout: 15000 }); await page.waitForTimeout(150);
  t = await page.evaluate(() => { const a = document.activeElement; return { sh: a && a.getAttribute && a.getAttribute('data-ck-sh'), body: a === document.body, live: (document.getElementById('ck-live') || {}).textContent || '' }; });
  check('when the file arrives, focus stays on the sharps\' region and the load is announced once', t.sh === 'next' && !t.body && /have loaded/.test(t.live), JSON.stringify(t));
  t = await page.evaluate(() => [...document.querySelectorAll('[data-ck-nd]')].map(li => ({ st: li.dataset.ckSt, txt: li.innerText })));
  const want = V.bettors.flatMap(b => b.open).filter(x => x.start && fmt.format(new Date(x.start)) === TOM).length;
  check('after the retry: their picks for 24 Nov listed without our chance ("not in the feed: no model price"), no copy parlay', t.length === want && t.every(x => x.st === 'nofeed' && /not in the feed: no model price/.test(x.txt)) && !(await page.$('[data-ck-copy]')), `${t.length} vs ${want}`);
  const s = await noHScroll(page);
  check('390px waiting state: no horizontal scroll', s.sw <= s.cw, JSON.stringify(s));
  check('page 3: no page errors', !errors.length, errors.join(' | ').slice(0, 300));
  await browser.close();
}

// ---------- 3b. a thin next day (one 24 Nov game, as on a frozen feed): a short card is titled by the legs it has ----------
{
  const D = JSON.parse(FX('data-2026-11-23.json')), fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' });
  D.games = D.games.filter(g => fmt.format(new Date(g.start)) !== TOM || g.id === 'soccer-ARS-BVB-2026-11-24');
  const { page, errors, browser } = await open({ width: 390, tab: 'checker', notFound: ['mypicks.json', 'recs.json'], init: { 'fm2.mypicks': MP_LOST },
    before: routes([[/\/data\.json(\?.*)?$/, json(D)], [/\/fantasy2\.json(\?.*)?$/, json(V)]]) });
  watch(page);
  await page.waitForSelector('.ck-root[data-ck-sharps="ok"]', { timeout: 20000 });
  const t = await page.evaluate(() => { const c = __checker.cards().find(x => x.id === 'nd-mixed10');
    return { c: c && { title: c.title, n: c.legs.length }, games: new Set(__checker.cards().flatMap(x => x.legs.map(L => L.gid))).size, txt: document.querySelector('.ck-root').innerText }; });
  check('one game on the next day: the short mix is titled by its legs ("2-leg mix"), and says only 2 qualified of 10 wanted', t.c && t.c.n >= 2 && t.c.n < 10 && t.c.title === `${t.c.n}-leg mix · every sport and league` && t.txt.includes(`Only ${t.c.n} legs qualified (10 wanted)`) && t.games === 1, JSON.stringify({ c: t.c, games: t.games }));
  // Ours vs theirs: our My Parlay Picks settle their final legs (a miss is a lost parlay, never a live chance) and leave out a
  // player who dropped off the board
  await view(page, 'check');
  const o = await page.evaluate(() => { const card = id => { const a = document.querySelector(`[data-ck-ours="${id}"]`); return a && { lost: a.dataset.ckLost, p: a.dataset.ckP, txt: a.innerText, legs: [...a.querySelectorAll('[data-ck-leg]')].map(li => li.dataset.ckLeg) }; };
    const want = SB.parlayProb([{ gid: 'soccer-LEV-ELC-2026-11-23', key: 'A' }, { gid: 'soccer-BRE-EVE-2026-11-23', key: 'A' }]).p;
    return { dog: card('mp-dog3'), mix: card('mp-mixed10'), want, ev: SB.evalMarket(SB.gameById('nba-NYK-POR-2026-11-22'), 'A', 97, 96) }; });
  check('Ours: a My Parlay Picks parlay with a leg already missed shows as lost (the miss named), with no chance', !!o.dog && o.dog.lost === '1' && o.dog.p === '' && /Lost/.test(o.dog.txt) && /missed: POR win/.test(o.dog.txt) && !/%/.test(o.dog.txt.split('legs')[0]) && o.ev === false && o.dog.legs.join() === 'final,open', JSON.stringify(o.dog).slice(0, 300));
  check('Ours: a player who dropped off the board since the pick is "ruled out" and left out of the chance (the other legs priced together)', !!o.mix && o.mix.lost === '0' && near(+o.mix.p, o.want, 1e-6) && /ruled out/.test(o.mix.txt) && o.mix.legs.join() === 'out,open,open', JSON.stringify(o).slice(0, 300));
  const s = await noHScroll(page);
  check('390px thin next day: no horizontal scroll, no page errors', s.sw <= s.cw && !errors.length, JSON.stringify(s) + errors.join(' | ').slice(0, 200));
  await browser.close();
}

// ---------- 3c. 21:00Z on 23 Nov (Brentford v Everton kicked off at 20:00Z): fantasy2.json fails, then is read again on its own
// 30+ s later (held until released, with keyboard focus on a card button); a pick on the started game shows its pre-game chance ----------
{
  const T0 = Date.parse('2026-11-23T21:00:00Z');
  let nReq = 0, release = null;
  const { page, errors, browser } = await open({ width: 390, tab: 'checker', clock: new Date(T0).toISOString(), notFound: ['mypicks.json', 'recs.json'], init: { 'fm2.mypicks': MP(TODAY), 'fm2.ck.view': 'next' },
    before: routes([[/\/fantasy2\.json(\?.*)?$/, async r => { nReq++; if (nReq === 1) return r.fulfill({ status: 503, body: 'busy' }); if (nReq === 2) await new Promise(ok => { release = ok; }); return json(V)(r); }]]) });
  watch(page);
  await page.waitForSelector('.ck-root[data-ck-sharps="fail"]', { timeout: 20000 });
  const reopen = () => page.evaluate(() => { SB.goTab('slate', {}); SB.goTab('checker', {}); });
  await reopen(); await page.evaluate(() => window.__fm2 && __fm2.refreshTick && __fm2.refreshTick()); await page.waitForTimeout(400);
  let t = await page.evaluate(() => document.querySelector('.ck-root').dataset.ckSharps);
  check('a failed fantasy2.json: reopening the tab or a refresh within 30 s doesn\'t read it again', t === 'fail' && nReq === 1, `${t}, ${nReq}`);
  await page.clock.setFixedTime(new Date(T0 + 31e3));
  await reopen();
  for (let i = 0; i < 50 && !release; i++) await page.waitForTimeout(100);
  // a keyboard user on a next-day card's 500,000 runs button while the file loads
  const bid = await page.evaluate(() => { const b = document.querySelector('.ck-root [data-sim5^="nd-"]'); if (b) b.focus(); return b && b.getAttribute('data-sim5'); });
  check('30+ s after the failure, reopening the tab reads fantasy2.json again on its own (one read at a time)', nReq === 2 && !!release, String(nReq));
  release && release();
  await page.waitForSelector('.ck-root[data-ck-sharps="ok"]', { timeout: 15000 }); await page.waitForTimeout(150);
  t = await page.evaluate(() => { const a = document.activeElement; return { f: a && a.getAttribute && a.getAttribute('data-sim5'), body: a === document.body }; });
  check('when the file arrives and the page is drawn again, keyboard focus stays on the same card button', !!bid && t.f === bid && !t.body, JSON.stringify({ bid, t }));
  await view(page, 'check');
  const bi = B7.open.findIndex(x => x.key === 'DCX2');
  t = await page.evaluate(id => { const li = document.querySelector(`[data-ck-pick="${CSS.escape(id)}"]`); return li && { st: li.dataset.ckSt, p: +li.dataset.ckP, flag: li.dataset.ckFlag, txt: li.innerText, pre: SB.p1(SB.gameById('soccer-BRE-EVE-2026-11-23'), 'DCX2'), started: SB.started(SB.gameById('soccer-BRE-EVE-2026-11-23')) }; }, `${W7}|${bi}`);
  check('a pick on a game in progress says it started and shows our pre-game chance, with no gap or flag against their price', !!t && t.started && t.st === 'live' && near(t.p, t.pre) && t.flag === '0' && /Started/.test(t.txt) && /pre-game chance/.test(t.txt) && !/vs their price/.test(t.txt) && !/We rate this below/.test(t.txt), JSON.stringify(t).slice(0, 300));
  check('page 3c: no page errors', !errors.length, errors.join(' | ').slice(0, 300));
  await browser.close();
}

// ---------- 4. 1280 px ----------
{
  const { page, errors, browser } = await open({ width: 1280, height: 900, tab: 'checker', notFound: ['mypicks.json'], init: { 'fm2.mypicks': MP(TODAY) }, before: routes([[/\/fantasy2\.json(\?.*)?$/, json(V)], [/\/recs\.json(\?.*)?$/, json(R)]]) });
  watch(page);
  await page.waitForSelector('.ck-root[data-ck-sharps="ok"]', { timeout: 20000 });
  let s = await page.evaluate(() => ({ cols: getComputedStyle(document.querySelector('.ck-root .grid')).gridTemplateColumns.split(' ').length, seg: getComputedStyle(document.querySelector('.ck-seg .ui-seg')).display, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  check('1280px Next day: cards in 2 columns, the views in one row, no horizontal scroll', s.cols >= 2 && s.seg === 'inline-flex' && s.sw <= s.cw, JSON.stringify(s));
  await view(page, 'check');
  s = await page.evaluate(() => ({ cols: getComputedStyle(document.querySelector('.ck-root .ck-grid')).gridTemplateColumns.split(' ').length, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, tw: [...document.querySelectorAll('.ck-root .ui-tablewrap')].every(w => w.scrollWidth <= w.clientWidth + 1) }));
  check('1280px Ours vs theirs: 2+ columns, the record tables fit, no horizontal scroll', s.cols >= 2 && s.tw && s.sw <= s.cw, JSON.stringify(s));
  check('page 4: no page errors', !errors.length, errors.join(' | ').slice(0, 300));
  await browser.close();
}

// ---------- 5. tiers: Free sees the blurred preview; Mid opens it ----------
{
  const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const JW = privateKey.export({ format: 'jwk' }), PUB = { kty: 'EC', crv: 'P-256', x: JW.x, y: JW.y };
  const b64u = b => Buffer.from(b).toString('base64url');
  const code = tier => { const pay = b64u(JSON.stringify({ v: 1, t: tier, e: Math.floor(Date.UTC(2026, 10, 23, 12) / 1000 + 30 * 86400), i: b64u(crypto.randomBytes(6)) })); return `SB1-${pay}.${b64u(crypto.sign('sha256', Buffer.from(pay), { key: privateKey, dsaEncoding: 'ieee-p1363' }))}`; };
  const base = JSON.parse(fs.readFileSync(path.join(ROOT, 'plans.json'), 'utf8')), body = JSON.stringify({ ...base, publicKey: PUB, enforceLocal: true });
  const as = c => open({ width: 390, tab: 'checker', notFound: ['mypicks.json', 'recs.json'], init: { 'fm2.mypicks': MP(TODAY), ...(c ? { 'fm2.pw.code': c } : {}) }, before: routes([[/\/plans\.json(\?.*)?$/, json(body)], [/\/fantasy2\.json(\?.*)?$/, json(V)]]) });
  const ready = pg => pg.waitForFunction(() => window.__tiers && __tiers.state.cfg !== 'loading' && __tiers.state.checked, null, { timeout: 15000 });
  {
    const { page, errors, browser } = await as(null); watch(page); await ready(page);
    await page.evaluate(() => SB.goTab('checker', {})); await page.waitForTimeout(500);
    const s = await page.evaluate(() => ({ locked: document.getElementById('main').classList.contains('pw-lock'), inert: document.getElementById('main').inert, gate: document.getElementById('pwGate').innerText, badge: (document.querySelector('#tabs [data-t="checker"] .pw-lk') || {}).textContent || '' }));
    check('Free: Parlay Checker shows the blurred, inert preview with an Upgrade card (Mid)', s.locked && s.inert && /Betting \+ Fantasy/.test(s.gate) && /MID/.test(s.badge), JSON.stringify(s).slice(0, 200));
    ALL_PAGE_ERRORS.push(...errors);
    await browser.close();
  }
  {
    const { page, errors, browser } = await as(code('mid')); watch(page); await ready(page);
    await page.evaluate(() => SB.goTab('checker', {}));
    await page.waitForSelector('.ck-root [data-sim5^="nd-"]', { timeout: 20000 });
    const s = await page.evaluate(() => ({ locked: document.getElementById('main').classList.contains('pw-lock'), cards: __checker.cards().length }));
    check('Mid: the tab is open with its next-day cards', !s.locked && s.cards > 0, JSON.stringify(s));
    ALL_PAGE_ERRORS.push(...errors);
    await browser.close();
  }
}
check('tiers pages: no page errors', !ALL_PAGE_ERRORS.length, ALL_PAGE_ERRORS.join(' | ').slice(0, 300));
check('no console errors from checker.js', !conErr.length, conErr.join(' | ').slice(0, 300));
// ---------- a frozen feed (2+ days without an update): Next day waits, nothing to save (owner: "Wait for the feed fix") ----------
{
  const D = JSON.parse(FX('data-2026-11-23.json')); D.updated = '2026-11-20T08:00:00Z';   // 3 days before the clock; 24 Nov games still listed
  const { page, errors, browser } = await open({ width: 390, tab: 'checker', notFound: ['mypicks.json', 'recs.json'], init: { 'fm2.mypicks': MP(TODAY) },
    before: routes([[/\/data\.json(\?.*)?$/, json(D)], [/\/fantasy2\.json(\?.*)?$/, json(V)]]) });
  await page.waitForSelector('.ck-root', { timeout: 20000 }); await page.waitForTimeout(300);
  const t = await page.evaluate(day => ({ frozen: __checker.frozen, day: __checker.day, cards: __checker.cards().length, nd: document.querySelectorAll('#main [data-sim5^="nd-"]').length,
    games: SB.engine.dayGames(day).length, wait: (document.querySelector('[data-ck-frozen]') || {}).innerText || '' }), TOM);
  check('frozen feed (3 days old) with 24 Nov games listed: no next-day cards, nothing for the snapshot to save', t.games > 0 && t.frozen && t.cards === 0 && t.nd === 0 && t.day === null, JSON.stringify(t).slice(0, 200));
  check('frozen feed: the tab says next-day parlays wait for the feed and why', /waiting for the game feed: it hasn't updated since/.test(t.wait) && /no backup prices/.test(t.wait), t.wait.slice(0, 200));
  check('frozen feed: no page errors', !errors.length, errors.join(' | ').slice(0, 300));
  await browser.close();
}

await done(null);
