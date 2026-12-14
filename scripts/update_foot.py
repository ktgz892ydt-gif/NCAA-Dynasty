"""FOOT rating and resume quadrants.

FOOT is this site's answer to men's basketball's NET: one ordering that reads a
team's season through both of the things the site already measures separately.
NET blends a results component with adjusted efficiency, so FOOT blends the two
equivalents here - Strength of Record and SRS - and nothing else.

Two deliberate choices are worth stating.

The legs are combined as normal scores of their *ranks*, not as their raw
values. SOR's underlying quantity is a probability that saturates: its median
across the field is 1.000 in both published seasons, because almost every team
is overwhelmingly likely to match a 7-win benchmark. Averaging that against a
points-scale rating would hand the whole ordering to the rating leg while
appearing to weigh both. Ranking first, then mapping rank to a normal score,
puts the two legs on one scale that no season's distribution can distort.

The weights are 0.5 and 0.5. That is not a tuned figure and is not presented as
one; it is the only split that asserts nothing. The NCAA has never published
NET's internal weights, so there is no external figure to copy, and inventing
one here would be the sort of unsupported number the rest of this repository
goes out of its way to avoid.

Quadrants then sort every game by who the opponent was and where it was played,
using the opponent's FOOT rank. This is circular in exactly the way the NCAA's
own scheme is circular - quadrants are keyed on a rating that itself contains a
results term - but it is a single pass, not an iteration, so the result is well
defined. Both seasons' quadrant records reconcile to the published win-loss
record exactly, which is the check that the assignment is right.

Games against the synthetic FCS buckets get their own bucket rather than being
dropped. The buckets carry no FOOT rank, and their displayed 0-12 records are a
legacy presentation convention rather than twelve played games, so they cannot
be ranked honestly. Hiding those games instead would be worse: 2026 has 122 of
them against 2027's 28, so a silent exclusion would leave 2026's quadrant
records failing to sum to twelve for most of the field.
"""
import math
import statistics

# Men's basketball NET quadrant boundaries, as opponent-rank cut points on a
# 353-team Division I field: where Quad 1, Quad 2 and Quad 3 end, by site.
NET_CUTS = {'H': (30, 75, 160), 'N': (50, 100, 200), 'A': (75, 135, 240)}
# Quadrant 1A: the top slice of Quad 1, on the same 353-team field. Unlike the
# four quadrants this is a media and bracketology convention rather than an
# official NCAA definition, which is why it is kept as an annotation on Quad 1
# and never as a tier of its own.
NET_1A = {'H': 15, 'N': 25, 'A': 40}
NET_FIELD = 353
BUCKETS = ('Q1', 'Q2', 'Q3', 'Q4', 'NF')
FOOT_KEYS = ('foot', 'q1', 'q1a', 'q2', 'q3', 'q4', 'qnf')
WEIGHTS = {'sor': 0.5, 'srs': 0.5}


def cut_points(field):
    """Scale the NET boundaries to this field, holding the fractions fixed.

    Fractions rather than absolute ranks are what keeps two seasons comparable
    when the size of the rated field changes.
    """
    return {site: tuple(max(1, round(c * field / NET_FIELD)) for c in cuts)
            for site, cuts in NET_CUTS.items()}


def elite_cut_points(field):
    """Quad 1A boundaries, scaled the same way as the quadrants themselves."""
    return {site: max(1, round(c * field / NET_FIELD)) for site, c in NET_1A.items()}


def is_elite(opponent_rank, site, elite):
    """Whether a Quad 1 game is in its top slice. Never its own tier."""
    return opponent_rank is not None and opponent_rank <= elite[site]


def normal_score(rank, field):
    """Van der Waerden score for a rank: #1 scores highest, symmetric about 0."""
    if not 1 <= rank <= field:
        raise ValueError('Rank outside the field.')
    return statistics.NormalDist().inv_cdf((field - rank + 0.5) / field)


def bucket(opponent_rank, site, cuts):
    """Which quadrant a game falls in. No opponent rank means non-FBS."""
    if opponent_rank is None:
        return 'NF'
    if site not in cuts:
        raise ValueError('Unknown site: ' + str(site))
    first, second, third = cuts[site]
    if opponent_rank <= first:
        return 'Q1'
    if opponent_rank <= second:
        return 'Q2'
    if opponent_rank <= third:
        return 'Q3'
    return 'Q4'


def competition_ranks(scores, eligible):
    """Ties share a place. Comparison is rounded, so noise cannot split a tie."""
    keys = {t: round(scores[t], 12) for t in eligible}
    return {t: 1 + sum(keys[o] > keys[t] for o in eligible) for t in eligible}


def update_foot(data, source):
    eligible = sorted(r['t'] for r in data['ratings'] if not r['syn'])
    field = len(eligible)
    if field < 25:
        raise ValueError('FOOT needs a ranked FBS field.')
    if str(data['season']) != str(source['season']):
        raise ValueError('SRS input season does not match the site.')

    sor_rank = {r['t']: r.get('sor') for r in data['ratings'] if not r['syn']}
    if any(v is None for v in sor_rank.values()):
        raise ValueError('FOOT requires a Strength of Record rank for every ranked team.')
    missing = [t for t in eligible if t not in source['ratings']]
    if missing:
        raise ValueError('Full-precision SRS is missing for: ' + ', '.join(missing))

    srs_rank = competition_ranks({t: source['ratings'][t] for t in eligible}, eligible)
    score = {t: math.fsum((WEIGHTS['sor'] * normal_score(sor_rank[t], field),
                           WEIGHTS['srs'] * normal_score(srs_rank[t], field)))
             for t in eligible}
    rank = competition_ranks(score, eligible)
    cuts = cut_points(field)
    elite = elite_cut_points(field)
    if any(elite[site] >= cuts[site][0] for site in elite):
        raise ValueError('Quad 1A must sit strictly inside Quad 1.')

    records = {t: {b: [0, 0] for b in BUCKETS} for t in eligible}
    # Quad 1A is counted alongside, never inside, so the tiers still reconcile.
    elite_records = {t: [0, 0] for t in eligible}
    for game in data['scoreboard']:
        if game['as'] == game['hs']:
            raise ValueError('Tied games need an explicit quadrant policy.')
        home_site = 'N' if game['n'] else 'H'
        away_site = 'N' if game['n'] else 'A'
        home_won = game['hs'] > game['as']
        for team, opponent, site, won in ((game['h'], game['a'], home_site, home_won),
                                          (game['a'], game['h'], away_site, not home_won)):
            if team not in records:
                continue
            opponent_rank = rank.get(opponent)
            records[team][bucket(opponent_rank, site, cuts)][0 if won else 1] += 1
            if is_elite(opponent_rank, site, elite):
                elite_records[team][0 if won else 1] += 1

    # The identity the whole scheme stands on: every game lands in exactly one
    # bucket, so the buckets have to add back up to the published record.
    for row in data['ratings']:
        if row['t'] not in records:
            continue
        counted = records[row['t']]
        wins = sum(counted[b][0] for b in BUCKETS)
        losses = sum(counted[b][1] for b in BUCKETS)
        if (wins, losses) != (row['w'], row['l']):
            raise ValueError(f"Quadrant records do not reconcile for {row['t']}: "
                             f"{wins}-{losses} against a published {row['w']}-{row['l']}.")

    def shown(team):
        return {b: f"{records[team][b][0]}-{records[team][b][1]}" for b in BUCKETS}

    def elite_shown(team):
        return f'{elite_records[team][0]}-{elite_records[team][1]}'

    for row in data['ratings']:
        team = row['t']
        row['foot'] = score.get(team)
        row['footrank'] = rank.get(team)
        row['quads'] = shown(team) if team in records else None
        row['q1a'] = elite_shown(team) if team in records else None

    for short in data['teams']:
        full = data['canon'][short]
        cells = data['values'][short]
        if full not in records:
            continue
        cells['foot'] = {'v': rank[full], 'rank': rank[full], 'of': field}
        for key, b in (('q1', 'Q1'), ('q2', 'Q2'), ('q3', 'Q3'), ('q4', 'Q4'), ('qnf', 'NF')):
            cells[key] = {'v': shown(full)[b], 'rank': None, 'of': None}
        cells['q1a'] = {'v': elite_shown(full), 'rank': None, 'of': None}

    # Per-game annotation for the schedule tab, cross-checked against the
    # scoreboard-derived records so the two can never drift apart.
    for short, games in data['schedules'].items():
        full = data['canon'][short]
        tally = {b: [0, 0] for b in BUCKETS}
        elite_tally = [0, 0]
        for game in games:
            opponent_rank = rank.get(game['opp'])
            game['oppFoot'] = opponent_rank
            game['quad'] = bucket(opponent_rank, game['site'], cuts)
            game['q1a'] = is_elite(opponent_rank, game['site'], elite)
            tally[game['quad']][0 if game['w'] else 1] += 1
            if game['q1a']:
                elite_tally[0 if game['w'] else 1] += 1
        if full in records and tally != records[full]:
            raise ValueError('Schedule quadrants disagree with the scoreboard: ' + short)
        if full in records and elite_tally != elite_records[full]:
            raise ValueError('Schedule Quad 1A disagrees with the scoreboard: ' + short)

    ordered = sorted(eligible, key=lambda t: (rank[t], t))
    data['nationalLeaders']['foot'] = [{'t': t, 'v': rank[t]} for t in ordered[:10]]

    data['footMethod'] = {
        'method': 'Equal-weight composite of Strength of Record and SRS, combined as '
                  'normal scores of each leg\'s rank',
        'legs': {'sor': 'Estimated Strength of Record rank', 'srs': 'Full-precision SRS rank'},
        'weights': dict(WEIGHTS),
        'transform': 'Van der Waerden normal score of rank: inverse normal of '
                     '(field - rank + 0.5) / field',
        'rank_transform_reason': 'SOR is a probability whose median across the field is 1.000; '
                                 'blending it on its own scale would let SRS decide the order '
                                 'while appearing to weigh both legs.',
        'weight_basis': 'Equal weights assert nothing. NET\'s own weights are unpublished, so '
                        'there is no external figure to copy and none is invented here.',
        'ranked_teams': field,
        'ties': 'Competition ranks; scores compared rounded to 12 decimals.',
        'source': source.get('source_path', 'full-precision SRS and DATA.scoreboard'),
    }
    data['quadMethod'] = {
        'method': 'Every game sorted by the opponent\'s FOOT rank and the site of the game',
        'basis': 'Opponent FOOT rank',
        'field': field,
        'cut_points': {site: {'q1_max': c[0], 'q2_max': c[1], 'q3_max': c[2]}
                       for site, c in cuts.items()},
        'cut_point_source': f'Men\'s basketball NET boundaries {NET_CUTS} on a '
                            f'{NET_FIELD}-team field, scaled proportionally to {field}.',
        'elite_cut_points': {site: {'q1a_max': c} for site, c in elite.items()},
        'elite_definition': 'Quad 1A is the top slice of Quad 1, not a fifth tier: it is '
                            'reported alongside the quadrants and is never added into them, '
                            'so the record still reconciles.',
        'elite_source': f'Quad 1A boundaries {NET_1A} on a {NET_FIELD}-team field, scaled to '
                        f'{field}. Unlike the four quadrants, the 1A split is a media and '
                        f'bracketology convention rather than an official NCAA definition; '
                        f'the NCAA defines only Quadrants 1 to 4.',
        'non_fbs': 'Games against the synthetic FCS buckets are reported in their own bucket. '
                   'The buckets carry no FOOT rank, and their 0-12 displayed records are a '
                   'legacy convention rather than played games.',
        'identity': 'Q1 + Q2 + Q3 + Q4 + non-FBS wins and losses equal the published record '
                    'for every ranked team.',
        'circularity': 'Quadrants are keyed on a rating that contains a results term, as the '
                       'NCAA\'s own scheme is. The assignment is a single pass, not an '
                       'iteration, so it is well defined.',
        'schedule_length': 'A twelve-game season gives far fewer high-quadrant chances than '
                           'basketball\'s thirty-one; Quad 1 opportunities are reported '
                           'alongside the records so an empty row reads as no chances rather '
                           'than no data.',
    }
    return data


def main():
    from build_season import main as build_main
    build_main()


if __name__ == '__main__':
    main()
