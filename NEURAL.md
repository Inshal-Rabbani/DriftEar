# DriftEar · Learning normal machine sounds

[Interactive benchmark](https://inshal-rabbani.github.io/DriftEar/neural.html) · [Run the trained models](https://inshal-rabbani.github.io/DriftEar/neural.html#scanner) · [Predictions](neural_predictions.csv) · [All metrics](neural_metrics.csv) · [Reproduce](#reproduce-the-comparison)

The deep ensemble correctly classified **7,934 of 10,868 recordings (73.00%)**. The original opening-reference detector classified 4,927 correctly (45.33%). With the default P90 cutoff the new model flagged 576 of 5,399 normal clips, down from 3,462. It missed 2,358 of 5,469 faults, compared with 2,479 previously.

**Choosing a cutoff.** P90 cut false alarms by 83.36% and detected 121 additional faults overall. P80 detected 603 more faults than P90 and reached 73.29% accuracy, with 572 additional false alarms. The default prioritizes fewer interruptions. For toy conveyors, P90 missed 767 of 1,110 faults. Review the machine breakdown before choosing a setting.

[![Before and after accuracy, false alarm rate and recall by machine](neural_comparison.png)](https://inshal-rabbani.github.io/DriftEar/neural.html)

## Same clips, different reference data

All results use exactly the same 10,868 labeled recordings as the [original test](RESULTS.md), including every machine ID and both source datasets. The join checks machine type, device ID, filename and label. No recording is skipped. We also checked for identical feature vectors across training and test clips within each type and found none. There are 30.9 hours of test audio. The small machines are from ToyADMOS and the industrial recordings are from MIMII.

The original detector flags changes after learning the opening four seconds, or after hearing four seconds of a separate normal clip. We count a clip as anomalous if there is at least one event. The new detector scores a complete recording against many normal examples from that particular device. It needs the correct type and ID.

| Detector | Accuracy | Balanced accuracy | False alarm rate | Recall | Precision | F1 | ROC AUC |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Opening 4 s | 45.33% | 45.27% | 64.12% | 54.67% | 46.34% | 0.502 | 0.466 |
| Separate 4 s | 52.43% | 52.19% | 85.53% | 89.91% | 51.57% | 0.655 | 0.589 |
| Linear P90 | 71.15% | 71.27% | 10.45% | 52.99% | 83.71% | 0.649 | 0.807 |
| Neural P90 | 72.35% | 72.45% | 11.26% | 56.17% | 83.48% | 0.672 | 0.812 |
| **Ensemble P90** | 73.00% | 73.11% | 10.67% | 56.88% | 84.38% | 0.680 | 0.817 |

Compared with the opening reference, the accuracy change is +27.67 percentage points and the false alarm rate change is -53.45 points. The majority-class baseline is 50.32%. The first two rows reproduce the original test. The final three share the same input features and normal training split. The ensemble differs from the linear model by +1.85 accuracy points. The full improvement over the original combines more training data, different features, calibration and a new decision rule.

## What the cutoff costs

| Protocol | Detected faults | Missed faults | False alarms | Correct rejections |
| --- | ---: | ---: | ---: | ---: |
| Original opening reference | 2,990 | 2,479 | 3,462 | 1,937 |
| Original separate reference | 4,917 | 552 | 4,618 | 781 |
| Deep ensemble P80 | 3,714 | 1,755 | 1,148 | 4,251 |
| **Deep ensemble P90** | 3,111 | 2,358 | 576 | 4,823 |
| Deep ensemble P95 | 2,507 | 2,962 | 342 | 5,057 |
| Deep ensemble P99 | 980 | 4,489 | 42 | 5,357 |

| Detector | Accuracy | Balanced accuracy | False alarm rate | Recall | Precision | F1 | ROC AUC |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Ensemble P80 | 73.29% | 73.32% | 21.26% | 67.91% | 76.39% | 0.719 | 0.817 |
| Ensemble P90 | 73.00% | 73.11% | 10.67% | 56.88% | 84.38% | 0.680 | 0.817 |
| Ensemble P95 | 69.60% | 69.75% | 6.33% | 45.84% | 88.00% | 0.603 | 0.817 |
| Ensemble P99 | 58.31% | 58.57% | 0.78% | 17.92% | 95.89% | 0.302 | 0.817 |

P90 is the preset. It targeted a 10% alarm rate on separate normal calibration examples. The observed test rate was 10.67%. Lowering the cutoff to P80 detected 603 additional faults and raised 572 additional false alarms. The four rows use identical scores, so their ranking AUC is identical. No test label was used to set a cutoff.

### Which decisions changed?

The counts below match each clip across the two detectors. For normal clips, “Only original” counts false alarms removed and “Only P90” counts new false alarms. For faults, those columns count dropped and newly detected faults respectively.

| True label | Both alarmed | Only original | Only P90 | Neither alarmed |
| --- | ---: | ---: | ---: | ---: |
| Normal | 422 | 3,040 | 154 | 1,783 |
| Anomaly | 1,751 | 1,239 | 1,360 | 1,119 |

## Where performance varies

Each arrow goes from the original opening reference to the ensemble at P90. The first two rows pool the machine types listed below them.

| Machine | Clips | Accuracy | False alarm rate | Recall |
| --- | ---: | ---: | ---: | ---: |
| MIMII | 4,900 | 49.3% → 71.9% | 45.8% → 9.8% | 46.9% → 63.0% |
| ToyADMOS | 5,968 | 42.1% → 73.9% | 71.8% → 11.0% | 66.5% → 47.5% |
| Fan | 1,875 | 47.4% → 47.6% | 45.5% → 9.5% | 45.5% → 36.0% |
| Pump | 856 | 54.4% → 72.5% | 43.5% → 9.0% | 52.6% → 56.4% |
| Slide rail | 1,290 | 46.7% → 93.3% | 55.5% → 12.0% | 47.8% → 95.7% |
| Valve | 879 | 52.0% → 91.6% | 38.8% → 8.8% | 44.3% → 91.9% |
| Toy car | 2,459 | 43.1% → 80.3% | 75.4% → 8.1% | 67.7% → 65.0% |
| Toy conveyor | 3,509 | 41.4% → 69.4% | 69.7% → 12.8% | 65.3% → 30.9% |

The largest loss in recall was on toy conveyors, from 65.3% to 30.9%. The largest gain was on slide rails, from 47.8% to 95.7%. For fans, the default reduced false alarms from 182 to 38 but detected 531 faults instead of 671. At P80 it caught 737 and raised 75 false alarms. For pumps, P90 caught 257 instead of 240 and reduced false alarms from 174 to 36. Open the dashboard to compare either reference against the two component models and the ensemble.

### How to read the scores

- **Accuracy** counts correct decisions across all recordings. **Balanced accuracy** gives equal weight to performance on normal and anomalous clips.
- **Recall** measures how many labeled faults triggered an alarm. **False alarm rate** measures how many normal recordings also triggered an alarm. **Precision** measures the share of alarms that were actual faults.
- **F1** is the harmonic mean of precision and recall. **ROC AUC** measures ranking from continuous scores. The original comparison uses its saved 95th percentile score. New models use the unthresholded device-standardized score. Counts and scores are pooled per row. This independent test differs from the official DCASE evaluation procedure.
- Whole-clip labels give no timing information. The earlier synthetic frame F1 measures a different task. Results on these 23 devices do not establish performance on an unfamiliar machine, microphone or factory. Many recordings come from the same machine. No equipment safety decision should rely on this demonstration.

## Model and data split

The [data job](https://github.com/Inshal-Rabbani/DriftEar/actions/runs/53175549377) verifies six archive checksums before reading the audio. [Feature extraction](deep_features.py) uses mono PCM16 at 16 kHz and 1,024-sample periodic Hann windows with a 512-sample hop. Each toy car clip lasts 11 seconds. The others last 10 seconds.

1. Compute 1,536 summary measurements per recording. These cover narrowband spectral power, band variation, transients and envelope modulation. Store hundredth-unit fixed-point descriptors. Combine the log mean power and mean log power with weights 0.65 and 0.35 to obtain 1,024 inputs.
2. Split **20,119 official normal training recordings** within each device using the deterministic seeds in [train_deep.py](train_deep.py). Use 14,076 to fit model weights and feature scaling, 2,005 to standardize error scores and 4,038 for cutoff calibration. The split is approximately 70/10/20. Test labels enter only the evaluation and example display. The original benchmark results were already known before developing this model. A separate untouched benchmark would be needed to claim independent generalization.
3. Train 23 denoising autoencoders in scikit-learn. The hidden widths are 96, 40, 16, 40 and 96 with ReLU activations, a linear reconstruction head, Adam, batches of 64 and 65 passes. At each pass mask 15% of the inputs and add Gaussian perturbations to the remaining standardized inputs. The training target is the clean vector.
4. Combine average and top-2% reconstruction errors in each of three views. Use separate normal examples to center and scale log errors with the median and median absolute deviation. Pool 55% maximum and 45% mean across views. Neural scores use 85% of this reconstruction score and 15% three-nearest-neighbor distance in the 16-dimensional bottleneck.
5. The linear comparison uses 64 regularized principal directions per view. The [ensemble](deep_model.py) weights the neural score at 65% and the linear score at 35%. All three methods have separate cutoffs. At percentile P, select sorted calibration rank `ceil((n+1) × P / 100)` capped at n, using one-based indexing. Flag scores strictly above the cutoff.
6. Export each type as a data-only `.dear` file with a layout table and float32 arrays. Python reloads the saved parameters before scoring. The [browser implementation](neural.mjs) uses identical weights. The scanner offers the first normal and anomalous test example per device in filename order, including misclassifications. It recomputes scores from stored descriptors. Local PCM WAV files are processed on the device.

The Python and JavaScript implementations agreed on all 10,868 test descriptors at all four ensemble cutoffs. The three continuous scores matched to within 0.000001. This checks the exported models downstream of feature extraction.

The [training implementation](https://github.com/Inshal-Rabbani/DriftEar/commit/fb5fc5d) was saved before scoring these models. Four cutoffs were specified in advance. The per-ID split counts, model digests and thresholds are available in [neural_metrics.json](neural_metrics.json).

## Reproduce the comparison

Use Python 3.12, Node.js 24 and curl. No GPU or remote inference service is required.

```sh
python -m pip install -r requirements.txt
python deep_report.py
python -m unittest test_neural test_real_audio
node --test engine.test.mjs
node check_export.mjs
python deep_plot.py
```

Run a matching recording locally. This example expects a ten-second, mono PCM16 pump recording at 16 kHz from device 00.

```sh
python deep_model.py pump 00 recording.wav --level 90
python -m http.server 8000 --bind 127.0.0.1
```

Open [the local scanner](http://localhost:8000/neural.html#scanner). For the optional browser checks, install `playwright==1.55.0` and Chrome or Chromium, then run `python check_dashboard.py`.

To retrain, use a cache outside the checkout. The archives require around 8 GB. You can replace `all` with `fan`, `pump`, `slider`, `valve`, `ToyCar` or `ToyConveyor` to run one machine at a time. Zenodo may rate-limit downloads. Verified cache entries are reused.

```sh
python deep_features.py all --cache ../dcase-2020 --output ../features
python train_deep.py all --features ../features --output ../trained
python check_export.py --models ../trained --features ../features
```

The export check passes the same test descriptors through Python and JavaScript and compares all scores and the ensemble decisions. For exact replay of the published weights, copy the six `.dear` files into the output directory and run the training command with `--reuse`. Refitting may produce small numerical differences between platforms.

To intentionally replace the local models, example descriptors and reports after retraining all six types, use `python deep_report.py --features ../features --build ../trained`, followed by `python deep_plot.py`. Update the text to reflect any changes.

## Sources and credit

NTT Corporation and Hitachi, Ltd. created the [DCASE 2020 Task 2 development set](https://doi.org/10.5281/zenodo.3678171), drawing on MIMII (Purohit et al., 2019) and ToyADMOS (Koizumi et al., 2019). See the [DCASE task description](https://dcase.community/challenge2020/task-unsupervised-detection-of-anomalous-sounds). The dataset and adapted example descriptors are under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). The examples transform source recordings into non-waveform summaries. The repository does not contain the original recordings.
