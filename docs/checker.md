# Parlay Checker (betting section) — spec

Owner, 2026-12-08: "can you also run the same checker of your parlays and other peoples and suggests parlays for next day
like NBA games etc." Then: "i didnt mean it for fantasy i meant for the betting section".
Owner's choice on prices (2026-12-08, asked because the game feed has been frozen since Dec 3): **"Wait for the feed fix"**:
next-day parlays and our model's chances cover only games that are in the feed (data.json). No backup prices from ESPN or
Polymarket go into the model. When the feed has nothing for tomorrow, the tab says so plainly.

"The same checker" = what the 2026-12-08 reply promised: before the games, each parlay (ours and the followed bettors')
gets our chance and fair odds, and for theirs the price they paid next to ours with a flag when we rate a leg below it;
after the games, graded won / lost; and a running track record, ours side by side with each bettor's since we started
following them.

## Files

| File | Role |
|---|---|
| checker.js | the tab (module on `window.SB` v2, `SB.ui` components) |
| index.html | script tag; TAB_ORDER right after `trending`; TAB_GROUP `checker: 'bets'` (betting mode only); TAB_ICON; `SB.engine.buildPicks(day)` = buildMyPicks(day) (read-only export) |
| tiers.js | NEED `checker: 2` (Mid, listed explicitly) |
| tools/fantasy2.py | the followed bettors' block (already there) gains what the checker needs (below) |
| tools/recs.mjs | `snapshot` also saves the next-day parlays under TOMORROW's day (tab `nextday`), unless My Parlay Picks are already for that day |
| pastslips.js | KIND gains `nextday: 'Next day parlays'` |
| tests/checker.test.mjs | the tab on the harness (clock 2026-11-23T12:00Z; the fixture feed has games on 23 and 24 Nov) |

## Data the checker reads

- The feed (`SB.DATA`), the engine (`SB.engine`, `SB.p1`, `SB.parlayProb`, `SB.simGame`, `SB.outcomes`, `SB.marketsFor`).
- `SB.DATA.recs` (recs.json: every saved parlay, graded each morning by tools/recs.mjs).
- `SB.DATA.mypicks` / `SB.engine.myPicks()` (today's My Parlay Picks; the day they are for).
- fantasy2.json (`SB.json('fantasy2.json')`, loaded when the tab opens; a failed load is said, with a retry): `bettors`,
  `copy`, `tracked` (see docs/fantasy2.md).

### What tools/fantasy2.py adds for the checker

Each bettor's `open` pick and each `tracked` pick carries enough to price it on our model and grade it:
- `market`: `ml` (moneyline / to win; soccer 3-way "Will X win?" / "draw"), `spread`, `total`, `prop` (player props), `other`;
- `side`: `home` | `away` | `draw` | `over` | `under` (or the player for props), `line` (spread / total number, signed for the
  side: Celtics -5.5 → -5.5), `league`, `start` (ISO), `home` / `away` team names as the market names them;
- `gid`: the feed game id when the game is in data.json (strict match on both teams and the date, like `__sharp.match`:
  a bare college nickname only when the abbreviation runs through the full name; ties don't match), else null;
- `avg` (price paid, 0-1), `stake` (bucket), `url`.
- Bettors' open picks cover markets ending within 2 days (today and tomorrow, Los Angeles days), every league we cover.
- `combos` (Polymarket parlays): each leg with the same fields; `tracked` keeps combos too (`kind: 'single' | 'combo'`) and
  grades them (a combo wins only when every leg wins; a void leg comes off).
- `tracked.byBettor[wallet]`: `n, won, lost, staked (sum of prices), returned (sum of payouts at $1 a share), combos: {n, won, lost}`.

## The tab (`checker`, label "Parlay Checker", Safe Bets picks, betting mode)

A segmented control with two views.

### 1. Next day
- The next Los Angeles day (`SB.engine.nextDay(SB.engine.dayOf(now))`).
- If My Parlay Picks are already for that day (the daily run picks tomorrow on a thin day), say so and link to Trending →
  My Parlay Picks instead of building a second set for the same day.
- Otherwise build the same kinds as My Parlay Picks for that day with `SB.engine.buildPicks(day)` (exact-score parlays,
  same game parlay, 10-leg mix, NBA props, underdogs) and show each with `SB.ticketCard` (swap legs, 500,000 runs, builder,
  My Parlays, watch live; the id prefix `nd-`), skipping empty ones (say which kinds had no games).
- "The sharps on tomorrow's games": the followed bettors' open picks whose game is in the feed tomorrow, each with our
  chance on that side next to the price they paid (`avg`), and the gap; then a **copy parlay**: sides held by 2+ followed
  bettors on feed games (if fewer than 2 such sides, the 3 largest-stake sides by different bettors), as a ticketCard
  priced by our model. Each leg says who holds it and links to their Polymarket profile.
- With no feed games for that day: "The game feed has no games for <day> yet: it hasn't updated since <DATA.updated, in
  words>. Next-day parlays appear once it does." Still show the sharps' picks for that day without our chance
  ("not in the feed: no model price").
- Notes: picks for tomorrow use today's prices and injuries; the daily run rebuilds tomorrow's My Parlay Picks in the morning,
  so legs may differ.

### 2. Ours vs theirs (the checker)
- **Before the games** (today and tomorrow): every open parlay — ours (My Parlay Picks, the next-day parlays) and theirs (each
  followed bettor's open picks and combos) — with each leg's chance on our model when its game is in the feed, fair odds,
  and for theirs the price paid and the gap. Flag "we rate this below what they paid" when our chance is 3+ points under
  their price; "not in the feed: no model price" when the game isn't in it. A combo gets our joint chance
  (`SB.parlayProb` on legs in the feed; if some legs aren't in the feed, say the chance covers only those).
- Spreads and totals that aren't one of the engine's ladder keys are priced from the game's own model: margin sports from
  `SB.simGame(g)` (share of the 100,000 runs where margin / total beats the line), soccer / NHL from `SB.outcomes(g)`.
  Moneylines use `H` / `A` / `D`. Player props on Polymarket are priced only when the player and stat exist in the engine
  (`SB.engine.playerById`); else "no model price".
- **After the games**: graded results — ours from recs.json (`res`, `result`), theirs from `tracked` — newest first, each
  with the leg that broke it.
- **Track record, side by side** (last 30 days; theirs since we started following):
  - ours by kind (My Parlay Picks, Best Parlays, Upset Parlays, Weekend Patterns, Fantasy, Fantasy 2.0, Next day): parlays won /
    graded, and legs hit vs the model's expected hits (sum of p) so a long-shot parlay isn't judged by wins alone;
  - each followed bettor: picks won / settled, profit per $1 staked at the prices they paid, combos won / settled;
  - labels: "small sample" under 20 settled; "their singles at market prices vs our multi-leg parlays aren't the same bet,
    compare hit rate against the price, not wins"; past results don't make the next pick safe. Never "guaranteed", "lock", "due".

States: loading; fantasy2.json failed (the next-day parlays still show; the sharps parts say they couldn't load, with a
retry); recs.json missing (say no graded parlays yet); 390 px with no horizontal page scroll; strings from Polymarket are
untrusted (escape everything; links only https://polymarket.com/...).

## Grading

- `node tools/recs.mjs snapshot` renders the checker tab and saves its `nd-*` cards under tomorrow's day as tab `nextday`
  (skipped when My Parlay Picks are already for tomorrow); `grade` handles them like other parlays (game legs from finals,
  player legs from box scores).
- Bettors' picks and combos are graded by tools/fantasy2.py from Polymarket's position status / resolutions.

## Tests (tests/checker.test.mjs, harness, 390 and 1280 px)

- Next day on the 2026-11-23 fixture builds cards only from 24 Nov games; with mypicks already for 24 Nov it links instead;
  with a feed that has no next-day games it shows the waiting message (no cards, no errors).
- Bettors' picks: mapped to feed games (fixture variant pointing picks at 23/24 Nov games), our chance equals `SB.p1` / the
  sim share recomputed in the test, the flag appears exactly when ours is 3+ points under the price paid, unmatched picks say
  "no model price"; the copy parlay holds only feed legs and names its holders.
- Track record numbers recomputed from the recs fixture and `tracked`; small-sample label; hostile username escaped; links safe;
  Free sees the preview; no console errors; no horizontal scroll.
