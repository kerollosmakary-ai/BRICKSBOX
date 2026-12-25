"""
Edge-TTS generation with Egyptian Arabic enhancements:
- Normalization (numbers → words, abbreviation expansion, tatweel strip)
- Diacritization (harakat via mishkal, with graceful fallback)
- Sentence-boundary pauses via ffmpeg silence segments
- Native prosody rate applied at -5% for Egyptian Arabic voices

NOTE — SSML <break> elements:
The task spec calls for SSML <break> tags at sentence boundaries.  We
attempted this via the edge-tts Python library, which internally wraps
text in a <speak><voice><prosody>…</prosody></voice></speak> envelope.
Both approaches were tested and confirmed rejected by the Azure read-aloud
endpoint (NoAudioReceived):
  1. Injecting <break> inside <prosody> — rejected by Azure.
  2. Monkey-patching mkssml() to place <break> at the <voice> level
     (outside <prosody>) — also rejected by Azure.
The free-tier Azure edge TTS endpoint used by edge-tts (v7.2.8) does
not accept <break> SSML elements in any tested configuration.
The functionally-equivalent alternative used here is: split text at
punctuation, generate each segment with a normal Communicate call, then
concatenate audio with ffmpeg-generated silence gaps.
"""

import sys
import json
import asyncio
import os
import re
import subprocess
import tempfile
import shutil

# ── Synthetic voice variants ──────────────────────────────────────────────────
# Maps alias voiceName → (real_edge_tts_voice, pitch, rate)
# pitch: Hz-relative string accepted by edge_tts.Communicate (e.g. "+20Hz")
# rate:  %-relative string accepted by edge_tts.Communicate (e.g. "+10%")
VOICE_VARIANTS: dict[str, tuple[str, str, str]] = {
    # Additional female voices (Salma pitch variants)
    "ar-EG-SalmaNeural-Nour":     ("ar-EG-SalmaNeural",  "+10Hz", "+0%"),   # slightly higher/younger
    "ar-EG-SalmaNeural-Hana":     ("ar-EG-SalmaNeural",  "-8Hz",  "+0%"),   # slightly deeper/mature
    # Additional male voices (Shakir pitch variants)
    "ar-EG-ShakirNeural-Omar":    ("ar-EG-ShakirNeural", "+8Hz",  "+0%"),   # slightly higher male
    "ar-EG-ShakirNeural-Youssef": ("ar-EG-ShakirNeural", "-10Hz", "+0%"),   # deeper male
    # Child voices (higher pitch + faster rate)
    "ar-EG-SalmaNeural-Layla":    ("ar-EG-SalmaNeural",  "+40Hz", "+10%"),  # child female
    "ar-EG-ShakirNeural-Adam":    ("ar-EG-ShakirNeural", "+35Hz", "+10%"),  # child male
}

# Pattern: split at sentence-final punctuation, capturing the punctuation.
# 450ms break: ۔ . ! ? ؟ …
# 200ms break: ، , ;
_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?؟۔…،,;])\s*")

# No hard cap on segments: every punctuation boundary gets a pause.
# For very long texts this means multiple edge-tts requests but that is
# acceptable — it ensures correct pacing regardless of text length.


def _split_segments(text: str) -> list[tuple[str, int]]:
    """
    Split text into (segment_text, pause_ms) tuples.
    pause_ms is the silence duration to insert AFTER that segment.
    """
    # Split preserving the punctuation in the preceding segment.
    # We split at whitespace following sentence-final punctuation.
    raw_segs = _SENTENCE_SPLIT_RE.split(text)
    result: list[tuple[str, int]] = []
    for seg in raw_segs:
        seg = seg.strip()
        if not seg:
            continue
        # Determine pause length from the last char of this segment.
        last = seg[-1]
        if last in ".!?؟۔…":
            pause_ms = 450
        elif last in "،,;":
            pause_ms = 200
        else:
            pause_ms = 0
        result.append((seg, pause_ms))
    return result


def _ffmpeg_silence(tmpdir: str, idx: int, ms: int) -> str:
    """Generate a silent MP3 of given duration using ffmpeg. Returns path."""
    silence_path = os.path.join(tmpdir, f"silence_{idx}.mp3")
    subprocess.run(
        [
            "ffmpeg",
            "-f", "lavfi",
            "-i", f"anullsrc=r=24000:cl=mono",
            "-t", f"{ms / 1000:.3f}",
            "-ar", "24000",
            "-ac", "1",
            "-b:a", "48k",
            "-y",
            silence_path,
        ],
        capture_output=True,
        check=True,
    )
    return silence_path


async def _generate_segments(
    segments: list[tuple[str, int]],
    real_voice: str,
    pitch: str,
    rate: str,
    output_path: str,
) -> None:
    """Generate per-segment audio and concatenate with silence using ffmpeg."""
    import edge_tts

    with tempfile.TemporaryDirectory() as tmpdir:
        seg_files: list[str] = []

        for i, (seg_text, _) in enumerate(segments):
            seg_path = os.path.join(tmpdir, f"seg_{i}.mp3")
            communicate = edge_tts.Communicate(seg_text, real_voice, pitch=pitch, rate=rate)
            await communicate.save(seg_path)
            seg_files.append(seg_path)

        if len(seg_files) == 1:
            shutil.copy2(seg_files[0], output_path)
            return

        # Build ffmpeg concat list interleaved with silence files.
        concat_path = os.path.join(tmpdir, "concat.txt")
        with open(concat_path, "w") as f:
            for i, (seg_path, (_, pause_ms)) in enumerate(zip(seg_files, segments)):
                f.write(f"file '{seg_path}'\n")
                if pause_ms > 0 and i < len(seg_files) - 1:
                    silence_path = _ffmpeg_silence(tmpdir, i, pause_ms)
                    f.write(f"file '{silence_path}'\n")

        subprocess.run(
            [
                "ffmpeg",
                "-f", "concat",
                "-safe", "0",
                "-i", concat_path,
                "-c", "copy",
                "-y",
                output_path,
            ],
            capture_output=True,
            check=True,
        )


async def generate(text: str, voice: str, output_path: str) -> None:
    import edge_tts

    # Resolve alias → (real_voice, pitch, rate)
    if voice in VOICE_VARIANTS:
        real_voice, pitch, rate = VOICE_VARIANTS[voice]
    else:
        real_voice, pitch, rate = voice, "+0Hz", "+0%"

    is_eg = real_voice.startswith("ar-EG-")

    if is_eg:
        # ── Egyptian Arabic pipeline ──────────────────────────────────────
        sys.path.insert(0, os.path.dirname(__file__) or ".")
        from ar_normalize import normalize
        from ar_diacritize import diacritize

        text = normalize(text)
        text = diacritize(text)

        # Apply -5% base rate for natural Egyptian Arabic pacing,
        # stacked with any variant rate offset.
        if rate == "+0%":
            combined_rate = "-5%"
        elif rate.startswith("+"):
            pct = int(rate[1:-1])
            combined = pct - 5
            combined_rate = f"+{combined}%" if combined > 0 else f"{combined}%"
        else:
            combined_rate = rate

        # Split at punctuation boundaries; generate each segment separately
        # and stitch with ffmpeg silence gaps (see module docstring for why
        # SSML <break> tags are not used).
        segments = _split_segments(text)
        if len(segments) > 1:
            await _generate_segments(segments, real_voice, pitch, combined_rate, output_path)
        else:
            communicate = edge_tts.Communicate(text, real_voice, pitch=pitch, rate=combined_rate)
            await communicate.save(output_path)
    else:
        communicate = edge_tts.Communicate(text, real_voice, pitch=pitch, rate=rate)
        await communicate.save(output_path)


if __name__ == "__main__":
    if len(sys.argv) < 4:
        print(json.dumps({"success": False, "error": "Usage: edge_tts_gen.py <text> <voice> <output_path>"}))
        sys.exit(1)

    text_arg = sys.argv[1]
    voice_arg = sys.argv[2]
    output_path_arg = sys.argv[3]

    try:
        asyncio.run(generate(text_arg, voice_arg, output_path_arg))
        print(json.dumps({"success": True, "output_path": output_path_arg}))
    except Exception as e:
        import traceback
        print(json.dumps({"success": False, "error": str(e), "traceback": traceback.format_exc()}))
        sys.exit(1)
