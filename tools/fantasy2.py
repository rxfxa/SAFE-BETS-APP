#!/usr/bin/env python3
"""Fantasy 2.0: bench players' lines priced from box scores, great plays, player profiles and the Polymarket bettors we
follow, into fantasy2.json (spec: docs/fantasy2.md). Picks come from box scores and public records, never from sportsbook
prices. Run by the 3:47 AM job after the injury report and before `node tools/recs.mjs snapshot`.

    python3 tools/fantasy2.py [--out fantasy2.json] [--day YYYY-MM-DD] [--cache .work/box] [--prev <file>]
                              [--feed data.json] [--injuries injuries.json] [--offline] [--fixtures DIR] [--record FILE]

  --day       the Los Angeles day the picks are for (default: today in Los Angeles)
  --cache     the ESPN box-score cache tools/leg_pairs.py keeps (.work/box/nba/<eventId>.json); box scores it lacks
              (finished games before --day) are fetched and written there in the same format, starters first
  --prev      the previous fantasy2.json (default: the --out file): its tracked picks are carried over, and a section whose
              source fails (ESPN or Polymarket down) is kept from it and said in `notes`, never wiped
  --offline   no network. With --fixtures DIR the inputs come from DIR (tests/fixtures/f2): boxes.json (packed box scores
              with each game's Los Angeles day), espn.json and polymarket.json (saved responses by URL), manifest.json
              (day and the paths of the injuries / feed / previous files, relative to DIR)
  --record    save every scoreboard / Polymarket response by URL to FILE (to build test fixtures)
  --replay    with --offline: answer requests from a file --record wrote (box scores the cache lacks are then "fetched" from
              it and written to --cache as a live run would, so the cache format can be tested without the network)

Box scores (ESPN, site.api.espn.com): a player-game is a start when he is among his team's first 5 rows (ESPN lists the
5 starters first); a row with 0 or no minutes is a DNP. A game counts when its Los Angeles day is before --day (each
event's start time comes from the season's scoreboards, indexed in <cache>/nba-days.json; a cached game the index lacks
counts on its UTC date, a game dated --day only when it is not one of --day's games).

Bench candidates (teams playing on --day): 8+ bench games, bench in 70%+ of his games and in each of his last 3 games
played, played in his team's last game, not out / doubtful (questionable / day-to-day stay in the table, marked, never in a
parlay). Role lines: starters averaging under 26 minutes, for the table only (sampled on their starts).

The estimate p of "N or more" (an estimate, never a certainty): a normal fit of his last 15 games of his kind (bench games
for bench players), sd floored at .28*mean+2.5 (points), sqrt(mean)*1.25+.5 (rebounds, assists), .25*mean+3 (pts+reb+ast,
pts+reb), with continuity (N - .5); then shrunk toward his last-15 hit rate: p = (hits15 + 8*p_normal) / (n15 + 8).
  - minutes trend: when his last-5 minutes are 15%+ under his last-15 average, the mean is scaled by the ratio first;
  - next man up: when a teammate who started 50%+ of the team's games is out / doubtful, the games this season that
    teammate missed (no row or a DNP) and the candidate played (3+) pull his mean toward those games' mean with weight
    n/(n+5); fewer than 5 such games is labelled a small sample. Only a line whose boost games beat his own last-15 mean
    (unscaled by the minutes trend) goes in the Next man up parlay.
  fair = the fair American odds of p (no vig). Ladders: pts 4-25, reb 2-12, ast 2-10, pra 8-35, pr 6-30; a line is kept
  when 0.55 <= p <= 0.95. The "sneaky" line of a player's stat is the highest with 8+ of his last 10 and p >= 0.70.
Profiles: `log` is his last 15 games, reaching further back when needed so it holds the last 15 games of the kind his
lines use (bench games, or starts for a role line): the tab's 500,000 runs replay exactly the games behind L15.
Parlays: sneaky bench lines of active players, one line per player, never two teammates on one stat, at most 2 legs a
game, different games first, points legs get a .06 selection bonus between similar chances (never added to p); p is the
product (teammates' lines barely move together: +0.06 measured on this season's box scores).

Bettors (Polymarket Data API v2, public, no key: data-api.polymarket.com/v2): the sports leaderboard's top 50 by profit for
the month and all time. Left out: market makers and high-volume traders (more than 5,000 markets traded, all-time volume
over 40x their realized profit - its size when the profit is a loss - or maker rebates over a third of it), accounts whose
all-time realized profit across all of Polymarket is a loss or zero (counted as losing), and those with fewer than 30
settled bets in our leagues (NBA, NFL, college football, NHL, UFC and the app's soccer leagues), mostly other markets, or
under 3% return. An account whose all-time figure can't be read counts as unread. A record is the
settled positions (closed, or resolved and not yet redeemed, won or lost), from one page (500) of each, counted from where
both pages are complete; won = the position's profit > 0. Open picks are shown with stakes as ranges only. Tracked picks are carried over from the
previous file and settled from the bettor's positions or /v2/resolutions; 30 days kept. Combos are their open Polymarket
parlays they back ("Yes"), every leg in our leagues.
"""
import email.utils, json, math, os, re, sys, time, unicodedata, urllib.error, urllib.parse, urllib.request
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

args = sys.argv[1:]
opt = lambda k, d=None: args[args.index(k) + 1] if k in args and args.index(k) + 1 < len(args) else d
LA = ZoneInfo('America/Los_Angeles')
NOW = datetime.now(timezone.utc)
OFFLINE = '--offline' in args
FIX = opt('--fixtures')
MAN = {}
if FIX:
    try:
        MAN = json.load(open(os.path.join(FIX, 'manifest.json')))
    except Exception:  # noqa: BLE001
        MAN = {}
fx = lambda k: os.path.join(FIX, MAN[k]) if FIX and MAN.get(k) else None
OUT = opt('--out', 'fantasy2.json')
DAY = opt('--day') or MAN.get('day') or NOW.astimezone(LA).date().isoformat()
CACHE = opt('--cache', '.work/box')
PREV = opt('--prev') or fx('prev') or OUT
FEED = opt('--feed') or fx('feed') or 'data.json'
INJ = opt('--injuries') or fx('injuries') or 'injuries.json'
RECORD = opt('--record')
D0 = date.fromisoformat(DAY)
ESPN = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/'
PM = 'https://data-api.polymarket.com/v2/'
SEASON_START = date(2026, 10, 20)
FIXAB = {'NY': 'NYK', 'GS': 'GSW', 'SA': 'SAS', 'NO': 'NOP', 'UTAH': 'UTA', 'WSH': 'WAS'}  # ESPN -> the feed (as recs.mjs)
ours = lambda a: FIXAB.get(a, a)
STATS = ('pts', 'reb', 'ast', 'pra', 'pr')
LADDER = {'pts': (4, 25), 'reb': (2, 12), 'ast': (2, 10), 'pra': (8, 35), 'pr': (6, 30)}  # minimum meaningful lines applied
WORD = {'pts': 'points', 'reb': 'rebounds', 'ast': 'assists', 'pra': 'pts + reb + ast', 'pr': 'pts + reb'}
PM_LEAGUES = {'nba': 'nba', 'nfl': 'nfl', 'cfb': 'ncaaf', 'nhl': 'nhl', 'ufc': 'ufc'} | {c: 'soccer' for c in (
    'epl', 'lal', 'sea', 'bun', 'fl1', 'ucl', 'uel', 'mls', 'mex', 'ere', 'por')}  # tools/polymarket_fetch.py's leagues
notes, warn = [], []


# ---------- network: live (urllib through the environment's proxy), recorded, or replayed from fixtures ----------
def retry_after(v, now=None):
    """seconds to wait from a Retry-After header (seconds or an HTTP date), 5 when it can't be read, within 0-30"""
    try:
        w = float(v)
    except (TypeError, ValueError):
        try:
            t = email.utils.parsedate_to_datetime(str(v))
            w = ((t if t.tzinfo else t.replace(tzinfo=timezone.utc)) - (now or datetime.now(timezone.utc))).total_seconds()
        except Exception:  # noqa: BLE001
            w = 5.0
    return max(0.0, min(30.0, w if w == w else 5.0))


class Net:
    GIVE_UP = 8  # consecutive failed requests to one host: the rest of the run skips it (its section is kept from the last file)

    def __init__(self):
        self.count, self.fail, self.saved = 0, 0, {}
        self.bad = Counter()
        self.replay = {}
        if OFFLINE:
            for f in ([os.path.join(FIX, 'espn.json'), os.path.join(FIX, 'polymarket.json')] if FIX else []) + ([opt('--replay')] if opt('--replay') else []):
                try:
                    self.replay.update(json.load(open(f)))
                except Exception:  # noqa: BLE001
                    pass

    def get(self, url, record=True):
        if OFFLINE:
            return self.replay.get(url)
        host = urllib.parse.urlsplit(url).hostname
        if self.bad[host] >= self.GIVE_UP:
            self.fail += 1
            return None
        down = True
        for i in range(3):
            self.count += 1
            try:
                with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'safe-bets-app'}), timeout=20) as r:
                    d = json.loads(r.read().decode())
                if RECORD and record:
                    self.saved[url] = d
                self.bad[host] = 0
                return d
            except urllib.error.HTTPError as e:
                if e.code == 429:  # heavy load: wait as asked (seconds or a date, capped at 30 s), then retry
                    time.sleep(retry_after(e.headers.get('Retry-After') if e.headers else None))
                    continue
                if 400 <= e.code < 500:  # an answer about this request, not a host that is down
                    down = False
                    break
            except Exception:  # noqa: BLE001
                pass
            time.sleep(1.5 * (i + 1))
        self.fail += 1
        self.bad[host] = self.bad[host] + 1 if down else 0
        return None


net = Net()
nk = lambda s: re.sub(r'[^a-z0-9]+', '-', unicodedata.normalize('NFD', str(s or '').lower()).encode('ascii', 'ignore').decode()).strip('-')
nm = lambda s: re.sub(r'-(jr|sr|ii|iii|iv|v)$', '', nk(str(s or '').replace('.', '')))  # matching across sources: P.J. = PJ, no Jr. / III
num = lambda x: float(x) if re.fullmatch(r'-?\d+(\.\d+)?', str(x or '').strip()) else 0.0
la_day = lambda iso: datetime.fromisoformat(str(iso).replace('Z', '+00:00')).astimezone(LA).date().isoformat()


def load_json(p, d=None):
    try:
        with open(p) as f:
            return json.load(f)
    except Exception:  # noqa: BLE001
        return d


def fair(p):
    p = min(max(p, 1e-4), 1 - 1e-4)
    return -round(100 * p / (1 - p)) if p >= .5 else round(100 * (1 - p) / p)


Phi = lambda x: .5 * (1 + math.erf(x / math.sqrt(2)))


# ---------- ESPN box scores ----------
def extract_nba(s, eid, d):
    """one game in tools/leg_pairs.py's cache format (its NBA branch): teams, then player rows in ESPN's order (starters first)"""
    comp = s.get('header', {}).get('competitions', [{}])[0]
    teams = {}
    for c in comp.get('competitors', []):
        t = c.get('team', {})
        teams[t.get('abbreviation') or t.get('id')] = {'id': t.get('id'), 'pts': num(c.get('score')), 'win': bool(c.get('winner')), 'home': c.get('homeAway') == 'home'}
    P = defaultdict(dict)
    for side in s.get('boxscore', {}).get('players', []):
        ab = side['team'].get('abbreviation')
        for cat in side.get('statistics', []):
            lab = cat.get('labels') or []
            for a in cat.get('athletes', []):
                v = dict(zip(lab, a.get('stats') or []))
                if not v:
                    continue
                k = (ab, a['athlete']['displayName'])
                pos = (a['athlete'].get('position') or {}).get('abbreviation')
                if pos:
                    P[k]['pos'] = pos
                if str(v.get('MIN', '')).strip() in ('', '0', '--') or a.get('didNotPlay'):
                    continue
                P[k].update({'min': num(v.get('MIN')), 'pts': num(v.get('PTS')), 'reb': num(v.get('REB')), 'ast': num(v.get('AST'))})
    return {'id': eid, 'sport': 'nba', 'date': d, 'teams': teams, 'players': [{'team': k[0], 'name': k[1], **v} for k, v in P.items() if v]}


def unpack(G):
    """tests/fixtures/f2/boxes.json: {games:[{id, date, day, teams:{AB:{id,pts,win,home}}, rows:{AB:[[name,pos,min,pts,reb,ast]
    | [name,pos] (a DNP)]}}]} -> cache-format games and their Los Angeles days"""
    games, days = [], {}
    for g in G.get('games', []):
        pl = []
        for ab, rows in (g.get('rows') or {}).items():
            for r in rows:
                o = {'team': ab, 'name': r[0]}
                if r[1]:
                    o['pos'] = r[1]
                if len(r) > 2:
                    o.update({'min': float(r[2]), 'pts': float(r[3]), 'reb': float(r[4]), 'ast': float(r[5])})
                pl.append(o)
        games.append({'id': g['id'], 'sport': 'nba', 'date': g['date'], 'players': pl,
                      'teams': {ab: {'id': t.get('id'), 'pts': float(t.get('pts') or 0), 'win': bool(t.get('win')), 'home': bool(t.get('home'))} for ab, t in g['teams'].items()}})
        days[g['id']] = g['day']
    return games, days


def board_events(d):
    """the ESPN scoreboard for one US day: [(id, start ISO, state, completed, competitors)] or None when it can't be read"""
    j = net.get(f"{ESPN}scoreboard?dates={d.strftime('%Y%m%d')}")
    if j is None:
        return None
    out = []
    for e in j.get('events', []):
        c = (e.get('competitions') or [{}])[0]
        st = ((c.get('status') or e.get('status') or {}).get('type') or {})
        out.append((e['id'], e.get('date'), st.get('state'), bool(st.get('completed')), c.get('competitors') or []))
    return out


def season_boxes():
    """every finished game before DAY: the cache, plus box scores it lacks (fetched and written in its format)"""
    cdir = os.path.join(CACHE, 'nba')
    if FIX:
        G = load_json(os.path.join(FIX, 'boxes.json'), {})
        return unpack(G) + (0, 0)
    games = {}
    if os.path.isdir(cdir):
        for f in os.listdir(cdir):
            if f.endswith('.json'):
                g = load_json(os.path.join(cdir, f))
                if g and g.get('id'):
                    games[g['id']] = g
    ipath = os.path.join(CACHE, 'nba-days.json')
    idx = load_json(ipath, {}) or {}
    idx.setdefault('ev', {})
    idx.setdefault('done', [])
    fetched = failed = 0
    if not OFFLINE or opt('--replay'):
        todo = [SEASON_START + timedelta(days=i) for i in range((D0 - SEASON_START).days) if (SEASON_START + timedelta(days=i)).isoformat() not in idx['done']]
        with ThreadPoolExecutor(6) as ex:
            boards = list(ex.map(board_events, todo))
        need = []
        for d, evs in zip(todo, boards):
            if evs is None:
                failed += 1
                continue
            for eid, start, state, done, _ in evs:
                if start:
                    idx['ev'][eid] = start
                if done and eid not in games and la_day(start) < DAY:
                    need.append((eid, start))
            if all(e[2] == 'post' for e in evs) or d < D0 - timedelta(days=3):
                idx['done'].append(d.isoformat())

        def one(item):
            eid, start = item
            s = net.get(f'{ESPN}summary?event={eid}', record=False)
            if not s:
                return None
            g = extract_nba(s, eid, start[:10])
            if len(g['teams']) != 2 or not g['players']:
                return None
            os.makedirs(cdir, exist_ok=True)
            with open(os.path.join(cdir, eid + '.json'), 'w') as f:
                json.dump(g, f, separators=(',', ':'))
            return g
        with ThreadPoolExecutor(6) as ex:
            for g in ex.map(one, need):
                if g:
                    games[g['id']] = g
                    fetched += 1
        failed += len(need) - fetched
        idx['done'] = sorted(set(idx['done']))
        os.makedirs(CACHE, exist_ok=True)
        with open(ipath, 'w') as f:
            json.dump(idx, f, separators=(',', ':'))
    days = {eid: la_day(st) for eid, st in idx['ev'].items()}
    return list(games.values()), days, fetched, failed


def target_games(feed):
    """DAY's games from the ESPN scoreboard (Los Angeles day), with the feed's game id when the feed has the game"""
    evs = board_events(D0)
    if evs is None:
        return None
    out = []
    for eid, start, state, done, comps in evs:
        if not start or la_day(start) != DAY:
            continue
        side = {c.get('homeAway'): c.get('team') or {} for c in comps}
        if 'home' not in side or 'away' not in side:
            continue
        h, a = ours(side['home'].get('abbreviation')), ours(side['away'].get('abbreviation'))
        st = datetime.fromisoformat(start.replace('Z', '+00:00'))
        gid = next((g['id'] for g in feed if g.get('sport') == 'nba' and (g.get('home') or {}).get('abbr') == h and (g.get('away') or {}).get('abbr') == a
                    and abs((datetime.fromisoformat(str(g.get('start')).replace('Z', '+00:00')) - st).total_seconds()) < 6 * 3600), None)
        out.append({'espn': eid, 'gid': gid, 'start': st.strftime('%Y-%m-%dT%H:%M:%SZ'), 'home': h, 'away': a,
                    'homeName': side['home'].get('displayName') or h, 'awayName': side['away'].get('displayName') or a})
    return sorted(out, key=lambda g: (g['start'], g['home']))


# ---------- players from box scores ----------
def build_logs(games, days, today_ids):
    """team -> its games (oldest first), (team, name key) -> player; games on or after DAY are never used"""
    team_games, players = defaultdict(list), {}
    for g in games:
        eid = g['id']
        if eid in today_ids:
            continue
        d = days.get(eid)
        if d is None:  # not indexed: its UTC date, and a game dated DAY only when it was last night's
            d = g['date'] if g['date'] < DAY else (D0 - timedelta(days=1)).isoformat() if g['date'] == DAY else None
        if d is None or d >= DAY or len(g.get('teams') or {}) != 2:
            continue
        abs_ = list(g['teams'])
        rows = defaultdict(list)
        for p in g['players']:
            rows[p['team']].append(p)
        for ab in abs_:
            opp = [x for x in abs_ if x != ab][0]
            T = ours(ab)
            tg = {'id': eid, 'day': d, 'date': g['date'], 'opp': ours(opp), 'home': 1 if g['teams'][ab].get('home') else 0, 'played': set(), 'dnp': set()}
            for i, p in enumerate(rows.get(ab, [])):
                k = (T, nk(p['name']))
                pl = players.setdefault(k, {'name': p['name'], 'team': T, 'pos': p.get('pos'), 'games': [], 'dnp': []})
                if p.get('pos'):
                    pl['pos'] = p['pos']
                if p.get('min'):
                    pl['games'].append({'day': d, 'eid': eid, 'opp': ours(opp), 'home': tg['home'], 'start': 1 if i < 5 else 0, 'min': p['min'],
                                        'pts': p.get('pts', 0), 'reb': p.get('reb', 0), 'ast': p.get('ast', 0)})
                    tg['played'].add(k[1])
                else:
                    pl['dnp'].append(d)
                    tg['dnp'].add(k[1])
            team_games[T].append(tg)
    for T in team_games:
        team_games[T].sort(key=lambda t: (t['day'], t['date'], t['id']))
    for pl in players.values():
        pl['games'].sort(key=lambda x: (x['day'], x['eid']))
    return team_games, players


def val(g, stat):
    return g['pts'] + g['reb'] + g['ast'] if stat == 'pra' else g['pts'] + g['reb'] if stat == 'pr' else g[stat]


def mean_sd(v):
    m = sum(v) / len(v)
    return m, (math.sqrt(sum((x - m) ** 2 for x in v) / (len(v) - 1)) if len(v) > 1 else 0.0)


def floor_sd(stat, m):
    return .28 * m + 2.5 if stat == 'pts' else math.sqrt(max(m, 0)) * 1.25 + .5 if stat in ('reb', 'ast') else .25 * m + 3


def injuries():
    inj = load_json(INJ, {}) or {}
    out = {}
    for i in inj.get('injuries', []):
        if i.get('sport') == 'nba' and i.get('player'):
            out[(i.get('team'), nm(i['player']))] = i.get('status')
    return out


def price_player(pl, kind, boost):
    """lines for one player: every ladder line with 0.55 <= p <= 0.95, sneaky ones marked"""
    G = pl['games']
    sample = [g for g in G if g['start'] == (0 if kind == 'bench' else 1)][-15:]
    if len(sample) < 8:
        return []
    mins = [g['min'] for g in sample]
    mavg, msd = mean_sd(mins)
    last5 = sum(mins[-5:]) / len(mins[-5:])
    ratio = last5 / mavg if mavg and last5 < .85 * mavg else 1.0
    out = []
    for stat in STATS:
        v = [val(g, stat) for g in sample]
        m, sd = mean_sd(v)
        base = m * ratio
        mm = base
        bo = None
        if boost and boost['n'] >= 3:
            bv = [val(g, stat) for g in boost['games']]
            bmean = sum(bv) / len(bv)
            w = boost['n'] / (boost['n'] + 5)
            mm = base * (1 - w) + w * bmean
            # "up": his games without the starter beat his own last-15 mean (not the minutes-scaled one, which can sit below it)
            bo = {'out': boost['out'], 'n': boost['n'], 'avg': round(bmean, 1), 'up': bmean > m, '_v': bv, 'who': boost['who']}
        s = max(sd, floor_sd(stat, mm))
        lo, hi = LADDER[stat]
        lines = []
        for L in range(lo, hi + 1):
            pn = 1 - Phi((L - .5 - mm) / s)
            h15 = sum(x >= L for x in v)
            p = round((h15 + 8 * pn) / (len(v) + 8), 4)
            if not .55 <= p <= .95:
                continue
            l10 = v[-10:]
            allk = [val(g, stat) for g in G if g['start'] == (0 if kind == 'bench' else 1)]
            season = [val(g, stat) for g in G]
            o = {'stat': stat, 'line': L, 'p': p, 'fair': fair(p),
                 'hits': {'l10': [sum(x >= L for x in l10), len(l10)], 'l15': [h15, len(v)],
                          'bench': [sum(x >= L for x in allk), len(allk)] if kind == 'bench' else None,
                          'season': [sum(x >= L for x in season), len(season)]},
                 'min': {'avg': round(mavg, 1), 'sd': round(msd, 1), 'lo': round(min(mins)), 'hi': round(max(mins))},
                 'boost': None, 'kind': kind}
            if bo:
                o['boost'] = {'out': bo['out'], 'n': bo['n'], 'avg': bo['avg'], 'hits': [sum(x >= L for x in bo['_v']), bo['n']]}
                o['_up'] = bo['up']
            h10, n10 = o['hits']['l10']
            o['sneaky'] = h10 >= 8 and p >= .70  # 8+ hits in his last 10 (a 7 of 8 doesn't count)
            where = 'bench games' if kind == 'bench' else 'games as a starter'
            why = [f'{L}+ {WORD[stat]} in {h10} of his last {n10} {where}' + (f' ({h15} of {len(v)} in his last {len(v)})' if len(v) > n10 else '')]
            why.append(f"{mavg:.0f} minutes a game {'off the bench' if kind == 'bench' else 'as a starter'} ({o['min']['lo']}-{o['min']['hi']})")
            if ratio < 1:
                why.append(f'Minutes down lately: {last5:.0f} a game in his last 5 vs {mavg:.0f}, so the estimate is scaled down')
            if bo:
                why.append(f"Next man up: {bo['who']} today; in the {bo['n']} games {'he' if len(bo['out']) == 1 else 'they'} missed, "
                           f"he averaged {bo['avg']} {WORD[stat]} ({o['boost']['hits'][0]} of {bo['n']} at {L}+)" + (' - small sample' if bo['n'] < 5 else ''))
            o['why'] = why
            lines.append(o)
        sn = [o for o in lines if o['sneaky']]
        top = max(sn, key=lambda o: o['line']) if sn else None
        for o in lines:
            o['sneaky'] = o is top
        out += lines
    return out


def candidates(T, team_games, players, inj):
    """bench (and role) players of team T, with the reasons others were left out"""
    tg = team_games.get(T) or []
    if not tg:
        return [], Counter()
    last = tg[-1]
    drop = Counter()
    out = []
    for (team, key), pl in players.items():
        if team != T:
            continue
        G = pl['games']
        gp = len(G)
        if gp < 8:
            continue
        starts = sum(g['start'] for g in G)
        bench = gp - starts
        status = inj.get((T, nm(pl['name'])))
        last3 = G[-3:]
        is_bench = bench >= 8 and bench / gp >= .70 and all(g['start'] == 0 for g in last3)
        is_role = not is_bench and starts >= 8 and starts / gp >= .70 and all(g['start'] == 1 for g in last3) and sum(g['min'] for g in G) / gp < 26
        if not (is_bench or is_role):
            continue
        if key not in last['played']:
            drop['notLast' if is_bench else 'roleNotLast'] += 1
            continue
        if status in ('out', 'doubtful'):
            drop['out'] += 1
            continue
        out.append((key, pl, 'bench' if is_bench else 'role', status))
    return out, drop


def next_man(T, team_games, players, inj, key):
    """games this season that a regular starter (50%+ of the team's starts) now out / doubtful missed, and this player played"""
    tg = team_games.get(T) or []
    if not tg:
        return None
    outs = []
    for (team, k), pl in players.items():
        st = inj.get((T, nm(pl['name'])))
        if team == T and k != key and st in ('out', 'doubtful') and sum(g['start'] for g in pl['games']) >= .5 * len(tg):
            outs.append((k, pl['name'], st))
    if not outs:
        return None
    missed = {t['id'] for t in tg if any(k not in t['played'] for k, _, _ in outs)}
    mine = [g for g in players[(T, key)]['games'] if g['eid'] in missed]
    who = f'{outs[0][1]} is listed {outs[0][2]}' if len(outs) == 1 else ', '.join(f'{n} ({st})' for _, n, st in outs) + ' are listed'
    return {'out': [n for _, n, _ in outs], 'who': who, 'n': len(mine), 'games': mine} if len(mine) >= 3 else None


def profile(pl, kind=None):
    """season line, bench line and `log`: the last 15 games, or further back so it holds his last 15 games of `kind` (bench /
    role = starts), the games the tab's runs replay"""
    G = pl['games']
    av = lambda X, s: round(sum(g[s] for g in X) / len(X), 1) if X else None
    B = [g for g in G if g['start'] == 0]
    n = 15
    if kind in ('bench', 'role'):
        idx = [i for i, g in enumerate(G) if g['start'] == (0 if kind == 'bench' else 1)][-15:]
        if idx:
            n = max(n, len(G) - idx[0])
    return {'name': pl['name'], 'team': pl['team'], 'pos': pl.get('pos'), 'gp': len(G), 'starts': sum(g['start'] for g in G),
            'avg': {s: av(G, s) for s in ('min', 'pts', 'reb', 'ast')},
            'bench': {'gp': len(B), **{s: av(B, s) for s in ('min', 'pts', 'reb', 'ast')}} if B else None,
            'log': [[g['day'], g['opp'], g['home'], g['start'], round(g['min']), round(g['pts']), round(g['reb']), round(g['ast'])] for g in G[-n:]]}


def pick_legs(pool, n, gmax=2):
    """greedy: best score first (p, +.06 for points), one line per player, no two teammates on one stat, <= gmax a game,
    a new game before a second leg in one"""
    pool = sorted(pool, key=lambda o: -(o['p'] + (.06 if o['stat'] == 'pts' else 0)))
    legs = []
    for second in (False, True):
        for o in pool:
            if len(legs) >= n:
                break
            if o in legs or any(x['player'] == o['player'] for x in legs) or any(x['team'] == o['team'] and x['stat'] == o['stat'] for x in legs):
                continue
            ng = sum(x['game'] == o['game'] for x in legs)
            if ng >= gmax or (ng and not second):
                continue
            legs.append(o)
    return legs if len(legs) == n else None


def build_lines(games, team_games, players, inj):
    lines, used, drop = [], set(), Counter()
    by_team = {}
    for g in games:
        by_team[g['home']] = (g, g['away'])
        by_team[g['away']] = (g, g['home'])
    for T, (g, opp) in by_team.items():
        cands, dr = candidates(T, team_games, players, inj)
        drop += dr
        for key, pl, kind, status in cands:
            bo = next_man(T, team_games, players, inj, key) if kind == 'bench' else None
            for o in price_player(pl, kind, bo):
                pk = f'{T}|{key}'
                o.update({'id': f"{key}|{o['stat']}|{o['line']}", 'player': pk, 'name': pl['name'], 'team': T, 'opp': opp, 'game': g['espn'], 'gid': g['gid']})
                if status in ('questionable', 'day-to-day'):
                    o['status'] = status
                    o['why'].append(f'Listed {status} on the injury report: check before you bet (never used in a parlay)')
                lines.append(o)
                used.add((T, key))
    ids = Counter(o['id'] for o in lines)
    for o in lines:  # two players with one name key on today's slate: their ids get the team
        if ids[o['id']] > 1:
            o['id'] = f"{o['player'].split('|')[1]}-{o['team'].lower()}|{o['stat']}|{o['line']}"
    order = {'bench': 0, 'role': 1}
    lines.sort(key=lambda o: (order[o['kind']], not o['sneaky'], -o['p'] - (.06 if o['stat'] == 'pts' else 0), o['name'], o['stat'], o['line']))
    return lines, used, drop


def build_parlays(lines, games):
    pool = [o for o in lines if o['sneaky'] and o['kind'] == 'bench' and not o.get('status')]
    P, ng = [], len(games)
    indep = 'Teammates\' lines barely move together (link +0.06 on this season\'s box scores), so the legs are treated as independent.'
    for pid, title, n in (('f2-bench3', 'Sneaky bench 3', 3), ('f2-bench5', 'Sneaky bench 5', 5)):
        legs = pick_legs(pool, n)
        if not legs:
            notes.append(f"{title}: not enough sneaky bench lines on {ng} game{'s' if ng != 1 else ''} today (it needs {n} players, at most 2 a game), so it is left out.")
            continue
        p = round(math.prod(o['p'] for o in legs), 4)
        P.append({'id': pid, 'title': title, 'legs': [o['id'] for o in legs], 'p': p, 'fair': fair(p),
                  'why': f"{n} bench players' sneaky lines (each cleared 8+ of his last 10 bench games, our estimate 70%+). {indep}"})
    boosted = [o for o in pool if o.get('boost') and o.get('_up')]
    legs = None
    for n in (4, 3, 2):
        legs = pick_legs(boosted, n)
        if legs:
            break
    if legs:
        p = round(math.prod(o['p'] for o in legs), 4)
        small = any(o['boost']['n'] < 5 for o in legs)
        P.append({'id': 'f2-nextman', 'title': 'Next man up', 'legs': [o['id'] for o in legs], 'p': p, 'fair': fair(p),
                  'why': f"Bench players who scored more in the games a regular starter now out missed. {indep}" + (' Some rest on fewer than 5 games (small samples).' if small else '')})
    else:
        notes.append('Next man up: fewer than 2 bench players had a boost from an injured starter today, so that parlay is left out.')
    return P


def great_plays(players):
    lo = (D0 - timedelta(days=3)).isoformat()
    rows = [(pl, g) for pl in players.values() for g in pl['games'] if lo <= g['day'] < DAY]
    if not rows:  # no games in the last 3 days (a break): the last 3 days with games
        ds = sorted({g['day'] for pl in players.values() for g in pl['games']})[-3:]
        rows = [(pl, g) for pl in players.values() for g in pl['games'] if g['day'] in ds]
    score = lambda r: (r[1]['pts'] + r[1]['reb'] + r[1]['ast'], r[1]['pts'])
    rows.sort(key=score, reverse=True)
    top = rows[:10] + [r for r in rows[10:] if r[1]['start'] == 0][:5]
    out = []
    for pl, g in top:
        tags = []
        if len(pl['games']) >= 5 and g['pts'] >= max(x['pts'] for x in pl['games']):
            tags.append('season high')
        if not g['start']:
            tags.append('off the bench')
        tens = sum(g[s] >= 10 for s in ('pts', 'reb', 'ast'))
        if tens == 3:
            tags.append('triple-double')
        elif tens == 2:
            tags.append('double-double')
        out.append({'player': f"{pl['team']}|{nk(pl['name'])}", 'date': g['day'], 'opp': g['opp'], 'start': g['start'], 'min': round(g['min']),
                    'pts': round(g['pts']), 'reb': round(g['reb']), 'ast': round(g['ast']), 'tags': tags})
    return out


# ---------- Polymarket bettors ----------
def pm(path, **q):
    return net.get(PM + path + '?' + urllib.parse.urlencode(q))


def league(slug):
    return PM_LEAGUES.get(str(slug or '').split('-')[0])


def bucket(usd):
    return 'under $1k' if usd < 1000 else '$1k-10k' if usd < 10000 else '$10k-50k' if usd < 50000 else '$50k+'


def short(w):
    return w[:6] + '…' + w[-4:]


def feed_gid(slug, feed):
    """the feed game a Polymarket game slug (league-aaa-bbb-YYYY-MM-DD...) is about, for the NBA / NFL / NHL"""
    m = re.match(r'^(nba|nfl|nhl)-([a-z]+)-([a-z]+)-(\d{4}-\d{2}-\d{2})', str(slug or ''))
    if not m:
        return None
    sp, a, b, d = m.groups()
    want = {a.upper(), b.upper()}
    for g in feed:
        if g.get('sport') == sp and {(g.get('home') or {}).get('abbr'), (g.get('away') or {}).get('abbr')} == want:
            if abs((date.fromisoformat(la_day(g['start'])) - date.fromisoformat(d)).days) <= 1:
                return g['id']
    return None


def walk_positions(w, status, limit=500):
    """one page of a wallet's positions, newest activity first: (rows, cut) where cut is the day the page reaches back to
    when more pages exist (None when the page holds them all)"""
    d = pm('positions', user=w, status=status, limit=limit, sort_by='TIMESTAMP', sort_direction='DESC')
    if d is None:
        return None, None
    rows = d.get('data') or []
    ts = [int(r.get('last_event_at') or 0) for r in rows if int(r.get('last_event_at') or 0) > 0]
    cut = datetime.fromtimestamp(min(ts), timezone.utc).date() if (d.get('pagination') or {}).get('has_more') and ts else None
    return rows, cut


def end_of(r):
    """a position's market end day ('1970-01-01' means Gamma has none: then the day of its last activity)"""
    e = str(r.get('end_date') or '')
    if e > '2000':
        return e[:10]
    t = int(r.get('last_event_at') or 0)
    return datetime.fromtimestamp(t, timezone.utc).date().isoformat() if t else ''


def record_of(closed, open_rows, cut_c, cut_o):
    """settled positions in our leagues: closed ones, and resolved ones not yet redeemed (won or lost). A page cut short
    covers only its window, so the record starts where both pages are complete: closed positions are exited after their
    market ends (its cut day), held ones are bought before it (a week's margin), and unredeemed losers can be years old"""
    edges = ([cut_c.isoformat()] if cut_c else []) + ([(cut_o + timedelta(days=7)).isoformat()] if cut_o else [])
    since = max(edges) if edges else None
    rows = [r for r in closed] + [r for r in open_rows if r.get('status') == 'REDEEMABLE']
    if since:
        rows = [r for r in rows if end_of(r) >= since]
    seen, ours_, other = set(), [], 0
    for r in rows:
        k = (r.get('condition_id'), r.get('outcome_index'))
        if k in seen:
            continue
        seen.add(k)
        pnl = float(r.get('total_pnl') if r.get('total_pnl') is not None else r.get('realized_pnl') or 0)
        if abs(pnl) < 1e-6:
            continue  # not decided either way (a 50-50 resolution or a wash)
        if league(r.get('slug')) or league(r.get('event_slug')):
            ours_.append((r, pnl))
        else:
            other += 1
    won = sum(p > 0 for _, p in ours_)
    cost = sum(float(r.get('total_size') or 0) * float(r.get('avg_price') or 0) for r, _ in ours_)
    pnl = sum(p for _, p in ours_)
    lg = Counter(league(r.get('slug')) or league(r.get('event_slug')) for r, _ in ours_)
    return {'n': len(ours_), 'won': won, 'lost': len(ours_) - won, 'cost': round(cost), 'pnl': round(pnl), 'roi': round(pnl / cost, 4) if cost else 0,
            'leagues': dict(lg.most_common()), 'since': since}, other


def bettors(feed, prev):
    """the followed bettors, why the others were left out, the consensus copy list and the tracked record"""
    lb = {}
    boards = {}
    for per in ('month', 'all'):
        d = pm('leaderboard', time_period=per, category='sports', sort_by='PNL', limit=50)
        if d is None:
            return None
        boards[per] = d.get('data') or []
    for per, rows in boards.items():
        for r in rows:
            w = str(r.get('user_id') or '').lower()
            if not re.fullmatch(r'0x[0-9a-f]{40}', w):
                continue
            b = lb.setdefault(w, {'wallet': w, 'uname': r.get('user_name') or '', 'x': (r.get('x_username') or '').strip() or None, 'board': {'month': None, 'all': None}})
            b['board'][per] = {'rank': r.get('rank'), 'pnl': round(float(r.get('pnl') or 0)), 'volume': round(float(r.get('volume') or 0))}
            if not b['x'] and (r.get('x_username') or '').strip():
                b['x'] = r['x_username'].strip()
    cands = sorted(lb.values(), key=lambda b: min((b['board'][p] or {}).get('rank') or 999 for p in ('month', 'all')))
    if not cands:  # an empty board is a failed read, not "nobody to follow"
        return None
    excl = Counter({'marketMakers': 0, 'fewBets': 0, 'losing': 0, 'otherSports': 0})
    stats = {}

    def card(b):
        return b['wallet'], pm('user-stats', user=b['wallet'])
    with ThreadPoolExecutor(4) as ex:
        for w, s in ex.map(card, cands):
            stats[w] = s
    left = []
    for b in cands:
        s = stats.get(b['wallet'])
        if s is None:
            excl['unread'] += 1
            continue
        d = s.get('data') or {}
        a = d.get('all_time_pnl') or {}
        if a.get('realized_pnl') is None:  # no all-time figure: can't tell a market maker or a loser from a sharp
            excl['unread'] += 1
            continue
        prof = float(a.get('realized_pnl') or 0)
        vol = float(a.get('volume_usdc') or 0)
        reb = float(a.get('maker_rebate') or 0)
        # market makers and high-volume traders, whatever the sign of their profit (volume against its size), then accounts
        # that lose money across all of Polymarket: neither is "consistent", however their sports page reads
        if int(d.get('trades') or 0) > 5000 or vol > 40 * abs(prof) or reb > abs(prof) / 3:
            excl['marketMakers'] += 1
            continue
        if prof <= 0:
            excl['losing'] += 1
            continue
        left.append(b)

    def books(b):
        c, cut_c = walk_positions(b['wallet'], 'CLOSED')
        o, cut_o = walk_positions(b['wallet'], 'OPEN')
        return b, c, o, cut_c, cut_o
    kept = []
    with ThreadPoolExecutor(4) as ex:
        res = list(ex.map(books, left))
    rows_of = {}
    for b, c, o, cut_c, cut_o in res:
        if c is None or o is None:
            excl['unread'] += 1
            continue
        rec, other = record_of(c, o, cut_c, cut_o)
        rows_of[b['wallet']] = (c, o)
        if rec['n'] < other:
            excl['otherSports'] += 1
        elif rec['n'] < 30:
            excl['fewBets'] += 1
        elif rec['roi'] < .03:
            excl['losing'] += 1
        else:
            b['record'] = rec
            kept.append(b)
    if excl['unread'] * 2 > len(cands):  # Polymarket mostly unreadable: keep the last file's bettors rather than a thin list
        return None
    kept.sort(key=lambda b: (b['record']['n'] < 50, -b['record']['roi']))
    if len(kept) > 12:
        notes.append(f'{len(kept) - 12} more bettors qualified; the 12 with the best return are shown.')
    kept = kept[:12]
    hi = (D0 + timedelta(days=3)).isoformat()
    out, opens = [], []
    for b in kept:
        w = b['wallet']
        name = short(w) if re.fullmatch(r'0x[0-9a-fA-F]{40}-\d+', b['uname']) or not b['uname'] else b['uname']
        _, o = rows_of[w]
        op = []
        for r in o:
            lgx = league(r.get('slug')) or league(r.get('event_slug'))
            end = r.get('end_date') or ''
            now = float(r.get('current_price') or 0)
            if r.get('status') != 'OPEN' or not lgx or not (DAY <= end <= hi) or float(r.get('current_size') or 0) <= 0 or not .01 < now < .99:
                continue
            stake = float(r.get('entry_cost_usdc') or 0) or float(r.get('total_size') or 0) * float(r.get('avg_price') or 0)
            op.append({'title': r.get('title') or r.get('event_title') or r.get('slug'), 'outcome': r.get('outcome'), 'avg': round(float(r.get('avg_price') or 0), 3),
                       'now': round(now, 3), 'stake': bucket(stake), 'league': lgx, 'end': end, 'url': f"https://polymarket.com/event/{r.get('event_slug') or r.get('slug')}",
                       'gid': feed_gid(r.get('event_slug') or r.get('slug'), feed), 'cond': r.get('condition_id'), 'oi': r.get('outcome_index'), '_usd': stake})
        op.sort(key=lambda x: -x['_usd'])
        for x in op:
            opens.append((b, name, x))
        combos = []
        cj = pm('positions/combos', user=w, status='OPEN', limit=50)
        for c in (cj or {}).get('data') or []:
            legs = c.get('legs') or []
            mk = [(L.get('market') or {}) for L in legs]
            # a parlay they back ("Yes": every leg lands), every leg in our leagues; holding "No" is betting against it
            if not legs or c.get('outcome_index') != 0 or not all(league(m.get('slug')) or league((m.get('event') or {}).get('event_slug')) for m in mk):
                continue
            combos.append({'legs': [{'title': m.get('question') or m.get('title') or (m.get('event') or {}).get('event_title'), 'outcome': L.get('leg_outcome_label') or m.get('outcome'),
                                     'url': f"https://polymarket.com/event/{(m.get('event') or {}).get('event_slug') or m.get('slug')}"} for L, m in zip(legs, mk)],
                           'avg': round(float(c.get('entry_avg_price_usdc') or 0), 3), 'stake': bucket(float(c.get('gross_entry_cost_usdc') or c.get('entry_cost_usdc') or 0)),
                           'url': f'https://polymarket.com/profile/{w}'})
        r = b['record']
        out.append({'wallet': w, 'name': name, 'profile': f'https://polymarket.com/profile/{w}', 'x': b['x'], 'board': b['board'],
                    'record': {k: r[k] for k in ('n', 'won', 'lost', 'cost', 'pnl', 'roi', 'leagues', 'since')},
                    'open': [{k: v for k, v in x.items() if k != '_usd'} for x in op[:8]], 'combos': combos[:5],
                    'why': f"{r['n']} settled sports bets in our leagues, {r['won'] / r['n']:.0%} won, {r['roi']:+.0%} on money staked" + (f" (positions ending since {r['since']})" if r['since'] else '')})
    # consensus: the same side held by 2+ followed bettors (and who holds the other side)
    grp = defaultdict(list)
    for b, name, x in opens:
        grp[(x['cond'], x['oi'])].append((name, x))
    copy = []
    for (cond, oi), hs in grp.items():
        names = sorted({n for n, _ in hs})
        if len(names) < 2:
            continue
        x = hs[0][1]
        against = sorted({n for (c2, o2), h2 in grp.items() if c2 == cond and o2 != oi for n, _ in h2})
        copy.append({'title': x['title'], 'outcome': x['outcome'], 'league': x['league'], 'holders': names, 'against': against,
                     'avg': round(sum(y['avg'] for _, y in hs) / len(hs), 3), 'now': x['now'], 'end': x['end'], 'url': x['url'], 'gid': x['gid'], 'key': None})
    copy.sort(key=lambda c: (-len(c['holders']), len(c['against']), c['end']))
    tracked = track(prev, out, rows_of)
    return {'bettors': out, 'excluded': dict(excl), 'copy': copy[:20], 'tracked': tracked}


def track(prev, out, rows_of):
    """our own record of the followed bettors' open picks since we started following: carried over, added once, settled"""
    T = (prev or {}).get('tracked') or {}
    picks = [dict(p) for p in T.get('picks') or [] if p.get('day', '') >= (D0 - timedelta(days=30)).isoformat()]
    have = {(p.get('wallet'), p.get('cond'), p.get('oi')) for p in picks}
    for b in out:
        for x in b['open']:
            k = (b['wallet'], x['cond'], x['oi'])
            if k in have or not x['cond']:
                continue
            have.add(k)
            picks.append({'day': DAY, 'wallet': b['wallet'], 'name': b['name'], 'title': x['title'], 'outcome': x['outcome'], 'price': x['avg'],
                          'league': x['league'], 'end': x['end'], 'url': x['url'], 'cond': x['cond'], 'oi': x['oi'], 'res': None})
    # settle from the bettor's own positions (resolved and still held), then from /v2/resolutions
    for p in picks:
        if p.get('res') is not None:
            continue
        c, o = rows_of.get(p['wallet'], ([], []))
        r = next((r for r in o if r.get('condition_id') == p.get('cond') and r.get('outcome_index') == p.get('oi') and r.get('status') == 'REDEEMABLE'), None)
        if r is not None:
            px = float(r.get('current_price') or 0)
            if px >= .99 or px <= .01:
                p['res'] = px >= .99
    todo = sorted({p['cond'] for p in picks if p.get('res') is None and p.get('cond') and (p.get('end') or '9') < DAY})
    for i in range(0, len(todo), 20):
        d = pm('resolutions', condition=','.join(todo[i:i + 20]))
        for r in (d or {}).get('data') or []:
            pay = r.get('payouts')
            if r.get('status') != 'resolved' or not pay:
                continue
            tot = sum(float(x) for x in pay) or 1
            for p in picks:
                if p.get('cond') == r.get('condition_id') and p.get('res') is None and isinstance(p.get('oi'), int) and p['oi'] < len(pay):
                    sh = float(pay[p['oi']]) / tot
                    if sh >= .99 or sh <= .01:
                        p['res'] = sh >= .99
    by = defaultdict(lambda: {'n': 0, 'won': 0, 'lost': 0})
    for p in picks:
        x = by[p['wallet']]
        x['n'] += 1
        x['won'] += p.get('res') is True
        x['lost'] += p.get('res') is False
    return {'since': T.get('since') or DAY, 'picks': picks, 'byBettor': dict(by)}


LIMIT = 300_000  # bytes: fantasy2.json loads when the tab opens
THIN = {1: "each bench player's sneaky line and 3 more per stat; starters' sneaky lines only", 2: "each bench player's sneaky line and one more per stat; starters' sneaky lines only",
        3: 'sneaky lines only', 4: "bench players' sneaky lines only", 5: "the likeliest bench players' sneaky lines"}


def thin(lines, level, keep):
    """fewer lines for a big slate (level 1-5), never a parlay's legs: 1-2 keep each bench ladder's sneaky line plus the lines
    nearest a 60 / 75 / 90% (1) or 75% (2) chance and starters' sneaky lines; 3 sneaky lines only; 4 bench ones; 5 the likeliest"""
    tiers = {1: (.6, .75, .9), 2: (.75,)}.get(level, ())
    grp = defaultdict(list)
    for o in lines:
        grp[(o['player'], o['stat'])].append(o)
    out = set()
    for L in grp.values():
        for o in L:
            if o['id'] in keep or (o['sneaky'] and (level < 4 or o['kind'] == 'bench')):
                out.add(id(o))
        if L[0]['kind'] == 'bench':
            for t in tiers:
                out.add(id(min(L, key=lambda o: abs(o['p'] - t))))
    res = [o for o in lines if id(o) in out]
    if level >= 5:
        res = [o for o in res if o['id'] in keep] + sorted([o for o in res if o['id'] not in keep], key=lambda o: -o['p'])[:250]
    return res


# ---------- main ----------
def main():
    prev = load_json(PREV, None)
    feed = (load_json(FEED, {}) or {}).get('games') or []
    inj = injuries()
    out = {'updated': (f'{DAY}T11:47:00Z' if OFFLINE else NOW.strftime('%Y-%m-%dT%H:%M:%SZ')), 'day': DAY, 'asOf': None,
           'source': 'ESPN box scores (site.api.espn.com), injuries.json, Polymarket Data API v2 (public)'}
    games = target_games(feed)
    boxes, days, fetched, failed = season_boxes()
    keep_prev = lambda ks: {k: (prev or {}).get(k) for k in ks}
    if games is None:
        ks = ('day', 'asOf', 'games', 'players', 'lines', 'parlays', 'plays')
        if prev and prev.get('lines') is not None:
            out.update(keep_prev(ks))
            notes.append(f"ESPN's scoreboard couldn't be read, so the games, lines, parlays and plays are kept from the last run (for {prev.get('day')}).")
        else:
            out.update({'games': [], 'players': {}, 'lines': [], 'parlays': [], 'plays': []})
            notes.append("ESPN's scoreboard couldn't be read and there was no earlier file: no lines today.")
        warn.append('espn scoreboard')
    else:
        team_games, players = build_logs(boxes, days, {g['espn'] for g in games})
        asof = max((t[-1]['day'] for t in team_games.values() if t), default=None)
        lines, used, drop = build_lines(games, team_games, players, inj)
        parlays = build_parlays(lines, games) if games else []
        plays = great_plays(players)
        keys = {o['player'] for o in lines} | {p['player'] for p in plays}
        prof, kind_of = {}, {o['player']: o['kind'] for o in lines}
        for (T, k), pl in players.items():
            if f'{T}|{k}' in keys:
                prof[f'{T}|{k}'] = profile(pl, kind_of.get(f'{T}|{k}'))
                st = inj.get((T, nm(pl['name'])))
                if st:
                    prof[f'{T}|{k}']['status'] = st
        for o in lines:
            o.pop('_up', None)
        out.update({'asOf': asof, 'games': games, 'players': prof, 'lines': lines, 'parlays': parlays, 'plays': plays})
        if not games:
            notes.append(f'No NBA games on {DAY}: no lines or parlays today; great plays, profiles and bettors still show.')
        nb = sum(1 for o in lines if o['sneaky'] and o['kind'] == 'bench')
        if games and nb < 3:
            notes.append(f'Only {nb} sneaky bench line{"s" if nb != 1 else ""} today (fewer than 3).')
        if drop['notLast']:
            notes.append(f"{drop['notLast']} bench player{'s were' if drop['notLast'] != 1 else ' was'} left out because they didn't play in their team's last game (hurt, rested or out of the rotation).")
        if drop['out']:
            notes.append(f"{drop['out']} bench / role player{'s are' if drop['out'] != 1 else ' is'} out or doubtful on the injury report and left out.")
        if failed:
            notes.append(f"{failed} ESPN scoreboard or box-score read{'s' if failed != 1 else ''} failed; those games aren't counted yet.")
        notes.append('Lines are our own estimates from ESPN box scores (a normal fit of his last 15 bench games, shrunk toward how often he cleared the line), not sportsbook prices; an estimate is never a certainty.')
        notes.append('Many apps don\'t offer these lines. Where one does, compare its price with our fair odds.')
        if any(o.get('boost') and o['boost']['n'] < 5 for o in lines):
            notes.append('A next-man-up boost resting on fewer than 5 games is a small sample.')
    # bettors
    pmd = None if (OFFLINE and not FIX) else bettors(feed, prev)
    if pmd is None:
        out.update(keep_prev(('bettors', 'excluded', 'copy', 'tracked')))
        for k, d in (('bettors', []), ('excluded', {}), ('copy', []), ('tracked', {'since': DAY, 'picks': [], 'byBettor': {}})):
            if out.get(k) is None:
                out[k] = d
        notes.append("Polymarket couldn't be read, so the bettors are kept from the last run." if prev and prev.get('bettors') else "Polymarket couldn't be read: no bettors yet.")
        warn.append('polymarket')
    else:
        out.update(pmd)
        if pmd['bettors'] and not any(b['open'] for b in pmd['bettors']):
            notes.append('None of the followed bettors held a game in our leagues ending in the next 3 days when this ran (many bet closer to game time).')
        if pmd['excluded'].get('unread'):
            notes.append(f"{pmd['excluded']['unread']} leaderboard name{'s' if pmd['excluded']['unread'] != 1 else ''} couldn't be read from Polymarket and {'were' if pmd['excluded']['unread'] != 1 else 'was'} skipped.")
    notes.append('The bettors come only from Polymarket\'s public records (its sports leaderboard and each account\'s public positions). X, Reddit, Action Network, Pikkit and Covers are blocked here, and self-posted records can\'t be verified.')
    notes.append('We show only what they hold publicly on Polymarket, never a pick they didn\'t make, and we never place bets. Stakes are shown as ranges. Past profit doesn\'t make the next pick safe.')
    out['notes'] = notes
    s = json.dumps(out, separators=(',', ':'), ensure_ascii=False)
    level, full = 0, len(out.get('lines') or [])
    while len(s.encode()) > LIMIT and out.get('lines') and level < 5:  # a big slate: thin each player's ladders, then drop
        level += 1
        out['lines'] = thin(out['lines'], level, {i for p in out.get('parlays') or [] for i in p['legs']})
        keys = {o['player'] for o in out['lines']} | {p['player'] for p in out.get('plays') or []}
        out['players'] = {k: v for k, v in (out.get('players') or {}).items() if k in keys}
        s = json.dumps(out, separators=(',', ':'), ensure_ascii=False)
    if level:
        notes.insert(0, f"A big slate: to keep the page quick, {len(out['lines'])} of {full} priced lines are listed ({THIN[min(level, 5)]}).")
        out['notes'] = notes
        s = json.dumps(out, separators=(',', ':'), ensure_ascii=False)
    with open(OUT, 'w') as f:
        f.write(s)
    if RECORD:
        with open(RECORD, 'w') as f:
            json.dump(net.saved, f, separators=(',', ':'))
    B = out.get('bettors') or []
    print(f"fantasy2: {DAY} ({'offline' if OFFLINE else 'live'}), asOf {out.get('asOf')}, {len(out.get('games') or [])} games, "
          f"{len(out.get('lines') or [])} lines ({sum(1 for o in out.get('lines') or [] if o['sneaky'])} sneaky), "
          f"parlays {[p['id'] for p in out.get('parlays') or []]}, {len(out.get('plays') or [])} plays, {len(out.get('players') or {})} profiles, "
          f"{len(B)} bettors ({sum(len(b['open']) for b in B)} open picks), excluded {out.get('excluded')}, copy {len(out.get('copy') or [])}, "
          f"tracked {len((out.get('tracked') or {}).get('picks') or [])}; box scores fetched {fetched}, failed {failed}; "
          f"{net.count} requests ({net.fail} failed); {len(s.encode()) / 1024:.0f} KB -> {OUT}" + (f"; failed sources: {', '.join(warn)}" if warn else ''))


if __name__ == '__main__':
    main()
