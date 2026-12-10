// The four reads (grades.js; owner 2026-12-10, after propseason.com): matchup grade A+..C- against the defense, projection,
// hit-rate history (streak · L5 · L10 · L20 · season) and the plain read, on the Prop Analyzer, Insights cards and Prop Explorer.
// Fixtures pinned, clock 2026-11-23T12:00Z. The defense table is recomputed here from the fixture season.json.
// Run: node tests/grades.test.mjs
import { open, check, done, FX } from './lib/harness.mjs';

const SEASON = JSON.parse(FX('season-2026-11-23.json'));
const LET = ['A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-'];
// what each defense allowed a game to a position group, straight from the fixture (no window for football)
function allowed(sp, grp, stat) {
  const S = SEASON.sports[sp], fi = f => 3 + S.fields.indexOf(f), games = new Map(), sums = new Map();
  for (const P of S.players) for (const r of P.log) {
    games.set(r[1], (games.get(r[1]) || new Set()).add(r[0]));
    if (P.pos !== grp) continue;
    const v = stat === 'td' ? (r[fi('rtd')] || 0) + (r[fi('ctd')] || 0) : r[fi(stat)];
    sums.set(r[1] + '|' + r[0], (sums.get(r[1] + '|' + r[0]) || 0) + v);
  }
  const rows = [];
  for (const [o, ds] of games) { if (ds.size < 3) continue; let s = 0; for (const d of ds) s += sums.get(o + '|' + d) || 0; rows.push({ o, avg: s / ds.size }); }
  return rows.sort((a, b) => b.avg - a.avg || (a.o < b.o ? -1 : 1));
}

const { page, errors, browser } = await open({ width: 390, height: 844, tab: 'propan' });
await page.waitForFunction(() => window.SB && SB.grades && SB.grades.status() === 'ok' && document.querySelectorAll('.pa-root .pa-trow').length > 0, null, { timeout: 30000 });

// ---------- the defense table matches an independent count ----------
const T = await page.evaluate(() => SB.grades._table('nfl', 'WR', 'recyd'));
const mine = allowed('nfl', 'WR', 'recyd');
check('NFL receiving yards allowed to WRs: same teams, order and averages as the fixture count', T && T.rows.length === mine.length && T.rows.every((r, i) => r.o === mine[i].o && Math.abs(r.avg - mine[i].avg) < 1e-9), `${T && T.rows.length} vs ${mine.length}`);
const g1 = await page.evaluate(o => SB.grades.grade(o), { sp: 'nfl', opp: mine[0].o, pos: 'WR', stat: 'recyd' });
const gN = await page.evaluate(o => SB.grades.grade(o), { sp: 'nfl', opp: mine[mine.length - 1].o, pos: 'WR', stat: 'recyd' });
const gU = await page.evaluate(o => SB.grades.grade(o), { sp: 'nfl', opp: mine[mine.length - 1].o, pos: 'WR', stat: 'recyd', under: true });
check('the defense allowing the most gets A+ (soft spot), the least C-', g1 && g1.letter === 'A+' && g1.tier === 'a' && gN && gN.letter === 'C-' && gN.tier === 'c', `${g1 && g1.letter} / ${gN && gN.letter}`);
check('for an under the scale flips (the stingiest defense is A+)', gU && gU.letter === 'A+', gU && gU.letter);
check('the grade says what it is built from', g1 && /allow [\d.]+ receiving yards a game to wide receivers, the 1st most of \d+ teams this season \(league average/.test(g1.why), g1 && g1.why);
const mid = Math.floor(mine.length / 2), gm = await page.evaluate(o => SB.grades.grade(o), { sp: 'nfl', opp: mine[mid].o, pos: 'WR', stat: 'recyd' });
check('a middle defense lands in the B range', gm && LET.indexOf(gm.letter) === Math.min(8, Math.floor(mid / mine.length * 9)) && gm.tier === 'b', gm && gm.letter);
check('soccer is not graded (club codes differ)', (await page.evaluate(() => SB.grades.grade({ sp: 'soccer', opp: 'ARS', pos: 'F', stat: 'sot' }))) === null);

// ---------- history: streak, L5, L10, L20, season ----------
const H = await page.evaluate(() => SB.grades.hist([3, 5, 1, 6, 7, 8, 2, 9, 9, 9, 4, 5, 6, 7, 8, 9, 2, 6, 6, 6, 6, 7].map(v => ({ v })), v => v >= 5, true));
const cell = k => H.cells.find(c => c.k === k);
check('streak = same result from the latest game back', H.streak.n === 5 && H.streak.hit === true && cell('streak').streak === 5, JSON.stringify(H.streak));
check('L5 / L10 / L20 / season counts', cell('l5').h === 5 && cell('l10').h === 9 && cell('l10').n === 10 && cell('l20').n === 20 && cell('l20').h === 16 && cell('all').label === 'Season' && cell('all').n === 22 && cell('all').h === 17,
  H.cells.map(c => `${c.label} ${c.h}/${c.n}`).join(', '));
const H2 = await page.evaluate(() => SB.grades.hist([{ v: 1 }, { v: 0 }, { v: 0 }], v => v >= 1, false));
check('a miss streak is negative; a partial log says "Logged", not "Season"', H2.cells[0].streak === -2 && H2.cells.find(c => c.k === 'all').label === 'Logged' && !H2.cells.some(c => c.k === 'l10'));

// ---------- the Prop Analyzer shows the four reads ----------
await page.locator('.pa-root .pa-trow').first().click();
await page.waitForSelector('[data-pa-four]', { timeout: 15000 });
const four = await page.evaluate(() => {
  const s = document.querySelector('[data-pa-four]');
  return { heads: [...s.querySelectorAll('.hd')].map(x => x.textContent.trim()), grade: s.querySelector('.ui-grade').textContent.trim(), strip: [...s.querySelectorAll('.ui-strip .l')].map(x => x.textContent),
    read: s.querySelector('.ui-read p') ? s.querySelector('.ui-read p').textContent : '', name: document.querySelector('.pa-nm').textContent };
});
check('four squares: matchup grade, projection, history, the read', four.heads.length === 3 && /Matchup grade/.test(four.heads[0]) && /Projection/.test(four.heads[1]) && /History/.test(four.heads[2]) && four.read.length > 40, four.heads.join(' | '));
check('the grade chip shows a letter or a dash', LET.includes(four.grade) || four.grade === '—', four.grade);
check('history strip starts with the streak and has L5', four.strip[0] === 'Streak' && four.strip.includes('L5'), four.strip.join(','));
check('the read stays honest (no guarantees, no "due", no telling them to bet)', !/guarantee|\bdue\b|bet this|lock\b|can't miss/i.test(four.read) && /chance/.test(four.read), four.read.slice(0, 160));
check('the read is built from the history it shows', new RegExp(`cleared this line in \\d+ of his last \\d+|no recent box scores`).test(four.read));
check('no horizontal scroll at 390px with the four reads', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));

// ---------- Prop Explorer: grade column, grade ranking, streak ----------
await page.evaluate(() => SB.goTab('explorer'));
await page.waitForFunction(() => document.querySelectorAll('.ins-root .ui-table tbody tr').length > 0, null, { timeout: 15000 });
const ex = await page.evaluate(() => {
  const heads = [...document.querySelectorAll('.ins-root .ui-table th')].map(t => t.textContent.replace(/[↓↑]/g, '').trim());
  const gi = heads.indexOf('Grade');
  return { heads, grades: [...document.querySelectorAll('.ins-root .ui-table tbody tr')].map(tr => tr.children[gi].textContent.trim()), chips: document.querySelectorAll('.ins-root .ui-table .ui-grade').length };
});
check('explorer: Grade, L20 and Streak columns with grade chips', ex.heads.includes('Grade') && ex.heads.includes('Hit L5 · L10 · L20') && ex.heads.includes('Streak') && ex.chips === ex.grades.length, ex.heads.join('|'));
check('explorer: some props are graded on the fixture slate', ex.grades.some(g => LET.includes(g)), ex.grades.slice(0, 10).join(','));
await page.locator('[data-ui-seg="exp-rank|grade"]').click();
await page.waitForTimeout(200);
const order = await page.evaluate(() => { const heads = [...document.querySelectorAll('.ins-root .ui-table th')].map(t => t.textContent.replace(/[↓↑]/g, '').trim()); const gi = heads.indexOf('Grade'); return [...document.querySelectorAll('.ins-root .ui-table tbody tr')].map(tr => tr.children[gi].textContent.trim()); });
const idx = order.map(g => (LET.includes(g) ? LET.indexOf(g) : 99));
check('Grade ranking puts the softest matchups first (ungraded last)', idx.every((v, i) => i === 0 || idx[i - 1] <= v), order.slice(0, 12).join(','));

// ---------- Insights card: grade chip by the matchup, defense grade on the back ----------
await page.evaluate(() => SB.goTab('insights'));
await page.waitForSelector('.ui-prop', { timeout: 15000 });
const card = await page.evaluate(() => ({ chips: document.querySelectorAll('.ui-prop .front .ui-grade').length, back: [...document.querySelectorAll('.ui-prop .back .rows span')].some(s => s.textContent === 'Defense grade') }));
check('Insights cards carry the grade chip and a defense-grade row', card.chips > 0 && card.back, JSON.stringify(card));
check('no page errors', errors.length === 0, errors.join(' | '));
await done(browser);
