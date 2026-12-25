# Arabic & English Text-to-Speech App (Coqui XTTS v2)

## Overview
A full-stack TTS web application supporting Egyptian Arabic and English with true zero-shot voice cloning via Coqui XTTS v2. The backend runs a Python TTS engine called from Express, while the frontend is a React/Vite SPA with PostgreSQL persistence via Drizzle ORM.

## Architecture
- **Frontend**: React + Vite (TypeScript), TanStack Query, shadcn/ui, Framer Motion, Wouter routing
- **Backend**: Node.js + Express (TypeScript), PostgreSQL via Drizzle ORM, Multer for file uploads
- **TTS Engine**: Python 3.11 + Coqui XTTS v2 (`TTS` package, `tts_models/multilingual/multi-dataset/xtts_v2`)
- **Voice Cloning**: Zero-shot — upload any reference audio → XTTS v2 synthesizes in that speaker's voice
- **Model size**: ~1.8GB, cached in `~/.local/share/tts/` after first use
- **Generation speed**: ~30-120s on CPU per sentence

## Key Files
- `server/tts.py` — Python TTS engine using Coqui XTTS v2 with voice cloning
- `server/routes.ts` — Express API routes with path-traversal protection
- `server/storage.ts` — Drizzle-based storage interface
- `shared/schema.ts` — Drizzle schema (language, voiceCloned fields)
- `shared/routes.ts` — Typed API route definitions shared between frontend/backend
- `client/src/components/AudioGeneratorForm.tsx` — Language selector + voice upload + text input
- `client/src/components/AudioHistoryCard.tsx` — Audio card with language badge + voice clone badge
- `client/src/hooks/use-audio.ts` — TanStack Query hooks (generate, history, uploadVoice)
- `server/voices/` — Uploaded reference audio files
- `client/public/audio/` — Generated audio output files

## Database Schema
`audio_generations` table:
- `id` (serial PK)
- `text` (text, not null)
- `audio_url` (text, not null)
- `language` (text, default "ar")
- `voice_cloned` (boolean, default false)
- `created_at` (timestamp, defaultNow)

## TTS Pipeline
1. Frontend POSTs text + language + optional speakerWavId to `/api/audio/generate`
2. Express validates speakerWavId (UUID format, path containment check)
3. Express spawns `python3 server/tts.py` with text, output path, language, [speaker_wav]
4. XTTS v2 synthesizes speech; speaker_wav → zero-shot voice clone; no speaker_wav → built-in "Claribel Dervla"
5. Output WAV saved to `client/public/audio/`
6. Record persisted to PostgreSQL, URL returned

## Supported Languages (XTTS v2)
- **Arabic** (`ar`): Full neural Arabic support (Egyptian Arabic dialect works well)
- **English** (`en`): Full neural English support
- XTTS v2 also supports: es, fr, de, it, pt, pl, tr, ru, nl, cs, zh-cn, hu, ko, ja, hi

## Python Package Installation Notes
`TTS` (Coqui) CANNOT be installed via `uv add` due to cross-version resolver conflicts.
Use this workaround to install (run once via code_execution sandbox):
```javascript
const { spawn } = await import('child_process');
spawn('/nix/store/6m2322jq0rkfdnv6cm3dq8437djbfv1l-uv-0.9.5/bin/uv',
  ['pip', 'install', 'TTS', '--python', '/home/runner/workspace/.pythonlibs/bin/python3'],
  { env: { ...process.env } });
```

## Compatibility Patches Applied to TTS Package
Three files in `.pythonlibs/` were patched for compatibility with torch 2.6+ and transformers 5.7+:
1. `TTS/tts/layers/xtts/stream_generator.py` — stub missing transformers symbols (BeamSearchScorer, etc.)
2. `TTS/utils/io.py` — added `weights_only=False` to `load_fsspec()` for PyTorch 2.6
3. `TTS/tts/models/xtts.py` — added `weights_only=False` to mel_norms torch.load
4. `TTS/tts/layers/xtts/gpt_inference.py` — added `GenerationMixin` to GPT2InferenceModel for transformers 5.x

## Environment
- `DATABASE_URL` — PostgreSQL connection string (required)
- `SESSION_SECRET` — Express session secret
- `COQUI_TOS_AGREED=1` — set in tts.py to auto-accept Coqui license

## Development
Run `npm run dev` — starts Express + Vite dev server on port 5000.
Run `npm run db:push` — apply schema migrations.
