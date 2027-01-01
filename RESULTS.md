# Original change detector on machine faults

**[See the new neural comparison](NEURAL.md)** · [Run the scanner](https://inshal-rabbani.github.io/DriftEar/neural.html#scanner)

[Explore the results](https://inshal-rabbani.github.io/DriftEar/results.html?v=498af05) · [Per-clip predictions](recordings.csv) · [All 72 comparisons](real_metrics.csv) · [Run the test again](#reproduce-the-results)

The default detector classified **4,927 of 10,868 clips correctly (45.33%)** when an event counted as a fault alarm. Always predicting “anomalous” would score 50.32%. DriftEar flags changes worth listening to. These results show that using those flags to diagnose faults is unreliable.

![Percentage of normal and anomalous recordings that raised an alarm, by machine](real_audio.png)

## How many decisions were correct?

All 10,868 test recordings from the six DCASE 2020 Task 2 development archives were scored twice. They represent 23 machine IDs and 30.9 hours of audio. Toy car clips lasted 11 seconds each. Other clips lasted 10 seconds. There were 5,469 anomalous clips and 5,399 normal clips. No files were skipped. The two rows below use the same recordings.

| Reference | Detected | Missed | False alarms | Correct rejections | Accuracy | Balanced accuracy |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| First 4 s of each test clip | 2,990 | 2,479 | 3,462 | 1,937 | 45.33% | 45.27% |
| Separate normal training clip | 4,917 | 552 | 4,618 | 781 | 52.43% | 52.19% |

With the normal reference, DriftEar caught 1,927 more anomalies and raised 1,156 more false alarms. The detector also had four extra seconds to find an event. This comparison cannot isolate the effect of changing the reference alone.

## Default detector by machine

| Group | Clips | Accuracy | Balanced acc. | Precision | Recall | False alarms | F1 | AUC |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| All clips | 10,868 | 45.33% | 45.27% | 46.34% | 54.67% | 64.12% | 0.502 | 0.466 |
| MIMII | 4,900 | 49.29% | 50.55% | 67.86% | 46.91% | 45.81% | 0.555 | 0.517 |
| ToyADMOS | 5,968 | 42.09% | 47.32% | 34.57% | 66.48% | 71.83% | 0.455 | 0.480 |
| Fan | 1,875 | 47.41% | 50.00% | 78.66% | 45.49% | 45.50% | 0.576 | 0.510 |
| Pump | 856 | 54.44% | 54.57% | 57.97% | 52.63% | 43.50% | 0.552 | 0.548 |
| Slide rail | 1,290 | 46.74% | 46.13% | 65.69% | 47.75% | 55.50% | 0.553 | 0.482 |
| Valve | 879 | 51.99% | 52.75% | 57.77% | 44.26% | 38.75% | 0.501 | 0.510 |
| Toy car | 2,459 | 43.15% | 46.14% | 40.44% | 67.71% | 75.43% | 0.506 | 0.472 |
| Toy conveyor | 3,509 | 41.35% | 47.79% | 30.23% | 65.32% | 69.74% | 0.413 | 0.481 |

The fan recordings illustrate why both rates matter. DriftEar raised an alarm on 671 of 1,475 anomalous clips and 182 of 400 normal clips. Those rates both round to 45.5%. Treating any sound change as a fault gives almost no separation here.

## Separate normal reference by machine

| Group | Clips | Accuracy | Balanced acc. | Precision | Recall | False alarms | F1 | AUC |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| All clips | 10,868 | 52.43% | 52.19% | 51.57% | 89.91% | 85.53% | 0.655 | 0.589 |
| MIMII | 4,900 | 65.73% | 51.04% | 67.84% | 93.39% | 91.31% | 0.786 | 0.606 |
| ToyADMOS | 5,968 | 41.50% | 50.75% | 36.76% | 84.60% | 83.10% | 0.512 | 0.509 |
| Fan | 1,875 | 74.67% | 50.92% | 79.00% | 92.34% | 90.50% | 0.852 | 0.526 |
| Pump | 856 | 53.50% | 50.46% | 53.51% | 96.93% | 96.00% | 0.690 | 0.631 |
| Slide rail | 1,290 | 69.38% | 50.62% | 69.26% | 100.00% | 98.75% | 0.818 | 0.744 |
| Valve | 879 | 53.24% | 50.50% | 54.80% | 81.00% | 80.00% | 0.654 | 0.515 |
| Toy car | 2,459 | 43.31% | 50.20% | 43.17% | 99.91% | 99.50% | 0.603 | 0.565 |
| Toy conveyor | 3,509 | 40.24% | 48.23% | 30.58% | 70.00% | 73.53% | 0.426 | 0.495 |

For pumps, the separate reference detected 442 of 456 anomalous recordings. It also raised an alarm on 384 of 400 normal recordings. A high detection rate alone can be misleading.

## Detector comparison with the opening reference

| Detector | Clips | Accuracy | Balanced acc. | Precision | Recall | False alarms | F1 | AUC |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| PCA + 3-NN | 10,868 | 45.33% | 45.27% | 46.34% | 54.67% | 64.12% | 0.502 | 0.466 |
| PCA only | 10,868 | 46.37% | 46.33% | 47.11% | 53.50% | 60.84% | 0.501 | 0.474 |
| 3-NN only | 10,868 | 44.84% | 44.76% | 46.06% | 56.17% | 66.64% | 0.506 | 0.460 |
| Volume only | 10,868 | 49.64% | 49.59% | 49.97% | 57.91% | 58.73% | 0.536 | 0.496 |

These are descriptive comparisons. The first row is the preset used by the app. No detector, threshold or machine type was selected to maximize accuracy on these test labels. Volume alone had the highest accuracy of the four opening-reference detectors, at 49.64%. All four fell below the majority baseline.

**Why is pooled accuracy so low?** The industrial clips contain more faults than normal recordings, while the toy clips contain more normal recordings than faults. DriftEar raised alarms more often on toy recordings. That difference helps explain why the pooled result looks worse than the balanced accuracy for either source. Read the two dataset rows alongside the overall figure.

## How the test works

1. **Source.** The [DCASE 2020 Task 2 development dataset](https://doi.org/10.5281/zenodo.3678171) combines noisy machine recordings from MIMII and ToyADMOS. The industrial machines and miniature devices were recorded with normal operation and deliberately introduced faults. These are controlled recordings with environmental noise. The labels describe entire clips. There is no annotated onset for checking event timing.
2. **Input.** Check each source ZIP against the published checksum, then read every labeled test WAV as 16 kHz mono PCM16. Decode to floating point with no loudness adjustment. The runner receives numeric file IDs and samples. Python joins predictions to file labels afterward.
3. **Opening reference.** As in the app, fit and calibrate on the first four seconds of each clip, then inspect the remaining six or seven seconds. An existing fault can be learned as the reference sound.
4. **Normal reference.** Prepend the first four seconds of the lexicographically first normal training WAV for the same machine type and ID. Reuse this reference for that ID. Score the entire test clip. Only frames beginning at or after four seconds enter the decision. No frame spanning the splice is scored. Differences in recording conditions can still trigger alarms.
5. **Decision.** Use the [unchanged engine](engine.mjs), PCA + 3-NN, normal sensitivity (97.5th calibration percentile with the app’s floors). An event needs three above-threshold frames with up to two intervening misses between crossings. At least one event makes a clip positive. The app itself reports changes, so this conversion is specific to the benchmark.
6. **Metrics.** Pool counts within each group. Precision is the proportion of alarms on anomalous clips. Recall is the proportion of anomalous clips flagged. The false alarm rate uses normal clips as its denominator. Balanced accuracy averages recall and specificity. F1 is the harmonic mean of precision and recall. For ROC AUC, rank each recording by the 95th percentile of its post-reference score divided by its threshold. The ranking score is separate from the any-event rule. The plot samples at most 350 ROC points for display. All scores enter AUC.

This is an independent clip-level test. The [official challenge](https://dcase.community/challenge2020/task-unsupervised-detection-of-anomalous-sounds) uses a separate evaluation split and per-ID ranking metrics. The opening protocol learns from each test clip. These figures cannot be used as leaderboard scores. Repeated recordings from one device are correlated, and pooling weights larger groups more heavily. The [synthetic benchmark](README.md#benchmark) measures frame overlap with generated events, so its F1 answers a different question.

## What to improve next

Train on a wider range of normal sounds per machine. Select a threshold on separate validation recordings with a fixed false alarm budget. Reserve unseen machines for the next test. To measure how accurately DriftEar locates a new sound, use real recordings with independently annotated start and end times.

## Reproduce the results

The [first run](https://github.com/Inshal-Rabbani/DriftEar/actions/runs/53122390346) scored fan, valve, ToyCar and ToyConveyor. Two downloads were rate-limited. A [second run](https://github.com/Inshal-Rabbani/DriftEar/actions/runs/53122985656) covered pump and slider with slower retries. Both used the same engine and scoring code. Engine SHA-256 is `3889a1fbf3a715e3f57b7e7b8c43a48ddc292048ec8b6146fe2071f29275fa17`.

Use Python 3.12, Node.js 24 and curl. These commands start with an offline check. The second step is optional and downloads approximately 8 GB. Keep audio archives outside the repository.

```sh
python -m unittest test_real_audio
python summarize_audio.py

python real_audio.py all --cache ../dcase-2020 --output ../clip-scores
python summarize_audio.py --scores ../clip-scores
```

To rerun one machine, replace `all` with its archive name, for example `pump`. The [manual workflow](https://github.com/Inshal-Rabbani/DriftEar/actions/workflows/real-audio.yml) also accepts a JSON array of machine types. The saved CSVs are the durable results. Temporary GitHub run artifacts may expire.

### Rebuild the charts with Python

```sh
python -m pip install -r requirements.txt
python visualize.py --check
python visualize.py
python -m http.server 8000 --bind 127.0.0.1
```

Open [the local dashboard](http://localhost:8000/results.html?v=498af05). [visualize.py](visualize.py) uses pandas, NumPy and scikit-learn to independently check all metric rows against the filenames and predictions. Matplotlib makes the overview figure. The browser reads the generated [evaluation data](evaluation.json) locally. To regenerate the prediction and summary files intentionally, use `python summarize_audio.py --scores ../clip-scores --write` before rebuilding the charts.

For an optional browser check, install Playwright with `python -m pip install playwright==1.55.0`, then run `python check_dashboard.py` with Chrome or Chromium installed. This exercises all 72 selections, checks confusion counts and accuracy, and tests three screen widths.

### Plot a WAV recording

Run `python plot_wav.py example.wav --output trace.png` with a 5–90 second WAV. SciPy converts the audio to 16 kHz mono and computes a spectrogram. Node runs the app’s default detector on those samples. The Matplotlib output aligns the waveform, spectrum and score, with detected intervals shaded in orange. The spectrum uses a linear frequency axis and a peak-relative color scale. Resampling can cause small differences from browser playback.

### Data credit

NTT Corporation and Hitachi, Ltd. created the [DCASE development dataset](https://zenodo.org/records/3678171) under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). The repository contains derived predictions and summaries, with no source audio. The data record links the original MIMII (Purohit et al., 2019), ToyADMOS (Koizumi et al., 2019) and DCASE task (Koizumi et al., 2020) papers.
