# DriftEar

[**Sound lab ↗**](https://inshal-rabbani.github.io/DriftEar/) · [**Machine scanner ↗**](https://inshal-rabbani.github.io/DriftEar/neural.html#scanner) · [Results](https://inshal-rabbani.github.io/DriftEar/neural.html) · [Synthetic test](#benchmark) · [Run locally](#run-locally)

Open a song, drop in a voice note or record a sound. Jump to changes on a waveform and compare a passage with its opening seconds. Audio stays on your device. The separate scanner checks recordings from 23 known machines.

[![DriftEar showing three detected events and the strongest frequency changes in a synthetic fan recording](preview.jpg)](https://inshal-rabbani.github.io/DriftEar/)

[![Model tests and benchmark](https://github.com/Inshal-Rabbani/DriftEar/actions/workflows/verify.yml/badge.svg)](https://github.com/Inshal-Rabbani/DriftEar/actions/workflows/verify.yml) · [How the model works](#what-the-model-learns) · [Known limits](#limitations-and-feedback)

## Songs, speech and everyday sounds

[**Explore the sound lab test ↗**](https://inshal-rabbani.github.io/DriftEar/listening.html) · [Method and limits](LISTENING.md) · [Trial timestamps](listening_trials.csv) · [Source recordings](listening_sources.csv)

The sound lab scored **78.45% balanced accuracy** on timed edits in five-second clips. It flagged 5,234 of 7,173 edit attempts within 0.30 seconds and 384 of 2,391 matching unedited windows. Another 67 recordings began too quietly to score.

| Audio | Scored / tested | Balanced accuracy | Edits detected | Control flags |
|---|---:|---:|---:|---:|
| Archival songs | 58 / 58 | 82.76% | 89.66% | 24.14% |
| Read speech | 400 / 400 | 75.50% | 60.50% | 9.50% |
| Environmental sounds | 1,933 / 2,000 | 78.94% | 75.05% | 17.18% |

The test uses a source switch, a 12 dB drop and a brief mute in real recordings. Some edits fell in silence. Excluding the 511 attempts that changed no samples and their matched controls yields 80.64%. Natural changes can also trigger flags. Use the timestamps to decide where to listen.

## Explore a recording

1. Choose **Open audio**, drag a file onto the page, or press **Record** to request microphone access. You can record for up to five minutes. Stop to analyze or cancel to discard. Use **Save original** before leaving the page to keep your recording.
2. Play the original and seek on its waveform. Orange markers point to strong changes. Peak, RMS and quiet time describe the complete 16 kHz mono analysis mix. **Track CSV** exports these levels and change markers for the entire file.
3. Choose a shorter excerpt, seek and press **Start at playhead**. The highlighted section feeds the spectrogram. Select an event to hear it or compare it with the reference. Save an excerpt as a mono WAV or choose **Clip CSV** for detailed detection scores and timestamps.

Files can run from 0.25 seconds to 15 minutes, up to 100 MiB. MP3, WAV, FLAC, M4A and other formats depend on the browser decoder. Shorter than five seconds, you get the overview and WAV export. The detailed detector needs 5–90 seconds with an audible start. Longer recordings open on a 60-second excerpt. Large compressed files may exceed available memory on phones.

In **Track CSV**, each row represents 100 ms, with a shorter final row if needed. Levels have a −120 dBFS floor. Filter `change` to 1 to see the strongest transitions. The start time is the boundary, `level_delta_db` shows the signed change in level and `contrast_db` combines level and frequency changes.

The [overview](track.mjs) compares the level and three frequency ranges before and after each 100 ms boundary, using up to 1.2 seconds on each side. It shows up to eight separated changes of at least 4 dB in the combined measure. Quiet time counts windows below −50 dBFS. A chorus or a pause can be a useful change. These markers do not diagnose faults, identify people or detect whether audio is AI-generated.

## Neural machine screening

[**Explore all six machine types ↗**](https://inshal-rabbani.github.io/DriftEar/neural.html) · [Methods and limitations](NEURAL.md) · [Clip predictions](neural_predictions.csv) · [Model code](deep_model.py)

The deep ensemble correctly classified **7,934 of 10,868 recordings (73.00%)**. The original opening-reference detector classified 4,927 correctly (45.33%). With the default P90 cutoff the new model flagged 576 of 5,399 normal clips, down from 3,462. It missed 2,358 of 5,469 faults, compared with 2,479 previously.

**Choosing a cutoff.** P90 cut false alarms by 83.36% and detected 121 additional faults overall. P80 detected 603 more faults than P90 and reached 73.29% accuracy, with 572 additional false alarms. The default prioritizes fewer interruptions. For toy conveyors, P90 missed 767 of 1,110 faults. Review the machine breakdown before choosing a setting.

[![Real audio comparison of accuracy, false alarms and recall by machine](neural_comparison.png)](https://inshal-rabbani.github.io/DriftEar/neural.html)

**Try the [scanner](https://inshal-rabbani.github.io/DriftEar/neural.html#scanner).** Choose a machine and ID, then select a normal and anomalous example. Change the cutoff to see which alarms persist. These are real test descriptors. The model computes each decision on your device. For a local recording, use mono PCM16 at 16 kHz with the matching machine ID and clip length. For unknown equipment, use the sound lab below.

## Try the sound lab in one minute

1. Open **Fan**. Pick the first event and compare **Selection** with **Reference**.
2. Choose **Isolate added sound** to hear what survives after suppressing familiar frequencies.
3. Switch to **Volume only**. Compare which intervals it flags. Try **Steady** as a negative control.
4. Open a recording with a steady beginning. Try a fan that starts rattling or a room where a new hum appears. Export the per-frame scores as CSV.

The app has no analytics or audio upload endpoint. Local files and recordings are kept in memory for this tab. Opening another recording replaces the current one. Microphone access requires HTTPS or localhost and explicit browser permission.

## What the model learns

| Step | Implementation |
| --- | --- |
| Extract | Decode at 16 kHz mono. Apply a 1,024-sample Hann window every 512 samples. A radix-2 FFT produces 48 log-power bands from roughly 31 Hz to 8 kHz. |
| Fit | Use the first 65% of reference frames to learn band means and standard deviations with a 2 dB floor. Fit up to six principal directions and save standardized reference vectors. |
| Score | Compute RMS reconstruction error outside the PCA subspace and the root mean squared distance to three nearest examples. Divide each by its calibration median with a floor of 0.15 and average the two. |
| Calibrate | Skip one overlapping frame at the fitting boundary. Use the rest of the reference to set an empirical percentile with a minimum threshold. Start detection after the reference. |
| Group | Merge crossings separated by at most two below-threshold frames. Require at least three crossings. A score of 2× means twice the threshold. |
| Inspect | Compare the selected spectrum with the closest training frame. Rank changes by absolute dB difference divided by the fitted band deviation. |
| Listen | Estimate reference power in each Fourier bin. Apply soft spectral subtraction and reconstruct via inverse FFT and overlap-add. This listening aid can introduce artifacts. |

The [worker](worker.mjs) runs the same model as the original benchmark. [Plotting](plot.mjs), [audio controls](app.mjs) and [synthetic sources](scenes.mjs) are separate so the model can be tested without a browser.

## Original change detector on real machine recordings

[**Explore the interactive dashboard ↗**](https://inshal-rabbani.github.io/DriftEar/results.html?v=498af05) · [Methods and results](RESULTS.md) · [Clip predictions](recordings.csv)

The original change detector classified **4,927 of 10,868 clips correctly (45.33%)** when an event counted as a fault alarm. Always predicting “anomalous” would score 50.32%. DriftEar flags changes worth listening to. These results show that using those flags to diagnose faults is unreliable.

[![Alarm rates by machine type on real recordings](real_audio.png)](https://inshal-rabbani.github.io/DriftEar/results.html?v=498af05)

The opening reference caught **54.7% of anomalies** and flagged **64.1% of normal recordings**. The test covers 23 machine IDs from [MIMII and ToyADMOS](https://zenodo.org/records/3678171). Each recording has a single label. The exact timing of a change cannot be evaluated here.

**Python analysis.** [Rebuild the dashboard or plot a WAV](RESULTS.md#rebuild-the-charts-with-python) with SciPy, NumPy, pandas, Matplotlib and scikit-learn. The scoring engine remains shared with the browser.

## Benchmark

**Synthetic timing test.** Can a spectral model find changes missed by a volume threshold?

| Method | Precision | Recall | Frame F1 | False positive rate |
| --- | ---: | ---: | ---: | ---: |
| PCA | 0.9855 | 0.9759 | **0.9807** | 0.0040 |
| PCA + 3-NN | 0.9800 | 0.9789 | 0.9794 | 0.0055 |
| 3-NN | 0.9756 | 0.9756 | 0.9756 | 0.0068 |
| Volume deviation | 0.7943 | 0.2368 | 0.3648 | 0.0170 |

PCA alone had the highest F1. The combined model recovered 10 more positive frames and flagged 19 more negative frames than PCA. On the steady controls it flagged 13 of 5,232 negative frames.

**Protocol.** The [evaluation](benchmark.mjs) generates 36 clips of 18 seconds each across three scenarios and seeds 101–112. The interactive examples use seed 4. Fan adds swept tones and a scrape. Belt adds impulses, a level drop and a sweep. Steady adds no labeled events. The three scenarios share a background for each seed, giving 12 background variants. The model never reads the labels.

Each clip uses a four-second reference and the 97.5th calibration percentile. A frame is positive when its center lies in a labeled interval. Count all the frames in each reported event, including bridged gaps. Pool the counts over 15,696 evaluated frames. Adjacent frames overlap, so they are correlated. A detector can split one change into several events and still score well on frame F1. [Download per-seed counts](benchmark.csv).

## Run locally

Use Node.js 22 or newer. No npm install is required.

```sh
git clone https://github.com/Inshal-Rabbani/DriftEar.git
cd DriftEar
node --test engine.test.mjs track.test.mjs
node benchmark.mjs --check
python -m http.server 8000 --bind 127.0.0.1
```

Open [localhost:8000](http://localhost:8000). Use a web server so the ES modules and worker load correctly. Run `node benchmark.mjs --write` only when intentionally regenerating the results.

## Test audio import

The [eight-second stereo MP3](level-change.mp3) contains generated noise that gets louder from 5 to 7 seconds. Start with low playback volume. The browser suite exercises this file, short and long WAVs, playback, exports and a simulated microphone.

Run `python make_fixture.py` to create a separate eight-second PCM WAV with a 500 Hz reference and a 2.5 kHz tone from 5.20 to 6.90 seconds. Open the file in DriftEar with the default settings and export the CSV. The browser test identified one event spanning 5.15 to 6.94 seconds. The largest change at the peak was in the 2,500–2,688 Hz band. The display includes the full analysis windows, while CSV rows give frame centers. Small differences are possible across audio resamplers.

## Reading the export

The first column gives time in the excerpt and the final column gives time in the full recording. Each row includes center time, split, detector, percentile, raw score, threshold, ratio, event number, closest training time and the leading frequency difference. Event 0 means no detected event. Evaluate rows marked `test` only. Reference scores include training self-matches.

## Limitations and feedback

DriftEar cannot identify a machine fault or certify that equipment is safe. A noisy reference, microphone gain change or a very brief sound can give misleading results. Spectral subtraction can suppress useful information. Choose an ordinary reference sound.

[Report a missed change or false alarm](https://github.com/Inshal-Rabbani/DriftEar/issues) with the browser, detector, reference length, approximate timestamp and expected behavior. You can describe a recording without sharing private audio.

The interface uses locally hosted Fraunces, Manrope and DM Mono. See [font credits and licenses](FONT-LICENSES.txt).

Built for [Inshal Raza Rabbani’s applied AI portfolio](https://inshal-rabbani.github.io/).
