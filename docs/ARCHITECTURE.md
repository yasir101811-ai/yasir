# System Architecture — Dastaan Studio

## 1. Separation of Concerns: Firebase vs AI Providers

| Layer | Credential / Config | Purpose | Billing Required |
| :--- | :--- | :--- | :--- |
| Client Auth & DB | `firebase-applet-config.json` | Google Sign-In + Cloud Firestore (`ai-studio-17c335eb-79de-4709-9e62-59d982d12a91`) | No (Free shared-quota tier) |
| Server Auth Verification | `firebase-admin/auth` (`projectId` only) | `verifyIdToken(token)` on `/api/*` routes | No |
| Server Free-Tier AI Text | `GEMINI_API_KEY` or `LOCAL_LLM_BASE_URL` | `gemini-4-hydrogen`, `gemini-3.5-flash-lite`, `local-llm` | No |
| Media Providers | Optional `LOCAL_IMAGE_PROVIDER_URL`, `LOCAL_VIDEO_PROVIDER_URL`, `LOCAL_TTS_PROVIDER_URL`, `LOCAL_LIPSYNC_PROVIDER_URL` | Provider-independent status registry (`server/providers/providerRegistry.ts`); never falls back to paid cloud keys or fabricated media | No |

## 2. Original Story Preservation & Document Extraction (`server/storyExtractor.ts`)

- **Option A**: Urdu/English text editor with local browser draft autosave and immutable `originalStory` storage in Firestore.
- **Option B**: Server-side extraction for `.txt` (UTF-8), `.docx` (`JSZip` reading `word/document.xml` paragraphs + entity decoding), and readable `.pdf` (`pdfjs-dist/legacy/build/pdf.mjs`). Scanned/image-only PDFs return an explicit error instead of fake text.

## 3. Clip Calculation & Chronological File Naming

- Clip count formula: `clipCount = Math.ceil(totalDurationSeconds / supportedClipSeconds)` (supports 5s, 8s, 10s intervals).
- Sequential filename standard: `Episode_XX_Scene_XX_Clip_XXX.mp4` ordered deterministically by numeric `dramaOrder`, `episodeOrder`, `sceneOrder`, and `clipOrder`.

## 4. Durable Background Job Queue (`server/jobStore.ts`)

- Atomic disk persistence in `data/jobs.json` (`.tmp` + `renameSync`) mirrored to `/jobs/{jobId}` in Firestore.
- Supports `pending`, `queued`, `processing`, `completed`, `failed`, and `cancelled` states, `idempotencyKey` deduplication, exponential-backoff retries (`maxAttempts = 3`), startup `resumePendingJobs()`, and explicit `POST /api/jobs/:id/cancel`.

## 5. Individual Downloads & Flat Non-Nested ZIP Exports

- Direct per-file downloads (`GET /api/assets/:projectId/:assetId/download?download=1`), batch sequential downloads, `showDirectoryPicker` local folder save (when permitted by the host browser), and optional `POST /api/exports/zip`.
- `POST /api/exports/zip` strictly blocks `.zip` entries inside bundles (zero nested ZIPs) and verifies every archive via `JSZip.loadAsync(zipBuffer)`.

## 6. Dialogue-only audio policy

- Finished drama exports must contain character dialogue and only scene-relevant natural environmental sound when explicitly needed.
- Do not generate, attach, bundle, or mix songs, background music, soundtrack beds, instrumental cues, or other music into any episode or export.
- Do not fetch or embed third-party music. The user will add any music independently after export.
- Audio assembly must preserve dialogue intelligibility and scene synchronization without adding a music track. Music is outside the product scope.
