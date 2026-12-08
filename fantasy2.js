// Fantasy 2.0 (fantasy2.json, written each morning by tools/fantasy2.py; spec docs/fantasy2.md). Owner, 2026-12-08: "odds that
// aren't on the books ... great plays and great individual profiles ... copy other's parlays or a sneaky parlay with bench
// warmers doing consistent numbers ... hard data behind the choices, not the odds from sportsbooks". Four views:
//  - Bench parlay: the day's box-score parlays (bench players at lines they cleared in 8+ of their last 10 bench games), with
//    ⇄ swaps (3+ substitutes of about the same chance that keep the parlay rules, undo, kept for the day), 🎲 500,000 runs
//    (each run replays, per leg, one of the player's own recent bench games, uniform; seeded so it repeats), Save to My
//    Parlays and, when every leg is on a feed game the engine prices, Open in builder.
//  - Off the books: every line we priced from box scores (our own fair odds; the app has no sportsbook prop feed).
//  - Sharp bettors: Polymarket sports bettors with a public record we follow, their open picks and parlays, the sides 2+ of
//    them hold, and our own tracking since we started following. Only what they hold publicly; never a claimed pick.
//  - Great plays & profiles: the best box-score lines of the last 3 days; a player opens his profile in a sheet.
// fantasy2.json is loaded only when the tab opens (SB.json); a failed load is said with a retry and never shown as empty.
// Every string from the file is escaped (usernames and market titles are untrusted); links only to https polymarket.com / ESPN.
(function () {
  'use strict';
  const SB = window.SB;
  if (!SB || !(SB.version >= 2) || typeof SB.registerTab !== 'function' || !SB.ui) { console.warn('fantasy2.js: window.SB v2 API or SB.ui not found'); return; }
  const U = SB.ui, esc = U.esc, KEY = 'fantasy2', FILE = 'fantasy2.json';
  const N_SIM = 500000, CHUNK = 50000, PAGE = 40, PTS_BONUS = 0.06;
  const num = x => typeof x === 'number' && isFinite(x);
  const VIEWS = [{ k: 'bench', label: 'Bench parlay' }, { k: 'books', label: 'Off the books' }, { k: 'sharps', label: 'Sharp bettors' }, { k: 'plays', label: 'Great plays' }];
  const STATN = { pts: 'points', reb: 'rebounds', ast: 'assists', pra: 'pts + reb + ast', pr: 'pts + reb' };
  const STATS = { pts: 'PTS', reb: 'REB', ast: 'AST', pra: 'PRA', pr: 'P+R' };
  const COLS = { pts: [5], reb: [6], ast: [7], pra: [5, 6, 7], pr: [5, 6] };  // players[].log: date, opp, home, start, min, pts, reb, ast
  const LEAGUE = { nba: 'NBA', nfl: 'NFL', ncaaf: 'College FB', cfb: 'College FB', nhl: 'NHL', soccer: 'Soccer', ufc: 'UFC' };
  const LS = { get: (k, d) => { try { return SB.store.get(k, d); } catch (e) { return d; } }, set: (k, v) => { try { SB.store.set(k, v); } catch (e) { /* private mode */ } } };
  const st = { view: 'bench', team: 'all', stat: 'all', only: 'all', sort: { k: 'p', dir: -1 }, shown: PAGE };
  { const v = LS.get('f2.view', 'bench'); if (VIEWS.some(x => x.k === v)) st.view = v; }
  let F2 = null, ST = 'idle', AT = 0, IX = null;
  const SW = {};   // parlay id -> { legs: [line ids], hist: [[line ids]...], open: slot | -1 }
  const SIM = {};  // parlay id -> { sig, n, hits, leg: [hits], k: [games], token, done }

  // ---------- data ----------
  const valid = d => d && typeof d === 'object' && Array.isArray(d.lines) && Array.isArray(d.parlays) && d.players && typeof d.players === 'object' && !Array.isArray(d.players);
  const arr = x => (Array.isArray(x) ? x : []);
  function load() {
    if (ST === 'loading') return;
    const had = !!F2; ST = 'loading';
    const req = SB.json ? SB.json(FILE) : fetch(FILE, { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).catch(() => null);
    req.then(d => {
      let changed = false;
      if (valid(d)) { if (!F2 || F2.updated !== d.updated || F2.day !== d.day) { F2 = d; IX = null; restore(); changed = true; } ST = 'ok'; AT = Date.now(); }
      else ST = had ? 'ok' : 'fail';  // a failed re-read keeps the last good copy
      if (SB.tab === KEY && (!had || changed)) SB.render();
    }, () => { ST = had ? 'ok' : 'fail'; if (SB.tab === KEY && !had) SB.render(); });
  }
  // the lookups, built once per file
  function index() {
    if (IX && IX.f === F2) return IX;
    const byId = new Map(), byPlayer = new Map(), games = new Map(), teams = new Set();
    for (const L of F2.lines) { if (!L || !L.id) continue; byId.set(L.id, L); teams.add(L.team); if (!byPlayer.has(L.player)) byPlayer.set(L.player, []); byPlayer.get(L.player).push(L); }
    for (const g of arr(F2.games)) if (g && g.espn != null) games.set(String(g.espn), g);
    // the sneaky line per player and stat: the file's flag when it has one, else the highest line with 8+ of the last 10 and 70%+
    const sneaky = new Set(), flag = F2.lines.some(L => L && typeof L.sneaky === 'boolean');
    if (flag) { for (const L of F2.lines) if (L && L.sneaky === true) sneaky.add(L.id); }
    else {
      const best = new Map();
      for (const L of F2.lines) { if (!L || !L.hits || !Array.isArray(L.hits.l10) || !(L.hits.l10[0] >= 8) || !(L.p >= 0.7)) continue; const k = L.player + '|' + L.stat, b = best.get(k); if (!b || L.line > b.line) best.set(k, L); }
      for (const L of best.values()) sneaky.add(L.id);
    }
    IX = { f: F2, byId, byPlayer, games, teams: [...teams].filter(Boolean).sort(), sneaky };
    return IX;
  }
  const lineOf = id => index().byId.get(id) || null;
  const prof = k => (F2 && F2.players && Object.prototype.hasOwnProperty.call(F2.players, k) ? F2.players[k] : null);
  const gameOf = L => (L ? index().games.get(String(L.game)) || null : null);
  const statusOf = L => String((L && L.status) || ((prof(L && L.player) || {}).status) || '').toLowerCase();
  const flagged = L => ['questionable', 'day-to-day', 'doubtful', 'out'].includes(statusOf(L));
  const isSneaky = L => !!L && index().sneaky.has(L.id);
  const startMs = L => { const g = gameOf(L); const t = g ? Date.parse(g.start) : NaN; return isFinite(t) ? t : NaN; };
  const started = L => { const t = startMs(L); return isFinite(t) && t <= Date.now(); };
  const locked = () => !!(SB.paywall && typeof SB.paywall.can === 'function' && !SB.paywall.can(KEY));  // the plan doesn't include this tab

  // ---------- formatting ----------
  const pct = p => (!num(p) ? '—' : p > 0 && p < 0.01 ? '<1%' : Math.round(p * 100) + '%');
  const fairOf = p => U.fair(p);
  const lineTxt = L => `${L.line}+ ${STATN[L.stat] || L.stat}`;
  const hitTxt = h => (Array.isArray(h) && h.length === 2 && num(h[0]) && num(h[1]) && h[1] > 0 ? `${h[0]}/${h[1]}` : '—');
  const hitRate = h => (Array.isArray(h) && num(h[0]) && h[1] > 0 ? h[0] / h[1] : -1);
  const tz = { weekday: 'short', hour: 'numeric', minute: '2-digit' };
  const tipOf = L => { const t = startMs(L); return isFinite(t) ? new Date(t).toLocaleString('en-US', tz) : ''; };
  const dayName = d => { try { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' }); } catch (e) { return String(d || ''); } };
  const shortDate = d => { const m = /^\d{4}-(\d{2})-(\d{2})/.exec(String(d || '')); return m ? `${+m[1]}/${+m[2]}` : String(d == null ? '' : d); };  // plain text: callers escape
  const money = x => (!num(x) ? '—' : (x < 0 ? '−$' : '$') + (Math.abs(x) >= 1e6 ? (Math.abs(x) / 1e6).toFixed(1) + 'M' : Math.abs(x) >= 1e3 ? Math.round(Math.abs(x) / 1e3) + 'k' : Math.round(Math.abs(x))));
  const cents = x => (num(x) ? Math.round(x * 100) + '¢' : '—');
  // the stake as a bucket (the file already buckets it; a raw number is bucketed here, never shown exactly)
  const bucket = s => (typeof s === 'string' ? s : !num(s) ? '' : s < 1e3 ? 'under $1k' : s < 1e4 ? '$1k-10k' : s < 5e4 ? '$10k-50k' : '$50k+');
  const today = () => (SB.engine && SB.engine.dayOf ? SB.engine.dayOf(Date.now()) : new Date().toISOString().slice(0, 10));
  // links: https only, to polymarket.com (and ESPN); anything else is shown as text
  function safeUrl(u, kind) {
    try {
      const x = new URL(String(u || '')); if (x.protocol !== 'https:') return null;
      const h = x.hostname.toLowerCase();
      if (kind === 'espn' ? !(h === 'espn.com' || h.endsWith('.espn.com')) : !(h === 'polymarket.com' || h === 'www.polymarket.com')) return null;
      if (kind === 'profile' && !/^\/profile\/[A-Za-z0-9_.@-]+\/?$/.test(x.pathname)) return null;
      return x.href;
    } catch (e) { return null; }
  }
  const ext = (href, label, aria) => `<a class="f2-a" href="${esc(href)}" target="_blank" rel="noopener noreferrer" aria-label="${esc((aria || label) + ' (opens in a new tab)')}">${esc(label)} ↗</a>`;
  const xHandle = x => { const h = String(x || '').replace(/^@/, ''); return /^[A-Za-z0-9_]{1,15}$/.test(h) ? '@' + h : null; };

  // ---------- parlays: current legs, swaps, rules ----------
  const parlays = () => arr(F2 && F2.parlays).filter(P => P && P.id && Array.isArray(P.legs) && P.legs.length);
  const orig = pid => (parlays().find(P => P.id === pid) || { legs: [] }).legs.slice();
  const cur = pid => (SW[pid] ? SW[pid].legs.slice() : orig(pid));
  const prodP = ids => ids.reduce((a, id) => a * ((lineOf(id) || {}).p || 0), 1);
  const swapKey = () => 'f2.sw';
  function persist() { if (!F2) return; const c = {}; for (const k in SW) c[k] = { legs: SW[k].legs, hist: SW[k].hist }; LS.set(swapKey(), { day: F2.day, updated: F2.updated, cards: c }); }
  function restore() {
    for (const k in SW) delete SW[k]; for (const k in SIM) delete SIM[k];
    const s = LS.get(swapKey(), null);
    if (!s || !F2 || s.day !== F2.day || !s.cards) return;
    for (const P of parlays()) {
      const c = s.cards[P.id]; if (!c || !Array.isArray(c.legs)) continue;
      const okIds = a => Array.isArray(a) && a.length && a.every(id => lineOf(id));
      if (okIds(c.legs) && rulesOk(c.legs, P.id).ok) SW[P.id] = { legs: c.legs.slice(), hist: arr(c.hist).filter(okIds).slice(-20), open: -1 };
    }
  }
  // the parlay rules: one line per player, no two players of one team on the same stat, at most 2 legs a game, active players,
  // bench lines (the role lines are for the table only); Next man up: boosted legs only
  function rulesOk(ids, pid) {
    const L = ids.map(lineOf), why = [];
    if (L.some(x => !x)) return { ok: false, why: ['a leg is not in today\'s file'] };
    if (new Set(L.map(x => x.player)).size !== L.length) why.push('a player twice');
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) if (L[i].team === L[j].team && L[i].stat === L[j].stat) why.push('two teammates on one stat');
    const per = {}; for (const x of L) per[x.game] = (per[x.game] || 0) + 1; if (Object.values(per).some(n => n > 2)) why.push('3+ legs on one game');
    if (L.some(flagged)) why.push('a player on the injury report');
    if (L.some(x => x.kind === 'role')) why.push('a starter\'s line');
    if (pid === 'f2-nextman' && L.some(x => !x.boost)) why.push('a leg with no next-man-up boost');
    return { ok: !why.length, why };
  }
  // substitutes for slot i: sneaky lines of about the same chance that keep the rules (points preferred between similar
  // chances, other games first); when fewer than 3 keep the rules, the same player's other lines and then other priced lines
  function subsFor(pid, i) {
    const ids = cur(pid), out = lineOf(ids[i]); if (!out) return [];
    const others = ids.filter((_, j) => j !== i).map(lineOf);
    const ok = L => L && L.id !== out.id && L.kind !== 'role' && !flagged(L) && !started(L) && (pid !== 'f2-nextman' || !!L.boost) && num(L.p)
      && !others.some(o => o.player === L.player) && !others.some(o => o.team === L.team && o.stat === L.stat) && others.filter(o => o.game === L.game).length < 2;
    const score = L => Math.abs(L.p - out.p) - (L.stat === 'pts' ? PTS_BONUS : 0) + (others.some(o => o.game === L.game) ? 0.02 : 0);
    const rank = a => a.sort((x, y) => score(x) - score(y) || y.p - x.p || (x.id < y.id ? -1 : 1));
    const all = F2.lines.filter(ok);
    let list = rank(all.filter(isSneaky)).slice(0, 5).map(L => ({ L, tag: '' }));
    if (list.length < 3) {
      const have = new Set(list.map(x => x.L.id));
      const more = rank(all.filter(L => !have.has(L.id) && L.p >= 0.6 && (L.player === out.player || L.p >= 0.7))).slice(0, 3 - list.length)
        .map(L => ({ L, tag: L.player === out.player ? 'his other line' : 'not a sneaky line' }));
      list = list.concat(more);
    }
    return list;
  }
  function swapTo(pid, i, id) {
    const ids = cur(pid); if (!lineOf(id) || i < 0 || i >= ids.length) return false;
    const next = ids.slice(); next[i] = id; if (!rulesOk(next, pid).ok) return false;
    const s = SW[pid] || (SW[pid] = { legs: ids, hist: [], open: -1 });
    s.hist.push(ids); if (s.hist.length > 20) s.hist.shift(); s.legs = next; s.open = -1; persist();
    if (SIM[pid]) runSim(pid);  // re-runs after a swap when it had run
    return true;
  }
  function undo(pid) { const s = SW[pid]; if (!s || !s.hist.length) return false; s.legs = s.hist.pop(); s.open = -1; persist(); if (SIM[pid]) runSim(pid); return true; }

  // ---------- 500,000 runs ----------
  // per leg: the player's own bench games in his last 15 (players[].log, start 0, minutes > 0); a starter's line (role) uses
  // his starts. Each run draws one of those games per leg, uniformly and independently (teammates' lines barely move
  // together: +0.06 on this season's box scores), seeded by the legs so the same parlay gives the same numbers.
  function gamesFor(L) {
    const P = prof(L.player), log = arr(P && P.log).filter(r => Array.isArray(r) && r.length >= 8 && +r[4] > 0);
    const bench = log.filter(r => !+r[3]), use = L.kind === 'role' ? log.filter(r => +r[3]) : bench;
    const G = (use.length ? use : log).slice(-15), cols = COLS[L.stat] || [5];
    return G.map(r => (cols.reduce((a, c) => a + (+r[c] || 0), 0) >= L.line ? 1 : 0));
  }
  const sigOf = ids => ids.join(',');
  function runSim(pid) {
    const ids = cur(pid), legs = ids.map(lineOf); if (!legs.length || legs.some(x => !x)) return null;
    const O = legs.map(gamesFor), k = legs.length;
    const token = {}, S = SIM[pid] = { sig: sigOf(ids), n: 0, hits: 0, leg: new Array(k).fill(0), k: O.map(o => o.length), token, done: false, empty: O.some(o => !o.length) };
    if (S.empty) { S.done = true; paintSim(pid); return Promise.resolve(S); }
    say(pid, 'Running 500,000 runs…');
    const R = SB.rng(SB.hashStr('f2|' + (F2.day || '') + '|' + S.sig));
    return new Promise(res => {
      const step = () => {
        if (SIM[pid] !== S || S.token !== token) return res(S);
        const end = Math.min(N_SIM, S.n + CHUNK);
        for (; S.n < end; S.n++) { let all = 1; for (let j = 0; j < k; j++) { const o = O[j], h = o[(R() * o.length) | 0]; S.leg[j] += h; all &= h; } S.hits += all; }
        if (S.n >= N_SIM) { S.done = true; paintSim(pid); say(pid, `500,000 runs done: ${(S.hits / S.n * 100).toFixed(1)}% hit every leg (our estimate ${pct(prodP(ids))}).`); return res(S); }
        paintSim(pid); setTimeout(step, 0);
      };
      paintSim(pid); setTimeout(step, 0);
    });
  }
  function simHTML(pid) {
    const S = SIM[pid]; if (!S || S.sig !== sigOf(cur(pid))) return '';
    const legs = cur(pid).map(lineOf);
    if (S.empty) return `<p class="note" role="alert">The runs need each player's recent bench games; ${esc(legs.filter((L, j) => !S.k[j]).map(L => L.name).join(', '))} has none in the file, so they can't run.</p>`;
    if (!S.done) return `<p class="ui-muted">Running… ${S.n.toLocaleString('en-US')} of ${N_SIM.toLocaleString('en-US')}</p>`;
    const rate = S.hits / S.n, legR = S.leg.map(h => h / S.n), prod = legR.reduce((a, b) => a * b, 1), small = legs.filter((L, j) => S.k[j] < 10);
    return `<div class="f2-simres"><div class="ui-lbl">500,000 runs</div>
      <div class="f2-simtop"><b>${(rate * 100).toFixed(1)}%</b><span>${S.hits.toLocaleString('en-US')} of ${S.n.toLocaleString('en-US')} runs hit every leg · our estimate ${pct(prodP(cur(pid)))}</span></div>
      <ul class="f2-simlegs">${legs.map((L, j) => `<li><span>${esc(L.name)} ${esc(lineTxt(L))}</span><b>${(legR[j] * 100).toFixed(1)}%</b><small>${S.k[j]} game${S.k[j] === 1 ? '' : 's'}</small></li>`).join('')}</ul>
      <p class="note">Each run replays one of each player's own recent ${legs.every(L => L.kind !== 'role') ? 'bench ' : ''}games (last 15, picked at random), leg by leg and independently, so the parlay's rate is close to the legs' rates multiplied (${(prod * 100).toFixed(1)}%). The runs only repeat those games: they leave out the minutes trend and next-man-up adjustments in our estimate, and they can't know more than the games themselves.${small.length ? ` ${esc(small.map(L => L.name).join(', '))}: fewer than 10 games, a small sample.` : ''}</p></div>`;
  }
  // the button stays focusable while the runs go (aria-disabled, clicks ignored: a disabled button would drop keyboard focus);
  // a screen reader hears the start and the result from the card's live region, not every 50,000-run step
  const simBusy = pid => { const S = SIM[pid]; return !!S && !S.done && S.sig === sigOf(cur(pid)); };
  const simBtn = pid => { const S = SIM[pid]; return simBusy(pid) ? 'Running…' : S && S.done && S.sig === sigOf(cur(pid)) ? '🎲 Run again' : '🎲 500,000 runs'; };
  function say(pid, txt) { const el = document.querySelector(`#main [data-f2-simlive="${CSS.escape(pid)}"]`); if (el) el.textContent = txt; }
  function paintSim(pid) {
    const el = document.querySelector(`#main [data-f2-simout="${CSS.escape(pid)}"]`); if (el) el.innerHTML = simHTML(pid);
    const b = document.querySelector(`#main [data-f2-sim="${CSS.escape(pid)}"]`);
    if (b) { b.setAttribute('aria-disabled', String(simBusy(pid))); b.textContent = simBtn(pid); }
  }

  // ---------- builder / save ----------
  // "Open in builder": only when every leg's game is in the app's feed (not started) and the engine has that player and stat
  function builderLegs(ids) {
    const E = SB.engine, D = SB.DATA; if (!D || !Array.isArray(D.players) || !E || !E.nameKey) return null;
    const out = [];
    for (const id of ids) {
      const L = lineOf(id); if (!L || !L.gid || !['pts', 'reb', 'ast'].includes(L.stat)) return null;
      const g = SB.gameById(L.gid); if (!g || !SB.openG(g)) return null;
      const nk = E.nameKey(L.name), pl = D.players.find(p => p && p.gid === L.gid && p.stat === L.stat && p.team === L.team && E.nameKey(p.name) === nk);
      if (!pl) return null;
      out.push({ gid: L.gid, key: `P:${pl.id}:${L.line}`, label: `${L.name} ${L.line}+ ${STATN[L.stat]}`, sport: g.sport });
    }
    return out.length ? out : null;
  }
  function openBuilder(ids) { const legs = builderLegs(ids); if (!legs) return false; (SB.replaceSlip || SB.setSlip)(legs, legs[0].gid + '|' + legs[0].key); if (SB.openSlip) SB.openSlip(); return true; }
  function saveLegs(pid) {
    return cur(pid).map(lineOf).filter(Boolean).map(L => {
      const g = gameOf(L) || {};
      return { gid: L.gid || `x-f2-${L.game}`, key: `F2:${L.id}`, label: `${L.name} ${lineTxt(L)}`, p1: L.p, sport: 'nba', comp: 'NBA', home: g.home || null, away: g.away || null, start: g.start || null, custom: true,
        player: { name: L.name, team: L.team, stat: L.stat, thr: L.line, under: false } };
    });
  }
  function save(pid) {
    const legs = saveLegs(pid); if (!legs.length) return false;
    const sig = a => a.map(L => L.gid + '|' + L.key).sort().join(',');
    if ((SB.savedParlays || []).some(x => x && Array.isArray(x.legs) && sig(x.legs) === sig(legs))) { SB.toast('Already in My Parlays'); return false; }
    const P = parlays().find(x => x.id === pid) || {};
    const ok = SB.saveParlay({ legs, p: prodP(cur(pid)), src: 'fantasy2', tab: KEY, id: pid, title: P.title || 'Fantasy 2.0 parlay' });
    SB.toast(ok ? 'Added to My Parlays (graded by you: tap hit / missed once the games are over)' : 'Could not save these legs');
    return ok;
  }

  // ---------- views ----------
  // the evidence lines, without the next-man-up one when the boost has its own note
  const whyOf = L => arr(L.why).filter(w => typeof w === 'string' && !(L.boost && /^next man up/i.test(w)));
  function legHTML(pid, i, L) {
    const g = gameOf(L), b = L.boost, h = L.hits || {}, q = flagged(L), s = SW[pid], open = s && s.open === i, sx = statusOf(L);
    const opp = L.opp ? `${esc(L.team)} vs ${esc(L.opp)}` : esc(L.team);
    return `<li class="f2-leg${q ? ' f2-q' : ''}" data-f2-leg="${esc(pid)}|${i}">
      <div class="f2-lm"><div class="f2-lt"><button type="button" class="f2-pl" data-f2-player="${esc(L.player)}">${esc(L.name)}</button>${q ? `<span class="ui-badge mid">${esc(sx)}</span>` : sx ? `<span class="ui-badge" title="on the injury report; check before you bet">${esc(sx)}</span>` : ''}${b ? '<span class="ui-badge good">Next man up</span>' : ''}</div>
        <div class="f2-sub">${opp}${g ? ` · ${esc(tipOf(L))}` : ''}${started(L) ? ' · started' : ''}</div>
        <div class="f2-ln">${esc(lineTxt(L))}</div>
        <div class="f2-ev"><span>L10 <b>${hitTxt(h.l10)}</b></span><span>L15 <b>${hitTxt(h.l15)}</b></span><span>Bench season <b>${hitTxt(h.bench)}</b></span></div>
        ${whyOf(L).length ? `<div class="why">${esc(whyOf(L).join(' · '))}</div>` : ''}
        ${b ? `<div class="f2-nmu">Next man up: ${esc(arr(b.out).join(', '))} ${arr(b.out).length > 1 ? 'are' : 'is'} out. In the ${esc(b.n)} game${b.n === 1 ? '' : 's'} ${arr(b.out).length > 1 ? 'they' : 'he'} missed, ${esc(L.name)} averaged ${esc(b.avg)} ${esc(STATN[L.stat] || L.stat)}${Array.isArray(b.hits) ? ` and hit this line in ${hitTxt(b.hits)}` : ''}${b.n < 5 ? ' (a small sample)' : ''}.</div>` : ''}
      </div>
      <div class="f2-ls"><b class="f2-p" title="our estimate from his box scores">${pct(L.p)}</b><span class="f2-fair" title="fair odds of our estimate (no vig)">${esc(fairOf(L.p))}</span>
        <button type="button" class="f2-x" data-f2-swap="${esc(pid)}|${i}" aria-expanded="${open}" aria-label="${esc(`Swap ${L.name} ${lineTxt(L)}`)}">⇄</button></div>
    </li>${open ? subsHTML(pid, i, L) : ''}`;
  }
  function subsHTML(pid, i, out) {
    const S = subsFor(pid, i);
    return `<li class="f2-subs"><div class="f2-subhd">Swap ${esc(out.name)} ${esc(lineTxt(out))} (${pct(out.p)}) for a line of about the same chance that keeps the parlay's rules${pid === 'f2-nextman' ? ' (next-man-up legs only)' : ''}:</div>
      ${S.length ? S.map(({ L, tag }) => `<button type="button" class="f2-subrow" data-f2-pick="${esc(pid)}|${i}|${esc(L.id)}"><span class="f2-st"><b>${esc(L.name)} ${esc(lineTxt(L))}</b><span class="f2-sp">${pct(L.p)} · ${esc(fairOf(L.p))}</span></span>
        <small>${esc(L.team)} vs ${esc(L.opp || '')} · L10 ${hitTxt((L.hits || {}).l10)} · L15 ${hitTxt((L.hits || {}).l15)}${L.boost ? ' · next man up' : ''}${tag ? ' · ' + esc(tag) : ''}</small></button>`).join('')
      : '<p class="note">No other line keeps the rules today.</p>'}</li>`;
  }
  function cardHTML(P) {
    const ids = cur(P.id), legs = ids.map(lineOf).filter(Boolean), p = prodP(ids), s = SW[P.id], swapped = !!s && s.hist.length > 0;
    const bl = builderLegs(ids), games = new Set(legs.map(L => L.game)).size;
    return `<article class="ui-card f2-card" data-f2-card="${esc(P.id)}">
      <div class="f2-ct"><div class="f2-ctt"><div class="ui-lbl">${legs.length} legs · ${games} game${games === 1 ? '' : 's'}</div><h2 class="f2-h">${esc(P.title || 'Bench parlay')}</h2></div>
        <div class="f2-odds"><b>${pct(p)}</b><span title="fair odds of our estimate (no vig)">${esc(fairOf(p))}</span><small>${esc(U.pays(p))}</small></div></div>
      <ol class="f2-legs">${legs.map((L, i) => legHTML(P.id, i, L)).join('')}</ol>
      <p class="why">${swapped ? 'Swapped by you: the chance is the legs\' estimates multiplied (teammates\' lines barely move together, so they are treated as independent).' : esc(P.why || 'The chance is the legs\' estimates multiplied (treated as independent).')}</p>
      <div class="ui-row f2-act"><button type="button" class="ui-ghost sm" data-f2-sim="${esc(P.id)}" aria-disabled="${simBusy(P.id)}">${esc(simBtn(P.id))}</button><button type="button" class="ui-ghost sm" data-f2-save="${esc(P.id)}">＋ My Parlays</button>${bl ? `<button type="button" class="ui-ghost sm" data-f2-build="${esc(P.id)}" title="The builder prices these legs with the app's own player model, so its chances can differ from these box-score estimates">Open in builder</button>` : ''}${swapped ? `<button type="button" class="ui-link" data-f2-undo="${esc(P.id)}">↺ Undo swap</button>` : ''}</div>
      <p class="f2-sr" role="status" aria-live="polite" data-f2-simlive="${esc(P.id)}"></p>
      <div class="f2-simout" data-f2-simout="${esc(P.id)}">${simHTML(P.id)}</div>
    </article>`;
  }
  function benchView() {
    const games = arr(F2.games), Ps = parlays(), sn = F2.lines.filter(L => isSneaky(L) && L.kind !== 'role' && !flagged(L)).length;
    if (!games.length) return `${U.empty(`No NBA games on ${dayName(F2.day)}, so there is no bench parlay today. Great plays, player profiles and the sharp bettors still work.`)}`;
    const warn = [];
    if (sn < 3) warn.push(`Only ${sn} sneaky line${sn === 1 ? '' : 's'} today (a line he cleared in 8+ of his last 10 bench games at a 70%+ estimate), so the parlays are thin or missing.`);
    const want = ['f2-bench3', 'f2-bench5', 'f2-nextman'].filter(id => !Ps.some(P => P.id === id));
    if (want.length && Ps.length) warn.push(`Not built today: ${want.map(id => ({ 'f2-bench3': 'Sneaky bench 3', 'f2-bench5': 'Sneaky bench 5', 'f2-nextman': 'Next man up' })[id]).join(', ')} (today's games couldn't fill ${want.length === 1 ? 'it' : 'them'} under the rules).`);
    return `${warn.map(w => `<p class="ui-note f2-warn" role="note">${esc(w)}</p>`).join('')}
      ${Ps.length ? `<div class="f2-grid">${Ps.map(cardHTML).join('')}</div>` : U.empty('Today\'s games couldn\'t fill a bench parlay under the rules. The lines are still in Off the books.')}
      <p class="note">How the legs are chosen: bench players (bench in 70%+ of their games and in each of their last 3, 8+ bench games, played in their team's last game, not out or doubtful), each at the highest line he cleared in 8+ of his last 10 bench games with a 70%+ estimate. One line per player, no two teammates on one stat, at most 2 legs a game. Questionable players stay in the table but never in a parlay. The estimate blends a normal fit of his bench games with how often he actually cleared the line; it is an estimate, not a promise.</p>`;
  }
  function booksView() {
    const X = index(), stats = Object.keys(STATS);
    let rows = F2.lines.filter(L => L && (st.team === 'all' || L.team === st.team) && (st.stat === 'all' || L.stat === st.stat) && (st.only === 'all' || isSneaky(L)));
    const key = { name: L => L.name, line: L => L.line, l10: L => hitRate((L.hits || {}).l10), l15: L => hitRate((L.hits || {}).l15), bench: L => hitRate((L.hits || {}).bench), p: L => L.p, fair: L => L.p, min: L => (L.min || {}).avg }[st.sort.k] || (L => L.p);
    rows = rows.slice().sort((a, b) => { const x = key(a), y = key(b); const c = typeof x === 'string' ? String(x).localeCompare(String(y)) : (num(x) ? x : -1) - (num(y) ? y : -1); return c * st.sort.dir || b.p - a.p; });
    const n = rows.length, shown = rows.slice(0, st.shown);
    const T = U.table({
      name: 'f2-tab', sort: st.sort,
      cols: [{ k: 'name', label: 'Player' }, { k: 'line', label: 'Line', num: true }, { k: 'p', label: 'Chance', heat: true, fmt: v => pct(v) }, { k: 'fair', label: 'Fair' }, { k: 'l10', label: 'L10' }, { k: 'l15', label: 'L15' }, { k: 'bench', label: 'Bench' }, { k: 'min', label: 'Min' }],
      rows: shown.map(L => ({
        html: `<button type="button" class="f2-pl f2-tpl" data-f2-player="${esc(L.player)}">${esc(L.name)}</button><span class="pt">${esc(L.team)}${L.opp ? ' vs ' + esc(L.opp) : ''}${isSneaky(L) ? ' · ★ sneaky' : ''}${statusOf(L) ? ' · ' + esc(statusOf(L)) : ''}${L.boost ? ' · next man up' : ''}${L.kind === 'role' ? ' · starter' : ''}</span>`,
        line: `${L.line}+ ${STATS[L.stat] || L.stat}`, l10: hitTxt((L.hits || {}).l10), l15: hitTxt((L.hits || {}).l15), bench: hitTxt((L.hits || {}).bench), p: L.p, fair: fairOf(L.p),
        min: L.min && num(L.min.avg) ? `${Math.round(L.min.avg)}${num(L.min.lo) && num(L.min.hi) ? ` (${L.min.lo}-${L.min.hi})` : ''}` : '—',
      })),
    });
    const teams = [['all', 'All teams'], ...X.teams.map(t => [t, t])];
    return `<p class="ui-note" role="note">The app has no sportsbook prop feed: these are our own prices from box scores, not a book's. Many apps don't offer these lines (low bench lines, points + rebounds); where one does, compare its price with the fair odds here. ★ marks each player's sneaky line: the highest he cleared in 8+ of his last 10 bench games at a 70%+ estimate.</p>
      ${!arr(F2.games).length ? U.empty(`No NBA games on ${dayName(F2.day)}, so there are no lines today.`) : `<div class="ui-row f2-filt">${U.select({ label: 'Team', value: st.team, options: teams, name: 'f2-team' })}
        ${U.pills([{ k: 'all', label: 'All stats' }, ...stats.map(k => ({ k, label: STATS[k] }))], st.stat, 'f2-stat')}
        ${U.seg([{ k: 'all', label: 'All lines' }, { k: 'sneaky', label: 'Sneaky only' }], st.only, 'f2-only')}</div>
      <p class="ui-muted" data-f2-count>${n} line${n === 1 ? '' : 's'}${n > shown.length ? `, showing ${shown.length}` : ''}. L10 / L15: how often he cleared the line in his last 10 / 15 bench games (starters: games); Bench: this season's bench games. Under 10 games is a small sample.</p>
      ${n ? `<div class="f2-tw">${T}</div>` : U.empty('No line matches these filters.')}
      ${n > shown.length ? `<button type="button" class="ui-ghost sm" data-f2-more="1">Show ${Math.min(PAGE, n - shown.length)} more</button>` : ''}`}`;
  }
  function bettorHTML(B) {
    const prof_ = safeUrl(B.profile, 'profile'), x = xHandle(B.x), r = B.record || {}, bd = B.board || {};
    const lg = Object.entries(r.leagues || {}).filter(([, v]) => num(v) && v > 0).sort((a, b) => b[1] - a[1]);
    const rank = (o, l) => (o && num(o.rank) ? `${l} #${o.rank}${num(o.pnl) ? ` (${money(o.pnl)})` : ''}` : null);
    const ranks = [rank(bd.month, 'Month'), rank(bd.all, 'All time')].filter(Boolean);
    const won = num(r.won) && num(r.n) && r.n > 0 ? Math.round(r.won / r.n * 100) : null;
    const openRows = arr(B.open).filter(Boolean).slice(0, 8).map(o => {
      const u = safeUrl(o.url, 'pm'), g = o.gid && SB.gameById ? SB.gameById(o.gid) : null;
      return `<li class="f2-op"><div class="f2-opt"><b>${esc(o.outcome)}</b> <span>${esc(o.title)}</span></div>
        <div class="f2-opm">${esc(LEAGUE[o.league] || String(o.league || '').toUpperCase())} · bought at ${cents(o.avg)}, now ${cents(o.now)} · ${esc(bucket(o.stake))}${o.end ? ` · ends ${esc(shortDate(o.end))}` : ''}</div>
        <div class="ui-row">${u ? ext(u, 'On Polymarket', `${o.title}: ${o.outcome} on Polymarket`) : ''}${g ? `<button type="button" class="ui-link" data-open="${esc(g.id)}">Open game</button>` : ''}</div></li>`;
    });
    const combos = arr(B.combos).filter(c => c && arr(c.legs).length).map(c => {
      const u = safeUrl(c.url, 'pm');
      return `<li class="f2-op"><div class="f2-opt"><b>${arr(c.legs).length}-leg parlay</b> <span>${arr(c.legs).map(l => `${esc(l.outcome)} (${esc(l.title)})`).join(' + ')}</span></div>
        <div class="f2-opm">bought at ${cents(c.avg)} · ${esc(bucket(c.stake))}</div>${u ? `<div class="ui-row">${ext(u, 'On Polymarket', 'This parlay on Polymarket')}</div>` : ''}</li>`;
    });
    return `<article class="ui-card f2-bet" data-f2-bettor="${esc(B.wallet || '')}">
      <div class="f2-bh"><div class="f2-bn">${esc(B.name || 'Unnamed')}</div>${prof_ ? ext(prof_, 'Polymarket profile', `${B.name || 'Bettor'}'s Polymarket profile`) : ''}</div>
      ${x ? `<div class="f2-sub">X: ${esc(x)} (as listed on their Polymarket profile)</div>` : ''}
      ${U.tiles([['Settled bets', num(r.n) ? String(r.n) : '—'], ['Won', won == null ? '—' : `${won}%`], ['Return', num(r.roi) ? `${r.roi >= 0 ? '+' : ''}${Math.round(r.roi * 100)}%` : '—', num(r.roi) && r.roi > 0], ['Profit', money(r.pnl)]])}
      <div class="f2-sub">${lg.length ? lg.map(([k, v]) => `${esc(LEAGUE[k] || k.toUpperCase())} ${esc(v)}`).join(' · ') : ''}${ranks.length ? `${lg.length ? ' · ' : ''}Polymarket sports board: ${esc(ranks.join(', '))}` : ''}</div>
      ${B.why || (num(r.n) && r.n < 50) ? `<p class="why">${esc(B.why || '')}${num(r.n) && r.n < 50 && !/small sample/i.test(String(B.why || '')) ? `${B.why ? ' ' : ''}(under 50 settled bets: a small sample)` : ''}</p>` : ''}
      <div class="ui-lbl">Open picks, today and tomorrow</div>
      ${openRows.length ? `<ul class="f2-ops">${openRows.join('')}</ul>` : '<p class="ui-muted">No open picks in our leagues today or tomorrow.</p>'}
      ${combos.length ? `<div class="ui-lbl">Open Polymarket parlays</div><ul class="f2-ops">${combos.join('')}</ul>` : ''}
    </article>`;
  }
  function sharpsView() {
    const B = arr(F2.bettors).filter(Boolean), C = arr(F2.copy).filter(Boolean), T = F2.tracked || {}, ex = F2.excluded || {};
    const exTxt = [[ex.marketMakers, 'market makers or high-volume traders'], [ex.fewBets, 'fewer than 30 settled bets in our leagues'], [ex.losing, 'losing money overall or under +3% on money staked in our leagues'], [ex.otherSports, 'mostly other markets'], [ex.unread, "couldn't be read from Polymarket"]]
      .filter(([v]) => num(v) && v > 0).map(([v, l]) => `${v} ${l}`);
    const picks = arr(T.picks).filter(Boolean).slice().sort((a, b) => String(b.day).localeCompare(String(a.day))).slice(0, 15);
    const by = Object.entries(T.byBettor || {}).map(([w, r]) => ({ w, r: r || {}, name: (B.find(b => b.wallet === w) || {}).name || (arr(T.picks).find(p => p && p.wallet === w) || {}).name || (String(w).slice(0, 6) + '…') }))
      .filter(x => num(x.r.n) && x.r.n > 0);
    return `<p class="ui-note" role="note">Sports bettors on Polymarket's public leaderboard with a record in our leagues. We show only what they hold publicly on Polymarket: we never claim a pick they didn't make, never use paid or private picks, and never place bets. Past profit doesn't make the next pick safe.</p>
      ${B.length ? `<div class="f2-grid">${B.map(bettorHTML).join('')}</div>` : U.empty('No bettor passed the checks today (enough settled bets in our leagues, a positive return there and on Polymarket overall, not a market maker or high-volume trader).')}
      <h2 class="f2-h2">Copy: sides 2+ of them hold</h2>
      ${C.length ? `<ul class="f2-ops f2-copy">${C.map(c => { const u = safeUrl(c.url, 'pm'), g = c.gid && SB.gameById ? SB.gameById(c.gid) : null; return `<li class="f2-op ui-card"><div class="f2-opt"><b>${esc(c.outcome)}</b> <span>${esc(c.title)}</span></div>
        <div class="f2-opm">${esc(LEAGUE[c.league] || String(c.league || '').toUpperCase())} · held by ${esc(arr(c.holders).join(', '))} · bought at ${cents(c.avg)} on average, now ${cents(c.now)}</div>
        <div class="ui-row">${u ? ext(u, 'On Polymarket', `${c.title}: ${c.outcome} on Polymarket`) : ''}${g ? `<button type="button" class="ui-link" data-open="${esc(g.id)}">Open game</button>` : ''}</div></li>`; }).join('')}</ul>` : '<p class="ui-muted">No side is held by two or more of them right now.</p>'}
      <h2 class="f2-h2">Our tracking${T.since ? ` since ${esc(dayName(T.since))}` : ''}</h2>
      <p class="ui-muted">Their open picks are added once when we see them and settled from Polymarket's results: our own record of following them, kept 30 days. A few weeks is a small sample.</p>
      ${by.length ? U.tiles(by.map(x => { const v = num(x.r.void) ? x.r.void : 0, o = num(x.r.n) ? x.r.n - (x.r.won || 0) - (x.r.lost || 0) - v : 0; return [x.name, `${x.r.won || 0}-${x.r.lost || 0}${v > 0 ? ` (${v} void)` : ''}${o > 0 ? ` (${o} open)` : ''}`]; })) : ''}
      ${picks.length ? `<ul class="f2-trk">${picks.map(p => `<li><span class="f2-tr ${p.res === true ? 'good' : p.res === false ? 'bad' : ''}">${p.res === true ? '✓ won' : p.res === false ? '✗ lost' : p.res === 'void' ? 'void' : 'open'}</span><span>${esc(shortDate(p.day))} · ${esc(p.name)}: <b>${esc(p.outcome)}</b> (${esc(p.title)}) at ${cents(p.price)}</span></li>`).join('')}</ul>` : '<p class="ui-muted">Nothing tracked yet.</p>'}
      ${exTxt.length ? `<h2 class="f2-h2">Left out</h2><p class="ui-muted" data-f2-excluded>From the leaderboard: ${esc(exTxt.join(', '))}.</p>` : ''}
      ${arr(F2.notes).length ? `<h2 class="f2-h2">Notes</h2>${arr(F2.notes).map(n => `<p class="note">${esc(n)}</p>`).join('')}` : ''}`;
  }
  function playsView() {
    const P = arr(F2.plays).filter(x => x && x.player);
    const ppl = [...index().byPlayer.keys()].filter(k => prof(k)).sort((a, b) => String(prof(a).name).localeCompare(String(prof(b).name)));
    return `${P.length ? `<div class="f2-grid f2-plays">${P.map(x => { const pr = prof(x.player) || {}; return `<article class="ui-card f2-play">
        <div class="f2-lt"><button type="button" class="f2-pl" data-f2-player="${esc(x.player)}">${esc(pr.name || x.player)}</button><span class="f2-sub">${esc(pr.team || '')}</span></div>
        <div class="f2-sub">${esc(shortDate(x.date))} vs ${esc(x.opp)} · ${x.start ? 'started' : 'off the bench'} · ${esc(x.min)} min</div>
        <div class="f2-pline"><span><b>${esc(x.pts)}</b> pts</span><span><b>${esc(x.reb)}</b> reb</span><span><b>${esc(x.ast)}</b> ast</span></div>
        ${arr(x.tags).length ? `<div class="ui-row">${arr(x.tags).map(t => `<span class="ui-badge">${esc(t)}</span>`).join('')}</div>` : ''}</article>`; }).join('')}</div>`
      : U.empty('No box scores from the last 3 days in the file.')}
      ${ppl.length ? `<h2 class="f2-h2">Profiles: players we priced today</h2><div class="f2-chips">${ppl.map(k => `<button type="button" class="f2-chip" data-f2-player="${esc(k)}">${esc(prof(k).name)} <small>${esc(prof(k).team)}</small></button>`).join('')}</div>` : ''}`;
  }
  // a player's profile (sheet)
  function profileHTML(k) {
    const P = prof(k); if (!P) return `<h2>Player</h2>${U.empty('This player is not in today\'s file.')}`;
    const a = P.avg || {}, b = P.bench || {}, log = arr(P.log).filter(r => Array.isArray(r) && r.length >= 8), lines = (index().byPlayer.get(k) || []).slice().sort((x, y) => (x.stat < y.stat ? -1 : x.stat > y.stat ? 1 : x.line - y.line));
    const f = x => (num(x) ? (Number.isInteger(x) ? String(x) : x.toFixed(1)) : '—'), s = statusOf({ player: k }) || statusOf(lines.find(L => L.status));
    const mins = log.map(r => +r[4] || 0), B = log.filter(r => !+r[3]).map(r => +r[4]), l5 = B.slice(-5);
    const trend = B.length >= 6 && num(b.min) && b.min > 0 ? (() => { const m5 = l5.reduce((x, y) => x + y, 0) / l5.length, d = m5 / b.min - 1; return Math.abs(d) < 0.1 ? `Bench minutes steady: ${Math.round(m5)} in his last 5 vs ${Math.round(b.min)} on the season.` : `Bench minutes ${d > 0 ? 'up' : 'down'}: ${Math.round(m5)} in his last 5 vs ${Math.round(b.min)} on the season.`; })() : '';
    return `<div class="f2-sheet" data-f2-profile="${esc(k)}"><div class="ui-kick">${esc(P.team)}${P.pos ? ' · ' + esc(P.pos) : ''} · player profile</div><h2 class="f2-sh">${esc(P.name)}</h2>
      ${s ? `<p class="ui-note" role="note">Listed ${esc(s)} on the injury report: ${s === 'out' || s === 'doubtful' ? 'no lines for him today.' : s === 'probable' ? 'he is expected to play, so his lines can still be in a parlay; check before you bet.' : 'his lines stay in the table but never in a parlay.'}</p>` : ''}
      <div class="ui-lbl">Season line</div>
      ${U.tiles([['Games', f(P.gp)], ['Starts', f(P.starts)], ['Min', f(a.min)], ['Pts', f(a.pts)], ['Reb', f(a.reb)], ['Ast', f(a.ast)]])}
      <div class="ui-lbl" style="margin-top:12px">Bench vs all games</div>
      <div class="ui-tablewrap"><table class="ui-table f2-mini"><thead><tr><th scope="col"></th><th scope="col">GP</th><th scope="col">Min</th><th scope="col">Pts</th><th scope="col">Reb</th><th scope="col">Ast</th></tr></thead>
        <tbody><tr><td>All games</td><td>${f(P.gp)}</td><td>${f(a.min)}</td><td>${f(a.pts)}</td><td>${f(a.reb)}</td><td>${f(a.ast)}</td></tr><tr><td>Off the bench</td><td>${f(b.gp)}</td><td>${f(b.min)}</td><td>${f(b.pts)}</td><td>${f(b.reb)}</td><td>${f(b.ast)}</td></tr></tbody></table></div>
      ${num(P.gp) && P.gp < 10 ? '<p class="note">Fewer than 10 games: a small sample.</p>' : ''}
      ${mins.length ? `<div style="margin-top:12px">${U.gameLog({ title: `Minutes, last ${mins.length} games`, summary: trend ? trend.split(':')[0] : '', vals: mins, labels: log.map((r, i) => ((log.length - 1 - i) % 3 === 0 ? shortDate(r[0]) : '')) })}</div>${trend ? `<p class="ui-muted">${esc(trend)}</p>` : ''}` : ''}
      <div class="ui-lbl" style="margin-top:12px">Last ${log.length} games</div>
      <div class="ui-tablewrap"><table class="ui-table f2-mini"><thead><tr><th scope="col">Date</th><th scope="col">Opp</th><th scope="col">Role</th><th scope="col">Min</th><th scope="col">Pts</th><th scope="col">Reb</th><th scope="col">Ast</th></tr></thead>
        <tbody>${log.slice().reverse().map(r => `<tr><td>${esc(shortDate(r[0]))}</td><td>${+r[2] ? 'vs' : '@'} ${esc(r[1])}</td><td>${+r[3] ? 'Start' : 'Bench'}</td><td>${esc(r[4])}</td><td>${esc(r[5])}</td><td>${esc(r[6])}</td><td>${esc(r[7])}</td></tr>`).join('')}</tbody></table></div>
      <div class="ui-lbl" style="margin-top:12px">Lines we priced for him today</div>
      ${lines.length ? `<ul class="f2-plines">${lines.map(L => `<li><span>${esc(lineTxt(L))}${isSneaky(L) ? ' <span class="ui-badge good">★ sneaky</span>' : ''}</span><b>${pct(L.p)}</b><small>${esc(fairOf(L.p))} · L10 ${hitTxt((L.hits || {}).l10)}</small></li>`).join('')}</ul>` : '<p class="ui-muted">No line for him today (not on today\'s slate, or no line between 55% and 95%).</p>'}
      <p class="note">From this season's ESPN box scores. Averages show what happened; they are not projections.</p>
      <button type="button" class="ui-ghost sm" data-f2-close="1" style="margin-top:12px;width:100%">Close</button></div>`;
  }
  function openProfile(k) { if (!F2 || locked()) return false; const P = prof(k); SB.openSheet(profileHTML(k), { label: `${P ? P.name : 'Player'} profile` }); return true; }
  // the button that opened a profile, to focus again when the sheet closes: index.html's closeSheet re-renders #main first, so
  // the opener itself is gone; its replacement is the same player's i-th button in the redrawn view
  let refocus = null;
  const openers = (root, k) => [...root.querySelectorAll('[data-f2-player]')].filter(b => b.getAttribute('data-f2-player') === k);
  const sheetOn = () => { const s = document.getElementById('sheet'); return !!s && s.classList.contains('on'); };
  if (typeof SB.on === 'function') SB.on('rendered', v => { if (v !== KEY) refocus = null; });

  // ---------- render ----------
  const CSS_TXT = `.f2-root{gap:14px}.f2-seg .ui-seg{display:grid;grid-template-columns:1fr 1fr;width:100%;border-radius:18px}.f2-seg .ui-seg button{min-height:40px;border-radius:14px;padding:0 8px;white-space:normal;line-height:1.15}
@media(min-width:700px){.f2-seg .ui-seg{display:inline-flex;width:auto;border-radius:999px}.f2-seg .ui-seg button{border-radius:999px;padding:0 16px}}
.f2-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,380px),1fr));gap:14px;align-items:start}
.f2-card{display:flex;flex-direction:column;gap:10px}.f2-ct{display:flex;justify-content:space-between;align-items:flex-start;gap:10px}.f2-ctt{min-width:0}
.f2-h{font:700 19px/1.2 'Rubik',sans-serif;margin:2px 0 0}.f2-h::before{display:none!important}.f2-h2{font:700 17px/1.25 'Rubik',sans-serif;margin:10px 0 0}
.f2-odds{flex:none;display:flex;flex-direction:column;align-items:flex-end;gap:1px}.f2-odds b{font:800 24px/1 'Rubik',sans-serif;color:var(--acc2)}.f2-odds span{font:700 13px var(--fmono)}.f2-odds small{font:500 11.5px var(--fui);color:#ffffff99}
.f2-legs{list-style:none;margin:0;padding:0;display:flex;flex-direction:column}
.f2-leg{display:flex;gap:10px;padding:10px 0;border-top:1px solid var(--hair)}.f2-lm{flex:1;min-width:0}.f2-ls{flex:none;display:flex;flex-direction:column;align-items:flex-end;gap:4px}
.f2-lt{display:flex;flex-wrap:wrap;align-items:center;gap:6px}.f2-pl{border:0;background:none;padding:0;min-height:40px;color:#fff;font:700 15px var(--fui);cursor:pointer;text-align:left;text-decoration:underline;text-decoration-color:#ffffff40;text-underline-offset:3px;overflow-wrap:anywhere}
.f2-tpl{font-size:13.5px;min-height:32px}.f2-sub{font:500 12.5px/1.4 var(--fui);color:#ffffffa6;overflow-wrap:anywhere}.f2-ln{font:700 15px var(--fui);color:var(--acc2);margin-top:2px}
.f2-ev{display:flex;flex-wrap:wrap;gap:4px 12px;font:500 12px var(--fmono);color:#ffffffb3;margin-top:4px}.f2-ev b{color:#fff}
.f2-nmu{margin-top:6px;padding:6px 10px;border-radius:10px;background:rgba(0,212,146,.1);font:500 12.5px/1.45 var(--fui);color:#c9ffec}
.f2-p{font:800 17px var(--fui)}.f2-fair{font:600 12px var(--fmono);color:#ffffffb3}
.f2-x{width:40px;height:40px;border-radius:10px;border:1px solid var(--hair2);background:rgba(255,255,255,.04);color:#fff;font-size:17px;cursor:pointer}.f2-x[aria-expanded=true]{border-color:var(--acc2);color:var(--acc2)}
.f2-subs{list-style:none;margin:0 0 8px;padding:8px 10px 10px;border:1px dashed var(--hair2);border-radius:12px;background:rgba(255,255,255,.02)}.f2-subhd{font:500 12.5px/1.45 var(--fui);color:#ffffffa6}
.f2-subrow{display:block;width:100%;text-align:left;margin-top:6px;padding:8px 10px;min-height:44px;border:1px solid var(--hair2);border-radius:10px;background:rgba(255,255,255,.03);color:#fff;font:inherit;cursor:pointer}
.f2-subrow:hover{border-color:var(--acc2)}.f2-st{display:flex;justify-content:space-between;gap:8px}.f2-st b{font:600 14px var(--fui);min-width:0;overflow-wrap:anywhere}.f2-sp{flex:none;font:700 12.5px var(--fmono)}
.f2-subrow small{display:block;font:500 12px/1.4 var(--fui);color:#ffffff99}
.f2-act{gap:8px}.f2-simres{display:flex;flex-direction:column;gap:6px;padding:10px 12px;border-radius:14px;border:1px solid var(--hair);background:rgba(255,255,255,.02)}
.f2-simtop{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}.f2-simtop b{font:800 22px 'Rubik',sans-serif;color:var(--acc2)}.f2-simtop span{font:500 12.5px var(--fui);color:#ffffffb3}
.f2-simlegs{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:2px}.f2-simlegs li{display:flex;gap:8px;align-items:baseline;font:500 12.5px var(--fui)}.f2-simlegs li span{flex:1;min-width:0}.f2-simlegs small{color:#ffffff80;font-size:11.5px}
.f2-tw .ui-table td:first-child{white-space:normal;min-width:120px;max-width:40vw}.f2-tw .ui-table td:first-child .pt{white-space:normal}.f2-tw .ui-table td,.f2-tw .ui-table th{padding-left:8px;padding-right:8px}
@media(min-width:700px){.f2-tw .ui-table td:first-child{max-width:none}}.f2-src{font-size:12px}
.f2-filt{gap:10px}.f2-filt .ui-pills{flex-wrap:wrap}.f2-warn{margin:0}
.f2-bet{display:flex;flex-direction:column;gap:8px}.f2-bh{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}.f2-bn{font:700 17px/1.25 'Rubik',sans-serif;min-width:0;overflow-wrap:anywhere}
.f2-a{display:inline-flex;align-items:center;min-height:40px;color:var(--acc2);font:600 13.5px var(--fui);text-decoration:none}.f2-a:hover{text-decoration:underline}
.f2-ops{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}.f2-op{padding:8px 0;border-top:1px solid var(--hair)}.f2-copy .f2-op{padding:12px 14px}
.f2-opt{font:500 14px/1.4 var(--fui);overflow-wrap:anywhere}.f2-opt span{color:#ffffffb3}.f2-opm{font:500 12px/1.4 var(--fui);color:#ffffff99;margin-top:2px;overflow-wrap:anywhere}
.f2-trk{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px}.f2-trk li{display:flex;gap:10px;font:500 13px/1.4 var(--fui);overflow-wrap:anywhere}
.f2-tr{flex:none;min-width:58px;font:700 12px var(--fmono);color:#ffffff99}.f2-tr.good{color:var(--good)}.f2-tr.bad{color:#ff5aa8}
.f2-play{display:flex;flex-direction:column;gap:6px}.f2-pline{display:flex;gap:14px;font:500 13px var(--fui);color:#ffffffb3}.f2-pline b{font:800 20px 'Rubik',sans-serif;color:#fff;margin-right:3px}
.f2-chips{display:flex;flex-wrap:wrap;gap:6px}.f2-chip{min-height:40px;padding:0 12px;border-radius:999px;border:1px solid var(--hair2);background:rgba(255,255,255,.03);color:#fff;font:600 13px var(--fui);cursor:pointer}.f2-chip small{color:#ffffff80;margin-left:4px}
.f2-sheet{display:flex;flex-direction:column;gap:8px}.f2-sh{font:800 22px/1.15 'Rubik',sans-serif;margin:0}.f2-mini td,.f2-mini th{padding:8px 8px}
.f2-plines{list-style:none;margin:0;padding:0;display:flex;flex-direction:column}.f2-plines li{display:flex;align-items:baseline;gap:8px;padding:6px 0;border-top:1px solid var(--hair);font:500 13.5px var(--fui)}.f2-plines li span{flex:1;min-width:0}.f2-plines small{font:500 11.5px var(--fmono);color:#ffffff99}
.f2-load{display:flex;flex-direction:column;gap:10px;align-items:flex-start}
.f2-root .ui-tile .ui-lbl{overflow-wrap:anywhere;text-transform:none}.f2-act [aria-disabled=true]{opacity:.65;cursor:progress}
.f2-sr{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}`;
  function css() { if (!document.getElementById('f2-css')) { const s = document.createElement('style'); s.id = 'f2-css'; s.textContent = CSS_TXT; document.head.appendChild(s); } }
  // goTab params ({view, player}) apply once per goTab call: index.html passes the same object on every later render, and a
  // plain menu click passes a fresh {} (nothing to apply). A player asked for before the file loads opens once it has.
  let seenP = null, wantPlayer = null;
  function render(main, params) {
    css();
    if (params && typeof params === 'object' && Object.keys(params).length && params !== seenP) {
      seenP = params;
      if (VIEWS.some(v => v.k === params.view)) { st.view = params.view; LS.set('f2.view', st.view); }
      if (params.player) wantPlayer = String(params.player);
    }
    if (ST === 'idle' || (ST === 'ok' && Date.now() - AT > 3600e3)) load();
    const head = U.page({ kicker: F2 ? `Fantasy 2.0 · ${dayName(F2.day)}` : 'Fantasy 2.0', title: 'Box-score', accent: 'parlays',
      sub: 'Picks from box scores and public records, never from sportsbook prices: bench players putting up steady numbers, our own lines priced from their games, and sharp bettors\' public Polymarket picks.' });
    if (!F2) {
      main.innerHTML = `<div class="ui-page f2-root" data-f2-state="${ST === 'fail' ? 'fail' : 'loading'}">${head}${ST === 'fail'
        ? `<div class="ui-card f2-load" role="alert"><b>Fantasy 2.0's data didn't load.</b><p class="ui-muted">The file with today's bench lines, parlays and bettors (fantasy2.json) couldn't be read, so nothing is shown rather than an empty tab. It is written each morning by about 4 AM Pacific.</p><button type="button" class="ui-cta sm" data-f2-retry="1">Try again</button></div>`
        : '<div class="ui-empty" aria-busy="true">Loading Fantasy 2.0…</div>'}</div>`;
      return;
    }
    if (wantPlayer) { const k = wantPlayer; wantPlayer = null; if (!locked()) setTimeout(() => openProfile(k), 0); }
    const t = today(), stale = F2.day && F2.day < t;
    const body = st.view === 'books' ? booksView() : st.view === 'sharps' ? sharpsView() : st.view === 'plays' ? playsView() : benchView();
    main.innerHTML = `<div class="ui-page f2-root" data-f2-state="ok" data-f2-view="${esc(st.view)}">${head}
      ${stale ? `<p class="ui-note f2-warn" role="note">These are ${esc(dayName(F2.day))}'s lines; today's file hasn't arrived yet (the morning run writes it by about 4 AM Pacific).</p>` : ''}
      <div class="f2-seg">${U.seg(VIEWS, st.view, 'f2-view')}</div>
      ${body}
      <p class="ui-muted f2-src">Source: ${esc(F2.source || 'ESPN box scores, the injury report, Polymarket (public)')}. Box scores through ${esc(dayName(F2.asOf))}${F2.updated ? `; written ${esc(new Date(F2.updated).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}` : ''}. Chances are estimates, never guarantees.</p></div>`;
    if (refocus && !sheetOn()) { const r = refocus; refocus = null; const el = openers(main, r.k)[r.i] || openers(main, r.k)[0]; if (el) { try { el.focus({ preventScroll: true }); } catch (e) { /* focus is a nicety */ } } }
  }
  const attrSel = (a, v) => `[${a}="${String(v).replace(/["\\]/g, '\\$&')}"]`;
  function rerender(sel) {
    const y = window.scrollY; SB.render(); window.scrollTo(0, y);
    if (sel) { try { const el = document.querySelector('#main .f2-root ' + sel); if (el) el.focus({ preventScroll: true }); } catch (e) { /* focus is a nicety */ } }
  }

  // ---------- events ----------
  document.addEventListener('click', e => {
    const t = e.target.closest && e.target.closest('button'); if (!t) return;
    const inRoot = !!t.closest('.f2-root'), inSheet = !!t.closest('.f2-sheet');
    if (!inRoot && !inSheet) return;
    if (inSheet) { if (t.hasAttribute('data-f2-close')) SB.closeSheet(); return; }
    if (t.hasAttribute('data-f2-retry')) { ST = 'idle'; load(); SB.render(); return; }
    if (!F2) return;
    const seg = t.getAttribute('data-ui-seg');
    if (seg && seg.startsWith('f2-view|')) { const v = seg.split('|')[1]; if (VIEWS.some(x => x.k === v)) { st.view = v; LS.set('f2.view', v); rerender(attrSel('data-ui-seg', seg)); } return; }
    if (seg && seg.startsWith('f2-only|')) { st.only = seg.split('|')[1] === 'sneaky' ? 'sneaky' : 'all'; st.shown = PAGE; rerender(attrSel('data-ui-seg', seg)); return; }
    const pill = t.getAttribute('data-ui-pill');
    if (pill && pill.startsWith('f2-stat|')) { const k = pill.split('|')[1]; st.stat = STATS[k] ? k : 'all'; st.shown = PAGE; rerender(attrSel('data-ui-pill', pill)); return; }
    const so = t.getAttribute('data-ui-sort');
    if (so && so.startsWith('f2-tab|')) { const k = so.split('|')[1]; st.sort = st.sort.k === k ? { k, dir: -st.sort.dir } : { k, dir: k === 'name' ? 1 : -1 }; rerender(attrSel('data-ui-sort', so)); return; }
    if (t.hasAttribute('data-f2-more')) { const n0 = st.shown; st.shown += PAGE; rerender(); const r = document.querySelectorAll('#main .f2-root .ui-table tbody tr')[n0]; const b = r && r.querySelector('button'); if (b) b.focus(); return; }
    if (t.hasAttribute('data-f2-player')) { const k = t.getAttribute('data-f2-player'), i = openers(document.getElementById('main'), k).indexOf(t); if (openProfile(k)) refocus = { k, i: Math.max(0, i) }; return; }
    if (t.hasAttribute('data-f2-swap')) {
      const [pid, i] = t.getAttribute('data-f2-swap').split('|'), s = SW[pid] || (SW[pid] = { legs: cur(pid), hist: [], open: -1 });
      for (const k in SW) if (k !== pid) SW[k].open = -1;
      s.open = s.open === +i ? -1 : +i; rerender(attrSel('data-f2-swap', `${pid}|${i}`)); return;
    }
    if (t.hasAttribute('data-f2-pick')) {
      const v = t.getAttribute('data-f2-pick'), a = v.indexOf('|'), b = v.indexOf('|', a + 1), pid = v.slice(0, a), i = +v.slice(a + 1, b), id = v.slice(b + 1);
      if (!swapTo(pid, i, id)) SB.toast('That swap no longer keeps the parlay\'s rules.');
      rerender(attrSel('data-f2-swap', `${pid}|${i}`)); return;
    }
    if (t.hasAttribute('data-f2-undo')) { const pid = t.getAttribute('data-f2-undo'); undo(pid); rerender(attrSel('data-f2-sim', pid)); return; }
    if (t.hasAttribute('data-f2-sim')) { const pid = t.getAttribute('data-f2-sim'); if (!simBusy(pid)) runSim(pid); return; }
    if (t.hasAttribute('data-f2-save')) { save(t.getAttribute('data-f2-save')); return; }
    if (t.hasAttribute('data-f2-build')) { if (!openBuilder(cur(t.getAttribute('data-f2-build')))) SB.toast('These legs can no longer go to the builder (a game may have started).'); }
  });
  document.addEventListener('change', e => {
    const s = e.target; if (!s || !s.matches || !s.matches('.f2-root select[data-ui-select="f2-team"]')) return;
    st.team = s.value === 'all' || index().teams.includes(s.value) ? s.value : 'all'; st.shown = PAGE; rerender('select[data-ui-select="f2-team"]');
  });

  SB.registerTab({ key: KEY, label: 'Fantasy 2.0', render });
  // read-only hooks for tests
  window.__f2 = {
    get data() { return F2; }, get status() { return ST; }, get state() { return { ...st, sort: { ...st.sort } }; }, N_SIM,
    reload() { ST = 'idle'; F2 = null; IX = null; load(); },
    cur, orig, subsFor, rulesOk, swapTo, undo, runSim, get sims() { return SIM; }, gamesFor, builderLegs, openBuilder, saveLegs, isSneaky: id => isSneaky(lineOf(id)), flagged: id => flagged(lineOf(id)), safeUrl,
  };
})();
