"""Checks on the FOOT rating and the resume quadrants.

The load-bearing test is test_quadrant_records_reconcile: every game lands in
exactly one bucket, so the buckets have to add back up to the published record.
Almost any assignment bug - a dropped non-FBS game, a site read from the wrong
side, an off-by-one at a cut point - breaks that sum.
"""
import copy
import json
import math
import statistics
import unittest
from season_io import ROOT
from update_foot import (BUCKETS, FOOT_KEYS, NET_1A, NET_CUTS, NET_FIELD, WEIGHTS,
                         bucket, competition_ranks, cut_points, elite_cut_points,
                         is_elite, normal_score, update_foot)

SEASONS = ('2026', '2027')


def load(season):
    return json.loads((ROOT / 'data/seasons' / season / 'season.json').read_text())


class FootTests(unittest.TestCase):
    def setUp(self):
        self.seasons = {s: load(s) for s in SEASONS}

    def ranked(self, data):
        return [r for r in data['ratings'] if not r['syn']]

    # ---------- the identity everything else rests on ----------

    def test_quadrant_records_reconcile_to_the_published_record(self):
        for season, data in self.seasons.items():
            for row in self.ranked(data):
                wins = sum(int(row['quads'][b].split('-')[0]) for b in BUCKETS)
                losses = sum(int(row['quads'][b].split('-')[1]) for b in BUCKETS)
                self.assertEqual((wins, losses), (row['w'], row['l']),
                                 f'{season} {row["t"]}')

    def test_every_played_game_is_counted_exactly_once(self):
        for season, data in self.seasons.items():
            synthetic = {r['t'] for r in data['ratings'] if r['syn']}
            played = sum(len([t for t in (g['a'], g['h']) if t not in synthetic])
                         for g in data['scoreboard'])
            counted = sum(sum(int(n) for b in BUCKETS for n in row['quads'][b].split('-'))
                          for row in self.ranked(data))
            self.assertEqual(counted, played, season)

    # ---------- the rating ----------

    def test_ranks_are_competition_ranks_over_the_whole_field(self):
        for season, data in self.seasons.items():
            rows = self.ranked(data)
            ranks = sorted(r['footrank'] for r in rows)
            self.assertEqual(ranks[0], 1, season)
            self.assertEqual(len(ranks), len(rows), season)
            for i, rank in enumerate(ranks):
                # A competition rank is one plus the number of teams strictly above.
                self.assertLessEqual(rank, i + 1, season)
                self.assertGreaterEqual(rank, 1, season)
            by_score = sorted(rows, key=lambda r: -r['foot'])
            self.assertEqual([r['footrank'] for r in by_score],
                             sorted(r['footrank'] for r in rows), season)

    def test_synthetic_buckets_are_rated_by_nothing_and_counted_separately(self):
        for season, data in self.seasons.items():
            synthetic = {r['t'] for r in data['ratings'] if r['syn']}
            for row in data['ratings']:
                if row['t'] in synthetic:
                    self.assertIsNone(row['footrank'], season)
                    self.assertIsNone(row['quads'], season)
            against = sum(1 for g in data['scoreboard']
                          if g['a'] in synthetic or g['h'] in synthetic)
            reported = sum(sum(int(n) for n in row['quads']['NF'].split('-'))
                           for row in self.ranked(data))
            self.assertEqual(reported, against, season)

    def test_both_legs_change_the_order(self):
        """Guards the wiring: a leg that is silently ignored would show up here.

        The SRS leg has to be compared at full precision. DATA.ratings carries
        SRS rounded to two decimals, which ties teams that the solve separates,
        so a comparison against that column differs from FOOT even when FOOT is
        nothing but SRS - and a dropped SOR leg would pass unnoticed. AdjEM is
        the full-precision margin, and test_efficiency pins it to SRS.
        """
        self.assertEqual(dict(WEIGHTS), {'sor': 0.5, 'srs': 0.5})
        for season, data in self.seasons.items():
            rows = self.ranked(data)
            field = len(rows)
            sor_rank = {r['t']: r['sor'] for r in rows}
            srs_rank = competition_ranks({r['t']: r['adjem'] for r in rows},
                                         [r['t'] for r in rows])
            foot = {r['t']: r['footrank'] for r in rows}
            only_sor = competition_ranks(
                {t: normal_score(sor_rank[t], field) for t in foot}, list(foot))
            only_srs = competition_ranks(
                {t: normal_score(srs_rank[t], field) for t in foot}, list(foot))
            self.assertNotEqual(foot, only_sor, f'{season}: SRS leg is doing nothing')
            self.assertNotEqual(foot, only_srs, f'{season}: SOR leg is doing nothing')
            moved = sum(1 for t in foot if foot[t] != only_srs[t])
            self.assertGreater(moved, field // 4, f'{season}: SOR leg barely registers')

    def test_normal_score_is_monotone_and_centred(self):
        field = 138
        scores = [normal_score(r, field) for r in range(1, field + 1)]
        self.assertEqual(scores, sorted(scores, reverse=True))
        self.assertAlmostEqual(math.fsum(scores), 0.0, places=9)
        self.assertAlmostEqual(scores[0], -scores[-1], places=12)
        for bad in (0, field + 1, -1):
            with self.assertRaises(ValueError):
                normal_score(bad, field)

    def test_rank_transform_is_what_keeps_the_legs_comparable(self):
        """SOR's own probability saturates; the test records why ranks are used."""
        for season, data in self.seasons.items():
            probabilities = [t['match_probability'] for t in data['sorMethod']['teams'].values()]
            self.assertGreater(statistics.median(probabilities), 0.99, season)

    # ---------- the quadrant boundaries ----------

    def test_cut_points_scale_the_published_net_boundaries(self):
        """Pinned to the NCAA's published figures, not to this module's copy of them.

        Asserting cut_points(NET_FIELD) == NET_CUTS would only prove the scaler
        is an identity at full size; it would say nothing about whether the
        constants are right, and rounding hides small edits besides.
        """
        self.assertEqual(NET_FIELD, 353)
        self.assertEqual(NET_CUTS, {'H': (30, 75, 160),
                                    'N': (50, 100, 200),
                                    'A': (75, 135, 240)})
        self.assertEqual(cut_points(138), {'H': (12, 29, 63),
                                           'N': (20, 39, 78),
                                           'A': (29, 53, 94)})
        self.assertEqual(cut_points(353), NET_CUTS)

    def test_cut_points_are_the_boundaries_actually_applied(self):
        cuts = cut_points(138)
        for site, (first, second, third) in cuts.items():
            self.assertEqual(bucket(first, site, cuts), 'Q1')
            self.assertEqual(bucket(first + 1, site, cuts), 'Q2')
            self.assertEqual(bucket(second, site, cuts), 'Q2')
            self.assertEqual(bucket(second + 1, site, cuts), 'Q3')
            self.assertEqual(bucket(third, site, cuts), 'Q3')
            self.assertEqual(bucket(third + 1, site, cuts), 'Q4')
        self.assertEqual(bucket(None, 'H', cuts), 'NF')
        with self.assertRaises(ValueError):
            bucket(1, 'X', cuts)

    def test_an_away_game_is_never_a_harder_bucket_than_the_same_home_game(self):
        cuts = cut_points(138)
        order = {'Q1': 1, 'Q2': 2, 'Q3': 3, 'Q4': 4}
        for rank in range(1, 139):
            self.assertLessEqual(order[bucket(rank, 'A', cuts)], order[bucket(rank, 'H', cuts)])
            self.assertLessEqual(order[bucket(rank, 'N', cuts)], order[bucket(rank, 'H', cuts)])

    # ---------- what the site is handed ----------

    def test_schedule_quadrants_agree_with_the_published_records(self):
        for season, data in self.seasons.items():
            for short, games in data['schedules'].items():
                tally = {b: [0, 0] for b in BUCKETS}
                for game in games:
                    self.assertIn(game['quad'], BUCKETS, season)
                    tally[game['quad']][0 if game['w'] else 1] += 1
                cells = data['values'][short]
                for key, b in (('q1', 'Q1'), ('q2', 'Q2'), ('q3', 'Q3'),
                               ('q4', 'Q4'), ('qnf', 'NF')):
                    self.assertEqual(cells[key]['v'], f'{tally[b][0]}-{tally[b][1]}',
                                     f'{season} {short} {key}')

    def test_each_schedule_game_carries_its_opponent_rank(self):
        for season, data in self.seasons.items():
            ranks = {r['t']: r['footrank'] for r in data['ratings']}
            for short, games in data['schedules'].items():
                for game in games:
                    self.assertEqual(game['oppFoot'], ranks[game['opp']], season)
                    self.assertEqual(game['quad'],
                                     'NF' if game['oppFoot'] is None else game['quad'])

    # ---------- Quad 1A ----------

    def test_quad_one_a_boundaries_are_pinned_and_sit_inside_quad_one(self):
        """1A is a media convention, so its numbers are pinned here explicitly."""
        self.assertEqual(NET_1A, {'H': 15, 'N': 25, 'A': 40})
        self.assertEqual(elite_cut_points(138), {'H': 6, 'N': 10, 'A': 16})
        self.assertEqual(elite_cut_points(NET_FIELD), NET_1A)
        quads, elite = cut_points(138), elite_cut_points(138)
        for site in elite:
            # Strictly inside: a 1A game is always also a Quad 1 game.
            self.assertLess(elite[site], quads[site][0], site)

    def test_quad_one_a_never_exceeds_quad_one(self):
        for season, data in self.seasons.items():
            for row in self.ranked(data):
                elite = [int(n) for n in row['q1a'].split('-')]
                first = [int(n) for n in row['quads']['Q1'].split('-')]
                self.assertLessEqual(elite[0], first[0], f'{season} {row["t"]} wins')
                self.assertLessEqual(elite[1], first[1], f'{season} {row["t"]} losses')

    def test_quad_one_a_is_not_a_tier_and_is_left_out_of_the_identity(self):
        """Counting 1A as a tier would double every elite game. It must not be one."""
        self.assertNotIn('Q1A', BUCKETS)
        for season, data in self.seasons.items():
            for row in self.ranked(data):
                counted = sum(int(n) for b in BUCKETS for n in row['quads'][b].split('-'))
                self.assertEqual(counted, row['g'], f'{season} {row["t"]}')

    def test_quad_one_a_games_are_marked_on_the_schedule(self):
        for season, data in self.seasons.items():
            for short, games in data['schedules'].items():
                tally = [0, 0]
                for game in games:
                    self.assertIsInstance(game['q1a'], bool, season)
                    if game['q1a']:
                        # Every 1A game is a Quad 1 game; the reverse need not hold.
                        self.assertEqual(game['quad'], 'Q1', f'{season} {short} wk{game["wk"]}')
                        tally[0 if game['w'] else 1] += 1
                self.assertEqual(data['values'][short]['q1a']['v'],
                                 f'{tally[0]}-{tally[1]}', f'{season} {short}')

    def test_is_elite_reads_the_boundary_inclusively(self):
        elite = elite_cut_points(138)
        for site, cut in elite.items():
            self.assertTrue(is_elite(cut, site, elite), site)
            self.assertFalse(is_elite(cut + 1, site, elite), site)
        self.assertFalse(is_elite(None, 'H', elite))

    def test_every_declared_metric_is_filled_for_every_dynasty_team(self):
        for season, data in self.seasons.items():
            declared = {m['key'] for m in data['statMeta']}
            for key in FOOT_KEYS:
                self.assertIn(key, declared, f'{season} {key}')
                for short in data['teams']:
                    self.assertIsNotNone(data['values'][short][key]['v'],
                                         f'{season} {short} {key}')

    def test_the_resume_group_stays_contiguous(self):
        for season, data in self.seasons.items():
            groups = [m['group'] for m in data['statMeta']]
            resume = [i for i, g in enumerate(groups) if g == 'Résumé']
            self.assertTrue(resume, season)
            self.assertEqual(resume, list(range(resume[0], resume[-1] + 1)), season)

    # ---------- reproducibility ----------

    def test_normal_scores_are_pinned_across_python_versions(self):
        """The one real cross-version risk, and the reason this test exists.

        FOOT's own arithmetic cannot drift the way the efficiency solve could:
        its only float sum has two terms, so there is nothing for a compensated
        sum to compensate, and swapping CPython 3.12's sum() in changes nothing.
        What it does lean on is statistics.NormalDist().inv_cdf. If a future
        CPython changes that approximation, every rank boundary moves at once
        and nothing else in the suite would notice. These are the values this
        site's published seasons were built with.
        """
        expected = {1: 2.6853044354631836, 2: 2.2948952092430948,
                    69: 0.009082111356683936, 70: -0.009082111356683936,
                    138: -2.685304435463185}
        for rank, value in expected.items():
            # Ten places catches any real change to the approximation while
            # staying far outside last-bit differences between builds. The
            # margin that actually protects the ranks is asserted below.
            self.assertAlmostEqual(normal_score(rank, 138), value, places=10,
                                   msg=f'rank {rank}')

    def test_published_ratings_reproduce_from_the_published_inputs(self):
        """The real reproducibility guard: recompute and compare to what shipped."""
        source = json.loads(
            (ROOT / 'data/seasons/2026/inputs/srs-reference.json').read_text())
        published = load('2026')
        rebuilt = update_foot(copy.deepcopy(published), source)
        for was, now in zip(published['ratings'], rebuilt['ratings']):
            self.assertEqual(was['t'], now['t'])
            # The published artefacts are the rank and the records, and both are
            # integers and strings: they must come back identically.
            self.assertEqual(was['footrank'], now['footrank'], was['t'])
            self.assertEqual(was['quads'], now['quads'], was['t'])
            if was['foot'] is not None:
                # The score itself must not be pinned bit-for-bit. It is built
                # from inv_cdf, whose last bits may differ between CPython
                # builds, and asserting equality here failed CI on 3.12 while
                # every rank and every quadrant record was unchanged.
                self.assertAlmostEqual(was['foot'], now['foot'], places=10,
                                       msg=was['t'])

    def test_rebuilding_is_stable(self):
        source = json.loads((ROOT / 'data/seasons/2026/inputs/srs-reference.json').read_text())
        data = load('2026')
        once = update_foot(copy.deepcopy(data), source)
        twice = update_foot(copy.deepcopy(once), source)
        self.assertEqual([r.get('foot') for r in twice['ratings']],
                         [r.get('foot') for r in once['ratings']])

    def test_rank_boundaries_sit_far_above_float_noise(self):
        """Why the ranks survive a different CPython or a different BLAS.

        FOOT scores land on a lattice of (SOR rank, SRS rank) integer pairs, so
        two teams are either exactly level or separated by a wide margin. The
        drift this has to absorb is about 1e-13 for a foreign BLAS and about
        1e-15 for inv_cdf; competition_ranks also rounds at 1e-12 before
        comparing. Asserting a floor of 1e-9 leaves three orders of headroom
        over the drift and four below the margin actually observed, and would
        fire if the composite ever became fragile.
        """
        for season, data in self.seasons.items():
            scores = sorted(r['foot'] for r in self.ranked(data))
            gaps = [b - a for a, b in zip(scores, scores[1:]) if b > a]
            self.assertTrue(gaps, season)
            self.assertGreater(min(gaps), 1e-9,
                               f'{season}: adjacent FOOT scores are too close to rank safely')

    def test_competition_ranks_share_a_place_on_a_tie(self):
        ranks = competition_ranks({'a': 1.0, 'b': 1.0, 'c': 0.5}, ['a', 'b', 'c'])
        self.assertEqual(ranks, {'a': 1, 'b': 1, 'c': 3})

    def test_a_tied_game_is_refused_rather_than_guessed(self):
        source = json.loads((ROOT / 'data/seasons/2026/inputs/srs-reference.json').read_text())
        data = load('2026')
        data['scoreboard'][0] = dict(data['scoreboard'][0], hs=21, **{'as': 21})
        with self.assertRaises(ValueError):
            update_foot(data, source)


if __name__ == '__main__':
    unittest.main()
