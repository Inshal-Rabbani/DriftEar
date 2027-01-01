"""Fast integrity tests for the report. No download or optional packages required."""
import io
import json
import math
import struct
import tempfile
import unittest
import wave
import zipfile

from pathlib import Path

from real_audio import ROOT, evaluate
from summarize_audio import auc, read_csv, render, summarize, validate


class AudioBenchmark(unittest.TestCase):
    def test_rank_ties(self):
        self.assertEqual(auc([(2, 0), (2, 1)]), .5)
        self.assertEqual(auc([(1, 0), (3, 0), (3, 1)]), .75)
        self.assertEqual(auc([(9, 0), (0, 1)]), 0)

    def test_audio_and_id_join(self):
        # Two anonymous test inputs have identical sound but different labels.
        # The third has a silent opening. Keep it in the CSV with an explicit status.
        with tempfile.TemporaryDirectory() as td:
            folder = Path(td)
            zpath = folder / 'fixture.zip'
            with zipfile.ZipFile(zpath, 'w') as z:
                for name in ['train/normal_id_00_00000001', 'train/normal_id_00_00000000',
                             'test/normal_id_00_00000000', 'test/anomaly_id_00_00000000',
                             'test/normal_id_00_00000002']:
                    buf = io.BytesIO()
                    with wave.open(buf, 'wb') as w:
                        w.setparams((1, 2, 16000, 0, 'NONE', ''))
                        raw = bytearray(6 * 16000 * 2)
                        if not name.endswith('2'):
                            for i in range(6 * 16000):
                                tone = 2500 if i >= 72000 else 500
                                value = int(2000 * math.sin(math.tau*tone*i/16000))
                                struct.pack_into('<h', raw, 2*i, value)
                        w.writeframes(raw)
                    z.writestr(f'fan/{name}.wav', buf.getvalue())
            evaluate(zpath, 'fan', folder)
            a, b, c = read_csv(folder / 'fan.csv')
            self.assertNotEqual(a['label'], b['label'])
            self.assertEqual(a['train_reference'], 'normal_id_00_00000000.wav')
            for field in a:
                if field.startswith(('opening_', 'normal_')):
                    self.assertEqual(a[field], b[field])
            self.assertEqual(a['opening_hybrid_events'], '1')
            self.assertEqual(c['opening_status'], 'silent')
            self.assertEqual(c['normal_status'], 'ok')

    def test_published_data(self):
        rows = read_csv(ROOT / 'recordings.csv')
        validate(rows)
        stats = list(summarize(rows))
        self.assertEqual(len(stats), 72)
        self.assertEqual(render(stats), (ROOT / 'real_metrics.csv').read_text())
        views = json.loads((ROOT / 'evaluation.json').read_text())
        self.assertEqual(len(views), len(stats))
        for r in stats:
            entry = views['/'.join(r[k] for k in ('group','reference','detector'))]
            roc = entry.pop('roc')
            self.assertEqual(r, entry)
            self.assertEqual(roc[0], [0, 0])
            self.assertEqual(roc[-1], [1, 1])
            for a, b in zip(roc, roc[1:]):
                self.assertLessEqual(a[0], b[0])
                self.assertLessEqual(a[1], b[1])


if __name__ == '__main__':
    unittest.main()
