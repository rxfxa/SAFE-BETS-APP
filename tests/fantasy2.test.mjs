// Fantasy 2.0 ('fantasy2', fantasy2.js; spec docs/fantasy2.md) on a saved fantasy2.json and the 2026-11-23 slate (clock fixed at
// 2026-11-23T12:00Z, the Los Angeles day 2026-11-23): the sidebar wiring (after Fantasy Parlay, both modes), the file loaded only
// when the tab opens, the four views, the parlay cards (legs, chances and fair odds, next-man-up notes, no injured player),
// ⇄ swaps that keep the rules with undo (kept for the day), the 500,000-run sim (seeded: repeatable; each leg's rate = his own
// bench games; the parlay close to the legs multiplied), Save to My Parlays (custom legs, graded by hand), Open in builder,
// the Off the books table and its filters, the bettors (escaping, safe links, stakes as buckets), great plays and the profile
// sheet, the failed-load / no-games / thin-day / old-file states, 390 and 1280 px with no horizontal scroll, no page errors,
// and the tiers: Free sees the blurred preview, Mid opens it (the 500,000-run button is High, saving needs Fantasy).
// The fixture is the tool's own offline output (tools/fantasy2.py on tests/fixtures/f2; tests/fantasy2-tool.test.mjs keeps it
// byte for byte); a hostile copy of it (usernames, market titles and links as an attacker would write them) runs on its own page.
// Run: node tests/fantasy2.test.mjs
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { open, check, done, FX, ROOT } from './lib/harness.mjs';

// the fixture: tools/fantasy2.py --offline --fixtures tests/fixtures/f2 --day 2026-11-23 (also pinned in tests/engine.test.mjs)
const FIXTURE = 'fantasy2-2026-11-23.json';
const F = JSON.parse(FX(FIXTURE));
const PIN = { 'fantasy2.json': FIXTURE };
const byId = new Map(F.lines.map(L => [L.id, L]));
const COLS = { pts: [5], reb: [6], ast: [7], pra: [5, 6, 7], pr: [5, 6] };
// each leg's chance in the runs, computed here from the file: his own bench games in the last 15 (a starter's line: his starts)
const benchRate = L => { const log = (F.players[L.player].log || []).filter(r => +r[4] > 0), use = L.kind === 'role' ? log.filter(r => +r[3]) : log.filter(r => !+r[3]); const G = (use.length ? use : log).slice(-15);
  return G.filter(r => COLS[L.stat].reduce((a, c) => a + r[c], 0) >= L.line).length / G.length; };
const pct = p => Math.round(p * 100) + '%';
const am = p => { const a = p >= 0.5 ? -Math.round(100 * p / (1 - p)) : Math.round(100 * (1 - p) / p); return a > 0 ? '+' + a : String(a); };
// the sneaky lines: per player and stat, the highest line with 8+ of the last 10 and 70%+
// (the file's own `sneaky` flags when it has them)
const SNEAKY = F.lines.some(L => typeof L.sneaky === 'boolean') ? new Set(F.lines.filter(L => L.sneaky === true).map(L => L.id)) : (() => { const best = new Map(); for (const L of F.lines) if (L.hits.l10[0] >= 8 && L.p >= 0.7) { const k = L.player + '|' + L.stat, b = best.get(k); if (!b || L.line > b.line) best.set(k, L); } return new Set([...best.values()].map(L => L.id)); })();
const flagged = L => ['questionable', 'day-to-day', 'doubtful', 'out'].includes(String(L.status || (F.players[L.player] || {}).status || '').toLowerCase());
const rules = (ids, pid) => { const L = ids.map(id => byId.get(id)); if (L.some(x => !x)) return false; if (new Set(L.map(x => x.player)).size !== L.length) return false;
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) if (L[i].team === L[j].team && L[i].stat === L[j].stat) return false;
  const per = {}; for (const x of L) per[x.game] = (per[x.game] || 0) + 1; if (Object.values(per).some(n => n > 2)) return false;
  return !L.some(flagged) && !L.some(x => x.kind === 'role') && (pid !== 'f2-nextman' || L.every(x => x.boost)); };

const stacks = [], conErr = [];
const watch = page => { page.on('pageerror', e => stacks.push(`${e.message} @ ${e.stack || ''}`)); page.on('console', m => { if (m.type() === 'error' && /fantasy2/.test(m.text() + (m.location() || {}).url)) conErr.push(m.text()); }); };
const noHScroll = page => page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
const view = async (page, v) => { await page.click(`[data-ui-seg="f2-view|${v}"]`); await page.waitForSelector(`.f2-root[data-f2-view="${v}"]`, { timeout: 5000 }); };

// ---------- 1. the sidebar, the lazy load, 390 px ----------
const { page, errors, browser } = await open({ width: 390, tab: 'slate', pins: PIN });
watch(page);
const asked = []; page.on('request', r => { if (/fantasy2\.json/.test(r.url())) asked.push(r.url()); });
await page.waitForTimeout(400);
let t = await page.evaluate(() => { const B = [...document.querySelectorAll('#tabs .tab[data-t]')].map(b => b.dataset.t); const b = document.querySelector('#tabs [data-t="fantasy2"]');
  let sep = b && b.previousElementSibling; while (sep && !sep.classList.contains('tsep')) sep = sep.previousElementSibling;
  return { i: B.indexOf('fantasy2'), f: B.indexOf('fantasy'), label: b && b.textContent.trim(), svg: !!(b && b.querySelector('svg')), group: sep && sep.dataset.g }; });
check('sidebar: Fantasy 2.0 sits right after Fantasy Parlay in Safe Bets picks, with an icon', t.i > 0 && t.i === t.f + 1 && t.label === 'Fantasy 2.0' && t.svg && t.group === 'Safe Bets picks', JSON.stringify(t));
check('fantasy2.json is not downloaded before the tab opens', asked.length === 0, asked.join(','));
await page.evaluate(() => SB.goTab('fantasy2', {}));
await page.waitForSelector('.f2-root[data-f2-state="ok"]', { timeout: 15000 });
check('opening the tab loads fantasy2.json once', asked.length === 1, String(asked.length));
t = await page.evaluate(() => { SB.setMode('fantasy'); return { tab: SB.tab, mode: SB.mode, side: !!document.querySelector('#tabs [data-t="fantasy2"]'), ff: !!document.querySelector('#tabs [data-t="ff-startsit"]') }; });
check('fantasy mode: the tab stays open and listed (shown in both modes)', t.tab === 'fantasy2' && t.mode === 'fantasy' && t.side && t.ff, JSON.stringify(t));
await page.evaluate(() => SB.setMode('betting'));
check('betting mode again: still on Fantasy 2.0', await page.evaluate(() => SB.tab === 'fantasy2' && !!document.querySelector('#tabs [data-t="fantasy2"]')));

// ---------- 2. Bench parlay ----------
t = await page.evaluate(() => ({ view: document.querySelector('.f2-root').dataset.f2View, seg: [...document.querySelectorAll('[data-ui-seg^="f2-view|"]')].map(b => b.textContent.trim()),
  cards: [...document.querySelectorAll('.f2-card')].map(c => ({ id: c.dataset.f2Card, odds: c.querySelector('.f2-odds b').textContent, fair: c.querySelector('.f2-odds span').textContent,
    legs: [...c.querySelectorAll('.f2-leg')].map(l => ({ name: l.querySelector('.f2-pl').textContent, ln: l.querySelector('.f2-ln').textContent, p: l.querySelector('.f2-p').textContent, fair: l.querySelector('.f2-fair').textContent, ev: l.querySelector('.f2-ev').textContent, nmu: !!l.querySelector('.f2-nmu'), nmuTxt: (l.querySelector('.f2-nmu') || {}).textContent || '', sub: l.querySelector('.f2-sub').textContent })) })) }));
check('four views in a segmented control, Bench parlay first', t.view === 'bench' && t.seg.join('|') === 'Bench parlay|Off the books|Sharp bettors|Great plays', t.seg.join('|'));
check('one card per parlay in the file', t.cards.length === F.parlays.length && t.cards.every((c, i) => c.id === F.parlays[i].id), t.cards.map(c => c.id).join(','));
let legsOk = true, cardOk = true, info = '';
for (const [i, c] of t.cards.entries()) {
  const P = F.parlays[i], L = P.legs.map(id => byId.get(id)), prod = L.reduce((a, x) => a * x.p, 1);
  if (c.legs.length !== L.length) { legsOk = false; info += `${P.id} legs ${c.legs.length}; `; continue; }
  if (c.odds !== pct(prod) || Math.abs(prod - P.p) > 0.002 || c.fair !== am(prod)) { cardOk = false; info += `${P.id} ${c.odds} ${c.fair} vs ${pct(prod)} ${am(prod)}; `; }
  c.legs.forEach((l, j) => { const x = L[j]; const ok = l.name === x.name && l.ln.startsWith(`${x.line}+ `) && l.p === pct(x.p) && l.fair === am(x.p) && l.ev.includes(`${x.hits.l10[0]}/${x.hits.l10[1]}`) && l.ev.includes(`${x.hits.l15[0]}/${x.hits.l15[1]}`) && l.ev.includes(`${x.hits.bench[0]}/${x.hits.bench[1]}`) && l.sub.includes(`${x.team} vs ${x.opp}`) && l.nmu === !!x.boost && (!x.boost || (l.nmuTxt.includes(x.boost.out[0]) && l.nmuTxt.includes(String(x.boost.avg))));
    if (!ok) { legsOk = false; info += `${P.id}#${j} ${JSON.stringify(l)}; `; } });
}
check('each leg: player, team vs opponent, line, our chance, fair odds, L10 / L15 / bench hits, next-man-up note when boosted', legsOk, info.slice(0, 400));
check('each card: the chance is the legs multiplied, with its fair odds', cardOk, info.slice(0, 300));
check('the file\'s parlays keep the rules (no injured player, one per player, no teammates on one stat, 2 a game)', F.parlays.every(P => rules(P.legs, P.id)));
check('a questionable player is in the file but in no parlay card', F.lines.some(flagged) && !t.cards.some(c => c.legs.some(l => F.lines.some(x => flagged(x) && x.name === l.name))));
check('small samples are labelled in the next-man-up note', t.cards.every(c => c.legs.every(l => !l.nmu || (/small sample/.test(l.nmuTxt) === (F.lines.find(x => x.name === l.name && x.boost) || { boost: { n: 9 } }).boost.n < 5))));

// ⇄ swaps: 3+ substitutes that keep the rules, about the same chance; pick, then undo
const P0 = F.parlays[0].id, before = await page.evaluate(id => __f2.cur(id), P0);
await page.click(`[data-f2-swap="${P0}|1"]`);
t = await page.evaluate(id => ({ rows: [...document.querySelectorAll('.f2-subrow')].map(b => b.dataset.f2Pick.split('|').slice(2).join('|')), exp: document.querySelector(`[data-f2-swap="${id}|1"]`).getAttribute('aria-expanded'), focus: document.activeElement && document.activeElement.dataset.f2Swap }), P0);
const out = byId.get(before[1]);
check('⇄ opens 3+ substitutes, focus stays on the button', t.rows.length >= 3 && t.exp === 'true' && t.focus === `${P0}|1`, `${t.rows.length} rows`);
check('every substitute keeps the parlay rules', t.rows.every(id => { const n = before.slice(); n[1] = id; return rules(n, P0); }), t.rows.join(','));
check('substitutes are of about the same chance (within 15 points)', t.rows.every(id => Math.abs(byId.get(id).p - out.p) <= 0.15), t.rows.map(id => byId.get(id).p).join(','));
// Open in builder, checked against an oracle of the test's own (not fantasy2.js's builderLegs): a leg can go to the builder when
// its game is in the pinned feed (tests/fixtures/data-2026-11-23.json), not started at the fixed clock, not final or void, and the
// engine's player list (SB.DATA.players: props.json + nbaroles.json rows, read raw) has a pts / reb / ast row for that game, stat,
// team and player (names keyed here: accents dropped, lower case, other characters to dashes). The slip key is P:<that row's id>:<line>.
const FEED = new Map(JSON.parse(FX('data-2026-11-23.json')).games.map(g => [g.id, g]));
const CLOCK = Date.parse('2026-11-23T12:00:00Z');
const keyName = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const ROWS = await page.evaluate(gids => SB.DATA.players.filter(p => p && gids.includes(p.gid)).map(p => ({ id: p.id, gid: p.gid, stat: p.stat, team: p.team, name: p.name })), [...new Set(F.lines.map(L => L.gid).filter(Boolean))]);
const feedOpen = gid => { const g = FEED.get(gid); return !!g && Date.parse(g.start) > CLOCK && g.status !== 'closed' && !/^(postponed|cancel+ed|suspended|abandoned|void)$/i.test(g.status || ''); };
const rowOf = L => ['pts', 'reb', 'ast'].includes(L.stat) && feedOpen(L.gid) ? ROWS.find(r => r.gid === L.gid && r.stat === L.stat && r.team === L.team && keyName(r.name) === keyName(L.name)) || null : null;
const slipOf = ids => { const L = ids.map(id => byId.get(id)), R = L.map(x => x && rowOf(x)); return R.length && R.every(Boolean) ? R.map((r, i) => `P:${r.id}:${L[i].line}`) : null; };
check('oracle: the pinned feed has fantasy2 lines the builder can take and lines it can\'t (both cases are tested)', F.lines.some(L => rowOf(L)) && F.lines.some(L => !rowOf(L)) && F.lines.some(L => FEED.has(L.gid) && !rowOf(L)), `${F.lines.filter(L => rowOf(L)).length} of ${F.lines.length}`);
// prefer a substitute the engine prices (a player of the feed's own prop list), so the card can reach Open in builder
const onEngine = id => !!rowOf(byId.get(id));
const pickOf = rows => rows.find(onEngine) || rows[0];
const pick = await pickOf(t.rows);
await page.click(`[data-f2-pick="${P0}|1|${pick}"]`);
const cardState = id => page.evaluate(id => ({ cur: __f2.cur(id), odds: document.querySelector(`[data-f2-card="${id}"] .f2-odds b`).textContent, undo: !!document.querySelector(`[data-f2-undo="${id}"]`), build: !!document.querySelector(`[data-f2-build="${id}"]`), canBuild: !!__f2.builderLegs(__f2.cur(id)), why: document.querySelector(`[data-f2-card="${id}"] > .why`).textContent }), id);
t = await cardState(P0);
const after = before.slice(); after[1] = pick;
check('picking a substitute replaces that leg and reprices the card', JSON.stringify(t.cur) === JSON.stringify(after) && t.odds === pct(after.reduce((a, id) => a * byId.get(id).p, 1)) && /Swapped by you/.test(t.why), `${t.odds} ${t.cur.join(',')}`);
check('Open in builder shows exactly when every leg is on a feed game the engine prices (the test\'s own oracle)', t.build === !!slipOf(t.cur) && t.canBuild === t.build, JSON.stringify(t));
check('every card: the builder button follows the oracle', (await page.evaluate(() => __f2.data.parlays.map(P => ({ cur: __f2.cur(P.id), shown: !!document.querySelector(`[data-f2-build="${P.id}"]`) })))).every(c => c.shown === !!slipOf(c.cur)));
// swap each other leg the engine doesn't price for one it does: then every leg is on a feed game the engine prices
let nSwaps = 1;
for (let i = 0; i < after.length; i++) {
  if (i === 1 || await onEngine(after[i])) continue;
  await page.click(`[data-f2-swap="${P0}|${i}"]`);
  const rows = await page.evaluate(() => [...document.querySelectorAll('.f2-subrow')].map(b => b.dataset.f2Pick.split('|').slice(2).join('|')));
  const r = rows.length ? await pickOf(rows) : null;
  if (!r || !(await onEngine(r))) break;
  await page.click(`[data-f2-pick="${P0}|${i}|${r}"]`); after[i] = r; nSwaps++;
}
t = await cardState(P0);
check('with every leg on a feed game the engine prices, the card offers Open in builder (and still keeps the rules)', JSON.stringify(t.cur) === JSON.stringify(after) && t.build && t.canBuild && rules(after, P0), `${nSwaps} swaps; ${JSON.stringify(t).slice(0, 200)}`);
if (t.build) {
  await page.click(`[data-f2-build="${P0}"]`);
  const s = await page.evaluate(() => SB.slip.map(L => L.key));
  check('Open in builder puts exactly the oracle\'s legs in the slip (P:<the engine row id>:<line>, in card order)', JSON.stringify(s) === JSON.stringify(slipOf(after)), `${s.join(',')} vs ${(slipOf(after) || []).join(',')}`);
  await page.evaluate(() => { SB.closeSheet(); SB.setSlip([]); });
}
const shownNow = await page.evaluate(() => __f2.data.parlays.map(P => ({ cur: __f2.cur(P.id), shown: !!document.querySelector(`[data-f2-build="${P.id}"]`) })));
check('no builder button on a card with a leg off the feed or unknown to the engine (the oracle), and a button on every card it allows', shownNow.every(c => c.shown === !!slipOf(c.cur)) && shownNow.some(c => !c.shown), JSON.stringify(shownNow.map(c => c.shown)));
// kept for the day: a reload brings the swap back
await page.reload(); await page.waitForFunction(() => window.SB && SB.firstRender, null, { timeout: 30000 });
await page.evaluate(() => SB.goTab('fantasy2', {})); await page.waitForSelector('.f2-root[data-f2-state="ok"]', { timeout: 15000 });
check('a swap is kept for the day (after a reload)', JSON.stringify(await page.evaluate(id => __f2.cur(id), P0)) === JSON.stringify(after));
for (let k = 0; k < nSwaps; k++) await page.click(`[data-f2-undo="${P0}"]`);
check('↺ Undo puts the original legs back, one swap at a time', JSON.stringify(await page.evaluate(id => __f2.cur(id), P0)) === JSON.stringify(before) && !(await page.$(`[data-f2-undo="${P0}"]`)));
const nm = F.parlays.find(P => P.id === 'f2-nextman');
if (nm) {
  const subs = await page.evaluate(() => __f2.subsFor('f2-nextman', 0).map(x => x.L.id));
  check('Next man up swaps offer boosted legs only', subs.length >= 3 && subs.every(id => byId.get(id).boost), subs.join(','));
}

// 🎲 500,000 runs: chunked, seeded (repeatable), each leg = his own bench games, the parlay close to the legs multiplied
await page.focus(`[data-f2-sim="${P0}"]`);
await page.keyboard.press('Enter');
const mid = await page.evaluate(id => { const b = document.querySelector(`[data-f2-sim="${id}"]`), lv = document.querySelector(`[data-f2-simlive="${id}"]`);
  return { done: __f2.sims[id] && __f2.sims[id].done, n: __f2.sims[id] && __f2.sims[id].n, busy: b.getAttribute('aria-disabled'), dis: b.disabled, focus: document.activeElement === b, live: lv && lv.getAttribute('role') + '|' + lv.getAttribute('aria-live') + '|' + lv.textContent,
    inner: document.querySelectorAll(`[data-f2-simout="${id}"] [role="status"]`).length }; }, P0);
check('the runs go in chunks (the page keeps responding while they run); the button is aria-disabled, not disabled, so keyboard focus stays on it', mid.done === false && mid.n < 500000 && mid.busy === 'true' && !mid.dis && mid.focus, JSON.stringify(mid));
check('the runs are announced once from a polite live region on the card (not every 50,000-run step)', mid.live === 'status|polite|Running 500,000 runs…' && mid.inner === 0, JSON.stringify(mid));
await page.waitForFunction(id => __f2.sims[id] && (__f2.sims[id].n > 0 || __f2.sims[id].done), P0, { timeout: 30000 });
const simN0 = await page.evaluate(id => ({ s: (window.__f2simRef = __f2.sims[id]), n: __f2.sims[id].n }), P0).then(x => x.n);
await page.keyboard.press('Enter');
check('pressing the busy button again doesn\'t restart the runs', await page.evaluate(([id, n0]) => __f2.sims[id] === window.__f2simRef && __f2.sims[id].n >= n0 && n0 > 0, [P0, simN0]), String(simN0));
await page.waitForFunction(id => __f2.sims[id] && __f2.sims[id].done, P0, { timeout: 30000 });
const endSim = await page.evaluate(id => { const b = document.querySelector(`[data-f2-sim="${id}"]`); return { focus: document.activeElement === b, busy: b.getAttribute('aria-disabled'), txt: b.textContent, live: document.querySelector(`[data-f2-simlive="${id}"]`).textContent }; }, P0);
check('when the runs finish: focus still on the button, the result announced', endSim.focus && endSim.busy === 'false' && /Run again/.test(endSim.txt) && /^500,000 runs done: \d+\.\d% hit every leg \(our estimate \d+%\)\.$/.test(endSim.live), JSON.stringify(endSim));
const s1 = await page.evaluate(id => { const S = __f2.sims[id]; return { n: S.n, hits: S.hits, leg: S.leg.slice(), txt: document.querySelector(`[data-f2-simout="${id}"]`).innerText }; }, P0);
const s2 = await page.evaluate(id => __f2.runSim(id).then(S => ({ n: S.n, hits: S.hits, leg: S.leg.slice() })), P0);
check('500,000 runs, and the same numbers again (seeded)', s1.n === 500000 && s2.n === 500000 && s1.hits === s2.hits && JSON.stringify(s1.leg) === JSON.stringify(s2.leg), `${s1.hits} vs ${s2.hits}`);
const legR = s1.leg.map(h => h / s1.n), want = before.map(id => benchRate(byId.get(id))), prodR = legR.reduce((a, b) => a * b, 1), rate = s1.hits / s1.n;
check('each leg\'s rate in the runs = how often he cleared the line in his own recent bench games', legR.every((r, i) => Math.abs(r - want[i]) < 0.004), `${legR.map(r => r.toFixed(3))} vs ${want.map(r => r.toFixed(3))}`);
check('the parlay\'s rate is close to the legs multiplied (independent legs)', Math.abs(rate - prodR) < 0.004, `${rate.toFixed(4)} vs ${prodR.toFixed(4)}`);
check('the result shows the parlay and every leg, and says what the runs leave out', /500,000 runs/.test(s1.txt) && before.every(id => s1.txt.includes(byId.get(id).name)) && /leave out the minutes trend/.test(s1.txt), s1.txt.slice(0, 160));

// ＋ My Parlays
const n0 = await page.evaluate(() => SB.savedParlays.length);
await page.click(`[data-f2-save="${P0}"]`);
t = await page.evaluate(() => SB.savedParlays[SB.savedParlays.length - 1]);
const g0 = id => F.games.find(g => g.espn === byId.get(id).game);
check('Save adds the parlay to My Parlays: custom legs with the game\'s teams and start', (await page.evaluate(() => SB.savedParlays.length)) === n0 + 1 && t.legs.length === before.length && t.legs.every((L, i) => L.custom === true && L.key === 'F2:' + before[i] && L.home === g0(before[i]).home && L.away === g0(before[i]).away && L.start === g0(before[i]).start && L.sport === 'nba' && Math.abs(L.p1 - byId.get(before[i]).p) < 1e-9 && (L.gid === (byId.get(before[i]).gid || 'x-f2-' + byId.get(before[i]).game)))
  && Math.abs(t.p - before.reduce((a, id) => a * byId.get(id).p, 1)) < 1e-9 && t.tab === 'fantasy2', JSON.stringify(t).slice(0, 300));
check('saved legs carry the player (name, team, stat, line), so Chat can grade them from box scores', t.legs.every((L, i) => { const x = byId.get(before[i]); return L.player && L.player.name === x.name && L.player.team === x.team && L.player.stat === x.stat && L.player.thr === x.line && L.player.under === false; }));
const rv = await page.evaluate(async at => { await __ask.tools.player_stats({ player: 'Aaron Wiggins' }); const R = __ask.parlayReview({ src: 'saved', at }); return R.legs.map(G => ({ kind: G.kind, name: G.name, status: G.status, detail: G.detail })); }, t.at);
check('Chat\'s review of the saved parlay reads every leg as a player leg (not a game score)', rv.length === before.length && rv.every((G, i) => G.kind === 'player' && G.name === byId.get(before[i]).name && G.status === 'pending'), JSON.stringify(rv).slice(0, 300));
await page.click(`[data-f2-save="${P0}"]`);
check('saving the same parlay twice keeps one copy', (await page.evaluate(() => SB.savedParlays.length)) === n0 + 1);
await page.evaluate(() => SB.goTab('mine', {}));
t = await page.evaluate(() => ({ txt: document.getElementById('main').innerText, grade: document.querySelectorAll('#main [data-grade]').length }));
check('My Parlays shows the saved legs with hit / missed buttons (graded by hand)', t.txt.includes(byId.get(before[0]).name) && t.grade >= before.length * 2, `${t.grade} grade buttons`);
await page.evaluate(() => SB.goTab('fantasy2', {}));

// a leg's player opens his profile
await page.click(`[data-f2-card="${P0}"] .f2-leg .f2-pl`);
await page.waitForSelector('#sheet.on .f2-sheet', { timeout: 5000 });
t = await page.evaluate(() => ({ k: document.querySelector('.f2-sheet').dataset.f2Profile, name: document.querySelector('.f2-sh').textContent }));
check('a leg\'s player name opens his profile sheet', t.k === byId.get(before[0]).player && t.name === byId.get(before[0]).name, JSON.stringify(t));
await page.click('[data-f2-close]');
const focusIs = sel => page.evaluate(s => { const a = document.activeElement; return !!a && a.matches(s) && a === document.querySelector(s); }, sel);
check('closing the profile (its Close button) puts focus back on the leg\'s name that opened it', await focusIs(`[data-f2-card="${P0}"] .f2-leg .f2-pl`), await page.evaluate(() => document.activeElement.outerHTML.slice(0, 120)));
await page.focus(`[data-f2-card="${P0}"] .f2-leg:nth-child(2) .f2-pl`);
await page.keyboard.press('Enter');
await page.waitForSelector('#sheet.on .f2-sheet', { timeout: 5000 });
await page.keyboard.press('Escape');
await page.waitForFunction(() => !document.getElementById('sheet').classList.contains('on'), null, { timeout: 5000 });
check('keyboard: Enter on a leg\'s name opens the profile, Escape closes it and focus is back on that name', await focusIs(`[data-f2-card="${P0}"] .f2-leg:nth-child(2) .f2-pl`), await page.evaluate(() => document.activeElement.outerHTML.slice(0, 120)));
t = await noHScroll(page);
check('390px Bench parlay: no horizontal scroll', t.sw <= t.cw, JSON.stringify(t));
const small = await page.evaluate(() => [...document.querySelectorAll('.f2-root [data-f2-swap], .f2-root [data-f2-sim], .f2-root [data-f2-save], .f2-root [data-ui-seg], .f2-root .f2-leg .f2-pl')].filter(b => b.offsetParent && b.getBoundingClientRect().height < 40).map(b => b.className + ':' + b.textContent.trim().slice(0, 20)));
check('390px: tap targets 40px+', small.length === 0, small.slice(0, 5).join(' | '));

// ---------- 3. Off the books ----------
await view(page, 'books');
t = await page.evaluate(() => ({ rows: document.querySelectorAll('.f2-root .ui-table tbody tr').length, count: document.querySelector('[data-f2-count]').textContent, note: document.querySelector('.f2-root .ui-note').textContent,
  head: [...document.querySelectorAll('.f2-root .ui-table th')].map(th => th.textContent.trim()) }));
check('Off the books: every line, 40 at a time, with player, line, chance, fair odds, L10, L15, bench, minutes', t.rows === Math.min(40, F.lines.length) && t.count.startsWith(`${F.lines.length} lines`) && ['Player', 'Line', 'Chance', 'Fair', 'L10', 'L15', 'Bench', 'Min'].every(h => t.head.some(x => x.startsWith(h))), `${t.rows} rows; ${t.count.slice(0, 40)}; ${t.head.join(',')}`);
check('Off the books: says these are our own prices, no sportsbook feed, compare with the fair odds', /no sportsbook prop feed/.test(t.note) && /fair odds/.test(t.note), t.note.slice(0, 120));
const rowsOf = () => page.evaluate(() => [...document.querySelectorAll('.f2-root .ui-table tbody tr')].map(tr => { const td = tr.querySelectorAll('td'); return { name: td[0].querySelector('.f2-pl').textContent, pt: td[0].querySelector('.pt').textContent, line: td[1].textContent, p: td[2].textContent, fair: td[3].textContent, l10: td[4].textContent }; }));
let R = await rowsOf();
const top = F.lines.slice().sort((a, b) => b.p - a.p)[0];
check('sorted by our chance, highest first; fair odds match the chance', R[0].p === pct(top.p) && R.every((r, i) => i === 0 || parseInt(R[i - 1].p) >= parseInt(r.p)) && R.every(r => { const L = F.lines.find(x => x.name === r.name && r.line === `${x.line}+ ${{ pts: 'PTS', reb: 'REB', ast: 'AST', pra: 'PRA', pr: 'P+R' }[x.stat]}`); return L && r.p === pct(L.p) && r.fair === am(L.p); }), `${R[0].p} vs ${pct(top.p)}`);
await page.click('[data-ui-pill="f2-stat|pts"]');
R = await rowsOf();
check('stat filter: points only', R.length > 0 && R.every(r => / PTS$/.test(r.line)), R.slice(0, 3).map(r => r.line).join(','));
const team = F.lines.find(L => flagged(L)).team;
await page.selectOption('select[data-ui-select="f2-team"]', team);
await page.click('[data-ui-pill="f2-stat|all"]');
R = await rowsOf();
check('team filter: that team only', R.length === Math.min(40, F.lines.filter(L => L.team === team).length) && R.every(r => r.pt.startsWith(team)), `${team}: ${R.length}`);
check('a questionable player\'s lines are marked', R.filter(r => F.lines.some(L => flagged(L) && L.name === r.name)).every(r => /questionable|day-to-day/.test(r.pt)) && R.some(r => /questionable|day-to-day/.test(r.pt)));
await page.selectOption('select[data-ui-select="f2-team"]', 'all');
await page.click('[data-ui-seg="f2-only|sneaky"]');
R = await rowsOf();
const nSn = await page.evaluate(() => +document.querySelector('[data-f2-count]').textContent.match(/^(\d+)/)[1]);
check('Sneaky only: the spec\'s sneaky lines (highest line with 8+ of 10 and 70%+ per player and stat), all marked ★', nSn === SNEAKY.size && R.every(r => /★ sneaky/.test(r.pt)), `${nSn} vs ${SNEAKY.size}`);
await page.click('[data-ui-seg="f2-only|all"]');
await page.click('[data-ui-sort="f2-tab|l10"]');
R = await rowsOf();
const fr = s => { const m = /^(\d+)\/(\d+)$/.exec(s); return m ? m[1] / m[2] : -1; };
check('sorting by L10 (header button)', R.every((r, i) => i === 0 || fr(R[i - 1].l10) >= fr(r.l10)), R.slice(0, 5).map(r => r.l10).join(','));
await page.click('[data-f2-more]');
check('Show more adds 40 rows', (await page.evaluate(() => document.querySelectorAll('.f2-root .ui-table tbody tr').length)) === Math.min(80, F.lines.length));
t = await noHScroll(page);
check('390px Off the books: no horizontal page scroll (the table scrolls in its box)', t.sw <= t.cw, JSON.stringify(t));

// ---------- 4. Sharp bettors ----------
await view(page, 'sharps');
t = await page.evaluate(() => ({ cards: [...document.querySelectorAll('.f2-bet')].map(c => ({ name: c.querySelector('.f2-bn').textContent, bold: c.querySelector('.f2-bn b, .f2-bn img, .f2-op img') ? 1 : 0, txt: c.innerText })),
  links: [...document.querySelectorAll('.f2-root a')].map(a => ({ href: a.getAttribute('href'), target: a.target, rel: a.rel, txt: a.textContent.trim(), aria: a.getAttribute('aria-label') })), pwn: window.__pwn || null, txt: document.querySelector('.f2-root').innerText,
  xLink: [...document.querySelectorAll('.f2-root a')].some(a => /x\.com|twitter/.test(a.href)) }));
check('one card per followed bettor', t.cards.length === F.bettors.length, String(t.cards.length));
const safePm = u => { try { const x = new URL(u); return x.protocol === 'https:' && x.hostname === 'polymarket.com'; } catch (e) { return false; } };
const cents = x => Math.round(x * 100) + '¢';
const untrusted = [...F.bettors.map(b => b.name), ...F.bettors.flatMap(b => b.open.map(o => o.title))].filter(x => /[<>"'&]/.test(x));
check('usernames and market titles are shown as text exactly as in the file (escaped), nothing runs', t.cards.every((c, i) => c.name === F.bettors[i].name) && t.cards.every(c => !c.bold) && !t.pwn && untrusted.every(x => t.txt.includes(x)), t.cards.map(c => c.name).join(' | '));
check('every link is https polymarket.com, opens a new tab with rel noopener noreferrer and says so', t.links.length > 0 && t.links.every(a => { try { const u = new URL(a.href); return u.protocol === 'https:' && u.hostname === 'polymarket.com' && a.target === '_blank' && /noopener/.test(a.rel) && /noreferrer/.test(a.rel) && /new tab/.test(a.aria || ''); } catch (e) { return false; } }), JSON.stringify(t.links.slice(0, 3)));
check('a profile link per bettor', t.links.filter(a => a.txt.startsWith('Polymarket profile')).length === F.bettors.filter(b => /^https:\/\/polymarket\.com\/profile\//.test(b.profile)).length);
const unsafe = F.bettors.flatMap(b => b.open.slice(0, 8)).filter(o => !safePm(o.url));
check('javascript: and other-host links in the file are not links (the pick still shows)', !t.links.some(a => /^javascript|evil/.test(a.href)) && unsafe.every(o => t.txt.includes(o.title)), `${unsafe.length} unsafe`);
const withX = F.bettors.map((b, i) => [b, i]).filter(([b]) => b.x);
check('the X handle is text, as listed on the profile, not a link', withX.every(([b, i]) => t.cards[i].txt.includes('@' + b.x.replace(/^@/, '')) && /as listed on their Polymarket profile/.test(t.cards[i].txt)) && !t.xLink);
check('record, leagues and board ranks shown', F.bettors.every((b, i) => { const r = b.record, c = t.cards[i].txt, top = Object.entries(r.leagues).sort((x, y) => y[1] - x[1])[0];
  return c.includes(String(r.n)) && c.includes(Math.round(r.won / r.n * 100) + '%') && c.includes((r.roi >= 0 ? '+' : '') + Math.round(r.roi * 100) + '%') && (!top || new RegExp(`${top[1]}`).test(c))
    && (!(b.board.month && b.board.month.rank) || c.includes('Month #' + b.board.month.rank)) && (!(b.board.all && b.board.all.rank) || c.includes('All time #' + b.board.all.rank)); }), t.cards[0].txt.slice(0, 200));
const stakes = F.bettors.flatMap(b => [...b.open.slice(0, 8), ...b.combos].map(o => o.stake));
check('stakes are buckets, never exact amounts', stakes.every(s => t.txt.includes(s)) && !/\$\d{1,3},\d{3}/.test(t.txt));
check('open picks with their prices, Polymarket parlays (combos) listed', F.bettors.every((b, i) => b.open.slice(0, 8).every(o => t.cards[i].txt.includes(`bought at ${cents(o.avg)}, now ${cents(o.now)}`)) && b.combos.every(c => t.cards[i].txt.includes(`${c.legs.length}-leg parlay`))) && F.bettors.some(b => b.combos.length));
check('a bettor under 50 settled bets is labelled a small sample', F.bettors.every((b, i) => b.record.n >= 50 || /small sample/.test(t.cards[i].txt)));
check('Copy: the sides 2+ hold, with who holds them', /sides 2\+ of them hold/.test(t.txt) && F.copy.every(c => t.txt.includes(`held by ${c.holders.join(', ')}`)));
const dn = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' });
const tp = F.tracked.picks.slice().sort((x, y) => String(y.day).localeCompare(String(x.day))).slice(0, 15);
check('our own tracking: won / lost / open since we started following', t.txt.includes(`Our tracking since ${dn(F.tracked.since)}`) && (!tp.some(p => p.res === true) || /✓ won/.test(t.txt)) && (!tp.some(p => p.res === false) || /✗ lost/.test(t.txt)) && (!tp.some(p => p.res == null) || /\nopen/.test(t.txt)) && tp.every(p => t.txt.includes(p.title)));
const tb = F.tracked.byBettor, bv = Object.entries(tb).find(([, r]) => r.void > 0);
check('open picks are today\'s and tomorrow\'s; the tracking tiles count a void pick apart (neither won nor lost)', /Open picks, today and tomorrow/i.test(t.txt) && !/next 3 days/i.test(t.txt) &&
  !!bv && t.txt.includes(`${bv[1].won}-${bv[1].lost} (${bv[1].void} void) (${bv[1].n - bv[1].won - bv[1].lost - bv[1].void} open)`), (t.txt.match(/.{0,80}void.{0,80}/) || [''])[0] + (/Open picks, today and tomorrow/i.test(t.txt) ? '' : ' [no heading]'));
const EXL = { marketMakers: 'market makers or high-volume traders', fewBets: 'fewer than 30 settled bets', losing: 'losing money overall or under +3% on money staked in our leagues', otherSports: 'mostly other markets', unread: "couldn't be read" };
check('why leaderboard names were left out', Object.entries(F.excluded).filter(([, v]) => v > 0).every(([k, v]) => t.txt.includes(`${v} ${EXL[k] || k}`)), JSON.stringify(F.excluded));
check('the honest notes: only public Polymarket records, never a claimed pick, past profit is not safety', /never claim a pick they didn't make/.test(t.txt) && /Past profit doesn't make the next pick safe/.test(t.txt) && F.notes.every(n => t.txt.includes(n)));
const og = await page.$('.f2-bet [data-open]');
check('an open pick on a feed game has Open game', !!og || !F.bettors.some(b => b.open.slice(0, 8).some(o => o.gid)));
if (og) { await og.click(); await page.waitForSelector('#sheet.on', { timeout: 5000 }); check('Open game opens the feed game', await page.evaluate(() => document.getElementById('sheet').classList.contains('on'))); await page.evaluate(() => SB.closeSheet()); }
t = await noHScroll(page);
check('390px Sharp bettors: no horizontal scroll', t.sw <= t.cw, JSON.stringify(t));

// ---------- 5. Great plays & profiles ----------
await view(page, 'plays');
t = await page.evaluate(() => ({ n: document.querySelectorAll('.f2-play').length, tags: [...document.querySelectorAll('.f2-play .ui-badge')].map(b => b.textContent), chips: document.querySelectorAll('.f2-chip').length }));
check('great plays: every play in the file with its tags', t.n === F.plays.length && F.plays.flatMap(p => p.tags).every(x => t.tags.includes(x)), `${t.n} plays`);
check('profiles: a chip per priced player', t.chips === new Set(F.lines.map(L => L.player)).size, String(t.chips));
const pk = F.plays[0].player, P = F.players[pk];
await page.click(`.f2-play [data-f2-player="${pk}"]`);
await page.waitForSelector('#sheet.on .f2-sheet', { timeout: 5000 });
t = await page.evaluate(() => { const S = document.querySelector('.f2-sheet'); const tb = S.querySelectorAll('.ui-table'); return { name: S.querySelector('.f2-sh').textContent, txt: S.innerText, rows: tb[1].querySelectorAll('tbody tr').length, mini: tb[0].innerText, log: !!S.querySelector('.ui-log'), lines: S.querySelectorAll('.f2-plines li').length }; });
check('profile: season line, bench vs all, last games table, minutes chart', t.name === P.name && t.rows === P.log.length && /Off the bench/.test(t.mini) && /All games/.test(t.mini) && t.log && /Season line/i.test(t.txt), JSON.stringify({ rows: t.rows, log: P.log.length }));
await page.click('[data-f2-close]');
check('closing a play\'s profile puts focus back on that play\'s name (not another button for him)', await page.evaluate(k => { const a = document.activeElement; return !!a && a.matches(`.f2-play [data-f2-player="${k}"]`) && a === document.querySelector(`.f2-play [data-f2-player="${k}"]`); }, pk));
const qk = F.lines.find(L => flagged(L)).player;
await page.click(`.f2-chip[data-f2-player="${qk}"]`);
await page.waitForSelector('#sheet.on .f2-sheet', { timeout: 5000 });
t = await page.evaluate(() => ({ lines: [...document.querySelectorAll('.f2-plines li')].map(li => li.textContent), txt: document.querySelector('.f2-sheet').innerText }));
check('profile: the lines we priced for him, and his injury status', t.lines.length === F.lines.filter(L => L.player === qk).length && /questionable|day-to-day/.test(t.txt) && /never in a parlay/.test(t.txt), `${t.lines.length}`);
t = await noHScroll(page);
check('390px profile sheet: no horizontal scroll', t.sw <= t.cw, JSON.stringify(t));
await page.evaluate(() => SB.closeSheet());
check('closing a chip\'s profile puts focus back on the chip', await page.evaluate(k => document.activeElement && document.activeElement.matches(`.f2-chip[data-f2-player="${k}"]`), qk));
t = await page.evaluate(() => SB.goTab('fantasy2', { view: 'plays', player: Object.keys(__f2.data.players)[0] }));
await page.waitForSelector('#sheet.on .f2-sheet', { timeout: 5000 }).catch(() => {});
check('goTab params {view, player} open that view and his profile', await page.evaluate(() => document.querySelector('.f2-root').dataset.f2View === 'plays' && !!document.querySelector('#sheet.on .f2-sheet')));
await page.evaluate(() => SB.closeSheet());
await view(page, 'books'); await page.waitForTimeout(150);
check('goTab params apply once: a later view change stays put and the profile doesn\'t open again', await page.evaluate(() => document.querySelector('.f2-root').dataset.f2View === 'books' && !document.querySelector('#sheet.on')));
await view(page, 'plays');
t = await noHScroll(page);
check('390px Great plays: no horizontal scroll', t.sw <= t.cw, JSON.stringify(t));
await browser.close();

// ---------- 6. states: failed load + retry, no games, thin day, old file ----------
{
  const { page, browser } = await open({ width: 390, tab: 'fantasy2', pins: { 'fantasy2.json': null } });
  watch(page);
  await page.waitForSelector('.f2-root[data-f2-state="fail"]', { timeout: 15000 });
  let s = await page.evaluate(() => ({ txt: document.querySelector('.f2-root').innerText, retry: !!document.querySelector('[data-f2-retry]'), cards: document.querySelectorAll('.f2-card,.f2-bet,.f2-play').length, alert: !!document.querySelector('.f2-root [role="alert"]') }));
  check('failed load: says so with a retry, never an empty tab', /didn't load/.test(s.txt) && s.retry && s.cards === 0 && s.alert, s.txt.slice(0, 120));
  await page.route(/\/fantasy2\.json(\?.*)?$/, r => r.fulfill({ status: 200, contentType: 'application/json', body: FX(FIXTURE) }));
  await page.click('[data-f2-retry]');
  await page.waitForSelector('.f2-root[data-f2-state="ok"]', { timeout: 15000 }).catch(() => {});
  check('Try again loads the file', await page.evaluate(() => document.querySelectorAll('.f2-card').length === __f2.data.parlays.length && __f2.data.parlays.length > 0));
  await browser.close();
}
// a variant of the file on its own page (the app keeps one shared copy of each data file for an hour, so a page that already
// read fantasy2.json would not read a new one)
const variant = (d, v = 'bench') => open({ width: 390, tab: 'fantasy2', init: { 'fm2.f2.view': v }, before: async pg => { await pg.route(/\/fantasy2\.json(\?.*)?$/, r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(d) })); } });
{
  // no games today (and an old file): said, and plays / profiles / bettors still show
  const { page, browser } = await variant({ ...F, day: '2026-11-22', games: [], lines: [], parlays: [] });
  watch(page);
  await page.waitForSelector('.f2-root[data-f2-state="ok"]', { timeout: 15000 });
  const s = await page.evaluate(() => document.querySelector('.f2-root').innerText);
  check('no games today: said, no parlay cards', /No NBA games on Sunday, Nov 22/.test(s) && !(await page.$('.f2-card')), s.slice(0, 200));
  check('an old file: says whose lines these are and that today\'s has not arrived', /These are Sunday, Nov 22's lines; today's file hasn't arrived yet/.test(s));
  await view(page, 'plays');
  check('no games: great plays still show', (await page.evaluate(() => document.querySelectorAll('.f2-play').length)) === F.plays.length);
  await view(page, 'sharps');
  check('no games: the bettors still show', (await page.evaluate(() => document.querySelectorAll('.f2-bet').length)) === F.bettors.length);
  await view(page, 'books');
  check('no games: Off the books says so', /No NBA games on/.test(await page.evaluate(() => document.querySelector('.f2-root').innerText)));
  await browser.close();
}
{
  // a thin day: 2 sneaky lines, one parlay; the others couldn't be built
  const keep = [...SNEAKY].filter(id => !flagged(byId.get(id)) && byId.get(id).kind === 'bench').slice(0, 2);
  const thin = { ...F, lines: F.lines.map(L => (keep.includes(L.id) ? L : { ...L, sneaky: false, hits: { ...L.hits, l10: [7, 10] } })), parlays: F.parlays.filter(P => P.id === 'f2-bench3') };
  const { page, browser } = await variant(thin);
  watch(page);
  await page.waitForSelector('.f2-root[data-f2-state="ok"]', { timeout: 15000 });
  const s = await page.evaluate(() => document.querySelector('.f2-root').innerText);
  check('fewer than 3 sneaky lines: said', /Only 2 sneaky lines today/.test(s), (s.match(/Only[^\n]*/) || [''])[0]);
  check('a parlay the day couldn\'t fill is named as not built', /Not built today: Sneaky bench 5, Next man up/.test(s));
  await browser.close();
}

{
  // a probable player stays in his parlay (only questionable / day-to-day / doubtful / out are kept out), and the tab says so
  const Pq = JSON.parse(JSON.stringify(F)), L0 = byId.get(F.parlays[0].legs[0]); Pq.players[L0.player].status = 'probable';
  const { page, browser } = await variant(Pq);
  watch(page);
  await page.waitForSelector('.f2-root[data-f2-state="ok"] .f2-card', { timeout: 15000 });
  const s0 = await page.evaluate(([pid, k]) => { const leg = [...document.querySelectorAll(`[data-f2-card="${pid}"] .f2-leg`)].find(l => l.querySelector(`[data-f2-player="${k}"]`)); return { inCard: !!leg, badge: leg ? [...leg.querySelectorAll('.ui-badge')].map(b => b.textContent) : [] }; }, [F.parlays[0].id, L0.player]);
  await page.click(`[data-f2-card="${F.parlays[0].id}"] [data-f2-player="${L0.player}"]`);
  await page.waitForSelector('#sheet.on .f2-sheet', { timeout: 5000 });
  const note = await page.evaluate(() => (document.querySelector('.f2-sheet .ui-note') || {}).textContent || '');
  check('a probable player stays in his parlay card, marked probable, and his profile doesn\'t say "never in a parlay"', s0.inCard && s0.badge.includes('probable') && /Listed probable/.test(note) && /can still be in a parlay/.test(note) && !/never in a parlay/.test(note), JSON.stringify(s0) + ' ' + note);
  await browser.close();
}
{
  // hostile strings: usernames, market titles, X handles and links are whatever Polymarket's users typed, so a copy of the
  // file with an attacker's values must show them as text, link nothing outside https polymarket.com and run nothing
  const H = JSON.parse(JSON.stringify(F)), b0 = H.bettors[0], old = b0.name, HN = `<b>Sharp</b> "Quotes" & 'Co'`, HT = 'Bucks vs. Raptors <img src=x onerror="window.__pwn=1">';
  b0.name = HN; b0.x = 'sharp_co';
  b0.open = [...b0.open.slice(0, 2), { ...b0.open[0], title: HT, outcome: 'Bucks', url: 'javascript:alert(1)', gid: null },
    { ...b0.open[0], title: 'Seahawks vs. Rams', outcome: 'Seahawks', league: 'nfl', url: 'https://evil.example.com/polymarket.com/event/x', gid: null }];
  b0.combos = b0.combos.map(c => ({ ...c, legs: c.legs.map((l, i) => (i ? l : { ...l, title: '<i>Combo</i> leg' })), url: 'http://polymarket.com/event/plain-http' }));
  H.bettors[1].profile = 'javascript:alert(2)'; H.bettors[1].x = '<script>x</script>';
  // a 52-character username with no spaces in "Our tracking"'s tiles, and an end date that isn't YYYY-MM-DD
  const LONG = 'Supercalifragilisticexpialidocious_Sharp_Bettor_9000', B2 = H.bettors[H.bettors.length - 1];
  B2.name = LONG; H.tracked.byBettor = { ...H.tracked.byBettor, [B2.wallet]: { n: 3, won: 1, lost: 1 } };
  b0.open[0] = { ...b0.open[0], end: 'Dec 5 & 6' };
  H.copy = H.copy.map(c => ({ ...c, holders: c.holders.map(h => (h === old ? HN : h)) }));
  H.tracked.picks = H.tracked.picks.map(p => (p.wallet === b0.wallet ? { ...p, name: HN } : p));
  H.notes = [...H.notes, 'A note with <img src=x onerror="window.__pwn=3"> in it.'];
  const nm0 = H.lines.find(L => L.id === H.parlays.find(P => P.id === 'f2-nextman').legs[0]); nm0.boost = { ...nm0.boost, n: 4, hits: [4, 4] };
  const { page, browser } = await variant(H, 'sharps');
  watch(page);
  await page.waitForSelector('.f2-root[data-f2-state="ok"] .f2-bet', { timeout: 15000 });
  const s = await page.evaluate(() => ({ names: [...document.querySelectorAll('.f2-bet .f2-bn')].map(e => e.textContent), tags: document.querySelectorAll('.f2-root b b, .f2-root img, .f2-root script, .f2-root i').length,
    pwn: window.__pwn || null, txt: document.querySelector('.f2-root').innerText, cards: [...document.querySelectorAll('.f2-bet')].map(c => c.innerText),
    links: [...document.querySelectorAll('.f2-root a')].map(a => ({ href: a.getAttribute('href'), target: a.target, rel: a.rel, txt: a.textContent.trim() })) }));
  check('hostile: a username with markup and quotes shows exactly as typed, as text', s.names[0] === HN && s.tags === 0 && s.txt.includes(`held by ${HN}`) && s.txt.includes(`${HN}: `), s.names[0]);
  check('hostile: a market title, a combo leg and a note with markup show as text and nothing runs', s.txt.includes(HT) && s.txt.includes('<i>Combo</i> leg') && s.txt.includes('<img src=x onerror="window.__pwn=3">') && !s.pwn);
  check('hostile: javascript:, plain-http and other-site links are not links (the picks still show)', s.links.length > 0 && s.links.every(a => safePm(a.href) && a.target === '_blank' && /noopener/.test(a.rel) && /noreferrer/.test(a.rel)) && s.txt.includes('Seahawks vs. Rams') && !s.links.some(a => /javascript|evil|http:/.test(a.href)), JSON.stringify(s.links.filter(a => !safePm(a.href))));
  check('hostile: a profile link that is not polymarket.com is left out', s.links.filter(a => a.txt.startsWith('Polymarket profile')).length === H.bettors.length - 1);
  check('hostile: the X handle shows as text as listed; a handle that is not a handle is left out', s.cards[0].includes('X: @sharp_co (as listed on their Polymarket profile)') && !/X: /.test(s.cards[1]) && !s.links.some(a => /x\.com|twitter/.test(a.href)));
  const tl = await page.evaluate(L => { const lb = [...document.querySelectorAll('.f2-root .ui-tile .ui-lbl')].find(e => e.textContent === L); return { found: !!lb, shown: lb ? lb.innerText : '', sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }; }, LONG);
  check('hostile: a 52-character username in Our tracking\'s tiles wraps, keeps its case, and the page doesn\'t scroll sideways at 390px', tl.found && tl.shown.replace(/\s/g, '') === LONG && tl.sw <= tl.cw, JSON.stringify(tl));
  check('a date that isn\'t YYYY-MM-DD is escaped once ("ends Dec 5 & 6", not "&amp;")', s.txt.includes('ends Dec 5 & 6') && !s.txt.includes('&amp;'), (s.txt.match(/ends Dec[^\n·]*/) || [''])[0]);
  await view(page, 'bench');
  const nmu = await page.evaluate(() => (document.querySelector('[data-f2-card="f2-nextman"] .f2-nmu') || {}).textContent || '');
  check('a next-man-up boost on fewer than 5 games is labelled a small sample on the card', /In the 4 games/.test(nmu) && /a small sample/.test(nmu), nmu.slice(0, 160));
  await browser.close();
}

// ---------- 7. 1280 px ----------
{
  const { page, browser } = await open({ width: 1280, height: 900, tab: 'fantasy2', pins: PIN });
  watch(page);
  await page.waitForSelector('.f2-root[data-f2-state="ok"]', { timeout: 15000 });
  let s = await page.evaluate(() => ({ cols: getComputedStyle(document.querySelector('.f2-grid')).gridTemplateColumns.split(' ').length, seg: getComputedStyle(document.querySelector('.f2-seg .ui-seg')).display, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  check('1280px: parlay cards in 2+ columns, the views in one row, no horizontal scroll', s.cols >= 2 && s.seg === 'inline-flex' && s.sw <= s.cw, JSON.stringify(s));
  for (const v of ['books', 'sharps', 'plays']) {
    await view(page, v);
    s = await noHScroll(page);
    check(`1280px ${v}: renders, no horizontal scroll`, s.sw <= s.cw && (await page.evaluate(() => document.querySelector('.f2-root').innerText.length > 300)), JSON.stringify(s));
  }
  await view(page, 'books');
  s = await page.evaluate(() => { const w = document.querySelector('.f2-root .ui-tablewrap'); return { sw: w.scrollWidth, cw: w.clientWidth }; });
  check('1280px Off the books: the whole table fits', s.sw <= s.cw + 1, JSON.stringify(s));
  await browser.close();
}

// ---------- 8. tiers: Free sees the preview; Mid opens it (500,000 runs is High, saving needs Fantasy) ----------
{
  const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const J = privateKey.export({ format: 'jwk' }), PUB = { kty: 'EC', crv: 'P-256', x: J.x, y: J.y };
  const b64u = b => Buffer.from(b).toString('base64url');
  const code = t => { const pay = b64u(JSON.stringify({ v: 1, t, e: Math.floor(Date.UTC(2026, 10, 23, 12) / 1000 + 30 * 86400), i: b64u(crypto.randomBytes(6)) })); return `SB1-${pay}.${b64u(crypto.sign('sha256', Buffer.from(pay), { key: privateKey, dsaEncoding: 'ieee-p1363' }))}`; };
  const base = JSON.parse(fs.readFileSync(path.join(ROOT, 'plans.json'), 'utf8'));
  const body = JSON.stringify({ ...base, publicKey: PUB, enforceLocal: true });
  const as = c => open({ width: 390, tab: 'fantasy2', pins: PIN, init: c ? { 'fm2.pw.code': c } : null, before: async pg => { await pg.route(/\/plans\.json(\?.*)?$/, r => r.fulfill({ status: 200, contentType: 'application/json', body })); } });
  const ready = pg => pg.waitForFunction(() => window.__tiers && __tiers.state.cfg !== 'loading' && __tiers.state.checked, null, { timeout: 15000 });
  {
    const { page, browser } = await as(null); watch(page); await ready(page);
    await page.evaluate(() => SB.goTab('fantasy2', {})); await page.waitForTimeout(400);
    const s = await page.evaluate(() => ({ need: __tiers.needOf('fantasy2'), locked: document.getElementById('main').classList.contains('pw-lock'), inert: document.getElementById('main').inert, gate: document.getElementById('pwGate').innerText, badge: (document.querySelector('#tabs [data-t="fantasy2"] .pw-lk') || {}).textContent || '' }));
    check('Free: Fantasy 2.0 needs Mid and shows the blurred, inert preview with an Upgrade card', s.need === 2 && s.locked && s.inert && /Betting \+ Fantasy/.test(s.gate) && /MID/.test(s.badge), JSON.stringify(s).slice(0, 200));
    await page.evaluate(() => SB.goTab('fantasy2', { player: Object.keys(__f2.data ? __f2.data.players : {})[0] || 'LAC|keaton-wagler' }));
    await page.waitForTimeout(600);
    const sh = await page.evaluate(() => ({ main: document.getElementById('main').classList.contains('pw-lock'), sheet: document.getElementById('sheet').classList.contains('on'), prof: !!document.querySelector('#sheet .f2-sheet') }));
    check('Free: goTab with a player param doesn\'t open his profile sheet over the locked preview', sh.main && !sh.sheet && !sh.prof, JSON.stringify(sh));
    await browser.close();
  }
  {
    const { page, browser } = await as(code('mid')); watch(page); await ready(page);
    await page.evaluate(() => SB.goTab('fantasy2', {}));
    await page.waitForSelector('.f2-root[data-f2-state="ok"] .f2-card', { timeout: 15000 });
    const s0 = await page.evaluate(() => ({ locked: document.getElementById('main').classList.contains('pw-lock'), n: SB.savedParlays.length }));
    check('Mid: the tab is open', !s0.locked);
    const pid = F.parlays[0].id;
    await page.click(`[data-f2-sim="${pid}"]`);
    await page.waitForTimeout(300);
    const s1 = await page.evaluate(id => ({ sheet: document.getElementById('sheet').classList.contains('on') ? document.getElementById('sheet').innerText : '', ran: !!__f2.sims[id] }), pid);
    check('Mid: 🎲 500,000 runs is part of Everything (upsell, nothing runs)', /Everything/.test(s1.sheet) && !s1.ran, s1.sheet.slice(0, 100));
    await page.evaluate(() => SB.closeSheet());
    await page.click(`[data-f2-save="${pid}"]`);
    check('Mid: saving to My Parlays works', (await page.evaluate(() => SB.savedParlays.length)) === s0.n + 1);
    await browser.close();
  }
}

// ---------- 9. Past Slips: yesterday's Fantasy 2.0 slips, saved and graded by tools/recs.mjs (on a temp copy) ----------
{
  const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'f2ps-')), RC = path.join(TMP, 'recs.json');
  fs.writeFileSync(RC, JSON.stringify({ updated: null, days: [] }));
  const recs = (args, env) => spawnSync('node', ['tools/recs.mjs', ...args], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, RECS_FILE: RC, F2_FILE: path.join(ROOT, 'tests/fixtures', FIXTURE), ...env } });
  const r1 = recs(['snapshot', '--only', 'fantasy2'], { RECS_TODAY: F.day }), r2 = recs(['grade'], { RECS_ESPN_DIR: path.join(ROOT, 'tests/fixtures/f2/grade') });
  const R = JSON.parse(fs.readFileSync(RC, 'utf8')), D = (R.days || []).find(d => d.day === F.day) || { parlays: [] }, saved = D.parlays.filter(P => P.tab === 'fantasy2');
  check('recs.mjs saves and grades the day\'s Fantasy 2.0 parlays (temp copy)', r1.status === 0 && r2.status === 0 && saved.length === F.parlays.length && saved.every(P => P.legs.every(L => L.res != null)), (r1.stdout + r1.stderr + r2.stderr).trim().slice(-200));
  const next = new Date(Date.parse(F.day + 'T12:00:00Z') + 86400e3).toISOString().slice(0, 10);
  const { page, browser } = await open({ width: 390, tab: 'pastslips', clock: next + 'T12:00:00Z', notFound: ['mypicks.json'], before: async pg => { await pg.route(/\/recs\.json(\?.*)?$/, r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(R) })); } });
  watch(page);
  await page.waitForFunction(() => document.querySelectorAll('.ps-card').length > 0, null, { timeout: 15000 }).catch(() => {});
  const s = await page.evaluate(() => ({ heads: [...document.querySelectorAll('#main h2')].map(h => h.textContent.trim()), cards: [...document.querySelectorAll('.ps-card')].map(c => ({ id: c.dataset.psId, res: c.dataset.psRes, t: c.querySelector('.ps-t').textContent, txt: c.innerText })), sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  const want = saved.map(P => ({ id: P.id, res: P.legs.some(L => L.res === false) ? 'lost' : P.legs.every(L => L.res === true) ? 'won' : null, title: P.title, labels: P.legs.map(L => L.label) }));
  check('Past Slips: yesterday\'s Fantasy 2.0 slips under their own heading, named, with every leg and its result', s.heads.some(h => h.startsWith('Fantasy 2.0') && h.endsWith(String(saved.length))) &&
    want.every(w => { const c = s.cards.find(x => x.id === w.id); return c && c.t === w.title && (!w.res || c.res === w.res) && w.labels.every(l => c.txt.includes(l)); }), JSON.stringify(s.heads) + ' ' + JSON.stringify(s.cards.map(c => [c.id, c.res, c.t])));
  check('Past Slips with Fantasy 2.0 slips: no horizontal scroll at 390px', s.sw <= s.cw, JSON.stringify(s));
  await browser.close();
  fs.rmSync(TMP, { recursive: true, force: true });
}

// ---------- 10. graded Fantasy 2.0 parlays elsewhere in the app: their own type, kept out of Fantasy Parlay's record and the
// engine's lessons; Chat grades their pra / pr legs from season.json (Aaron Wiggins on 2026-11-22: 9 pts, 6 reb, 1 ast) ----------
{
  const st = '2026-11-22T00:30:00Z', gid = 'espn:401999901';
  const leg = (name, team, stat, thr, res, actual, p = 0.85) => ({ gid, key: `P:${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${stat}~${gid}:${thr}`, label: `${name} ${thr}+ ${stat}`, p, sport: 'nba', comp: 'NBA', home: 'ATL', away: 'DET', start: st,
    player: { name, team, stat, thr, under: false }, ...(res == null ? {} : { res, actual }) });
  const f2Lost = { id: 'f2-bench5', tab: 'fantasy2', title: 'Sneaky bench 5', p: 0.45, result: 'lost', legs: ['Aaron Wiggins', 'Jalen Johnson', 'Zaccharie Risacher', 'Dyson Daniels', 'Onyeka Okongwu'].map((n, i) => leg(n, 'ATL', 'pts', 30 + i, false, `${10 + i} pts`)) };
  const f2Pend = { id: 'f2-nextman', tab: 'fantasy2', title: 'Next man up', p: 0.5, result: 'pending', legs: [leg('Aaron Wiggins', 'ATL', 'pra', 16, null), leg('Aaron Wiggins', 'ATL', 'pr', 16, null)] };
  const fz = { id: 'fantasy', tab: 'fantasy', title: 'Fantasy ticket', p: 0.4, result: 'won', legs: [{ gid: 'nba-DET-ATL-2026-11-22', key: 'H', label: 'Pistons win', p: 0.6, sport: 'nba', home: 'DET', away: 'ATL', start: st, res: true, actual: 'DET 120-110 ATL' }, { gid: 'nba-DET-ATL-2026-11-22', key: 'O220.5', label: 'Over 220.5', p: 0.55, sport: 'nba', home: 'DET', away: 'ATL', start: st, res: true, actual: '230' }] };
  const R = { updated: '2026-11-23T11:00:00Z', days: [{ day: '2026-11-22', made: '2026-11-22T11:47:00Z', parlays: [fz, f2Lost, f2Pend] }] };
  const { page, browser } = await open({ width: 390, tab: 'fantasy', notFound: ['mypicks.json'], before: async pg => { await pg.route(/\/recs\.json(\?.*)?$/, r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(R) })); } });
  watch(page);
  await page.waitForFunction(() => window.__fm2 && __fm2.DATA.recs && __fm2.DATA.recs.days, null, { timeout: 15000 });
  await page.evaluate(() => SB.goTab('fantasy', {})); await page.waitForTimeout(500);
  const fzTxt = await page.evaluate(() => document.getElementById('main').innerText);
  const rec = fzTxt.slice(fzTxt.indexOf('How our parlays did'));
  check('Fantasy Parlay\'s own record leaves Fantasy 2.0 out (no "Other", no Sneaky bench card)', /How our parlays did/.test(fzTxt) && /Fantasy/.test(rec) && !/Other|Sneaky bench|Fantasy 2\.0/.test(rec), rec.slice(0, 300));
  const all = await page.evaluate(() => { const d = document.createElement('div'); d.innerHTML = __fm2.recsHTML(); return d.innerText; });
  check('My Parlay Picks\' record (all types): Fantasy 2.0 is its own type, against our box-score estimates, with no made-up "replacement"', /Fantasy 2\.0\s*won 0 of 1 · our box-score estimates expected 0\.5/.test(all) && !/Other/.test(all) && /Missed on 5 legs\./.test(all) && !/Fantasy 2\.0 parlay is the replacement/.test(all), all.slice(0, 400));
  const ls = await page.evaluate(() => __fm2.lessons());
  check('lessons leave Fantasy 2.0\'s legs out (their chances are box-score estimates, not the engine\'s)', !ls.some(x => /player/.test(x.k)) && ls.every(x => x.n <= 2), JSON.stringify(ls));
  const rv = await page.evaluate(async () => { await __ask.tools.player_stats({ player: 'Aaron Wiggins' }); const r = __ask.parlayReview({ src: 'picks', day: '2026-11-22', id: 'f2-nextman' }); return r.legs.map(G => ({ kind: G.kind, status: G.status, actual: G.actual, detail: G.detail })); });
  check('Chat grades pending pra / pr legs he played from the box scores (16 pts + reb + ast: 16+ hit, 15 pts + reb: 16+ missed), not "did not play"', rv.length === 2 && rv[0].kind === 'player' && rv[0].status === 'hit' && rv[0].actual === '16 PRA' && rv[1].status === 'miss' && rv[1].actual === '15 P+R' && !rv.some(G => /did not play/.test(G.detail || '')), JSON.stringify(rv));
  await browser.close();
}

const ours = stacks.filter(s => /fantasy2\.js/.test(s));
check('no page errors from fantasy2.js', ours.length === 0 && !errors.some(m => /fantasy2/.test(m)) && conErr.length === 0, [...ours, ...conErr].join(' | ').slice(0, 300));
const other = stacks.filter(s => !/fantasy2\.js/.test(s));
if (other.length) console.log(`note: ${other.length} page error(s) from other modules (not this screen): ${other.join(' | ').slice(0, 300)}`);
await done(null);
