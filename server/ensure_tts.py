"""
Bootstrap script: ensures Coqui TTS is installed.
Called once at server startup. Uses uv pip install to bypass uv lock resolver
(TTS 0.22.0 cannot be added to uv.lock due to pytorch-cpu index routing on Linux).
"""
import sys
import subprocess
import importlib


def ensure_tts_installed():
    try:
        import TTS  # noqa: F401
        return True
    except ImportError:
        print("[ensure_tts] TTS not found — installing via uv pip...", flush=True)

    python_exe = sys.executable
    uv_paths = [
        "/nix/store/6m2322jq0rkfdnv6cm3dq8437djbfv1l-uv-0.9.5/bin/uv",
        "uv",
    ]

    for uv in uv_paths:
        try:
            result = subprocess.run(
                [uv, "pip", "install", "TTS==0.22.0", "--python", python_exe],
                capture_output=True,
                text=True,
                timeout=600,
            )
            if result.returncode == 0:
                print(f"[ensure_tts] TTS installed successfully via {uv}", flush=True)
                return True
            print(f"[ensure_tts] uv pip failed: {result.stderr[-300:]}", flush=True)
        except (FileNotFoundError, subprocess.TimeoutExpired) as e:
            print(f"[ensure_tts] {uv} error: {e}", flush=True)

    # Fallback to pip
    try:
        result = subprocess.run(
            [python_exe, "-m", "pip", "install", "TTS==0.22.0", "--quiet"],
            capture_output=True,
            text=True,
            timeout=600,
        )
        if result.returncode == 0:
            print("[ensure_tts] TTS installed via pip fallback", flush=True)
            return True
        print(f"[ensure_tts] pip fallback failed: {result.stderr[-300:]}", flush=True)
    except Exception as e:
        print(f"[ensure_tts] pip fallback error: {e}", flush=True)

    return False


if __name__ == "__main__":
    success = ensure_tts_installed()
    sys.exit(0 if success else 1)
