#!/usr/bin/env python3
"""One-shot Nawa Urdu TTS worker. WAV bytes are written to stdout; diagnostics go to stderr."""
import io
import json
import sys

def main() -> int:
    request = json.load(sys.stdin)
    text = request.get("text")
    speaker = request.get("speaker")
    pace = request.get("pace", 1.0)
    if not isinstance(text, str) or not text.strip() or len(text) > 1000:
        raise ValueError("Urdu speech text must contain 1 to 1000 characters.")
    if speaker not in ("female", "male"):
        raise ValueError("Nawa speaker must be female or male.")
    if isinstance(pace, bool) or not isinstance(pace, (int, float)) or not 0.88 <= pace <= 1.08:
        raise ValueError("Nawa pace must be between 0.88 and 1.08.")

    from nawa import Nawa, SAMPLE_RATE
    import soundfile as sf

    engine = Nawa(model="int8", threads=1)
    audio = engine(text.strip(), speaker=speaker, pace=float(pace))
    output = io.BytesIO()
    sf.write(output, audio, SAMPLE_RATE, format="WAV", subtype="PCM_16")
    sys.stdout.buffer.write(output.getvalue())
    return 0

if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as error:
        print(f"Nawa TTS failed: {error}", file=sys.stderr)
        raise SystemExit(1)
