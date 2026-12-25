import sys
import json
import os

os.environ.setdefault("COQUI_TOS_AGREED", "1")

DEFAULT_SPEAKER = "Claribel Dervla"

_tts_instance = None


def progress(pct: int, step: str, message: str):
    """Emit a progress JSON line to stdout, flushed immediately."""
    print(json.dumps({"type": "progress", "pct": pct, "step": step, "message": message}), flush=True)


def get_tts():
    global _tts_instance
    if _tts_instance is None:
        from TTS.api import TTS
        import torch
        device = "cuda" if torch.cuda.is_available() else "cpu"
        print(f"Loading XTTS v2 model on {device}...", file=sys.stderr, flush=True)
        _tts_instance = TTS(
            model_name="tts_models/multilingual/multi-dataset/xtts_v2",
            progress_bar=False,
            gpu=(device == "cuda")
        )
    return _tts_instance


def get_speaker_name(tts):
    """Safely retrieve the first available built-in speaker name."""
    try:
        synth = object.__getattribute__(tts, "synthesizer")
        if synth is not None:
            model = getattr(synth, "tts_model", None)
            sm = getattr(model, "speaker_manager", None) if model else None
            names = getattr(sm, "speaker_names", None) if sm else None
            if names and len(names) > 0:
                return names[0]
    except Exception:
        pass
    return DEFAULT_SPEAKER


def generate_audio(text: str, output_path: str, language: str = "ar", speaker_wav: str = None):
    try:
        progress(5, "loading_model", "Loading XTTS v2 model…")
        tts = get_tts()

        if speaker_wav and os.path.exists(speaker_wav):
            progress(30, "analyzing_voice", "Analyzing reference voice…")
            print(f"Voice cloning from: {speaker_wav}", file=sys.stderr, flush=True)
            progress(50, "synthesizing", "Synthesizing speech with voice clone…")
            tts.tts_to_file(
                text=text,
                speaker_wav=speaker_wav,
                language=language,
                file_path=output_path
            )
        else:
            speaker = get_speaker_name(tts)
            print(f"Using built-in speaker: {speaker}", file=sys.stderr, flush=True)
            progress(40, "synthesizing", "Synthesizing speech…")
            tts.tts_to_file(
                text=text,
                speaker=speaker,
                language=language,
                file_path=output_path
            )

        progress(90, "finalizing", "Finalizing audio file…")
        return {"success": True, "output_path": output_path}

    except Exception as e:
        import traceback
        return {"success": False, "error": str(e), "traceback": traceback.format_exc()}


if __name__ == "__main__":
    if len(sys.argv) < 3:
        print(json.dumps({"type": "done", "success": False, "error": "Usage: tts.py <text> <output_path> [language] [speaker_wav]"}))
        sys.exit(1)

    text_arg = sys.argv[1]
    output_path_arg = sys.argv[2]
    language_arg = sys.argv[3] if len(sys.argv) > 3 else "ar"
    speaker_wav_arg = sys.argv[4] if len(sys.argv) > 4 else None

    result = generate_audio(text_arg, output_path_arg, language_arg, speaker_wav_arg)
    print(json.dumps({"type": "done", **result}), flush=True)
