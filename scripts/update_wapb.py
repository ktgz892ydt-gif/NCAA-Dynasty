"""Wins Above Playoff Bubble, using the season's fitted SRS win model."""
import math

from update_foot import competition_ranks
from update_sor import logistic


def update_wapb(data, source):
    fit = data.get('sorMethod', {})
    if not source or fit.get('logistic_slope') is None:
        data['wapbMethod'] = {'unavailable': 'Requires a valid season win probability fit.'}
        return

    ratings = source['ratings']
    field = [row['t'] for row in data['ratings'] if not row['syn']]
    bubble = sorted(field, key=lambda t: (-ratings[t], t))[9:14]
    if len(bubble) != 5:
        raise ValueError('WAPB requires FBS teams ranked 10 through 14 by SRS.')
    benchmark = math.fsum(ratings[t] for t in bubble) / len(bubble)
    slope, home = fit['logistic_slope'], fit['home_field_points']
    games = {team: {} for team in field}
    for g in data['scoreboard']:
        for side, other, sign in [('h', 'a', 1), ('a', 'h', -1)]:
            team, opp = g[side], g[other]
            if team not in games:
                continue
            site = 'N' if g['n'] else side.upper()
            edge = 0 if g['n'] else sign * home
            chance = logistic(slope * (benchmark - ratings[opp] + edge))
            won = g[side + 's'] > g[other + 's']
            games[team][g['wk']] = (opp, site, won, chance)

    # Each FBS team plays at most once per week. Repeated opponents count every time.
    scores = {t: math.fsum(won - chance for _, _, won, chance in schedule.values())
              for t, schedule in games.items()}
    ranks = competition_ranks(scores, field)
    for row in data['ratings']:
        team = row['t']
        row['wapb'] = scores.get(team)
        row['wapbRank'] = ranks.get(team)

    for short in data['teams']:
        team = data['canon'][short]
        if team not in scores:
            continue
        schedule = data['schedules'][short]
        schedule.sort(key=lambda g: g['wk'])
        if [g['wk'] for g in schedule] != sorted(games[team]):
            raise ValueError('WAPB schedule weeks disagree with the scoreboard for ' + team)
        changes = []
        for game in schedule:
            opp, site, won, chance = games[team][game['wk']]
            if (game['opp'], game['site'], game['w']) != (opp, site, won):
                raise ValueError('WAPB schedule disagrees with the scoreboard for ' + team)
            changes.append(won - chance)
            game.update(bubbleWinProb=chance, wapb=changes[-1], wapbTotal=math.fsum(changes))
        data['values'][short]['wapb'] = {'v': scores[team], 'rank': ranks[team], 'of': len(field)}

    leaders = sorted(field, key=lambda t: (ranks[t], t))[:10]
    data['nationalLeaders']['wapb'] = [{'t': t, 'v': scores[t]} for t in leaders]
    data['wapbMethod'] = {
        'method': 'Actual wins above expected wins against the same opponents at the same sites',
        'benchmark': 'Mean full-precision SRS of FBS teams ranked 10 through 14',
        'benchmark_teams': bubble, 'benchmark_srs': benchmark, 'ranked_teams': len(field),
        'logistic_slope': slope, 'home_field_points': home,
    }
