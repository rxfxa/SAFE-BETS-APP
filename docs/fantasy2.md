# Fantasy 2.0 (spec)

Owner, 2026-12-08: "daily updates on odds that aren't on the books ... study great plays and great individual profiles
that are public ... copy other's parlays or have a sneaky parlay that will have bench warmers doing consistent numbers on
bench ... make this a fantasy 2.0 parlay tab ... hard data behind the choices, not the odds from sportsbooks ... find sports
bettors that have been consistent and if they are publicly posting ... attach their names and where you found their
parlay / moneyline parlay / player props".

Agreed scope (the reply on 2026-12-08): four sections, refreshed by the 3:47 AM run, Betting + Fantasy tier (Mid).
Picks are chosen from box scores and public records, never from sportsbook prices. Every number is real or labelled as
an estimate; small samples are labelled; never "guaranteed", "lock" or "due".

## Files

| File | Role |
|---|---|
| tools/fantasy2.py | writes fantasy2.json (daily, 3:47 AM run, after injuries and before `recs.mjs snapshot`) |
| fantasy2.json | the tab's data, loaded only when the tab opens (`SB.json('fantasy2.json')`), target < 300 KB |
| fantasy2.js | the tab (module on the `window.SB` v2 API, `SB.ui` components) |
| tools/recs.mjs | `snapshot` also saves fantasy2.json's parlays (tab `fantasy2`); `grade` also grades combo stats (pra, pr) |
| pastslips.js | KIND gains `fantasy2: 'Fantasy 2.0'` |
| index.html | script tag, TAB_ORDER (right after `fantasy`), TAB_GROUP `fantasy2: 'bets'`, BOTH_KEYS (shows in both modes), TAB_ICON |
| tiers.js | NEED `fantasy2: 2` (Mid, listed explicitly) |
| tests/fantasy2.test.mjs | the tab on the harness (clock 2026-11-23T12:00Z) with tests/fixtures/fantasy2-2026-11-23.json |
| tests/fantasy2-tool.test.mjs | the tool, offline, on saved inputs (tests/fixtures/f2/...) |

## Data sources (all public, no keys)

- **ESPN NBA box scores**: the shared cache `.work/box/nba/<eventId>.json` written by tools/leg_pairs.py:
  `{id, sport:'nba', date, teams:{ESPNABBR:{id, pts, win, home}}, players:[{team, name, pos, min, pts, reb, ast}]}`.
  ESPN lists each team's 5 starters first, so **a player-game is a start when he is among his team's first 5 rows**
  (checked against nbalast4.json's ESPN `starter` flags: 19 of 19 games matched). Rows with 0 or no minutes are DNPs (26 in
  the cache): they are not games played, but a DNP of a starter counts as "that starter did not play".
  fantasy2.py fetches box scores the cache lacks (finished games up to yesterday, from
  `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=YYYYMMDD` and `.../summary?event=<id>`)
  and writes them in exactly this format (starters first, same keys), so leg_pairs.py keeps working. Use curl (Node / Python
  through the proxy: Python urllib works with HTTPS_PROXY; check how leg_pairs.py fetches and do the same).
- **ESPN scoreboard** for the target day's games (Los Angeles day; a 7 PM ET game is dated the next day in UTC).
- **injuries.json** (the daily injury report; statuses out | doubtful | questionable | day-to-day | probable; team abbrs in
  the feed's convention).
- **data.json** (the game feed, frozen since 2026-12-03): only to attach a feed game id (`gid`) when the game is in it.
- **polymarket.json** (tools/polymarket_fetch.py; `--pm` to point elsewhere): Gamma's start time and team names for each
  Polymarket game, so a pick is matched to the feed game by its start (within 6 hours) rather than the slug's date alone.
- **Polymarket Data API v2** (public, `https://data-api.polymarket.com/v2/...`; v1 is retired and answers 410). OpenAPI saved
  at the path given in the task. Endpoints used: `leaderboard` (params `time_period`, `category`, `sort_by`, `limit`,
  `cursor`: read the OpenAPI for the exact values), `user-stats?user=`, `positions?user=&status=CLOSED|OPEN&...`
  (each position: title, slug, event_slug, outcome, avg_price, current_price, total_cost_usdc, realized_pnl, status
  OPEN | REDEEMABLE | REDEEMABLE_LOST | MERGEABLE | CLOSED, end_date, name), `positions/combos?user=` (Polymarket parlays),
  `resolutions`. Polite: < 400 requests a run, backoff on 429 (Retry-After read as seconds or an HTTP date, 0-30 s), 20 s
  timeouts, and a host that fails 8 times in a row is skipped for the rest of the run. **Never use or store any API key**
  (a Polymarket key was once pasted in chat: never use it).

Team abbreviations in fantasy2.json use the feed's convention (ESPN → ours: NY→NYK, GS→GSW, SA→SAS, NO→NOP, UTAH→UTA,
WSH→WAS), the same map tools/recs.mjs uses to grade.

## fantasy2.json

```jsonc
{
  "updated": "2026-12-08T11:50:00Z",
  "day": "2026-12-08",                 // the Los Angeles day the picks are for
  "asOf": "2026-12-07",                // last box-score date used (never a game on or after `day`)
  "source": "ESPN box scores (site.api.espn.com), injuries.json, Polymarket Data API v2 (public)",
  "games": [ { "espn": "401...", "gid": "feed id or null", "start": "ISO", "home": "ATL", "away": "BOS",
               "homeName": "Atlanta Hawks", "awayName": "Boston Celtics" } ],
  "players": {                          // one profile per player mentioned anywhere below, keyed "TEAM|name-key"
    "ATL|aaron-wiggins": { "name": "Aaron Wiggins", "team": "ATL", "pos": "G", "gp": 22, "starts": 3,
      "avg":  { "min": 25.5, "pts": 14.0, "reb": 3.5, "ast": 2.3 },     // every game played
      "bench":{ "gp": 19, "min": 24.1, "pts": 13.2, "reb": 3.4, "ast": 2.2 }, // bench games only
      "log": [ ["2026-12-05", "PHI", 1, 0, 31, 18, 7, 3] ]  // date, opp, home(1/0), start(1/0), min, pts, reb, ast (newest last):
                                                            // his last 15 games, reaching back far enough to hold his last 15
                                                            // games of his line's kind (bench, or starts for a role player), so
                                                            // the tab's 500,000 runs replay the same games the hit counts use
    }
  },
  "lines": [                           // "off the books": every candidate line, best first
    { "id": "aaron-wiggins|pts|10", "player": "ATL|aaron-wiggins", "name": "Aaron Wiggins", "team": "ATL", "opp": "BOS",
      "game": "401...", "gid": null, "stat": "pts",            // pts | reb | ast | pra (pts+reb+ast) | pr (pts+reb)
      "line": 10,                                              // "10+" (whole numbers; the leg wins on line or more)
      "hits": { "l10": [9, 10], "l15": [13, 15], "bench": [17, 19] },  // [hits, games]
      "p": 0.81, "fair": -426,                                 // the box-score estimate and its fair American odds
      "min": { "avg": 24.1, "sd": 3.2, "lo": 19, "hi": 31 },    // bench games, last 15
      "boost": null,                                           // or { "out": ["Trae Young"], "n": 4, "avg": 17.5, "hits": [4, 4] }
      "kind": "bench",                                         // bench | role
      "why": ["10+ points in 9 of his last 10 bench games", "24 minutes a game off the bench (19-31)"] }
  ],
  "parlays": [                          // built from `lines`
    { "id": "f2-bench3", "title": "Sneaky bench 3", "legs": ["aaron-wiggins|pts|10", "..."], "p": 0.52, "fair": -108,
      "why": "..." },
    { "id": "f2-bench5", ... }, { "id": "f2-nextman", "title": "Next man up", ... }   // nextman: legs with a boost only
  ],
  "plays": [                            // great plays: the best box-score lines of the last 3 days
    { "player": "ATL|aaron-wiggins", "date": "2026-12-05", "opp": "PHI", "start": 0, "min": 31, "pts": 18, "reb": 7,
      "ast": 3, "tags": ["season high", "off the bench"] } ],
  "bettors": [                          // Polymarket sports bettors we follow (filtered, see below)
    { "wallet": "0x...", "name": "public username or a short wallet", "profile": "https://polymarket.com/profile/0x...",
      "x": "handle or null (only as listed on their public profile)",
      "board": { "month": { "rank": 7, "pnl": 120000, "volume": 900000 }, "all": { ... } },
      "record": { "n": 212, "won": 131, "lost": 81, "cost": 400000, "pnl": 52000, "roi": 0.13,
                  "leagues": { "nba": 90, "nfl": 60, "soccer": 40, "nhl": 22 } },   // settled sports positions in our leagues
      "open": [ { "title": "Celtics vs. Hawks", "outcome": "Celtics", "avg": 0.55, "now": 0.58, "stake": "$10k-50k",
                  "league": "nba", "end": "2026-12-08", "url": "https://polymarket.com/event/<event_slug>",
                  "market": "ml", "side": "away", "line": null, "date": "2026-12-08", "start": "ISO or null",
                  "home": "Hawks", "away": "Celtics", "gid": "nba-ATL-BOS-2026-12-09 or null", "key": "A or null" } ],
      "combos": [ { "legs": [ { "title": "...", "outcome": "...", "market": "total", "side": "over", "line": 2.5, "gid": "...",
                                "key": "O2.5", "res": null, ... } ], "avg": 0.21, "stake": "$1k-10k", "url": "...", "end": "..." } ],
      "why": "212 settled sports bets in our leagues, 62% won, +13% on money staked" } ],
  "excluded": { "marketMakers": 18, "fewBets": 9, "losing": 6, "otherSports": 4 },   // why leaderboard names were left out
  "copy": [                             // consensus: the same side held by 2+ followed bettors
    { "title": "...", "outcome": "...", "league": "nba", "holders": ["name1", "name2"], "avg": 0.55, "now": 0.58,
      "url": "...", "market": "ml", "side": "home", "line": null, "gid": null, "key": null, ... } ],
  "tracked": {                          // our own record of followed bettors' picks since we started following
    "since": "2026-12-08", "picks": [ { "day": "2026-12-08", "kind": "single", "wallet": "0x...", "name": "...",
      "title": "...", "outcome": "...", "price": 0.55, "res": null, "market": "ml", "side": "home", ... },
      { "kind": "combo", "title": "2-leg Polymarket parlay: ...", "outcome": "All legs", "price": 0.3, "legs": [ ... ], ... } ],
                                        // res: true | false | 'void' (resolved 50-50: `pay` is the payout share) | null (open)
    "byBettor": { "0x...": { "n": 0, "won": 0, "lost": 0, "void": 0, "staked": 0, "returned": 0,
                             "combos": { "n": 0, "won": 0, "lost": 0, "void": 0, "staked": 0, "returned": 0 } } } },
  "notes": [ "..." ]                    // honest limits shown on the tab
}
```

Fields the tool also writes and the tab reads (beyond the shape above):
- `lines[]`: `sneaky` (true on each player's sneaky line per stat; the tab works it out by the rule below when it is absent),
  `status` (questionable / day-to-day: marked, never in a parlay; probable: marked, can be in a parlay, "check before you
  bet"), `hits.season` (all games), `hits.bench` (null on role lines), `boost.hits`.
- `players[k].status` (the injury report's status; a player can be listed `out` when he is in `plays` only).
- `bettors[].record.since` (the first settled position counted, when the pages were cut); open and tracked picks also carry
  `cond`, `oi`, `league`, `end`, `url`; `copy[]` carries `against`, `end`, `cond` and `oi`; combo legs carry `url`, `cond`, `oi`
  and `res`.
- **What each pick is** (open picks, combo legs, copy entries and tracked singles; the Parlay Checker reads these):
  - `market`: ml | spread | total | prop | other ("No" on a soccer win or a draw is `other`, a double chance; soccer's both
    teams to score, the market slug's `-btts`, is `other` with key BTTS / BTTSN). The kind comes from the market's own slug
    as it is: `-btts`, `-halftime-result`, `-first-to-score` and the like are never read as a moneyline, and outcome order
    decides a two-way moneyline's side only when the outcome is a name (never Yes / No);
  - `side`: home | away | draw | over | under, the player for a yes / no player prop, or null;
  - `line`: the spread signed for the side held (Bucks -2.5, the other side +2.5), the total, or the prop line;
  - `date` (the slug's game date), `start` (the feed game's, else Gamma's, else null), `home` / `away` (the team names as
    the market names them, in the feed's orientation when it matched), `player` / `stat` on props;
  - `gid`: the feed game by a strict match, mirroring sharp.js's `matchGame` / `sideFit` (same sport; one team identified
    by its abbreviation, full name, or a nickname whose abbreviation's letters run through the feed's full name, the other
    at least by a nickname or a 5+ letter word; Gamma's start within 6 hours, else the slug's date is the game's Eastern or
    Los Angeles date for US sports, UTC or Eastern for soccer; a tie between two games, or both ways round, is no match);
  - `key`: the engine's market key when the pick is exactly one of its markets (index.html `marketsFor`): H / A / D,
    DC1X / DCX2 / DC12, BTTS / BTTSN, soccer and NHL H2 / A2 (-1.5), soccer H+1.5 / A+1.5, NBA / NFL / college win-by lines on the ladder
    (H5.5, H9.5, H14.5 / 3.5, 7.5, 13.5 / 6.5, 10.5, 16.5), soccer totals O0.5-O4.5 / U1.5-U4.5 and NHL O3.5-5.5 / U5.5-7.5;
    null otherwise (an off-ladder spread, an NBA / NFL / college total, whose engine lines follow each game's model, a
    prop, or no `gid`).
- `excluded.unread`: leaderboard names whose records couldn't be read, including an account with no all-time profit figure
  (only when nonzero).
- Leg keys in recs.json: `P:<namekey>-<stat>~<gid>:<line>`, where the gid may be `espn:<id>` (split on the last `:`).

## Rules

**Bench candidates** (teams playing on `day`):
- 8+ bench games this season, bench in 70%+ of his games and in each of his last 3 games played;
- played in his team's last game (else likely hurt or out of the rotation; said in `notes` how many were dropped);
- not out / doubtful in injuries.json; questionable / day-to-day stay in `lines` (marked) but never in a parlay; probable
  players are expected to play, so they can be in a parlay (marked, with "check before you bet").
- names are matched on a key that drops dots, accents and Jr / Sr / II-V ("K.J. Wagler" in a box score is "KJ Wagler" on the
  injury report).
- `kind: 'role'` lines: players who start but average under 26 minutes, for the off-the-books table only.

**Lines**: whole-number ladders `pts 4-25, reb 2-12, ast 1-10, pra 6-35, pr 5-30`; for each player and stat keep the lines
whose estimate is 0.55-0.95 (the table) and mark the best "sneaky" line: the highest line with l10 hits 8+ of 10 and p 0.70+
(8 or more hits, so a player with only 8 or 9 games in the window needs 8 of them).
Minimum meaningful lines: pts 4+, reb 2+, ast 2+, pra 8+, pr 6+.

**Estimate p** (documented in the tool's docstring, never presented as certain):
- a normal fit of his bench games (mean, sd from the last 15 bench games, sd floored by `.28*mean+2.5` for pts, `sqrt(mean)*1.25+.5`
  for reb / ast, `.25*mean+3` for combos), with continuity (line - .5);
- shrink toward the empirical last-15 hit rate: `p = (hits15 + 8*p_normal) / (n15 + 8)`;
- minutes trend: when his last-5 bench minutes are 15%+ under his bench average, scale the mean by the ratio before the
  normal fit (said in `why`);
- **next man up** boost: when a teammate who started 50%+ of the team's games is out / doubtful today, look up the games
  this season that teammate missed (no row or a DNP in the team's box score) and the candidate played: with 3+ such games,
  blend his mean toward those games' mean with weight n/(n+5), and record `boost` (`out`, `n`, `avg`, `hits`) only when those
  games' mean is above his own bench mean (before any minutes-trend scaling: a scaled-down mean must not make an ordinary
  night look like a boost). Label n < 5 as a small sample in `why`.
- `fair` = fair American odds of p (no vig), e.g. p .81 → -426.

**Parlays** (`f2-bench3` 3 legs, `f2-bench5` 5 legs, `f2-nextman` 2-4 boosted legs when there are 2+):
- sneaky lines only, active players only, one line per player, never two players of one team on the same stat, at most 2 legs
  a game, different games first;
- prefer points legs between similar chances (owner: points over assists / rebounds; a selection bonus of .06, never added to p);
- p = product of the legs' p (teammates' lines barely move together: measured link +0.06 on this season's box scores, so they
  are treated as independent; `why` says so). If today's games can't fill a parlay, leave it out and say so in `notes`.

**Great plays**: the 10 best lines of the last 3 days of box scores by pts + reb + ast (plus the 5 best off the bench),
tags: "season high" (his season-high points), "off the bench", "double-double", "triple-double".

**Followed bettors** (Polymarket):
- candidates: the sports leaderboard top 50 by profit for the month and for all time (merged);
- a candidate's record = his settled positions (CLOSED / REDEEMABLE / REDEEMABLE_LOST) on markets in our leagues (NBA, NFL,
  college football, NHL, soccer leagues the app covers, UFC), from slugs / titles; won = realized profit > 0 (or resolved at 1);
  `roi` = profit / money staked;
- left out (counted in `excluded`), in this order: no all-time profit figure (`unread`); market makers or high-volume traders
  (more than 5,000 trades, or volume more than 40x the size of their all-time profit, or rebates over a third of it, whether
  that profit is a gain or a loss); losing money overall (all-time profit 0 or less) or roi under 3% in our leagues
  (`losing`); fewer than 30 settled bets in our leagues (`fewBets`); mostly other markets (`otherSports`). The tab labels
  `losing` "losing money overall or under +3% on money staked in our leagues";
- keep up to 12, best roi first among those with 50+ settled bets, then the rest;
- `name`: their public username; a default wallet-style username ("0x...-<digits>") shows as a short wallet "0x2c33…0563";
  `profile` is always their public Polymarket profile link; `x` only when their profile lists one;
- `open`: their open positions on games in our leagues today or tomorrow (the Los Angeles day of the game's start, else
  the slug's date; largest first, 8 max), stake as a bucket (under $1k, $1k-10k, $10k-50k, $50k+), never the exact amount;
  `gid` when the game is in data.json;
- `combos`: their backed ("Yes") open combo positions (Polymarket parlays) with every leg in our leagues and every open leg
  on a game today or tomorrow, if any.
- **We copy only what they hold publicly on Polymarket; we never claim a pick they didn't make, never use paid or private
  picks, and never place bets.** Notes on the tab say past profit doesn't make the next pick safe.
- `tracked`: carried over from the previous fantasy2.json (read it before writing); today's open picks (`kind` single) and
  backed combos (`kind` combo, each leg with what it is) are added once (wallet + market + outcome); open ones are settled
  from their position status or `resolutions` (batched, 20 ids a request): won / lost, or `void` when a market resolved
  50-50 (a single returns its payout share, `pay`). A combo wins only when every leg won; a void leg comes off (a combo whose
  legs all went void returns its price); one lost leg loses it. 30 days kept. A settled pick keeps only `day`, `kind`,
  `wallet`, `name`, `title`, `outcome`, `price`, `res`, `pay`, `end`, `cond`, `oi` (a combo's legs: `title`, `outcome`,
  `res`): what its record and result read, so 30 days of tracking don't crowd the lines out of the 300 KB budget.
- `tracked.byBettor`: `n` / `won` / `lost` / `void` count singles; `staked` / `returned` count one share of every settled
  single and combo (staked at its price, returned 1 if won, 0 if lost, `pay` for a void single, the price for a void
  combo); `combos` holds the same for the parlays alone.

**X / Reddit / Action Network / Pikkit / Covers** are blocked in this environment, and self-posted records can't be verified:
`notes` says the bettor list comes only from Polymarket's public records.

## The tab (fantasy2.js)

Key `fantasy2`, label "Fantasy 2.0", in "Safe Bets picks" and in fantasy mode (BOTH_KEYS). A segmented control:
1. **Bench parlay**: the parlays as cards: each leg shows the player, team vs opponent and tip time, the line, our chance and
   fair odds, the evidence (`why`, hit counts) and a "Next man up" note when boosted; the card shows the parlay chance and fair
   odds. Buttons: ⇄ swap a leg (3+ substitutes of about the same chance from `lines`, the parlay rules hold, undo),
   🎲 500,000 runs (each run replays, per leg, a random game from the player's own last 15 bench games, uniform; show the hit
   rate of the whole parlay and of each leg, seeded with `SB.rng`/`SB.hashStr` so it's repeatable), Save to My Parlays
   (`data-savep`-style button so tiers' SAVE_SEL gates it; legs saved with `custom: true` and the game's teams / start), and
   "Open in builder" only when every leg's game is in the feed and the player exists in the engine. The 🎲 button stays
   focusable while it runs (`aria-disabled`, not `disabled`) and a polite live region on the card says when the runs start and
   what they found. Saved legs carry `player` (name, team, stat, line), so Chat can grade them from box scores.
2. **Off the books**: the `lines` table (player, line, L10, L15, bench season, our chance, fair odds, minutes), filters by team
   and stat, sneaky lines marked, questionable players marked. The note: the app has no sportsbook prop feed, these are our own
   prices from box scores; many apps don't offer these lines, and where one does, compare its price with the fair odds.
3. **Sharp bettors**: one card per followed bettor (name, "Polymarket profile" link opening in a new tab with
   `rel="noopener noreferrer"`, X handle as text, record, leagues, month / all-time rank, open picks with links, combos);
   the "Copy" block (consensus sides, with who holds them); our own tracking since we started following; why names were left
   out (`excluded`); the notes.
4. **Great plays & profiles**: the plays list; tapping a player opens his profile (a sheet via `SB.openSheet`): season line,
   bench vs all games, last 15 games table, minutes trend, the lines we priced for him. Closing the sheet puts focus back on
   the name or chip that opened it; a profile never opens over the locked preview (`goTab('fantasy2', {player})` included).

**Records** (index.html, ask.js): saved `f2-*` parlays are graded by tools/recs.mjs and shown in Past Slips and in My Parlay
Picks' record as their own type "Fantasy 2.0" (against our box-score estimates, never with a "replacement" card); they are
left out of Fantasy Parlay's record and of "Lessons so far" (whose expected rates are the engine's). Chat grades their pra /
pr legs from the box scores ("16 PRA"), not as "did not play".

States: loading; failed load (said, with a retry; never shown as empty); no games today (say so, still show plays, profiles
and bettors); fewer than 3 sneaky lines (say so). Works at 390 px with no horizontal page scroll. Free / Fantasy tiers see
the usual blurred preview (tiers.js handles that by NEED).

## Tests

- tests/fantasy2-tool.test.mjs: runs `python3 tools/fantasy2.py --offline --fixtures tests/fixtures/f2 --day 2026-11-23
  --out <tmp>` and checks: bench detection (first 5 rows = starts), hit counts recomputed independently from the saved box
  scores, `asOf` < `day`, no out / doubtful player in a parlay, parlay rules (one per player, ≤ 2 a game, no two teammates on
  one stat), p in (0,1) and fair odds consistent with p, bettors' exclusions applied, names / profile links present, stakes
  bucketed, tracked picks carried over and settled, no secrets; what each pick is (market, side, signed line, feed game id
  and engine key against hand-worked expectations), strict matching (a lookalike team, one side alone, a bare college
  nickname, another day or sport, and ties don't match), both teams to score and other markets of their own never read as a
  moneyline, today / tomorrow only, tracked combos settled won / lost / with a void leg, a void single, byBettor money
  recomputed, settled picks kept slim (160 more settled picks don't thin the lines); also a minutes-down next-man-up case, dotted names, Retry-After
  dates and the give-up, `--replay` writing the box-score cache, and the cache format byte for byte against
  tools/leg_pairs.py's own `extract`.
- tests/fantasy2.test.mjs (harness, 390 and 1280 px), on the tool's own offline output (the tool test keeps it byte for
  byte; a hostile copy covers escaping and unsafe links, and recs.mjs grades it into Past Slips): the tab renders each view from the fixture, swap keeps the rules and
  undo works, the 500,000-run sim is repeatable and close to the product for independent legs, save adds to My Parlays,
  Open in builder against an oracle of the test's own (the pinned feed and the engine's raw player rows), links are safe, the
  load failure state, no horizontal scroll, no console errors, focus and live regions, the records (f2 out of Fantasy
  Parlay's record and the lessons, Chat's pra / pr grading), tiers: Free sees the preview.
