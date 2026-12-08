# Fantasy 2.0 tool fixtures (day 2026-11-23)

Inputs for the offline run of `tools/fantasy2.py` used by `tests/fantasy2-tool.test.mjs`:

    python3 tools/fantasy2.py --offline --fixtures tests/fixtures/f2 --day 2026-11-23 --out <file>

The same command writes `tests/fixtures/fantasy2-2026-11-23.json` (the tab's test fixture); the tool test checks the two
are identical, so after changing the tool, run it again with `--out tests/fixtures/fantasy2-2026-11-23.json`.

| File | What it is |
|---|---|
| manifest.json | the day and the inputs shared with other suites: `../injuries-2026-11-23.json` (injury report), `../data-2026-11-23.json` (game feed, for the feed game ids), and `prev-fantasy2.json` |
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
- **Synthetic open picks:** none of these accounts held a game ending within 3 days of the capture, so their OPEN pages
  start with made-up open positions on 2026-11-23 / 24 games (Hornets vs. Grizzlies held by `…05` and `fixture-sharp-b`,
  the other side by `fixture-sharp-c`; 76ers vs. Trail Blazers; Rockets vs. Clippers; an Arsenal game; a tennis match and a
  Nov 30 NFL game that must be left out), with fake condition ids `0xc0c0…`.
- **All-time figures and two more accounts** (for the rule that a market maker is judged on the size of its all-time
  profit, gain or loss, and that an account losing money overall is never followed): the followed `…05` and `…04` accounts'
  `user-stats` realized profit is set positive (`…05` +612,450 on 14.5M volume; `…04` +48,210 on 1.5M), and two synthetic
  sports-board rows are added with their own `user-stats` and no positions: `fixture-overall-loser` (`…09`: 310 trades,
  -450,822 all time on 9M volume, counted as losing) and `fixture-volume-loser` (`…10`: 1,852 trades, -3,375,170 on 267M
  volume, a high-volume trader by the volume rule though it is losing). Neither is followed.
- **Combos:** `…05`'s combos are a real combo's shape (legs re-dated to 2026-11-25): one backed ("Yes"), the same held as
  "No" (betting against it), and one with a tennis leg; only the first should show.
- **Tracking:** `prev-fantasy2.json`'s picks are synthetic: one settled from `…05`'s own resolved (lost) position, one from a
  real `/v2/resolutions` response (`resolutions?condition=0xd997…`, payouts 1/0), one older than 30 days, one already won,
  one still open.

Built by a one-off script from a live run recorded with `--record` (kept outside the repo).
