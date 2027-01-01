/* wizard.js — "🧙 Parlay Wizard" inside the Parlay builder (the slip sheet). Owner, 2026-12-30: bring in the HOF app's
   Parlay Wizard ideas without changing the app's layout:
     - WEAK LEG DETECTION (toggle): a leg that rarely hit in the games where the slip's other legs hit, poor recent form or a
       bad matchup is flagged in the slip, with "View analysis", "Remove leg" and "Replace" (a better-fitting leg).
     - Every leg shows its matchup grade (SB.grades) and its hit rate over the chosen window: H2H · L5 · L10 · L15 · Season.
     - HISTORY ODDS: how often the whole slip hit together in past games (same-team legs share game dates; separate teams multiply).
     - FIND CORRELATED LEGS (Generate): players in the slip's games whose line kept hitting when the slip's legs hit ("8/9 when
       your other legs hit"), each with View analysis / + Add. Recommended legs follow the plans like the builder's swaps
       (SB.paywall.can('picks')).
     - LEG ANALYSIS sheet: why it's flagged (correlation, form, H2H, matchup, price), what removing it does to the chance and the
       odds, replacements, and Leg Research: Game Logs and Correlation (raw stat-by-stat table, Pearson r).
   POLYMARKET LINES ONLY (Slip Check's Wizard builds, on by default): player legs only on lines Polymarket showed a price for in the
   snapshot (polymarket.js pmLines), soccer only over / unders it prices; each leg shows its Polymarket price.
   DATA: season.json box scores only (SB.season(); NBA / NHL logs are each player's last 15 games, NFL / college every game; team
   results every game). No numbers are invented: a leg we can't find in the logs says so.
   HOOK: index.html's openSlip() emits 'slipsheet' {el, slip} after it draws; this module adds its panel under the Legs panel.
   Leg keys read: P:<id>:<n> (n+), U:<id>:<line> (under), L:<TEAM>-<slug>:<n> (lottos, NBA points), game keys H A Hn An H+n A+n
   On Un D, and Slip Check's SC:ml / SC:sp / SC:tot.
*/
(function () {
'use strict';
const SB = window.SB;
if (!SB || !(SB.version >= 2) || !SB.engine || typeof SB.on !== 'function') { console.warn('wizard.js: window.SB v2 API not found'); return; }
const E = SB.engine, esc = SB.esc, NK = E.nameKey;
const pct = (p, d = 0) => (p * 100).toFixed(d) + '%';
const ST = { tf: SB.store.get('wiz.tf', 'L10'), on: SB.store.get('wiz.on', true), pm: SB.store.get('wiz.pm', true), gen: null, genFor: '', resTab: 'logs' };
const TFS = [['H2H', 'H2H'], ['L5', 'L5'], ['L10', 'L10'], ['L15', 'L15'], ['SZN', 'Season']];
const TFN = { L5: 5, L10: 10, L15: 15, SZN: 1e9, H2H: 1e9 };
const STATW = { pts: 'points', reb: 'rebounds', ast: 'assists', hpts: 'points', sog: 'shots on goal', sot: 'shots on target', g: 'goals', rec: 'receptions', ryd: 'rushing yards', recyd: 'receiving yards', pyd: 'passing yards' };

// ---------------- season.json ----------------
let SEA = null, SST = 'idle', IX = null;
const waiting = [];
function need(cb) {
  if (SST === 'ok' || SST === 'none') return true;
  if (cb) waiting.push(cb);
  if (SST === 'idle') {
    SST = 'loading';
    Promise.resolve(typeof SB.season === 'function' ? SB.season() : null).then(d => { SEA = d && d.sports ? d : null; SST = SEA ? 'ok' : 'none'; IX = null; })
      .catch(() => { SEA = null; SST = 'none'; }).then(() => { while (waiting.length) { try { waiting.shift()(); } catch (e) { console.error(e); } } });
  }
  if (SB.grades && typeof SB.grades.need === 'function') SB.grades.need(() => { const s = document.getElementById('wzSlot'); if (s) draw(s); });
  return false;
}
function idx(sp) {
  if (!SEA || !SEA.sports[sp]) return null;
  IX = IX || {};
  if (!IX[sp]) {
    const S = SEA.sports[sp], by = new Map();
    for (const p of S.players || []) { const k = NK(p.n); if (!by.has(k)) by.set(k, []); by.get(k).push(p); }
    IX[sp] = { S, by, codes: new Map() };
  }
  return IX[sp];
}
const ALIAS = { NYK: 'NY', GSW: 'GS', SAS: 'SA', NOP: 'NO', UTA: 'UTAH', WAS: 'WSH', NJD: 'NJ', TBL: 'TB', LAK: 'LA', SJS: 'SJ', VGK: 'VGK', CLS: 'CBJ', LAR: 'LA', JAC: 'JAX' };
function teamCode(sp, team) {   // feed team {abbr, name} -> season.json code
  const X = idx(sp); if (!X || !team) return null;
  const key = team.abbr + '|' + team.name; if (X.codes.has(key)) return X.codes.get(key);
  const T = X.S.teams && !Array.isArray(X.S.teams) ? X.S.teams : {}, R = X.S.results || {};
  let c = null;
  if (T[team.abbr] || R[team.abbr]) c = team.abbr;
  else if (ALIAS[team.abbr] && (T[ALIAS[team.abbr]] || R[ALIAS[team.abbr]])) c = ALIAS[team.abbr];
  else {
    const nk = NK(team.name), last = nk.split('-').pop();
    for (const [k, v] of Object.entries(T)) if (NK(v) === nk) { c = k; break; }
    if (!c) for (const [k, v] of Object.entries(T)) if (NK(v).split('-').pop() === last) { c = k; break; }
  }
  X.codes.set(key, c); return c;
}
function rowVal(sp, stat, r) {
  if (sp === 'nba') { if (!(r[3] > 0)) return null; const i = { pts: 4, reb: 5, ast: 6 }[stat]; return i ? r[i] : null; }
  if (sp === 'nhl') { if (stat === 'hpts') return r[3] + r[4]; const i = { g: 3, a: 4, sog: 5 }[stat]; return i ? r[i] : null; }
  if (sp === 'nfl' || sp === 'ncaaf') { const i = { pyd: 4, ryd: 7, rec: 10, recyd: 11 }[stat]; return i ? r[i] : null; }
  if (sp === 'soccer') { const i = { g: 3, sot: 4, sh: 5 }[stat]; return i ? r[i] : null; }
  return null;
}

// ---------------- a slip leg -> its game-log rows ----------------
// R = {L, g, sp, kind:'player'|'team', name, stat, line text, code (team), opp (code), oppTeam, pos, rows:[{d, opp, v, hit}] newest first}
const RC = new Map();
function resolve(L) {
  const g = SB.gameById(L.gid); if (!g || SST !== 'ok') return null;
  const ck = L.gid + '|' + L.key; if (RC.has(ck) && RC.get(ck).data === SB.DATA) return RC.get(ck).r;
  let r = null; try { r = resolve0(L, g); } catch (e) { console.warn('wizard.js', e); }
  RC.set(ck, { r, data: SB.DATA }); return r;
}
function resolve0(L, g) {
  const sp = g.sport, k = String(L.key), X = idx(sp); if (!X) return null;
  const sides = { H: [g.home, g.away], A: [g.away, g.home] };
  let name, stat, thr, under = false, team;
  if (/^[PU]:/.test(k)) {
    const i = E.pLegInfo(k); if (!i) return null;
    name = i.pl.name; stat = i.pl.stat; thr = +i.thr; under = !!i.under;
    team = [g.home, g.away].find(t => t.abbr === i.pl.team) || { abbr: i.pl.team, name: i.pl.team };
  } else if (/^L:/.test(k)) {
    const m = /^L:([A-Z0-9]+)-([a-z0-9-]+):(\d+)$/.exec(k); if (!m) return null;
    name = String(SB.legLabel(L) || '').replace(/\s+\d+\+\s*points$/i, '') || m[2].replace(/-/g, ' '); stat = 'pts'; thr = +m[3];
    team = [g.home, g.away].find(t => t.abbr === m[1]) || { abbr: m[1], name: m[1] };
  }
  if (name) {   // ---- player leg
    const code = teamCode(sp, team), opp = team.abbr === g.home.abbr ? g.away : g.home, oc = teamCode(sp, opp);
    let cand = X.by.get(NK(name)) || [];
    if (!cand.length) { const nk = NK(name).replace(/-(jr|sr|ii|iii|iv)$/, ''); cand = X.by.get(nk) || []; }
    const p = cand.find(c => c.t === code) || cand[0]; if (!p) return { L, g, sp, kind: 'player', name, stat, thr, under, missing: true };
    const test = under ? v => v < thr : v => v >= thr;
    const rows = [];
    for (const rr of (p.log || [])) { const v = rowVal(sp, stat, rr); if (v == null) continue; rows.push({ d: rr[0], opp: rr[1], v, hit: test(v), min: sp === 'nba' ? rr[3] : null }); }
    rows.sort((a, b) => (a.d < b.d ? 1 : -1));
    return { L, g, sp, kind: 'player', name, stat, thr, under, code: p.t, opp: oc, oppTeam: opp, team, pos: p.pos, gp: p.gp, tot: p.tot, rows, test,
      short: (under ? 'u' : 'o') + (under ? thr : thr - .5) + ' ' + (STATW[stat] || stat) };
  }
  // ---- game leg: read the team's results
  let side = null, test = null, txt = '';
  let m;
  if ((m = /^([HA])$/.exec(k))) { side = m[1]; test = x => x.m > 0; txt = 'win'; }
  else if ((m = /^([HA])(\d+(?:\.\d+)?)$/.exec(k))) { side = m[1]; const n = +m[2]; test = x => x.m > n; txt = 'win by ' + Math.ceil(n + .01); }
  else if ((m = /^([HA])\+(\d+(?:\.\d+)?)$/.exec(k))) { side = m[1]; const n = +m[2]; test = x => x.m > -n; txt = '+' + n; }
  else if ((m = /^([OU])(\d+(?:\.\d+)?)$/.exec(k))) { side = 'H'; const n = +m[2], o = m[1] === 'O'; test = x => (o ? x.t > n : x.t < n); txt = (o ? 'over ' : 'under ') + n + ' total'; }
  else if (k === 'D') { side = 'H'; test = x => x.m === 0; txt = 'draw'; }
  else if ((m = /^SC:ml:([HAD])$/.exec(k))) { side = m[1] === 'D' ? 'H' : m[1]; test = m[1] === 'D' ? x => x.m === 0 : x => x.m > 0; txt = m[1] === 'D' ? 'draw' : 'win'; }
  else if ((m = /^SC:sp:([HA]):([+-]?\d+(?:\.\d+)?)$/.exec(k))) { side = m[1]; const n = +m[2]; test = x => x.m + n > 0; txt = (n > 0 ? '+' : '') + n; }
  else if ((m = /^SC:btts:([YN])$/.exec(k))) { side = 'H'; const y = m[1] === 'Y'; test = x => (x.h > 0 && x.a > 0) === y; txt = y ? 'both teams score' : 'not both score'; }
  else if ((m = /^SC:dc:(1X|X2|12)$/.exec(k))) { const c = m[1]; side = c === 'X2' ? 'A' : 'H'; test = c === '12' ? x => x.m !== 0 : x => x.m >= 0; txt = c === '12' ? 'no draw' : 'win or draw'; }
  else if ((m = /^SC:tot:([OU]):(\d+(?:\.\d+)?)$/.exec(k))) { side = 'H'; const n = +m[2], o = m[1] === 'O'; test = x => (o ? x.t > n : x.t < n); txt = (o ? 'over ' : 'under ') + n + ' total'; }
  if (!side) return null;
  const [tm, op] = sides[side], code = teamCode(sp, tm), oc = teamCode(sp, op), res = (X.S.results || {})[code];
  if (!code || !res) return { L, g, sp, kind: 'team', name: tm.name, missing: true };
  const rows = res.map(rr => { const x = { m: rr[3] - rr[4], t: rr[3] + rr[4], h: rr[3], a: rr[4] }; return { d: rr[0], opp: rr[1], v: rr[3] + '-' + rr[4], hit: test(x) }; })
    .sort((a, b) => (a.d < b.d ? 1 : -1));
  return { L, g, sp, kind: 'team', name: tm.name, team: tm, code, opp: oc, oppTeam: op, rows, short: txt };
}
function win(R, tf) {
  if (!R || !R.rows) return [];
  const rows = tf === 'H2H' ? R.rows.filter(x => x.opp === R.opp) : R.rows;
  return rows.slice(0, TFN[tf] || 10);
}
function form(R, tf) { const w = win(R, tf); return { h: w.filter(x => x.hit).length, n: w.length }; }

// ---------------- groups, correlation, history odds ----------------
// legs on one team share game dates, so their past games can be read together; different teams are counted separately
function groups(Rs) {
  const G = new Map();
  Rs.forEach((R, i) => { if (!R || R.missing || !R.rows) return; const k = R.sp + '|' + R.code; if (!G.has(k)) G.set(k, []); G.get(k).push(i); });
  return G;
}
function commonDates(list, tf) {   // newest first, the window applied to the dates all of these legs have
  if (!list.length) return [];
  const maps = list.map(R => new Map(R.rows.map(x => [x.d, x])));
  let ds = list[0].rows.map(x => x.d).filter(d => maps.every(m => m.has(d)));
  if (tf === 'H2H') ds = ds.filter(d => maps[0].get(d).opp === list[0].opp);
  return { ds: ds.slice(0, TFN[tf] || 10), maps };
}
function condOf(Rs, i, members, tf) {   // leg i in the games where the group's other legs all hit
  const others = members.filter(j => j !== i); if (!others.length) return null;
  const list = [Rs[i], ...others.map(j => Rs[j])], { ds, maps } = commonDates(list, tf);
  const D = ds.filter(d => others.every((j, q) => maps[q + 1].get(d).hit));
  return { a: D.filter(d => maps[0].get(d).hit).length, b: D.length, n: ds.length };
}
function jointOf(list, tf) { const { ds, maps } = commonDates(list, tf); return { h: ds.filter(d => maps.every(m => m.get(d).hit)).length, n: ds.length }; }
function history(Rs, tf, skip) {   // {p, h, n, single} or null
  const G = groups(Rs.map((R, i) => (i === skip ? null : R)));
  if (!G.size) return null;
  let p = 1, h = 0, n = 0, ok = 0;
  for (const mem of G.values()) { const j = jointOf(mem.map(i => Rs[i]), tf); if (j.n < 3) continue; ok++; p *= j.h / j.n; h = j.h; n = j.n; }
  if (!ok) return null;
  return { p, h, n, single: ok === 1 && G.size === 1 };
}
// grade (A+ … C-) for a player leg from the defense he faces
function gradeOf(R) {
  if (!R || R.kind !== 'player' || !SB.grades || typeof SB.grades.grade !== 'function' || SB.grades.status() !== 'ok') return null;
  try { return SB.grades.grade({ sp: R.sp, opp: R.oppTeam.abbr, oppName: R.oppTeam.name, pos: R.pos, stat: R.stat, under: R.under }) || null; } catch (e) { return null; }
}
const gcol = gr => (!gr ? 'var(--mute)' : gr.tier === 'a' ? '#2fd393' : gr.tier === 'b' ? '#ffbf5c' : '#ff6b70');
// weak-leg reasons for leg i (empty = fine)
function weakOf(Rs, i, G, tf) {
  const R = Rs[i]; if (!R || R.missing || !R.rows) return null;
  const mem = [...G.values()].find(m => m.includes(i)) || [i];
  const c = mem.length > 1 ? condOf(Rs, i, mem, tf) : null, f = form(R, tf), gr = gradeOf(R);
  const why = [];
  const cWeak = c && c.b >= 4 && c.a / c.b <= 0.6, fWeak = f.n >= 4 && f.h / f.n < 0.55, gWeak = gr && gr.tier === 'c';
  if (cWeak) why.push({ k: 'Correlation', t: `Hit ${c.a} of ${c.b} in the games where your other legs hit` });
  if (fWeak) why.push({ k: 'Form', t: `Hit in ${f.h} of ${f.n} games in your selected window` });
  if (gWeak) why.push({ k: 'Matchup', t: `${gr.letter}: a tough defense for this stat` });
  const flagged = cWeak || (fWeak && (gWeak || !c)) || (fWeak && f.h / f.n < 0.4);
  return { flagged, why, c, f, gr };
}

// ---------------- candidates: correlated adds and replacements ----------------
function teamStatTaken(slipRs, pl, skip) {   // the owner's rule: no two teammates on the same stat in one parlay
  return slipRs.some((R, j) => j !== skip && R && R.kind === 'player' && R.team && R.team.abbr === pl.team && R.stat === pl.stat);
}
function candidates(slip, Rs, tf, skip, max) {
  const G = groups(Rs.map((R, i) => (i === skip ? null : R))), out = [];
  if (!G.size) return out;
  const gids = new Set(slip.map(L => L.gid));
  const inSlip = new Set(slip.map(L => L.gid + '|' + L.key));   // the leg being replaced is never offered back
  for (const pl of (SB.DATA.players || [])) {
    if (pl.status !== 'active' || !gids.has(pl.gid)) continue;
    const g = SB.gameById(pl.gid); if (!g || !SB.openG(g)) continue;
    if (slip.some((L, j) => j !== skip && /^[PU]:/.test(L.key) && (() => { const i = E.pLegInfo(L.key); return i && NK(i.pl.name) === NK(pl.name); })())) continue;
    if (teamStatTaken(Rs, pl, skip)) continue;
    const X = idx(g.sport); if (!X) continue;
    const team = [g.home, g.away].find(t => t.abbr === pl.team); if (!team) continue;
    const code = teamCode(g.sport, team), mem = G.get(g.sport + '|' + code); if (!mem) continue;
    const cand = (X.by.get(NK(pl.name)) || []).find(c => c.t === code); if (!cand) continue;
    let lines = []; try { lines = E.playerLegs(pl) || []; } catch (e) { lines = []; }
    let best = null;
    for (const ln of lines) {
      if (inSlip.has(pl.gid + '|' + ln.key) || !(ln.p >= 0.55 && ln.p <= 0.88)) continue;   // a leg past ~88% adds almost nothing to the payout
      const thr = +ln.thr, rows = [];
      for (const rr of cand.log || []) { const v = rowVal(g.sport, pl.stat, rr); if (v == null) continue; rows.push({ d: rr[0], opp: rr[1], v, hit: v >= thr }); }
      rows.sort((a, b) => (a.d < b.d ? 1 : -1));
      const R = { kind: 'player', sp: g.sport, code, opp: teamCode(g.sport, team.abbr === g.home.abbr ? g.away : g.home), rows };
      const list = [R, ...mem.map(j => Rs[j])], { ds, maps } = commonDates(list, tf);
      const D = ds.filter(d => mem.every((j, q) => maps[q + 1].get(d).hit));
      if (D.length < 4) continue;
      const a = D.filter(d => maps[0].get(d).hit).length, rate = a / D.length; if (rate < 0.75) continue;
      const f = form(R, tf);
      const score = rate * 0.6 + (1 - Math.abs(ln.p - 0.72)) * 0.4 + (pl.stat === 'pts' ? 0.03 : 0);   // real lines near 70%, not tiny safe ones
      if (!best || score > best.score) best = { gid: pl.gid, key: ln.key, label: ln.label, p: ln.p, a, b: D.length, f, score, sport: g.sport,
        R: Object.assign(R, { name: pl.name, stat: pl.stat, thr, team, oppTeam: team.abbr === g.home.abbr ? g.away : g.home, pos: cand.pos, short: 'o' + (thr - .5) + ' ' + (STATW[pl.stat] || pl.stat) }) };
    }
    if (best) out.push(best);
  }
  out.sort((x, y) => y.score - x.score);
  { const seen = new Set(); for (let q = 0; q < out.length; q++) { if (seen.has(out[q].R.name)) { out.splice(q, 1); q--; } else seen.add(out[q].R.name); } }   // one card per player
  // not enough linked legs (e.g. the slip already holds this team's points, rebounds and assists): add legs from the same games
  // that are strong on their own, clearly marked as not linked to the slip
  if (out.length < (max || 6)) {
    const solo = [];
    for (const pl of (SB.DATA.players || [])) {
      if (pl.status !== 'active' || !gids.has(pl.gid) || out.some(c => c.R.name === pl.name)) continue;
      const g = SB.gameById(pl.gid); if (!g || !SB.openG(g)) continue;
      if (slip.some((L, j) => j !== skip && /^[PU]:/.test(L.key) && (() => { const i = E.pLegInfo(L.key); return i && NK(i.pl.name) === NK(pl.name); })())) continue;
      if (teamStatTaken(Rs, pl, skip)) continue;
      const X = idx(g.sport), team = [g.home, g.away].find(t => t.abbr === pl.team); if (!X || !team) continue;
      const code = teamCode(g.sport, team), cand = (X.by.get(NK(pl.name)) || []).find(c => c.t === code); if (!cand) continue;
      let lines = []; try { lines = E.playerLegs(pl) || []; } catch (e) { lines = []; }
      let best = null;
      for (const ln of lines) {
        if (inSlip.has(pl.gid + '|' + ln.key) || !(ln.p >= 0.6 && ln.p <= 0.88)) continue;
        const thr = +ln.thr, rows = [];
        for (const rr of cand.log || []) { const v = rowVal(g.sport, pl.stat, rr); if (v == null) continue; rows.push({ d: rr[0], opp: rr[1], v, hit: v >= thr }); }
        rows.sort((a, b) => (a.d < b.d ? 1 : -1));
        const oppT = team.abbr === g.home.abbr ? g.away : g.home;
        const R = { kind: 'player', sp: g.sport, code, opp: teamCode(g.sport, oppT), rows, name: pl.name, stat: pl.stat, thr, team, oppTeam: oppT, pos: cand.pos, short: 'o' + (thr - .5) + ' ' + (STATW[pl.stat] || pl.stat) };
        const f = form(R, tf); if (f.n < 5 || f.h / f.n < 0.8) continue;
        const score = (f.h / f.n) * 0.5 + (1 - Math.abs(ln.p - 0.72)) * 0.4 + (pl.stat === 'pts' ? 0.03 : 0);
        if (!best || score > best.score) best = { gid: pl.gid, key: ln.key, label: ln.label, p: ln.p, a: null, b: null, f, score, sport: g.sport, solo: true, R };
      }
      if (best) solo.push(best);
    }
    solo.sort((x, y) => y.score - x.score);
    const nm = new Set();
    for (const c of solo) { if (out.length >= (max || 6)) break; if (nm.has(c.R.name)) continue; nm.add(c.R.name); out.push(c); }
  }
  return out;
}

// ---------------- styles ----------------
if (!document.getElementById('wizCss')) {
  const st = document.createElement('style'); st.id = 'wizCss';
  st.textContent = `.wz-top{display:flex;align-items:center;justify-content:space-between;gap:10px}.wz-top>.wz-btn{flex:none}
.wz-top b{font-size:15px}.wz-top small{display:block;color:var(--mute);font-size:12.5px;font-weight:600;margin-top:2px}
.wz-sw{flex:none;width:46px;height:28px;border-radius:20px;border:0;background:var(--line);position:relative;cursor:pointer}
.wz-sw::after{content:'';position:absolute;top:3px;left:3px;width:22px;height:22px;border-radius:50%;background:#fff;transition:left .18s}
.wz-sw[aria-checked="true"]{background:var(--accent,#00d3f2)}.wz-sw[aria-checked="true"]::after{left:21px}
.wz-sum{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:12px 0 4px}
.wz-sum div{background:var(--soft,rgba(255,255,255,.05));border-radius:10px;padding:9px 10px}
.wz-sum span{display:block;font-size:11.5px;color:var(--mute);font-weight:700;text-transform:uppercase;letter-spacing:.4px}
.wz-sum b{font-size:18px}
.wz-chips{display:flex;gap:6px;overflow-x:auto;margin:10px 0 4px;scrollbar-width:none}.wz-chips::-webkit-scrollbar{display:none}
.wz-chip{flex:none;border:1px solid var(--line);background:transparent;color:var(--mute);border-radius:9px;padding:7px 11px;font-weight:700;font-size:13px;cursor:pointer}
.wz-chip.on{background:var(--accent,#00d3f2);border-color:var(--accent,#00d3f2);color:#02121a}
.wz-gh{font-size:12.5px;color:var(--mute);font-weight:800;margin:14px 0 4px;text-transform:uppercase;letter-spacing:.4px}
.wz-row{display:grid;grid-template-columns:auto 1fr auto;gap:10px;align-items:center;padding:10px 0;border-top:1px solid var(--line);cursor:pointer}
.wz-row:first-of-type{border-top:0}
.wz-n{width:22px;height:22px;border-radius:7px;background:var(--soft,rgba(255,255,255,.06));color:var(--mute);display:grid;place-items:center;font-size:12px;font-weight:800}
.wz-nm{font-weight:700;font-size:15px;line-height:1.3}.wz-nm small{display:block;font-size:12.5px;font-weight:700;margin-top:2px}
.wz-hr{text-align:right;font-size:12.5px;color:var(--mute);font-weight:700;white-space:nowrap}.wz-hr b{display:block;font-size:15px}
.wz-weak{grid-column:1/-1;border:1.5px solid #ff6b70;border-radius:12px;padding:10px 12px;margin-top:2px;background:rgba(255,107,112,.08);cursor:default}
.wz-weak p{font-size:13.5px;line-height:1.45;margin:0 0 8px}.wz-weak p b{color:#ff8a8e}
.wz-acts{display:flex;gap:8px;flex-wrap:wrap}.wz-acts button{flex:1;min-width:92px}
.wz-btn{white-space:nowrap;border:1px solid var(--line);background:transparent;color:var(--text);border-radius:10px;padding:9px 10px;font-weight:700;font-size:13.5px;cursor:pointer}
.wz-btn.pri{background:var(--accent,#00d3f2);border-color:var(--accent,#00d3f2);color:#02121a}
.wz-link{border:0;background:none;padding:6px 0;color:var(--accent,#00d3f2);font-weight:700;font-size:14px;cursor:pointer;text-align:left}
.wz-ok{display:flex;gap:9px;align-items:center;padding:11px 0 4px;font-size:14px;font-weight:700}
.wz-car{display:flex;gap:10px;overflow-x:auto;padding:4px 2px 8px;scroll-snap-type:x mandatory}
.wz-card{flex:none;width:236px;scroll-snap-align:start;border:1.5px solid var(--line);border-radius:14px;padding:12px;background:var(--soft,rgba(255,255,255,.04))}
.wz-card.wz-best{border-color:#2fd393}
.wz-card b{display:block;font-size:15px}.wz-card .ln{font-size:13px;color:var(--mute);font-weight:700;margin:2px 0 6px}
.wz-card .st{font-size:13px;line-height:1.45;margin-bottom:8px}.wz-card .st b{display:inline;font-size:13px;color:#2fd393}
.wz-tbl{width:100%;border-collapse:collapse;font-size:13.5px}.wz-tbl th{text-align:left;color:var(--mute);font-size:11.5px;text-transform:uppercase;letter-spacing:.4px;padding:7px 5px;border-bottom:1px solid var(--line)}
.wz-tbl td{padding:8px 5px;border-bottom:1px solid var(--line)}.wz-tbl .y{color:#2fd393;font-weight:800}.wz-tbl .x{color:#ff6b70;font-weight:800}
.wz-li{font-size:14px;line-height:1.5;margin:6px 0;padding-left:14px;position:relative}.wz-li::before{content:'•';position:absolute;left:2px;color:var(--mute)}
.wz-chg{display:grid;grid-template-columns:1fr 1fr;gap:8px}.wz-chg div{border-radius:10px;padding:10px;background:var(--soft,rgba(255,255,255,.05))}
.wz-chg span{display:block;font-size:12px;color:var(--mute);font-weight:700}.wz-chg b{font-size:16px}
.wz-tabs{display:flex;background:var(--soft,rgba(255,255,255,.05));border-radius:10px;padding:3px;margin:8px 0}
.wz-tabs button{flex:1;border:0;background:none;color:var(--mute);padding:9px;border-radius:8px;font-weight:700;cursor:pointer}.wz-tabs button.on{background:var(--card,#1c2430);color:var(--text)}`;
  document.head.appendChild(st);
}

// ---------------- the panel in the Parlay builder ----------------
let LAST = null;   // {slip, Rs}
function picksOn() { return !(SB.paywall && typeof SB.paywall.can === 'function' && !SB.paywall.can('picks')); }
function chips(cls) { return `<div class="wz-chips ${cls || ''}" role="tablist" aria-label="Hit-rate window">${TFS.map(([k, l]) => `<button type="button" class="wz-chip ${ST.tf === k ? 'on' : ''}" data-wztf="${k}" aria-pressed="${ST.tf === k}">${l}</button>`).join('')}</div>`; }
function legLine(R, L) {
  const lab = SB.legLabel(L);
  if (!R) return { lab, sub: '<small style="color:var(--mute)">No game logs for this kind of leg</small>', hr: '' };
  if (R.missing) return { lab, sub: '<small style="color:var(--mute)">Not found in this season\'s box scores</small>', hr: '' };
  const f = form(R, ST.tf), gr = gradeOf(R);
  return { lab, sub: `<small style="color:${gcol(gr)}">${gr ? esc(gr.letter) + ' matchup' : R.kind === 'team' ? 'Team result' : 'Matchup n/a'}</small>`,
    hr: f.n ? `<b style="color:${f.h / f.n >= .7 ? '#2fd393' : f.h / f.n >= .55 ? 'var(--text)' : '#ff6b70'}">${pct(f.h / f.n)}</b>${f.h}/${f.n} games` : '<b>—</b>no games' };
}
function draw(slot) {
  const slip = (SB.slip || []).slice();
  if (!slip.length) { slot.innerHTML = ''; return; }
  if (!need(() => { if (document.body.contains(slot)) draw(slot); })) {
    slot.innerHTML = `<div class="sec">🧙 Parlay Wizard</div><div class="panel"><div class="note">Loading this season's game logs…</div></div>`; return;
  }
  if (SST === 'none') { slot.innerHTML = `<div class="sec">🧙 Parlay Wizard</div><div class="panel"><div class="note">Game logs are not available right now.</div></div>`; return; }
  const Rs = slip.map(resolve), G = groups(Rs);
  LAST = { slip, Rs };
  const W = Rs.map((R, i) => (ST.on ? weakOf(Rs, i, G, ST.tf) : null));
  const nWeak = W.filter(w => w && w.flagged).length;
  const hist = history(Rs, ST.tf), model = SB.parlayProb(slip).p;
  // legs grouped by game, then team
  const byG = new Map(); slip.forEach((L, i) => { if (!byG.has(L.gid)) byG.set(L.gid, []); byG.get(L.gid).push(i); });
  let rowsHTML = '';
  for (const [gid, idxs] of byG) {
    const g = SB.gameById(gid);
    rowsHTML += `<div class="wz-gh">${g ? esc(g.away.abbr + ' @ ' + g.home.abbr + ' · ' + SB.when(g)) : ''}</div>`;
    for (const i of idxs) {
      const L = slip[i], R = Rs[i], x = legLine(R, L), w = W[i];
      rowsHTML += `<div class="wz-row" data-wzan="${i}" role="button" tabindex="0" aria-label="${esc('Analysis: ' + x.lab)}"><span class="wz-n">${i + 1}</span><div class="wz-nm">${esc(x.lab)}${x.sub}</div><div class="wz-hr">${x.hr}</div>
        ${w && w.flagged ? `<div class="wz-weak" data-stop="1"><p>⚠️ <b>Weak leg:</b> ${esc(w.why[0] ? w.why[0].t : 'flagged')}${w.why.length > 1 ? ` · ${esc(w.why.slice(1).map(z => z.k.toLowerCase()).join(', '))} too` : ''}.</p>
          <div class="wz-acts"><button type="button" class="wz-btn" data-wzan="${i}">View analysis</button><button type="button" class="wz-btn" data-wzrm="${i}">Remove leg</button>${picksOn() ? `<button type="button" class="wz-btn pri" data-wzrep="${i}">Replace</button>` : ''}</div></div>` : ''}</div>`;
    }
  }
  const sig = slip.map(L => L.gid + '|' + L.key).join(',') + '|' + ST.tf;
  if (ST.genFor !== sig) { ST.gen = null; ST.genFor = sig; }
  let genHTML;
  if (!picksOn()) genHTML = `<div class="note" style="margin-top:6px">Correlated leg suggestions are part of Betting + Fantasy. <button type="button" class="ui-link" data-gotab="plans">See plans ›</button></div>`;
  else if (!ST.gen) genHTML = `<div class="wz-top" style="margin-top:12px"><div><b>🔗 Find correlated legs</b><small>Players whose line kept hitting when your legs hit</small></div><button type="button" class="wz-btn pri" data-wzgen="1">Generate</button></div>`;
  else if (!ST.gen.length) genHTML = `<div class="wz-ok" style="color:var(--mute)">🔗 No correlated legs found for this window. Try a longer window or another leg.</div>`;
  else { const nl = ST.gen.filter(c => !c.solo).length; genHTML = `<div class="wz-ok">🔗 ${nl ? `${nl} correlated leg${nl === 1 ? '' : 's'} found` : 'No linked legs left for these teams'}${ST.gen.length > nl ? ` · ${ST.gen.length - nl} strong on ${ST.gen.length - nl === 1 ? 'its' : 'their'} own` : ''}</div><div class="wz-car">${ST.gen.map((c, j) => candCard(c, j, 'add')).join('')}</div>`; }
  slot.innerHTML = `<div class="sec">🧙 Parlay Wizard <span style="text-transform:none;font-weight:600;letter-spacing:0">· checks every leg against past games</span></div>
   <div class="panel" id="wzPanel">
    <div class="wz-top"><div><b>Weak leg detection</b><small>Flags legs that tend to miss when your other legs hit</small></div><button type="button" class="wz-sw" role="switch" aria-checked="${ST.on}" aria-label="Weak leg detection" data-wzon="1"></button></div>
    <div class="wz-sum"><div><span>History odds</span><b class="mono">${hist ? (hist.single ? `${pct(hist.p)}` : `~${pct(hist.p)}`) : '—'}</b><span style="text-transform:none;letter-spacing:0;font-weight:600">${hist ? (hist.single ? `${hist.h}/${hist.n} games all hit` : 'separate teams multiplied') : 'not enough shared games'}</span></div>
      <div><span>Model chance</span><b class="mono">${pct(model, 1)}</b><span style="text-transform:none;letter-spacing:0;font-weight:600">fair ${esc(SB.fmtOdds(Math.max(model, 1e-4)))}</span></div></div>
    ${chips()}
    ${rowsHTML}
    ${ST.on ? (nWeak ? `<div class="wz-ok" style="color:#ff8a8e">⚠️ ${nWeak} weak leg${nWeak === 1 ? '' : 's'} flagged</div>` : `<div class="wz-ok">✅ No weak legs flagged</div>`) : ''}
    ${genHTML}
    <div class="note">History odds and hit rates come from this season's box scores (NBA and NHL: each player's last 15 games). Legs on the same team are read game by game together; legs on different teams are multiplied. Model chance is the builder's simulation.</div>
   </div>`;
}
function candCard(c, j, mode, i) {
  const gr = gradeOf(c.R);
  return `<div class="wz-card ${j === 0 ? 'wz-best' : ''}"><b>${esc(c.R.name)}</b><div class="ln">${esc(c.R.short)} · <span class="mono">${esc(SB.fmtOdds(c.p))}</span> fair</div>
    <div class="st">${c.solo ? `<span style="color:var(--mute)">Not linked to your legs</span> · strong alone: <b>${c.f.h}/${c.f.n}</b>` : `<b>${c.a}/${c.b}</b> when your other legs hit · form ${c.f.h}/${c.f.n}`}${gr ? ` · <span style="color:${gcol(gr)}">${esc(gr.letter)} matchup</span>` : ''}</div>
    <div class="wz-acts"><button type="button" class="wz-btn" data-wzcan="${mode}|${j}${i != null ? '|' + i : ''}">View analysis</button><button type="button" class="wz-btn pri" data-wzuse="${mode}|${j}${i != null ? '|' + i : ''}">${mode === 'add' ? '+ Add' : 'Replace'}</button></div></div>`;
}

// ---------------- leg analysis sheet ----------------
let AN = null;   // {i} a slip leg, or {cand} a suggested leg
function openAnalysis(o) {
  AN = o; const slip = (SB.slip || []).slice(), Rs = slip.map(resolve), G = groups(Rs);
  const isC = !!o.cand, R = isC ? o.cand.R : Rs[o.i], L = isC ? o.cand : slip[o.i];
  const g = SB.gameById(L.gid), p = isC ? o.cand.p : SB.p1(g, L.key), lab = isC ? o.cand.label : SB.legLabel(L);
  const w = !isC && R ? weakOf(Rs, o.i, G, ST.tf) : null, f = form(R, ST.tf), gr = gradeOf(R);
  let h = `<button type="button" class="wz-link" data-wzback="1">‹ Back to parlay</button>
    <div class="panel" style="margin-top:8px;border-color:${w && w.flagged ? '#ff6b70' : 'var(--line)'}"><div class="wz-row" style="cursor:default;border:0;padding:0"><span class="wz-n">${isC ? '+' : o.i + 1}</span><div class="wz-nm">${esc(lab)}<small style="color:${gcol(gr)}">${gr ? esc(gr.letter) + ' matchup' : R && R.kind === 'team' ? 'Team result' : 'Matchup n/a'}${g ? ' · ' + esc(g.away.abbr + ' @ ' + g.home.abbr) : ''}</small></div><div class="wz-hr"><b class="mono">${esc(SB.fmtOdds(p))}</b>${f.n ? `${f.h}/${f.n} games ${pct(f.h / f.n)}` : 'fair price'}</div></div></div>`;
  // why
  const lines = [];
  if (!R || R.missing) lines.push('<div class="wz-li">No box scores found for this leg, so only the model price is shown.</div>');
  else {
    let c = isC ? (o.cand.solo ? null : { a: o.cand.a, b: o.cand.b }) : (() => { const mem = [...G.values()].find(m => m.includes(o.i)) || [o.i]; return mem.length > 1 ? condOf(Rs, o.i, mem, ST.tf) : null; })();
    lines.push(`<div class="wz-li"><b>Correlation:</b> ${c && c.b ? `hit ${c.a} of ${c.b} in the games where your other legs hit` : 'no other legs on this team to read it with, so it counts on its own'}</div>`);
    lines.push(`<div class="wz-li"><b>Form:</b> hit in ${f.h} of ${f.n} games in your selected window</div>`);
    const hh = form(R, 'H2H'); lines.push(`<div class="wz-li"><b>Head to head:</b> ${hh.n ? `${hh.h} of ${hh.n} vs ${esc(R.oppTeam ? R.oppTeam.abbr : 'this opponent')} this season` : 'no games vs this opponent in the logs'}</div>`);
    if (R.kind === 'player') lines.push(`<div class="wz-li"><b>Matchup:</b> ${gr ? `${esc(gr.letter)}${gr.why ? ' · ' + esc(gr.why) : ''}` : 'not graded'}</div>`);
    lines.push(`<div class="wz-li"><b>Price:</b> fair ${esc(SB.fmtOdds(p))} (${pct(p)} model chance). Bet it only if your book pays more.</div>`);
  }
  h += `<div class="sec">${w && w.flagged ? 'Why it\'s flagged' : 'The read'}</div><div class="panel">${lines.join('')}</div>`;
  // remove / add effect
  if (!isC) {
    const rest = slip.filter((_, j) => j !== o.i), m0 = SB.parlayProb(slip).p, m1 = rest.length ? SB.parlayProb(rest).p : 1;
    const h0 = history(Rs, ST.tf), h1 = history(Rs, ST.tf, o.i);
    h += `<div class="sec">If you remove this leg</div><div class="panel"><div class="wz-chg"><div><span>Parlay chance (model)</span><b class="mono">${pct(m0)} → ${pct(m1)}</b></div><div><span>Parlay odds</span><b class="mono">${esc(SB.fmtOdds(Math.max(m0, 1e-4)))} → ${esc(SB.fmtOdds(Math.max(m1, 1e-4)))}</b></div>
      ${h0 || h1 ? `<div style="grid-column:1/-1"><span>History odds</span><b class="mono">${h0 ? pct(h0.p) : '—'} → ${h1 ? pct(h1.p) : '—'}</b></div>` : ''}</div>
      <div class="wz-acts" style="margin-top:10px"><button type="button" class="wz-btn" data-wzrm="${o.i}">Remove leg</button></div></div>`;
    if (picksOn()) {
      const lf = form(R, ST.tf), lr = w && w.c && w.c.b ? w.c.a / w.c.b : (lf.n ? lf.h / lf.n : 0);
      const C = candidates(slip, Rs, ST.tf, o.i, 3).filter(c => !(w && w.flagged) || (c.solo ? c.f.h / Math.max(1, c.f.n) : c.a / c.b) > lr);
      AN.reps = C;
      h += `<div class="sec">Replace it with</div>${C.length ? `<div class="wz-car">${C.map((c, j) => candCard(c, j, 'rep', o.i)).join('')}</div>` : `<div class="panel"><div class="note" style="margin:0">No better-fitting leg in these games for this window. The ⇄ swap in the leg list offers any leg at a similar chance.</div></div>`}`;
    }
  } else {
    const m0 = SB.parlayProb(slip).p, m1 = SB.parlayProb([...slip, { gid: o.cand.gid, key: o.cand.key }]).p;
    h += `<div class="sec">If you add this leg</div><div class="panel"><div class="wz-chg"><div><span>Parlay chance (model)</span><b class="mono">${pct(m0)} → ${pct(m1)}</b></div><div><span>Parlay odds</span><b class="mono">${esc(SB.fmtOdds(Math.max(m0, 1e-4)))} → ${esc(SB.fmtOdds(Math.max(m1, 1e-4)))}</b></div></div>
      <div class="wz-acts" style="margin-top:10px"><button type="button" class="wz-btn pri" data-wzadd="1">+ Add to parlay</button></div></div>`;
  }
  // research
  h += `<div class="sec">Leg research</div><div class="panel">${chips()}<div class="wz-tabs"><button type="button" data-wzrt="logs" class="${ST.resTab === 'logs' ? 'on' : ''}">Game logs</button><button type="button" data-wzrt="corr" class="${ST.resTab === 'corr' ? 'on' : ''}">Correlation</button></div><div id="wzRes">${research(R, isC ? null : o.i, Rs, G, isC ? o.cand : null)}</div></div>`;
  SB.openSheet(h, { label: 'Leg analysis' });
  const body = document.getElementById('sheetBody'); if (body) body.onclick = sheetClick;
}
function research(R, i, Rs, G, cand) {
  if (!R || R.missing || !R.rows) return '<div class="note" style="margin:0">No game logs for this leg.</div>';
  if (ST.resTab === 'logs') {
    const w = win(R, ST.tf); if (!w.length) return '<div class="note" style="margin:0">No games in this window.</div>';
    return `<table class="wz-tbl"><thead><tr><th>Date</th><th>Opp</th>${R.sp === 'nba' && R.kind === 'player' ? '<th>Min</th>' : ''}<th>${R.kind === 'player' ? esc(STATW[R.stat] || R.stat) : 'Score'}</th><th></th></tr></thead><tbody>
      ${w.map(x => `<tr><td>${esc(x.d.slice(5))}</td><td>${esc(x.opp)}</td>${R.sp === 'nba' && R.kind === 'player' ? `<td class="mono">${x.min}</td>` : ''}<td class="mono">${esc(String(x.v))}</td><td class="${x.hit ? 'y' : 'x'}">${x.hit ? '✓' : '✗'}</td></tr>`).join('')}</tbody></table>`;
  }
  // correlation: this leg next to every other leg on the same team, game by game
  const slip = LAST ? LAST.slip : (SB.slip || []);
  const mates = Rs.map((X, j) => ({ X, j })).filter(o => o.X && !o.X.missing && o.X.rows && o.j !== i && o.X.sp === R.sp && o.X.code === R.code);
  if (!mates.length) return '<div class="note" style="margin:0">No other legs on this team, so there are no shared games to compare. Add a teammate or his team\'s result to see how they move together.</div>';
  let out = '';
  for (const { X, j } of mates) {
    const { ds, maps } = commonDates([R, X], ST.tf);
    const both = ds.filter(d => maps[0].get(d).hit && maps[1].get(d).hit).length, whenB = ds.filter(d => maps[1].get(d).hit), aB = whenB.filter(d => maps[0].get(d).hit).length;
    const nums = ds.map(d => [+maps[0].get(d).v, +maps[1].get(d).v]).filter(z => isFinite(z[0]) && isFinite(z[1]));
    const r = pear(nums);
    out += `<div class="wz-gh" style="margin-top:6px">With ${esc(SB.legLabel(slip[j]))}</div>
      <div class="wz-chg" style="margin-bottom:8px"><div><span>Both hit</span><b class="mono">${both}/${ds.length}</b></div><div><span>This leg when that one hits</span><b class="mono">${aB}/${whenB.length}</b></div>
      ${r != null ? `<div style="grid-column:1/-1"><span>Raw correlation of the stats (r)</span><b class="mono">${r.toFixed(2)}</b> <span style="display:inline">${r >= .3 ? 'they rise together' : r <= -.3 ? 'one up, the other down' : 'little link'}</span></div>` : ''}</div>
      <table class="wz-tbl"><thead><tr><th>Date</th><th>Opp</th><th>Stat 1</th><th>Stat 2</th></tr></thead><tbody>${ds.map(d => { const a = maps[0].get(d), b = maps[1].get(d); return `<tr><td>${esc(d.slice(5))}</td><td>${esc(a.opp)}</td><td class="${a.hit ? 'y' : 'x'} mono">${esc(String(a.v))}</td><td class="${b.hit ? 'y' : 'x'} mono">${esc(String(b.v))}</td></tr>`; }).join('')}</tbody></table>
      <div class="note">Stat 1: ${esc(cand ? cand.label : SB.legLabel(slip[i]))} · Stat 2: ${esc(SB.legLabel(slip[j]))}. Green = the leg hit.</div>`;
  }
  return out;
}
function pear(z) { if (z.length < 4) return null; const n = z.length, mx = z.reduce((s, q) => s + q[0], 0) / n, my = z.reduce((s, q) => s + q[1], 0) / n;
  let a = 0, b = 0, c = 0; for (const [x, y] of z) { a += (x - mx) * (y - my); b += (x - mx) ** 2; c += (y - my) ** 2; } return b > 0 && c > 0 ? a / Math.sqrt(b * c) : null; }

// ---------------- actions ----------------
function reopen() { try { SB.openSlip(); } catch (e) { console.error(e); } }
function removeAt(i) { const L = (SB.slip || [])[+i]; if (!L) return; SB.toggleLeg(L.gid, L.key); if ((SB.slip || []).length) reopen(); else SB.closeSheet(); }
function addLeg(c, replaceI) {
  if (!c) return;
  const slip = SB.slip || [];
  if (replaceI != null && slip[+replaceI]) { const L = slip[+replaceI]; SB.toggleLeg(L.gid, L.key); }
  if (!SB.inSlip(c.gid, c.key)) SB.toggleLeg(c.gid, c.key);
  SB.toast(`${replaceI != null ? 'Swapped in' : 'Added'} ${esc(c.label)}`);
  ST.gen = null; reopen();
}
function common(t) {   // clicks shared by the slip panel and the analysis sheet; true when handled
  const tf = t.closest('[data-wztf]'); if (tf) { ST.tf = tf.dataset.wztf; SB.store.set('wiz.tf', ST.tf); return 'tf'; }
  return false;
}
function slipClick(e) {
  const t = e.target; if (!t.closest('#wzSlot')) return;
  if (common(t)) { draw(document.getElementById('wzSlot')); return; }
  const on = t.closest('[data-wzon]'); if (on) { ST.on = !ST.on; SB.store.set('wiz.on', ST.on); draw(document.getElementById('wzSlot')); return; }
  const rm = t.closest('[data-wzrm]'); if (rm) { e.stopPropagation(); removeAt(rm.dataset.wzrm); return; }
  const rep = t.closest('[data-wzrep]'); if (rep) { e.stopPropagation(); openAnalysis({ i: +rep.dataset.wzrep }); return; }
  const gen = t.closest('[data-wzgen]'); if (gen && LAST) { ST.gen = candidates(LAST.slip, LAST.Rs, ST.tf, null, 6); draw(document.getElementById('wzSlot')); return; }
  const use = t.closest('[data-wzuse]'); if (use) { const [m, j] = use.dataset.wzuse.split('|'); if (m === 'add') addLeg((ST.gen || [])[+j]); return; }
  const can = t.closest('[data-wzcan]'); if (can) { const [m, j] = can.dataset.wzcan.split('|'); if (m === 'add' && ST.gen && ST.gen[+j]) openAnalysis({ cand: ST.gen[+j] }); return; }
  if (t.closest('[data-stop]') && !t.closest('button')) return;
  const an = t.closest('[data-wzan]'); if (an) { openAnalysis({ i: +an.dataset.wzan }); }
}
function sheetClick(e) {
  const t = e.target; if (!AN || !document.getElementById('wzRes')) return;
  if (common(t)) { openAnalysis(AN); return; }
  if (t.closest('[data-wzback]')) { reopen(); return; }
  const rt = t.closest('[data-wzrt]'); if (rt) { ST.resTab = rt.dataset.wzrt; openAnalysis(AN); return; }
  const rm = t.closest('[data-wzrm]'); if (rm) { removeAt(rm.dataset.wzrm); return; }
  if (t.closest('[data-wzadd]') && AN.cand) { addLeg(AN.cand); return; }
  const use = t.closest('[data-wzuse]'); if (use) { const [m, j, i] = use.dataset.wzuse.split('|'); if (m === 'rep' && AN.reps) addLeg(AN.reps[+j], +i); return; }
  const can = t.closest('[data-wzcan]'); if (can) { const [m, j] = can.dataset.wzcan.split('|'); if (m === 'rep' && AN.reps && AN.reps[+j]) openAnalysis({ cand: AN.reps[+j] }); }
}
document.addEventListener('click', slipClick);
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.closest && e.target.closest('#wzSlot .wz-row') && e.target.classList.contains('wz-row')) { e.preventDefault(); openAnalysis({ i: +e.target.dataset.wzan }); } });

// mount under the builder's Legs panel each time the slip sheet draws
SB.on('slipsheet', o => {
  const el = o && o.el; if (!el) return;
  const legPanel = (el.querySelector('.leg') || {}).closest ? el.querySelector('.leg').closest('.panel') : null;
  let slot = el.querySelector('#wzSlot');
  if (!slot) { slot = document.createElement('div'); slot.id = 'wzSlot'; if (legPanel && legPanel.parentNode) legPanel.parentNode.insertBefore(slot, legPanel.nextSibling); else el.appendChild(slot); }
  AN = null; draw(slot);
});
SB.on('data', () => { RC.clear(); });

// ================= HIT CHECK: the Wizard inside Slip Check (owner, 2026-12-30) =================
// For every leg on a slip read from a screenshot (or typed in), show how many times that player hit the exact amount on the
// slip, over or under, in the chosen window (H2H · L5 · L10 · L15 · Season), with the game log one tap away. Works for legs
// the board can't price too (points + rebounds + assists, Polymarket "No ... 40+"), because it reads the box scores by name.
// API: SB.hitCheck.mount(el, rows) with rows = [{src: slip leg {pick, sel, market, side, line, sport, event}, g, key, label}].
const HC = { open: new Set(), sig: '' };
const COMBOS = [
  [/points?\s*\+\s*rebounds?\s*\+\s*assists?|pts\s*\+\s*reb\s*\+\s*ast|\bp\s*\+\s*r\s*\+\s*a\b|\bpra\b/, ['pts', 'reb', 'ast'], 'pts + reb + ast'],
  [/points?\s*\+\s*rebounds?|pts\s*\+\s*reb|\bp\s*\+\s*r\b/, ['pts', 'reb'], 'pts + reb'],
  [/points?\s*\+\s*assists?|pts\s*\+\s*ast|\bp\s*\+\s*a\b/, ['pts', 'ast'], 'pts + ast'],
  [/rebounds?\s*\+\s*assists?|reb\s*\+\s*ast|\br\s*\+\s*a\b/, ['reb', 'ast'], 'reb + ast'],
  [/shots? on goal|\bsog\b/, ['sog'], 'shots on goal'], [/shots? on target|\bsot\b/, ['sot'], 'shots on target'],
  [/passing yards|pass yds/, ['pyd'], 'passing yards'], [/rushing yards|rush yds/, ['ryd'], 'rushing yards'],
  [/receiving yards|rec yds/, ['recyd'], 'receiving yards'], [/receptions/, ['rec'], 'receptions'],
  [/\brebounds?\b|\breb\b/, ['reb'], 'rebounds'], [/\bassists?\b|\bast\b/, ['ast'], 'assists'], [/\bpoints?\b|\bpts\b/, ['pts'], 'points'],
  [/\bgoals?\b/, ['g'], 'goals'], [/\bshots?\b/, ['sh'], 'shots']];
const MK_STAT = { player_points: 'pts', player_rebounds: 'reb', player_assists: 'ast', passing_yards: 'pyd', rushing_yards: 'ryd', receiving_yards: 'recyd', receptions: 'rec' };
const HAS = { nba: ['pts', 'reb', 'ast'], nhl: ['g', 'a', 'sog', 'hpts'], nfl: ['pyd', 'ryd', 'rec', 'recyd'], ncaaf: ['pyd', 'ryd', 'rec', 'recyd'], soccer: ['g', 'sot', 'sh'] };
const MK_COMBO = { player_pra: [['pts', 'reb', 'ast'], 'pts + reb + ast'], player_pr: [['pts', 'reb'], 'pts + reb'], player_pa: [['pts', 'ast'], 'pts + ast'], player_ra: [['reb', 'ast'], 'reb + ast'] };
function statsOf(src) {
  if (MK_COMBO[src.market]) return { st: MK_COMBO[src.market][0], w: MK_COMBO[src.market][1] };
  const t = String([src.sel, src.pick].join(' ')).toLowerCase();
  if (/points?\s*\+\s*reb|pts\s*\+\s*reb|\bpra\b/.test(t)) return { st: ['pts', 'reb', 'ast'], w: 'pts + reb + ast' };   // owner: "points + rebounds" (cut off) = PRA
  for (const [re, st, w] of COMBOS.slice(0, 4)) if (re.test(t)) return { st, w };   // a combo named anywhere wins
  if (MK_STAT[src.market]) { const s = MK_STAT[src.market]; return { st: [s], w: STATW[s] || s }; }
  for (const [re, st, w] of COMBOS.slice(4)) if (re.test(t)) return { st, w };
  return null;
}
function cleanName(s) {
  return String(s || '').replace(/^\s*(yes|no)\b[:\s-]*/i, '').split(/\s\d|\s(?:over|under|o|u)\s*\d|:|\(|\s-\s/i)[0]
    .replace(/\b(points?|rebounds?|assists?|pts|reb|ast|pra|shots?.*|goals?|yards?.*|receptions?)\b.*$/i, '').trim();
}
function findSeasonPlayer(name, sports) {
  const nk = NK(name), toks = nk.split('-').filter(Boolean); if (!toks.length) return null;
  const last = toks[toks.length - 1] === 'jr' || toks[toks.length - 1] === 'sr' ? toks[toks.length - 2] : toks[toks.length - 1];
  for (const sp of sports) {
    const X = idx(sp); if (!X) continue;
    let c = X.by.get(nk) || X.by.get(nk.replace(/-(jr|sr|ii|iii|iv)$/, ''));
    if (c && c.length) return { sp, p: c[0] };
    const hits = (X.S.players || []).filter(p => { const k = NK(p.n).replace(/-(jr|sr|ii|iii|iv)$/, '').split('-'); return k[k.length - 1] === last && k[0][0] === toks[0][0]; });
    if (hits.length === 1) return { sp, p: hits[0] };
  }
  return null;
}
function oppFromEvent(sp, ev, myCode) {   // the other team named in the event text, as a season.json code
  const X = idx(sp); if (!X || !ev) return null;
  const T = X.S.teams && !Array.isArray(X.S.teams) ? X.S.teams : {}, txt = ' ' + String(ev).toLowerCase().replace(/[^a-z0-9 ]/g, ' ') + ' ';
  for (const [code, full] of Object.entries(T)) {
    if (code === myCode) continue;
    const lastw = String(full).toLowerCase().split(' ').pop();
    if ((lastw.length > 3 && txt.includes(' ' + lastw + ' ')) || txt.includes(' ' + code.toLowerCase() + ' ')) return code;
  }
  return null;
}
function hcResolve(x) {   // one Slip Check row -> {name, short, sp, code, opp, rows} | {missing, why} | null
  const src = x.src || {}, g = x.g && x.g.id && SB.gameById(x.g.id) ? x.g : null;
  const team = /^(moneyline|spread|total|draw|double_chance|btts|correct_score)$/.test(src.market);
  if (team) {
    if (g && x.key && /^SC:(ml|sp|tot|btts|dc):/.test(x.key)) { const R = resolve({ gid: g.id, key: x.key }); return R && !R.missing ? Object.assign({}, R, { short: R.short }) : null; }
    return { missing: true, why: 'Team bets need the game in our feed to read past results' };
  }
  const S0 = statsOf(src);
  if (g && x.key && /^[PUL]:/.test(x.key) && !(S0 && S0.st.length > 1)) { const R = resolve({ gid: g.id, key: x.key }); if (R && !R.missing) return R; }
  const S = statsOf(src); if (!S) return { missing: true, why: 'Can\'t tell which stat this leg is' };
  const name = cleanName(src.pick || src.sel); if (!name) return { missing: true, why: 'No player name on this leg' };
  const pref = [src.sport, g && g.sport].filter(s => s && HAS[s]);
  const sports = [...new Set([...pref, ...Object.keys(HAS)])].filter(sp => S.st.every(s => HAS[sp].includes(s)));
  const f = findSeasonPlayer(name, sports); if (!f) return { missing: true, why: `${name} isn't in this season's box scores` };
  const sel = String(src.sel || src.pick || ''), plus = /(\d+(?:\.\d+)?)\s*\+/.exec(sel) || /(\d+(?:\.\d+)?)\s*\+/.exec(String(src.pick || ''));
  const under = /^\s*no\b/i.test(sel) || (!/^\s*yes\b/i.test(sel) && /^under$/i.test(src.side || ''));
  let test, short, line;
  if (plus) { line = +plus[1]; test = under ? v => v < line : v => v >= line; short = under ? `under ${line} ${S.w}` : `${line}+ ${S.w}`; }
  else { line = parseFloat(src.line); if (!isFinite(line)) return { missing: true, why: 'Add the line to see the hit history' };
    if (!under && !/^over$/i.test(src.side || '') && !/\bover\b|\bo\s*\d/i.test(sel)) return { missing: true, why: 'Pick over or under to see the hit history' };
    test = under ? v => v < line : v => v > line; short = `${under ? 'under' : 'over'} ${line} ${S.w}`; }
  const rows = [];
  for (const rr of f.p.log || []) {
    let v = 0, ok = true;
    for (const s of S.st) { const q = rowVal(f.sp, s, rr); if (q == null) { ok = false; break; } v += q; }
    if (ok) rows.push({ d: rr[0], opp: rr[1], v, hit: test(v), min: f.sp === 'nba' ? rr[3] : null });
  }
  rows.sort((a, b) => (a.d < b.d ? 1 : -1));
  let opp = null;
  if (g) { const tm = [g.home, g.away].find(t => teamCode(f.sp, t) === f.p.t); const ot = tm ? (tm === g.home ? g.away : g.home) : null; opp = ot ? teamCode(f.sp, ot) : null; }
  if (!opp) opp = oppFromEvent(f.sp, src.event, f.p.t);
  return { kind: 'player', sp: f.sp, name: f.p.n, code: f.p.t, opp, rows, short, stat: S.st.join('+'), under, ln: plus ? line - 0.5 : line };
}

// ---------- consistency ranking + game breakdown (owner, 2026-12-30) ----------
// "most consistent hit": every leg ranked by how often it cleared the line AND by how far it usually clears it (average cushion
// over the line, in standard deviations), plus the slip built only from the legs that almost always hit.
// "analyze the games": per game on the slip, both teams' form, scoring, home/away split, head to head and injuries. Soccer gets
// a league-by-league goals model: each side's home/away attack and defence against its own league's averages (Poisson), and how
// often the total went over each line at home / away, in the league and head to head.
function lnOf(R) {
  if (R.ln != null) return R.ln;
  if (R.kind === 'player' && R.thr != null) return R.under ? R.thr : R.thr - 0.5;
  return null;
}
function consist(R, tf) {
  const w = win(R, tf), f = form(R, tf); if (!f.n) return null;
  const ln = lnOf(R), vals = R.kind === 'player' ? w.map(z => +z.v).filter(isFinite) : [];
  let avg = null, cush = null, z = 0;
  if (vals.length && ln != null) {
    avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    const sd = Math.sqrt(vals.reduce((a, b) => a + (b - avg) ** 2, 0) / vals.length) || 1;
    cush = R.under ? ln - avg : avg - ln; z = cush / sd;
  }
  const lap = (f.h + 1) / (f.n + 2);
  return { f, avg, cush, z, score: lap + 0.08 * Math.max(-2, Math.min(3, z)) + (f.n >= 8 ? 0.02 : 0) };
}
const fmt1 = x => (Math.round(x * 10) / 10).toFixed(1);
function poisCdf(k, l) { let s = 0, t = Math.exp(-l); for (let i = 0; i <= k; i++) { s += t; t *= l / (i + 1); } return s; }
function pOver(line, lam) { return 1 - poisCdf(Math.floor(line), lam); }   // total goals > line (x.5 lines)
function soccerComp(abbr) {   // league of a soccer team, from the games feed
  for (const g of (SB.DATA.games || [])) if (g.sport === 'soccer' && (g.home.abbr === abbr || g.away.abbr === abbr) && g.comp) return g.comp;
  return null;
}
function leagueTeams(comp) { const s = new Set(); for (const g of (SB.DATA.games || [])) if (g.sport === 'soccer' && g.comp === comp) { s.add(g.home.abbr); s.add(g.away.abbr); } return s; }
function resOf(sp, code) { const X = idx(sp); return X && code ? ((X.S.results || {})[code] || []).slice().sort((a, b) => (a[0] < b[0] ? 1 : -1)) : []; }
function findGameFor(sp, a, b) {   // an upcoming game in the feed between these two season codes
  for (const g of (SB.DATA.games || [])) {
    if (g.sport !== sp || (g.status && g.status !== 'scheduled' && g.status !== 'inprogress' && g.status !== 'live')) continue;
    const h = teamCode(sp, g.home), w = teamCode(sp, g.away);
    if ((h === a && w === b) || (h === b && w === a)) return g;
  }
  return null;
}
function rec(rows) { let w = 0, l = 0, d = 0; for (const r of rows) { if (r[3] > r[4]) w++; else if (r[3] < r[4]) l++; else d++; } return { w, l, d }; }
function avgOf(rows, f) { return rows.length ? rows.reduce((s, r) => s + f(r), 0) / rows.length : null; }
function injuriesFor(sp, abbr) {
  const INJ = window.__lottos && window.__lottos.INJ; if (!INJ || !abbr) return [];
  return (INJ.injuries || []).filter(x => x.sport === sp && x.team === abbr && (x.status === 'out' || x.status === 'doubtful'));
}
function soccerModel(g, hc, ac) {   // league-relative Poisson goals for this match
  const comp = g ? g.comp : soccerComp(hc), T = comp ? leagueTeams(comp) : null;
  const codes = T ? [...T].map(a => teamCode('soccer', { abbr: a, name: a })).filter(Boolean) : [];
  let hg = 0, ag = 0, n = 0; const tot = [];
  for (const c of codes) for (const r of resOf('soccer', c)) if (r[2] === 1) { hg += r[3]; ag += r[4]; n++; tot.push(r[3] + r[4]); }
  if (n < 10) return null;
  const LH = hg / n, LA = ag / n;
  const H = resOf('soccer', hc).filter(r => r[2] === 1), A = resOf('soccer', ac).filter(r => r[2] === 0);
  if (H.length < 3 || A.length < 3) return null;
  const hAtt = avgOf(H, r => r[3]) / LH, hDef = avgOf(H, r => r[4]) / LA, aAtt = avgOf(A, r => r[3]) / LA, aDef = avgOf(A, r => r[4]) / LH;
  const shrink = (x, k) => (x * k + 1 * 4) / (k + 4);   // pull small samples toward the league average
  const lh = LH * shrink(hAtt, H.length) * shrink(aDef, A.length), la = LA * shrink(aAtt, A.length) * shrink(hDef, H.length);
  const lines = [1.5, 2.5, 3.5].map(L => ({ L, p: pOver(L, lh + la), lg: tot.filter(t => t > L).length / tot.length,
    hh: H.filter(r => r[3] + r[4] > L).length, hn: H.length, aa: A.filter(r => r[3] + r[4] > L).length, an: A.length }));
  const btts = { p: (1 - Math.exp(-lh)) * (1 - Math.exp(-la)), hh: H.filter(r => r[3] > 0 && r[4] > 0).length, aa: A.filter(r => r[3] > 0 && r[4] > 0).length };
  return { comp, LH, LA, lh, la, lines, n, H, A, btts };
}
function gameCard(G, Rs, rows) {
  const { sp, a, b } = G; let g = G.g || findGameFor(sp, a, b);
  let hc = a, ac = b, homeKnown = false;
  if (g) { hc = teamCode(sp, g.home) || a; ac = teamCode(sp, g.away) || b; homeKnown = true; }
  const nm = c => { const X = idx(sp), T = X && X.S.teams && !Array.isArray(X.S.teams) ? X.S.teams : {}; return T[c] || (g ? (teamCode(sp, g.home) === c ? g.home.name : g.away.name) : c); };
  const N = sp === 'soccer' ? 5 : 10, RH = resOf(sp, hc), RA = resOf(sp, ac);
  const side = (c, R, isHome) => {
    const lastN = R.slice(0, N), r = rec(lastN), sp2 = homeKnown ? R.filter(x => x[2] === (isHome ? 1 : 0)).slice(0, N) : [];
    const r2 = rec(sp2), pf = avgOf(lastN, x => x[3]), pa = avgOf(lastN, x => x[4]);
    const inj = injuriesFor(sp, g ? (isHome ? g.home.abbr : g.away.abbr) : c);
    return `<div style="padding:8px 0;border-top:1px solid var(--line)"><b>${esc(nm(c))}</b>${homeKnown ? ` <span style="color:var(--mute);font-weight:600">(${isHome ? 'home' : 'away'})</span>` : ''}
      <div class="wz-li">Last ${lastN.length}: <b>${sp === 'soccer' ? `${r.w}-${r.d}-${r.l}` : `${r.w}-${r.l}${r.d ? '-' + r.d : ''}`}</b>${sp === 'soccer' ? ' <span style="color:var(--mute)">W-D-L</span>' : ''}${pf != null ? ` · scores ${fmt1(pf)}, allows ${fmt1(pa)}` : ''}</div>
      ${homeKnown && sp2.length ? `<div class="wz-li">${isHome ? 'At home' : 'On the road'} (last ${sp2.length}): <b>${sp === 'soccer' ? `${r2.w}-${r2.d}-${r2.l}` : `${r2.w}-${r2.l}${r2.d ? '-' + r2.d : ''}`}</b> · ${fmt1(avgOf(sp2, x => x[3]))} for, ${fmt1(avgOf(sp2, x => x[4]))} against</div>` : ''}
      ${inj.length ? `<div class="wz-li" style="color:#ff8a8e">🚑 ${inj.slice(0, 4).map(x => esc(x.player) + ' ' + esc(String(x.status).toUpperCase())).join(', ')}${inj.length > 4 ? ` +${inj.length - 4} more` : ''}</div>` : ''}</div>`;
  };
  const h2h = RH.filter(x => x[1] === ac);
  const totAvg = avgOf([...RH.slice(0, N), ...RA.slice(0, N)], x => x[3] + x[4]);
  let lgTot = null; { const X = idx(sp); if (X && sp !== 'soccer') { let s = 0, n = 0; for (const rr of Object.values(X.S.results || {})) for (const x of rr) if (x[2] === 1) { s += x[3] + x[4]; n++; } lgTot = n ? s / n : null; } }
  const legsHere = G.idx.map(i => ({ i, R: Rs[i], c: Rs[i] && !Rs[i].missing && Rs[i].rows ? consist(Rs[i], ST.tf) : null }));
  const unders = legsHere.filter(x => x.R && x.R.under).length, overs = legsHere.filter(x => x.R && x.R.kind === 'player' && !x.R.under).length;
  const reads = [];
  if (lgTot && totAvg) { const hi = totAvg > lgTot * 1.03, lo = totAvg < lgTot * 0.97;
    reads.push(`Their recent games average <b>${fmt1(totAvg)}</b> total points (league ${fmt1(lgTot)})${hi ? ': a high-scoring matchup' + (unders ? ', which makes your unders a bit harder' : overs ? ', good for your overs' : '') : lo ? ': a low-scoring matchup' + (overs ? ', which makes your overs a bit harder' : unders ? ', good for your unders' : '') : ''}.`); }
  if (h2h.length) reads.push(`Head to head this season: ${h2h.map(x => `${esc(nm(hc))} ${x[3] > x[4] ? 'won' : x[3] < x[4] ? 'lost' : 'drew'} ${x[3]}-${x[4]}`).join(' · ')}.`);
  let soccer = '';
  if (sp === 'soccer' && homeKnown) {
    const M = soccerModel(g, hc, ac);
    const slipTot = rows.map((x, i) => ({ x, i })).filter(o => G.idx.includes(o.i) && /^SC:tot:([OU]):/.test(o.x.key || ''))
      .map(o => { const m = /^SC:tot:([OU]):([\d.]+)/.exec(o.x.key); return { side: m[1], L: +m[2] }; });
    if (M) {
      const lines = [...M.lines]; for (const s of slipTot) if (!lines.some(z => z.L === s.L)) { const L = s.L; lines.push({ L, p: pOver(L, M.lh + M.la), lg: null, hh: M.H.filter(r => r[3] + r[4] > L).length, hn: M.H.length, aa: M.A.filter(r => r[3] + r[4] > L).length, an: M.A.length }); }
      lines.sort((x, y) => x.L - y.L);
      soccer = `<div class="wz-gh" style="margin-top:10px">⚽ Goals model · ${esc(M.comp || 'league')}</div>
        <div class="wz-li">Expected goals: <b>${esc(nm(hc))} ${fmt1(M.lh)}</b> – <b>${fmt1(M.la)} ${esc(nm(ac))}</b> (total ${fmt1(M.lh + M.la)}). Built from ${esc(nm(hc))}'s home attack and defence and ${esc(nm(ac))}'s away attack and defence, against ${esc(M.comp || 'the league')} averages (home ${fmt1(M.LH)}, away ${fmt1(M.LA)} goals a game).</div>
        <table class="wz-tbl"><thead><tr><th>Total goals</th><th>Model</th><th>${esc(g.home.abbr)} home</th><th>${esc(g.away.abbr)} away</th><th>League</th></tr></thead><tbody>
        ${lines.map(z => { const mine = slipTot.find(s => s.L === z.L), pu = 1 - z.p, lean = z.p >= 0.58 ? 'Over' : pu >= 0.58 ? 'Under' : '';
          return `<tr${mine ? ' style="background:rgba(0,211,242,.10)"' : ''}><td><b>${mine ? (mine.side === 'O' ? 'Over' : 'Under') : 'O/U'} ${z.L}</b>${mine ? ' · your leg' : ''}</td><td class="mono">O ${pct(z.p)} · U ${pct(pu)}${lean ? ` <b style="color:#2fd393">${lean}</b>` : ''}</td><td class="mono">${z.hh}/${z.hn} over</td><td class="mono">${z.aa}/${z.an} over</td><td class="mono">${z.lg != null ? pct(z.lg) + ' over' : '—'}</td></tr>`; }).join('')}
        </tbody></table>
        <div class="wz-li">Both teams score: model <b>${pct(M.btts.p)}</b> · ${esc(nm(hc))} home games ${M.btts.hh}/${M.H.length} · ${esc(nm(ac))} away games ${M.btts.aa}/${M.A.length}${(() => { const hh = RH.filter(x => x[1] === ac); return hh.length ? ` · head to head ${hh.filter(x => x[3] > 0 && x[4] > 0).length}/${hh.length}` : ''; })()}${M.btts.p >= 0.58 ? ' <b style="color:#2fd393">lean Yes</b>' : M.btts.p <= 0.42 ? ' <b style="color:#2fd393">lean No</b>' : ''}</div>
        ${slipTot.map(s => { const z = lines.find(q => q.L === s.L), p = s.side === 'O' ? z.p : 1 - z.p; return `<div class="note" style="margin:6px 0 0">Your ${s.side === 'O' ? 'over' : 'under'} ${s.L}: model <b>${pct(p)}</b>; it went ${s.side === 'O' ? 'over' : 'under'} in ${s.side === 'O' ? z.hh : z.hn - z.hh}/${z.hn} of ${esc(nm(hc))}'s home games and ${s.side === 'O' ? z.aa : z.an - z.aa}/${z.an} of ${esc(nm(ac))}'s away games.</div>`; }).join('')}`;
    } else soccer = `<div class="note">Not enough games in this league yet for the goals model.</div>`;
  }
  const legTxt = legsHere.filter(x => x.c).map(x => `${esc(x.R.name || '')} ${esc(x.R.short || '')} <b>${x.c.f.h}/${x.c.f.n}</b>`).join(' · ');
  return `<div class="pc" style="margin-top:8px"><div class="pchead"><span class="pctitle">${esc(homeKnown ? `${nm(ac)} @ ${nm(hc)}` : `${nm(a)} vs ${nm(b)}`)}</span>${g ? `<span style="color:var(--mute);font-size:12.5px;font-weight:700">${esc(g.comp || '')} · ${esc(SB.when(g))}</span>` : ''}</div>
    ${side(hc, RH, true)}${side(ac, RA, false)}
    ${reads.length ? `<div style="padding-top:6px;border-top:1px solid var(--line)">${reads.map(t => `<div class="wz-li">${t}</div>`).join('')}</div>` : ''}
    ${soccer}
    ${legTxt ? `<div class="note" style="margin:8px 0 0">Your legs here: ${legTxt}</div>` : ''}</div>`;
}
function bestHTML(rows, Rs) {
  const C = Rs.map((R, i) => (R && !R.missing && R.rows ? { i, R, c: consist(R, ST.tf) } : null)).filter(x => x && x.c && x.c.f.n >= 3);
  if (!C.length) return '';
  C.sort((x, y) => y.c.score - x.c.score);
  const top = C[0], cushTxt = x => (x.c.cush != null ? ` · avg ${fmt1(x.c.avg)} (${fmt1(Math.abs(x.c.cush))} ${x.c.cush >= 0 ? (x.R.under ? 'under' : 'over') : (x.R.under ? 'over' : 'under')} the line)` : '');
  let keep = C.filter(x => x.c.f.h / x.c.f.n >= 0.9 && x.c.f.n >= 5);
  if (keep.length < 2) keep = C.filter(x => x.c.f.h / x.c.f.n >= 0.8);
  if (keep.length < 2) keep = C.slice(0, Math.min(3, C.length));
  HC.keep = keep.map(x => rows[x.i].src);
  const kh = history(Rs.map((R, i) => (keep.some(k => k.i === i) ? R : null)), ST.tf);
  return `<div class="wz-gh" style="margin-top:12px">🏆 Most consistent hit</div>
    <div class="wz-card wz-best" style="width:auto"><b>${esc(top.R.name || '')} ${esc(top.R.short || '')}</b>
      <div class="st"><b>${top.c.f.h}/${top.c.f.n}</b> games${esc(cushTxt(top))}</div></div>
    <div class="wz-gh">Consistency ranking</div>
    ${C.map((x, r) => `<div class="wz-li" style="padding-left:0"><b>${r + 1}.</b> ${esc(x.R.name || '')} ${esc(x.R.short || '')} · <b style="color:${x.c.f.h / x.c.f.n >= 0.9 ? '#2fd393' : x.c.f.h / x.c.f.n >= 0.7 ? 'var(--text)' : '#ff6b70'}">${x.c.f.h}/${x.c.f.n}</b>${esc(cushTxt(x))}</div>`).join('')}
    <div class="wz-gh">Most consistent slip · ${keep.length} leg${keep.length === 1 ? '' : 's'}</div>
    <div class="note" style="margin:0 0 6px">${keep.map(x => esc(`${x.R.name || ''} ${x.R.short || ''}`)).join(' · ')}${kh ? `. Together they ${kh.single ? `all hit in ${kh.h} of ${kh.n} games` : `would have hit about ${pct(kh.p)} of the time`}.` : '.'}</div>
    ${keep.length < rows.length && HC.onKeep ? `<button type="button" class="wz-btn pri" data-hckeep="1" style="width:100%">Keep only these ${keep.length} legs</button>` : ''}`;
}


// ---------- 🤖 the Wizard builds its own parlays (owner, 2026-12-30) ----------
// Only "hitters": a line the model gives 88–99% AND that cleared in 90%+ of the player's last 10 and last 15 games. For every player
// in an open game it takes the HIGHEST line that still passes (more payout for the same safety), one leg per player, never two
// teammates on the same stat. Soccer adds game legs that pass the same test on both teams' results (both teams score, over/under,
// double chance). Tickets: 5 · 10 · 15 · 20 legs, and the smallest ticket whose fair payout reaches 1000x.
const AUTO = { busy: false, res: null, at: 0 };
// "Polymarket lines only" (owner, 2027-01-01: Julian Champagnie 8+ rebounds showed no price on Polymarket, so it gave the slip nothing):
// on by default, every player leg must be a line Polymarket showed a price for in our snapshot (polymarket.js pmLines); soccer keeps
// only over / under legs whose total Polymarket prices (both teams to score and double chance can't be confirmed from the snapshot).
const PMX = () => (window.__polymarket && window.__polymarket.PM && typeof window.__polymarket.pmLines === 'function' ? window.__polymarket : null);
const pmLive = q => q && q.b != null && q.a != null && q.b > 0 && q.a < 1 && q.a > q.b && q.a - q.b <= 0.12;
const cents = x => Math.round(x * 100) + '\u00a2';
const isToday = g => { const d = new Date(g.start), n = new Date(); return d.toDateString() === n.toDateString() || (d - n > 0 && d - n < 12 * 3600e3); };   // owner: today's games only
function soccerAuto(minP, maxP, minRate) {
  const out = [];
  for (const g of (SB.DATA.games || [])) {
    if (g.sport !== 'soccer' || !SB.openG(g) || !isToday(g)) continue;
    const hc = teamCode('soccer', g.home), ac = teamCode('soccer', g.away); if (!hc || !ac) continue;
    const H = resOf('soccer', hc).filter(r => r[2] === 1).slice(0, 10), A = resOf('soccer', ac).filter(r => r[2] === 0).slice(0, 10);
    if (H.length < 5 || A.length < 5) continue;
    const C = [
      ['SC:btts:Y', r => r[3] > 0 && r[4] > 0, 'Both teams score'], ['SC:tot:O:1.5', r => r[3] + r[4] > 1.5, 'Over 1.5 goals'],
      ['SC:tot:U:4.5', r => r[3] + r[4] < 4.5, 'Under 4.5 goals'], ['SC:tot:U:3.5', r => r[3] + r[4] < 3.5, 'Under 3.5 goals'],
      ['SC:dc:1X', r => r[2] === 1 ? r[3] >= r[4] : null, `${g.home.abbr} or draw`], ['SC:dc:X2', r => r[2] === 0 ? r[3] >= r[4] : null, `${g.away.abbr} or draw`]];
    let best = null;
    const X = ST.pm ? PMX() : null, pgm = X && X.pgOf ? X.pgOf(g) : null;
    if (X && !pgm) continue;  // a game Polymarket doesn't list
    for (const [key, f, lab] of C) {
      let pmq = null;
      if (X) { const m = /^SC:tot:([OU]):([\d.]+)$/.exec(key); if (!m) continue;
        const t = (pgm.pg.totals || []).find(z => Math.abs(z.line - +m[2]) < 1e-6), q = t && (m[1] === 'O' ? t.over : t.under); if (!pmLive(q)) continue; pmq = q; }
      let p; try { p = SB.p1(g, key); } catch (e) { continue; }
      if (!(p >= 0.6)) continue;
      const hs = key === 'SC:dc:X2' ? [] : H.map(f).filter(x => x != null), as = key === 'SC:dc:1X' ? [] : A.map(f).filter(x => x != null);
      const all = [...hs, ...as], rate = all.filter(Boolean).length / all.length; if (all.length < 5 || rate < 0.7 || rate > 0.9) continue;
      const ch = 0.5 * p + 0.5 * (all.filter(Boolean).length + 1) / (all.length + 2); if (ch < minP || ch > maxP) continue;
      const s = { gid: g.id, key, p, ch, rate, n: all.length, h: all.filter(Boolean).length, label: (() => { try { return SB.legLabel({ gid: g.id, key }); } catch (e) { return lab; } })() || lab,
        who: g.home.abbr + '-' + g.away.abbr, team: null, stat: key, sport: 'soccer', game: `${g.away.abbr} @ ${g.home.abbr}`, why: `${g.home.abbr} home ${hs.filter(Boolean).length}/${hs.length} · ${g.away.abbr} away ${as.filter(Boolean).length}/${as.length}`, pmq };
      s.score = ch + (1 - p) * 0.3;
      if (!best || s.score > best.score) best = s;
    }
    if (best) out.push(best);
  }
  return out;
}
function autoLegs(minP = 0.70, maxP = 0.85, minRate = 0.70, maxRate = 0.90) {   // owner: 70–85% hitters, nothing over 90%
  const per = new Map(), PMa = ST.pm ? PMX() : null;
  for (const pl of (SB.DATA.players || [])) {
    if (pl.status !== 'active') continue;
    const g = SB.gameById(pl.gid); if (!g || !SB.openG(g) || !isToday(g)) continue;
    const X = idx(g.sport); if (!X) continue;
    const team = [g.home, g.away].find(t => t.abbr === pl.team); if (!team) continue;
    const code = teamCode(g.sport, team), cs = X.by.get(NK(pl.name)) || [], cand = cs.find(c => c.t === code) || cs[0]; if (!cand) continue;
    let pmOk = null;  // Polymarket lines only: threshold -> its priced line
    if (PMa) { const L = PMa.pmLines(g, pl.name, pl.stat); if (!L || !L.lines.length) continue; pmOk = new Map(L.lines.map(z => [z.n, z])); }
    const vals = [];
    for (const rr of cand.log || []) { const v = rowVal(g.sport, pl.stat, rr); if (v != null) vals.push({ d: rr[0], v }); }
    vals.sort((a, b) => (a.d < b.d ? 1 : -1));
    const w15 = vals.slice(0, 15), w10 = vals.slice(0, 10); if (w15.length < 8) continue;
    let best = null;
    const top = Math.max(...w15.map(x => x.v)), avg = w15.reduce((s, x) => s + x.v, 0) / w15.length;
    const floorN = Math.max({ pts: 5, reb: 2, ast: 2, sog: 1, g: 1, hpts: 1, rec: 2, pyd: 100, ryd: 20, recyd: 20 }[pl.stat] || 1, Math.ceil(avg * 0.4));   // no "1+ assists" filler
    for (let n = floorN; n <= top; n++) {
      if (pmOk && !pmOk.has(n)) continue;
      const key = `P:${pl.id}:${n}`; let p; try { p = SB.p1(g, key); } catch (e) { break; }
      if (!(p >= 0.5)) break;
      const h15 = w15.filter(x => x.v >= n).length, h10 = w10.filter(x => x.v >= n).length;
      if (h15 / w15.length < minRate || h10 / w10.length < minRate || h15 / w15.length > maxRate) continue;
      const ch = 0.5 * p + 0.5 * (h15 + 1) / (w15.length + 2);   // Wizard chance: the model and his real hit rate, half each
      if (ch < minP || ch > maxP) continue;
      const sd = Math.sqrt(w15.reduce((s, x) => s + (x.v - avg) ** 2, 0) / w15.length) || 1;
      best = { gid: pl.gid, key, p, ch, n, h: h15, nn: w15.length, h10, rate: h15 / w15.length, z: (avg - (n - 0.5)) / sd, who: NK(pl.name), team: pl.team, stat: pl.stat, sport: g.sport,
        game: `${g.away.abbr} @ ${g.home.abbr}`, label: `${pl.name} ${n}+ ${STATW[pl.stat] || pl.stat}`, why: `${h15}/${w15.length} last 15 · ${h10}/${w10.length} last 10 · avg ${fmt1(avg)}`, pmq: pmOk ? pmOk.get(n).over : null };
    }
    if (best) { best.score = best.ch + 0.04 * Math.max(-1, Math.min(3, best.z)) + (1 - best.p) * 0.3; const o = per.get(best.who); if (!o || best.score > o.score) per.set(best.who, best); }
  }
  const legs = [...per.values(), ...soccerAuto(minP, maxP, minRate)];
  legs.sort((a, b) => b.score - a.score);
  return legs;
}
function ticket(pool, size, target) {   // greedy: the safest legs first, the teammate-same-stat rule, at most 3 legs from one game
  const out = [], perGame = new Map();
  let fair = 1;
  for (const L of pool) {
    if (size && out.length >= size) break;
    if (target && fair >= target) break;
    if (L.team && out.some(o => o.team === L.team && o.stat === L.stat && o.sport === L.sport)) continue;
    if ((perGame.get(L.gid) || 0) >= 3) continue;
    out.push(L); perGame.set(L.gid, (perGame.get(L.gid) || 0) + 1); fair /= L.p;
  }
  if (size && out.length < size) return null;
  { const ord = new Map(); out.forEach((L, i) => { if (!ord.has(L.gid)) ord.set(L.gid, i); }); out.sort((a, b) => String((SB.gameById(a.gid) || {}).start || '').localeCompare(String((SB.gameById(b.gid) || {}).start || '')) || ord.get(a.gid) - ord.get(b.gid)); }
  let p = out.reduce((s, L) => s * L.p, 1); try { p = SB.parlayProb(out.map(L => ({ gid: L.gid, key: L.key }))).p; } catch (e) {}
  return { legs: out, fair, p, reached: target ? fair >= target : true };
}
function runAuto() {
  const pool = autoLegs();
  const T = [5, 10, 15, 20].map(n => ticket(pool, n)).filter(Boolean);
  const big = ticket(pool, 0, 1000);
  AUTO.res = { pool, T, big, at: Date.now() };
}
function pmSwitch() {   // the "Polymarket lines only" switch and what it means right now
  const X = PMX(), at = X && X.PM.updated ? new Date(X.PM.updated) : null;
  const when = at && !isNaN(at) ? ` (snapshot ${at.toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })})` : '';
  return `<div class="wz-top" style="margin-top:6px"><div><b>Polymarket lines only</b><small>${!ST.pm ? 'Off: any line, including ones Polymarket shows no price for' : X ? `Only lines Polymarket showed a price for${esc(when)}` : 'Polymarket\'s prices didn\'t load, so legs aren\'t checked against it'}</small></div><button type="button" class="wz-sw" role="switch" aria-checked="${ST.pm}" aria-label="Polymarket lines only" data-hcpm="1"></button></div>`;
}
function autoHTML() {
  if (AUTO.busy) return `<div class="wz-ok">🤖 Scanning every player and game…</div>`;
  if (!AUTO.res) return `<div class="wz-top" style="margin-top:4px"><div><b>🤖 Wizard builds</b><small>Parlays only from 70–85% legs that hit 70–90% of the time, up to 1000x</small></div><button type="button" class="wz-btn pri" data-hcauto="1">Build</button></div>${pmSwitch()}`;
  const { pool, T, big } = AUTO.res, pmOn = ST.pm && PMX();
  if (!pool.length) return `<div class="wz-ok" style="color:var(--mute)">🤖 No legs in today's games that haven't started pass the 70–85% test${pmOn ? ' on lines Polymarket prices' : ''} right now.${pmOn ? ' Turn off "Polymarket lines only" to see every line.' : ''}</div>${pmSwitch()}`;
  const card = (t, title, j) => `<div class="pc" style="margin-top:8px"><div class="pchead"><span class="pctitle">${esc(title)}</span><span class="mono" style="font-weight:800">${t.fair >= 100 ? Math.round(t.fair) : fmt1(t.fair)}x fair</span></div>
    <div class="note" style="margin:0 0 6px">Chance all ${t.legs.length} hit: Wizard <b>${pct(t.legs.reduce((s, L) => s * L.ch, 1), t.legs.reduce((s, L) => s * L.ch, 1) < 0.1 ? 1 : 0)}</b> · model <b>${pct(t.p, t.p < 0.1 ? 1 : 0)}</b>${t.p < 0.02 ? ' (a long shot, even with every leg strong)' : ''}.</div>
    ${(() => { let num = 0; const byG = new Map(); t.legs.forEach(L => { if (!byG.has(L.gid)) byG.set(L.gid, []); byG.get(L.gid).push(L); });   // game by game, like the slip
      return [...byG.entries()].sort((x, y) => String((SB.gameById(x[0]) || {}).start || '').localeCompare(String((SB.gameById(y[0]) || {}).start || ''))).map(([gid, Ls]) => { const g = SB.gameById(gid); return `<div class="wz-gh">${esc(g ? `${g.away.abbr} @ ${g.home.abbr} · ${SB.when(g)}` : Ls[0].game)}</div>` + Ls.map(L => { const i = num++; const r = L.nn ? L.h / L.nn : L.rate, col = r >= 0.7 ? '#2fd393' : r >= 0.55 ? 'var(--text)' : '#ff6b70';
      return `<div class="wz-row" style="cursor:default"><span class="wz-n">${i + 1}</span><div class="wz-nm">${esc(L.label)}<small style="color:var(--mute)">${pct(L.ch)} chance${L.h10 != null ? ` · ${L.h10}/10 last 10` : ''}${L.pmq && L.pmq.a != null ? ` · ${L.sport === 'soccer' ? '' : 'Yes '}${cents(L.pmq.a)} on Polymarket` : ''}</small></div>
        <div class="wz-hr"><b style="color:${col}">${pct(r)}</b>${L.nn ? `${L.h}/${L.nn} games` : `${L.h}/${L.n} games`}</div></div>`; }).join(''); }).join(''); })()}
    <button type="button" class="wz-btn pri" data-hcopen="${j}" style="width:100%;margin-top:8px">Open in builder</button></div>`;
  AUTO.list = [...T.map(t => t), ...(big ? [big] : [])];
  return `<div class="wz-gh" style="margin-top:10px">🤖 Wizard builds · today's games · ${pool.length} legs passed</div>
    <div class="note" style="margin:0">Every leg: a Wizard chance of 70–85% (half the model, half his real hit rate), and it cleared the line in 70–90% of his last 15 games and at least 70% of the last 10 (soccer: last 10 home and away games). Nothing over 90%. The highest line that passes is used, one leg per player, no two teammates on the same stat.${pmOn ? ' Polymarket lines only: every leg is a line Polymarket showed a price for in our snapshot (soccer: over / under only, since both teams to score and double chance can\'t be confirmed from it). Offers change through the day, so check the Polymarket app before you buy.' : ''}</div>
    ${pmSwitch()}
    ${T.map((t, j) => card(t, `${t.legs.length}-leg hitters`, j)).join('')}
    ${big ? card(big, big.reached ? `1000x ticket · ${big.legs.length} legs` : `Biggest ticket · ${big.legs.length} legs (1000x not reachable today)`, T.length) : ''}
    <div class="note">Honest math: a fair 1000x pays that much because it hits about 1 time in 1,000. Strong legs make it as safe as a 1000x can be, but no 1000x is close to guaranteed, and books pay less than fair.</div>
    <button type="button" class="wz-link" data-hcauto="1">↻ Rebuild</button>`;
}

function hcDraw(el, rows, opts) {
  if (!el) return;
  rows = rows || []; if (opts) HC.onKeep = opts.onKeep || null;
  if (!need(() => { if (document.body.contains(el)) hcDraw(el, rows); })) { el.innerHTML = `<h2>🧙 Parlay Wizard <small>loading this season's game logs…</small></h2>`; return; }
  if (SST === 'none') { el.innerHTML = ''; return; }
  const sig = rows.map(x => JSON.stringify([x.src && x.src.pick, x.src && x.src.sel, x.src && x.src.line, x.src && x.src.side, x.key])).join('|');
  if (sig !== HC.sig) { HC.sig = sig; HC.open.clear(); }
  const Rs = rows.map(x => { try { return hcResolve(x); } catch (e) { console.warn('hitcheck', e); return null; } });
  const ok = Rs.filter(R => R && !R.missing && R.rows), F = Rs.map(R => (R && !R.missing && R.rows ? form(R, ST.tf) : null));
  const strong = F.filter(f => f && f.n && f.h / f.n >= 0.7).length, weak = F.filter(f => f && f.n >= 4 && f.h / f.n < 0.5).length;
  const hist = history(Rs.map(R => (R && !R.missing && R.rows ? R : null)), ST.tf);
  const G = groups(Rs.map(R => (R && !R.missing && R.rows ? R : null)));
  const together = [...G.entries()].filter(([, m]) => m.length > 1).map(([k, m]) => { const j = jointOf(m.map(i => Rs[i]), ST.tf); return { code: k.split('|')[1], n: m.length, j }; }).filter(z => z.j.n >= 3);
  const GM = new Map();
  Rs.forEach((R, i) => { if (!R || R.missing || !R.rows || !R.sp) return; const g = rows[i].g && rows[i].g.id && SB.gameById(rows[i].g.id) ? rows[i].g : null;
    let a = R.code, b = R.opp; if (g) { a = teamCode(R.sp, g.home) || a; b = teamCode(R.sp, g.away) || b; } if (!a || !b) return;
    const k = g ? g.id : R.sp + '|' + [a, b].sort().join('-'); if (!GM.has(k)) GM.set(k, { sp: R.sp, a, b, g, idx: [] }); GM.get(k).idx.push(i); });
  let games = ''; try { games = [...GM.values()].map(G => gameCard(G, Rs, rows)).join(''); } catch (e) { console.warn('gamecard', e); }
  let best = ''; try { best = rows.length ? bestHTML(rows, Rs) : ''; } catch (e) { console.warn('best', e); }
  let list = '';
  rows.forEach((x, i) => {
    const R = Rs[i], f = F[i], lab = R && R.name ? `${R.name} ${R.short || ''}` : (x.label || (x.src && (x.src.sel || x.src.pick)) || 'Leg');
    if (!R || R.missing || !R.rows) {
      list += `<div class="wz-row" style="cursor:default"><span class="wz-n">${i + 1}</span><div class="wz-nm">${esc(lab)}<small style="color:var(--mute)">${esc(R && R.why ? R.why : 'No game logs for this kind of leg')}</small></div><div class="wz-hr"><b>—</b></div></div>`; return;
    }
    const rate = f.n ? f.h / f.n : 0, col = !f.n ? 'var(--mute)' : rate >= 0.7 ? '#2fd393' : rate >= 0.5 ? 'var(--text)' : '#ff6b70';
    const isOpen = HC.open.has(i), w = win(R, ST.tf);
    list += `<div class="wz-row" data-hc="${i}" role="button" tabindex="0" aria-expanded="${isOpen}"><span class="wz-n">${i + 1}</span>
      <div class="wz-nm">${esc(lab)}<small style="color:var(--mute)">${esc(R.code || '')}${R.opp ? ' vs ' + esc(R.opp) : ''} · ${f.n ? `cleared it ${f.h} of ${f.n} games` : 'no games in this window'} · ${isOpen ? 'hide' : 'see'} games</small></div>
      <div class="wz-hr"><b style="color:${col}">${f.n ? `${f.h}/${f.n}` : '—'}</b>${f.n ? pct(rate) : ''}</div>
      ${f.n >= 4 && rate < 0.5 ? `<div class="wz-weak" style="padding:8px 10px"><p style="margin:0">⚠️ <b>Weak leg:</b> missed this line in ${f.n - f.h} of the last ${f.n} games.</p></div>` : ''}
      ${isOpen ? `<div style="grid-column:1/-1">${w.length ? `<table class="wz-tbl"><thead><tr><th>Date</th><th>Opp</th>${R.sp === 'nba' && R.kind === 'player' ? '<th>Min</th>' : ''}<th>${R.kind === 'player' ? esc(R.stat ? R.stat.replace(/\+/g, ' + ') : '') : 'Score'}</th><th></th></tr></thead><tbody>
        ${w.map(z => `<tr><td>${esc(z.d.slice(5))}</td><td>${esc(z.opp)}</td>${R.sp === 'nba' && R.kind === 'player' ? `<td class="mono">${z.min ?? ''}</td>` : ''}<td class="mono">${esc(String(z.v))}</td><td class="${z.hit ? 'y' : 'x'}">${z.hit ? '✓' : '✗'}</td></tr>`).join('')}</tbody></table>` : '<div class="note">No games in this window.</div>'}</div>` : ''}
    </div>`;
  });
  if (!rows.length) { el.innerHTML = `<h2>🧙 Parlay Wizard <small>builds its own parlays</small></h2><div class="pc" id="hcPanel">${autoHTML()}</div>`; bindHC(el, rows); return; }
  el.innerHTML = `<h2>🧙 Parlay Wizard <small>how often each leg hit your line</small></h2><div class="pc" id="hcPanel">
    ${autoHTML()}
    <div class="wz-sum"><div><span>Legs at 70%+</span><b class="mono">${strong}/${rows.length}</b><span style="text-transform:none;letter-spacing:0;font-weight:600">${weak ? `${weak} weak (under 50%)` : 'no weak legs'}</span></div>
      <div><span>History odds</span><b class="mono">${hist ? (hist.single ? pct(hist.p) : '~' + pct(hist.p, hist.p < 0.01 ? 2 : 0)) : '—'}</b><span style="text-transform:none;letter-spacing:0;font-weight:600">${hist ? (hist.single ? `${hist.h}/${hist.n} games all hit` : 'all legs, past games') : 'not enough games'}</span></div></div>
    ${chips()}
    ${together.map(z => `<div class="note" style="margin:4px 0">🔗 Your ${z.n} ${esc(z.code)} legs all hit together in <b>${z.j.h} of ${z.j.n}</b> games.</div>`).join('')}
    ${best}
    <div class="wz-gh" style="margin-top:12px">Every leg</div>
    ${list}
    ${games ? `<div class="wz-gh" style="margin-top:14px">🏟️ Game breakdown</div>${games}` : ''}
    <div class="note">Counts come from this season's box scores (NBA and NHL: each player's last 15 games; "Season" = every game we have). A Polymarket "No" or an under counts a hit when he stayed below the number. ${rows.some(x => x.key && !/^(B|X):/.test(x.key)) ? 'Tap <b>Open in builder</b> below for the full Parlay Wizard: weak-leg replacements and correlated legs.' : ''}</div>
  </div>`;
  bindHC(el, rows);
}
function bindHC(el, rows) {
  el.onclick = e => {
    const au = e.target.closest('[data-hcauto]'); if (au) { AUTO.busy = true; hcDraw(el, rows); setTimeout(() => { try { runAuto(); } catch (err) { console.error(err); AUTO.res = { pool: [], T: [], big: null }; } AUTO.busy = false; hcDraw(el, rows); }, 40); return; }
    const op = e.target.closest('[data-hcopen]'); if (op) { const t = (AUTO.list || [])[+op.dataset.hcopen]; if (t) { SB.setSlip(t.legs.map(L => ({ gid: L.gid, key: L.key }))); SB.toast(`${t.legs.length} legs in the builder`); try { SB.openSlip(); } catch (err) {} } return; }
    const pm = e.target.closest('[data-hcpm]'); if (pm) { ST.pm = !ST.pm; SB.store.set('wiz.pm', ST.pm); if (AUTO.res) { try { runAuto(); } catch (err) { console.error(err); AUTO.res = { pool: [], T: [], big: null }; } } hcDraw(el, rows); return; }
    const kp = e.target.closest('[data-hckeep]'); if (kp) { if (HC.onKeep && HC.keep) HC.onKeep(HC.keep.slice()); return; }
    const tf = e.target.closest('[data-wztf]'); if (tf) { ST.tf = tf.dataset.wztf; SB.store.set('wiz.tf', ST.tf); hcDraw(el, rows); return; }
    const r = e.target.closest('[data-hc]'); if (r) { const i = +r.dataset.hc; HC.open.has(i) ? HC.open.delete(i) : HC.open.add(i); hcDraw(el, rows); }
  };
  el.onkeydown = e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[data-hc]')) { e.preventDefault(); e.target.click(); } };
}
SB.hitCheck = { mount: hcDraw, resolve: hcResolve };

window.__wizard = { resolve, candidates: (tf) => LAST ? candidates(LAST.slip, LAST.Rs, tf || ST.tf, null, 6) : [], history: tf => LAST ? history(LAST.Rs, tf || ST.tf) : null, state: ST, autoLegs };
})();
