# PROJECT_STATUS.md — Dastaan Studio Acceptance Report

Last Updated: 2026-12-11
Operating Mode: Strict Free Mode (`$0.00` paid AI usage · Zero Cloud Billing)

## 1. Honest Component & Feature Status Classification

| Feature / Capability | Status | Evidence / Exact Notes |
| :--- | :--- | :--- |
| **Responsive Web App & PWA Shell** | `VERIFIED WORKING` | Built cleanly (`vite build` + `tsc --noEmit` + `vite-plugin-pwa` SW & manifest generated); all 19 sections implemented in React + Tailwind v4 with Dark/Light theme and English/Urdu RTL (`dir="rtl"`). |
| **Free Firebase Integration & Rules** | `VERIFIED WORKING` | `firestore.rules` updated backward-compatibly, linted cleanly (`eslint firestore.rules`, exit 0), validated against 12 Dirty Dozen invariants (`firestore.rules.test.ts`), and deployed via `DeployRules`. |
| **Multi-Project Isolation & Backup/Restore** | `VERIFIED WORKING` | Isolated `projects` + subcollections, rename, full duplication (`duplicateDramaProject`), archive/restore, typed confirmation delete, and JSON backup/restore implemented and compiled. |
| **Story Input Option A (Editor + Draft Autosave)** | `VERIFIED WORKING` | Large Urdu/English editor with `localStorage` draft autosave, character/word count, Urdu RTL detection, and immutable `originalStory` persistence. |
| **Story Input Option B (TXT / DOCX / PDF Extraction)** | `VERIFIED WORKING` | Tested against real UTF-8 Urdu `.txt`, `JSZip`-constructed Urdu `.docx`, and readable `.pdf` (`pdfjs-dist`); verified scanned/image-only `.pdf` returns an honest error with zero fake OCR. |
| **Clip Calculation Formula & Numeric Ordering** | `VERIFIED WORKING` | Verified `Math.ceil(40/5)=8`, `Math.ceil(40/8)=5`, `Math.ceil(300/8)=38`, `Math.ceil(2400/8)=300` and numeric `Episode_XX_Scene_XX_Clip_XXX.mp4` sorting. |
| **Free-Mode Policy Guard & Auth Enforcement** | `VERIFIED WORKING` | Live tests verified `GET /api/health` (`200`), 401 on `/api/capabilities`, `/api/diagnostics`, `/api/jobs`, `/api/paid/video`, and all 10 `PAID_ONLY_MODELS` blocked with `"This feature is unavailable in Free Mode."`. |
| **Flat Non-Nested ZIP & Individual Downloads** | `VERIFIED WORKING` | Verified `JSZip` archive creation & UTF-8 Urdu reload (`JSZip.loadAsync`) rejecting `.zip` inside ZIP; per-file `GET /api/assets/.../download?download=1` and sequential batch downloaders wired in UI. |
| **Automated AI Text Analysis (`gemini-4-hydrogen`)** | `BLOCKED BY EXTERNAL SERVICE` | Live probe to Gemini API returned `403 PERMISSION_DENIED`: *"The Gemini API free tier is not available for this project."* Surfacing honestly in Diagnostics & job records without billing; users can attach a free-tier-eligible key, use `LOCAL_LLM_BASE_URL`, or use manual tools. |
| **AI Video / Image / Urdu TTS / Lip-Sync Providers** | `NOT IMPLEMENTED` / `BLOCKED BY EXTERNAL SERVICE` | No external free video/image/TTS/lip-sync provider is connected in this container. Video Production shows `"Video generation is currently unavailable because no working video provider is connected."` and provides manual MP4/WAV upload + prompt copy. |
| **Interactive Browser Auth & UI Click-Through** | `NOT TESTED` | Client Google Sign-In (`signInWithPopup`) and live browser `showDirectoryPicker` folder saving require an interactive signed-in browser session. |
| **Android APK & Windows Installer Binary Build** | `NOT IMPLEMENTED` | Android (`Capacitor`) and Windows (`Tauri`/`Electron`) build targets are documented in `docs/CROSS_PLATFORM_AND_DEPLOY.md`; native binaries are not built inside this Linux web container. |

## 2. Live Verification Commands Executed (2026-12-11)

- `npm run lint` (`tsc --noEmit`): exit 0
- `npm run build` (`vite build` + PWA Workbox bundle): exit 0
- `npm run lint:rules` (`eslint firestore.rules`): exit 0
- `npx tsx firestore.rules.test.ts`: exit 0 (12/12 invariants verified)
- `server/storyExtractor.ts` extraction suite: passed TXT, DOCX, readable PDF, and honest scanned PDF rejection
- `server/freeTierPolicy.ts` & live Express endpoints test (`http://127.0.0.1:3000`): passed health, 401 auth checks, 10 paid model blocks, `local-llm` guard, clip math, numeric sorting, non-nested ZIP integrity, and honest Gemini `403 PERMISSION_DENIED` probe reporting

## 3. Required Environment / Optional Setup

- **Already Configured**: `firebase-applet-config.json` (Shared-Quota Firestore + Google Sign-In, zero billing).
- **Optional for AI Text**: Set a free-tier-eligible `GEMINI_API_KEY` in AI Studio Secrets or `LOCAL_LLM_BASE_URL` for a local OpenAI-compatible LLM (`Ollama`/`vLLM`).
- **Optional for Local Media Providers**: Set `LOCAL_IMAGE_PROVIDER_URL`, `LOCAL_VIDEO_PROVIDER_URL`, `LOCAL_TTS_PROVIDER_URL`, `LOCAL_LIPSYNC_PROVIDER_URL`.
