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

  // 3. a reloaded page with only parlay answers saved doesn't download season.json either
  seen.length = 0;
  await page.reload(); await page.waitForFunction(() => window.SB && SB.firstRender); await page.waitForTimeout(500);
  check('reopening Chat with only parlay answers saved downloads no season.json', await page.evaluate(() => __ask.state.msgs.length >= 8) && !seen.includes('season.json'), seen.join(','));

  // 4. Chat answers that need box scores still load season.json (once)
  seen.length = 0;
  const pl = await page.evaluate(() => { const p = SB.DATA.players.find(x => x.sport === 'nba' && x.stat === 'pts'); return p && p.name; });
  await askQ(page, `How has ${pl} played this season?`);
  check('a season question downloads season.json once', seen.filter(f => f === 'season.json').length === 1, pl + ': ' + seen.join(','));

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
  check('no page errors', !errors.length, errors.join(' | '));
} catch (e) { check('test run', false, e.stack || String(e)); }
await done(browser);
