# Database Schema & REST API Documentation

## 1. Cloud Firestore Schema (`firebase-blueprint.json`)

- `/users/{userId}`: Private creator profile (`uid`, `email`, `displayName`, `role`, `dailyFreeAiCalls`, `dailyQuotaDate`, `storageBytesUsed`). Owner-only access.
- `/projects/{projectId}`: Drama project workspace (`title`, `genre`, `language`, `logline`, `storyBible`, `originalStory`, `storySourceType`, `storySourceFileName`, `storySourceAssetId`, `storyAnalysis`, `locations`, `preferredEpisodeCount`, `desiredEpisodeMinutes`, `supportedClipSeconds`, `syntheticDisclosureRequired`, `status`, `episodeCount`, `characterCount`).
- `/projects/{projectId}/characters/{characterId}`: Permanent character identity (`permanentCharacterCode`, `name`, `role`, `ageRange`, `facialFeatures`, `hairstyle`, `hairColour`, `bodyBuild`, `identifyingTraits`, `wardrobeContinuity`, `speakingStyle`, `relationships`, `characterDevelopment`, `voiceProfileName`, `voiceTone`, `voiceDeliveryStyle`, `voiceProviderRef`, `voiceConsentVerified`, `referenceAssetId`, `referenceAssetHash`, `additionalRefAssetIds`, `continuityLocked`, `rightsAuthorized`). Locked characters protect `permanentCharacterCode`, `voiceProfileName`, `voiceProviderRef`, and `referenceAssetHash` in `firestore.rules`.
- `/projects/{projectId}/episodes/{episodeId}`: Episode plan, `episodeOrder`, `targetDurationMinutes`, `storyDivisionSummary`, `urduScript`, `voiceDirectionNotes`, bounded `scenes` list (`<= 60`), `aiModelUsed` (`manual | gemini-4-hydrogen | gemini-3.5-flash-lite | local-llm`), `reviewStatus`.
- `/projects/{projectId}/assets/{assetId}`: Asset metadata (`kind`, `fileName`, `mimeType`, `byteSize`, `sha256`, `dramaOrder`, `episodeOrder`, `sceneOrder`, `clipOrder`, `durationSeconds`, `sourceType`, `rightsAuthorized`, `archived`).
- `/projects/{projectId}/exports/{exportId}`: Immutable export audit log (`bundleName`, `fileCount`, `totalBytes`, `zipSha256`, `integrityVerified`, `includedSections`).
- `/jobs/{jobId}`: Durable job record (`jobType`, `provider`, `model`, `idempotencyKey`, `status`, `attempts`, `maxAttempts`, `estimatedCostUsd: 0`, `completedAt`).

## 2. Express REST API (`server.ts`)

All endpoints except `GET /api/health` require `Authorization: Bearer <FirebaseIDToken>`.

| Method & Path | Purpose |
| :--- | :--- |
| `GET /api/health` | Returns Free Mode status, allowed models, and Firebase DB metadata. |
| `GET /api/capabilities` | Returns provider matrix, feature flags, and daily free quota usage. |
| `GET /api/diagnostics` | Runs live server health, auth, storage write/read, Gemini API probe, provider matrix, ZIP integrity, and job queue checks. |
| `POST /api/stories/extract` | Extracts text from `.txt`, `.docx`, or `.pdf` up to 25 MB, rejects scanned PDFs cleanly, and optionally preserves the raw file on disk. |
| `POST /api/estimate` | Computes `$0.00` pre-flight estimate and `idempotencyKey` (0 AI calls). |
| `POST /api/jobs` | Enqueues a durable background job (`full_story_analysis`, `episode_plan`, `story_outline`, `scene_breakdown`, `urdu_dialogue`, `continuity_audit`, `prompt_synthesis`). |
| `GET /api/jobs` / `GET /api/jobs/:id` | Lists or inspects user-owned persisted jobs. |
| `POST /api/jobs/:id/retry` / `POST /api/jobs/:id/cancel` | Retries a failed job or cancels an active job. |
| `POST /api/assets/upload` | Uploads manual reference PNG/JPEG/WebP, MP4/WebM clips, WAV/MP3 audio, or story documents up to 35 MB with SHA-256 verification. |
| `GET /api/assets/:projectId/:assetId/download` | Streams verified individual files (`?download=1` triggers `Content-Disposition: attachment`). |
| `POST /api/exports/zip` | Generates an optional flat, non-nested ZIP bundle with `MANIFEST.sha256.json` and `JSZip.loadAsync` verification. |
| `ALL /api/paid/:feature` | Hard-blocked; returns HTTP 403 `"This feature is unavailable in Free Mode."`. |
