// Track record of every parlay the app recommends.
//   node tools/recs.mjs snapshot   save today's parlays (My Parlay Picks, Fantasy, NBA Props tickets, stacks, upsets, patterns) and the
//                                  Parlay Checker's next-day parlays
//   node tools/recs.mjs grade      grade every saved day not fully graded yet: game legs from final scores (the app's own
//                                  settle rules on data.json; a game that has left the feed, e.g. after a skipped run, is
//                                  settled on ESPN's final score, see tools/espn_scores.mjs, and its legs say via: 'ESPN'),
//                                  NBA player legs from ESPN box scores (site.api.espn.com), NFL / college / NHL / soccer player
//                                  legs and anytime TDs from the box score of the game's ESPN event (tools/box_scores.mjs: reads
//                                  leg_pairs.py's cache in .work/box, fetches what it lacks into .work/recbox), then what that
//                                  left pending from season.json's box-score logs (tools/season_grade.mjs: no network needed)
// Writes recs.json: {updated, days:[{day, made, parlays:[{id, tab, title, p, result, legs:[{gid,key,label,p,sport,home,away,
// start, player?, res, actual}]}]}]} (last 30 days kept). Run snapshot after make_picks in the 3:47 AM run, grade before it.
// A leg's res: true (hit), false (missed), 'void' (did not play), 'push' (an under exactly on a whole-number line); void and
// pushed legs drop out of the parlay (parlayResult in season_grade.mjs, which holds the shared settle rules).
// snapshot also saves Fantasy 2.0's parlays (fantasy2.json, tools/fantasy2.py) as tab 'fantasy2' for that file's day
// (skipped when the file is for a day already past); `snapshot --only fantasy2` saves just those, without the browser.
// It then opens the Parlay Checker (checker.js) and saves its next-day parlays (window.__checker.cards(), feed games only) as
// tab 'nextday' under window.__checker.day, unless the checker skipped them or has none. The merges are tools/recs_merge.mjs.
// NBA player legs grade pts / reb / ast and the sums pra / pr (tools/nba_grade.mjs); a gid 'espn:<eventId>' (a game the feed
// doesn't carry) reads that ESPN game directly.
// For tests: RECS_FILE (the recs.json to read and write), F2_FILE (the fantasy2.json), RECS_TODAY (today, YYYY-MM-DD, Los
// Angeles), RECS_ESPN_DIR (saved ESPN responses, scoreboard-YYYYMMDD.json / summary-<id>.json: nothing is fetched),
// RECS_INIT (a script run in the page before the app, e.g. a stand-in window.__checker).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
import { execFileSync } from 'node:child_process';
import { espnFinals, espnEvents, finalOf } from './espn_scores.mjs';
import { BOX_SPORTS, gameBox, boxLeg, gradeBoxLeg } from './box_scores.mjs';
import { gradeFromSeason, parlayResult } from './season_grade.mjs';
import { gradeNbaLeg, f2Parlays } from './nba_grade.mjs';
import { mergeTab, mergeSnapshot, nextDayParlays } from './recs_merge.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MODE = process.argv[2] || 'snapshot', OUT = process.env.RECS_FILE ? path.resolve(process.env.RECS_FILE) : path.join(ROOT, 'recs.json');
const ONLY = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
const F2_FILE = process.env.F2_FILE ? path.resolve(process.env.F2_FILE) : path.join(ROOT, 'fantasy2.json');
const ESPN_DIR = process.env.RECS_ESPN_DIR ? path.resolve(process.env.RECS_ESPN_DIR) : null;
const todayLA = () => process.env.RECS_TODAY || new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date());
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname), f = path.join(ROOT, u === '/' ? 'index.html' : u);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/index.html`;
let recs = { updated: null, days: [] };
try { recs = JSON.parse(fs.readFileSync(OUT, 'utf8')); if (!Array.isArray(recs.days)) recs.days = []; } catch (e) {}
// Fantasy 2.0's parlays for fantasy2.json's own day (a file left over from a day already past is not saved again)
function snapF2() {
  let f2 = null; try { f2 = JSON.parse(fs.readFileSync(F2_FILE, 'utf8')); } catch (e) { console.log('fantasy2: no fantasy2.json, nothing saved'); return; }
  if (!f2.day || f2.day < todayLA()) { console.log(`fantasy2: the file is for ${f2.day}, before today (${todayLA()}): not saved`); return; }
  const keep = f2Parlays(f2);
  if (!keep.length) { console.log(`fantasy2 ${f2.day}: no parlays`); return; }
  mergeTab(recs, f2.day, keep, 'fantasy2');
  console.log(`snapshot fantasy2 ${f2.day}: ${keep.length} parlays (${keep.map(P => P.id).join(', ')})`);
}
if (MODE === 'snapshot' && ONLY === 'fantasy2') {
  snapF2(); recs.updated = new Date().toISOString(); fs.writeFileSync(OUT, JSON.stringify(recs)); server.close(); process.exit(0);
}
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
if (process.env.RECS_INIT) await page.addInitScript({ path: path.resolve(process.env.RECS_INIT) });
const ready = () => page.waitForFunction(() => window.SB && SB.firstRender && window.__fm2, null, { timeout: 120000 });
let code = 0;
try {
  await page.goto(BASE); await ready();
  if (MODE === 'snapshot') {
    // the facts each leg needs for grading later: the feed game's sport, competition, teams and start; a player leg's player
    await page.evaluate(() => { const F = __fm2;
      window.__recsFacts = L => { const g = SB.gameById(L.gid) || {}; const o = { gid: L.gid, key: L.key, label: L.label, p: +(+L.p || 0).toFixed(4), sport: g.sport || L.sport, comp: g.comp, home: g.home && g.home.abbr, away: g.away && g.away.abbr, start: g.start };
        if (/^[PU]:/.test(L.key)) { const id = L.key.split(':')[1], pl = (F.DATA.players || []).find(p => p.id === id) || (F.DATA.estById && F.DATA.estById.get(id)); if (pl) o.player = { name: pl.name, team: pl.team, stat: pl.stat, thr: +L.key.split(':')[2], under: L.key[0] === 'U' }; }
        return o; }; });
    // render each tab once so its cards land in the page's card cache, then read every card's legs
    const cards = await page.evaluate(async () => {
      const F = __fm2, wait = ms => new Promise(r => setTimeout(r, ms)), out = new Map();
      const grab = tab => { for (const [id, T] of Object.entries(F.autoCache)) if (T && T.legs && T.legs.length >= 2 && id !== 'slip' && !/^nd-/.test(id) && !out.has(id)) out.set(id, { id, tab, title: (T.title || id), legs: T.legs, p: T.p }); };
      SB.goTab('trending'); await wait(300);
      const seg = document.querySelector('#trSeg [data-v="picks"]'); if (seg) { seg.click(); await wait(500); }
      grab('picks');
      for (const t of ['fantasy', 'props', 'pattern', 'upsets']) { SB.goTab(t); await wait(t === 'upsets' || t === 'pattern' ? 1500 : 600); SB.render(); await wait(300); grab(t); }
      // upset cards are Polymarket legs: map each to the feed's game and key where it matches
      const U = window.__upsets && __upsets.CARDS || {};
      for (const [id, legs] of Object.entries(U)) {
        const pm = (window.__polymarket && __polymarket.PM && __polymarket.PM.games) || [], L2 = [];
        for (const l of legs) { const pg = pm.find(x => x.slug === l.game), m = pg && __polymarket.matchOf(pg); if (!m || !m.g) continue;
          const side = l.kind === 'draw' ? 'D' : (l.team === pg.home.name ? 'H' : 'A'), key = side === 'D' ? 'D' : (side === 'H') !== !!m.swap ? 'H' : 'A';
          L2.push({ gid: m.g.id, key, label: l.label, p: l.mid }); }
        if (L2.length >= 2 && !out.has(id)) out.set(id, { id, tab: 'upsets', title: { upMain: 'Upset parlay', upForm: 'Form-backed upsets', upEdge: 'Close-game edges' }[id] || id, legs: L2, p: L2.reduce((a, l) => a * l.p, 1) });
      }
      // titles from the page where the cache has none, and the facts each leg needs for grading later
      return [...out.values()].map(c => ({ ...c, title: c.title === c.id ? (document.querySelector(`[data-sim5="${c.id}"]`) && document.querySelector(`[data-sim5="${c.id}"]`).closest('.pc').querySelector('.pctitle') || {}).textContent || c.id : c.title,
        legs: c.legs.map(L => __recsFacts(L)) }));
    });
    // the day the picks are for (today, or tomorrow late at night); a day already graded keeps its graded parlays
    const day = await page.evaluate(() => __fm2.myPicks().day);
    const keep = cards.filter(c => c.legs.length >= 2).map(c => ({ ...c, result: 'pending' }));
    mergeSnapshot(recs, day, keep);  // the Fantasy 2.0 and next-day parlays already saved for that day stay
    console.log(`snapshot ${day}: ${keep.length} parlays (${[...new Set(keep.map(c => c.tab))].join(', ')})`);
    // the Parlay Checker's next-day parlays (feed games only), for the checker's own day
    const nd = await page.evaluate(async () => {
      const wait = ms => new Promise(r => setTimeout(r, ms));
      try { SB.goTab('checker'); } catch (e) { return { err: `the checker tab could not open (${e.message})` }; }
      for (let i = 0; i < 150 && !window.__checker; i++) await wait(100);
      const C = window.__checker; if (!C) return { err: 'the checker tab did not load' };
      try { if (typeof C.load === 'function') { const t = await Promise.race([Promise.resolve(C.load()).then(() => 'ok'), wait(30000).then(() => 'slow')]); if (t === 'slow') return { err: 'the checker took over 30 s to load' }; } }
      catch (e) { return { err: `the checker failed to load (${e.message})` }; }
      SB.render(); await wait(300);
      if (C.skipped || !C.day) return { day: C.day || null, skipped: !!C.skipped, cards: [] };
      return { day: C.day, skipped: false, cards: (C.cards() || []).map(c => ({ id: c.id, title: c.title, p: c.p, legs: (c.legs || []).map(L => __recsFacts(L)) })) };
    }).catch(e => ({ err: e.message }));
    const ndKeep = nextDayParlays(nd);
    if (ndKeep.keep) { mergeTab(recs, ndKeep.day, ndKeep.keep, 'nextday'); console.log(`snapshot nextday ${ndKeep.day}: ${ndKeep.keep.length} parlays (${ndKeep.keep.map(P => P.id).join(', ')})`); }
    else console.log(`nextday: ${ndKeep.skip}, nothing saved`);
    snapF2();
  } else {
    // grade: game legs with the page's own settle rules; player legs from ESPN box scores
    const todo = recs.days.filter(d => d.parlays.some(P => P.result === 'pending'));
    const games = await page.evaluate(legs => legs.map(L => { const g = SB.gameById(L.gid); if (!g || !SB.isFinal(g) || /^[PU]:/.test(L.key)) return null; let r = SB.evalMarket(g, L.key, g.score.home, g.score.away);
      // a final in the feed can lose its markets (finished games carry no prices): settle on a stub of the game, as for games that left the feed
      if (r == null) r = SB.evalMarket({ id: g.id, sport: g.sport, comp: g.comp || '', start: g.start, home: g.home, away: g.away, status: 'closed' }, L.key, g.score.home, g.score.away);
      // a game total whose ladder went with the prices (NBA / NFL totals are built around the posted total): the line is in the key
      const tm = r == null && /^([OU])(\d+\.5)$/.exec(L.key); if (tm) { const t = g.score.home + g.score.away, x = +tm[2]; r = tm[1] === 'O' ? t > x : t < x; }
      return r == null ? null : { res: r, actual: `${g.home.abbr} ${g.score.home}-${g.score.away} ${g.away.abbr}` }; }),
      todo.flatMap(d => d.parlays.flatMap(P => P.legs)));
    let k = 0; for (const d of todo) for (const P of d.parlays) for (const L of P.legs) { const r = games[k++]; if (r && L.res == null) { L.res = r.res; L.actual = r.actual; } }
    // curl, not fetch: Node's fetch ignores the HTTPS proxy this environment's network goes through
    const saved = u => { const m = /scoreboard\?dates=(\d{8})/.exec(u) || /summary\?event=(\d+)/.exec(u), f = m && path.join(ESPN_DIR, (/scoreboard/.test(u) ? 'scoreboard-' : 'summary-') + m[1] + '.json');
      try { return f && /site\.api\.espn\.com\/apis\/site\/v2\/sports\/basketball\/nba\//.test(u) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null; } catch (e) { return null; } };
    const getJ = async u => { if (ESPN_DIR) return saved(u); for (let i = 0; i < 3; i++) { try { return JSON.parse(execFileSync('curl', ['-s', '-m', '30', u], { maxBuffer: 64 << 20 }).toString()); } catch (e) {} await new Promise(r => setTimeout(r, 1500)); } return null; };
    // games that left the feed before they were graded (the feed drops finished games after a day or two, so a skipped run
    // would leave them pending for good): ESPN's final score, settled with the page's own rules on a stub of the game
    const allLegs = todo.flatMap(d => d.parlays.flatMap(P => P.legs));
    // each game's full team names (ESPN matching needs them): from the feed, else from data.json as the earlier runs committed it
    // (newest first)
    const known = {}, hist = { hs: null, byH: new Map() };
    const gameNames = async ids => {
      const fresh = ids.filter(id => !known[id]);
      Object.assign(known, await page.evaluate(ids => { const o = {}; for (const id of ids) { const g = SB.gameById(id); if (g) o[id] = { id, sport: g.sport, comp: g.comp, start: g.start, home: { abbr: g.home.abbr, name: g.home.name }, away: { abbr: g.away.abbr, name: g.away.name } }; } return o; }, fresh));
      const missing = () => ids.filter(id => !known[id]);
      if (missing().length && !hist.hs) { try { hist.hs = execFileSync('git', ['log', '--format=%h', '-n', '150', '--', 'data.json'], { cwd: ROOT }).toString().split('\n').filter(Boolean); } catch (e) { hist.hs = []; } }
      for (const h of hist.hs || []) { if (!missing().length) break;
        if (!hist.byH.has(h)) { let d = null; try { d = JSON.parse(execFileSync('git', ['show', `${h}:data.json`], { cwd: ROOT, maxBuffer: 64 << 20 }).toString()); } catch (e) {} hist.byH.set(h, ((d && d.games) || []).filter(g => g && g.id && g.home && g.away).map(g => ({ id: g.id, sport: g.sport, comp: g.comp, start: g.start, home: { abbr: g.home.abbr, name: g.home.name }, away: { abbr: g.away.abbr, name: g.away.name } }))); }
        for (const g of hist.byH.get(h)) if (ids.includes(g.id) && !known[g.id]) known[g.id] = g; }
      return ids.map(id => known[id]).filter(Boolean);
    };
    const espnBoards = new Map();  // ESPN scoreboards, shared by final scores and box scores
    const goneIds = [...new Set((await page.evaluate(legs => legs.map(L => {
      if (L.res != null || !L.sport || !L.home || !L.away || !L.start || Date.parse(L.start) > Date.now() - 4 * 3600e3) return null;
      const g = SB.gameById(L.gid); if (g && SB.isFinal(g)) return null;
      const st = { id: L.gid, sport: L.sport, comp: L.comp || '', start: L.start, home: { abbr: L.home, name: L.home }, away: { abbr: L.away, name: L.away }, status: 'closed' };
      return SB.evalMarket(st, L.key, 1, 0) != null || SB.evalMarket(st, L.key, 0, 0) != null ? L.gid : null;  // settles on a score alone
    }), allLegs)).filter(Boolean))];
    if (goneIds.length) {
      const finals = await espnFinals(await gameNames(goneIds), getJ, espnBoards);
      const got = await page.evaluate(({ legs, finals }) => legs.map(L => { const f = finals[L.gid]; if (!f || L.res != null) return null;
        const st = { id: L.gid, sport: L.sport, comp: L.comp || '', start: L.start, home: { abbr: L.home, name: L.home }, away: { abbr: L.away, name: L.away }, status: 'closed' };
        const r = SB.evalMarket(st, L.key, f.h, f.a); return r == null ? null : { res: r, actual: `${L.home} ${f.h}-${f.a} ${L.away}` }; }), { legs: allLegs, finals });
      let n = 0; allLegs.forEach((L, i) => { const r = got[i]; if (r && L.res == null) { L.res = r.res; L.actual = r.actual; L.via = 'ESPN'; n++; } });
      const left = goneIds.filter(id => !finals[id]);
      console.log(`games that left the feed: ${goneIds.length}; ESPN final scores for ${Object.keys(finals).length} (${n} legs settled)` + (left.length ? `; still ungraded: ${left.join(', ')}` : ''));
    }
    // NFL / college / NHL / soccer player legs and anytime TDs: the player's line in the box score of the game's own ESPN event
    // (found as for final scores above), read from a cache or fetched once (tools/box_scores.mjs, which has the rules)
    const boxLegs = allLegs.filter(L => L.res == null && BOX_SPORTS.has(L.sport) && boxLeg(L) && L.start && Date.parse(L.start) <= Date.now() - 4 * 3600e3);
    if (boxLegs.length) {
      const ids = [...new Set(boxLegs.map(L => L.gid))], games = await gameNames(ids), evs = await espnEvents(games, getJ, espnBoards), got = {};
      for (const g of games) { const m = evs[g.id]; if (m && finalOf(m.ev, m.swap, g.sport)) got[g.id] = { box: await gameBox(g, m.ev, getJ, ROOT), swap: m.swap }; }
      let n = 0, dnp = 0;
      for (const L of boxLegs) { const b = got[L.gid], r = b && b.box ? gradeBoxLeg(L, b.box, b.swap) : null; if (!r) continue; L.res = r.res; L.actual = r.actual; n++; if (r.res === 'void') dnp++; }
      const noBox = ids.filter(id => !(got[id] && got[id].box));
      console.log(`NFL / college / NHL / soccer player legs: ${n} of ${boxLegs.length} graded from ESPN box scores (${dnp} did not play)` + (noBox.length ? `; no final box score yet for ${noBox.join(', ')}` : ''));
    }
    // NBA box scores: one scoreboard per US date, one summary per game
    const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba', FIX = { NY: 'NYK', GS: 'GSW', SA: 'SAS', NO: 'NOP', UTAH: 'UTA', WSH: 'WAS' }, ours = a => FIX[a] || a;
    const nk = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
    const boards = new Map(), boxes = new Map();
    for (const d of todo) for (const P of d.parlays) for (const L of P.legs) {
      if (!L.player || L.res != null || L.sport !== 'nba' || !L.start || Date.parse(L.start) > Date.now() - 4 * 3600e3) continue;
      // a game the feed doesn't carry (Fantasy 2.0's 'espn:<eventId>'): that ESPN game; else the US date's scoreboard
      let evId = /^espn:(\d+)$/.exec(String(L.gid || ''))?.[1] || null;
      if (!evId) {
        const usDate = new Date(Date.parse(L.start) - 8 * 3600e3).toISOString().slice(0, 10).replace(/-/g, '');
        if (!boards.has(usDate)) boards.set(usDate, await getJ(`${ESPN}/scoreboard?dates=${usDate}`));
        const ev = ((boards.get(usDate) || {}).events || []).find(e => { const ab = e.competitions[0].competitors.map(c => ours(c.team.abbreviation)); return ab.includes(L.home) && ab.includes(L.away); });
        if (!ev || !ev.competitions[0].status.type.completed) continue;
        evId = ev.id;
      }
      if (!boxes.has(evId)) boxes.set(evId, await getJ(`${ESPN}/summary?event=${evId}`));
      const box = boxes.get(evId); if (!box) continue;
      // an event read directly must be over (its summary's status) before a missing player counts as void
      const done = (((box.header || {}).competitions || [])[0] || {}).status; if (/^espn:/.test(String(L.gid)) && !(done && done.type && done.type.completed)) continue;
      const g = gradeNbaLeg(L, box); if (g) { L.res = g.res; L.actual = g.actual; }
    }
    // what the ESPN box scores above left pending (ESPN couldn't be reached, a game it couldn't match): season.json's game logs
    // (ESPN box scores, refreshed by the 7:32 AM run), with the same rules; a player with no line in a game his team's box score
    // holds did not play (void)
    let season = null; try { season = JSON.parse(fs.readFileSync(path.join(ROOT, 'season.json'), 'utf8')); } catch (e) { console.error('season.json unreadable: football / NHL / soccer player legs left pending'); }
    if (season) { const g = gradeFromSeason(allLegs, season); console.log(`box-score player legs (season.json ${season.updated || '?'}): ${g.graded} graded, ${g.void} did not play${g.push ? `, ${g.push} pushes` : ''}`); }
    let graded = 0;
    for (const d of todo) for (const P of d.parlays) {
      P.result = parlayResult(P.legs);  // a void or pushed leg comes off the slip
      if (P.result !== 'pending') graded++;
    }
    console.log(`graded ${graded} parlays across ${todo.length} day(s); ${todo.flatMap(d => d.parlays).filter(P => P.result === 'won').length} won`);
  }
  if (errors.length) console.error('page errors (ignored):', errors.slice(0, 2).join(' | '));
  recs.updated = new Date().toISOString();
  fs.writeFileSync(OUT, JSON.stringify(recs));
} catch (e) { console.error('recs failed:', e.message); code = 1; }
await browser.close(); server.close();
process.exit(code);
