// Fantasy 2.0's data tool, offline on saved inputs (tests/fixtures/f2, day 2026-11-23): tools/fantasy2.py's lines, parlays,
// plays, profiles and Polymarket bettors (what each pick is: market, side, line, the feed game by a strict match; combos; tracked singles and combos settled), with the bench detection, hit counts and estimates recomputed here independently
// from the saved box scores; the fallbacks when ESPN or Polymarket can't be read; and tools/recs.mjs saving Fantasy 2.0's
// parlays and grading them (pra / pr sums, 'espn:<id>' games) on a copy of recs.json with saved ESPN summaries (no network).
// Run: node tests/fantasy2-tool.test.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { nbaStat, gradeNbaLeg, f2Parlays } from '../tools/nba_grade.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FXD = path.join(ROOT, 'tests/fixtures/f2');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fantasy2-'));
const J = f => JSON.parse(fs.readFileSync(f, 'utf8'));
let fails = 0;
const check = (name, ok, info = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? ' :: ' + info : ''}`); if (!ok) fails++; };
const DAY = '2026-11-23';
const tool = (...a) => spawnSync('python3', ['tools/fantasy2.py', ...a], { cwd: ROOT, encoding: 'utf8' });
const FIXAB = { NY: 'NYK', GS: 'GSW', SA: 'SAS', NO: 'NOP', UTAH: 'UTA', WSH: 'WAS' }, ours = a => FIXAB[a] || a;
const nk = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const nm = s => nk(String(s || '').replace(/\./g, '')).replace(/-(jr|sr|ii|iii|iv|v)$/, '');
const fairOf = p => p >= .5 ? -Math.round(100 * p / (1 - p)) : Math.round(100 * (1 - p) / p);
// erf (Abramowitz-Stegun 7.1.26, |error| < 1.5e-7)
const erf = x => { const s = Math.sign(x), a = Math.abs(x), t = 1 / (1 + .3275911 * a);
  return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - .284496736) * t + .254829592) * t * Math.exp(-a * a)); };
const Phi = x => .5 * (1 + erf(x / Math.SQRT2));
const mean = v => v.reduce((a, b) => a + b, 0) / v.length;
const sdev = v => { if (v.length < 2) return 0; const m = mean(v); return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1)); };
const val = (g, s) => s === 'pra' ? g.pts + g.reb + g.ast : s === 'pr' ? g.pts + g.reb : g[s];
const floorSd = (s, m) => s === 'pts' ? .28 * m + 2.5 : (s === 'reb' || s === 'ast') ? Math.sqrt(Math.max(m, 0)) * 1.25 + .5 : .25 * m + 3;
const BANNED = /\b(guaranteed?|lock|locks|due)\b/i;

try {
  // ---------- the offline run ----------
  const OUT = path.join(TMP, 'f2.json');
  const r = tool('--offline', '--fixtures', 'tests/fixtures/f2', '--day', DAY, '--out', OUT);
  check('the tool runs offline on the saved inputs', r.status === 0 && fs.existsSync(OUT), (r.stderr || '').slice(-400));
  const F = J(OUT), text = fs.readFileSync(OUT, 'utf8');
  console.log('   ' + r.stdout.trim());
  check('fantasy2.json stays under 300 KB', Buffer.byteLength(text) < 300000, `${Buffer.byteLength(text)} bytes`);
  check('the tab\'s fixture (tests/fixtures/fantasy2-2026-11-23.json) is this run\'s output, byte for byte', fs.readFileSync(path.join(ROOT, 'tests/fixtures/fantasy2-2026-11-23.json'), 'utf8') === text);
  check('day and asOf: asOf (the last box-score day used) is before the day', F.day === DAY && /^\d{4}-\d{2}-\d{2}$/.test(F.asOf) && F.asOf < DAY, `${F.asOf}`);
  check('the source names the public sources', /ESPN/.test(F.source) && /Polymarket/.test(F.source));
  check('it has games, lines, parlays (f2-bench3), plays, players, bettors with open picks and a copy list',
    F.games.length === 10 && F.lines.length > 20 && F.parlays.some(P => P.id === 'f2-bench3') && F.plays.length >= 10 && Object.keys(F.players).length > 10 &&
    F.bettors.some(b => b.open.length) && F.copy.length >= 1);

  // ---------- box scores, recomputed here ----------
  const BX = J(path.join(FXD, 'boxes.json')).games, man = J(path.join(FXD, 'manifest.json'));
  const inj = J(path.join(FXD, man.injuries)).injuries.filter(i => i.sport === 'nba');
  const status = (T, name) => (inj.find(i => i.team === T && nm(i.player) === nm(name)) || {}).status;
  check('the saved box scores are all before the day (Los Angeles day of the tip)', BX.length > 100 && BX.every(g => g.day < DAY));
  const boxIndex = BX => {
    const teamGames = new Map(), P = new Map();  // team -> [{id, day, played:Set}], 'TEAM|key' -> {name, games:[...]}
    for (const g of [...BX].sort((a, b) => (a.day + a.date + a.id < b.day + b.date + b.id ? -1 : 1))) {
      const abs = Object.keys(g.teams);
      for (const [ab, rows] of Object.entries(g.rows)) {
        const T = ours(ab), opp = ours(abs.find(x => x !== ab)), tg = { id: g.id, day: g.day, played: new Set() };
        rows.forEach((row, i) => {
          const k = `${T}|${nk(row[0])}`; if (!P.has(k)) P.set(k, { name: row[0], games: [] });
          if (row.length > 2 && row[2] > 0) { P.get(k).games.push({ eid: g.id, day: g.day, opp, start: i < 5 ? 1 : 0, min: row[2], pts: row[3], reb: row[4], ast: row[5] }); tg.played.add(nk(row[0])); }
        });
        if (!teamGames.has(T)) teamGames.set(T, []); teamGames.get(T).push(tg);
      }
    }
    return { teamGames, P };
  };
  const { teamGames, P } = boxIndex(BX);
  // the games a line's numbers come from: his last 15 games of its kind (bench games; a role line: starts)
  const kindGames = (G, kind) => G.filter(g => g.start === (kind === 'role' ? 1 : 0)).slice(-15);
  // the log a profile must hold: his last 15 games, or further back to his 15th-latest game of the kind his lines use
  const logLen = (G, kind) => { if (!kind) return Math.min(15, G.length); const K = G.map((g, i) => [g, i]).filter(([g]) => g.start === (kind === 'role' ? 1 : 0)).slice(-15); return Math.min(G.length, Math.max(15, K.length ? G.length - K[0][1] : 0)); };
  // next man up: his games without the starter must beat his own last-15 mean of that stat (not the minutes-scaled one)
  // the games this season the out / doubtful regular starters missed and he played: [outs, his games]
  const boostOf = (o, P, teamGames) => { const tg = teamGames.get(o.team) || [];
    const outs = [...P.entries()].filter(([k, x]) => k.startsWith(o.team + '|') && k !== o.player && ['out', 'doubtful'].includes(status(o.team, x.name)) && x.games.reduce((a, g) => a + g.start, 0) >= .5 * tg.length);
    const missed = new Set(tg.filter(t => outs.some(([k]) => !t.played.has(k.split('|')[1]))).map(t => t.id));
    return { outs, bg: P.get(o.player).games.filter(g => missed.has(g.eid)) }; };
  const nextmanBad = (F, P, teamGames) => { const byIdN = new Map(F.lines.map(o => [o.id, o])), Pz = F.parlays.find(x => x.id === 'f2-nextman'); if (!Pz) return [];
    return Pz.legs.map(id => byIdN.get(id)).filter(o => { const v = kindGames(P.get(o.player).games, o.kind).map(g => val(g, o.stat)), bv = boostOf(o, P, teamGames).bg.map(g => val(g, o.stat));
      return !o.boost || bv.length < 3 || !(mean(bv) > mean(v)); }).map(o => o.id); };
  check('asOf is the last box-score day of the slate\'s teams', F.asOf === [...teamGames.values()].flat().map(t => t.day).sort().pop());
  // first 5 rows = starts: every profile's games, starts and last 15 games match
  let profBad = [];
  const kindOf = new Map(F.lines.map(o => [o.player, o.kind]));
  for (const [k, pr] of Object.entries(F.players)) {
    const me = P.get(k); if (!me) { profBad.push(k + ' missing'); continue; }
    const G = me.games, last = G.slice(-logLen(G, kindOf.get(k))).map(g => [g.day, g.opp, g.start, Math.round(g.min), Math.round(g.pts), Math.round(g.reb), Math.round(g.ast)]);
    if (pr.gp !== G.length || pr.starts !== G.reduce((a, g) => a + g.start, 0) || JSON.stringify(pr.log.map(x => [x[0], x[1], x[3], x[4], x[5], x[6], x[7]])) !== JSON.stringify(last)) profBad.push(k);
    if (pr.log.some(x => x[0] >= DAY)) profBad.push(k + ' has a game on or after the day');
  }
  check('bench detection: every profile\'s games, starts (first 5 rows of his team) and last games match the box scores', !profBad.length, profBad.slice(0, 5).join(', '));
  check('a profile\'s log reaches back past 15 games when his last 15 bench games need it', Object.entries(F.players).some(([k, pr]) => pr.log.length > 15 && kindOf.get(k) === 'bench'));

  // ---------- lines ----------
  const L = F.lines, byId = new Map(L.map(o => [o.id, o]));
  check('line ids are unique', byId.size === L.length);
  const slate = new Set(F.games.flatMap(g => [g.home, g.away]));
  let candBad = [], hitBad = [], pBad = [], minBad = [], boostBad = [], fairBad = [], sneakBad = [];
  const ladder = { pts: [4, 25], reb: [2, 12], ast: [2, 10], pra: [8, 35], pr: [6, 30] };
  for (const o of L) {
    const me = P.get(o.player), G = me ? me.games : [], tg = teamGames.get(o.team) || [];
    const kindStart = o.kind === 'bench' ? 0 : 1, gp = G.length, starts = G.reduce((a, g) => a + g.start, 0), bench = gp - starts;
    const last3 = G.slice(-3), lastTeam = tg[tg.length - 1];
    const okCand = o.kind === 'bench'
      ? bench >= 8 && bench / gp >= .7 && last3.every(g => g.start === 0)
      : starts >= 8 && starts / gp >= .7 && last3.every(g => g.start === 1) && mean(G.map(g => g.min)) < 26;
    const st = status(o.team, o.name);
    if (!me || !okCand || !slate.has(o.team) || !lastTeam || !lastTeam.played.has(o.player.split('|')[1]) || ['out', 'doubtful'].includes(st) || (o.status || null) !== (['questionable', 'day-to-day'].includes(st) ? st : null)) candBad.push(o.id);
    const all = G.filter(g => g.start === kindStart), S = all.slice(-15), v = S.map(g => val(g, o.stat)), L10 = v.slice(-10);
    const cnt = a => a.filter(x => x >= o.line).length;
    if (JSON.stringify(o.hits.l10) !== JSON.stringify([cnt(L10), L10.length]) || JSON.stringify(o.hits.l15) !== JSON.stringify([cnt(v), v.length]) ||
        JSON.stringify(o.hits.season) !== JSON.stringify([cnt(G.map(g => val(g, o.stat))), gp]) ||
        JSON.stringify(o.hits.bench) !== JSON.stringify(o.kind === 'bench' ? [cnt(all.map(g => val(g, o.stat))), all.length] : null)) hitBad.push(o.id);
    const mins = S.map(g => g.min), mavg = mean(mins), last5 = mean(mins.slice(-5));
    if (Math.abs(o.min.avg - mavg) > .051 || o.min.lo !== Math.round(Math.min(...mins)) || o.min.hi !== Math.round(Math.max(...mins))) minBad.push(o.id);
    // the estimate, recomputed: minutes trend, next man up, normal fit with the floor, shrunk toward the hit rate
    const ratio = last5 < .85 * mavg ? last5 / mavg : 1;
    let mm = mean(v) * ratio;
    if (o.boost) {
      const { outs, bg } = boostOf(o, P, teamGames), bv = bg.map(g => val(g, o.stat));
      if (o.kind !== 'bench' || bg.length < 3 || o.boost.n !== bg.length || Math.abs(o.boost.avg - mean(bv)) > .051 || o.boost.hits[0] !== cnt(bv) || o.boost.hits[1] !== bg.length ||
          JSON.stringify([...o.boost.out].sort()) !== JSON.stringify(outs.map(([, x]) => x.name).sort())) boostBad.push(o.id);
      const w = bg.length / (bg.length + 5); mm = mm * (1 - w) + w * mean(bv);
      if (o.boost.n < 5 && !o.why.some(x => /small sample/.test(x))) boostBad.push(o.id + ' (small sample not said)');
    }
    const s = Math.max(sdev(v), floorSd(o.stat, mm)), pn = 1 - Phi((o.line - .5 - mm) / s), p = (cnt(v) + 8 * pn) / (v.length + 8);
    if (Math.abs(p - o.p) > 2e-4 || !(o.p >= .55 && o.p <= .95) || o.line < ladder[o.stat][0] || o.line > ladder[o.stat][1]) pBad.push(`${o.id} ${o.p} vs ${p.toFixed(4)}`);
    if (o.fair !== fairOf(o.p)) fairBad.push(o.id);
    if (o.sneaky && !(o.hits.l10[0] >= 8 && o.hits.l10[1] <= 10 && o.p >= .7)) sneakBad.push(o.id);
  }
  // the 500,000 runs replay the log's last 15 games of the line's kind: the same games as L15
  const COLS = { pts: [5], reb: [6], ast: [7], pra: [5, 6, 7], pr: [5, 6] };
  const logBad = L.filter(o => { const rows = F.players[o.player].log.filter(r => r[4] > 0 && r[3] === (o.kind === 'role' ? 1 : 0)).slice(-15);
    return rows.length !== o.hits.l15[1] || rows.filter(r => COLS[o.stat].reduce((a, c) => a + r[c], 0) >= o.line).length !== o.hits.l15[0]; }).map(o => o.id);
  check('every line\'s profile log holds the games behind its L15 (what the 500,000 runs replay)', !logBad.length, logBad.slice(0, 5).join(', '));
  check('every line\'s player is a real candidate: bench (8+ bench games, 70%+, last 3 off the bench) or role, played in his team\'s last game, not out / doubtful, questionable marked', !candBad.length, candBad.slice(0, 5).join(', '));
  check('hit counts (last 10, last 15, bench season, season) recomputed from the box scores', !hitBad.length, hitBad.slice(0, 5).join(', '));
  check('minutes (average, low, high) recomputed from the box scores', !minBad.length, minBad.slice(0, 5).join(', '));
  check('next man up: the out / doubtful regular starters, the games they missed and his numbers in them recomputed', !boostBad.length && L.some(o => o.boost), boostBad.slice(0, 5).join(', '));
  check('every estimate recomputed (normal fit, sd floor, minutes trend, boost, shrink toward the hit rate) and inside 0.55-0.95 on the ladders', !pBad.length, pBad.slice(0, 5).join(', '));
  check('fair odds are the fair American odds of p', !fairBad.length, fairBad.slice(0, 5).join(', '));
  check('sneaky lines: 8+ of the last 10 and p 0.70+', !sneakBad.length && L.some(o => o.sneaky), sneakBad.slice(0, 5).join(', '));
  const grp = new Map(); for (const o of L) { const k = o.player + o.stat; if (!grp.has(k)) grp.set(k, []); grp.get(k).push(o); }
  check('one sneaky line per player and stat, and it is the highest qualifying line listed', [...grp.values()].every(g => g.filter(o => o.sneaky).length <= 1 &&
    !g.some(o => !o.sneaky && o.hits.l10[0] >= 8 && o.p >= .7 && o.line > Math.max(-1, ...g.filter(x => x.sneaky).map(x => x.line)))));
  check('every line has its evidence in words (why) and minutes', L.every(o => Array.isArray(o.why) && o.why.length >= 2 && /of his last/.test(o.why[0]) && o.min && Number.isFinite(o.min.avg)));
  check('lines carry game, team, opponent and the feed\'s team codes', L.every(o => F.games.some(g => g.espn === o.game && ((g.home === o.team && g.away === o.opp) || (g.away === o.team && g.home === o.opp)) && g.gid === o.gid)));
  check('no out / doubtful player anywhere in the lines', !L.some(o => ['out', 'doubtful'].includes(status(o.team, o.name))));

  // ---------- parlays ----------
  let parBad = [];
  for (const Pz of F.parlays) {
    const legs = Pz.legs.map(id => byId.get(id));
    const n = { 'f2-bench3': [3, 3], 'f2-bench5': [5, 5], 'f2-nextman': [2, 4] }[Pz.id];
    if (!n || legs.some(x => !x) || legs.length < n[0] || legs.length > n[1]) { parBad.push(Pz.id + ' legs'); continue; }
    if (legs.some(o => !o.sneaky || o.kind !== 'bench' || o.status || ['out', 'doubtful', 'questionable', 'day-to-day'].includes(status(o.team, o.name)))) parBad.push(Pz.id + ' a leg that is not an active sneaky bench line');
    if (new Set(legs.map(o => o.player)).size !== legs.length) parBad.push(Pz.id + ' a player twice');
    if (new Set(legs.map(o => o.team + o.stat)).size !== legs.length) parBad.push(Pz.id + ' two teammates on one stat');
    const per = {}; legs.forEach(o => { per[o.game] = (per[o.game] || 0) + 1; }); if (Object.values(per).some(c => c > 2)) parBad.push(Pz.id + ' 3+ legs in a game');
    const prod = legs.reduce((a, o) => a * o.p, 1);
    if (Math.abs(prod - Pz.p) > 1e-4 || Pz.fair !== fairOf(Pz.p) || !(Pz.p > 0 && Pz.p < 1)) parBad.push(Pz.id + ' p / fair');
    if (Pz.id === 'f2-nextman' && legs.some(o => !o.boost)) parBad.push(Pz.id + ' a leg with no boost');
    if (!/independent/.test(Pz.why)) parBad.push(Pz.id + ' why');
  }
  check('parlays: active sneaky bench lines, one per player, no two teammates on one stat, at most 2 a game, p the product, fair odds of p', !parBad.length && F.parlays.length === 3, parBad.join('; '));
  check('Next man up: every leg\'s games without the starter beat his own last-15 average of that stat', !nextmanBad(F, P, teamGames).length, nextmanBad(F, P, teamGames).join(', '));
  const b3 = F.parlays.find(Pz => Pz.id === 'f2-bench3'), g3 = b3.legs.map(id => byId.get(id).game);
  check('different games first: the 3-leg bench parlay uses 3 games on a 10-game slate', new Set(g3).size === 3);

  // ---------- great plays ----------
  const lo = '2026-11-20';
  const recent = [...P.entries()].flatMap(([k, x]) => x.games.filter(g => g.day >= lo && g.day < DAY).map(g => ({ k, g, s: g.pts + g.reb + g.ast })));
  recent.sort((a, b) => b.s - a.s || b.g.pts - a.g.pts);
  const top10 = F.plays.slice(0, 10);
  check('great plays: the 10 best pts + reb + ast lines of the last 3 days, then 5 off the bench', top10.length === 10 && top10.every((p, i) => p.pts + p.reb + p.ast === recent[i].s) &&
    F.plays.slice(10).every(p => p.start === 0) && F.plays.every(p => p.date >= lo && p.date < DAY && F.players[p.player]));
  check('play tags: off the bench, double-double, triple-double, season high', F.plays.every(p => (p.start === 0) === p.tags.includes('off the bench') &&
    ([p.pts, p.reb, p.ast].filter(x => x >= 10).length === 2) === p.tags.includes('double-double') && ([p.pts, p.reb, p.ast].every(x => x >= 10)) === p.tags.includes('triple-double') &&
    (p.tags.includes('season high') === (P.get(p.player).games.length >= 5 && p.pts >= Math.max(...P.get(p.player).games.map(g => g.pts))))));

  // ---------- bettors ----------
  const PMX = J(path.join(FXD, 'polymarket.json')), PMX0 = PMX, PM = 'https://data-api.polymarket.com/v2/';
  const LG = new Set(['nba', 'nfl', 'cfb', 'nhl', 'ufc', 'epl', 'lal', 'sea', 'bun', 'fl1', 'ucl', 'uel', 'mls', 'mex', 'ere', 'por']);
  const lg = s => LG.has(String(s || '').split('-')[0]);
  check('exclusions applied: 2 market makers / high-volume traders, 1 with few bets, 2 losing (overall, in our leagues), 1 mostly other markets, 1 that couldn\'t be read',
    JSON.stringify(F.excluded) === JSON.stringify({ marketMakers: 2, fewBets: 1, losing: 2, otherSports: 1, unread: 1 }), JSON.stringify(F.excluded));
  const W = n => '0x' + 'f2'.repeat(19) + n;
  check('the market maker, the few-bets, losing, other-markets and overall-losing accounts are not followed', !F.bettors.some(b => ['01', '02', '03', '04', '08', '09', '10'].some(n => b.wallet === W(n))));
  const allTime = w => ((PMX0[`https://data-api.polymarket.com/v2/user-stats?user=${w}`] || {}).data || {}).all_time_pnl || {};
  check('an account losing money across all of Polymarket is never followed, however high its volume (the -$3.4M / $267M case is a high-volume trader)',
    F.bettors.every(b => allTime(b.wallet).realized_pnl > 0 && allTime(b.wallet).volume_usdc <= 40 * allTime(b.wallet).realized_pnl) && allTime(W('10')).realized_pnl < 0 && allTime(W('09')).realized_pnl < 0);
  // records recomputed from the saved positions
  let recBad = [];
  for (const b of F.bettors) {
    const pos = s => PMX[`${PM}positions?user=${b.wallet}&status=${s}&limit=500&sort_by=TIMESTAMP&sort_direction=DESC`];
    const C = pos('CLOSED'), O = pos('OPEN');
    const cut = (x, add) => { if (!x.pagination.has_more) return null; const t = Math.min(...x.data.map(r => r.last_event_at).filter(Boolean)); return new Date((t + add * 86400) * 1000).toISOString().slice(0, 10); };
    const since = [cut(C, 0), cut(O, 7)].filter(Boolean).sort().pop() || null;
    const endOf = r => r.end_date > '2000' ? r.end_date : new Date(r.last_event_at * 1000).toISOString().slice(0, 10);
    const seen = new Set(), rows = [...C.data, ...O.data.filter(r => r.status === 'REDEEMABLE')].filter(r => !since || endOf(r) >= since).filter(r => { const k = r.condition_id + r.outcome_index; if (seen.has(k)) return false; seen.add(k); return true; })
      .filter(r => Math.abs(r.total_pnl ?? r.realized_pnl) > 1e-6 && (lg(r.slug) || lg(r.event_slug)));
    const pnl = rows.reduce((a, r) => a + (r.total_pnl ?? r.realized_pnl), 0), cost = rows.reduce((a, r) => a + r.total_size * r.avg_price, 0);
    const R = b.record;
    if (R.n !== rows.length || R.won !== rows.filter(r => (r.total_pnl ?? r.realized_pnl) > 0).length || R.lost !== R.n - R.won || Math.abs(R.roi - pnl / cost) > 1e-4 || R.since !== since || R.n < 30 || R.roi < .03) recBad.push(b.name);
  }
  check('each followed bettor\'s record (settled bets in our leagues, won, return on money staked, window) recomputed from the saved positions', !recBad.length, recBad.join(', '));
  check('followed bettors are sorted: 50+ settled bets first by return, then the rest', F.bettors.map(b => b.name).join('|') === [...F.bettors].sort((a, b) => (a.record.n < 50) - (b.record.n < 50) || b.record.roi - a.record.roi).map(b => b.name).join('|') && F.bettors[0].record.n >= 50 && F.bettors.length <= 12);
  check('names: the public username, a default wallet-style name shown as a short wallet', F.bettors.some(b => b.name === '0xf2f2…f205') && F.bettors.every(b => typeof b.name === 'string' && b.name && !/^0x[0-9a-f]{40}-\d+$/i.test(b.name)));
  check('every bettor links his public Polymarket profile; X only as listed', F.bettors.every(b => b.profile === `https://polymarket.com/profile/${b.wallet}` && /^0x[0-9a-f]{40}$/.test(b.wallet) && (b.x === null || typeof b.x === 'string')));
  const BUCKETS = ['under $1k', '$1k-10k', '$10k-50k', '$50k+'];
  const opens = F.bettors.flatMap(b => b.open);
  const FEED = J(path.join(FXD, man.feed)).games, gameOf = id => FEED.find(g => g.id === id);
  const laDay = s => new Date(Date.parse(s) - 8 * 3600e3).toISOString().slice(0, 10);  // Los Angeles (PST in November)
  const pickDay = o => o.start ? laDay(o.start) : o.date;
  check('open picks: our leagues, today or tomorrow (Los Angeles day of the game), stakes as ranges only, at most 8 each, with links', opens.length >= 10 && F.bettors.every(b => b.open.length <= 8) &&
    opens.every(o => BUCKETS.includes(o.stake) && [DAY, '2026-11-24'].includes(pickDay(o)) && ['nba', 'nfl', 'ncaaf', 'nhl', 'ufc', 'soccer'].includes(o.league) && /^https:\/\/polymarket\.com\/event\//.test(o.url)) &&
    !opens.some(o => /Sinner|Cowboys/.test(o.title)) && opens.some(o => pickDay(o) === DAY) && opens.some(o => pickDay(o) === '2026-11-24'));
  check('stakes: no exact amounts anywhere in the bettors', !JSON.stringify(F.bettors).match(/"(stake|cost_usdc|entry_cost_usdc|current_value|total_cost_usdc)":\s*\d/));
  // what each pick is and the feed game it is about, worked out by hand from the saved Polymarket rows and the feed
  // [title start, outcome] -> [market, side, line, gid, key, home, away] (home / away as the market names them, in the feed's orientation)
  const EXPECT = [
    ['Clippers vs. Rockets', 'Rockets', 'ml', 'home', null, 'nba-HOU-LAC-2026-11-24', 'H', 'Rockets', 'Clippers'],
    ['Grizzlies vs. Hornets', 'Grizzlies', 'ml', 'away', null, 'nba-CHA-MEM-2026-11-24', 'A', 'Hornets', 'Grizzlies'],
    ['Grizzlies vs. Hornets', 'Hornets', 'ml', 'home', null, 'nba-CHA-MEM-2026-11-24', 'H', 'Hornets', 'Grizzlies'],
    ['Spread: Bucks (-2.5)', 'Bucks', 'spread', 'away', -2.5, 'nba-TOR-MIL-2026-11-24', null, 'Raptors', 'Bucks'],  // off the engine's ladder
    ['Trail Blazers vs. 76ers: O/U 226.5', 'Over', 'total', 'over', 226.5, 'nba-PHI-POR-2026-11-24', null, '76ers', 'Trail Blazers'],  // NBA totals: no fixed key
    ['Will Arsenal FC vs. BV Borussia 09 Dortmund end in a draw?', 'Yes', 'ml', 'draw', null, 'soccer-ARS-BVB-2026-11-24', 'D', 'Arsenal FC', 'BV Borussia 09 Dortmund'],
    ['Will Arsenal FC win on 2026-11-23?', 'Yes', 'ml', 'home', null, null, null, 'Arsenal FC', 'Tottenham Hotspur FC'],  // not in the feed
    ['Spread: Western Michigan (-6.5)', 'Western Michigan', 'spread', 'home', -6.5, 'ncaaf-WMU-M-OH-2026-11-25', 'H6.5', 'Western Michigan', 'Miami (OH)'],  // on the ladder
    ['Jazz vs. Lakers', 'Lakers', 'ml', 'home', null, null, null, 'Lakers', 'Jazz'],  // not in the feed
    ['Will Brentford FC win on 2026-11-23?', 'No', 'other', null, null, 'soccer-BRE-EVE-2026-11-23', 'DCX2', 'Brentford FC', 'Everton FC'],  // not a Brentford win: X2
    ['Golden Knights vs. Oilers', 'Oilers', 'ml', 'home', null, 'nhl-EDM-VGK-2026-11-25', 'H', 'Oilers', 'Golden Knights'],
    ['Real Madrid CF vs. PSV: O/U 2.5', 'Over', 'total', 'over', 2.5, 'soccer-RMA-PSV-2026-11-24', 'O2.5', 'Real Madrid CF', 'PSV'],
    ['Will Manchester City FC win on 2026-11-24?', 'Yes', 'ml', 'home', null, 'soccer-MCI-NAP-2026-11-24', 'H', 'Manchester City FC', 'SSC Napoli'],
    ['Spread: Arsenal FC (-1.5)', 'Arsenal FC', 'spread', 'home', -1.5, 'soccer-ARS-BVB-2026-11-24', 'H2', 'Arsenal FC', 'BV Borussia 09 Dortmund']];
  const FIELDS = ['market', 'side', 'line', 'league', 'date', 'start', 'home', 'away', 'gid', 'key'];
  const legsAll = F.bettors.flatMap(b => b.combos.flatMap(c => c.legs));
  const described = [...opens, ...legsAll, ...F.copy];
  const exBad = [];
  for (const x of described) {
    const e = EXPECT.find(e => e[0] === x.title && e[1] === x.outcome);
    if (!e) { exBad.push('unexpected ' + x.title); continue; }
    const got = [x.market, x.side, x.line, x.gid, x.key, x.home, x.away];
    if (JSON.stringify(got) !== JSON.stringify(e.slice(2))) exBad.push(`${x.title} / ${x.outcome}: ${JSON.stringify(got)}`);
  }
  check('every open pick, combo leg and copy entry says what it is: market, side, signed line, league, date, start, home / away as the market names them',
    described.length >= 18 && described.every(x => FIELDS.every(f => f in x) && ['ml', 'spread', 'total', 'prop', 'other'].includes(x.market) && /^\d{4}-\d{2}-\d{2}$/.test(x.date)) && !exBad.length, exBad.slice(0, 4).join(' | '));
  check('every market kind is covered: moneyline, spread on and off the ladder, total with and without a key, a soccer draw, a double chance ("No" on a win), a pick not in the feed',
    EXPECT.every(e => described.some(x => x.title === e[0] && x.outcome === e[1])));
  const gidBad = described.filter(x => x.gid).filter(x => { const g = gameOf(x.gid);
    return !g || g.sport !== ({ ncaaf: 'ncaaf' }[x.league] || x.league) || g.start !== x.start || !nk(g.home.name).includes(nk(x.home).replace(/-(fc|cf)$/, '').split('-').pop()) || !nk(g.away.name).includes(nk(x.away).replace(/^(bv|ssc)-|-(fc|cf)$/g, '').split('-').pop()); });
  check('feed game ids: the pick\'s game in the feed (same sport, the feed\'s start, its home team is the pick\'s home)', !gidBad.length, gidBad.map(x => x.title).join(', '));
  const notFeed = described.filter(x => !x.gid);
  check('picks the feed doesn\'t carry have no game id and no key (Arsenal vs. Tottenham on Nov 23, the Lakers on Nov 23)', notFeed.length >= 3 && notFeed.every(x => x.key === null) &&
    !FEED.some(g => g.sport === 'nba' && g.home.abbr === 'LAL' && g.start.startsWith('2026-11-24')) && !FEED.some(g => g.sport === 'soccer' && g.home.abbr === 'ARS' && g.start.startsWith('2026-11-23')));
  check('open picks largest first ($50k+ before $10k-50k ...)', (() => { const a = F.bettors.find(b => b.wallet === W('05')).open; return a[0].stake === '$50k+' && a[1].stake === '$10k-50k' && a[0].gid === 'nba-HOU-LAC-2026-11-24'; })());
  const A = F.bettors.find(b => b.wallet === W('05')), SB2 = F.bettors.find(b => b.wallet === W('06'));
  check('combos: only backed ("Yes") Polymarket parlays with every leg in our leagues (…05\'s three-game parlay; not the same held as "No", not the one with a tennis leg)',
    A.combos.length === 1 && A.combos[0].legs.length === 3 && BUCKETS.includes(A.combos[0].stake) && SB2.combos.length === 1 && SB2.combos[0].legs.length === 2 &&
    F.bettors.filter(b => b !== A && b !== SB2).every(b => !b.combos.length) && F.bettors.every(b => b.combos.every(c => c.legs.every(l => l.res === null && /^https:\/\/polymarket\.com\/event\//.test(l.url) && l.cond))));
  check('a combo with legs in the feed: each leg has its feed game and key; a leg the feed doesn\'t carry has none', A.combos[0].legs.every(l => l.gid && l.key) && SB2.combos[0].legs.filter(l => l.gid).length === 1);
  const [cd, cg] = F.copy;
  check('copy: the same side held by 2+ followed bettors (the draw, then the Grizzlies), with who holds the other side', F.copy.length === 2 &&
    cd.side === 'draw' && cd.key === 'D' && cd.gid === 'soccer-ARS-BVB-2026-11-24' && cd.holders.join() === ['0xf2f2…f205', 'fixture-sharp-b'].join() && !cd.against.length &&
    cg.outcome === 'Grizzlies' && cg.holders.join() === ['0xf2f2…f205', 'fixture-sharp-b'].join() && cg.against.join() === 'fixture-sharp-c' && cg.gid === 'nba-CHA-MEM-2026-11-24' && cg.key === 'A');
  check('no followed bettor\'s reasons mention an all-time loss (those accounts are left out)', F.bettors.every(b => !/is a loss/.test(b.why)));
  {
    // strict matching (tools/fantasy2.py match_game, as sharp.js): both teams, the date, one game only
    const py = `
import importlib.util, json
spec = importlib.util.spec_from_file_location('f2', 'tools/fantasy2.py'); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
feed = json.load(open(${JSON.stringify(path.join(FXD, man.feed))}))['games']
def mg(sport, home, away, date=None, start=None, f=feed):
    r = m.match_game({'sport': sport, 'date': date, 'start': start, 'home': home, 'away': away}, f)
    return [r[0]['id'], r[1]] if r else None
T = lambda a, n: {'abbr': a, 'name': n}
o = {}
o['exact'] = mg('nba', T('CHA', 'Hornets'), T('MEM', 'Grizzlies'), date='2026-11-23')
o['swapped'] = mg('nba', T('MEM', 'Grizzlies'), T('CHA', 'Hornets'), date='2026-11-23')
o['gamma'] = mg('nba', T('CHA', 'Hornets'), T('MEM', 'Grizzlies'), start='2026-11-24T02:00:00Z')
o['late'] = mg('nba', T('CHA', 'Hornets'), T('MEM', 'Grizzlies'), start='2026-11-24T07:00:00Z')
o['wrongDay'] = mg('nba', T('CHA', 'Hornets'), T('MEM', 'Grizzlies'), date='2026-11-25')
o['wrongSport'] = mg('nhl', T('CHA', 'Hornets'), T('MEM', 'Grizzlies'), date='2026-11-23')
o['betis'] = mg('soccer', T('BET', 'Real Betis'), T('PSV', 'PSV'), date='2026-11-24')
o['madrid'] = mg('soccer', T('RMA', 'Real Madrid CF'), T('PSV', 'PSV'), date='2026-11-24')
o['oneSide'] = mg('soccer', T('LIV', 'Liverpool FC'), T('NAP', 'SSC Napoli'), date='2026-11-24')
o['nickOnly'] = mg('ncaaf', T('XYZ', 'Broncos'), T('QQQ', 'RedHawks'), date='2026-11-24')
o['nickBacked'] = mg('ncaaf', T('WMICH', 'Broncos'), T('QQQ', 'RedHawks'), date='2026-11-24')
g = next(x for x in feed if x['id'] == 'nba-CHA-MEM-2026-11-24')
o['tie'] = mg('nba', T('CHA', 'Hornets'), T('MEM', 'Grizzlies'), date='2026-11-23', f=[g, dict(g, id='nba-CHA-MEM-copy')])
o['bothWays'] = mg('nba', T('CHA', 'Hornets'), T('MEM', 'Grizzlies'), date='2026-11-23', f=[g, dict(g, id='nba-MEM-CHA-x', home=g['away'], away=g['home'])])
pmi = {}
d = lambda *a, **k: {x: v for x, v in m.describe(*a, feed, pmi, **k).items() if x in ('market', 'side', 'line', 'gid', 'key', 'home', 'away', 'player', 'stat')}
o['spreadDog'] = d('nba-mem-cha-2026-11-23-spread-away-5pt5', 'nba-mem-cha-2026-11-23', 'Spread: Grizzlies (-5.5)', 'Grizzlies vs. Hornets', 'Hornets', 1)
o['spreadFav'] = d('nba-mem-cha-2026-11-23-spread-away-5pt5', 'nba-mem-cha-2026-11-23', 'Spread: Grizzlies (-5.5)', 'Grizzlies vs. Hornets', 'Grizzlies', 0)
o['noDraw'] = d('ucl-ars-bvb-2026-11-24-draw', 'ucl-ars-bvb-2026-11-24', 'Will Arsenal FC vs. BV Borussia 09 Dortmund end in a draw?', 'Arsenal FC vs. BV Borussia 09 Dortmund', 'No', 1)
o['under'] = d('ucl-ars-bvb-2026-11-24-total-3pt5', 'ucl-ars-bvb-2026-11-24-more-markets', 'Arsenal FC vs. BV Borussia 09 Dortmund: O/U 3.5', 'Arsenal FC vs. BV Borussia 09 Dortmund - More Markets', 'Under', 1)
o['prop'] = d('nba-mem-cha-2026-11-23-points-ja-morant-24pt5', 'nba-mem-cha-2026-11-23-player-props', 'Ja Morant: Points O/U 24.5', 'Grizzlies vs. Hornets - Player Props', 'Over', 0, smt='points', mline=24.5)
o['lookalike'] = d('ucl-bet-psv-2026-11-24', 'ucl-bet-psv-2026-11-24', 'Will Real Betis win on 2026-11-24?', 'Real Betis vs. PSV', 'Yes', 0)
# both teams to score (a real Polymarket market slug '<game>-btts'): Yes / No, never a moneyline by outcome order; the same as a
# combo leg (sports_market_type 'both_teams_to_score'); other markets of their own ('-halftime-result', '-first-to-score') and a
# Yes / No market with no kind are no moneyline either
BT = ('ucl-ars-bvb-2026-11-24-btts', 'ucl-ars-bvb-2026-11-24-more-markets', 'Arsenal FC vs. BV Borussia 09 Dortmund: Both Teams to Score', 'Arsenal FC vs. BV Borussia 09 Dortmund - More Markets')
o['bttsYes'] = d(*BT, 'Yes', 0)
o['bttsNo'] = d(*BT, 'No', 1)
o['bttsCombo'] = d('ucl-ars-bvb-2026-11-24-btts', 'ucl-ars-bvb-2026-11-24', 'Arsenal FC vs. BV Borussia 09 Dortmund: Both Teams to Score', 'Arsenal FC vs. BV Borussia 09 Dortmund', 'Yes', 0, smt='both_teams_to_score')
o['half'] = d('ucl-ars-bvb-2026-11-24-halftime-result', 'ucl-ars-bvb-2026-11-24-halftime-result', 'Arsenal FC vs. BV Borussia 09 Dortmund: Halftime Result', 'Arsenal FC vs. BV Borussia 09 Dortmund - Halftime Result', 'Arsenal FC', 0)
o['first'] = d('ucl-ars-bvb-2026-11-24-first-to-score', 'ucl-ars-bvb-2026-11-24-more-markets', 'Arsenal FC vs. BV Borussia 09 Dortmund: First to Score', 'Arsenal FC vs. BV Borussia 09 Dortmund - More Markets', 'Arsenal FC', 0)
o['yesNoKind'] = d('nba-mem-cha-2026-11-23', 'nba-mem-cha-2026-11-23', 'Grizzlies vs. Hornets: Will there be overtime?', 'Grizzlies vs. Hornets', 'Yes', 0)
print(json.dumps(o))`;
    const rr = spawnSync('python3', ['-I', '-c', py], { cwd: ROOT, encoding: 'utf8' }), o = rr.status === 0 ? JSON.parse(rr.stdout) : {};
    const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    check('strict match: both teams and the date find the feed game, either way round (home / away from the feed)', eq(o.exact, ['nba-CHA-MEM-2026-11-24', false]) && eq(o.swapped, ['nba-CHA-MEM-2026-11-24', true]), JSON.stringify([o.exact, o.swapped]) + (rr.stderr || '').slice(-300));
    check('strict match: Gamma\'s start within 6 hours of the feed\'s, not 7; another day or another sport is no match', eq(o.gamma, ['nba-CHA-MEM-2026-11-24', false]) && o.late === null && o.wrongDay === null && o.wrongSport === null);
    check('strict match: a lookalike team doesn\'t match (Real Betis vs. PSV is not Real Madrid vs. PSV; Liverpool vs. Napoli is not Manchester City vs. Napoli: one side alone is not enough)', o.betis === null && eq(o.madrid, ['soccer-RMA-PSV-2026-11-24', false]) && o.oneSide === null);
    check('strict match: a bare college nickname counts only when the abbreviation runs through the full name (WMICH: Western Michigan)', o.nickOnly === null && eq(o.nickBacked, ['ncaaf-WMU-M-OH-2026-11-25', false]));
    check('strict match: a tie is no match (two equal games, or the same teams both ways round)', o.tie === null && o.bothWays === null);
    check('describe: a spread signed for the side held (the underdog +5.5: no engine key; the favourite -5.5: A5.5 on the NBA ladder)',
      !!o.spreadDog && o.spreadDog.market === 'spread' && o.spreadDog.side === 'home' && o.spreadDog.line === 5.5 && o.spreadDog.key === null && o.spreadFav.side === 'away' && o.spreadFav.line === -5.5 && o.spreadFav.key === 'A5.5', JSON.stringify([o.spreadDog, o.spreadFav]));
    check('describe: "No" on a draw is either team to win (DC12); a soccer under on the ladder (U3.5); a player prop with its player and stat (no engine key)',
      !!o.noDraw && o.noDraw.market === 'other' && o.noDraw.key === 'DC12' && o.under.market === 'total' && o.under.side === 'under' && o.under.line === 3.5 && o.under.key === 'U3.5' &&
      o.prop.market === 'prop' && o.prop.side === 'over' && o.prop.line === 24.5 && o.prop.player === 'Ja Morant' && o.prop.stat === 'pts' && o.prop.gid === 'nba-CHA-MEM-2026-11-24' && o.prop.key === null, JSON.stringify([o.noDraw, o.under, o.prop]));
    check('describe: a lookalike market (Real Betis vs. PSV) gets no game id and no key', !!o.lookalike && o.lookalike.gid === null && o.lookalike.key === null && o.lookalike.market === 'ml', JSON.stringify(o.lookalike));
    check('describe: both teams to score ("-btts" market slug) is Yes = BTTS, No = BTTSN, never a moneyline (also as a combo leg)',
      !!o.bttsYes && o.bttsYes.market === 'other' && o.bttsYes.key === 'BTTS' && o.bttsYes.side === null && o.bttsYes.gid === 'soccer-ARS-BVB-2026-11-24' &&
      !!o.bttsNo && o.bttsNo.market === 'other' && o.bttsNo.key === 'BTTSN' && !!o.bttsCombo && o.bttsCombo.key === 'BTTS' && o.bttsCombo.market === 'other', JSON.stringify([o.bttsYes, o.bttsNo, o.bttsCombo]));
    check('describe: a halftime result, a first to score and a Yes / No market of another kind are not moneylines (no side, no key)',
      [o.half, o.first, o.yesNoKind].every(x => !!x && x.market === 'other' && x.side === null && x.key === null), JSON.stringify([o.half, o.first, o.yesNoKind]));
  }

  // ---------- tracked picks ----------
  const T = F.tracked, tp = T.picks;
  const find = (day, title) => tp.find(p => p.day === day && p.title.startsWith(title));
  check('tracked: carried over from the previous file (since kept)', T.since === '2026-10-01' && !!find('2026-11-20', 'Kings vs. Celtics') && find('2026-11-20', 'Kings vs. Celtics').res === true);
  check('tracked: a pick settled from the bettor\'s own resolved position (lost)', find('2026-11-21', 'Heat vs. Pacers') && find('2026-11-21', 'Heat vs. Pacers').res === false);
  check('tracked: a pick settled from Polymarket\'s resolutions (won)', find('2026-11-21', 'Will FC Alverca') && find('2026-11-21', 'Will FC Alverca').res === true);
  check('tracked: a pick older than 30 days dropped, an open one still open', !tp.some(p => p.day < '2026-10-24') && find('2026-11-22', 'Bulls vs. Cavaliers').res === null);
  const tw = find('2026-11-22', 'Will FC Twente');
  check('tracked: a pick that resolved 50-50 is void and returns its payout share (0.50)', !!tw && tw.res === 'void' && tw.pay === .5);
  check('tracked: every pick says whether it is a single or a combo', tp.every(p => ['single', 'combo'].includes(p.kind)));
  const tc = tp.filter(p => p.kind === 'combo'), cw = find('2026-11-20', '2-leg Polymarket parlay'), cl = find('2026-11-22', '2-leg Polymarket parlay'), cv = find('2026-11-21', '2-leg Polymarket parlay');
  check('tracked combos settle from each leg: won only when every leg won', !!cw && cw.res === true && cw.legs.every(l => l.res === true));
  check('tracked combos: one lost leg loses the combo', !!cl && cl.res === false && cl.legs.some(l => l.res === false) && cl.legs.some(l => l.res === true));
  check('tracked combos: a void leg comes off (the rest won, so the combo won)', !!cv && cv.res === true && cv.legs.map(l => l.res).join() === 'void,true');
  const todaySingles = tp.filter(p => p.day === DAY && p.kind === 'single'), todayCombos = tp.filter(p => p.day === DAY && p.kind === 'combo');
  check('tracked: today\'s open picks and backed combos added once each, with what they are (market, side, line, game id, key)',
    todaySingles.length === opens.length && todayCombos.length === F.bettors.reduce((a, b) => a + b.combos.length, 0) && new Set(tp.map(p => p.wallet + p.cond + p.oi)).size === tp.length &&
    todaySingles.every(p => FIELDS.every(f => f in p) && opens.some(o => o.cond === p.cond && o.oi === p.oi && o.gid === p.gid && o.key === p.key && o.line === p.line)) &&
    todayCombos.every(p => p.res === null && p.outcome === 'All legs' && p.legs.length >= 2 && p.legs.every(l => FIELDS.every(f => f in l))));
  // per bettor, recomputed: singles counted, and a share of each settled pick (single or combo) staked at its price and returned
  // when it won (1), lost (0), a void single (its payout share) or a combo with every leg void (its price back)
  const rnd4 = x => Math.round(x * 1e4) / 1e4, by = {};
  for (const p of tp) {
    const x = by[p.wallet] || (by[p.wallet] = { n: 0, won: 0, lost: 0, void: 0, staked: 0, returned: 0, combos: { n: 0, won: 0, lost: 0, void: 0, staked: 0, returned: 0 } });
    const y = p.kind === 'combo' ? x.combos : x;
    y.n++; y.won += p.res === true; y.lost += p.res === false; y.void += p.res === 'void';
    if (p.res !== null) { const back = p.res === true ? 1 : p.res === false ? 0 : p.kind === 'combo' ? p.price : p.pay;
      for (const z of p.kind === 'combo' ? [x, x.combos] : [x]) { z.staked += p.price; z.returned += back; } }
  }
  for (const x of Object.values(by)) for (const z of [x, x.combos]) { z.staked = rnd4(z.staked); z.returned = rnd4(z.returned); }
  check('tracked: per-bettor counts, money staked and returned, and parlays on their own, recomputed from the picks', JSON.stringify(Object.keys(by).sort().map(k => by[k])) === JSON.stringify(Object.keys(T.byBettor).sort().map(k => T.byBettor[k])),
    JSON.stringify(T.byBettor[W('06')]));
  check('tracked: the void pick counts as neither won nor lost; fixture-sharp-b returned 2.5 on 1.17 staked', T.byBettor[W('06')].void === 1 && T.byBettor[W('06')].staked === 1.17 && T.byBettor[W('06')].returned === 2.5 && T.byBettor[W('06')].combos.won === 1);
  const OUT2 = path.join(TMP, 'f2b.json'), r2 = tool('--offline', '--fixtures', 'tests/fixtures/f2', '--day', DAY, '--out', OUT2, '--prev', OUT);
  const F2 = J(OUT2);
  check('a second run on its own output adds no pick twice', r2.status === 0 && F2.tracked.picks.length === tp.length && F2.tracked.since === T.since && JSON.stringify(F2.tracked.byBettor) === JSON.stringify(T.byBettor));
  // a settled pick is kept slim (only what its record and result read), so 30 days of tracking don't crowd out the lines: 160
  // more settled singles in the previous file's full format (about 7 a day) leave the lines as they were
  const SETTLED = ['day', 'kind', 'wallet', 'name', 'title', 'outcome', 'price', 'res', 'pay', 'end', 'cond', 'oi'];
  check('tracked: a settled pick keeps only day, kind, wallet, name, title, outcome, price, result, payout, end and its market id (a combo\'s legs: title, outcome, result)',
    tp.filter(p => p.res !== null).length >= 5 && tp.filter(p => p.res !== null).every(p => Object.keys(p).every(k => SETTLED.includes(k) || k === 'legs') && (!p.legs || p.legs.every(L => Object.keys(L).every(k => ['title', 'outcome', 'res'].includes(k))))) &&
    tp.filter(p => p.res === null && p.day === DAY).every(p => p.kind === 'combo' || FIELDS.every(f => f in p)), JSON.stringify(tp.find(p => p.res !== null)).slice(0, 300));
  {
    const base = J(path.join(FXD, 'prev-fantasy2.json')), full = J(OUT).bettors.flatMap(b => b.open.map(x => ({ b, x })))[0];
    const extra = Array.from({ length: 160 }, (_, i) => ({ day: `2026-11-${String(1 + (i % 22)).padStart(2, '0')}`, kind: 'single', wallet: full.b.wallet, name: full.b.name, title: `${full.x.title} #${i}`,
      outcome: full.x.outcome, price: 0.55, stake: '$1k-10k', ...Object.fromEntries(FIELDS.map(f => [f, full.x[f] === undefined ? null : full.x[f]])), end: `2026-11-${String(2 + (i % 21)).padStart(2, '0')}`,
      url: full.x.url, cond: '0x' + String(i).padStart(64, 'e'), oi: 0, res: i % 3 ? true : false }));
    const PV = path.join(TMP, 'prev-long.json'), OUT3 = path.join(TMP, 'f2-long.json');
    fs.writeFileSync(PV, JSON.stringify({ ...base, tracked: { ...base.tracked, picks: [...base.tracked.picks, ...extra] } }));
    const r3 = tool('--offline', '--fixtures', 'tests/fixtures/f2', '--day', DAY, '--out', OUT3, '--prev', PV), F3 = r3.status === 0 ? J(OUT3) : null;
    check('a long tracked history (160 more settled picks) doesn\'t thin Fantasy 2.0\'s lines further, and the file stays under 300 KB',
      !!F3 && F3.tracked.picks.length === tp.length + 160 && F3.lines.length === F.lines.length && F3.notes[0] === F.notes[0] && fs.statSync(OUT3).size < 300000,
      F3 ? `${F3.lines.length} vs ${F.lines.length} lines, ${fs.statSync(OUT3).size} bytes; ${F3.notes[0]}` : (r3.stderr || '').slice(-300));
  }

  // ---------- honest words, no secrets ----------
  const words = [...F.notes, ...L.flatMap(o => o.why), ...F.parlays.map(Pz => Pz.why), ...F.bettors.map(b => b.why)].join(' | ');
  check('no "guaranteed", "lock" or "due" in the notes, reasons and bettor lines', !BANNED.test(words), (words.match(BANNED) || [])[0]);
  check('notes say the lines are our estimates, the bettors come only from Polymarket and past profit doesn\'t make a pick safe',
    F.notes.some(n => /estimate/.test(n) && /not sportsbook/.test(n)) && F.notes.some(n => /only from Polymarket/.test(n) && /blocked/.test(n)) && F.notes.some(n => /Past profit doesn't make/.test(n)));
  const SECRET = /api[_-]?key|apikey|secret|passphrase|private[_-]?key|bearer|authorization|POLY_|seed phrase|mnemonic/i;
  check('no secrets: the output, the saved inputs and the tool hold no keys or auth headers', !SECRET.test(text) && !SECRET.test(fs.readFileSync(path.join(FXD, 'polymarket.json'), 'utf8')) &&
    !/Authorization|api[_-]?key|POLY_/i.test(fs.readFileSync(path.join(ROOT, 'tools/fantasy2.py'), 'utf8')));

  // ---------- a source that fails keeps the last file's section ----------
  const FD = path.join(TMP, 'fx'); fs.mkdirSync(FD);
  fs.copyFileSync(path.join(FXD, 'boxes.json'), path.join(FD, 'boxes.json'));
  fs.writeFileSync(path.join(FD, 'manifest.json'), JSON.stringify({ day: DAY, injuries: path.join(FXD, man.injuries), feed: path.join(FXD, man.feed), prev: OUT }));
  fs.copyFileSync(path.join(FXD, 'espn.json'), path.join(FD, 'espn.json'));  // no polymarket.json: Polymarket "down"
  const OUT3 = path.join(TMP, 'f2c.json'), r3 = tool('--offline', '--fixtures', FD, '--day', DAY, '--out', OUT3), F3 = J(OUT3);
  check('Polymarket down: the bettors, copy list and tracking are kept from the last file, and the notes say so',
    r3.status === 0 && JSON.stringify(F3.bettors) === JSON.stringify(F.bettors) && JSON.stringify(F3.tracked) === JSON.stringify(F.tracked) && JSON.stringify(F3.copy) === JSON.stringify(F.copy) &&
    F3.notes.some(n => /Polymarket couldn't be read/.test(n)) && F3.lines.length === F.lines.length);
  fs.unlinkSync(path.join(FD, 'espn.json')); fs.copyFileSync(path.join(FXD, 'polymarket.json'), path.join(FD, 'polymarket.json'));  // ESPN "down"
  const OUT4 = path.join(TMP, 'f2d.json'), r4 = tool('--offline', '--fixtures', FD, '--day', DAY, '--out', OUT4), F4 = J(OUT4);
  check('ESPN down: the games, lines, parlays and plays are kept from the last file, and the notes say so',
    r4.status === 0 && JSON.stringify(F4.lines) === JSON.stringify(F.lines) && JSON.stringify(F4.parlays) === JSON.stringify(F.parlays) && JSON.stringify(F4.games) === JSON.stringify(F.games) &&
    F4.notes.some(n => /ESPN's scoreboard couldn't be read/.test(n)));

  const sums = Object.fromEntries(fs.readdirSync(path.join(FXD, 'grade')).filter(f => f.startsWith('summary-')).map(f => [f.slice(8, -5), J(path.join(FXD, 'grade', f))]));
  // ---------- inputs changed on purpose (temp copies of the fixtures) ----------
  const fxCopy = (name, boxes, injuries) => { const D = path.join(TMP, name); fs.mkdirSync(D);
    fs.writeFileSync(path.join(D, 'boxes.json'), JSON.stringify(boxes));
    const injP = path.join(D, 'injuries.json'); fs.writeFileSync(injP, JSON.stringify(injuries));
    fs.writeFileSync(path.join(D, 'manifest.json'), JSON.stringify({ day: DAY, injuries: injP, feed: path.join(FXD, man.feed), prev: path.join(FXD, man.prev) }));
    for (const f of ['espn.json', 'polymarket.json']) fs.copyFileSync(path.join(FXD, f), path.join(D, f));
    return D; };
  const INJ0 = J(path.join(FXD, man.injuries));
  {
    // next man up with his minutes down: Sandro Mamukelashvili averaged 9.0 points in the games the starter missed, under his
    // own 10.1, but above his minutes-scaled mean once his last 5 bench games are cut to 55% of their minutes
    const B2 = J(path.join(FXD, 'boxes.json')), who = 'Sandro Mamukelashvili';
    const rows = B2.games.slice().sort((a, b) => (a.day + a.date + a.id < b.day + b.date + b.id ? -1 : 1)).flatMap(g => Object.values(g.rows).flatMap(rs => rs.filter((r, i) => r[0] === who && i >= 5 && r.length > 2 && r[2] > 0)));
    rows.slice(-5).forEach(r => { r[2] = Math.round(r[2] * 0.55); });
    const D = fxCopy('minsdown', B2, INJ0), O = path.join(TMP, 'minsdown.json'), rr = tool('--offline', '--fixtures', D, '--day', DAY, '--out', O), M = J(O);
    const { teamGames: tg2, P: P2 } = boxIndex(B2.games), sp = M.lines.find(o => o.name === who && o.stat === 'pts' && o.sneaky);
    const v = sp ? kindGames(P2.get(sp.player).games, 'bench').map(g => g.pts) : [];
    check('next man up, minutes down: his points line has a boost below his own average and the minutes note', rr.status === 0 && !!sp && sp.boost && sp.boost.avg < mean(v) && sp.why.some(w => /Minutes down lately/.test(w)), sp ? `${sp.id} boost ${sp.boost && sp.boost.avg} vs ${mean(v).toFixed(2)}` : 'no line');
    const nmP = M.parlays.find(x => x.id === 'f2-nextman');
    check('next man up, minutes down: that line stays out of the Next man up parlay, and every leg there beat his own average', !!nmP && !nmP.legs.includes(sp && sp.id) && !nextmanBad(M, P2, tg2).length, nmP ? nmP.legs.join(', ') : 'no parlay');
  }
  {
    // the injury report spells a name without the dots the box score has (K.J. / KJ): still the same player, so he is out
    const B3 = JSON.parse(fs.readFileSync(path.join(FXD, 'boxes.json'), 'utf8').replaceAll('"Keaton Wagler"', '"K.J. Wagler"'));
    const D = fxCopy('dots', B3, { ...INJ0, injuries: [...INJ0.injuries, { sport: 'nba', team: 'LAC', player: 'KJ Wagler', status: 'out' }] });
    const O = path.join(TMP, 'dots.json'), rr = tool('--offline', '--fixtures', D, '--day', DAY, '--out', O), M = J(O);
    check('injury names match without their dots (box score "K.J. Wagler", report "KJ Wagler" out): no line, no parlay leg, said in the notes',
      rr.status === 0 && F.lines.some(o => o.name === 'Keaton Wagler') && !M.lines.some(o => /Wagler/.test(o.name)) && !M.parlays.some(Pz => Pz.legs.some(id => /wagler/.test(id))) && M.notes.some(n => /out or doubtful/.test(n)), (rr.stderr || '').slice(-200));
  }
  {
    // names across sources, the Retry-After header (seconds or an HTTP date: a date used to crash the run) and a host that
    // keeps failing (given up on for the rest of the run, so its section is kept from the last file)
    const py = `
import importlib.util, json, email.message, urllib.error
from datetime import datetime, timezone, timedelta
from email.utils import format_datetime
spec = importlib.util.spec_from_file_location('f2', 'tools/fantasy2.py'); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
now = datetime.now(timezone.utc); out = {}
out['nm'] = [m.nm(x) for x in ('P.J. Washington', 'PJ Washington', 'T.J. McConnell', 'TJ McConnell', 'Gary Trent Jr.', 'Gary Trent', 'Jimmy Butler III', 'Jimmy Butler')]
out['ra'] = [m.retry_after('7'), m.retry_after(None), m.retry_after('soon'), m.retry_after(format_datetime(now + timedelta(seconds=12), usegmt=True)), m.retry_after(format_datetime(now - timedelta(minutes=5), usegmt=True)), m.retry_after('3600')]
calls, waits = [], []
def urlopen(req, timeout=None):
    calls.append(req.full_url)
    if 'polymarket' in req.full_url:
        h = email.message.Message(); h['Retry-After'] = format_datetime(datetime.now(timezone.utc) + timedelta(seconds=9), usegmt=True)
        raise urllib.error.HTTPError(req.full_url, 429, 'Too Many Requests', h, None)
    raise TimeoutError('timed out')
m.urllib.request.urlopen = urlopen; m.time.sleep = lambda s: waits.append(s)
try:
    out['r429'] = m.net.get('https://data-api.polymarket.com/v2/leaderboard?time_period=month'); out['n429'] = len(calls); out['w429'] = waits[:3]
except Exception as e:
    out['err'] = repr(e)
calls.clear()
for i in range(m.Net.GIVE_UP + 3):
    m.net.get(f'https://site.api.espn.com/x?{i}')
out['downCalls'] = len(calls); out['giveUp'] = m.Net.GIVE_UP
print(json.dumps(out))`;
    const rr = spawnSync('python3', ['-I', '-c', py], { cwd: ROOT, encoding: 'utf8' }), o = rr.status === 0 ? JSON.parse(rr.stdout) : {};
    check('names match across sources: dots and suffixes (P.J. = PJ, T.J. = TJ, Jr. / III dropped)', !!o.nm && o.nm[0] === o.nm[1] && o.nm[2] === o.nm[3] && o.nm[4] === o.nm[5] && o.nm[6] === o.nm[7], JSON.stringify(o.nm) + (rr.stderr || '').slice(-300));
    check('Retry-After: seconds or an HTTP date, 5 s when unreadable, kept within 0-30 s', !!o.ra && o.ra[0] === 7 && o.ra[1] === 5 && o.ra[2] === 5 && o.ra[3] > 9 && o.ra[3] <= 12 && o.ra[4] === 0 && o.ra[5] === 30, JSON.stringify(o.ra));
    check('a 429 with a date Retry-After no longer crashes the run: 3 tries, waits as asked, then gives up on that read', !o.err && o.r429 === null && o.n429 === 3 && o.w429.every(w => w > 6 && w <= 9), o.err || JSON.stringify(o.w429));
    check('a host that keeps failing is given up on for the rest of the run (bounded time)', o.downCalls === o.giveUp * 3, `${o.downCalls} requests`);
  }
  {
    // the box scores the tool writes into the shared cache (.work/box/nba) are exactly tools/leg_pairs.py's format: its own
    // extract() (loaded from its source, with saved ESPN summaries in place of the network) gives the same bytes. A replayed
    // run (--offline --replay: the 2026-11-23 scoreboard and six summaries) writes them into a temp --cache with the day index.
    const SB = J(path.join(FXD, 'grade', 'scoreboard-20261123.json')), E = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/';
    const RP = { [`${E}scoreboard?dates=20261123`]: SB };
    for (const id of Object.keys(sums)) RP[`${E}summary?event=${id}`] = sums[id];
    const RPF = path.join(TMP, 'replay.json'); fs.writeFileSync(RPF, JSON.stringify(RP));
    const CD = path.join(TMP, 'cache'); fs.mkdirSync(CD);
    const done = []; for (let t = Date.parse('2026-10-20T12:00:00Z'); t <= Date.parse('2026-11-22T12:00:00Z'); t += 864e5) done.push(new Date(t).toISOString().slice(0, 10));
    fs.writeFileSync(path.join(CD, 'nba-days.json'), JSON.stringify({ ev: {}, done }));
    const O = path.join(TMP, 'replay-out.json');
    const rr = tool('--offline', '--replay', RPF, '--cache', CD, '--day', '2026-11-24', '--feed', path.join(FXD, man.feed), '--injuries', path.join(FXD, man.injuries), '--prev', path.join(TMP, 'none.json'), '--out', O);
    const written = fs.existsSync(path.join(CD, 'nba')) ? fs.readdirSync(path.join(CD, 'nba')).sort() : [];
    const IDX = J(path.join(CD, 'nba-days.json'));
    check('a replayed run writes the box scores it lacked into the cache, one file per game, and indexes the day', rr.status === 0 && written.join() === Object.keys(sums).sort().map(id => id + '.json').join() &&
      SB.events.every(e => IDX.ev[e.id] === e.date) && IDX.done.includes('2026-11-23'), written.join() + ' ' + (rr.stderr || '').slice(-300));
    const py = `
import ast, json, os, sys, re
from collections import defaultdict
src = ast.parse(open('tools/leg_pairs.py').read())
ns = {'defaultdict': defaultdict, 're': re, 'API': ''}
keep = [n for n in src.body if (isinstance(n, ast.FunctionDef) and n.name == 'extract') or (isinstance(n, ast.Assign) and any(getattr(t, 'id', '') == 'num' for t in n.targets))]
exec(compile(ast.Module(body=keep, type_ignores=[]), 'leg_pairs.py', 'exec'), ns)
import importlib.util
spec = importlib.util.spec_from_file_location('f2', 'tools/fantasy2.py'); f2 = importlib.util.module_from_spec(spec); spec.loader.exec_module(f2)
G = os.environ['F2_GRADE']; CD = os.environ['F2_CACHE']; SB = json.load(open(os.path.join(G, 'scoreboard-20261123.json')))
dates = {e['id']: e['date'][:10] for e in SB['events']}
out = {}
for f in sorted(os.listdir(G)):
    if not f.startswith('summary-'):
        continue
    eid = f[8:-5]; S = json.load(open(os.path.join(G, f))); ns['get'] = lambda url, S=S: S
    lp = json.dumps(ns['extract']('nba', 'basketball/nba', eid, dates[eid]), separators=(',', ':'))
    me = json.dumps(f2.extract_nba(S, eid, dates[eid]), separators=(',', ':'))
    cached = open(os.path.join(CD, 'nba', eid + '.json')).read() if os.path.exists(os.path.join(CD, 'nba', eid + '.json')) else None
    order = [a['athlete']['displayName'] for side in S['boxscore']['players'] for a in side['statistics'][0]['athletes'] if a.get('stats') and str(a['stats'][0]) not in ('', '0', '--')]
    out[eid] = {'same': lp == me, 'cache': cached == lp, 'order': [p['name'] for p in json.loads(lp)['players']] == order, 'n': len(json.loads(lp)['players'])}
print(json.dumps(out))`;
    const rp = spawnSync('python3', ['-I', '-c', py], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, F2_GRADE: path.join(FXD, 'grade'), F2_CACHE: CD } });
    const X = rp.status === 0 ? JSON.parse(rp.stdout) : {};
    check('the NBA box-score format matches tools/leg_pairs.py\'s extract() byte for byte on 6 saved ESPN summaries, rows in ESPN\'s order (starters first)',
      Object.keys(X).length === 6 && Object.values(X).every(x => x.same && x.order && x.n >= 16), JSON.stringify(X) + (rp.stderr || '').slice(-300));
    check('the cache files the replayed run wrote are those same bytes', Object.keys(X).length === 6 && Object.values(X).every(x => x.cache), JSON.stringify(X));
  }

  // ---------- recs.mjs: saved and graded (a copy of recs.json, saved ESPN summaries, no network) ----------
  const lineOf = (box, name) => { for (const side of box.boxscore.players) { const st = side.statistics[0], lab = st.labels;
    for (const a of st.athletes) if (nk(a.athlete.displayName) === nk(name) && a.stats.length) return { pts: +a.stats[lab.indexOf('PTS')], reb: +a.stats[lab.indexOf('REB')], ast: +a.stats[lab.indexOf('AST')] }; } return null; };
  check('nbaStat sums pra and pr', nbaStat({ pts: 12, reb: 7, ast: 3 }, 'pra') === 22 && nbaStat({ pts: 12, reb: 7, ast: 3 }, 'pr') === 19 && nbaStat({ pts: 12, reb: 7, ast: 3 }, 'reb') === 7 && nbaStat({ pts: 12 }, 'pra') === null && nbaStat({ pts: 1, reb: 1, ast: 1 }, 'blk') === null);
  const box = sums['401910042'], who = box.boxscore.players[0].statistics[0].athletes.find(a => a.stats.length).athlete.displayName, ln = lineOf(box, who);
  const leg = (stat, thr) => ({ player: { name: who, team: 'X', stat, thr, under: false } });
  check('gradeNbaLeg: pra and pr legs on a saved summary (N+ needs N or more)', gradeNbaLeg(leg('pra', ln.pts + ln.reb + ln.ast), box).res === true && gradeNbaLeg(leg('pra', ln.pts + ln.reb + ln.ast + 1), box).res === false &&
    gradeNbaLeg(leg('pr', ln.pts + ln.reb), box).actual === `${ln.pts + ln.reb} pr`, `${who} ${JSON.stringify(ln)}`);
  const dnpName = box.boxscore.players.flatMap(s => s.statistics[0].athletes).find(a => !a.stats.length);
  check('gradeNbaLeg: a player with no stats is void; one nobody in the game resembles is void; a namesake keeps it pending',
    (!dnpName || gradeNbaLeg({ player: { name: dnpName.athlete.displayName, stat: 'pts', thr: 1 } }, box).res === 'void') &&
    gradeNbaLeg({ player: { name: 'Zzyzx Qwerty', stat: 'pts', thr: 1 } }, box).res === 'void' && gradeNbaLeg({ player: { name: 'Someone ' + who.split(' ').pop(), stat: 'pts', thr: 1 } }, box) === null);
  const saved = f2Parlays(J(path.join(ROOT, 'tests/fixtures/fantasy2-2026-11-23.json')));
  const KEY = /^P:[a-z0-9-]+-(pts|reb|ast|pra|pr)~(nba-[A-Z]{2,4}-[A-Z]{2,4}-\d{4}-\d{2}-\d{2}|espn:\d+):\d+$/;
  check('f2Parlays: legs with the feed gid or espn:<id>, key, label, p, sport, feed team codes, start and player', saved.length === 3 && saved.every(Pz => Pz.tab === 'fantasy2' && Pz.result === 'pending' && Pz.legs.every(Lg =>
    KEY.test(Lg.key) && Lg.key.includes('~' + Lg.gid + ':') && Lg.sport === 'nba' && /^[A-Z]{2,4}$/.test(Lg.home) && /^[A-Z]{2,4}$/.test(Lg.away) && Lg.start && Lg.p > 0 && Lg.label.startsWith(Lg.player.name + ' ' + Lg.player.thr + '+ ') &&
    Lg.player.name && Lg.player.team && Lg.player.stat && Number.isInteger(Lg.player.thr))) && saved.some(Pz => Pz.legs.some(Lg => Lg.gid.startsWith('espn:'))));
  const RC = path.join(TMP, 'recs.json');
  fs.writeFileSync(RC, JSON.stringify({ updated: null, days: [{ day: DAY, made: 'x', parlays: [{ id: 'old', tab: 'picks', title: 'kept', p: .5, result: 'lost', legs: [] }] }] }));
  const recs = (args, env) => spawnSync('node', ['tools/recs.mjs', ...args], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, RECS_FILE: RC, F2_FILE: path.join(ROOT, 'tests/fixtures/fantasy2-2026-11-23.json'), ...env } });
  const s1 = recs(['snapshot', '--only', 'fantasy2'], { RECS_TODAY: DAY });
  let RJ = J(RC), day = RJ.days.find(d => d.day === DAY);
  check('recs.mjs snapshot --only fantasy2 saves the 3 parlays for the file\'s day, other tabs untouched', s1.status === 0 && day.parlays.filter(Pz => Pz.tab === 'fantasy2').length === 3 && day.parlays.some(Pz => Pz.id === 'old'), (s1.stdout + s1.stderr).trim());
  const s2 = recs(['snapshot', '--only', 'fantasy2'], {});
  check('a fantasy2.json for a day already past is not saved again', s2.status === 0 && /not saved/.test(s2.stdout) && J(RC).days.find(d => d.day === DAY).parlays.length === 4);
  // add a pra / pr parlay on a game the feed doesn't carry (espn:<id>), then grade everything from the saved summaries
  const box2 = sums['401910044'], who2 = box2.boxscore.players[1].statistics[0].athletes.find(a => a.stats.length).athlete.displayName, ln2 = lineOf(box2, who2);
  RJ = J(RC); day = RJ.days.find(d => d.day === DAY);
  const mk = (stat, thr) => ({ gid: 'espn:401910044', key: `P:${nk(who2)}-${stat}~espn:401910044:${thr}`, label: `${who2} ${thr}+ ${stat}`, p: .8, sport: 'nba', comp: 'NBA', home: 'LAL', away: 'UTA', start: '2026-11-24T03:00:00Z', player: { name: who2, team: 'UTA', stat, thr, under: false } });
  day.parlays.push({ id: 'f2-test-sums', tab: 'fantasy2', title: 'sums', p: .64, result: 'pending', legs: [mk('pra', ln2.pts + ln2.reb + ln2.ast), mk('pr', ln2.pts + ln2.reb + 1)] });
  fs.writeFileSync(RC, JSON.stringify(RJ));
  const g1 = recs(['grade'], { RECS_ESPN_DIR: path.join(FXD, 'grade') });
  RJ = J(RC); day = RJ.days.find(d => d.day === DAY);
  const gl = day.parlays.filter(Pz => Pz.tab === 'fantasy2').flatMap(Pz => Pz.legs);
  let gradeBad = [];
  for (const Lg of gl) { const ev = Lg.gid.startsWith('espn:') ? Lg.gid.slice(5) : F.games.find(g => g.gid === Lg.gid).espn, l = lineOf(sums[ev], Lg.player.name);
    const want = l ? nbaStat(l, Lg.player.stat) >= Lg.player.thr : 'void'; if (Lg.res !== want) gradeBad.push(`${Lg.label}: ${Lg.res} vs ${want}`); }
  check('recs.mjs grade: every Fantasy 2.0 leg graded from the saved box scores (feed and espn: games, pra / pr sums)', g1.status === 0 && !gradeBad.length && gl.length >= 10, gradeBad.slice(0, 3).join('; ') || (g1.stderr || '').slice(-300));
  const sumP = day.parlays.find(Pz => Pz.id === 'f2-test-sums');
  check('the pra leg at his exact total hits, the pr leg one above misses: the parlay is lost', sumP.legs[0].res === true && sumP.legs[1].res === false && sumP.result === 'lost' && sumP.legs[0].actual === `${ln2.pts + ln2.reb + ln2.ast} pra`);
  check('parlay results follow their legs', day.parlays.filter(Pz => Pz.tab === 'fantasy2').every(Pz => Pz.result === (Pz.legs.some(Lg => Lg.res === false) ? 'lost' : Pz.legs.every(Lg => Lg.res === true) ? 'won' : Pz.result)));
} catch (e) {
  check('no exception', false, e.stack);
}
fs.rmSync(TMP, { recursive: true, force: true });
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
