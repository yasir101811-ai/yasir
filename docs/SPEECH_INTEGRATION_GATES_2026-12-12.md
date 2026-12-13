# Dastaan Studio speech integration gates

Date: 2026-12-12
Status: integration plan only; no live speech endpoint or Firestore registration has been enabled.

## Verified building blocks

- `server/providers/ttsProvider.ts` validates request text/voice, bounds audio size, and structurally verifies returned WAV bytes. Its adapter now uses the documented Gemini `models.generateContent` TTS request/response shape (`responseModalities: AUDIO`, `speechConfig.voiceConfig.voice`, and WAV `inlineData`). It still requires a server-side `GEMINI_API_KEY`; no key or live Urdu generation has been tested.
- `server/providers/speechJobContract.ts` validates project/episode/scene IDs, permanent character code, voice profile ID and revision, language, voice and derives a stable speaker identity key.
- `server/providers/speechJobExecution.ts` reserves and commits quota before provider invocation, does not refund an uncertain committed provider attempt, verifies WAV bytes again and delegates persistence.
- `server/providers/speechAssetStorage.ts` writes WAV bytes and metadata under the authenticated owner/project directory after a fail-closed project-owner callback. It protects against asset-ID collisions and rolls back a newly written binary if metadata creation fails.
- `GET /api/assets/:projectId/:assetId/download` already serves verified WAV files through owner-checked, SHA-256-checked asset downloads.
- Firestore `ProjectAsset` already permits `kind: generated_audio` and `sourceType: ai_generated`; generated output does not need the manual-upload rights attestation.

## Exact integration gaps

1. There is no authenticated speech-generation API route.
2. The speech persister currently returns only an asset ID; the caller needs the verified file name, MIME type, byte size and SHA-256 to register a `ProjectAsset`.
3. The speech persister's owner-verification callback is not yet wired to the real Firebase Admin project-owner lookup.
4. The generated asset's Firestore registration is not yet performed. It must be written under `projects/{projectId}/assets/{assetId}` with `kind: generated_audio`, `sourceType: ai_generated`, `rightsAuthorized: false`, `archived: false`, and the exact verified hash/size.
5. Speech generation is not a current text `JobType`; do not force TTS into the text-model allowlist or reuse text job billing semantics. A modality-specific job contract and durable queue/quota semantics are required before background execution.
6. No browser UI currently creates a speech request, binds the result to a scene, or plays/downloads the generated result as a registered asset.
7. No live provider request has verified Pakistani Urdu pronunciation, voice quality, consent handling, speaker stability, free-tier access or actual account entitlement.
8. The documented Gemini 3.8 TTS multi-speaker request supports exactly two speakers per request; the 8–10 character requirement therefore needs separate stable per-character voice generation or a tested multi-pass assembly strategy, not one 8–10-speaker request. The official TTS guide does not list Urdu in its page text, so Urdu language quality/support remains an unverified live acceptance gate.

## Required safe implementation sequence

1. Extend the speech asset persister result to return verified registration metadata (asset ID, file name, MIME type, byte size and SHA-256) without returning binary bytes to the browser.
2. Add a pure mapping/validation layer from speech metadata to the existing `ProjectAsset` contract. Keep `rightsAuthorized: false` and `sourceType: ai_generated`; never route generated audio through the manual upload rights checkbox.
3. Add unit tests for exact metadata mapping, identity fields, invalid hash/size, wrong owner/project, duplicate asset ID, and Firestore registration failure recovery.
4. Add an authenticated server route that derives owner identity only from the verified Firebase token, checks project ownership from Admin Firestore, validates episode/scene/character/voice-profile ownership and revision, then invokes the execution service.
5. Persist the audio file and Firestore record with explicit compensation: if Firestore registration fails, remove only the exact newly created binary and metadata after rechecking owner/project/asset identity. If cleanup fails, return a recoverable error and preserve diagnostic evidence.
6. Add a separate speech-job modality and quota accounting contract before introducing background queueing. A committed provider attempt must never be automatically replayed when its outcome is uncertain.
7. Add authenticated HTTP tests, Firestore Emulator tests, download/hash round-trip tests, and scene-binding/character voice-profile revision tests.
8. Only then expose a UI action and mark TTS available. Live Urdu quality and no-cost account eligibility remain separate acceptance gates.

## Release boundaries

- No API key, account, paid service, billing activation, or provider request was used for this plan.
- No live TTS capability is claimed.
- No image/video generation, lip-sync or persistent hosted storage is implied by this speech work.
- No merge, deployment or change to `main` is authorized by this document.

## User-required voice and daily video capacity acceptance gates

The product requirement is a genuinely no-cost workflow that can produce at least 15–20 minutes of finished drama video per day, not merely a short TTS preview. This is a release requirement, not a promise that any currently researched free provider already meets it.

### Character voice design

- Support 8–10 persistent character voice profiles.
- Gemini 3.8 TTS documentation describes two-speaker maximum per multi-speaker request. Do not send 8–10 speakers in one call; generate per-character tracks or use tested two-speaker chunks while retaining permanent character-to-voice mapping.
- Where only one suitable free base Urdu voice is available, allow carefully controlled derived variants (pitch, speaking rate, delivery/style and pauses) as a fallback, as the user accepts voices that may be somewhat similar.
- Do not represent simple pitch/rate changes as fully distinct human speakers. Evaluate each profile with side-by-side listening; if profiles are too similar or sound artificial, keep the quality gate failed.
- Store the resolved voice settings/profile revision per permanent character code and reuse the same profile in every scene and episode. Episode and scene IDs must not alter speaker identity.
- Preserve intelligibility and natural Urdu pronunciation while varying voices; avoid extreme pitch shifts or speed changes that create robotic artifacts.
- Emotional delivery (anger, sadness, happiness, crying, whispering, surprise) must be separately tested. Do not claim support for an emotion unless the provider actually renders it convincingly.

### Daily throughput and zero-cost gate

- Acceptance target: at least 15 minutes, with a stretch target of 20 minutes, of exported/finished video in a rolling day, including dialogue for the 8–10 character profiles.
- Measure the full pipeline, not TTS alone: speech generation, retries, audio persistence, scene assembly, rendering/export, and any provider daily character/request limits.
- Estimate dialogue demand using measured Urdu words-per-minute from real sample scripts; validate the provider's daily character quota against a full 15–20 minute episode-day workload plus reasonable retry headroom.
- A free preview, a small per-request character cap, or a free tier whose daily quota is below this workload does not pass.
- No credit card, paid plan, subscription, API billing, paid hosting, Firebase Blaze upgrade, or usage-based charge may be required. If a provider's terms, quota, or no-card status cannot be verified, do not enable it as the production default.
- If no verified provider and rendering route meet the entire daily target at $0, disclose the limitation and leave the production capability gated rather than silently truncating output or incurring charges.

### Required acceptance tests before calling this complete

1. Generate a representative Urdu dialogue sample for each of 8–10 character profiles and compare them by listening.
2. Reuse each profile across multiple episodes and assert the same character voice identity key and settings remain stable.
3. Check naturalness, Urdu pronunciation, intelligibility, emotional delivery and audible artifacts with human review; automated WAV validity alone is insufficient.
4. Run a measured 15-minute end-to-end export, then a 20-minute target run; record generation time, output duration, failures, retries and resource limits.
5. Confirm the daily allowance resets and is sufficient for the target workload without payment or card details.
6. Confirm a long generation resumes safely after interruption and does not duplicate dialogue or lose completed scene audio.

