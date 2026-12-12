# Dastaan Studio — Production Readiness Audit

Audit date: 2026-12-11  
Repository: `yasir101811-ai/yasir`  
Base commit reviewed: `c70b70a60c65791cb19f6f471a9346d2ed15cf69`  
Scope: static source inspection of the existing default-branch implementation. This is not a live browser or deployment test.

## Confirmed findings

### P0 — Long stories were silently truncated before the audit-branch mitigation

**Baseline evidence (before the audit-branch change):** `server/jobStore.ts` used `.slice(0, 100000)` in both `full_story_analysis` and `episode_plan`, while the story editor and Firestore project update allow up to 180,000 characters.

**Current audit-branch mitigation:** Both silent slices have been removed. A shared guard now rejects automatic story-analysis and episode-planning jobs above 100,000 characters before queueing/quota consumption, checks retries before charging quota, and guards old persisted jobs in the worker.

**Impact:** A user can save a story longer than 100,000 characters, submit it, and receive an apparently successful analysis/episode plan that omitted the end of the story. This violates the requirement to analyze the complete original story.

**Remaining remediation:** Implement and test a complete chunked-analysis pipeline up to the editor's 180,000-character limit. Preserve paragraph/scene boundaries, chronological chunk indices, extract chunk-level facts, reconcile entities/character IDs across chunks, and synthesize from every chunk. The current safe rejection limit is a temporary mitigation, not full feature completion.

### P0 — AI quota is consumed before provider eligibility is known

**Evidence:** `server/jobStore.ts`, `enqueueJob` calls `consumeUserQuota(input.ownerId)` before the queued worker invokes `executeFreeTierGeneration`. The worker later calls Gemini and can fail with a 403 Free Tier not available error.

**Impact:** A project with a configured but ineligible Gemini key can spend the app's daily request allowance on jobs that cannot run. The estimate endpoint also reports `eligibleOnFreeTier: true` based on the model allowlist, not the project's actual provider entitlement.

**Required remediation:** Separate model allowlisting from project/provider eligibility. Run a safe provider readiness check before charging the app's quota, cache readiness briefly to avoid repeated probe calls, and make estimates say eligibility is unverified until confirmed. A blocked provider must not consume the user's application quota.

### P0 — Firestore security test file does not execute Firestore rules

**Evidence:** `firestore.rules.test.ts` exports a static array of 12 named cases and only asserts that the array length is 12. It does not import Firebase Rules Unit Testing, initialize an emulator, create authenticated/unauthenticated contexts, perform Firestore reads/writes, or assert allow/deny outcomes.

**Impact:** The repository status document says 12 security invariants were verified, but the checked-in test file only verifies that 12 case descriptions exist. This is not evidence that the deployed Firestore rules enforce those cases.

**Required remediation:** Add actual emulator-backed tests using `@firebase/rules-unit-testing` and the Firestore emulator. Exercise each case against the rules, include both expected-allow and expected-deny controls, and report test results only after the emulator suite executes. Until then, classify the security rules as source-reviewed but not behaviorally verified.

### P1 — Provider "connected" status previously meant only "URL/key configured" (mitigated in audit branch)

**Baseline evidence:** Before the audit-branch change, `server/providers/providerRegistry.ts` set Gemini connected from presence of `GEMINI_API_KEY`, and local media providers connected from presence of their endpoint environment variable. Diagnostics treated non-text connected providers as `pass` without an actual request/health check.

**Current audit-branch mitigation:** The provider registry now separates `configured` from `connected`, and synchronous status remains unverified until an actual diagnostic test. The settings UI differentiates verified, configured-but-unverified, and not-configured states.

**Impact:** A malformed, unreachable or incompatible local endpoint can appear healthy merely because its environment variable is set. A Gemini key can appear connected while its project is not eligible for the selected free model.

**Remaining remediation:** Add bounded provider-specific reachability and generation tests where supported, then mark a provider verified only after a real successful test. Do not send paid requests or auto-enable billing during checks.

### P1 — Persistent jobs and media are stored on the application server's local disk

**Evidence:** `server/jobStore.ts` persists jobs to `data/jobs.json`; `server.ts` stores uploaded assets under `data/assets`.

**Impact:** This is disk-backed persistence, not automatically durable cloud storage. On a hosting environment with ephemeral filesystems, redeploys/restarts or instance replacement can lose jobs and media. The current diagnostics checks local write/read, not survival across redeploys.

**Required remediation:** Document the hosting persistence assumption. For deployment, use a genuinely available persistent volume or an authorized free-tier storage backend, with ownership checks and tested restore. Do not claim durable cloud media storage based only on local disk writes.

### P1 — Gemini model availability is not established for every allowlisted model

**Evidence:** `server/providers/providerRegistry.ts` probes only `gemini-4-hydrogen`; `server/freeTierPolicy.ts` and the story UI also allow `gemini-3.5-flash-lite`.

**Impact:** The second model is selectable and allowlisted without evidence in this repository that this exact model was successfully called for this project.

**Current mitigation:** `gemini-3.5-flash-lite` has been removed from the selectable Free Mode allowlist, feature defaults, provider status text, and model pickers until its exact project entitlement can be tested. The old identifier remains accepted in historical Firestore record schemas and TypeScript persisted-record types so existing records can still be read. A focused test now asserts that the unprobed model and paid models are rejected by the server policy. 

**Remaining remediation:** Test `gemini-4-hydrogen` against the actual project credentials without billing, and keep local-LLM selection conditional on a reachable, compatible endpoint.

## Positive findings observed in source

- The application is an existing React/Vite/Express/Firebase project; no need to create a second app.
- Story editor and file upload are separate methods feeding the same story text state.
- TXT/DOCX/readable-PDF extraction is implemented; scanned PDFs are not falsely treated as OCR'd.
- Individual asset downloads and optional flat ZIP export are implemented in the UI/server.
- Paid-only model blocking and authenticated server endpoints are present.
- Video/image/TTS/lip-sync are not faked as generated media when no provider is available.

## Additional source changes made on the audit branch

- Added a defensive story-length check for automatic full-story analysis and episode planning. New over-limit jobs are rejected before they are queued or consume the app's daily quota; retry requests are also rejected before another quota charge. A worker-side guard marks any previously persisted over-limit job as failed rather than silently analyzing a truncated prefix.
- Removed the `slice(0, 100000)` truncation from both AI prompt paths. The temporary 100,000-character limit remains; full chunked analysis for stories up to the editor's 180,000-character limit is still NOT implemented. The error message explicitly explains this limitation and preserves the manual workflow.
- Updated provider settings UI to show `VERIFIED CONNECTED`, `CONFIGURED · NOT VERIFIED`, or `NOT CONFIGURED`.
- Updated Free Mode UI to clarify that the model list is a policy allowlist, not evidence that every model is available to the current project.
- Extracted the automatic story-length rule into `server/storyLimits.ts` and added focused boundary tests in `server/storyLimits.test.ts` for the exact 100,000-character limit, over-limit rejection, both automatic job types, manual job exemption, and fallback to Story Bible text.
- Added the `npm run test:story-limits` command. The test file is committed and the current branch's Firestore Emulator suite has since executed successfully in GitHub Actions (latest verified runs are recorded in `PROJECT_STATUS.md`).


- Updated provider status metadata to distinguish `configured` from `connected`. Merely setting a Gemini key or local endpoint no longer marks that provider as connected; the UI/API status now explicitly says that reachability and compatibility have not been tested. This is a reporting correction, not a live provider test.
- This was an initial audit-time observation and is superseded: `.github/workflows/browser-app-checks.yml` now runs TypeScript, focused unit suites, Firestore Emulator rules tests, and the Vite production build. The latest push and PR runs both passed on commit `4814cd8f9eeffc01b88ca182c83a2bda4a7bd0b2` (run IDs `48777832863` and `48777840907`).

## Further safeguards added after the initial audit

- Story create/update now rejects Original Story above 180,000 characters and Story Bible above 50,000 characters rather than silently slicing the saved source. Automatic AI analysis still rejects above 100,000 until full chunking is implemented.
- Jobs and quota JSON now fail closed on malformed/unexpected structures; writes use unique same-directory temp files, fsync and atomic rename. Startup reconciles orphaned quota reservations against persisted jobs before opening the API, and avoids automatically replaying jobs whose quota was already committed.
- Locked character records are now protected by Firestore rules: identity fields and primary reference are immutable while locked; additional angles are append-only; narrative relationship/development fields remain editable. Emulator tests verify allow/deny behavior.
- AI job payloads and prompts now carry the full character identity/voice/reference context and instruct all planning/script jobs to preserve locked character identity across scenes and episodes. The character editor disables locked fields until the user explicitly unlocks the record.
- Firestore connectivity diagnostics now report network/configuration failures instead of treating arbitrary errors as a successful connection.

See `docs/LOCAL_STORAGE_SAFETY.md`, `docs/QUOTA_ACCOUNTING.md`, and `docs/CHARACTER_IDENTITY_CONTINUITY.md` for implementation details and limitations.

## Verification boundary

The audit branch now has successful GitHub Actions runs on commit `4814cd8f9eeffc01b88ca182c83a2bda4a7bd0b2` (push run `48777832863`; PR run `48777840907`). These execute the repository's TypeScript checks, focused unit suites, Firestore Emulator rules tests, and Vite production build. CI does not verify the currently deployed browser application, deployment of rules to the user's live Firebase project, secrets, Gemini entitlement, durable hosting storage, or real image/video/voice output.

## Recommended implementation order

1. Keep the current explicit 100,000-character automatic-analysis rejection (no silent truncation); implement full source-preserving chunk orchestration and reconciliation up to 180,000 characters only after per-provider-call quota metering is safe.
2. Prevent quota consumption for providers/models that fail readiness checks.
3. Make provider diagnostics distinguish configured from actually tested.
4. Verify/remove untested Gemini model IDs.
5. Make deployment storage durability explicit and test persistence across restart/redeploy.
6. Re-run build, rules, extraction, job, auth, download, and live provider tests; update `PROJECT_STATUS.md` only with observed results.
