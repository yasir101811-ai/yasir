# Dastaan Studio — Free-Mode Drama Production Studio

Dastaan Studio is a full-stack React + Vite + Express + Firebase web application designed for use directly in Google Chrome for turning complete original Urdu and English drama stories into structured productions—preserving the author's original story untouched while managing characters, voices, locations, episodes, timed shot plans, production jobs, and individual MP4/flat ZIP exports.

## Free Mode & Billing Protection

This project operates strictly in **Free Mode** with **$0.00 paid AI usage**:
- **Firebase**: The repository contains Firebase Authentication and Firestore integration. Live project entitlement, deployed security rules, and production persistence have not been verified. Do not enable Blaze or Cloud Billing.
- **Key Separation**: `firebase-applet-config.json` handles browser Firebase Auth & Firestore only. Server-side `GEMINI_API_KEY` is isolated in Express (`server.ts`).
- **Free Mode model allowlist**: `gemini-4-hydrogen` and optional self-hosted `local-llm` (`LOCAL_LLM_BASE_URL`). The allowlist does not prove model entitlement; `gemini-4-hydrogen` access remains unverified against the user's project credentials. Paid-only models are blocked.
- **Honest Media Provider Handling**: No paid video/image/TTS/lip-sync provider is faked. Video production displays *"Video generation is currently unavailable because no working video provider is connected."* alongside prompt export and manual MP4 clip upload (`Episode_XX_Scene_XX_Clip_XXX.mp4`).

## Local Urdu Speech Runtime

The Docker image includes the pinned Nawa CPU runtime (MIT-licensed source and model). The small ONNX model is fetched from Hugging Face on first synthesis and cached under `/app/data/huggingface`; no hosted inference API or paid key is used. Nawa currently supplies two base speakers (female and male), not ten independently trained character voices. The Dastaan speech provider remains disabled until real Urdu sample listening, pronunciation, timing, and multi-character acceptance tests pass.

For a local non-Docker setup, install Python 3.10+ and run:

```bash
python -m venv .venv-nawa
. .venv-nawa/bin/activate
pip install -r requirements-nawa.txt
```

The runtime is pinned to upstream commit `b4e6f07d163bcbec60b4fc4a329924215458aa05`. Model and code license: MIT. Model limitations include formal-Urdu bias, weak short-vowel handling, dropped Latin-script words, and a weaker male voice. See the [Nawa model card](https://huggingface.co/mahwizzzz/Nawa-TTS).

## Quick Start

```bash
npm install
npm run lint
npm run lint:rules
npm run build
npm run dev
```

## Studio Modules (All 19 Sections)

1. Dashboard · 2. My Dramas (multi-project create, open, rename, duplicate, archive, safe delete confirmation, JSON backup/restore) · 3. Story Submission (Option A Urdu/English editor with draft autosave + Option B TXT/DOCX/readable PDF extraction) · 4. Story Analysis · 5. Story Bible & Locations · 6. Character Library · 7. Identity Studio · 8. Voice Studio · 9. Episodes (chronological division + clip duration calculator) · 10. Scene & Shot Planner · 11. Video Production · 12. Voice-over Production · 13. Production Jobs · 14. File Manager · 15. Downloads (individual MP4 downloads, batch episode/drama downloads, `showDirectoryPicker` folder export, optional flat non-nested ZIP) · 16. Provider Settings · 17. Free Mode Status · 18. Live Diagnostics · 19. Settings (Dark/Light mode & English/Urdu RTL).

## Documentation Index

- [Architecture Documentation](docs/ARCHITECTURE.md)
- [API & Database Schema](docs/API_AND_SCHEMA.md)
- [Browser-Only Deployment Guide](docs/CROSS_PLATFORM_AND_DEPLOY.md)
- [Project Status & Honest Test Report](PROJECT_STATUS.md)

## Troubleshooting

1. **403 Free Tier Not Available on Gemini API**: Attach a free-tier-eligible `GEMINI_API_KEY` in AI Studio Secrets or configure `LOCAL_LLM_BASE_URL` for a local Ollama/vLLM server. All manual editing, TXT/DOCX/PDF story extraction, Firestore persistence, character locking, MP4 upload, and downloads work without an AI key.
2. **Scanned/Image-Only PDF Upload**: Dastaan Studio extracts embedded text streams via `pdfjs-dist` without pretending to perform OCR. Scanned PDFs return an honest error asking for TXT/DOCX/searchable PDF or pasted text.
3. **Browser Folder Picker Unavailable**: Some iframe contexts disallow `window.showDirectoryPicker()`; use individual MP4 download buttons or flat ZIP export instead.
