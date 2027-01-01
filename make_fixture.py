"""Create a local two-tone WAV for an end-to-end browser check. Standard library only."""
from math import sin, tau
from struct import pack
from pathlib import Path
import wave

RATE = 44100


def sample(i):
    t = i / RATE
    x = 0.10 * sin(tau * 500 * t)
    if 5.2 < t < 6.9:
        x += 0.04 * sin(tau * 2500 * t)
    return pack("<h", int(x * 32767))


if __name__ == "__main__":
    path = Path("drift-test.wav")
    with path.open("xb") as out, wave.open(out, "wb") as wav:
        wav.setparams((1, 2, RATE, 0, "NONE", ""))
        wav.writeframes(b"".join(map(sample, range(8 * RATE))))
    print(f"Open {path} in DriftEar. Expect a change near 2.5 kHz at 5.2–6.9 s.")
