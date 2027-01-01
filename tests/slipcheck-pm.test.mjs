// Slip Check + Parlay Wizard, Polymarket lines (owner, 2027-01-01: "check whether the players can be bet on ... for Polymarket",
// after Julian Champagnie 8+ rebounds showed "Yes –" on Polymarket). A Polymarket slip gets every player leg checked against the
// Polymarket snapshot: a line with no price is flagged, said in the verdict and reasons, and the recommended changes offer only
// lines Polymarket prices. The Wizard builds, with "Polymarket lines only" on (the default), use only priced lines.
// Run: node tests/slipcheck-pm.test.mjs. Pinned: the 2027-01-01 feed, polymarket.json of that morning trimmed to SAS @ WAS
// (Champagnie's only priced rebounds line was 6+, i.e. O/U 5.5), that day's nbaroles.json and season.json (SA and WSH only).
import { open, check, done } from './lib/harness.mjs';

const { page, errors, browser } = await open({
  tab: 'slipcheck', clock: '2027-01-01T18:00:00Z',
  pins: { 'data.json': 'data-2027-01-01.json', 'polymarket.json': 'polymarket-2027-01-01.json', 'nbaroles.json': 'nbaroles-2027-01-01.json',
    'season.json': 'season-2027-01-01-sas-was.json', 'injuries.json': null, 'playerform.json': null, 'nbalast4.json': null },
});
const GID = 'nba-WAS-SAS-2027-01-01';
await page.waitForFunction(gid => window.__slipcheck && window.__polymarket && window.__polymarket.PM && SB.gameById && SB.gameById(gid)
  && (SB.DATA.players || []).some(p => p.gid === gid && p.name === 'Julian Champagnie' && p.stat === 'reb'), GID, { timeout: 30000 });

const EV = { sport: 'nba', event: 'San Antonio Spurs @ Washington Wizards', odds: '' };
const LEGS = [
  { ...EV, market: 'player_rebounds', pick: 'Julian Champagnie 8+', sel: 'Yes', side: 'over', line: 8 },
  { ...EV, market: 'player_rebounds', pick: 'Dylan Harper 6+', sel: 'Yes', side: 'over', line: 6 },
  { ...EV, market: 'player_points', pick: 'Devin Vassell 12+', sel: 'Yes', side: 'over', line: 12 },
  { ...EV, market: 'moneyline', pick: 'San Antonio Spurs', sel: 'Spurs', side: '', line: '' },
  { ...EV, market: 'player_pra', pick: 'Victor Wembanyama 40+ points + rebounds + assists', sel: 'Yes', side: 'over', line: 40 },
  { ...EV, market: 'player_rebounds', pick: 'Julian Champagnie 6+', sel: 'No', side: 'under', line: 6 },
];
const r = await page.evaluate(({ GID, LEGS }) => {
  const P = window.__polymarket, g = SB.gameById(GID), S = window.__slipcheck;
  const chk = (who, stat, line, side) => { const c = P.propCheck(g, who, stat, line, side); return { state: c.state, player: c.player || null, a: c.q ? c.q.a : null, lines: (c.lines || []).map(l => l.n) }; };
  const pmSlip = { book: 'Polymarket', betType: 'parlay', legs: LEGS, totalOdds: '', stake: 5 };
  const A = S.analyze(pmSlip), D = S.analyze({ ...pmSlip, book: 'DraftKings' }), C = S.analyze({ ...pmSlip, book: '', legs: LEGS.map(L => ({ ...L, odds: '40¢' })) });
  const R = S.recommendations(A);
  const html = S.pmHTML(A);
  // the page itself: put the slip in the tab and draw it
  const st = S.state; st.slip = pmSlip; st.A = A; st.phase = 'read'; SB.render();
  const sec = document.querySelector('.sc-pm');
  return {
    champ85: chk('Julian Champagnie', 'reb', 7.5, 'O'), champ55: chk('Julian Champagnie', 'reb', 5.5, 'O'), champNo: chk('Julian Champagnie', 'reb', 5.5, 'U'),
    short: chk('J. Champagnie 8+ rebounds', 'reb', 5.5, 'O'), justin: chk('Justin Champagnie', 'reb', 5.5, 'O'), pra: chk('Victor Wembanyama', 'pra', 39.5, 'O'),
    pm: A.pm, states: A.rows.map(x => (x.pmc ? x.pmc.state : null)), bad: A.pmBad.map(x => x.label || x.text),
    status: A.rows.map(x => x.status), p: A.rows.map(x => x.p), pD: D.rows.map(x => x.p),
    dk: { pm: D.pm, any: D.rows.some(x => x.pmc), html: S.pmHTML(D) }, cents: C.pm,
    opinion: S.opinion(A), not: S.reasons(A).not, can: S.reasons(A).can,
    recs: R.items.map(it => ({ label: it.label, pmBad: !!it.pmBad, opts: it.opts.map(o => o.text) })),
    html, secText: sec ? sec.innerText : null, h2: [...document.querySelectorAll('h2')].map(h => h.textContent).filter(t => /Polymarket check/.test(t)).length,
  };
}, { GID, LEGS });

check('Champagnie 8+ rebounds (O/U 7.5) has no price on Polymarket', r.champ85.state === 'noprice', JSON.stringify(r.champ85));
check('his priced rebounds line is 6+ (O/U 5.5)', r.champ85.lines.includes(6) && !r.champ85.lines.includes(8), JSON.stringify(r.champ85.lines));
check('Champagnie 6+ rebounds is priced, with its buy price', r.champ55.state === 'ok' && r.champ55.a > 0 && r.champ55.a < 1, JSON.stringify(r.champ55));
check('"No" on 6+ reads the No side\'s price', r.champNo.state === 'ok' && Math.abs(r.champNo.a + r.champ55.a - 1) > 0.001 && r.champNo.a > 0.5, JSON.stringify(r.champNo));
check('"J. Champagnie" finds Julian Champagnie', r.short.state === 'ok' && r.short.player === 'Julian Champagnie', JSON.stringify(r.short));
check('Justin Champagnie (out, no lines) is not read as Julian', r.justin.state === 'noplayer' && !r.justin.player, JSON.stringify(r.justin));
check('a stat the snapshot doesn\'t carry is "not checked"', r.pra.state === 'unsupported', JSON.stringify(r.pra));

check('a slip whose book is Polymarket gets the check', r.pm === true);
check('legs: no price / priced / priced / game leg / not checked / priced No', JSON.stringify(r.states) === JSON.stringify(['noprice', 'ok', 'ok', null, 'unsupported', 'ok']), JSON.stringify(r.states));
check('only the Champagnie 8+ leg is flagged', r.bad.length === 1 && /Champagnie/.test(r.bad[0]), JSON.stringify(r.bad));
check('model chances are the same as on a DraftKings slip', r.p.every((p, i) => Math.abs(p - r.pD[i]) < 1e-12), JSON.stringify([r.p, r.pD]));
check('the Champagnie 8+ leg is still priced by the model', r.status[0] === 'matched' && r.p[0] > 0 && r.p[0] < 1, `${r.status[0]} ${r.p[0]}`);
check('a DraftKings slip gets no Polymarket check', r.dk.pm === false && !r.dk.any && r.dk.html === '');
check('odds printed in ¢ mark a Polymarket slip with no book read', r.cents === true);
check('the verdict says the leg has no price on Polymarket', /no price on Polymarket/.test(r.opinion) && /Champagnie/.test(r.opinion), r.opinion);
check('"why it might not" leads with it', /Champagnie/.test(r.not[0] || '') && /no price on Polymarket/.test(r.not[0] || ''), JSON.stringify(r.not));
check('"every player leg has a price" is not claimed', !r.can.some(x => /Every player leg has a price/.test(x)), JSON.stringify(r.can));

const champRec = r.recs.find(x => x.pmBad);
check('the no-price leg gets a recommended change even at 60%+', !!champRec && /Champagnie/.test(champRec.label), JSON.stringify(r.recs));
check('it offers the priced 6+ line with its Polymarket price', !!champRec && champRec.opts.some(t => /^Lower to 6\+ \(Yes \d+¢ on Polymarket\)$/.test(t)), JSON.stringify(champRec && champRec.opts));
check('and removing it', !!champRec && champRec.opts.includes('Remove this leg'), JSON.stringify(champRec && champRec.opts));
const lineOpts = r.recs.flatMap(x => x.opts).filter(t => /^(Lower|Raise|Switch) to/.test(t));
check('every line offered names its Polymarket price', lineOpts.length > 0 && lineOpts.every(t => /on Polymarket\)$/.test(t)), JSON.stringify(lineOpts));
check('no recommended change offers 8+ rebounds', !r.recs.flatMap(x => x.opts).some(t => /\b8\+/.test(t)), JSON.stringify(r.recs));

check('the tab shows a "Polymarket check" section', r.h2 === 1 && !!r.secText, String(r.h2));
check('it marks Champagnie 8+ with ✗ and no price', !!r.secText && /✗ No price on Polymarket for Julian Champagnie 8\+ rebounds/.test(r.secText), r.secText);
check('it marks a priced leg with ✓ and its buy price', !!r.secText && /✓ On Polymarket: Yes \d+¢ to buy, Dylan Harper 6\+ rebounds/.test(r.secText), r.secText);
check('it says the prices are a snapshot to check before buying', !!r.secText && /snapshot/.test(r.secText) && /check the Polymarket app before you buy/.test(r.secText), r.secText);

// ---- the Wizard builds: Polymarket lines only (on by default) vs every line
const w = await page.evaluate(GID => {
  const W = window.__wizard, P = window.__polymarket, g = SB.gameById(GID);
  const priced = new Set();
  for (const pr of (P.pgOf(g).pg.props || [])) priced.add(`${pr.player}|${pr.stat}|${Math.floor(pr.line) + 1}`);
  const on = W.state.pm, legsOn = W.autoLegs().filter(L => L.gid === GID);
  W.state.pm = false; const legsOff = W.autoLegs().filter(L => L.gid === GID); W.state.pm = true;
  const info = L => { const pl = (SB.DATA.players || []).find(p => L.key === `P:${p.id}:${L.n}`); return pl ? `${pl.name}|${pl.stat}|${L.n}` : L.key; };
  return { on, on_: legsOn.map(info), off: legsOff.map(info), pmq: legsOn.map(L => (L.pmq ? L.pmq.a : null)), priced: [...priced] };
}, GID);
check('"Polymarket lines only" is on by default', w.on === true);
check('the Wizard finds legs in SAS @ WAS with every line', w.off.length > 0, JSON.stringify(w.off));
check('with it on, every leg is a line Polymarket prices', w.on_.every(x => w.priced.includes(x)), JSON.stringify(w.on_.filter(x => !w.priced.includes(x))));
check('with it on, every leg carries its Polymarket price', w.pmq.every(a => a > 0 && a < 1), JSON.stringify(w.pmq));
check('with it off, lines Polymarket doesn\'t price can come back', w.off.some(x => !w.priced.includes(x)) || w.off.length >= w.on_.length, JSON.stringify(w.off));
check('no Julian Champagnie 8+ rebounds with it on', !w.on_.includes('Julian Champagnie|reb|8'), JSON.stringify(w.on_));

// the switch on the page: Build, then turn it off
await page.click('[data-hcauto]').catch(() => {});
await page.waitForFunction(() => document.querySelector('[data-hcpm]') && !/Scanning/.test(document.querySelector('#scHits').innerText), null, { timeout: 20000 }).catch(() => {});
const sw1 = await page.getAttribute('[data-hcpm]', 'aria-checked').catch(() => null);
await page.click('[data-hcpm]').catch(() => {});
const sw2 = await page.getAttribute('[data-hcpm]', 'aria-checked').catch(() => null);
const stored = await page.evaluate(() => localStorage.getItem('fm2.wiz.pm') ?? Object.keys(localStorage).filter(k => /wiz\.pm/.test(k)).map(k => localStorage.getItem(k))[0]);
check('the page shows the switch on, and a click turns it off (remembered)', sw1 === 'true' && sw2 === 'false' && /false/.test(String(stored)), `${sw1} → ${sw2}, stored ${stored}`);

check('no page errors', errors.length === 0, errors.join(' | '));
await done(browser);
