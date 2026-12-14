#!/usr/bin/env python3
"""Build data.json (the app's game feed) from ESPN + sportsbook lines + Polymarket, with no special tool or key.

    python3 tools/feed_build.py [out=data.json] [--days 8] [--back 3] [--pm polymarket.json]

Replaces the old hourly feed (a Sportradar tool that stopped being available on 2026-12-03). Same shape as before, so the
engine, sims and every tab read it unchanged:
  {"updated", "games": [{id, sport, comp, start, home{abbr,name}, away{abbr,name}, status, src, prob, score?, tag?, total?, books?}]}

For each game:
  - schedule, status and final scores from ESPN's public scoreboard (site.api.espn.com);
  - sportsbook prices from every provider ESPN lists for it (DraftKings today), plus Polymarket's live mids
    (polymarket.json, from tools/polymarket_fetch.py), each made margin-free, then averaged (books weighted 1, Polymarket by
    its liquidity, up to 1);
  - prob = the averaged no-vig chances (home / away / draw for soccer);
  - total = the books' game total (NBA / NFL / college / NHL: the line; soccer: the expected goals that make the books'
    over / under price come out under a Poisson model), so totals legs are priced from a real line instead of a league average;
  - books = what each source said (for transparency on game pages), src = the sources used.
Team codes and names follow the old feed (tools/feed_teams.json, built from its history) so injuries, box scores,
season.json and the rest still match. A league whose fetch fails keeps its games from the previous data.json.
"""
import json, math, re, sys, time, unicodedata, urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ESPN = 'https://site.api.espn.com/apis/site/v2/sports/{path}/scoreboard?dates={d}&limit=400{extra}'
LEAGUES = [  # (espn path, app sport, comp, extra query)
    ('basketball/nba', 'nba', 'NBA', ''),
    ('football/nfl', 'nfl', 'NFL', ''),
    ('football/college-football', 'ncaaf', 'College Football', '&groups=80'),
    ('hockey/nhl', 'nhl', 'NHL', ''),
    ('soccer/eng.1', 'soccer', 'Premier League', ''),
    ('soccer/esp.1', 'soccer', 'La Liga', ''),
    ('soccer/ita.1', 'soccer', 'Serie A', ''),
    ('soccer/ger.1', 'soccer', 'Bundesliga', ''),
    ('soccer/fra.1', 'soccer', 'Ligue 1', ''),
    ('soccer/uefa.champions', 'soccer', 'Champions League', ''),
    ('soccer/uefa.europa', 'soccer', 'Europa League', ''),
    ('soccer/uefa.europa.conf', 'soccer', 'Conference League', ''),
    ('soccer/ned.1', 'soccer', 'Eredivisie', ''),
    ('soccer/por.1', 'soccer', 'Primeira Liga', ''),
    ('soccer/usa.1', 'soccer', 'MLS', ''),
    ('soccer/mex.1', 'soccer', 'Liga MX', ''),
]
# ESPN code -> the old feed's code, where they differ
CODE_FIX = {
    'nba': {'GS': 'GSW', 'NO': 'NOP', 'NY': 'NYK', 'SA': 'SAS', 'UTAH': 'UTA', 'WSH': 'WAS', 'PHO': 'PHX'},
    'nfl': {'JAX': 'JAC', 'LAR': 'LA', 'WSH': 'WAS'},
    'nhl': {'UTAH': 'UTA', 'LAK': 'LA', 'NJD': 'NJ', 'SJS': 'SJ', 'TBL': 'TB', 'VEG': 'VGK', 'WAS': 'WSH'},
}
NIGHT_TAG = {3: 'Thursday Night Football', 6: 'Sunday Night Football', 0: 'Monday Night Football'}


def get(url, tries=3):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'safe-bets-app', 'Accept-Encoding': 'identity'})
            with urllib.request.urlopen(req, timeout=40) as r:
                return json.loads(r.read().decode())
        except Exception as e:  # noqa: BLE001
            if i == tries - 1:
                print('fetch failed', url, e, file=sys.stderr)
                return None
            time.sleep(1.5 * (i + 1))


def norm(s):
    s = unicodedata.normalize('NFD', str(s or '')).encode('ascii', 'ignore').decode().lower()
    s = re.sub(r'[^a-z0-9 ]+', ' ', s)
    drop = {'fc', 'cf', 'afc', 'sc', 'ac', 'as', 'cd', 'ud', 'sv', 'vfb', 'vfl', 'tsg', 'rc', 'ssc', 'us', 'ca', 'club', 'de', 'the', '1899', '1907', '1913', '04', '05', '07', '1846', '1848', '1909', '1910', 'calcio'}
    return ' '.join(w for w in s.split() if w not in drop)


def american(o):
    """American odds (str or number) -> implied probability, None if missing."""
    if o is None or o == '':
        return None
    try:
        s = str(o).strip().upper()
        if s in ('EVEN', 'EV'):
            v = 100.0
        else:
            v = float(s.replace('+', ''))
    except ValueError:
        return None
    if v == 0:
        return None
    return 100 / (v + 100) if v > 0 else -v / (-v + 100)


def novig(ps):
    if any(p is None for p in ps):
        return None
    t = sum(ps)
    return [p / t for p in ps] if t > 0 else None


def poisson_over(lam, line):
    k = math.floor(line)  # over N.5 = more than N goals
    c, term = 0.0, math.exp(-lam)
    for i in range(k + 1):
        c += term
        term *= lam / (i + 1)
    return 1 - c


def xg_from_total(line, p_over):
    if line is None or p_over is None or abs(line - round(line)) != 0.5:
        return None
    lo, hi = 0.2, 8.0
    for _ in range(60):
        mid = (lo + hi) / 2
        if poisson_over(mid, line) < p_over:
            lo = mid
        else:
            hi = mid
    return round((lo + hi) / 2, 3)


def load_teams():
    p = ROOT / 'tools' / 'feed_teams.json'
    return json.loads(p.read_text()) if p.exists() else {}


def team(sport, comp_team, teams):
    t = comp_team['team']
    code = t.get('abbreviation') or ''
    name = t.get('displayName') or t.get('name') or code
    known = teams.get(sport, {})
    if sport in CODE_FIX:
        code = CODE_FIX[sport].get(code, code)
        if code in known:
            return {'abbr': code, 'name': known[code]}
        return {'abbr': code, 'name': name}
    # soccer / college: the old feed's code and name for the same club, matched by name
    n = norm(name)
    for k, v in known.items():
        if norm(v) == n:
            return {'abbr': k, 'name': v}
    short = norm(t.get('shortDisplayName') or '')
    for k, v in known.items():
        nv = norm(v)
        if short and (nv == short or (len(n) > 4 and (nv.startswith(n + ' ') or n.startswith(nv + ' ')))):
            return {'abbr': k, 'name': v}
    return {'abbr': code, 'name': name}


def book_lines(comp):
    """Every provider's prices on ESPN's competition -> list of {book, ml:[h,a,(d)], total, over, under}."""
    out = []
    for o in comp.get('odds') or []:
        if not isinstance(o, dict):
            continue
        prov = (o.get('provider') or {}).get('name') or 'book'
        ml = o.get('moneyline') or {}
        def cur(side):
            q = ml.get(side) or {}
            return ((q.get('close') or q.get('open') or {}) if isinstance(q, dict) else {}).get('odds')
        h = american(cur('home') or (o.get('homeTeamOdds') or {}).get('moneyLine'))
        a = american(cur('away') or (o.get('awayTeamOdds') or {}).get('moneyLine'))
        d = american((o.get('drawOdds') or {}).get('moneyLine')) if o.get('drawOdds') else None
        tot = o.get('total') or {}
        ov = american(((tot.get('over') or {}).get('close') or {}).get('odds') or o.get('overOdds'))
        un = american(((tot.get('under') or {}).get('close') or {}).get('odds') or o.get('underOdds'))
        out.append({'book': prov, 'h': h, 'a': a, 'd': d, 'total': o.get('overUnder'), 'over': ov, 'under': un,
                    'spread': o.get('details')})
    return out


def load_pm(path):
    try:
        return json.loads(Path(path).read_text()).get('games', [])
    except Exception:  # noqa: BLE001
        return []


def pm_match(pm, sport, start, home, away, used):
    t0 = datetime.fromisoformat(start.replace('Z', '+00:00'))
    hn, an = norm(home['name']), norm(away['name'])
    best = None
    for i, g in enumerate(pm):
        if i in used or g.get('sport') != sport:
            continue
        try:
            dt = abs((datetime.fromisoformat(g['start'].replace('Z', '+00:00')) - t0).total_seconds())
        except Exception:  # noqa: BLE001
            continue
        if dt > 3 * 3600:
            continue
        gh = {norm(g['home'].get('name')), norm(g['home'].get('alias'))}
        ga = {norm(g['away'].get('name')), norm(g['away'].get('alias'))}
        same = lambda n, s: any(x and (x == n or x in n.split() or n.startswith(x + ' ') or x.startswith(n + ' ')) for x in s)
        codes = g['home'].get('abbr') == home['abbr'] and g['away'].get('abbr') == away['abbr']
        if (same(hn, gh) and same(an, ga)) or codes:
            if best is None or dt < best[1]:
                best = (i, dt)
    return best[0] if best else None


def pm_prob(g, soccer):
    ml = g.get('ml') or {}
    def mid(k):
        q = ml.get(k) or {}
        b, a = q.get('b'), q.get('a')
        if b is None or a is None or a - b > 0.06 or not (0 < b <= a < 1):
            return None
        return (b + a) / 2
    ps = [mid('home'), mid('away')] + ([mid('draw')] if soccer else [])
    return novig(ps)


def main():
    args = sys.argv[1:]
    out = args[0] if args and not args[0].startswith('--') else str(ROOT / 'data.json')
    opt = lambda k, d: type(d)(args[args.index(k) + 1]) if k in args else d
    days, back, pmfile = opt('--days', 8), opt('--back', 3), opt('--pm', str(ROOT / 'polymarket.json'))
    now = datetime.now(timezone.utc)
    teams, pm = load_teams(), load_pm(pmfile)
    try:
        old = json.loads(Path(out).read_text()).get('games', [])
    except Exception:  # noqa: BLE001
        old = []
    dates = [(now + timedelta(days=k)).strftime('%Y%m%d') for k in range(-back, days + 1)]
    games, used, failed, need = {}, set(), [], []
    for path, sport, comp, extra in LEAGUES:
        evs, ok = [], True
        for d in dates:  # one call a day (ESPN refuses date ranges here)
            r = get(ESPN.format(path=path, d=d, extra=extra))
            if r is None:
                ok = False
                continue
            evs += r.get('events', [])
        if not ok:
            failed.append(comp)
        for e in evs:
            c = (e.get('competitions') or [{}])[0]
            cs = c.get('competitors') or []
            h = next((x for x in cs if x.get('homeAway') == 'home'), None)
            a = next((x for x in cs if x.get('homeAway') == 'away'), None)
            if not h or not a:
                continue
            start = (e.get('date') or '').replace(':00Z', ':00Z')
            if len(start) == 17:  # 2026-12-15T00:00Z
                start = start[:-1] + ':00Z'
            st = (c.get('status') or e.get('status') or {}).get('type') or {}
            t0 = datetime.fromisoformat(start.replace('Z', '+00:00'))
            if t0 > now + timedelta(days=days) or t0 < now - timedelta(days=back):
                continue
            home, away = team(sport, h, teams), team(sport, a, teams)
            name = st.get('name') or ''
            if st.get('state') == 'post' and st.get('completed'):
                status = 'closed'
            elif re.search(r'POSTPONED', name):
                status = 'postponed'
            elif re.search(r'CANCEL', name):
                status = 'cancelled'
            elif re.search(r'SUSPENDED|ABANDONED|FORFEIT', name):
                status = 'suspended'
            elif st.get('state') == 'in':
                status = 'inprogress'
            else:
                status = 'scheduled'
            g = {'id': f"{sport}-{home['abbr']}-{away['abbr']}-{start[:10]}", 'sport': sport, 'comp': comp, 'start': start,
                 'home': home, 'away': away, 'status': status, 'src': 'ESPN'}
            if status == 'closed':
                try:
                    g['score'] = {'home': int(float(h.get('score'))), 'away': int(float(a.get('score')))}
                except (TypeError, ValueError):
                    g['status'] = 'scheduled' if t0 > now else 'closed'
            note = ' '.join(n.get('headline', '') for n in c.get('notes') or []).strip()
            if sport == 'nfl':
                et = t0 - timedelta(hours=5)
                if et.hour >= 19 and et.weekday() in NIGHT_TAG:
                    g['tag'] = NIGHT_TAG[et.weekday()]
            if note and sport in ('ncaaf', 'nfl', 'nba'):
                g['tag'] = note[:80]
            # prices (only for games not yet over)
            if status in ('scheduled', 'inprogress'):
                soccer = sport == 'soccer'
                srcs, books = [], {}
                for b in book_lines(c):
                    p = novig([b['h'], b['a']] + ([b['d']] if soccer else []))
                    if p:
                        srcs.append((p, 1.0))
                        books[b['book']] = {'prob': [round(x, 4) for x in p]}
                        if b['spread']:
                            books[b['book']]['line'] = b['spread']
                    if b['total'] is not None:
                        books.setdefault(b['book'], {})['total'] = b['total']
                        ou = novig([b['over'], b['under']])
                        if ou:
                            books[b['book']]['over'] = round(ou[0], 4)
                i = pm_match(pm, sport, start, home, away, used)
                if i is not None:
                    used.add(i)
                    p = pm_prob(pm[i], soccer)
                    if p:
                        liq = pm[i].get('liquidity') or 0
                        w = max(0.25, min(1.0, liq / 200000))
                        srcs.append((p, w))
                        books['Polymarket'] = {'prob': [round(x, 4) for x in p], 'url': pm[i].get('url')}
                if srcs:
                    W = sum(w for _, w in srcs)
                    n = len(srcs[0][0])
                    avg = [sum(p[k] * w for p, w in srcs if len(p) == n) / W for k in range(n)]
                    t = sum(avg)
                    avg = [x / t for x in avg]
                    g['prob'] = {'home': round(avg[0], 3), 'away': round(avg[1], 3)}
                    if soccer:
                        g['prob']['draw'] = round(avg[2], 3)
                # game total: the books' median line
                tots = [(v['total'], v.get('over')) for v in books.values() if v.get('total') is not None]
                if tots:
                    tots.sort()
                    line, pov = tots[len(tots) // 2]
                    if soccer:
                        xg = xg_from_total(float(line), pov if pov is not None else 0.5)
                        if xg:
                            g['total'] = xg
                    else:
                        g['total'] = float(line)
                if books:
                    g['books'] = books
                    g['src'] = 'ESPN · ' + ' + '.join(sorted(books))
                elif sport in ('nba', 'nfl', 'ncaaf'):
                    need.append((g, path, e.get('id')))
            games[g['id']] = g
    # no book or market price yet (games a few days out): ESPN's matchup predictor (BPI / FPI), said in src
    for g, path, eid in need:
        r = get(f'https://site.api.espn.com/apis/site/v2/sports/{path}/summary?event={eid}', tries=2) or {}
        pr = r.get('predictor') or {}
        try:
            ph = float(pr['homeTeam']['gameProjection']) / 100
            pa = float(pr['awayTeam']['gameProjection']) / 100
        except (KeyError, TypeError, ValueError):
            continue
        if 0.01 < ph < 0.99 and abs(ph + pa - 1) < 0.02:
            g['prob'] = {'home': round(ph / (ph + pa), 3), 'away': round(pa / (ph + pa), 3)}
            g['src'] = 'ESPN · predictor (no betting line yet)'
            g['books'] = {'ESPN predictor': {'prob': [g['prob']['home'], g['prob']['away']]}}
    # a league whose fetch failed keeps its previous games
    for og in old:
        if og.get('comp') in failed and og['id'] not in games:
            games[og['id']] = og
    lst = sorted(games.values(), key=lambda g: (g['start'], g['id']))
    if len(lst) < 20:
        print(f'only {len(lst)} games; not writing', file=sys.stderr)
        sys.exit(1)
    upd = now.strftime('%Y-%m-%dT%H:%M:%SZ')
    Path(out).write_text(json.dumps({'updated': upd, 'source': 'ESPN + sportsbooks + Polymarket (tools/feed_build.py)', 'games': lst},
                                    separators=(',', ':'), ensure_ascii=False))
    up = [g for g in lst if g['status'] == 'scheduled']
    print(f"wrote {out}: {len(lst)} games ({len(up)} upcoming, {sum(1 for g in up if g.get('prob'))} priced, "
          f"{sum(1 for g in up if g.get('total'))} with a total, {sum(1 for g in up if 'Polymarket' in (g.get('books') or {}))} with Polymarket); "
          f"failed: {', '.join(failed) or 'none'}")


if __name__ == '__main__':
    main()
