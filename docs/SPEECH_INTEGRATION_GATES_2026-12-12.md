# Dastaan Studio speech integration gates

Date: 2026-12-12
Status: integration plan only; no live speech endpoint or Firestore registration has been enabled.

## Verified building blocks

- `server/providers/ttsProvider.ts` validates request text/voice, bounds audio size, and structurally verifies returned WAV bytes. The Gemini Interactions adapter requires a server-side `GEMINI_API_KEY`; no key or live Urdu generation has been tested.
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
