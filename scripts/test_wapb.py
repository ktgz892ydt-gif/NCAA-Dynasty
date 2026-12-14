"""Independently check the playoff bubble benchmark, national field and game totals."""
import math
import unittest

from calculations.national import calculate
from season_io import ROOT, read


class WapbTests(unittest.TestCase):
    def test_both_seasons(self):
        for year in ('2026', '2027'):
            with self.subTest(year=year):
                folder = ROOT / 'data/seasons' / year
                data = read(folder / 'season.json')
                if year == '2026':
                    source = read(folder / 'inputs/srs-reference.json')
                else:
                    source = calculate(data['scoreboard'], data['metadata'],
                                       read(ROOT / 'config/methods/v1.json'))[2]
                self.check_field(data, source['ratings'])

    def check_field(self, data, ratings):
        field = {r['t']: r for r in data['ratings'] if not r['syn']}
        self.assertEqual(len(field), 138)
        for row in data['ratings']:
            if row['syn']:
                self.assertIsNone(row['wapb'])
                self.assertIsNone(row['wapbRank'])
        benchmark = sum(sorted((ratings[t] for t in field), reverse=True)[9:14]) / 5
        self.assertAlmostEqual(benchmark, data['wapbMethod']['benchmark_srs'], places=10)
        beta = data['sorMethod']['logistic_slope']
        home = data['params']['estimated_home_field_advantage']
        scores = {}
        for t, row in field.items():
            expected = 0
            for game in data['scoreboard']:
                if t not in (game['h'], game['a']):
                    continue
                at_home = t == game['h']
                opponent = game['a'] if at_home else game['h']
                adjustment = 0 if game['n'] else home if at_home else -home
                expected += 1 / (1 + math.exp(beta * (ratings[opponent] - benchmark - adjustment)))
            scores[t] = row['w'] - expected
            self.assertAlmostEqual(row['wapb'], scores[t], places=10)
        for t, row in field.items():
            self.assertEqual(row['wapbRank'], 1 + sum(v > scores[t] for v in scores.values()))
        self.assertEqual([r['t'] for r in data['nationalLeaders']['wapb']],
                         sorted(scores, key=scores.get, reverse=True)[:10])
        for short, games in data['schedules'].items():
            row = field[data['canon'][short]]
            cell = data['values'][short]['wapb']
            self.assertEqual(cell, {'v': row['wapb'], 'rank': row['wapbRank'], 'of': len(field)})
            self.assertEqual([g['wk'] for g in games], sorted(g['wk'] for g in games))
            total = 0
            for g in games:
                edge = {'H': home, 'A': -home, 'N': 0}[g['site']]
                p = 1 / (1 + math.exp(beta * (ratings[g['opp']] - benchmark - edge)))
                self.assertAlmostEqual(g['bubbleWinProb'], p, places=10)
                self.assertAlmostEqual(g['wapb'], int(g['w']) - p, places=10)
                total += g['wapb']
                self.assertAlmostEqual(total, g['wapbTotal'], places=12)
            self.assertAlmostEqual(total, cell['v'], places=12)
