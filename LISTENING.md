# Can DriftEar find an edit in a real recording?

[Explore the results](https://inshal-rabbani.github.io/DriftEar/listening.html) · [Measurements](listening_metrics.csv) · [Trial timestamps](listening_trials.csv) · [Source manifest](listening_sources.csv)

The detailed detector reached **78.45% balanced accuracy** when asked to flag an edit within 300 milliseconds. It flagged 5,234 of 7,173 attempts and 384 of 2,391 corresponding unedited windows. It had the most trouble with a drop in speech volume. It caught 127 of 400 such changes.

The test uses real recordings with controlled edits. It measures whether a change appears near a known time. It cannot tell us how often DriftEar identifies a natural chorus, an actual recording fault, a song title or a person's identity. The [machine scanner](NEURAL.md) has a separate model and test.

## Five-second test

| Material | Scored / tried | Edits flagged | Controls flagged | Balanced accuracy |
|---|---:|---:|---:|---:|
| Archival vocal recordings | 58 / 58 | 156 / 174 (89.66%) | 14 / 58 (24.14%) | 82.76% |
| English speech | 400 / 400 | 726 / 1,200 (60.50%) | 38 / 400 (9.50%) | 75.50% |
| Everyday sounds | 1,933 / 2,000 | 4,352 / 5,799 (75.05%) | 332 / 1,933 (17.18%) | 78.94% |
| **Pooled** | **2,391 / 2,458** | **5,234 / 7,173 (72.97%)** | **384 / 2,391 (16.06%)** | **78.45%** |

Each recording contributed one original and three edited copies. A hit means a detected event **started** within 0.30 s on either side of 3.50 s. One matching start is sufficient. Additional events earn no extra credit. The control uses the same rule. A control flag is a false alarm for the *added edit* question. A real pause, breath or musical transition can still be present.

**Why balance the score?** Three of every four inputs have an attempted edit. Always predicting an edit would achieve 75% raw accuracy. DriftEar got 7,241 of 9,564 scored inputs correct (75.71% raw). Balanced accuracy gives equal weight to finding edits (72.97%) and leaving controls clear (83.94%). An always-positive rule scores 50% on that measure. The pooled figure weights recordings equally, so environmental sounds dominate. Giving the three audio groups equal weight yields 79.06%.

**Coverage matters.** The detector declined 67 environmental clips because the opening reference was almost silent. All four versions of each were unscorable. Giving these attempts zero credit for both classes drops balanced accuracy to **76.32%**. We kept quiet clips in the waveform comparison.

## Which changes did it catch?

| Original | Switch to a different source | Drop volume by 12 dB | Mute for 400 ms |
|---|---:|---:|---:|
| Songs | 45 / 58 | 55 / 58 | 56 / 58 |
| Speech | 253 / 400 | 127 / 400 | 346 / 400 |
| Everyday sounds | 1,601 / 1,933 | 1,231 / 1,933 | 1,520 / 1,933 |
| **All scored attempts** | **79.42%** | **59.10%** | **80.38%** |

**A flag can coincide with the edit by chance.** Only 4,139 of 5,234 hits had no flag in the corresponding original window. Of all 7,173 attempts, 57.70% introduced a flag where the control had none. Across the entire five-second excerpt, 950 of 2,391 originals (39.73%) had at least one event somewhere after the reference. Treat the highlights as listening cues.

**Edits during silence.** A second pass recorded how much each edit changed the samples and reproduced every original detection timestamp. 511 scored attempts changed no samples, all in environmental recordings. Of those, 20 coincided with a control flag. Removing the 511 attempts and their matched controls gives 5,214 / 6,662 hits and 1,132 / 6,662 control flags, or **80.64% balanced accuracy**. Restricting to edits with an RMS difference of at least −50 dBFS in the first 300 ms gives 81.13% on 6,156 pairs. These are post-run checks. The main result keeps every attempted edit with a usable reference.

## Other checks

| Test | Recordings scored | Edits flagged | Controls flagged | Balanced accuracy |
|---|---:|---:|---:|---:|
| Five seconds, detailed detector, ±150 ms | 2,391 | 67.61% | 9.08% | 79.27% |
| Five seconds, detailed detector, ±300 ms | 2,391 | 72.97% | 16.06% | 78.45% |
| Five seconds, detailed detector, ±500 ms | 2,391 | 81.19% | 28.61% | 76.29% |
| Five seconds, waveform markers, ±300 ms | 2,458 | 68.76% | 33.56% | 67.60% |
| Ten seconds, detailed detector, ±300 ms | 394 | 67.43% | 18.78% | 74.32% |

The ten-second check uses the same songs and 336 speech recordings with enough audio in both the source and donor. Clips start at the midpoint minus five seconds, the edit begins at 6.5 seconds and the opening reference lasts four seconds. The mix and timing differ from the shorter test. This is a sensitivity check on overlapping data.

### Unedited audio

The full-track marker pass covered 7.47 hours of unedited recordings. All 58 songs reached the eight-marker limit. All 400 spoken clips and 1,471 of 2,000 environmental clips had at least one marker. These counts describe activity. The datasets have no reference timestamps for every natural change.

Three unedited files were also opened directly in [the deployed app](https://inshal-rabbani.github.io/DriftEar/). The browser enabled CSV export for each. The lab reported 67 events on the opening minute of `jukebox-118819_1.mp3`, seven on `1089-134691-0009.flac` and one on `1-11687-A-47.wav` (airplane). These are import checks, separate from the centered excerpts and numeric benchmark.

## Recordings and protocol

- **Songs.** Library of Congress [National Jukebox data package](https://data.labs.loc.gov/jukebox/), all 58 items labelled Vocal in the 100-item sample. These are historical public-domain recordings from 1903–1922. See the [collection notes](https://data.labs.loc.gov/jukebox/README.html). The results may differ on modern studio or streaming audio. The 58 tracks include multiple vocal styles and share the limitations of early recording equipment.
- **Speech.** Panayotov et al., [LibriSpeech test-clean](https://www.openslr.org/12), CC BY 4.0. The ten longest utterances from each of 40 readers, breaking ties by filename. Read English may differ from conversations, other languages and compressed voice messages.
- **Sounds.** Karol J. Piczak, [ESC-50](https://github.com/karolpiczak/ESC-50/tree/33c8ce9eb2cf0b1c2f8bcf322eb349b6be34dbb6), 40 field clips in each of 50 classes from 1,524 original source IDs. Examples include rain, barking, engines and footsteps. See the dataset's [licensing and credits](https://github.com/karolpiczak/ESC-50#license). The full dataset is for noncommercial use under CC BY-NC 3.0. No audio is distributed here.
- **Independence.** The 11,408 test inputs comprise 9,832 five-second inputs and 1,576 ten-second inputs from 2,458 files. Edits, paired controls, source donors and the longer test share material. The counts do not represent independent recordings of faulty or clean audio. No training or threshold tuning used these files.

1. Decode each source to 16 kHz mono float PCM without gain normalization. Take the center five seconds or the complete ESC-50 clip. Keep an unedited control. Use fixed times chosen before scoring.
2. For the source switch, continue at the same relative position in another recording, crossfading for 20 ms. Pair by a circular shift of 23 positions for songs ordered by item ID, 173 for speech grouped by speaker, and 773 for sounds grouped by class. All speech switches change speaker. All environmental switches change class and source. Natural level differences are preserved.
3. In separate copies reduce gain by 12 dB through the end, or mute for 400 ms including the ramps. All changes use 20 ms linear transitions. No artificial noise or generated songs enter this study.
4. Run the original [PCA + 3-NN detector](engine.mjs) at Normal (P97.5) with the app's three-second reference for five-second clips. Independently run the [waveform marker detector](track.mjs). Use event starts, not peaks. Waveform markers have 100 ms resolution. Detailed events start on a 32 ms grid. See the [tested release](https://github.com/Inshal-Rabbani/DriftEar/commit/39c4170939da5f33be16d7d8ce8f744183cf24ee).
5. FFmpeg reported a decoder warning for `jukebox-134611_1.mp3` and `jukebox-15222_1.mp3`. Both decoded to finite, repeatable audio and matched the archive checksums. Removing both tracks as sources and donors leaves 54 song comparisons and changes song balanced accuracy from 82.76% to 82.72%.

## Reproduce or audit

Check the 56 aggregate rows, source pairings, timestamps and detector file hashes without downloading audio. This step also runs in the repository's browser test suite.

```sh
python listening_report.py --check
```

To rerun, download the [National Jukebox sample](https://data.labs.loc.gov/jukebox/sample-data.zip), [LibriSpeech test-clean](https://openslr.elda.org/resources/12/test-clean.tar.gz) and [ESC-50 archive](https://github.com/karolpiczak/ESC-50/archive/33c8ce9eb2cf0b1c2f8bcf322eb349b6be34dbb6.zip) into a folder outside the repository. Name the files `sample-data.zip`, `test-clean.tar.gz` and `ESC-50.zip`. Per-recording SHA-256 hashes are in the manifest. Use Python 3.11+, Node.js and FFmpeg. The published run used FFmpeg 7.1.6 and Node 24.24.0 on little-endian Linux.

```sh
python prepare_listening.py ../archives ../listening-pcm
node listening.mjs ../listening-pcm ../listening-run
python listening_report.py ../listening-run
diff -u listening_metrics.csv ../listening-run/listening_metrics.csv
```

The scripts keep decoded samples outside the repository. Decoder versions can affect borderline scores. Trial onset columns use seconds separated by vertical bars. An empty field means no flags. `unavailable` indicates a rejected reference. The change measurements compare each edited copy with the control. The numeric floor is −120 dBFS. Controls are counted once in the main table and once per retained edit in the matched sensitivity checks.
