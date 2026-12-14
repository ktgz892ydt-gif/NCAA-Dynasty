"""Checks on the FOOT rating and the resume quadrants.

The load-bearing test is test_quadrant_records_reconcile: every game lands in
exactly one bucket, so the buckets have to add back up to the published record.
Almost any assignment bug - a dropped non-FBS game, a site read from the wrong
side, an off-by-one at a cut point - breaks that sum.
"""
import copy
import json
import math
import numpy as np
from calculations.national import calculate
import unittest
from season_io import ROOT
from update_foot import (BUCKETS, FOOT_KEYS, NET_1A, NET_CUTS, NET_FIELD, WEIGHTS,
                         bucket, competition_ranks, cut_points, elite_cut_points,
                         is_elite, standardize, update_foot)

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

    def test_scores_and_ranks_use_full_precision_values(self):
        self.assertEqual(WEIGHTS, {'srs': 0.5, 'wapb': 0.5})
        for season, data in self.seasons.items():
            if season == '2026':
                source = json.loads((ROOT / 'data/seasons/2026/inputs/srs-reference.json').read_text())
            else:
                settings = json.loads((ROOT / 'config/methods/v1.json').read_text())
                source = calculate(data['scoreboard'], data['metadata'], settings)[2]
            rows = self.ranked(data)
            raw = np.array([[source['ratings'][r['t']], r['wapb']] for r in rows])
            scores = ((raw - raw.mean(axis=0)) / raw.std(axis=0)).mean(axis=1)
            for r, score in zip(rows, scores):
                self.assertAlmostEqual(r['foot'], score, places=10, msg=r['t'])
                self.assertEqual(r['footrank'], 1 + int((scores > score).sum()))
            self.assertAlmostEqual(math.fsum(r['foot'] for r in rows), 0.0, places=10)
            self.assertEqual(data['footMethod']['weights'], WEIGHTS)
            self.assertEqual([x['t'] for x in data['nationalLeaders']['foot']],
                             [rows[i]['t'] for i in np.argsort(-scores)[:10]])
            for entry in data['nationalLeaders']['foot']:
                r = next(row for row in rows if row['t'] == entry['t'])
                self.assertEqual((entry['v'], entry['rank']), (r['foot'], r['footrank']))
            for short, team in data['canon'].items():
                row = next(r for r in rows if r['t'] == team)
                self.assertEqual(data['values'][short]['foot'],
                                 {'v': row['foot'], 'rank': row['footrank'], 'of': len(rows)})

    def test_no_rank_inputs(self):
        source = json.loads((ROOT / 'data/seasons/2026/inputs/srs-reference.json').read_text())
        data = load('2026')
        for row in data['ratings']:
            row.pop('sor')
            row.pop('wapbRank')
        before = [r['foot'] for r in data['ratings']]
        update_foot(data, source)
        for old, r in zip(before, data['ratings']):
            if old is not None:
                self.assertAlmostEqual(old, r['foot'], places=10)
        self.ranked(data)[0]['wapb'] = None
        with self.assertRaisesRegex(ValueError, 'WAPB'):
            update_foot(data, source)

    def test_standardization_requires_finite_values_and_variation(self):
        for pair in [(1, 1), (1, None), (1, math.nan), (math.inf, 1)]:
            with self.assertRaises(ValueError):
                standardize(dict(zip('ab', pair)), 'WAPB')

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
                    cuts = cut_points(data['footMethod']['ranked_teams'])
                    self.assertEqual(game['quad'], bucket(game['oppFoot'], game['site'], cuts))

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

    def test_preview_ranks_and_resume_order(self):
        expected = {'2026': [42, 118, 44], '2027': [14, 99, 10]}
        for season, data in self.seasons.items():
            self.assertEqual([data['values'][t]['foot']['rank'] for t in
                              ('W. Michigan', 'E. Michigan', 'C. Michigan')], expected[season])
            resume = [m['key'] for m in data['statMeta'] if m['group'] == 'Résumé' and not m.get('hide')]
            self.assertEqual(resume[:4], ['foot', 'wapb', 'q1a', 'q1'])
            self.assertEqual(sum(m['key'] == 'wapb' for m in data['statMeta']), 1)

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
                # Allow last-bit variation across Python builds.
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
        """Check that solver rounding cannot change adjacent published ranks."""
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
