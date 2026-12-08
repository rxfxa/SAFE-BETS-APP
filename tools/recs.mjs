// Track record of every parlay the app recommends.
//   node tools/recs.mjs snapshot   save today's parlays (My Parlay Picks, Fantasy, NBA Props tickets, stacks, upsets, patterns)
//   node tools/recs.mjs grade      grade every saved day not fully graded yet: game legs from final scores (the app's own
//                                  settle rules on data.json; a game that has left the feed, e.g. after a skipped run, is
//                                  settled on ESPN's final score, see tools/espn_scores.mjs, and its legs say via: 'ESPN'),
//                                  NBA player legs from ESPN box scores (site.api.espn.com), NFL / college / NHL / soccer player
//                                  legs and anytime TDs from the box score of the game's ESPN event (tools/box_scores.mjs: reads
//                                  leg_pairs.py's cache in .work/box, fetches what it lacks into .work/recbox)
// Writes recs.json: {updated, days:[{day, made, parlays:[{id, tab, title, p, result, legs:[{gid,key,label,p,sport,home,away,
// start, player?, res, actual}]}]}]} (last 30 days kept). Run snapshot after make_picks in the 3:47 AM run, grade before it.
// A leg's res: true (hit), false (missed), 'void' (did not play), 'push' (an under exactly on a whole-number line); void and
// pushed legs drop out of the parlay.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
import { execFileSync } from 'node:child_process';
import { espnFinals, espnEvents, finalOf } from './espn_scores.mjs';
import { BOX_SPORTS, gameBox, legSpec, gradeBoxLeg, settle, parlayResult } from './box_scores.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MODE = process.argv[2] || 'snapshot', OUT = path.join(ROOT, 'recs.json');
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
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const ready = () => page.waitForFunction(() => window.SB && SB.firstRender && window.__fm2, null, { timeout: 120000 });
let code = 0;
try {
  await page.goto(BASE); await ready();
  if (MODE === 'snapshot') {
    // render each tab once so its cards land in the page's card cache, then read every card's legs
    const cards = await page.evaluate(async () => {
      const F = __fm2, wait = ms => new Promise(r => setTimeout(r, ms)), out = new Map();
      const grab = tab => { for (const [id, T] of Object.entries(F.autoCache)) if (T && T.legs && T.legs.length >= 2 && id !== 'slip' && !out.has(id)) out.set(id, { id, tab, title: (T.title || id), legs: T.legs, p: T.p }); };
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
        legs: c.legs.map(L => { const g = SB.gameById(L.gid) || {}; const o = { gid: L.gid, key: L.key, label: L.label, p: +(+L.p || 0).toFixed(4), sport: g.sport, comp: g.comp, home: g.home && g.home.abbr, away: g.away && g.away.abbr, start: g.start };
          if (/^[PU]:/.test(L.key)) { const id = L.key.split(':')[1], pl = (F.DATA.players || []).find(p => p.id === id) || (F.DATA.estById && F.DATA.estById.get(id)); if (pl) o.player = { name: pl.name, team: pl.team, stat: pl.stat, thr: +L.key.split(':')[2], under: L.key[0] === 'U' }; }
          return o; }) }));
    });
    // the day the picks are for (today, or tomorrow late at night); a day already graded keeps its graded parlays
    const day = await page.evaluate(() => __fm2.myPicks().day);
    const keep = cards.filter(c => c.legs.length >= 2).map(c => ({ ...c, result: 'pending' }));
    const old = recs.days.find(d => d.day === day);
    if (old) { const have = new Set(old.parlays.map(P => P.id)); old.parlays = old.parlays.filter(P => P.result !== 'pending').concat(keep.filter(c => !old.parlays.some(P => P.id === c.id && P.result !== 'pending'))); }
    else recs.days.push({ day, made: new Date().toISOString(), parlays: keep });
    recs.days = recs.days.sort((a, b) => (a.day < b.day ? -1 : 1)).slice(-30);
    console.log(`snapshot ${day}: ${keep.length} parlays (${[...new Set(keep.map(c => c.tab))].join(', ')})`);
  } else {
    // grade: game legs with the page's own settle rules; player legs from ESPN box scores
    const todo = recs.days.filter(d => d.parlays.some(P => P.result === 'pending'));
    const games = await page.evaluate(legs => legs.map(L => { const g = SB.gameById(L.gid); if (!g || !SB.isFinal(g) || /^[PU]:/.test(L.key)) return null; const r = SB.evalMarket(g, L.key, g.score.home, g.score.away); return r == null ? null : { res: r, actual: `${g.home.abbr} ${g.score.home}-${g.score.away} ${g.away.abbr}` }; }),
      todo.flatMap(d => d.parlays.flatMap(P => P.legs)));
    let k = 0; for (const d of todo) for (const P of d.parlays) for (const L of P.legs) { const r = games[k++]; if (r && L.res == null) { L.res = r.res; L.actual = r.actual; } }
    // curl, not fetch: Node's fetch ignores the HTTPS proxy this environment's network goes through
    const getJ = async u => { for (let i = 0; i < 3; i++) { try { return JSON.parse(execFileSync('curl', ['-s', '-m', '30', u], { maxBuffer: 64 << 20 }).toString()); } catch (e) {} await new Promise(r => setTimeout(r, 1500)); } return null; };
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
    const boxLegs = allLegs.filter(L => L.res == null && BOX_SPORTS.has(L.sport) && legSpec(L) && L.start && Date.parse(L.start) <= Date.now() - 4 * 3600e3);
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
      const usDate = new Date(Date.parse(L.start) - 8 * 3600e3).toISOString().slice(0, 10).replace(/-/g, '');
      if (!boards.has(usDate)) boards.set(usDate, await getJ(`${ESPN}/scoreboard?dates=${usDate}`));
      const ev = ((boards.get(usDate) || {}).events || []).find(e => { const ab = e.competitions[0].competitors.map(c => ours(c.team.abbreviation)); return ab.includes(L.home) && ab.includes(L.away); });
      if (!ev || !ev.competitions[0].status.type.completed) continue;
      if (!boxes.has(ev.id)) boxes.set(ev.id, await getJ(`${ESPN}/summary?event=${ev.id}`));
      const box = boxes.get(ev.id); if (!box) continue;
      let line = null, dnp = false;
      for (const side of box.boxscore.players || []) { const st = side.statistics[0], lab = st.labels || st.names || [];
        for (const a of st.athletes) if (nk(a.athlete.displayName) === nk(L.player.name)) { if (a.didNotPlay || !a.stats || !a.stats.length) dnp = true; else line = { pts: +a.stats[lab.indexOf('PTS')], reb: +a.stats[lab.indexOf('REB')], ast: +a.stats[lab.indexOf('AST')] }; } }
      if (dnp) { L.res = 'void'; L.actual = 'did not play'; continue; }
      if (!line) {
        // not in the box score at all (inactive): void, as a player who didn't play. Only when both teams' boxes are there and
        // nobody in the game shares his last name, so a spelling difference stays pending instead.
        const last = nk(L.player.name).split(' ').filter(w => !/^(jr|sr|ii|iii|iv|v)$/.test(w)).pop();
        const all = (box.boxscore.players || []).flatMap(side => ((side.statistics && side.statistics[0] && side.statistics[0].athletes) || []).map(a => nk(a.athlete && a.athlete.displayName)));
        if ((box.boxscore.players || []).length === 2 && all.length >= 16 && last && !all.some(n => n.split(' ').includes(last))) { L.res = 'void'; L.actual = 'did not play (not in the box score)'; }
        continue;
      }
      const v = line[L.player.stat]; if (!Number.isFinite(v)) continue;
      const r = settle(v, +L.player.thr, !!L.player.under); if (r == null) continue;
      L.res = r; L.actual = `${v} ${L.player.stat}`;
    }
    let graded = 0;
    for (const d of todo) for (const P of d.parlays) { P.result = parlayResult(P); if (P.result !== 'pending') graded++; }
    console.log(`graded ${graded} parlays across ${todo.length} day(s); ${todo.flatMap(d => d.parlays).filter(P => P.result === 'won').length} won`);
  }
  if (errors.length) console.error('page errors (ignored):', errors.slice(0, 2).join(' | '));
  recs.updated = new Date().toISOString();
  fs.writeFileSync(OUT, JSON.stringify(recs));
} catch (e) { console.error('recs failed:', e.message); code = 1; }
await browser.close(); server.close();
process.exit(code);
