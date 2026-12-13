# Dastaan Studio speech integration gates

Date: 2026-12-12
Status: partial server-side scaffolding exists; there is still no authenticated speech-generation endpoint or user-facing generation workflow. Firestore registration code exists but is not exercised by a real generation path.

## Verified building blocks

- `server/providers/ttsProvider.ts` validates request text/voice, bounds audio size, and structurally verifies returned WAV bytes. Its adapter uses the documented Gemini Interactions API through `client.interactions.create()`, with `speech_metadata` annotations, `response_format: { type: "audio" }`, `generation_config.speech_config`, and `interaction.output_audio.data`. It still requires a server-side `GEMINI_API_KEY`; no key or live Urdu generation has been tested.
- `server/providers/speechJobContract.ts` validates project/episode/scene IDs, permanent character code, voice profile ID and revision, language, voice and derives a stable speaker identity key.
- `server/providers/speechJobExecution.ts` reserves and commits quota before provider invocation, does not refund an uncertain committed provider attempt, verifies WAV bytes again and delegates persistence.
- `server/providers/speechAssetStorage.ts` writes WAV bytes and metadata under the owner/project directory after a fail-closed project-owner callback. It returns the asset ID and metadata, requires a scene ID, protects against asset-ID collisions and rolls back a newly written binary if metadata creation fails. The callback is not yet wired into a live speech-generation route.
- `GET /api/assets/:projectId/:assetId/download` already serves verified WAV files through owner-checked, SHA-256-checked asset downloads.
- `server/providers/speechProjectAsset.ts` maps validated speech metadata to `ProjectAsset` with `kind: generated_audio`, `sourceType: ai_generated`, `rightsAuthorized: false`, and scene/character binding.
- `server/providers/speechFirestoreRegistration.ts` atomically checks project, character, episode ownership and duplicate asset ID before creating the Firestore asset record. `POST /api/speech/assets/:projectId/:assetId/register` authenticates the caller and verifies stored file size/hash before invoking that registration. This is registration-only; it does not generate audio.

## Tiny Voca Urdu candidate review (2026-12-13)

- The candidate model card describes an Apache-2.0, 4.54M-parameter Urdu model with two base voices (ur_male, ur_female), 24 kHz CPU inference, and deterministic speed, pitch_shift, and seed controls. The weights are small, but PyTorch and its runtime dependencies are not; do not infer that a small checkpoint makes the full deployment lightweight.
- The Urdu frontend depends on eSpeak NG through espeakng-loader==0.2.4; eSpeak NG is GPL-3.0. The model's Apache-2.0 licence does not remove the separate phonemizer's licence obligations. Keep integration blocked until distribution/packaging compatibility is reviewed; do not silently add this dependency to the production Docker image.
- Published model-card evaluation reports held-out word error rates around 11.6–15.2% for the two voices on its test set. These are model-author evaluations, not an independent Pakistani Urdu acceptance test. Native listeners must assess Pakistani pronunciation, names, emotional delivery, and dialogue intelligibility.
- The model has only two trained speaker identities. Pitch/speed/seed variants are derived timbre adjustments, not eight to ten independently trained voices. Do not advertise ten genuinely distinct speakers.
- The model card states that Roman Urdu/Latin-script words are skipped and unknown short vowels can be mispronounced. Input normalization and Urdu-script validation are required before any generation endpoint is enabled.
## Exact integration gaps

1. There is no authenticated speech-generation API route. The existing registration route only attaches an already-persisted WAV; it cannot create one.
2. The speech persister returns an asset ID and complete metadata, including file name, MIME type, byte size and SHA-256. Its owner-verification callback still needs to be wired to a real Firebase Admin ownership lookup from the generation path.
3. The Firestore mapping and atomic registration modules exist, and the authenticated registration route checks stored-file size/hash. However, there is no generation-to-registration orchestration, no compensation cleanup if registration fails, and no end-to-end HTTP/Firestore emulator test of this route.
4. Speech generation is not a current text `JobType`; do not force TTS into the text-model allowlist or reuse text job billing semantics. A modality-specific job contract and durable queue/quota semantics are required before background execution.
5. No browser UI currently creates a speech request, binds generated audio to a scene, or exposes generation/playback as a complete workflow. Existing audio preview applies only to already-registered audio assets.
6. No live provider request has verified Pakistani Urdu pronunciation, voice quality, consent handling, speaker stability, free-tier access or actual account entitlement. The current official Gemini 3.8 TTS supported-language table does not list Urdu; do not claim official Urdu support from the general 130+ language statement. A provider clarification and real Urdu audio acceptance test are required. Provider registry correctly keeps TTS unavailable in Free Mode pending verification.
7. Gemini's documented multi-speaker request supports at most two speakers per request; the 8–10 character requirement therefore needs separate stable per-character voice generation or a tested multi-pass assembly strategy. Urdu quality/support remains an unverified live acceptance gate.
8. Scene identity is required in the speech job contract, persisted metadata, and Firestore scene/character mapping. CI run [49110943878](https://github.com/yasir101811-ai/yasir/actions/runs/49110943878) completed successfully with all 62 workflow steps passing, including TypeScript, speech identity/execution tests, browser build, Docker image build, and container `/api/health` smoke test. This is repository CI validation only; it does not verify live provider access, Urdu audio quality, free account entitlement, or production hosting.

## Required safe implementation sequence

1. Wire `createOwnerScopedSpeechAssetPersister` to a dedicated authenticated generation service that derives owner identity only from the verified Firebase token and checks project/episode/scene/character/voice-profile ownership and revision against Admin Firestore.
2. Integrate `executeSpeechJob` with that service, quota reservation/commit/release and the Gemini adapter, while preserving the rule that uncertain committed provider attempts are never replayed automatically.
3. Add compensation for the split local-file/Firestore write: if registration fails, remove only the exact newly created binary and metadata after rechecking owner/project/asset identity; retain recoverable diagnostics if cleanup fails.
4. Add a separate speech-job modality and quota accounting contract before introducing background queueing. Do not force TTS into the text-model allowlist or reuse text job billing semantics.
5. Add authenticated HTTP tests for generation and registration, Firestore Emulator tests, download/hash round-trip tests, quota failure/retry tests and scene-binding/character voice-profile revision tests.
6. Add browser UI that creates a scene-bound speech request, displays progress/errors, and exposes preview/download only after the asset is registered. Existing preview only handles already-registered audio.
7. Only then expose TTS as available. Live Urdu quality, 8–10 voice differentiation, emotion quality and no-cost account eligibility remain separate acceptance gates.

## Release boundaries

- No API key, account, paid service, billing activation, or provider request was used for this plan.
- No live TTS capability is claimed.
- No image/video generation, lip-sync or persistent hosted storage is implied by this speech work.
- No merge, deployment or change to `main` is authorized by this document.

## Scope clarification: subtitles are not required

- Subtitles and caption generation are explicitly out of scope and are not release acceptance criteria.
- Keep spoken dialogue, per-character voice identity, scene-bound audio persistence, audio/video timing, lip-sync where a verified zero-cost provider exists, and final video export in scope.
- Do not add subtitle-generation dependencies, paid services, or extra processing to the pipeline.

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


- Episode scene persistence now assigns stable `sceneId` values when saving character-reference snapshots, preserving existing valid IDs for durable speech asset binding.


## Adapter protocol correction — 2026-12-13

- The current official Gemini 3.8 TTS guide documents the JavaScript SDK through `client.interactions.create()`, with transcript text, `speech_metadata` annotations, `response_format: { type: "audio" }`, and `generation_config.speech_config: [{ voice: "Kore" }]`.
- Updated `server/providers/ttsProvider.ts` to use that documented Interactions API request/response shape and read `interaction.output_audio.data`. The previous adapter used a `generateContent` request shape that did not match the current 3.8 TTS guide.
- Added a strict allowlist for the 30 documented prebuilt voice names so unsupported labels fail locally rather than making a provider request.
- Tests now assert the documented request shape and reject unsupported voice names. This is mocked adapter validation only; no real API call or audio sample was generated.
- Official reference: https://ai.google.dev/gemini-api/docs/speech-generation (single-speaker JavaScript example, voice options and supported-language table).

## Updated Urdu and zero-cost provider evidence — 2026-12-13

- Google's current Cloud Text-to-Speech Gemini-TTS language table lists **Urdu (Pakistan, ur-PK) as Preview**. This is evidence for the Cloud Text-to-Speech Gemini-TTS product, not proof that the repository's current Gemini API Interactions adapter supports Urdu identically. A real Urdu sample on the exact adapter remains mandatory.
- Google's current Gemini 3.8 platform TTS guide documents 132 languages, but its displayed language table does not include Urdu. Do not infer Urdu support from the aggregate language count.
- Google's Cloud Text-to-Speech pricing page states Gemini 3.8 Flash TTS has **no free usage limit through December 31, 2026**. The Cloud TTS setup guide also requires billing to be enabled. This fails the user's strict no-billing/no-payment requirement for that Cloud TTS route, even if a separate API route may have different account terms.
- Therefore, do not switch the app to Cloud Text-to-Speech, enable billing, or enable AI voice generation. Keep Free Mode TTS disabled until a genuinely $0, no-card route is verified for this account and passes real Pakistani Urdu listening tests.
- Official sources: https://docs.cloud.google.com/text-to-speech/docs/gemini-tts ; https://cloud.google.com/text-to-speech/pricing ; https://docs.cloud.google.com/gemini/platform/models/text-to-speech

## Character preset-to-provider mapping — 2026-12-13

- Added a deterministic one-to-one mapping from the ten original character voice directions to ten allowlisted Gemini prebuilt voice IDs in `src/lib/characterVoiceDirections.ts`.
- Character creation now stores the provider voice ID selected by the direction preset; editing an unlocked character's direction updates its provider voice reference together with the direction. Existing profile ID/revision management remains transactional in Firestore.
- The mapping is a stable routing choice, not proof of ten distinct Pakistani Urdu speakers. The provider's Urdu language support, acoustic distinction, naturalness and no-cost account entitlement remain unverified. TTS stays disabled in Free Mode.
- CI must pass before this integration is considered validated.


## Controlled pitch variants for persistent Urdu character voices — 2026-12-13

- User-approved fallback: 8–10 character voices may be somewhat similar, but each must remain perceptibly distinct, natural, and intelligible. Do not claim ten independent human-like speakers when using derived variants.
- Preferred local candidate for pitch-controlled Urdu output: `oddadmix/tiny-voca-urdu`, whose official model card documents two Urdu base voices (`ur_male`, `ur_female`), CPU inference, and `speak_text(..., speed=..., pitch_shift=..., seed=...)`: https://huggingface.co/oddadmix/tiny-voca-urdu
- Nawa remains a possible alternative, but its model card documents two voices and speaking-pace control, not an exposed pitch-shift argument: https://huggingface.co/mahwizzzz/Nawa-TTS
- Proposed ten-profile design: assign each permanent character a base voice and conservative pitch/speed/seed settings, plus an independent delivery direction. Persist those settings with the voice profile revision and reuse them unchanged across every scene and episode. Avoid extreme pitch changes; test variants side-by-side and reject any that sound metallic, cartoonish, or reduce Urdu intelligibility.
- The tiny-voca model card reports CPU inference and 24 kHz output, but also states that Latin-script words are skipped and pronunciation relies on eSpeak NG. Its actual sound quality for conversational Pakistani Urdu, pitch-shift range, emotional delivery, throughput, and the exact runtime dependency/licence combination still require local integration and listening tests. The model has no hosted Inference Provider deployment, so do not treat a remote free endpoint as available.
- No paid API, API key, card, billing activation, or external provider call is needed for local inference. This does not establish that the app's chosen hosting environment supplies free CPU time or durable storage.
- Status: research/design only. No model weights downloaded, no adapter integrated, no audio generated, and Free Mode TTS remains disabled until end-to-end tests pass.


## Age-aware voice profile choices — 2026-12-13

- Added a persistent `voiceAgeCategory` field to character profiles: `child`, `teen`, `adult`, or `elder`. The Character Library creation form and Voice Studio editor expose explicit child and elder options with age-appropriate pitch/pace descriptions.
- Local Urdu voice settings now treat age as the dominant acoustic cue: child uses a higher pitch and slightly quicker pace; elder uses a lower pitch and measured pace; teen and adult use intermediate/neutral settings. Character-direction variation is applied conservatively on top.
- Pitch values use log-F0 units; the tiny-voca model documentation describes approximately 0.058 per semitone. Current age offsets are approximately +2.8 semitones for child and −2.6 semitones for elder before small character variation. These are initial engineering presets, not validated age-perception claims; native Urdu listening tests must tune them.
- Age category is saved to Firestore, included in duplicate-project copying, checked against an allowlist in Firestore rules, and changes increment the permanent voice profile revision. Locked character profiles remain protected by existing rules.
- The model itself is still not integrated or generating audio. The settings helper and tests do not establish actual sound quality or end-to-end synthesis. TTS remains disabled in Free Mode until model/runtime/legal and audio tests pass.



## Additional Urdu TTS candidate review — 2026-12-13

### Nawa TTS — strongest lightweight CPU candidate for a first audio proof

- The current Hugging Face model card identifies the model as MIT-licensed and documents offline ONNX CPU inference, 22.05 kHz mono output, male/female speaker selection, and adjustable speaking pace: https://huggingface.co/mahwizzzz/Nawa-TTS
- The model card reports 8.6 MB for ONNX INT8 and author-reported real-time factor 0.0093 on four threads. These are author measurements, not benchmarks on the app's target host.
- The model card reports Nawa-8M WER 12.0% / CER 3.1% on its held-out test and 4.4% CER on 100 FLEURS Urdu sentences. Its small blinded listening evaluation involved only one listener and 32 clips, with mean naturalness 3.25/5; the author notes the male voice is weaker.
- Limitations explicitly include predominantly formal/religious training data, inherited teacher pronunciation errors, short-vowel mistakes, and dropped Latin-script English words. It exposes two base speakers and pace control; the documented Python call does not expose a pitch-shift parameter.
- The model is not hosted by an Inference Provider. A local download/runtime is required. Before adoption, verify the full dependency and training-data/model lineage licensing, then test conversational Pakistani Urdu dialogue with native listeners.
- Assessment: promising low-resource CPU candidate for the first real WAV integration test, but by itself it cannot provide ten independent character identities or the requested age-based pitch controls. Any derived variants need measured listening tests and must not be represented as ten separately trained speakers.

### Ahmed Hanzala Urdu TTS / Tortoise fine-tune — not selected for initial integration

- The public repository describes Urdu Arabic-script synthesis and South-Asian accent voice cloning; its repository code is MIT-licensed: https://github.com/ahmedHanzala/urdu-tts
- The repository separately points to model weights at https://huggingface.co/zohann/urdu-tts. The repository's MIT LICENSE does not, by itself, prove that the separately hosted weights, training data, or every upstream Tortoise/DL-Art-School dependency carry compatible licenses. Those artifacts must be reviewed individually before bundling or distribution.
- The project is based on Tortoise-TTS and is a voice-cloning approach requiring reference recordings. This adds runtime/resource and consent/rights complexity; no verified CPU performance, ten-speaker output, or production deployment test has been established for this app.
- Assessment: retain as a research option only. Do not download or bundle weights until their exact license and dependency obligations are confirmed, and do not use any real person's voice without documented permission.

### Candidate decision

- For the next engineering proof, evaluate Nawa first for a small local Urdu WAV generation test because its model card explicitly documents ONNX CPU deployment and an MIT model-card license. Keep Tiny Voca as the pitch-control comparison candidate, subject to its eSpeak NG GPL-3.0 dependency review.
- Neither candidate is approved for production yet. The required proof remains: clean offline install, actual Urdu WAV generation, native Pakistani listener review of pronunciation/naturalness and child/elder variants, measurable runtime/memory on the intended free host, dependency/model/data license review, and full authenticated end-to-end integration tests.
- Keep the public Free Mode speech-generation feature disabled until every gate passes. No paid service, billing activation, API credit, music, or subtitles are to be introduced.


## Speech pipeline integration audit — 2026-12-13

A source-level trace was completed from the current provider adapter through job execution and Firestore asset registration. This is a code inspection, not a live synthesis test.

### Confirmed integration blockers

1. `server/providers/ttsProvider.ts` currently exposes only `generateGeminiSpeech`, hardcodes `gemini-3.8-flash-tts`, and accepts only the 30 Gemini prebuilt voice IDs. A Nawa or Tiny Voca runtime cannot be substituted by setting `LOCAL_TTS_PROVIDER_URL`; that variable currently changes provider status text only.
2. `server/providers/speechJobExecution.ts` imports the Gemini WAV decoder and uses it as the universal audio validator. It also records the generated provider model in persisted metadata. A local ONNX provider needs an explicit provider-neutral audio contract and its own validated output adapter.
3. `server/providers/speechProjectAsset.ts` imports `GEMINI_TTS_MODEL` and rejects any other model string during Firestore asset mapping. `speechAssetStorage.ts` and its tests also need review for provider-specific metadata assumptions before another engine can be accepted.
4. `server/providers/speechJobContract.ts` validates every requested voice against the Gemini allowlist. The persistent speaker identity key currently includes the provider voice string; migration design must ensure a stable character-to-local-speaker mapping and profile revision semantics across every episode.
5. `server.ts` imports the Firestore registration helper but does not expose an authenticated user-facing speech-generation route. The orchestration helper is tested in isolation; this does not mean the UI can request and play generated audio.
6. `server/freeTierPolicy.ts` correctly keeps `ai_voice_generation.availableInFreeMode = false`. Do not change that flag as part of adapter scaffolding.

### Required implementation sequence before enabling TTS

- Introduce a typed provider-neutral interface (provider ID, model ID, voice ID, output MIME/sample rate, generation function) and a strict allowlist for local engines. Keep Gemini disabled for this feature unless its exact zero-cost/no-card entitlement and Urdu output are independently proven.
- Implement a local Nawa ONNX adapter only after validating model and dependency artifacts, offline installation, and the actual ONNX runtime on the target free host. Normalize output to verified WAV and validate RIFF chunks, PCM format, duration, sample rate, and size before persistence.
- Make speech job validation, asset metadata, Firestore mapping, and speaker identity provider-aware without allowing clients to choose arbitrary provider/model/voice IDs. Resolve provider/voice mapping from the trusted persisted character profile.
- Wire the orchestration behind authenticated owner-scoped project/episode/scene authorization, verified voice consent, quota reservation, asset persistence, and atomic Firestore registration. Add HTTP tests for unauthorized, wrong-owner, locked-profile, stale-revision, invalid-scene, provider failure, and successful WAV playback/download paths.
- Add a user-facing generation/playback/download flow and a real sample test. Keep the feature visibly unavailable until the complete route passes end-to-end tests.
- Test ten permanent character assignments across at least two episodes, including child/elder pitch and pace variants, with native Pakistani Urdu listeners. Derived variants must not be mislabeled as ten independently trained speakers.

### Current truthful status

- Existing voice-age controls, character voice directions, stable speaker identity contract, quota helper, storage/registration helpers, and focused tests are foundations only.
- No Nawa ONNX adapter, model weights, real WAV sample, authenticated speech HTTP endpoint, or working user-facing generation/playback flow has been delivered yet.
- AI voice generation remains unavailable in Free Mode. No billing, payment, paid API, music, or subtitle feature is to be added.


## Provider-neutral speech contract scaffolding — 2026-12-13

- Added `server/providers/speechProviderContract.ts` with typed provider/model/voice identifiers, WAV MIME/sample-rate metadata, bounded Urdu text validation, a closed provider registry, and output identity checks.
- The initial policy deliberately keeps both Gemini and Nawa disabled with explicit reasons. No client-supplied provider/model/voice can become trusted merely by naming it; an adapter must match a policy entry and its approved voice list.
- Added focused tests using a test-only adapter to verify disabled-by-default behavior, strict provider/model/voice allowlisting, adapter capability matching, and output metadata binding.
- This is an isolated contract foundation. The existing Gemini-bound generation, storage, Firestore mapping and job contract have not yet been migrated to it; no Nawa adapter, model weights, real WAV, endpoint, or playback UI is included.
- Free Mode TTS remains disabled. No billing, paid API, music, subtitles, merge, or deployment changes were made.


## Provider-neutral WAV validation extraction — 2026-12-13

- Extracted bounded RIFF/WAVE parsing and audio-size limits into `server/providers/speechWav.ts`, independent of any TTS provider.
- Gemini's existing `decodeVerifiedWav` export remains as a compatibility re-export, so existing callers and tests retain the same validation behavior.
- Speech job execution and owner-scoped audio persistence now depend on the shared WAV validator rather than importing it from the Gemini adapter.
- Added focused tests for valid PCM WAV, invalid base64, invalid RIFF/WAVE headers, mismatched RIFF length, and missing audio data; registered the test in package scripts and CI.
- This is a validation-layer decoupling only. Audio storage metadata and Firestore registration still enforce Gemini model identity; no new provider has been enabled and no Nawa runtime or audio generation has been integrated.

## Provider-bound speaker identity and persisted asset metadata (2026-12-13)

- Speech job requests now resolve an explicit trusted provider/model pair. The currently executable contract allowlists only the existing Gemini model; Nawa and unknown model IDs are rejected.
- The permanent speaker identity hash includes provider ID and model ID in addition to character code, voice-profile ID/revision, voice ID, and language. Episode and scene IDs remain excluded so a locked character voice remains stable across the series.
- Owner-scoped WAV sidecars now record provider ID and model ID. Persistence and Firestore ProjectAsset mapping revalidate those values and recompute the identity hash before registration.
- Regression fixtures cover provider/model metadata persistence and rejection of unapproved provider/model requests.
- This is metadata/validation integration only. It does not enable Free Mode speech generation, add a Nawa runtime, or establish real Urdu speech output. Existing Gemini-only execution remains the sole approved backend, and it remains disabled for Free Mode pending verified zero-cost access and end-to-end Urdu acceptance.


## Execution-time provider/model metadata binding — 2026-12-13

- The speech job execution boundary now verifies the persisted provider ID and model ID against the validated request, in addition to character, scene, profile revision, voice, WAV size, and file integrity metadata.
- It also verifies the stored model string equals the validated request model, preventing a persistence implementation from returning a different generated model while copying the requested provider/model IDs into sidecar metadata.
- Added regression cases for a mismatched provider ID, mismatched model ID, and generated audio reporting a different model.
- These checks harden the isolated execution helper; they do not create a user-facing generation route or activate any provider. Free Mode voice generation remains disabled, and real Urdu audio remains unverified.


## Verify actual WAV sample rate, not adapter claims — 2026-12-13

- Added a WAV metadata reader that first runs the complete RIFF/WAVE structural validator, then extracts the sample rate and audio format from the actual fmt chunk.
- Provider-neutral output validation now compares the actual WAV sample rate with the approved adapter capability. A provider cannot pass by merely reporting the expected sample rate in JSON while returning audio encoded at a different rate.
- Added a regression test using a valid WAV encoded at 8 kHz while the test adapter claims 22.05 kHz; the output is rejected. The provider-neutral contract test is now included in the CI workflow.
- This is an integrity safeguard only. No local speech model is installed or enabled, and Free Mode voice generation remains unavailable until licensing, target-host runtime, real Pakistani Urdu samples and end-to-end authorization/playback all pass.


## Reject malformed voice-style input before provider work — 2026-12-13

- Request validation now rejects a non-string style value with a controlled validation error instead of allowing an untrusted runtime value to cause a TypeError.
- Added regression coverage for non-text style values and styles longer than the then-configured 200-character limit.
- This validation change does not enable a speech provider or change Free Mode availability.


## Enforce consistent dialogue WAV layout — 2026-12-13

- Provider-neutral speech output now requires mono audio so dialogue assets have a consistent channel layout across scenes and episodes.
- IEEE-float WAV output is accepted only with 32-bit samples; PCM remains subject to the structural WAV validator.
- Added regression cases for stereo dialogue output and malformed 16-bit IEEE-float output. These checks do not represent an actual provider run or a generated Urdu sample.


## Expand voice direction detail — 2026-12-13

- Increased the provider-neutral voice `style` / delivery-direction limit from 200 to 1,000 characters so a character can carry fuller guidance for tone, emotion, pacing, pauses, and pronunciation.
- Added boundary tests confirming a 1,000-character direction is accepted and 1,001 characters are rejected. Non-text style values remain rejected.
- This is an input-capacity change only; it does not enable a speech engine or prove that a provider follows every direction. Free Mode TTS remains disabled.

## Character pitch editor integration boundary — 2026-12-13

- The character editor persists a base voice ID (`ur_male` or `ur_female`), pitch offset in semitones, playback rate, and voice-profile revision. The editor's sample tester applies pitch/rate locally to an audio file explicitly selected by the user.
- The sample tester does not synthesize speech from dialogue text and does not automatically intercept or post-process speech-job output. Saving character settings alone therefore does not yet apply those settings to every generated scene/episode audio asset.
- The current speech job contract remains Gemini-only and does not carry the character pitch/rate fields into provider execution or a post-processing stage. The Nawa adapter exists as isolated runtime code but is not approved/enabled in Free Mode.
- Required integration before describing character voice settings as automatic: resolve the locked character profile on the trusted server; include the selected base voice and bounded pitch/rate in the authorized job; apply deterministic audio processing to the generated WAV before persistence; bind the processed WAV hash and profile revision to the asset; and test two characters across multiple scenes/episodes for stable identity and settings.
- Until that integration and end-to-end audio checks pass, describe the current editor accurately as per-character settings storage plus a manual local audio-sample processor. Free Mode TTS remains disabled.


## Nawa container runtime smoke-test result — 2026-12-13

- CI run [49146502246](https://github.com/yasir101811-ai/yasir/actions/runs/49146502246) completed successfully: all 71 workflow steps passed, including the bounded voice-audio processor tests, browser build, deployment container image build, and container health smoke test.
- The deployment-container smoke test installed/loaded the Nawa runtime and model artifacts, generated a real WAV output for the Urdu female speaker and a real WAV output for the Urdu male speaker, and verified both WAV files. This establishes that both Nawa speaker paths execute inside the CI deployment image; it is stronger than adapter-only mocked tests.
- This smoke test does not establish native-listener acceptance, Pakistani Urdu pronunciation quality, emotional delivery, long-form stability, ten distinct speaker identities, or a working character-to-scene UI workflow. The CI WAVs were not approved through a human listening test.
- The existing generation job, authorization and persistence path remains Gemini-bound; the Nawa runtime smoke test does not mean Nawa is wired into that path. In particular, the character editor stores `ur_male` / `ur_female`, while the current job contract and authorization compare Gemini voice IDs. A trusted base-voice/provider-speaker mapping and provider-neutral job/persistence path are still required.
- Do not enable Free Mode TTS or claim end-to-end scene dialogue generation on the basis of this container smoke test. Keep it disabled until the profile mapping, pitch/rate processing before persistence, owner/consent/scene authorization, asset registration/playback, and native Pakistani Urdu listening acceptance all pass.
