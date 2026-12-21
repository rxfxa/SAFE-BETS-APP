# Safe Bets: project memory

Read this first. It is the memory of this project across sessions: what is built, where it lives, what runs on a schedule,
and how the owner wants things done. The nightly run adds a dated line to "Change log" and refreshes "Open items".

## The app
- Live: https://claude.ai/artifact/QbHWjenPNPvnc7D16qa1ZW (artifact slug bf0ba756-3c90-4ae3-9ea1-d8d26fe6d3a5), published from this repo.
- Repo: rxfxa/safe-bets-app, branch `claude/sports-parlay-enhancements-o4td79`. Never push elsewhere without the owner's OK.
- A vanilla JS single page (`index.html`) plus modules that use the `window.SB` v2 API (registerTab, goTab, saveParlay, ticketCard,
  p1, parlayProb, simGame, ...): soccer.js, sim.js, lottos.js, ufc.js, slipcheck.js, polymarket.js, upsets.js, pattern.js, plan.js, firsttd.js, pastslips.js.
- Engine (index.html): soccer and NHL priced from exact score grids; NBA, NFL and college football from 100,000 seeded simulations per game.
  Same-game legs are priced jointly.

## Pro interface (2026-11-24; spec: docs/pro-interface.md)
- The owner asked for "an exact 1:1 kind of interface" of rotobot.ai, to do what it does. We match its layout and function, keep our own name, logo and words, and never copy RotoBot's branding, images or text.
- **Shell (index.html):**
  - left sidebar (260px) with a BETTING / FANTASY switch (`body.mode-fantasy` turns the accent green);
  - on phones, a top bar (menu, logo, Ask) and the sidebar as a drawer (`SB.openNav` / `SB.closeNav`; tests open it before clicking a tab or the search box);
  - navy `#030712` with cyan `#00d3f2` / `#3ec4ff`, Rubik + Inter + JetBrains Mono;
  - default screen: Chat.
- **Sidebar groups:** Research (the new screens), Safe Bets picks, Your bets, Games, Tools. Fantasy mode shows Chat, Start / Sit, Trade Analyzer, Rate My Team, Rankings, Players, Stat Explorer, Fantasy Parlay.
- **New screens (one module each, `SB.ui` components from ui.js, `SB.engine` read-only model access):**
  - ask.js (Chat: the `sample` capability with page tools; a model-only mode when AI isn't available). Breakdowns (2026-11-25, owner: "a breakdown of what went right or wrong with players stats or parlay ... fully verse ... any sport question about any player"):
    - tools player_stats (any player in season.json: totals, per game, last games, splits, next game, injuries, headlines), review_player (one game vs the line or his average: how close, workload, margin, opponent, form; reasons split into facts and possibilities), review_parlay (the app's picks, My Parlays or typed legs: each leg graded, the leg that broke it, near misses, links, track record), team_report, leaders, track_record; each draws a card;
    - rules: tools for every current-season number; general knowledge only for background, labelled "general knowledge (may be out of date)"; breakdowns go what happened → why it likely happened → how close → what it says; no hindsight words, never "due";
    - grading matches the morning run's `res` on every recs.json leg; anytime TD = TDs he scored (passing TDs only when said); a push is its own status; a player with no box-score line since his last game is said to have not played;
    - limits said in the app: soccer club codes differ between the feed and ESPN (unlinked clubs say so), season.json keeps 15 games for NBA / NHL / soccer, no threes / steals / blocks / shooting / saves;
    - **several parlays at once** (2026-12-04, owner: "build me 5 sets of solid 3 leg parlays they can be any sport and player props too"): up to 5 parlays, each on games no other one uses; "solid / safe / reliable" = every leg 72%+; props include (one in each) / only / none ("without props"); same game parlays ("sgp", one game each, the likeliest full-length one of the nearest 16 games); several sports, or one parlay per sport ("one NBA, one NFL, one soccer"); a day (a date, tomorrow, a weekday); a game on the slate (the first parlay gets a leg from it). A plural with no number builds 3. build_parlay takes count, sports, per_parlay, plan (one sport per parlay: "1 nba parlay and 2 soccer parlays", "2 nba and 1 soccer", "a soccer one", "for each sport"; up to 10 entries, 5 built, a failed entry hands its slot on), mix (legs by sport inside a parlay: "1 nba 1 nfl 1 soccer", "one nba leg and two nfl legs", "every sport"), props, same_game, game, day, new_games and returns `warnings` for what it couldn't do (a prop that didn't qualify, a sport with no parlay, a short parlay); the answer lists them, plus a payout it doesn't aim at and any words it didn't read ("Not used by the builder: ..."). Leg counts read: "4 legs", "4 nba legs", "5 solid legs", "4 legged", "5 player props", and before a singular parlay word "a 4 prop / 3 game / 6 player / 3 team parlay" ("3 game parlays" stays 3 parlays). Questions that ask for one build it ("Is there a safe parlay tonight?"); "how do parlays work?" doesn't. "On Tuesday" in a build request is the coming Tuesday. A named team's game on another day than the one asked is swapped for its game that day or left out (said); a same game parlay on a game that can't make one names that game. Also said, never silently changed: more than 5 parlays or legs outside 2-10, a day that has passed (refused), a sport the builder lacks (college basketball, MLB, ...), two risk levels, leg counts, days or kinds (parlays + SGPs) in one request (one is built; with AI on, Claude takes it), a parlay short because of the 2-legs-a-game limit, the same build twice in one answer, a priced parlay with no room for its card. "Different / more / another" parlays leave out the games of the chat's earlier parlays ("different games" is not a follow-up). A short slate widens to the week's games; same game parlays also use unpriced games with player legs. An answer holds 5 parlay cards + 4 others (saved: 9); the history sent to Claude lists each parlay's legs.
    - **plain build requests skip the AI** (owner: "use less data / usage"): a build request whose every word the engine reads (ENGINE_W in ask.js: counts, legs, risk, sports, props, same game, a day) runs on the engine even when Claude is available, with the note "Built by the app's own engine (no AI needed)". A team, a player, "no / without / only", a payout, a stat or any other word sends it to Claude as before (tests/ask-parlays.test.mjs);
  - insights.js (Insights flip cards + Prop Explorer table);
  - **the four reads (grades.js, 2026-12-10; owner: "add this style [propseason.com] ... copy the overall way the info looks and things that our app is missing", layout unchanged):** every prop gets (01) a matchup grade A+ to C- for the defense he faces: what that team allowed a game of this stat to his position group (NFL / college QB-RB-WR-TE, NBA G-F-C, NHL forwards / D) from season.json, ranked against every team in 9 bands (A = gives up the most; flipped for unders; NBA / NHL use the last 28 days because their logs keep 15 games; soccer not graded: club codes differ). Green = soft spot, grey C = no edge. (02) the projection vs the line, (03) a hit-rate strip STREAK · L5 · L10 · L20 · SEASON ("Logged" when the log isn't the whole season), (04) "The read": one paragraph built by fixed rules (no AI) from the other three; only C- counts against a prop; never "bet this". Shown on the Prop Analyzer ("The four reads" card), Insights cards (grade chip by the matchup, "Defense grade" on the back) and Prop Explorer (Grade, L5 · L10 · L20, Streak columns; a Grade ranking). Components SB.ui.grade / strip / read; ui.table cols take `html: true`. tests/grades.test.mjs recomputes the defense table from the fixture. propseason.com's app needs a sign-in and its data host is blocked, so only its public page was studied (its age gate couldn't be clicked);
  - propan.js (Prop Analyzer), players.js, statx.js (Stat Explorer);
  - slate.js (Games), sharp.js (Sharp Board: Polymarket vs the books, since we have no money / ticket splits);
  - news.js (Highlights: ESPN links, tools/news_fetch.py);
  - builder.js (Parlay: swipe + generate + slip);
  - ffb.js (fantasy screens).
- **Honest gaps shown on screen:** no sportsbook prop prices (we show model chance + fair odds), no betting splits, no hosted video, no league sync, no MLB / F1.
- **season.json** (tools/season_tables.py, from leg_pairs.py's ESPN box-score cache): every player's season totals and game logs for NFL, college, NBA, NHL, soccer. It is loaded only by the screens that need it (`SB.season()`).
- **Tests for new screens:** tests/lib/harness.mjs (fixtures pinned, clock 2026-11-23T12:00Z): ask, insights, propan, players, slate, sharp, news, builder, statx, ffb.
- **Data use (2026-12-04, owner: "try to use less data"):**
  - data.json is the only file re-read on every 10-minute refresh. Every other data file is shared app-wide through `SB.json(file)` (index.html): one copy, re-read at most hourly, each caller gets its own parsed copy, a failed or half-written read keeps the last good copy. Fetches use `cache: 'no-cache'` (revalidate), not no-store (plans.json stays no-store).
  - A hidden tab skips its refreshes and catches up once when shown again.
  - A file that fails to load is said and tried again, never shown as empty: season.json (SB.season; Chat retries once per question, shared by its tools), Chat's form / trends / news, ufc.json (the tab says it couldn't load; retried 30+ s later, one read at a time).
  - Every shared read (SB.json) and the data.json read give up after 30 s (tFetch in index.html), so a stalled download can't hold up later refreshes.
  - Tab-only files load when their tab opens: form.json (Upsets), trends.json (Team Trends; Games reads it lazily), ufc.json, season.json (Chat loads it with the first question that needs box scores, or when saved answers show box-score cards).
  - Measured on the test fixtures: startup about 4.4 MB → 2.3 MB of data files; each refresh about 3 MB → 50 KB (plus the hourly re-read).
- **Box-score dates are UTC** (a 4 PM PT game is dated the next day). A logged game counts when it is before the priced game's UTC date and not after today's UTC date; cutting at the Los Angeles day drops last night's game on back-to-backs.
- **Chat safety:**
  - Card numbers come from the engine only.
  - A price counts only if the viewer typed it.
  - A line counts only if the viewer typed it or it is the app's own.
- **Polymarket matching** (Sharp Board, Games leans, Polymarket tab): a strict matcher, `__sharp.match`. A bare college nickname counts only when the abbreviation runs through the full name, and ties don't match.

## Private beta and the web version (2026-12-19)
- **The owner asked for:** 10 beta testers, 21+, invite-only accounts with a texted 6-digit code, a group chat, shared bets ("like Polymarket": track, copy), an admin side only they see, no direct access to the app, and a web URL that isn't the claude.ai link.
- **Safe Bets Beta** (beta.html): https://claude.ai/artifact/RBKQe8F8NKUzgwYmG91Sqe (private; testers are invited by email as Editors with the public link off, because outside viewers by public link can't save data).
  - Steps: 21+ terms (DOB, 4 boxes; under 21 sticks) → account (name, phone, one-time invite code) → the owner presses "Make text code" on the Owner tab and texts it by hand (no SMS service: no server, no API keys) → app tabs: Safe Bets app (embeds the main app with input {beta: 1}), Beta group (chat), Bets (copy), Leaderboard, My bets.
  - Limits: 10 seats, one per invite code / phone / email, worked out the same way on every page from `claims` (earliest wins). Codes and phones are stored as PBKDF2 hashes. All checks are client-side (a tester with devtools could mark themselves verified): said to the owner.
  - db rules: accounts / vc / ownerinv owner-only; invites, claims, members, chat, bets readable by members, each writes their own `{self}` doc. tests/beta.test.mjs runs it on a mock store.
  - "beta report" from the owner = read the beta db with ArtifactData and summarise accounts and bets here only.
- **Main app lock** (index.html #betaLock): on claude.ai only the owner, or the app embedded by the beta page, gets in; others see a link to the beta. Local copies (tests) skip it.
- **Web version:** GitHub Pages from this branch (turned on 2026-12-19 by the owner as rxfxa; never use the rxfxaa account): https://rxfxa.github.io/SAFE-BETS-APP/ (capitals: the path is case-sensitive). Off claude.ai the app asks for a personal access code (the Plans codes, signed by the owner's key; any plan opens it; remembered per browser). plans.json `webOnly: true` keeps codes off on claude.ai. The owner's public key went into plans.json on 2026-12-19, so web codes work. tests/webgate.test.mjs. The repo is public, so the code is readable there.
- **Chat (ask.js) uses little AI:** plain lookups (player stats, a prop, a game, a team, leaders, top props, track record, start / sit) are answered by the engine with no AI call; questions with why / how / should / break down go to Claude at low effort with a short history (owner: ~10 users, "use the least amount of data").
- The owner's setup steps were sent as a PDF.
- **Landing page (landing.js, 2026-12-19; owner: "an advertising platform kind of look ... keep up with the winning slips"):** what anyone sees before unlocking (web version with the email + code form; claude.ai viewers with the beta link): hero, the full 30-day record next to the winners (honest: wins and losses, model chances, slips saved after a game started left out), recent winners from recs.json, featured.json (slips the owner sends in, first; the owner's 11-leg cashed-out combo: $5.40 → $300.09, 9 hit and 2 open), how it works, plans, 21+ / 1-800-GAMBLER. No other company's names, logos or screenshots (owner: "no trade mark").
- **One email per code (2026-12-19):** Owner tools needs the tester's email; the code carries a hash of it (`m`), and the web lock and the Plans page ask for email + code. Older codes without an email still work. "Text it" / "Email it" open the owner's own Messages / Mail with the code filled in (no server). IP tracking was asked for: not possible without a server (GitHub Pages and the artifact can't log visitors); the claude.ai beta's sign-in is the stronger check.
- **Fantasy parlays: at most 2 legs a game** (FZ_PER_GAME in index.html; owner 2026-12-19: "only 1-2 leg per game ... don't overdo it"); a thin day gives a shorter slip, said on the card.

## Plans and access tiers (2026-11-25; tiers.js, plans.json, tools/license.mjs)
- The owner asked for "a subscription based payment system ... fantasy only, betting and fantasy ... and everything the app offers (Low-Mid-High Tier). More money more access".
- **Owner's choices:** unlock codes on this link (no server), Stripe payment links, these prices and tiers, and a free preview.
- **Tiers:**
  - **Free (owner, 2026-11-25: "only be able to see odds ... parlay builder is accessible but thats it. No generated parlays or your parlay picks"):**
    - odds only: Games (leans locked), the sport tabs (no "Easiest parlay"), game pages, Odds tools;
    - the parlay builder: Swipe and the slip (Generate locked; the slip's ⇄ recommended swaps and the soccer game page's "Best same-game pairs" are left out; `GEN_SEL` upsell as a backstop);
    - saving (cards' ＋ My Parlays, the slip's Save, the builder's Save) needs Fantasy (`SAVE_SEL`);
    - Games: a game with a paid lean shows "Lean 🔒" (never its side, reasons or a highlighted tile); other games show "No lean";
    - Past Slips (pastslips.js): the day before's settled slips from recs.json, never today's or upcoming ones. A slip shows only once every one of its games is over and it has a result, so a slip with a leg still to play stays hidden. A slip whose games are over with no missed leg but a leg nobody could grade (a first scorer, a player the box scores don't list) shows as "Not fully graded"; a pushed leg comes off the slip like a void one. Betting + Fantasy and up can pick any past day.
    - Every other screen shows a blurred, inert preview whose words and numbers are replaced by dots, with an Upgrade card. A first visit lands on Games.
  - **Low, Fantasy ($9.99/mo, $99.99/yr):** the fantasy screens, Fantasy Parlay, Players, My Parlays.
  - **Mid, Betting + Fantasy ($24.99/mo, $249.99/yr):** every other screen, including Trending with My Parlay Picks, generated parlays and leans (the pseudo-screen `picks`: builder Generate, the sport tabs' parlay, Games leans), AI Chat, Sharp Board, Polymarket.
  - **High, Everything ($39.99/mo, $399.99/yr):** adds Slip Check, the Simulator, every 500,000-run / Watch live button (cards, soccer, Weekly Plan) and the research tabs (Weekend Patterns, Team Trends, Upset Parlays, Stat Explorer).
  - The map is `NEED` in tiers.js; an unlisted screen needs Mid.
- **Codes:**
  - Format `SB1-<base64url JSON {v,t,e,i}>.<ECDSA P-256 signature>`, checked in the browser against plans.json `publicKey`.
  - Expiry is checked against the newer of the device clock and the feed's server time.
  - plans.json `revoked` lists cancelled code ids.
  - A code unlocks one browser (localStorage `fm2.pw.code`).
- **Owner tools** (Plans page, bottom; everything stays in the owner's browser):
  - create or restore the signing key, which unlocks that browser automatically through a possession check;
  - make codes (month +3 days, year +3, 7-day trial, never) with a message to send;
  - cancel codes;
  - make the plans.json settings (public key, Stripe links, contact, revoked).
  - `node tools/license.mjs keygen|issue|check` does the same from a computer (key file mode 600, outside the repo).
- **Switches:**
  - Plans stay off (everything open) while plans.json has no `publicKey`; on localhost too unless `enforceLocal`, so the other suites never see the lock.
  - A key once seen is remembered (`fm2.pw.pk`), so a slow or blocked plans.json does not open the lock.
- **Honest limits, shown on the Plans page:**
  - The app's files are public, so this stops casual visitors, not determined ones.
  - The owner sends each code by hand, and payments are checked by the owner.
  - Automatic code emails would need a server.
- **To switch plans on:** the owner sends the public key, Stripe links and contact from Owner tools → "Make plans.json settings". Put them in plans.json and publish with tiers.js and plans.json.

## Tabs (Find bets group, roughly in order)
- **Trending → 🧠 My Parlay Picks.** Chosen once a day for one Los Angeles day:
  - three 3-leg exact-score parlays;
  - a 5-leg same game parlay;
  - a 10-leg mix covering every league;
  - a 15-leg NBA props parlay (lines a point or two under the average, with a toggle for over), 2 per game, every game;
  - 3- and 5-leg underdog moneylines (25-46%).
  - Source order: mypicks.json from the daily run, then the device's lock, then build and lock.
- **Parlay Checker (checker.js; spec docs/checker.md; 2026-12-08, owner: "run the same checker of your parlays and other peoples and suggests parlays for next day ... for the betting section"):** right after Trending, betting mode only, Mid tier (`NEED checker: 2`).
  - **Next day:** the same kinds as My Parlay Picks for the next Los Angeles day (`SB.engine.buildPicks(day)`, ids `nd-*`, ⇄ and 500,000 runs), only on games in the feed (owner's choice: "Wait for the feed fix", no backup prices). With no feed games for that day it says so; on a feed 24-48 hours old the cards sit under "hasn't updated since"; on a feed 2+ days old (frozen, as since Dec 3) no cards are built at all and the tab says next-day parlays are waiting for the feed (nothing saved for grading); when My Parlay Picks are already for that day it links there instead. The sharps on tomorrow's feed games with our chance next to the price they paid, and a copy parlay (sides held by 2+ followed bettors).
  - **Ours vs theirs:** before the games, every open parlay (ours as the app saved them, before any swaps on this device; theirs from fantasy2.json's bettors) with our chance, fair odds, the price paid, the gap and a flag at 3+ points under it. Started games show our pre-game chance with no gap; a parlay with a lost leg shows "Lost"; a ruled-out player is marked and left out. Spreads / totals off the ladder are priced from the game's own sims (joint per game). After the games: graded results (recs.json, fantasy2.json `tracked`). Track record side by side, ours by kind from the id (`mp-*`, `trend-mixed`, `nd-*`, ...; `mprep-*` left out), void / pushed legs off the slip, small samples labelled.
  - **Next-day parlays saved:** `recs.mjs snapshot` renders the tab and saves its `nd-*` cards under tomorrow as tab `nextday` (tools/recs_merge.mjs), titled "Next day · <title>", unless My Parlay Picks are already for tomorrow. They are graded like the others, have their own row in "How our parlays did" and Past Slips, and are left out of the lessons and Fantasy's record. Chat reads a title as My Parlay Picks' own parlay unless it says "next day", and counts a next-day parlay under a kind only as "next day".
- **Fantasy Parlay:**
  - the fantasy ticket and high-yield tickets;
  - a same game parlay (pick a game, 2-10 legs);
  - a 20-leg safest combo on one day;
  - **reception legs (NFL / college)**: receivers' catches from their last 4 ESPN box scores (nflrec.json, tools/rec_last4.py), each with his levels (ladder of lines and chances); a 4-leg reception parlay, one catcher per team;
  - **duo / trio stacks**: same-team starters by role (playmaker assists + scorer points + big rebounds; never two players on one stat), close games first, last-4 box scores, substitutes, legs and games scrollers. The box scores show NBA teammates' lines barely move together (link +0.06, not reliable), and the page says so.
  - **legs that help each other** (helpHTML): pairs grouped by kind, touchdown pairs first, each priced together vs unrelated, "Add both", and a paired parlay. Pair kinds include a back's TD + rushing yards, a receiver's catches + yards, QB + top receiver, a player + his team's win, NBA points + rebounds, NHL point + shots.
- **Upset Parlays (upsets.js):**
  - underdogs and draws from Polymarket;
  - researched form (form.json) and a form-backed parlay;
  - a streak check (who each run came against);
  - close games with an edge (home side, opponent injuries).
- **📅 Weekend Patterns (pattern.js), three views:**
  - **🔮 Next weekend:**
    - crazy-weekend meter: the exact chance that 40%+ of the round's big favourites (60%+) drop points, vs a typical round of the same leagues with the same number of big favourites;
    - a round, once forecast, is kept until it ends: games that kick off keep their pre-match leg, finished ones count as they ended (the feed's finished games have no prices);
    - likeliest to slip (research estimate, reasons with what the research found about each);
    - unbeaten runs on the line;
    - parlays: 3-upset lotto, full chaos 5, unbeaten runs end, the steady weekend.
  - **🔬 6 seasons** (pattern.json "research", tools/weekend_research.py):
    - 15,112 games, 7 leagues 2020/21 to now, closing odds; 2,870 European games (tools/euro_games.json, ESPN) matched by tools/teamnames.py;
    - 15 causes tested by logistic regression vs similar-priced favourites with Holm correction. **None held.** Hint only: underdog unbeaten in 5+ (OR 1.40, p 0.03);
    - big favourites failed 1,166 vs 1,287 margin-free priced, but backing all at real closing odds returned +0.4% (break-even: it is the margin);
    - crazy rounds 17 of 213 vs ~25 by chance; no clustering;
    - unbeaten runs of 10+ ended less often than priced (155 vs 179).
  - **🐦 The tweet:** the 90-day test of "weekends when all big teams lose / 80% draws" (not true), the live round and its parlay mix.
- **📈 Team Trends (trends.js, trends.json from tools/team_trends.py):** every team's last 7 / 30 days, months and season: record, over/under rates, as favourite / underdog vs prices, streaks; upset watch and over/under leans for next games with reasons and sample sizes (soccer from football-data.co.uk CSVs, NBA from ESPN scores and posted lines); a trend parlay card.
- **🌙 Body Clock (bodyclock.js, bodyclock.json from tools/body_clock.py; research in tools/bodyclock_research.json; High tier):** the owner's Instagram reel (2026-11-25: "Make a different tab based on how she breaks down this… use real data and let's make a Monday night football to remember… take a look at NBA and soccer as well. Does this also change? If so, please mark the tab multi game").
  - **The claim:** West Coast teams beat the spread 68% in night games against East Coast teams (Smith et al., Sleep 1997 / 2013: 70-36 after 8 PM ET, 1970-2011). The 67.9% appears only in later write-ups; nothing peer-reviewed tests NFL games after 2011.
  - **Our re-tests on real closing lines (ESPN pickcenter; football-data.co.uk for soccer), each recounted by a second check:**
    - NFL 2012-2026: 30-25-2 (54.5%, p 0.59; straight-up wins matched the spreads).
    - NBA: 289-289-14 late home tips, 371-369-12 in the East (about 50% over 1,318).
    - MLS: -0.04 league points a game against the odds over 588 games; Liga MX (Tijuana) nothing either. Both near-significant cuts went the wrong way.
    - **No edge anywhere, so the tab is NOT marked "Multi game"** (`research.verdict.multi`; the label follows it).
  - **Three views:**
    - **Monday night** (the next Monday game, broken down): rule check, market (no-vig), ESPN predictor, Polymarket, last meeting, form vs closing lines, key players from season.json (median next to the average), injuries, Monday nights this season, "check before you bet", last Monday's recap. Once the game is priced in the feed: the model's chances, the spread cover from the 100,000 sims, and two same game parlays (4 and 7 legs, ⇄ + 500,000 runs).
    - **The study:** papers and the re-tests with 95% ranges.
    - **This week:** through `upcoming.to`, every NFL night game plus NBA / soccer games 2+ hours apart, each team's body-clock time (4-8 PM window), the rule per sport, market and model (chances shown adding to 100); later rule games in a "Later this season" block (kickoffs can be flexed); notes and the season table follow the sport filter.
  - **tools/body_clock.py:** a failed ESPN fetch fails only its section and keeps the old one; finished summaries cached in .work/espn; Monday doubleheaders prefer the rule game, else the later kickoff. The front end reloads bodyclock.json on every feed refresh.
  - The feed adds NFL games ~4-5 days ahead and prices them with a win chance only (no total), so total-points legs stay out of the parlays.
- **Fantasy 2.0 (fantasy2.js, fantasy2.json; spec docs/fantasy2.md):** right after Fantasy Parlay, both modes. Bench parlays (sneaky bench lines priced from box scores, next man up when a starter is out), Off the books (every line with our chance and fair odds), Sharp bettors (Polymarket's public records only), Great plays and player profiles. Its saved parlays (`f2-*`) are graded into Past Slips and My Parlay Picks' record as their own type, kept out of Fantasy Parlay's record and the lessons.
- **Other tabs:** Soccer Parlays, Point Lottos, Polymarket, Weekly Plan, Best Parlays, NBA Props, First TD, UFC.
- **Your bets:** My Parlays (ledger, grading) and Slip Check (screenshot or typed slips, 500,000-run simulation, recommended changes).

## Every parlay card
- **Swap legs (⇄):** 3+ substitutes of about the same chance that don't clash with the card. No player twice, no two players on one team for one stat, and the card's own rules hold. Kept per card for the day, with undo.
  When a crowded card leaves fewer than 3, the list adds the same player at another line or another exact score in the same game (ranked lower).
- **🎲 500,000 runs:** game by game. Player legs and anytime TDs are correlated normals linked to each other, to their team's simulated margin and to the game total by the measured links (pairs.json); NBA / NHL starters sit late in simulated blowouts. Re-runs after a swap.
- **Legs that help each other (pairs.json, tools/leg_pairs.py):**
  - Measured on this season's ESPN box scores: NFL 162 games, college 822, NBA 248, NHL 334, soccer 545.
  - Each leg "lands" when the player beats his own median (TD / goal: scores). The joint rate is measured within players (pooled per-player covariance), the link is the normal-copula correlation, with a bootstrap over players. It is used only when it survives Holm's correction across all pairs, has 150+ player-games and is at least 0.05.
  - Examples (2026-11-24 run): an NFL back's TD + rushing yards +0.43; WR TD + receiving yards +0.42; TE TD + receiving yards +0.46; QB yards + top receiver +0.57; back's yards + team win +0.44; NBA points + rebounds +0.24; NHL goal + shots +0.43; soccer goal + win +0.34. No longer reliable: an NFL back's TD + receiving yards, TE TD + team win.
  - Yards chances are recalibrated by what happened (pairs.json calib: isotonic knots from walking through the season pricing each player from his earlier games only, shrunk toward no change by sample size). Held out by player, NFL rushing lines priced 65% landed 52% before the fix (calibrated 55%). The yards average counts every game played (a zero is a real result).
  - Same-game legs are priced together on the game's own model: the game's markets settle on each of its 100,000 simulations (or exact scores) and each player leg / anytime TD is a normal linked to that game's margin and total (one linked leg exactly, more by a seeded 20,000-draw simulation); the 500,000-run sim draws the same links, so the card and the sim agree (tested). Spreads, handicaps, double chance and win-to-nil carry the side's win link. Games without a model (started) link a win / total leg to the players directly.
  - Builders add a partner leg that helps (link >= .15) only when the pair costs the card no more than its next best leg from another game, and keep off legs that work against each other (<= -.15). Swaps and the slip say which legs help or hurt each other, with what the research counted ("when he scored a TD, he beat his usual rushing yards 66% of the time vs 46%"). An anytime TD swaps for other anytime TDs (then that game's yards legs).
  - The same player twice is allowed only for two different stats the research links.
- **▶ Watch live** opens the Simulator.
- **★ Rec next to every leg** (and ⇄): the swap list puts one RECOMMENDED pick on top. Every option says why: value, how it fits the card (assists feed a teammate's points), close game or blowout risk, recent box scores, and lessons (kinds of legs that keep missing are flagged and ranked down).
- **The parlay builder** has ★ Rec and ⇄ on every leg too (same rules); picking a swap replaces that leg in the slip.
- **Track record (recs.json, tools/recs.mjs):**
  - The 3:47 AM run grades every saved day (`node tools/recs.mjs grade`): game legs from final scores, NBA player legs from ESPN box scores, NFL / college / NHL / soccer player legs and anytime TDs from the game's ESPN box score (tools/box_scores.mjs, the same morning), then whatever that left pending from season.json's box-score logs (tools/season_grade.mjs, no fetching). Both use season_grade.mjs's rules (settle, legInfo, FIELD, actualOf, parlayResult), the Chat breakdowns' rules.
    - Shared rules: anytime TD = rushing + receiving TDs he scored (passing TDs only when the label says "passing" or the leg is a passing-TD prop); NHL points = goals + assists; a stat with no row in his line counts 0; "under N" with exactly N is `res: 'push'` (NBA too), and a pushed or void leg comes off the parlay (`parlayResult`); a player with no line in a game whose box score is whole is void ("did not play (no box-score line)"), never a miss; `actual` reads "6 rec", "87 rec yds", "198 pass yds", "184 rush yds", "1 TD" / "0 TDs", "1 pass TD", "3 pts", "2 SOG", "2 SOT", "1 goal".
    - ESPN box scores (tools/box_scores.mjs, tests in recs.test.mjs): the game's ESPN event is found as for final scores (espnEvents in espn_scores.mjs) and must be final; its box score comes from leg_pairs.py's cache (.work/box), else .work/recbox, else one ESPN summary fetch (kept in .work/recbox, never in leg_pairs.py's cache, so pairs.json and season.json keep their own games). boxOf() is a port of leg_pairs.py's extract(); a test runs both on saved summaries and they must agree. No line = void only when both teams have lines (3+ football, 10+ NHL, 11+ soccer) and nobody in the game shares his last name or its first 4 letters (else pending). ESPN's football box scores list only players with passing / rushing / receiving numbers, so a player who took the field and did nothing there is void too.
    - season.json (tools/season_grade.mjs, 2026-12-08): the row dated the UTC day of the leg's start; the player's own team + that date pin the game (team codes through a fix list checked first: the feed's BSU is Boise State, ESPN's is Buffalo State; soccer matches by unique name + home / away only); no line in a game whose box score is in season.json (his team's result that day, teammates' lines) is void; otherwise pending (name not found, game not in season.json yet, NHL / soccer logs' 15-game window). It fills legs the ESPN pass couldn't reach (a failed fetch, a game ESPN's boards can't match) and works offline (tests on tests/fixtures/season-grade-2026-12-07.json).
    - The feed drops finished games after a day or two. A game that has left it is settled on ESPN's final score (tools/espn_scores.mjs). The team names come from data.json's git history. Each side must resolve to one ESPN team: the unique best on the boards, half its distinctive words matched including a location word, or the same abbreviation. The game must be the event holding both teams, kicking off within 3 hours. A failed fetch leaves the game ungraded. Soccer finals after extra time or penalties stay ungraded. Such legs carry `via: 'ESPN'` (tests/espn-scores.test.mjs).
    - An NBA player missing from a final box score (inactive) is void, unless someone in the game shares his last name (then the leg stays pending).
  - It then saves the new day's parlays (`node tools/recs.mjs snapshot`, after make_picks and fantasy2.py), plus the Parlay Checker's next-day parlays under tomorrow (tab `nextday`, "Next day · <title>"; skipped when My Parlay Picks are already for tomorrow).
  - "How our parlays did" shows on My Parlay Picks (all types) and Fantasy (its own types).
  - A My Parlay Picks card that misses a leg gets a "Replacement" card of the same kind, from games still to play.
  - "Lessons so far": each kind of leg's hit rate vs what the model expected (memory of what loses), with what to do next time.
- **Player model:** season average, with recent form (playerform.json) counting 30%. The team's expected points come from the total and spread. In blowouts (15+ NBA, 17+ NFL, 21+ college), starters ×0.8 and bench ×1.15 (not for yards: the measured game-script link covers it).
- **NFL / college yards legs (nflplayers.json):** rushing (backs, running QBs), receiving (WR / TE / RB), passing (QBs), each a normal with the player's spread shrunk to a measured a + b·mean model. A player who missed his team's last game is left out.

## Look
- Long descriptions (.why / .note / reasons) clamp to 3 lines with "Read more" / "Show less" (clampLong, runs after every render).
- Clean theme (2026-11-23): slate background, flat rounded cards, Inter font, no italics / caps / glows, pill chips and price buttons (a Polymarket-style override block at the end of index.html's main style). Logo and layout kept.

## Data files (who writes them)
| File | Written by |
|---|---|
| data.json | tools/feed_build.py in the 3:47 AM run (since 2026-12-14: ESPN schedules / finals + every sportsbook ESPN lists + Polymarket, made margin-free and averaged; tests/feed-build.test.mjs). The old hourly task no longer writes it |
| polymarket.json | tools/polymarket_fetch.py |
| ufc.json | tools/ufc_fetch.py |
| mypicks.json | tools/make_picks.mjs (3:47 AM run) |
| injuries.json | research runs (NBA teams playing that day) |
| nbaroles.json | Basketball-Reference season averages for all 30 teams (refreshed 2026-11-23) |
| form.json | tools/form_teams.py → tools/form-research.wf.js → tools/form_merge.py |
| playerform.json | tools/nba_last4.py (ESPN box scores) and tools/player-form-research.wf.js → playerform_merge.py |
| nbalast4.json | tools/nba_last4.py |
| pattern.json | tools/weekend_pattern.py (90-day block; football-data.co.uk CSVs; fixtures in tests/fixtures/fd), then tools/weekend_research.py adds "research" (run it after) |
| tools/euro_games.json | tools/euro_games.py (`--recent 21` daily; the full history once) |
| .work/fdhist/*.csv (not committed) | tools/fd_history.py: 7 seasons × 7 leagues, past seasons kept |
| nflrec.json | tools/rec_last4.py (ESPN box scores, NFL / college receivers on upcoming games) |
| pairs.json, nflplayers.json | tools/leg_pairs.py (7:32 AM run; box-score cache in .work/box, only new games fetched) |
| firsttd.json | tools/leg_pairs.py refreshes every NFL team's season TDs from box scores (game-day "status" notes kept) |
| trends.json | tools/team_trends.py (7:32 AM run) |
| recs.json | tools/recs.mjs: each day's recommended parlays, graded the next morning (30 days kept; player legs via tools/box_scores.mjs) |
| bodyclock.json | tools/body_clock.py (7:32 AM run, after season_tables.py): this week's night games with body-clock times, the next Monday game's breakdown (ESPN summaries, cached in .work/espn), last Monday's recap; the research block is copied from tools/bodyclock_research.json |
| season.json | tools/season_tables.py (7:32 AM run, after leg_pairs.py): season tables + game logs, all sports (NBA 0-minute games skipped), and every team's results with scores (`results`) |
| news.json | tools/news_fetch.py (3:47 AM and 7:32 AM runs; ESPN news API): headlines and videos for Highlights |
| fantasy2.json | tools/fantasy2.py (3:47 AM run, after the injury report and before `recs.mjs snapshot`; spec docs/fantasy2.md): Fantasy 2.0's bench lines and parlays from ESPN box scores (shares leg_pairs.py's .work/box/nba cache, same format), great plays, player profiles, and the Polymarket sports bettors it follows (Data API v2, public, no key) with its own tracking. It reads polymarket.json (`--pm`) to match bettors' picks to feed games, so it runs after polymarket_fetch.py. Each pick carries market / side / line / gid / key for the Parlay Checker (BTTS is `BTTS` / `BTTSN`; the kind comes from the market slug); settled tracked picks keep only the fields the checker reads, so the 300 KB limit thins lines last |
| props.json, scorers.json, firsttd.json, firstbasket.json, playerstats.json | older research files |

## Scheduled tasks
All of these fire into this session (`session_01BXNfXbMbY5NYSUdc1M3X6r`). Times are America/Los_Angeles.
- **3:47 AM daily, "Safe Bets: daily data refresh + My Parlay Picks"** (trig_0154hy44mSKH3UCJM4kjvses): game feed, Polymarket, UFC, NBA injury report, grade yesterday (recs.mjs grade), make_picks, Fantasy 2.0 (`python3 tools/fantasy2.py`, writes fantasy2.json; it reads polymarket.json, so after the Polymarket step, and must run before the snapshot, which saves its parlays as tab `fantasy2`), snapshot today (recs.mjs snapshot; also saves the Parlay Checker's next-day parlays as tab `nextday`), publish.
- **7:32 AM daily, "Safe Bets: morning form research"** (trig_01HGBuKM416rUSPocccDMoui): nba_last4 box scores, team form, player form, weekend pattern + 6-season research and crazy-weekend forecast, body_clock.py (Body Clock tab), injury re-check of every picked leg, publish. Done by 8 AM as the owner asked. **Do not change its schedule.**
- **11:34 PM daily, "Safe Bets: nightly memory + build save"** (trig_01EfBa9zKHBDbwWgywjhNQPV): updates this file, commits and pushes, runs the tests, makes sure the live app matches the repo, and every 2nd day sends the owner's digest.
- **Sunday 8:17 PM, "Safe Bets: weekly slip grading and report"** (trig_01F9w4ED73EpBHW6db2vSDdf): grades Weekly Plan slips and reports SAFE / COIN FLIP / LOTTO / big slips / POLYMARKET.
- **Hourly at :55, "FirstMove hourly games refresh"** (trig_011dcsKBB9zytWc2jL2e3jdQ): the old feed task; finds no sports data tool since Dec 3 and publishes nothing. Not ours to change without the owner's OK.

## How to publish
- Artifact publish with url = the app, file_path = index.html, files = only the changed modules and data files. (brand/icon-*.png are on the artifact but git-ignored by `*.png`; the local copies match.) data.json goes out with the 3:47 AM run (feed_build.py). grades.js goes with ui.js, propan.js and insights.js. The Parlay Checker needs checker.js with index.html, tiers.js, pastslips.js, ask.js and fantasy2.js (and fantasy2.json). tiers.js and plans.json must be on the artifact (plans only switch on with both); publish plans.json again whenever its key, links or revoked list change.
- **If refused for a newer version:**
  1. Compare the saved live copy's sha256 with `git show <commit>:index.html` for recent commits.
  2. If it equals one of ours, publish again unchanged and it goes through.
  3. For supporting files that weren't read this session, read them first (action read, paths).

## Tests
- `node tests/<name>.test.mjs` (Playwright + Chromium preinstalled). There are 55 suites (tests/fantasy2-tool, tests/fantasy2 and tests/checker included), all on saved fixtures with a fixed clock, so they don't depend on the live feed. Exceptions on purpose: the file checks in lottos.test (live injuries.json / nbaroles.json), polymarket.test (live polymarket.json) and playerform-tools (pick_players.mjs on the live mypicks.json). A suite that fails only on a thin or frozen feed should be pinned to a fixture, not loosened.
- New features get a test file. Run the whole suite before publishing:

  `for t in tests/*.test.mjs; do node $t; done`

## Network
- The environment allows Polymarket (gamma, clob, data-api), ESPN (www.espn.com, site.api.espn.com), propseason.com (2026-12-10, to study its look), fbref.com, www.basketball-reference.com, and football-data.co.uk (both hosts).
- Most other stats sites are blocked, so prefer these. site.web.api.espn.com is not allowed.

## The owner's standing preferences
- **Fast:** keep it quick. Use few agents unless asked; delegate only independent work. (2026-12-04, owner: "Why so many agents get it done": no review rounds with many agents unless asked; test, fix, publish.)
- **Updates, about once every 2 days** (owner, 2026-12-01: "keep these updates to a minimal once per 2 days"):
  - The runs themselves stay daily (picks need it). Each scheduled run replies in one line, plus a second line only when something needs the owner (a failed step, test or publish; a picked player out or questionable; an unverified team).
  - The details go to .work/digest/<date>-picks.md and <date>-research.md (not committed).
  - The nightly run sends a short 2-day digest when the last one is 2+ days old, then updates the date below.
  - Last owner digest: 2026-12-20.
- **Honest numbers:** never "guaranteed", never treat 90% as certain, never claim a loss is "due". Show model estimates as estimates, label small samples, and don't invent stats.
- **Research for real:** verify with a second source where possible, and say what couldn't be verified.
- **500,000 runs** for any simulation. Swap legs on parlays.
- **Points over assists / rebounds, for NBA parlays and Fantasy:** prefer points legs (STAT_PREF in index.html: a selection bonus in ticket building, NBA picks, highest-floor legs and swap ranking; PTS_PREF in plan.js for Weekly Plan; duo/trio stacks lead with the scorer; never added to a chance). Keep reporting how each stat actually hits (Lessons).
- **Security:**
  - Never ask for, store or use API keys, wallet keys or seed phrases.
  - A Polymarket API key was once pasted in chat: never use it.
  - Bets are placed only by the owner (tools/place_slip.py runs on their own machine).
- **Commits:**
  - End with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01BXNfXbMbY5NYSUdc1M3X6r`.
  - No model names in code.
  - Commit and push work when done; the stop hook insists.

## Open items
- **NBA rosters (nbaroles.json, Basketball-Reference, Nov 23):** not refreshed since, so traded players get priced for their old team (Hachimura for LAC on Dec 20; Murray for NOP in Dec 20's 15-leg props: graded void). Dec 20 moved 9 players by hand (Nuggets-Clippers trade, Murray / Green, MPJ, Trey Murphy III, Jordan Poole). Fix: refresh nbaroles.json from Basketball-Reference's team pages, or have the picks take each player's team from his latest ESPN box score (nbalast4.json / playerform.json).
- **Game feed:** frozen Dec 3-13 (the hourly task lost its sports data tool); rebuilt Dec 14 as tools/feed_build.py in the 3:47 AM run. The hourly task "FirstMove hourly games refresh" still fires and finds no tool (harmless; it isn't ours to change without the owner's OK). This session's worker was then down Dec 14-18 (no picks Dec 13, 14, 18); a catch-up on Dec 18 rebuilt the feed, graded and made Dec 19's picks. polymarket.test (live data) should pass again on the new feed.
- **Snapshot saves parlays on games already played (found 2026-12-08):** `recs.mjs snapshot` doesn't check a leg's start. On the frozen feed, yesterday's games still read as upcoming, so the tabs' parlays on them get saved under today and graded: Dec 4 has 12 such parlays (5 "won", e.g. NBA Props fs0-fs2, fsday0, Fantasy's sgp), Dec 8 has 9 (fs0 "won" on Monday's MIA @ IND; Fantasy hy5 / hy10 / hy15 / sgp / stk / pairs and upMain carry Monday's legs). They inflate Past Slips and the Fantasy / NBA Props records. Fix proposed to the owner (Dec 8 digest): skip any parlay with a leg that started before the snapshot, and drop those 21 from recs.json. Not done yet.
- **Polymarket wallet:** not saved in Settings, so the weekly report can't sync positions. Only the owner can add it.
- **Weekly Plan slips (plan.js):** the SAFE miss is fixed (2026-12-08, see Change log). Still open:
  - COIN FLIP (45-55%) can fall short because SAFE is built first and takes the strongest legs: on the pinned Nov 18 slate COIN reads 43.1% (44-49% with other injury files; it was 31%). Letting SAFE aim lower to leave strong legs for COIN, or building COIN first, is the owner's call.
  - SAFE still misses when the working chances can't reach 60% (e.g. a 15-leg SAFE needs about 96.7% a leg); the card says what its legs would need.
- **Search box:** does nothing on most module tabs.
- **Missing soccer leagues:** Europa League, Eredivisie and Primeira Liga aren't in data.json (the hourly feed), so the Soccer tabs can't price them.
- **pattern.json:** results come only from the CSVs (finished games in data.json carry no pre-match chance), so it lags until football-data.co.uk updates.
- **Propseason colours:** offered (Dec 10) to switch to propseason.com's near-black + green; no answer yet.
- **Plans:** the owner's public key is in plans.json (2026-12-19; `webOnly`, so codes apply on the web version only). Still missing: the 6 Stripe payment links (the landing page's plan buttons say "Beta: invite only" until then) and a contact. Tester 1's first code was made before codes carried an email: suggest remaking it with the email. IP / device tracking would need a server (Cloudflare free account offered, owner's call). The owner's first key attempts were made in browsers that didn't keep the key: codes must be made in the browser holding the key whose public half is in plans.json. For a Low (fantasy-only) customer, Chat (Mid) and Stat Explorer (High) stay locked in fantasy mode, per the owner's tier choices; confirm whether that is wanted.
- **Free tier question for the owner:** Games cards show free visitors "Key props · likeliest legs" (the model's 3 likeliest player lines per game, with chance and fair odds), treated as odds like the builder deck. Lock them if the owner counts them as picks (slate.js card(), picksLocked()).
- **Grading coverage:** every player leg with a box-score stat is graded: NFL / college / NHL / soccer from the game's ESPN box score the same morning (since 2026-12-19; before that from season.json a day later), season.json as the fallback. Still ungraded: first TD / first scorer legs, players the box scores list under another name (a player with no line whose last name, or its first 4 letters, someone else in the game shares stays pending on purpose), and games ESPN's boards can't match that season.json doesn't hold either. The box scores carry only offensive stat lines, so a receiver who played without a catch or carry has no line and is graded "did not play" (void), as the rule says.
- **Wrong college team in nflplayers.json:** tools/leg_pairs.py `espn_ab()` matches a feed name to an ESPN location by prefix, so the feed's "Alabama A&M Bulldogs" (AAMU) got Alabama's (ALA) players: Keelon Russell / Ryan Coleman-Williams legs were priced in Prairie View vs Alabama A&M (Dec 5) and sit in the Dec 2, 4 and 5 high-yield parlays. The ESPN box-score pass voids Russell (no line in that game); Coleman-Williams stays pending (a "Williams" played in it). "Texas Southern" → Texas and similar names would do the same. Fix the matcher (e.g. no prefix match when the rest of the name is another school's, or skip a team whose abbreviation isn't in the cache) and check the other prefix matches.
- **Pro interface follow-ups:**
  - Highlights images come from ESPN's image servers; the artifact may block them, in which case sport tiles show.
  - season.json lacks full names for a few college teams (ALB, RGV, WES).
  - A traded player shows one row per team.
  - insights.js could share its season index (`__insights.needSeason`) with builder.js; both work without it.
- **Body Clock:** DAL @ SEA (Mon Dec 7) was never priced in the frozen feed, so it had no model numbers or parlays (final: Seattle 36-10, closed SEA -6.5). Next Monday: PIT @ JAX (Dec 14, 5:15 PM PT; ESPN JAX -6.5, total 40.5), not in the feed yet. It shows model numbers once the feed carries and prices it (the feed's NFL games carry a win chance only, so total legs stay out). Rule games (west team at night, no line yet): NBA GS @ CLE and ATL @ POR (Dec 13), NFL PHI @ SF (Jan 4).
- **Player form window:** playerform_merge.py keeps unresearched entries only 3 days, and nba_last4.py refreshes only the feed's teams, so with the feed frozen it shrank from 937 to 615 entries on Dec 5 (9 teams whose box scores date from Dec 1 dropped); it refilled to 891 on Dec 6 when the feed's Sunday slate (14 teams) came round. On Dec 7 the morning merge took it from 1032 to 203: the window counts from each entry's last game (`asOf`), not from when it was refreshed, so teams that hadn't played since Dec 3-4 dropped out, including the IND / MIA box-score entries nba_last4.py had written that morning (only the 9 researched players stayed). Fix options: count the window from the refresh, or have nba_last4.py refresh all 30 teams.
- **Stacks on later days:** nba_last4.py runs for today's teams only, so the Fantasy stack card on another day (it showed Sunday on Dec 4) says "last games not found" for every leg.
- **Missed runs:** this session's worker was down from Nov 29 to Dec 1, so 10 scheduled runs queued up and fired together on Dec 1 evening (Los Angeles). They were replaced by one catch-up: grading, data, Wednesday's picks, research scripts, the weekly report, one nightly save. Team form research was left to the next 7:32 AM run. No picks were saved for Nov 29 - Dec 1.
- **Disk:** the session has a fixed disk allowance. Research agents leave large downloads in the scratchpad (27 GB by Nov 28, when a test failed with "no space left on device"). Delete old scratch downloads now and then (`find <scratchpad>/<dir> -type f -size +1M -delete` on folders from earlier days).
- **Form research:** clubs from leagues ESPN doesn't carry (Hungary, Croatia, Bulgaria...) rest on Polymarket alone, so they stay "partial".
- **No-NBA or thin days (Thanksgiving; Thu Dec 3 with 3 NBA games; Mon Dec 7 with 1 in the frozen feed, so Tuesday's all-Champions League picks were built and their NBA props cards are empty; Tue Dec 8 with none in the feed, so the runs checked injuries for the real games Fantasy 2.0 uses, which it reads from ESPN's scoreboard, not the feed):** make_picks builds the next day's picks (mpChoose: tomorrow when today can't fill the cards and scores lower), so the daily and morning runs should check that day's picked NBA teams' injuries. Run `nba_last4.py` for both days and merge the teams into nbalast4.json: the Fantasy stacks use today's games, the picks tomorrow's (one day only left Thursday's stacks with "last games not found" on Dec 3). The runs' prompts still say "today". When the next run finds picks already made for its own day, it keeps them (same legs all day) unless a picked player is ruled out; asked the owner whether they'd rather rebuild each run.
- **Keyboard access:** on phones the menu is a closed drawer now, so content comes first. On desktop the sidebar's ~30 items still come before the page: a skip link would fix that.

## Change log
- 2026-12-20 nightly save: 3 commits, the scheduled runs. 3:47 AM: feed 289 games (171 priced), graded 80 parlays (36 won); Dec 19's My Parlay Picks 4 of 9 won (SGP 5, 10-leg mix, NBA props 8, the trend parlay); Dec 20's picks built after moving the Nuggets-Clippers trade in nbaroles.json (the first build priced Rui Hachimura for LAC); 20 NBA teams' injuries on ESPN + Basketball-Reference; published v306. 7:32 AM: 164 teams' form (105 verified; form.json 211), 45 player lines (all verified); found Dejounte Murray 3+ assists priced for NOP (traded to PHX Dec 3), so 5 more stale roster entries were moved (Murray, Jalen Green, MPJ, Trey Murphy III, Jordan Poole); published v307. Sunday weekly report: nothing tracked (reports/2026-12-14.md). Nightly: graded Dec 20 early (136 parlays over 4 days, 62 won): My Parlay Picks 1 of 9 won (the 10-leg mix), the trend parlay waiting; BAL @ PIT ended 13-13 in OT (the Ravens moneyline leg lost). Nightly suite: running at save time (result in the next commit). 2-day digest sent.
- 2026-12-19 nightly save: 3 commits besides the grader merge, the scheduled runs. 3:47 AM: feed 275 games (187 priced), graded 67 parlays across 3 days (33 won); no My Parlay Picks were made for Dec 18; Dec 19's 9 picks (made Dec 18) kept, no picked player out (8 NBA teams checked on ESPN + Basketball-Reference; Coby White CHA and Trevon Brazile DEN single-source); Fantasy 2.0 bench 3 / bench 5 / next man up; snapshot 90 parlays + 9 next-day for Dec 20; published v304. 7:32 AM: 199 teams' form (114 verified; NHL from ESPN only), 37 player lines (all verified), the Nuggets-Clippers trade (Gordon out; Hachimura, Jones Jr., Dunn in) confirmed on a second source, crazy-weekend meter 13.3% vs 19.0% typical, Monday NE @ KC (KC -10.5); published v305. Owner asked again for one code per email + IP tracking: email-bound codes are live; IP tracking needs a server (offered a Cloudflare free-account walk-through, no answer yet). Nightly suite 59/59; live app = repo (all 58 files matched v305).
- 2026-12-19: merged the two football / NHL / soccer player-leg graders (owner's choice: "ESPN box scores grade first (same morning), season.json fills anything still pending"). `recs.mjs grade` reads the game's ESPN box score first (tools/box_scores.mjs, from leg_pairs.py's cache, .work/recbox or one summary fetch; espn_scores.mjs gains espnEvents), then season.json (tools/season_grade.mjs) for what is left; one set of rules (season_grade.mjs: settle, legInfo, FIELD, actualOf, parlayResult) and one test file (tests/recs.test.mjs: 19 legs from saved ESPN summaries, a parity check against leg_pairs.py's extract(), the season.json checks). Check on a copy of recs.json with all 313 graded football / NHL / soccer player legs cleared: the ESPN pass settled 320 of 326 (26 did not play), the same result and wording as season.json on all 313, plus 7 legs season.json had left pending: Keelon Russell's 6 wrongly built AAMU legs (void) and Jaxon Smith-Njigba 6+ receptions at SEA-DAL on Dec 8 (2 catches, missed). recs.json itself is left to the 3:47 AM run.
- 2026-12-13 to 2026-12-18 (nightly 2026-12-18): Dec 13 runs as usual (no My Parlay Picks: frozen feed). Dec 14: the new feed (tools/feed_build.py). The worker was then down to Dec 18; the Dec 18 catch-up rebuilt the feed, graded, checked injuries and made Dec 19's 9 My Parlay Picks; Fantasy parlays went to one Los Angeles day on current lineups (v297). Dec 18-19 (Los Angeles evening): Chat on low usage (engine answers lookups, Claude at low effort; no full-AI switch; usage limits fall back to the engine), the private beta page (accounts, 21+, invite codes, texted codes, group chat, shared bets, leaderboard, owner tab), the main app lock, the web version on GitHub Pages with access codes, the owner's public key, one email per code with Text it / Email it, the landing page with recent winners and the owner's $5.40 → $300.09 combo (no other company's branding), fantasy parlays capped at 2 legs a game. Suite 59/59; published v303; live app = repo. 2-day digest sent.
- 2026-12-12 nightly save: 4 commits, the scheduled runs.
  - 3:47 AM: graded 68 parlays (24 won); Thursday's My Parlay Picks both won (SGP 5, 2-leg mix on MIN 10-9 at NE). make_picks failed again (no legs for Sun Dec 13): no My Parlay Picks Dec 11-13. Real slate (8 NBA games): 16 teams' injuries checked on ESPN + Basketball-Reference by 2 agents, all verified (Karim Lopez MEM and Yang Hansen POR single-source). Fantasy 2.0: Sneaky bench 3 (71.2%), Sneaky bench 5 (53.1%), Next man up (57.7%). A ufc.json refusal (live = our commit 26e3be6) was read and republished as v291.
  - 7:32 AM: 186 teams' form (130 verified; form.json 220 teams, 149 verified, 9 soft streaks); no players needed research; 90-day weekend pattern: big favourites failed 75 times vs 93 priced (p 0.021). Published v292.
  - Nightly: graded Dec 12 early: Sneaky bench 3 won, bench 5 and Next man up lost on Robert Williams III 7+ points + rebounds. Nightly suite 54/55 (polymarket.test: live data, frozen feed); graded recs.json published as v293, live app = repo. 2-day digest sent.
- 2026-12-11 nightly save: 3 commits, the scheduled runs.
  - 3:47 AM: graded 65 parlays (21 won). Thursday's My Parlay Picks still pending in recs.json (season.json predated the game). Fantasy 2.0's Dec 10 parlays all lost (bench 3 / 5 on Mamukelashvili 2+ rebounds, Next man up on Drummond 4+ rebounds and Scoot Henderson 10+ points); Fantasy's sgp on Real Betis v Como, played Dec 9 and saved under Dec 10, lost (stale snapshot). make_picks failed again (no legs for Sat Dec 12): no My Parlay Picks. Real slate: SA vs BOS (NBA Cup final), injuries checked (Wembanyama, Harper questionable). Published v289.
  - 7:32 AM: 160 teams' form (95 verified; form.json 215 teams, 142 verified, 8 soft streaks); no players needed research. Trends: Stoke 12 of 20 wins vs 7.0 expected, Burnley 2 of 20 vs 7.4. Body Clock: next Monday PIT @ JAX (JAX -6.5, total 38.5). Published v290.
  - Nightly suite 53/55: polymarket.test (live data, frozen feed) and sim.test (failed in the full run, passed on a rerun: the known flake). Live app = repo.
- 2026-12-10 nightly save: 4 commits, the scheduled runs.
  - 3:47 AM: graded 62 parlays (21 won). No My Parlay Picks for Wed Dec 9 (frozen feed); Thursday's (SGP 5 at 53.6%, 2-leg mix at 72.7%, NE vs MIN) were kept. make_picks failed: no legs for Fri Dec 11, since the feed holds nothing after Thursday. NBA injuries checked for all 26 teams in the real 13-game slate (ESPN + Basketball-Reference). Fantasy 2.0: Sneaky bench 3 (79%), Sneaky bench 5 (62%), Next man up (43%). stacks.test read the live playerform.json and failed its 500,000-run check; it now pins playerform / pairs fixtures. Published v287.
  - 7:32 AM: 132 teams' form (102 verified; form.json 186 teams, 6 soft streaks); no players needed research; NE / MIN injuries updated (every picked player active). Published v288.
  - Thursday's picks (MIN 10-9 at NE): by ESPN's box score both landed (Hollins 2 catches, Mason 38 rushing yards, Hockenson 5 catches, Cousins 266 passing yards, Jefferson 83 receiving yards, Stevenson 34 rushing yards); recs.json grades them after the 7:32 AM season.json refresh.
- 2026-12-09 nightly save: 4 commits.
  - 3:47 AM: graded 61 parlays (21 won). The frozen feed left only NE vs MIN (Thu Dec 10), so Thursday's My Parlay Picks are an SGP 5 (53.6%) and a 2-leg mix (72.7%) on that game; no picks for Wednesday. Snapshot saved 3 parlays, none on started games. Published v284.
  - 7:32 AM: 114 teams' form (103 verified); NE / MIN injuries added to injuries.json (Maye out, fibula; the game's prices predate it); every picked NFL player active. Published v285.
  - The four reads on every prop (owner: copy propseason.com's way of showing props, layout unchanged): grades.js, matchup grades, hit-rate strip, plain read; tests/grades.test.mjs. Published v286.
  - Nightly suite 56/57: polymarket.test fails on the live polymarket.json (194 games, 1 matched in the frozen feed). Live app = repo.
- 2026-12-08 nightly save: 18 commits (Fantasy 2.0, the Parlay Checker, season.json grading, the Weekly Plan fix, the scheduled runs).
  - 3:47 AM: graded 98 parlays across 3 days (40 won). Sunday's My Parlay Picks finished 1 of 8 (the 10-leg mix); none were saved for Monday. Tuesday's picks (all Champions League, built Monday) were kept. ESPN's injury report was checked for the real Tuesday NBA games, which aren't in the frozen feed. Fantasy 2.0's first daily parlays: Sneaky bench 3 (63%) and Next man up (58%); followed bettors had no open picks. No next-day parlays were saved (frozen feed). Published v281 with the Parlay Checker after the full suite passed 54/54.
  - 7:32 AM: 75 teams' form (65 verified; form.json 185 teams, 9 soft streaks); no player research needed. A 4-agent re-check confirmed every Tuesday NBA injury status on ESPN plus Basketball-Reference. It also found the games are BOS @ ATL (NBA Cup semifinal) and SAS @ MEM; the 3:47 AM notes had the sides reversed (fixed). No crazy-weekend forecast, because the feed has no next round. Published v282.
  - Nightly: graded Tuesday early (109 parlays, 41 won). My Parlay Picks went 0 of 7: Slavia won 5-3 at Bayern, which broke the SGP 5, the trend parlay and an exact-score card (checked on ESPN and Polymarket); the 10-leg mix broke only on Roma over 0.5 goals (0-0). Fantasy 2.0: Sneaky bench 3 won, Next man up lost on Prosper's 2+ rebounds (he had 1). Found the snapshot saving parlays on games already played (Open items). Nightly suite 54/54; every live file matched the repo, then the graded recs.json went out as v283. 2-day digest sent.
- 2026-12-08: Fantasy 2.0 tab (owner: "daily updates on odds that arent on the books ... great plays and great individual profiles that are public ... copy other's parlays ... a sneaky parlay that will have bench warmers ... hard data behind the choices not the odds from sportsbooks ... sports betters that have been consistent ... attach their names and where you found their parlay"). Covers bench parlays from ESPN box scores, off-the-books lines with our chance and fair odds, the Polymarket sports bettors it follows (public Data API v2; market makers, losing and few-bet accounts excluded; each with name, profile link and record), great plays and player profiles. tools/fantasy2.py joined the 3:47 AM run, and its `f2-*` parlays are graded as their own type. tests/fantasy2.test.mjs and fantasy2-tool.test.mjs are new; published v280.
- 2026-12-08: Parlay Checker tab (betting, Mid; owner: "run the same checker of your parlays and other peoples and suggests parlays for next day"): next-day parlays on feed games only, ours vs the followed Polymarket bettors before and after the games, and a side-by-side track record; `recs.mjs snapshot` saves the next-day parlays as tab `nextday` ("Next day · <title>"). Review fixes: ours shown as saved (no device swaps), started picks show the pre-game chance with no gap, lost / ruled-out legs said, spread + total on one game priced jointly, NFL yards / receptions props priced, kinds from the id (`mprep-*` out, `trend-mixed` its own row), void / pushed legs off the slip, the stale-feed banner in both views, fantasy2.json retried on its own, focus kept on redraw, no alert role; fantasy2.py: BTTS and other soccer markets no longer read as moneylines, settled tracked picks slimmed so lines aren't thinned; Chat and the "How our parlays did" grid tell next-day copies from My Parlay Picks. tests/checker.test.mjs (new), ask.test 2c, recs.test, fantasy2-tool.test.
- 2026-12-08: Weekly Plan builder fixed (owner: SAFE missed its 60-89% band on a slate with enough strong legs).
  - Cause: the old builder started from a few games and then only swapped legs inside those games, so it stalled at 56% when they ran out of strong legs.
  - Now each game offers packs of 2-3 legs that keep the slip rules, and a search over all games picks one pack or none per game: the product of working chances nearest the target in the range, or the strongest legal slip when the target is out of reach. Near ties go to legs near the per-leg target and points props (PTS_PREF). ✖ keeps every other leg. The 20,000-run check re-aims up to twice. Big slips (payout builder) unchanged.
  - Pinned Nov 18 slate: SAFE 56.0% → 72.3% (70.9-72.3% with no injuries and with the Nov 23, Nov 25-28, Dec 3, Dec 5 and live injury files). Across 324 filter / leg-count combinations no slip left its band; SAFE entered it in 17, COIN in 13, LOTTO in 51. Render time about the same (the builder takes 3-9 ms).
  - tests/plan.test.mjs is hermetic: every data file it reads is pinned (injuries-2026-11-18 and the other side files), and it fails if the page reads an unpinned one. New checks: ✖ keeps the other legs; SAFE in band with no injury report.
- 2026-12-08: `recs.mjs grade` now grades NFL / college / NHL / soccer player legs and anytime TDs from season.json (tools/season_grade.mjs; owner: Nov 25 / Nov 27 same game parlays and the 10-leg mix stayed pending for days). Regraded recs.json: 269 player legs graded, 20 did not play; Nov 25 SGP lost on Jordan Love 198 passing yards (200+), Nov 27 SGP lost on Anthony Evans III 15 receiving yards (20+), Nov 27 10-leg mix won. Spot-checked against ESPN summaries (Packers at Rams, Mississippi State at Ole Miss, three college "did not play" players). Push is a leg status (NBA unders too); Past Slips shows it. Found the AAMU / ALA mix-up in nflplayers.json (Open items).
- 2026-12-07 nightly save: 7 commits, the scheduled runs.
  - 3:47 AM: graded 360 parlays across 9 saved days (163 won; 26 games that left the feed settled on ESPN finals). Sunday's My Parlay Picks: 0 of 8 won, 6 lost, 2 waiting on NFL player legs (the 10-leg mix only on Meyers 2+ receptions; NBA props missed 6 legs; underdogs on the Jaguars and Falcons). The feed had 1 NBA game Monday, so make_picks built Tue Dec 8: all Champions League (9 fixtures confirmed on ESPN, prices from Dec 3). IND / MIA injuries rest on ESPN alone (CBS, RotoWire and the official report are blocked here), marked partial. Published v277.
  - 7:32 AM: 76 teams' form (70 verified; form.json 206 teams, 11 soft streaks); 9 IND / MIA players researched (all verified). AP's Dec 6 preview lists Haliburton and McConnell day to day while ESPN's list doesn't: both added as day-to-day with the conflict noted. playerform.json shrank to 203 entries (see Open items). Upset watch: RB Leipzig at Man United (United 1 of 8 as favourites; Leipzig is in Tuesday's underdog picks). Published v278.
  - Tests: pairs.test read the live nflrec.json (it now pins it) and playerform-tools needed NBA legs in the live mypicks.json (it now accepts a day with none). Nightly suite 51/51; live app = repo.
- 2026-12-06 nightly save: 7 commits, the scheduled runs.
  - 3:47 AM: graded 299 parlays across 8 saved days (126 won; 22 games that left the feed settled on ESPN finals). Saturday's My Parlay Picks: 0 of 8 won, 1 waiting (the 10-leg mix broke only on Leipzig +1.5, NBA props only on Camara 10+, underdogs 3 only on the Pistons). Sunday's picks built on the frozen feed (7 NBA, 12 NFL, 18 soccer games); 2 agents checked all 14 NBA teams' injuries against a second source (no picked player listed). Published v275.
  - 7:32 AM: 139 teams' form (137 verified; form.json 246 teams, 12 soft streaks); no player needed research beyond box scores (all had 3+ recent games); injury re-check unchanged. Kessler 12+ pts (NBA props) went 0 of 4 in his last 4. Published v276.
  - Sunday 8:17 PM weekly report: nothing tracked for the week of Nov 30, no wallet (reports/2026-11-30).
  - Scratchpad downloads cleared (25 GB to 15 GB; disk 4.3 GB free to 14 GB). Nightly suite 50/51: lottos.test read the live feed, which the freeze has left with 1 NBA game (no tier parlays); it now runs on the saved Nov 18 slate with a fixed clock and passes. Live app = repo. 2-day digest sent.
- 2026-12-05 nightly save: 5 commits, the scheduled runs.
  - 3:47 AM: graded 278 parlays across 7 saved days (120 won; 12 games that left the feed settled on ESPN finals). Friday's My Parlay Picks: 1 won (NBA props 4), 5 lost, 2 waiting on college receiving legs. Saturday's picks built on the frozen feed (only BOS @ DET and MEM @ POR in it); those 4 teams' injuries checked (no picked player listed). Published v273.
  - 7:32 AM: 216 teams' form (205 verified; form.json 282 teams, 14 soft streaks); 4 players researched (Durant, Bane pts / reb, W. Carter Jr.), all verified; injury re-check (Cunningham out after the Pistons moneyline was priced; no picked player listed). Published v274.
  - The game feed stayed frozen (see Open items). Nightly suite 50/51: sim.test failed once in the full run and passed on a rerun (flaky; the failing check was not captured); live app = repo, nothing to publish.
- 2026-12-04 nightly save: 9 commits (the Chat parlay work and memory, then the scheduled runs).
  - 3:47 AM: recs.json holds 117 won / 157 lost / 66 pending over 8 saved days; Wednesday's My Parlay Picks 1 of 9 won. make_picks chose Saturday on the frozen feed, so Friday's picks (shown since Dec 3) were kept. Friday's official NBA report checked for PHI, ATL, SAS, DAL (no picked player listed). Published v271.
  - 7:32 AM: 193 teams' form (188 verified; form.json 256 teams, 11 soft streaks); 6 players researched beyond box scores (Şengün, VanVleet, F. Wagner, W. Carter Jr., Embiid, LeBron), all verified; injury re-check (no picked player listed; Hawks two-way players questionable). Published v272.
  - The game feed stayed frozen at Dec 3 16:59 UTC (see Open items). Nightly suite 51/51; live app = repo.
- 2026-12-04 (evening): a second independent review (4 reviewers, a skeptic per finding) confirmed 22 more problems, all fixed: leg counts in other words, more per-sport wordings, every sport in one parlay, two days / kinds in one request, plan slots and per-sport warnings, anchors on the wrong day, same game parlays on games that can't make one, the 2-legs-a-game note, duplicate cards, a priced parlay with no card room, season.json retried once per question, "on Tuesday", questions that ask for a parlay, "get me a parlay with <player line>" priced again, UFC double reads, stalled reads (30 s limit), Polymarket's AZ v Sturm Graz.
- 2026-12-04 (later): an adversarial review (19 confirmed findings) of the Chat parlays and data changes, all fixed: counts with words between ("2 risky parlays", "two same game parlays"), parlays per sport, mixed settings, sports the builder lacks, NFL short parlays (week's games), unpriced same game parlays, past days, "next monday", "the 28th", limits said, "different" follow-ups, card caps and history, failed loads retried. tests/ask-parlays.test.mjs now 97 checks.
- 2026-12-04 (owner: "build me 5 sets of solid 3 leg parlays ... any sport and player props too" failed in Chat; "fix this ... but try to use less data for the data / usage"):
  - Chat builds up to 5 parlays at once (different games each, a prop in each when asked, "solid" = 72%+ legs) and plain build requests run on the engine with no AI call.
  - Data use: shared hourly copies of the data files (SB.json), only data.json every 10 minutes, hidden tabs skip refreshes, tab-only files (form, trends, ufc, season) load on demand. No more duplicate downloads (injuries.json was read 4 times at startup, form.json twice).
  - tools/polymarket_fetch.py keeps only games with both moneyline sides priced (a game with one side failed polymarket.test in the Dec 3 nightly run), and matches soccer sides as whole words, longer name first: "AZ" used to match inside "SK Puntigamer Sturm Graz", which filed Graz's 14% as AZ's price and left no away side. polymarket.json refreshed (243 games).
  - New tests/ask-parlays.test.mjs; trends.test opens the tab before waiting for trends.json.
- 2026-12-03 nightly save: 9 commits, the scheduled runs.
  - 3:47 AM: graded 249 parlays across 6 days (106 won). Wednesday's My Parlay Picks: 1 of 9 won (the SGP 5). The page picked Friday Dec 4 (Thursday's 3 NBA games and 2 soccer games couldn't fill the cards); Thursday's 6 teams' injuries were checked. Published v262.
  - 7:32 AM: 112 teams' form (109 verified; form.json 196 teams, 11 soft streaks). Ja Morant researched (back from a hamstring strain). Friday's 4 picked NBA teams' injuries re-checked (no picked player listed). nbalast4.json covers both days' teams. Published v268.
  - The first 2-day digest went to the owner.
- 2026-12-02 nightly save: 7 commits, the scheduled runs.
  - 3:47 AM: graded 221 parlays across 6 days (95 won). Wednesday's picks, made the evening before, were kept: the injury re-check of all 20 teams found no picked player out (Murphy probable). Published v244.
  - 7:32 AM: 132 teams' form (131 verified; form.json 156 teams, 8 soft streaks). Duncan Robinson (SGP leg) researched: back from a quad strain, 21 minutes on Monday. Injury re-check: Edey moved from out to day-to-day; Embiid / LeBron "doubtful (unofficial)" on a back-to-back. Body Clock: DAL @ SEA, not priced yet. Published v249.
  - Run replies were one line; details are in .work/digest/2026-12-02-*.md for the 2-day digest.
- 2026-12-01 catch-up (Los Angeles evening, after the worker outage; the Nov 28 - Nov 30 nightly saves never ran):
  - Grading: games that left the feed are now settled on ESPN final scores (31 games / 106 legs, each checked against its ESPN event). NBA players missing from a final box score are void (49 legs; Basketball-Reference's inactive lists confirm Davis, Giddey, Herro and Jaquez on Nov 28). 215 parlays graded across 5 days, 95 won.
  - Nov 28's My Parlay Picks: 8 of 9 lost. The SGP 5 still waits on 4 college player legs.
  - Picks made for Wed Dec 2: injuries checked for all 20 teams. Data, research scripts, Body Clock (next Monday DAL @ SEA), trends and weekend patterns refreshed.
  - Also: body_clock.py's banned-word check skips names (it flagged QB Drew Lock). The weekly report for Nov 23 was written: nothing tracked, no wallet.
  - Independent review of the ESPN matching (2 agents):
    - It found that a missing event could be swapped for a look-alike (77 of 1,281 college events in a stress test).
    - Fixed: each side resolves to one ESPN team, needs a location word and a unique best, and the game must be the event holding both teams. A failed fetch leaves the game ungraded.
    - Now 0 wrong across 4,400+ real events, with or without the true event. 387 of 389 feed finals reproduced (2 MLS shootouts refused).
  - Full suite 49/50: plan.test's SAFE check at 58.0% (known, it reads the live injuries.json). Published v238. Live app = repo.
  - Owner: "keep these updates to a minimal once per 2 days". The three daily runs' reply steps now give one line, and the nightly run sends a 2-day digest; schedules unchanged.
- 2026-11-28 (no nightly save ran):
  - 3:47 AM: graded 135 parlays (64 won); Saturday's injury report for 10 teams; picks for Nov 28. stacks.test now pins the slate's own injury report.
  - 7:32 AM: 306 teams' form (294 verified, 30 soft streaks), Jalen Smith's form (verified), injury re-check (no picked player out), Body Clock refreshed. Published v228 and v233.
  - The scratchpad filled the disk (27 GB); old downloads were deleted.
- 2026-11-27 nightly save: 7 commits, all scheduled runs. 3:47 AM: graded 102 parlays across 4 days (44 won; Thursday's games settled two Friday upset parlays as misses); checked the official Friday injury report for all 22 NBA teams (Cunningham, Jaylen Brown, Wagner, Landale out; no picked player listed); Friday's picks, made Thursday, were kept rather than rebuilt (make_picks was run on the side and targeted the same day); published v213. 7:32 AM: 434 teams' form (404 verified, 34 soft streaks), injury re-check (no changes), Body Clock refreshed; published v217. Nightly suite 48/49: plan.test's SAFE check failed at 59.9% (see Open items: it reads the live injuries.json); nothing to publish (live app = repo).
- 2026-11-26 nightly save (Thanksgiving, no NBA games): 8 commits, all scheduled runs. 3:47 AM: graded 99 parlays (Nov 25's My Parlay Picks all missed or wait on ungraded NFL player legs); make_picks chose Fri Nov 27 (no NBA today), so Friday's 22 NBA teams' injuries were checked (Nov 25-26 reports) before rebuilding the picks; published v201. 7:32 AM: Friday's NBA last 4, 327 teams' form (288 verified, 23 soft streaks), injury re-check (no picked player listed), Body Clock refreshed (CAR @ TB now in the feed, not yet priced); published v205. Nightly suite: lottos.test caught 2 injuries.json entries with status "out for season" (written by an ad-hoc injury workflow); fixed to "out" (statuses must be out | doubtful | questionable | day-to-day | probable), suite 49/49, injuries.json republished.
- 2026-11-25 nightly save (Los Angeles date; the 3:47 AM run, the Body Clock tab and the 7:32 AM run): 16 commits. Daily refresh v185 (Nov 24 picks 5 won / 15 lost / 29 pending). Body Clock tab built from the owner's reel, reviewed twice (~60 fixes), published v189. Morning research v190: 246 teams (207 verified), 1,004 players, all 18 NBA teams' injuries re-checked (no picked player listed), Body Clock refreshed. Nightly suite: plans.test failed once because it read the live trends.json (this morning's refresh dropped the Nov 24 leans); it now pins tests/fixtures/trends-2026-11-24.json, and all 49 pass. Live app = repo (data.json excepted).
- 2026-11-25 (afternoon):
  - 🌙 Body Clock tab from the owner's Instagram reel. The research (4 agents, then an independent recount) found no edge against closing lines in the NFL, NBA or soccer, so the tab is not marked multi game. It has the Monday night breakdown (CAR @ TB) and tests/bodyclock.test.mjs.
  - Two review rounds (3 reviewers each) found ~60 problems, all fixed. Among them: study wording stronger than its sources, games vs decisions, this week vs later games, an empty odds object shown as "None", soccer name matching (LAFC, D.C. United, derbies), a weather day count off by one, and failed ESPN fetches overwriting good sections (they now keep the old ones). tools/body_clock.py joined the 7:32 AM run (prompt only). Full suite 49/49; published as version 189.
- 2026-11-22:
  - My Parlay Picks; QA by 3 agents (64 findings, nearly all fixed).
  - Upset Parlays: form, streak check, close-game edges, swaps.
  - Swap legs and 500,000-run sims on every card; player model that reads the game.
- 2026-11-24 nightly save (Los Angeles date; the 2026-11-25 entries below are the same evening in UTC): 39 commits today: pro interface published (v163), plans and tiers, the owner's new free tier with Past Slips (v181), Chat breakdowns (v182), season.json team results. Full suite 48/48 (sim.test, once flaky, has passed every full run since 2026-11-23). Live app = repo.
- 2026-11-25 (night):
  - Chat breakdowns: 6 new tools and cards (player stats, a player's game reviewed, a parlay reviewed, team, leaders, track record), offline intents for each; two reviewers found 18 problems (QB anytime TD graded on passing TDs, wrong player in typed parlays, traded players' old games, two players with one name, dates, made-up lines through typed dates, a player who sat, pushes, unplayed parlays called missed, a 430px card at 390, ...), all fixed. tests/ask.test.mjs: 190 checks (fixture recs-askbd-2026-11-23.json). Full suite 48/48; published as version 182 with season.json (team results).
- 2026-11-25 (later):
  - Free tier redefined by the owner: odds, the parlay builder (no Generate) and Past Slips (yesterday's settled slips only); Trending / My Parlay Picks, generated parlays and leans moved to Mid. New pastslips.js; recs fixture tests/fixtures/recs-2026-11-25.json; tests/plans.test.mjs covers the new rules.
  - Reviewed by 3 independent agents with a skeptic per angle: fixed the slip's recommended swaps and soccer same-game pairs reaching free, free saves to a locked My Parlays, a lock on every Games card (now only where a lean exists), Past Slips headings / ungradable legs / a raw "pairs" title / screen-reader results, and the Plans table hiding its plan columns on phones (old bug). Kept: Games' key props (odds per line, like the builder deck). Published as version 181 (without ask.js: the Chat breakdowns are still being built).
- 2026-11-25:
  - Plans and access tiers: Free / Fantasy $9.99 / Betting + Fantasy $24.99 / Everything $39.99.
  - Signed unlock codes, Stripe links, blurred previews, the Plans page, owner tools and tools/license.mjs.
  - 3 independent reviewers found no crypto holes; ~20 findings fixed: Weekly Plan sims, builder and save gates, the load window, clock rollback, readable previews, first-visit landing, focus and announcements, wording.
  - 48 suites. Plans are off until the owner's key is added.
- 2026-11-23 (evening):
  - Legs that help each other, reviewed (14 confirmed findings fixed): within-player links with Holm; yards calibrated (v156 had overpriced rushing lines, about 65% priced vs 52% landed); the card's joint price now conditions on the game's simulations (the old 500,000-run sim had the team-win link's sign reversed); spreads and double chance linked; partner legs gated by cost; TD swaps; help pairs follow the sport filter and are grouped by sport. Engine kept fast (normal scores taken from the sim's own model; the help section fills in after the Fantasy tab paints).
  - Pro interface (owner: "an exact 1:1 kind of interface" of rotobot.ai): captured the site (network access approved for rotobot.ai), built the shell (sidebar, Betting / Fantasy modes, phone drawer, navy / cyan), ui.js components, SB.engine, season.json and the spec (docs/pro-interface.md). The screens were built and adversarially reviewed by agents (8 in parallel after the owner asked to "make it quicker"); 47 suites pass; published as version 163 (2026-11-24 ~09:00 UTC).
- 2026-11-23:
  - Weekend Patterns tab (tweet tested: not true).
  - Fantasy duo/trio stacks with last-4 ESPN box scores.
  - Network access approved for ESPN, FBref, Basketball-Reference and football-data.co.uk.
  - nbaroles refreshed (Portland added).
  - Live-feed tests moved to fixtures.
  - This memory file and the nightly save.
  - Track record: every recommended parlay is saved and graded.
  - Nov 22's 9 picks all missed (the 10-leg mix on 1 leg, the SGP on 1 leg, NBA 14-leg props 10/14).
  - Replacements for missed picks; ⇄ swap in the builder.
  - ★ Rec swaps with reasons; lessons; clean Polymarket-style theme.
  - 📈 Team Trends tab (248 teams; upset watch, over/under leans).
  - NFL / college reception legs (259 receivers, last 4 box scores, levels); "Read more" on long text.
  - Points legs preferred over assists / rebounds (owner's call; NBA picks went from 3 to 7 points legs of 14).
  - Weekend Patterns rebuilt on real research: 6 seasons, 7 leagues, European fixtures, and a crazy-weekend forecast.
    - Honest result: nothing predicts a crazy weekend beyond the odds.
    - Nov 28 round: 19% chance vs 20% for a typical round of that size; 12 big favourites.
    - An independent review (4 angles, adversarially verified) found 9 real problems, all fixed:
      - the round shrank each weekend morning;
      - the default view would crash once a forecast game finished;
      - four feed club names didn't match, and Espanyol could randomly map to Barcelona (Bayern's run is 10, not 9);
      - "typical" compared rounds of different sizes;
      - smaller ones: the 'late' cause in a part-played season, rest days, price buttons on started games, duplicate cards.
  - Swaps: crowded cards now always offer 3+ (today's exact-score cards and an SGP leg had 2).
  - Legs that help each other (owner's idea: "McCaffrey 1 TD and 30+ rushing yards helped both legs"):
    - measured on this season's box scores for 5 sports;
    - NFL / college yards legs;
    - linked legs priced together in cards and the 500,000-run sim;
    - builders pair helping legs; firsttd.json refreshed from box scores (Seattle was missing).
    - Correction: NBA teammates' lines barely move together, so the old 0.2 team factor and the "assists feed points" claim were removed.
