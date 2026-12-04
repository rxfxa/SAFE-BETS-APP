// Chat builds several parlays at once (2026-12-04, owner: "build me 5 sets of solid 3 leg parlays they can be any sport and player
// props too", which Chat could not match before) and keeps data use down: a parlay build runs on the app's engine with no AI call
// and no season.json download, opening Chat downloads nothing extra, and a feed refresh re-reads only the games feed.
import { open, check, done } from './lib/harness.mjs';

const seen = [];
const track = p => p.on('request', r => { const u = new URL(r.url()).pathname; if (/\.json$/.test(u)) seen.push(u.slice(1)); });
const settle = page => page.waitForFunction(() => window.__ask && !__ask.state.busy, null, { timeout: 30000 });
async function askQ(page, q) { await page.fill('.ask-input', q); await page.click('.ask-send'); await page.waitForTimeout(30); await settle(page); }
const lastA = page => page.evaluate(() => {
  const m = __ask.state.msgs.filter(x => x.role === 'assistant').pop(), el = [...document.querySelectorAll('.ask-a')].pop();
  const legsOf = c => (c.legs || []).map(L => { const g = SB.gameById(L.gid); return { gid: L.gid, key: L.key, label: L.label, sport: g && g.sport, prop: !SB.marketsFor(g).some(x => x.key === L.key) }; });
  return { text: m.text, note: m.note || '', cards: m.cards.map(c => ({ t: c.t, title: c.title, legs: legsOf(c) })),
    drawn: el ? el.querySelectorAll('.ask-tc').length : 0, drawnLegs: el ? [...el.querySelectorAll('.ask-tc')].map(t => t.querySelectorAll('.leg').length) : [] };
});

const { page, browser, errors } = await open({ width: 390, tab: 'ask', before: track });
try {
  await page.waitForTimeout(600);
  check('opening Chat downloads no season.json', !seen.includes('season.json'), seen.join(','));
  check('opening the app downloads each data file once', seen.filter(f => f !== 'mypicks.json' && f !== 'recs.json').length === new Set(seen.filter(f => f !== 'mypicks.json' && f !== 'recs.json')).size, seen.join(','));
  check('opening the app does not download the tab-only files (form, trends, ufc)', !seen.some(f => /^(form|trends|ufc)\.json$/.test(f)), seen.join(','));

  // 1. the owner's exact request
  seen.length = 0;
  await askQ(page, 'build me 5 sets of solid 3 leg parlays they can be any sport and player props too');
  let A = await lastA(page);
  const P = A.cards.filter(c => c.t === 'parlay');
  check('5 parlay cards', P.length === 5, JSON.stringify(A.cards.map(c => c.title)));
  check('each parlay has 3 legs', P.every(c => c.legs.length === 3), JSON.stringify(P.map(c => c.legs.length)));
  const gids = P.flatMap(c => [...new Set(c.legs.map(l => l.gid))]);
  check('no game is shared between the parlays', gids.length === new Set(gids).size, JSON.stringify(P.map(c => c.legs.map(l => l.gid))));
  check('each parlay has a player prop', P.every(c => c.legs.some(l => l.prop)), JSON.stringify(P.map(c => c.legs.map(l => l.label))));
  check('"any sport": the parlays cover more than one sport', new Set(P.flatMap(c => c.legs.map(l => l.sport))).size >= 2, JSON.stringify(P.map(c => c.legs.map(l => l.sport))));
  check('"solid": every leg is 72%+ on the model', await page.evaluate(() => { const m = __ask.state.msgs.filter(x => x.role === 'assistant').pop();
    return m.cards.every(c => (c.legs || []).every(L => SB.parlayProb([L]).p >= .72 - 1e-9)); }));
  check('the cards are drawn (5 tickets, 3 legs each)', A.drawn === 5 && A.drawnLegs.every(n => n === 3), JSON.stringify(A.drawnLegs));
  check('the answer lists the 5 parlays with chances and fair odds', /5 3-leg parlays/.test(A.text) && [1, 2, 3, 4, 5].every(i => A.text.includes(`**${i}.**`)) && (A.text.match(/fair [+-]\d+/g) || []).length === 5, A.text.slice(0, 300));
  check('built by the engine, no AI, said so', /app's own engine/.test(A.note), A.note);
  check('the parlay build downloads no data files (not season.json)', !seen.length, seen.join(','));
  check('no "couldn\'t match" reply', !/couldn't match/.test(A.text));
  // the 5 cards come back after a reload (saved answers keep up to 9 cards: 5 parlays and 4 others), with no season.json download
  seen.length = 0;
  await page.reload(); await page.waitForFunction(() => window.SB && SB.firstRender && document.querySelector('.ask-a')); await page.waitForTimeout(500);
  const R1 = await page.evaluate(() => { const m = __ask.state.msgs.filter(x => x.role === 'assistant')[0], el = document.querySelector('.ask-a'); return { cards: m.cards.length, drawn: el.querySelectorAll('.ask-tc').length }; });
  check('after a reload the answer still has its 5 parlay cards', R1.cards === 5 && R1.drawn === 5, JSON.stringify(R1));
  check('reopening Chat with only parlay answers saved downloads no season.json', !seen.includes('season.json'), seen.join(','));

  // 2. other wordings
  await askQ(page, 'give me two safe 4-leg nba parlays');
  A = await lastA(page);
  check('"two safe 4-leg nba parlays": 2 cards of 4 NBA legs on different games', A.cards.length === 2 && A.cards.every(c => c.legs.length === 4 && c.legs.every(l => l.sport === 'nba')) &&
    new Set(A.cards.flatMap(c => c.legs.map(l => l.gid))).size === new Set(A.cards[0].legs.map(l => l.gid)).size + new Set(A.cards[1].legs.map(l => l.gid)).size, JSON.stringify(A.cards.map(c => c.legs.map(l => l.label))));
  await askQ(page, 'build me a 3 leg parlay');
  A = await lastA(page);
  check('a single parlay still works (one card, 3 legs)', A.cards.length === 1 && A.cards[0].legs.length === 3, JSON.stringify(A.cards));
  await askQ(page, 'make me a few parlays');
  A = await lastA(page);
  check('"a few parlays" builds 3', A.cards.length === 3, JSON.stringify(A.cards.map(c => c.title)));

  // 3. conditions the builder reads, and honest notes for what it can't do
  const dayOf = gid => page.evaluate(id => SB.engine.dayOf(SB.startMs(SB.gameById(id))), gid);
  await askQ(page, 'build me a same game parlay');
  A = await lastA(page);
  check('"same game parlay": one card, every leg from one game', A.cards.length === 1 && A.cards[0].legs.length >= 2 && new Set(A.cards[0].legs.map(l => l.gid)).size === 1 && /Same game parlay/.test(A.cards[0].title), JSON.stringify(A.cards));
  await askQ(page, 'make me 2 sgps');
  A = await lastA(page);
  check('"2 sgps": two same game parlays on different games', A.cards.length === 2 && A.cards.every(c => new Set(c.legs.map(l => l.gid)).size === 1) && A.cards[0].legs[0].gid !== A.cards[1].legs[0].gid, JSON.stringify(A.cards.map(c => c.title)));
  await askQ(page, 'Build me 3 parlays, one NBA, one NFL, one soccer');
  A = await lastA(page);
  check('"one NBA, one NFL, one soccer": each card is one sport, and a sport that can\'t be built is said', A.cards.every(c => new Set(c.legs.map(l => l.sport)).size === 1) &&
    A.cards.some(c => c.legs[0].sport === 'nba') && A.cards.some(c => c.legs[0].sport === 'soccer') && (A.cards.length === 3 || /No NFL parlay could be built/.test(A.text)), JSON.stringify([A.cards.map(c => c.legs.map(l => l.sport)), A.text.slice(-200)]));
  await askQ(page, 'build me nba and nfl props parlays');
  A = await lastA(page);
  check('"nba and nfl props parlays": legs from those two sports only', A.cards.length >= 1 && A.cards.every(c => c.legs.every(l => l.sport === 'nba' || l.sport === 'nfl')), JSON.stringify(A.cards.map(c => c.legs.map(l => l.sport))));
  await askQ(page, 'build me a parlay without props');
  A = await lastA(page);
  check('"without props": no player legs', A.cards.length === 1 && A.cards[0].legs.every(l => !l.prop), JSON.stringify(A.cards[0] && A.cards[0].legs.map(l => l.label)));
  await askQ(page, 'build me a parlay for tomorrow');
  A = await lastA(page);
  const days = await Promise.all(A.cards.flatMap(c => c.legs.map(l => dayOf(l.gid))));
  check('"for tomorrow": every leg plays tomorrow', A.cards.length === 1 && days.every(d => d === '2026-11-24'), JSON.stringify(days));
  await askQ(page, 'build me 3 solid soccer parlays with player props too');
  A = await lastA(page);
  check('props asked where none qualify: the answer says so, never claims a prop', A.cards.every(c => c.legs.every(l => !l.prop)) && /No player prop cleared the bar/.test(A.text) && !/a player prop in each|has a player prop, as asked/.test(A.text), A.text.slice(-260));
  await askQ(page, 'build me a 3 leg parlay paying +300');
  A = await lastA(page);
  check('a payout asked for: the answer says the builder does not aim at it', /doesn't aim at a payout like \+300/.test(A.text), A.text.slice(-200));
  await askQ(page, 'build me a parlay with Arsenal');
  A = await lastA(page);
  check('"with Arsenal": a leg from the Arsenal game', A.cards.length === 1 && A.cards[0].legs.some(l => /ARS/.test(l.gid)), JSON.stringify(A.cards[0] && A.cards[0].legs.map(l => l.gid)));
  await askQ(page, 'build me a parlay with the Chiefs');
  A = await lastA(page);
  check('a team with no game on the slate is named as not used, never silently dropped', /Not used by the builder: "chiefs"|No open game for/.test(A.text), A.text.slice(-260));
  // 3b. counts, sports per parlay, settings the builder can't mix, days, sports it doesn't cover, follow-ups (review round 3)
  const allGids = () => page.evaluate(() => __ask.state.msgs.filter(m => m.role === 'assistant' && !m.busy).slice(0, -1).flatMap(m => (m.cards || []).filter(c => c.t === 'parlay').flatMap(c => c.legs.map(L => L.gid))));
  const oneGame = c => new Set(c.legs.map(l => l.gid)).size === 1;
  await askQ(page, '2 risky parlays');
  A = await lastA(page);
  check('"2 risky parlays" builds 2 (a risk word between the count and "parlays")', A.cards.length === 2 && /built for a bigger payout/.test(A.text), JSON.stringify(A.cards.map(c => c.title)));
  await askQ(page, 'build me two same game parlays');
  A = await lastA(page);
  check('"two same game parlays" builds 2 same game parlays on 2 games', A.cards.length === 2 && A.cards.every(oneGame) && A.cards[0].legs[0].gid !== A.cards[1].legs[0].gid, JSON.stringify(A.cards.map(c => c.title)));
  await askQ(page, 'build me 1 nba parlay and 2 soccer parlays');
  A = await lastA(page);
  check('"1 nba parlay and 2 soccer parlays": 1 NBA-only card, then 2 soccer-only cards', A.cards.length === 3 && A.cards[0].legs.every(l => l.sport === 'nba') && A.cards.slice(1).every(c => c.legs.every(l => l.sport === 'soccer')), JSON.stringify(A.cards.map(c => c.legs.map(l => l.sport))));
  await askQ(page, 'build me a 3 leg parlay with 1 nba 1 nfl 1 soccer');
  A = await lastA(page);
  check('"a 3 leg parlay with 1 nba 1 nfl 1 soccer" is one parlay from those sports', A.cards.length === 1 && A.cards[0].legs.length === 3 && A.cards[0].legs.every(l => ['nba', 'nfl', 'soccer'].includes(l.sport)), JSON.stringify(A.cards.map(c => c.legs.map(l => l.sport))));
  await askQ(page, 'build me a safe parlay and a risky parlay');
  A = await lastA(page);
  check('"a safe parlay and a risky parlay": says it takes one risk level per request', /One risk level per request/.test(A.text), A.text.slice(-200));
  await askQ(page, 'build me a college basketball parlay');
  A = await lastA(page);
  check('"college basketball" is said to be outside the builder, never built from college football', !A.cards.length && /has no college basketball/.test(A.text), A.text);
  await askQ(page, 'build me an nfl 4 leg parlay');
  A = await lastA(page);
  check('"an nfl 4 leg parlay": 4 NFL legs (the week\'s games when the next 36 hours are short)', A.cards.length === 1 && A.cards[0].legs.length === 4 && A.cards[0].legs.every(l => l.sport === 'nfl'), JSON.stringify(A.cards.map(c => c.legs.map(l => l.label))));
  await askQ(page, 'nba same game parlay');
  A = await lastA(page);
  check('"nba same game parlay": one NBA game', A.cards.length === 1 && oneGame(A.cards[0]) && A.cards[0].legs[0].sport === 'nba', JSON.stringify(A.cards));
  await askQ(page, 'build me a 5 leg same game parlay');
  A = await lastA(page);
  check('"a 5 leg same game parlay": 5 legs from one game', A.cards.length === 1 && A.cards[0].legs.length === 5 && oneGame(A.cards[0]), JSON.stringify(A.cards.map(c => c.legs.length)));
  await askQ(page, 'build me a parlay for november 20');
  A = await lastA(page);
  check('a day that has passed is said, never ignored', !A.cards.length && /2026-11-20 has passed/.test(A.text), A.text);
  check('"next monday" is the Monday after this week (clock: Monday Nov 23)', (await page.evaluate(() => __ask.parseIntent('build me a parlay for next monday').day)) === '2026-11-30');
  await askQ(page, 'build me a parlay for the 28th');
  A = await lastA(page);
  const d28 = await Promise.all(A.cards.flatMap(c => c.legs.map(l => dayOf(l.gid))));
  check('"for the 28th": every leg plays Nov 28', A.cards.length === 1 && d28.every(d => d === '2026-11-28'), JSON.stringify(d28));
  await askQ(page, 'build me 10 parlays');
  A = await lastA(page);
  check('"10 parlays": 5 built and the limit is said', A.cards.length === 5 && /up to 5 parlays at a time \(10 asked\)/.test(A.text), A.text.slice(-200));
  const before = new Set(await allGids());
  await askQ(page, 'give me 2 different parlays');
  A = await lastA(page);
  check('"2 different parlays" after earlier ones: none of the earlier games', A.cards.length === 2 && A.cards.every(c => c.legs.every(l => !before.has(l.gid))) && /earlier parlays in this chat did not/.test(A.text), JSON.stringify(A.cards.map(c => c.legs.map(l => l.gid))));
  check('"5 parlays on different games" is not a follow-up', (await page.evaluate(() => __ask.parseIntent('build me 5 parlays on different games').vary)) === false);
  // 3c. second review round: leg counts, plans by sport, mixed requests, days, anchors, questions that ask for a parlay
  const I3 = await page.evaluate(() => {
    const f = q => { const I = __ask.parseIntent(q); return I.kind !== 'parlay' ? I.kind : [I.sets, I.n, (I.plan || []).join(','), (I.mix || []).join(','), (I.mixed || []).join(','), I.day || ''].join('|'); };
    return Object.fromEntries(['build me a 4 prop parlay', 'build me a 3 game parlay', 'give me a 6 player nba parlay', 'build me 3 game parlays', 'make me 2 props parlays',
      'build me a parlay with 4 nba legs', 'build me a parlay with 5 solid legs', 'build me a 4 legged parlay', 'build me a parlay of 5 player props', 'build me a parlay with one nba leg and two nfl legs',
      'build me 2 nba parlays and a soccer one', 'build me 2 parlays, 1 for nba, 1 for soccer', 'build me 3 parlays 2 nba and 1 soccer', 'build me one parlay each for nba and soccer',
      'build me a parlay for nba and one for soccer', 'build me one nba parlay and one nfl', 'build me a parlay with every sport', 'build me 2 parlays for each sport',
      'build me a parlay for today and tomorrow', 'build me a parlay for saturday and sunday', 'build me 2 parlays and 3 sgps', 'Build a parlay on Tuesday',
      'Is there a safe parlay tonight?', 'What is the safest parlay tonight?', 'how do parlays work?', 'what does sgp mean?', 'what are the best legs for parlays tonight?',
      'Can I get a parlay with Tyrese Maxey over 20.5 points?', 'build me 5 sets of solid 3 leg parlays they can be any sport and player props too'].map(q => [q, f(q)]));
  });
  const want3 = { 'build me a 4 prop parlay': '1|4|', 'build me a 3 game parlay': '1|3|', 'give me a 6 player nba parlay': '1|6|', 'build me 3 game parlays': '3|3|', 'make me 2 props parlays': '2|3|',
    'build me a parlay with 4 nba legs': '1|4|', 'build me a parlay with 5 solid legs': '1|5|', 'build me a 4 legged parlay': '1|4|', 'build me a parlay of 5 player props': '1|5|',
    'build me a parlay with one nba leg and two nfl legs': '1|3||nba,nfl,nfl', 'build me 2 nba parlays and a soccer one': '3|3|nba,nba,soccer', 'build me 2 parlays, 1 for nba, 1 for soccer': '2|3|nba,soccer',
    'build me 3 parlays 2 nba and 1 soccer': '3|3|nba,nba,soccer', 'build me one parlay each for nba and soccer': '2|3|nba,soccer', 'build me a parlay for nba and one for soccer': '2|3|nba,soccer',
    'build me one nba parlay and one nfl': '2|3|nba,nfl', 'build me a parlay with every sport': '1|5||nba,nfl,ncaaf,nhl,soccer', 'build me 2 parlays for each sport': '5|3|nba,nfl,ncaaf,nhl,soccer,nba,nfl,ncaaf,nhl,soccer',
    'build me a parlay for today and tomorrow': '1|3|||day|2026-11-24', 'build me a parlay for saturday and sunday': '1|3|||day|2026-11-28', 'build me 2 parlays and 3 sgps': '2|3|||same|',
    'Build a parlay on Tuesday': '1|3||||2026-11-24', 'Is there a safe parlay tonight?': '1|3|', 'What is the safest parlay tonight?': '1|3|', 'how do parlays work?': 'help', 'what does sgp mean?': 'help',
    'what are the best legs for parlays tonight?': 'top', 'Can I get a parlay with Tyrese Maxey over 20.5 points?': 'price', 'build me 5 sets of solid 3 leg parlays they can be any sport and player props too': '5|3|' };
  for (const [q, w] of Object.entries(want3)) check(`reads "${q}" as ${w}`, I3[q] === w || (w.includes('|') && I3[q].startsWith(w) && /^\|*$/.test(I3[q].slice(w.length)) || (w.endsWith('|') && I3[q].startsWith(w))), I3[q]);
  await askQ(page, 'build me a 4 prop parlay');
  A = await lastA(page);
  check('"a 4 prop parlay": one card of 4 player legs', A.cards.length === 1 && A.cards[0].legs.length === 4 && A.cards[0].legs.every(l => l.prop), JSON.stringify(A.cards.map(c => c.legs.map(l => l.label))));
  await askQ(page, 'build me a parlay with every sport');
  A = await lastA(page);
  const spAll = new Set(A.cards[0] ? A.cards[0].legs.map(l => l.sport) : []);
  check('"a parlay with every sport": one parlay with a leg from each sport that has one, the missing sport said', A.cards.length === 1 && ['nba', 'nfl', 'ncaaf', 'soccer'].every(x => spAll.has(x)) && (spAll.has('nhl') || /No NHL leg cleared the bar/.test(A.text)), JSON.stringify([...spAll]) + A.text.slice(-200));
  await askQ(page, 'build me a 3 leg parlay with one nba leg');
  A = await lastA(page);
  check('"a 3 leg parlay with one nba leg": one NBA leg, the rest from any sport', A.cards.length === 1 && A.cards[0].legs.length === 3 && A.cards[0].legs.some(l => l.sport === 'nba') && A.cards[0].legs.some(l => l.sport !== 'nba'), JSON.stringify(A.cards.map(c => c.legs.map(l => l.sport))));
  await askQ(page, 'build me 5 nba parlays and 1 soccer parlay');
  A = await lastA(page);
  check('"5 nba parlays and 1 soccer parlay": a short NBA slate hands its slots on, the soccer parlay is built and the NBA count is said', A.cards.some(c => c.legs.every(l => l.sport === 'soccer')) && /Only \d of the 5 NBA parlays asked/.test(A.text), A.text.slice(-300));
  await askQ(page, 'build me a same game parlay with the devils');
  A = await lastA(page);
  check('a same game parlay on a game that can\'t make one names that game', !A.cards.length && /from CBJ @ NJ/.test(A.text), A.text);
  await askQ(page, 'build me 2 same game parlays with the devils');
  A = await lastA(page);
  check('"2 same game parlays with the devils": the game is named and 2 come from other games', A.cards.length === 2 && A.cards.every(oneGame) && /from CBJ @ NJ/.test(A.text), A.text.slice(-300));
  await askQ(page, 'build me an nfl 3 leg parlay tonight');
  A = await lastA(page);
  check('a parlay short because of the 2-legs-a-game limit says so (not "the most that cleared the bar")', A.cards.length === 1 && (A.cards[0].legs.length === 3 || /2 legs a game/.test(A.text)), A.text.slice(-250));
  await askQ(page, 'build me a parlay for wednesday with the hornets');
  A = await lastA(page);
  const dW = await Promise.all(A.cards.flatMap(c => c.legs.map(l => dayOf(l.gid))));
  check('a named team that doesn\'t play on the day asked is said, and every leg plays that day', dW.length && dW.every(d => d === '2026-11-25') && /is on 2026-11-23, not 2026-11-25/.test(A.text), JSON.stringify(dW) + A.text.slice(-200));
  await askQ(page, 'Build a parlay on Tuesday');
  A = await lastA(page);
  const dT = await Promise.all(A.cards.flatMap(c => c.legs.map(l => dayOf(l.gid))));
  check('"on Tuesday" (asked on a Monday) is tomorrow, not last week', A.cards.length === 1 && dT.every(d => d === '2026-11-24'), JSON.stringify(dT) + A.text.slice(0, 100));
  await askQ(page, 'Is there a safe parlay tonight?');
  A = await lastA(page);
  check('"Is there a safe parlay tonight?" builds one', A.cards.length === 1 && /built safe/.test(A.text), A.text.slice(0, 120));
  await askQ(page, 'build me a parlay for today and tomorrow');
  A = await lastA(page);
  check('two days in one request: one is used and it is said', /One day per request/.test(A.text), A.text.slice(-200));
  check('the same build twice in one answer is called a repeat, not "didn\'t fit"', await page.evaluate(async () => {
    const a = { cards: [] }, ctx = __ask.mkCtx(a, ''); await __ask.tools.build_parlay({ legs: 3 }, ctx); const r = await __ask.tools.build_parlay({ legs: 3 }, ctx);
    return a.cards.length === 1 && r.warnings.some(w => /same parlay already built/.test(w)) && !r.warnings.some(w => /fit under this answer/.test(w));
  }));
  check('a priced parlay with no room for its card says so to Claude', await page.evaluate(async () => {
    const a = { cards: [] }, ctx = __ask.mkCtx(a, ''); for (let i = 0; i < 5; i++) ctx.card({ t: 'parlay', title: 'P' + i, legs: [] });
    const r = await __ask.tools.price_parlay({ legs: [{ player: 'Tyrese Maxey', stat: 'points', line: 20.5 }] }, ctx);
    return !r.error && /No card was drawn/.test(r.note || '');
  }));
  // card limits: a build of 5 parlays still leaves room for other cards, and a card that isn't drawn is reported
  check('an answer holds 5 parlay cards and 4 others; card() says when one is not drawn', await page.evaluate(() => {
    const a = { cards: [] }, ctx = __ask.mkCtx(a, '');
    const P = i => ({ t: 'parlay', title: 'P' + i, legs: [] }), O = i => ({ t: 'track', i });
    const r = [1, 2, 3, 4, 5].map(i => ctx.card(P(i))).concat([1, 2, 3, 4].map(i => ctx.card(O(i))));
    return r.every(x => x === true) && ctx.card(P(6)) === false && ctx.card(O(5)) === false && ctx.card(P(1)) === 'same' && a.cards.length === 9;
  }));
  // the chat history sent to Claude keeps each parlay's legs, even after a long answer
  check('history sent to Claude lists the parlay legs after a long answer', await page.evaluate(() => {
    const m = __ask.state.msgs.filter(x => x.role === 'assistant' && (x.cards || []).some(c => c.t === 'parlay')).pop();
    const save = m.text; m.text = 'x'.repeat(3000);
    const a = { role: 'assistant', cards: [] }; __ask.state.msgs.push({ role: 'user', text: 'q' }, a);
    const H = __ask.historyTurns(a); __ask.state.msgs.splice(-2, 2); m.text = save;
    const h = H.find(x => x.content.startsWith('xxx'));
    return !!h && m.cards.filter(c => c.t === 'parlay').every(c => c.legs.every(L => h.content.includes(L.label)));
  }));
  await askQ(page, 'how do parlays work?');
  A = await lastA(page);
  check('"how do parlays work?" builds nothing', !A.cards.length, JSON.stringify(A.cards.length));

  // 4. Chat answers that need box scores still load season.json, once per visit (here the first was "how do parlays work?")
  const pl = await page.evaluate(() => { const p = SB.DATA.players.find(x => x.stat === 'pts' && (SB.gameById(x.gid) || {}).sport === 'nba'); return p && p.name; });
  await askQ(page, `How has ${pl} played this season?`);
  A = await lastA(page);
  check('a season question has season.json, downloaded once since the page opened', seen.filter(f => f === 'season.json').length === 1 && !/couldn't match/.test(A.text), pl + ': ' + seen.join(','));

  // 5. a feed refresh re-reads only the games feed (the other files at most hourly)
  seen.length = 0;
  await page.evaluate(() => window.__fm2.refreshTick());
  await page.waitForTimeout(300);
  check('a refresh downloads only data.json (and files that failed before)', seen.every(f => ['data.json', 'mypicks.json', 'recs.json'].includes(f)) && seen.includes('data.json'), seen.join(','));
  // 6. with Claude available, a plain build still runs on the engine (no AI call); other parlay questions go to Claude
  await page.addInitScript(() => {
    window.__calls = 0;
    const fake = async (input, options) => { window.__calls++; options.onText({ text: 'ok', delta: 'ok' }); return { text: 'ok', truncated: false }; };
    fake.limits = async () => ({ maxPromptBytes: 262144, tools: { maxCount: 16 } });
    window.claude = { use: async n => (n === 'sample' ? fake : null) };
  });
  await page.reload(); await page.waitForFunction(() => window.SB && SB.firstRender);
  await page.waitForFunction(() => __ask.state.ai === 'ready', null, { timeout: 10000 });
  await askQ(page, 'Can you build me 2 solid 3 leg parlays');
  A = await lastA(page);
  check('with Claude available, a plain build uses the engine: no AI call, 2 cards', (await page.evaluate(() => window.__calls)) === 0 && A.cards.length === 2 && /app's own engine/.test(A.note), JSON.stringify([A.cards.length, A.note]));
  await askQ(page, 'why did my parlay miss yesterday?');
  check('a question about a parlay still goes to Claude', (await page.evaluate(() => window.__calls)) === 1);
  await askQ(page, 'build me a parlay of underdogs');
  check('a build with conditions the engine does not read goes to Claude', (await page.evaluate(() => window.__calls)) === 2);
  await askQ(page, 'build me a same game parlay for tomorrow');
  A = await lastA(page);
  check('a same game parlay for tomorrow runs on the engine (it reads both)', (await page.evaluate(() => window.__calls)) === 2 && A.cards.length === 1, JSON.stringify(A.cards.length));
  for (const q of ['build me a parlay with the Chiefs', 'build me a 3 leg parlay paying +300', 'build me a parlay without props', 'build me a parlay with Arsenal', 'build me a touchdown parlay']) {
    const c0 = await page.evaluate(() => window.__calls); await askQ(page, q);
    check(`"${q}" goes to Claude`, (await page.evaluate(() => window.__calls)) === c0 + 1);
  }
  await askQ(page, 'build me a safe parlay and a risky parlay');
  check('two risk levels in one request go to Claude (it can build both)', (await page.evaluate(() => window.__calls)) === 8);
  check('no page errors', !errors.length, errors.join(' | '));

  // 7. a file that fails to load is said and tried again, never shown as "nothing there"
  let block = true;
  const B = await open({ width: 390, tab: 'ask', before: p => p.route(/\/(season|ufc)\.json/, r => (block ? r.fulfill({ status: 500, body: 'x' }) : r.fallback())) });
  const pg = B.page;
  const pl2 = await pg.evaluate(() => { const p = SB.DATA.players.find(x => x.stat === 'pts' && (SB.gameById(x.gid) || {}).sport === 'nba'); return p && p.name; });
  await askQ(pg, `How has ${pl2} played this season?`);
  let T = await pg.evaluate(() => __ask.state.msgs.filter(x => x.role === 'assistant').pop().text);
  check('season.json failed: the answer says the box scores did not load', /did not load/.test(T), T.slice(0, 200));
  block = false;
  await askQ(pg, `How has ${pl2} played this season?`);
  T = await pg.evaluate(() => __ask.state.msgs.filter(x => x.role === 'assistant').pop().text);
  check('the next question loads season.json again and answers', !/did not load|couldn't match/.test(T), T.slice(0, 200));
  block = true;
  await pg.evaluate(() => { SB.openNav && SB.openNav(); SB.goTab('ufc'); });
  await pg.waitForFunction(() => /couldn.t load|Loading/.test(document.body.innerText) && !/Loading fight cards/.test(document.body.innerText), null, { timeout: 10000 }).catch(() => {});
  const U = await pg.evaluate(() => document.querySelector('#main, main, .main') ? document.body.innerText : '');
  check('ufc.json failed: the UFC tab says the cards could not load, never "no fights"', /couldn.t load/.test(U) && !/No UFC fights/.test(U), U.slice(0, 200));
  check('no page errors (failed loads)', !B.errors.length, B.errors.join(' | '));
  await B.browser.close();
} catch (e) { check('test run', false, e.stack || String(e)); }
await done(browser);
