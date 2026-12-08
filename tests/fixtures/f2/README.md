# Fantasy 2.0 tool fixtures (day 2026-11-23)

Inputs for the offline run of `tools/fantasy2.py` used by `tests/fantasy2-tool.test.mjs`:

    python3 tools/fantasy2.py --offline --fixtures tests/fixtures/f2 --day 2026-11-23 --out <file>

The same command writes `tests/fixtures/fantasy2-2026-11-23.json` (the tab's test fixture); the tool test checks the two
are identical, so after changing the tool, run it again with `--out tests/fixtures/fantasy2-2026-11-23.json`.

| File | What it is |
|---|---|
| manifest.json | the day and the inputs shared with other suites: `../injuries-2026-11-23.json` (injury report), `../data-2026-11-23.json` (game feed, for the feed game ids), `../polymarket-2026-11-23b.json` (Gamma's start times and team names, `--pm`, as tools/polymarket_fetch.py writes them) and `prev-fantasy2.json` |
| boxes.json | real ESPN NBA box scores (site.api.espn.com) for the 20 teams playing on 2026-11-23, every game before that day (223 games), packed: `games[{id, date (UTC, as the cache), day (Los Angeles day of the tip), teams{ESPN abbr: {id, pts, win, home}}, rows{ESPN abbr: [[name, pos, min, pts, reb, ast] or [name, pos] for a DNP]}}]`, rows in ESPN's order (starters first). Only those 20 teams' rows are kept |
| espn.json | the ESPN scoreboard for 2026-11-23 (10 games), trimmed to ids, start times, teams and status. The status is set to "pre" (as at the 3:47 AM run that day); the real capture was made after the games |
| polymarket.json | Polymarket Data API v2 responses by URL (see below) |
| prev-fantasy2.json | a previous fantasy2.json holding only `tracked` picks (synthetic, see below) |
| grade/ | for the `recs.mjs grade` check: real ESPN summaries of the six games in the fixture's parlays and the 2026-11-23 scoreboard, trimmed to the box score and status (`RECS_ESPN_DIR`) |

## Polymarket: real responses, anonymised and adjusted

Captured from `data-api.polymarket.com/v2` on 2026-12-08 (public endpoints, no key). Changes, so that no real account is
shown with picks it didn't make and the tests have every case:

- **Anonymised:** the accounts' wallets and usernames are replaced (`0xf2f2…01` to `…08`, `fixture-mm`, `fixture-other`,
  `fixture-few`, `fixture-losing`, `fixture-sharp-b`, `fixture-sharp-c`, and a default wallet-style name `0xf2f2…05-<digits>`).
  X handles are left empty. The leaderboard rows keep their real ranks, profit and volume.
- **Trimmed:** only 7 accounts from the month / all-time sports boards (one market maker by the volume rule, one with mostly
  other markets, one with too few bets, one losing, three followed; two more synthetic rows, below) plus `fixture-unread`, a leaderboard row whose
  `user-stats` response is missing (the "couldn't be read" path). Position rows keep only the fields the tool reads. The
  followed `…05` account's closed positions are cut to 70 rows (the page still says more exist, so its record window
  starts where the page ends); the losing account's rows are cut to the first 75 closed / 85 open, chosen by the builder so
  its record stays below a 0% return with 40+ bets.
- **Synthetic open picks:** none of these accounts held a game today or tomorrow at the capture, so their OPEN pages start
  with made-up open positions on 2026-11-23 / 24 games, with fake condition ids `0xc0c0…`. Slugs, titles and outcome
  orders follow Polymarket's (US sports `league-away-home-date` and "Away vs. Home", soccer `league-home-away-date`,
  `-spread-home-6pt5`, `-total-226pt5`, `-draw`, `-<club code>`), so the tool's market, side, line and strict feed match
  are tested on real shapes:
  - in the feed: Grizzlies at Hornets (moneyline; the Grizzlies held by `…05` and `fixture-sharp-b`, the Hornets by
    `fixture-sharp-c`), Rockets vs. Clippers (moneyline, $50k+), Bucks -2.5 at the Raptors (a spread off the engine's
    ladder: no key), Trail Blazers at 76ers over 226.5 (an NBA total: no key), Arsenal vs. Dortmund draw (held by `…05`
    and `fixture-sharp-b`: key D), Golden Knights at Oilers (NHL, tomorrow), Western Michigan -6.5 vs. Miami (OH)
    (college, on the ladder: key H6.5) and Brentford "No" (not a Brentford win: double chance X2);
  - not in the feed: Arsenal vs. Tottenham (Nov 23), Jazz at Lakers;
  - left out: a tennis match and a Nov 30 NFL game (not today or tomorrow).
- **All-time figures and two more accounts** (for the rule that a market maker is judged on the size of its all-time
  profit, gain or loss, and that an account losing money overall is never followed): the followed `…05` and `…04` accounts'
  `user-stats` realized profit is set positive (`…05` +612,450 on 14.5M volume; `…04` +48,210 on 1.5M), and two synthetic
  sports-board rows are added with their own `user-stats` and no positions: `fixture-overall-loser` (`…09`: 310 trades,
  -450,822 all time on 9M volume, counted as losing) and `fixture-volume-loser` (`…10`: 1,852 trades, -3,375,170 on 267M
  volume, a high-volume trader by the volume rule though it is losing). Neither is followed.
- **Combos:** `…05`'s combos are a real combo's shape, its legs rewritten to three Champions League games in the feed on
  2026-11-24 (Real Madrid vs. PSV over 2.5, Manchester City to win, Arsenal -1.5): one backed ("Yes"), the same held as
  "No" (betting against it), and one with a tennis leg; only the first should show. `fixture-sharp-b` gets a backed 2-leg
  combo (the Grizzlies, in the feed, and the Lakers, not in it).
- **Tracking:** `prev-fantasy2.json`'s picks are synthetic: one settled from `…05`'s own resolved (lost) position, one from a
  real `/v2/resolutions` response (the Alverca row `0xd997…`, payouts 1/0), one older than 30 days, one already won, one
  still open, and a draw that resolved 50-50 (void: half the stake back). Three tracked combos (kind "combo") settle from
  synthetic resolutions: won (both legs won), lost (one leg lost) and one with a void leg (it comes off; the other leg
  won, so the combo won). All of them, and the Alverca row, are read in one batched
  `resolutions?condition=a,b,...` request (sorted ids, at most 20 at a time) as the tool sends it.

Built by a one-off script from a live run recorded with `--record` (kept outside the repo).
