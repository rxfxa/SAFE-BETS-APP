// grades.js: the "four reads" on a player prop, shared by the Prop Analyzer, Insights and Prop Explorer (owner, 2026-12-10:
// copy the way propseason.com shows each prop: a matchup grade, the projection, the hit-rate history and a plain read).
//   SB.grades.need(onReady)                 load season.json once (SB.season, the shared copy); onReady runs when it arrives
//   SB.grades.status()                      'idle' | 'loading' | 'ok' | 'none'
//   SB.grades.grade({sp, opp, oppName, pos, stat, under})
//        the defense he faces, graded A+ to C- for this stat: what that team allowed a game to his position group, ranked
//        against every other team (A = gives up the most, so the softest spot for an over; reversed for an under). Returns
//        {letter, tier: 'a'|'b'|'c', rank, of, allowed, league, games, group, why} or null (no box scores, unmapped team, soccer).
//   SB.grades.hist(rows, hit, complete)     rows oldest first [{v}]; hit(v) -> bool. {streak: {n, hit}, cells: [{k, label, h, n}]}
//                                           cells: STREAK · L5 · L10 · L20 · SEASON (or LOGGED when the log is not the whole season)
//   SB.grades.read(o)                       the plain read: one paragraph built by fixed rules from the other three reads
// Grades come only from the box scores in season.json (NFL / college: every game; NBA / NHL: each player's last 15 games, so the
// last 28 days are used; soccer is not graded because the feed's club codes differ from ESPN's).
(function () {
  const SB = window.SB;
  if (!SB || !(SB.version >= 2) || !SB.engine) { console.warn('grades.js: window.SB v2 API not found'); return; }
  const E = SB.engine;
  const num = x => typeof x === 'number' && isFinite(x);
  const f1 = x => (num(x) ? (Math.round(x * 10) / 10).toFixed(1) : '—');
  const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  const LETTERS = ['A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-'];
  const WINDOW = { nba: 28, nhl: 28 };   // days; these logs hold each player's last 15 games only
  const MINGAMES = 3;
  const WORD = { pts: 'points', reb: 'rebounds', ast: 'assists', rec: 'catches', ryd: 'rushing yards', recyd: 'receiving yards', pyd: 'passing yards', td: 'touchdowns', hpts: 'points', sog: 'shots on goal', g: 'goals', a: 'assists' };
  const GROUPN = { QB: 'quarterbacks', RB: 'running backs', WR: 'wide receivers', TE: 'tight ends', G: 'guards', F: 'forwards', C: 'centers', FWD: 'forwards', D: 'defensemen', ALL: 'all players' };

  let RAW = null, ST = 'idle';
  const waiting = [];
  function need(onReady) {
    if (onReady && ST !== 'ok' && ST !== 'none') waiting.push(onReady);
    if (ST !== 'idle') return;
    ST = 'loading';
    Promise.resolve(typeof SB.season === 'function' ? SB.season() : null)
      .then(d => { RAW = d && d.sports ? d.sports : null; ST = RAW ? 'ok' : 'none'; })
      .catch(() => { RAW = null; ST = 'none'; })
      .then(() => { CACHE.clear(); while (waiting.length) { try { waiting.shift()(); } catch (e) { /* a screen's redraw */ } } });
  }

  // ---------- team abbreviations: feed -> ESPN (season.json) ----------
  function espnOf(sp, abbr, name) {
    const S = RAW && RAW[sp]; if (!S) return null;
    const teams = S.teams && !Array.isArray(S.teams) ? S.teams : {};
    const keys = Object.keys(teams); if (!keys.length) return null;
    const last = s => { const a = E.nameKey(s).split('-'); return a[a.length - 1]; };
    if (teams[abbr] && (!name || last(teams[abbr]) === last(name))) return abbr;
    const nk = E.nameKey(name || '');
    if (nk) {
      const exact = keys.filter(k => E.nameKey(teams[k]) === nk); if (exact.length === 1) return exact[0];
      const pre = keys.filter(k => { const t = E.nameKey(teams[k]); return t.length > 4 && (t.startsWith(nk) || nk.startsWith(t)); });
      if (pre.length === 1) return pre[0];
    }
    return null;
  }

  // ---------- position groups ----------
  function groupOf(sp, pos, stat) {
    pos = String(pos || '').toUpperCase();
    if (sp === 'nfl' || sp === 'ncaaf') {
      if (stat === 'pyd') return 'QB';
      return ['QB', 'RB', 'WR', 'TE'].includes(pos) ? pos : null;
    }
    if (sp === 'nba') return ['G', 'F', 'C'].includes(pos) ? pos : pos.includes('C') ? 'C' : pos.includes('F') ? 'F' : pos.includes('G') ? 'G' : null;
    if (sp === 'nhl') return pos === 'D' ? 'D' : ['C', 'LW', 'RW', 'F', 'L', 'R'].includes(pos) ? 'FWD' : null;
    return null;
  }

  // ---------- what each defense allowed: per (sport, group, stat) ----------
  const CACHE = new Map();
  function table(sp, grp, stat) {
    const ck = sp + '|' + grp + '|' + stat;
    if (CACHE.has(ck)) return CACHE.get(ck);
    const S = RAW && RAW[sp]; let out = null;
    if (S && Array.isArray(S.players)) {
      const fi = {}; (S.fields || []).forEach((f, i) => { fi[f] = 3 + i; });
      const val = r => (stat === 'td' ? (+r[fi.rtd] || 0) + (+r[fi.ctd] || 0) : stat === 'hpts' ? (+r[fi.g] || 0) + (+r[fi.a] || 0) : fi[stat] != null ? +r[fi[stat]] : NaN);
      if (stat === 'td' ? fi.rtd != null : stat === 'hpts' ? fi.g != null : fi[stat] != null) {
        let maxD = '';
        for (const P of S.players) for (const r of P.log || []) if (Array.isArray(r) && String(r[0]) > maxD) maxD = String(r[0]);
        const w = WINDOW[sp], cut = w && maxD ? new Date(Date.parse(maxD + 'T00:00:00Z') - w * 864e5).toISOString().slice(0, 10) : '';
        const games = new Map(), sums = new Map();
        for (const P of S.players) {
          const g = groupOf(sp, P.pos, stat);
          for (const r of P.log || []) {
            if (!Array.isArray(r) || !r[1]) continue;
            const d = String(r[0]); if (cut && d < cut) continue;
            const o = String(r[1]), gk = o + '|' + d;
            if (!games.has(o)) games.set(o, new Set());
            games.get(o).add(d);
            if (g !== grp) continue;
            const v = val(r); if (num(v)) sums.set(gk, (sums.get(gk) || 0) + v);
          }
        }
        const rows = [];
        for (const [o, ds] of games) {
          if (ds.size < MINGAMES) continue;
          let s = 0; for (const d of ds) s += sums.get(o + '|' + d) || 0;
          rows.push({ o, avg: s / ds.size, n: ds.size });
        }
        if (rows.length >= 6) {
          const league = rows.reduce((a, r) => a + r.avg, 0) / rows.length;
          out = { rows: rows.sort((a, b) => b.avg - a.avg || (a.o < b.o ? -1 : 1)), league, cut };
        }
      }
    }
    CACHE.set(ck, out);
    return out;
  }

  function grade(o) {
    if (ST !== 'ok' || !o || o.sp === 'soccer') return null;
    const grp = groupOf(o.sp, o.pos, o.stat); if (!grp) return null;
    const opp = espnOf(o.sp, o.opp, o.oppName); if (!opp) return null;
    const T = table(o.sp, grp, o.stat); if (!T) return null;
    const i = T.rows.findIndex(r => r.o === opp); if (i < 0) return null;
    const n = T.rows.length, rank = o.under ? n - i : i + 1, r = T.rows[i];
    const idx = Math.min(8, Math.floor((rank - 1) / n * 9));
    const letter = LETTERS[idx], tier = idx < 3 ? 'a' : idx < 6 ? 'b' : 'c';
    const word = WORD[o.stat] || o.stat, gname = GROUPN[grp] || grp;
    const most = o.under ? 'fewest' : 'most';
    const span = T.cut ? 'over the last 4 weeks' : 'this season';
    const why = `${opp} allow ${f1(r.avg)} ${word} a game to ${gname}, the ${ord(rank)} ${most} of ${n} teams ${span} (league average ${f1(T.league)}; ${r.n} games).`;
    return { letter, tier, rank, of: n, allowed: r.avg, league: T.league, games: r.n, group: grp, opp, why };
  }

  // ---------- the hit-rate history ----------
  function hist(rows, hit, complete) {
    rows = (rows || []).filter(r => r && num(r.v));
    const res = rows.map(r => !!hit(r.v));
    let s = 0; const last = res[res.length - 1];
    for (let i = res.length - 1; i >= 0 && res[i] === last; i--) s++;
    const cell = (k, label, xs) => ({ k, label, h: xs.filter(Boolean).length, n: xs.length });
    const cells = [{ k: 'streak', label: 'Streak', h: last ? s : 0, n: s, streak: res.length ? (last ? s : -s) : null }];
    for (const N of [5, 10, 20]) if (res.length >= N || (N === 5 && res.length)) cells.push(cell('l' + N, 'L' + N, res.slice(-N)));
    if (res.length) cells.push(cell('all', complete ? 'Season' : 'Logged', res));
    return { streak: res.length ? { n: s, hit: last } : null, cells, n: res.length };
  }

  // ---------- the read: fixed rules, no AI ----------
  // o: {name, word, lineTxt, under, td, grade, proj, unit, P, hist}
  function read(o) {
    const parts = [], first = String(o.name || 'He').split(' ').slice(-1)[0];
    const G = o.grade, H = o.hist, side = o.td ? 'a touchdown' : `the ${o.under ? 'under' : 'over'} ${o.lineTxt}`;
    let sig = [];
    if (G) {
      const tough = G.letter === 'C-';
      parts.push(G.tier === 'a' ? `The matchup is a soft spot (${G.letter}): ${G.why}` : G.tier === 'b' ? `The matchup is about average (${G.letter}): ${G.why}` : tough ? `The matchup is a tough spot (${G.letter}): ${G.why}` : `The matchup gives no edge (${G.letter}): ${G.why}`);
      sig.push(G.tier === 'a' ? 1 : tough ? -1 : 0);   // grey C / C+ = no edge, not a strike against it
    } else parts.push('No matchup grade: the app\'s box scores don\'t cover this defense well enough.');
    if (num(o.P)) {
      const pr = num(o.proj) ? `projects ${o.td ? (Math.round(o.proj * 100) / 100).toFixed(2) : f1(o.proj)} ${o.unit} and ` : '';
      parts.push(`The model ${pr}gives ${side} a ${Math.round(o.P * 100)}% chance (an estimate, not a promise).`);
      sig.push(o.P >= 0.6 ? 1 : o.P < 0.45 ? -1 : 0);
    }
    const c10 = H && (H.cells.find(c => c.k === 'l10') || H.cells.find(c => c.k === 'l5'));
    if (c10 && c10.n) {
      const st = H.streak && H.streak.n >= 2 ? ` and has ${H.streak.hit ? 'cleared' : 'missed'} it ${H.streak.n} games running` : '';
      parts.push(`${first} cleared this line in ${c10.h} of his last ${c10.n}${st}${c10.n < 5 ? ' (a small sample)' : ''}.`);
      const r = c10.h / c10.n; sig.push(r >= 0.6 ? 1 : r < 0.4 ? -1 : 0);
    } else parts.push('He has no recent box scores in the app, so there is no history against this line.');
    const pos = sig.filter(x => x > 0).length, neg = sig.filter(x => x < 0).length;
    if (sig.length >= 3 && pos === sig.length) parts.push('All three reads point the same way. That is the strongest case these numbers make, and props like this still miss.');
    else if (sig.length >= 3 && neg === sig.length) parts.push('All three reads point against it.');
    else if (pos && neg) parts.push('The reads disagree, so treat it as a closer call than the model chance alone suggests.');
    else parts.push('Nothing here stands out strongly either way.');
    return parts.join(' ');
  }

  SB.grades = { need, status: () => ST, grade, hist, read, espnOf, groupOf, _table: table, LETTERS };
})();
