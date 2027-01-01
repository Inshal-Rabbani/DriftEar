"""Offline checks of membership, model calibration, and the published clip comparisons."""
import csv
import json
import unittest

import numpy as np

from deep_model import ROOT, LEVELS, MODES, load_models, descriptor, scores, cutoff
from train_deep import partition
from real_audio import ARCHIVES


class TestScreening(unittest.TestCase):
    def test_split_cannot_train_on_test_files(self):
        fit = [f'train/normal_id_00_{i:08}.wav' for i in range(500)]
        test = [f'test/{label}_id_00_{i:08}.wav' for label in ('normal','anomaly') for i in range(8)]
        a = list(partition(np.array(test + fit), 'fan'))
        b = list(partition(np.array(fit), 'fan'))
        self.assertEqual(len(a), 1)
        self.assertEqual(sorted(a[0][-1].tolist()), list(range(len(test), len(test)+len(fit))))
        np.testing.assert_array_equal(a[0][-1]-len(test), b[0][-1])

    def test_order_statistic(self):
        x = np.arange(1,101).reshape(-1,1)
        self.assertEqual(cutoff(x,90)[0],91)
        self.assertEqual(cutoff(x,99)[0],100)

    def test_results_cover_the_exact_old_test_set(self):
        def rows(file):
            with (ROOT/file).open() as f:
                return list(csv.DictReader(f))
        old, new = rows('recordings.csv'), rows('neural_predictions.csv')
        key = lambda r: (r['machine'],r['machine_id'],r['filename'],r['label'])
        self.assertEqual(len(new), 10868)
        self.assertEqual(len(set(map(key, new))), 10868)
        self.assertEqual(set(map(key, old)), set(map(key, new)))
        summary = json.loads((ROOT/'neural_metrics.json').read_text())['summary']['all']
        for variant in MODES:
            last = {key(r) for r in new}
            for lev in LEVELS:
                name = f'{variant}_{lev}'
                flagged = {key(r) for r in new if int(r[name])}
                self.assertTrue(flagged <= last)
                tp = sum(k[-1]=='anomaly' for k in flagged)
                self.assertEqual(summary[name]['tp'], tp)
                self.assertEqual(summary[name]['fp'], len(flagged)-tp)
                last = flagged

    def test_real_examples(self):
        data = json.loads((ROOT/'example_features.json').read_text())
        self.assertEqual(len(data), 46)
        with (ROOT/'neural_predictions.csv').open() as f:
            results = {(r['machine'],r['filename']):r for r in csv.DictReader(f)}
        for machine in ARCHIVES:
            for mid, net in load_models(ROOT/f'{machine}.dear').items():
                self.assertTrue((np.diff(net['thresholds'],axis=0)>=0).all())
                for label in ['normal','anomaly']:
                    sample = data[f'{machine}/{mid}/{label}']
                    row = results[machine,sample['filename']]
                    p = scores(descriptor(np.array([sample['features']])), net)[0]
                    np.testing.assert_allclose(p,[float(row[k]) for k in MODES],atol=1e-6,rtol=0)


if __name__ == '__main__':
    unittest.main()
