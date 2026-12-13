## Latest engineering update — 2026-12-13 (persistent provider voice identity guard)

- Added deterministic provider voice references for all ten character voice-direction presets. Character creation saves the mapped provider voice; editing an unlocked character's direction updates the provider reference with the direction while preserving the transactional voice-profile revision mechanism.
- Hardened server-side speech asset registration: the registered WAV's provider voice must exactly match the trusted Firestore character profile's `voiceProviderRef`, in addition to the existing character code, voice profile ID/revision, consent, scene membership, owner, project, episode, and WAV integrity checks. A mismatched voice is rejected.
- Added a regression test for a provider voice mismatch.
- CI run [#1502](https://github.com/yasir101811-ai/yasir/actions/runs/49111671872) had completed steps 1–36 successfully when inspected; Firestore emulator and later checks were still running. This run tests the earlier voice-mapping/documentation commit, not the latest guard.
- CI run [#1503](https://github.com/yasir101811-ai/yasir/actions/runs/49111825755) was pending for the latest server guard and regression test; no success is claimed yet.
- These are code and mocked-test safeguards only. No live Urdu TTS, real acoustic distinction, free account entitlement, or complete audio/video workflow has been verified. Speech generation remains unavailable in Free Mode.
- PR #1 remains Draft and unmerged; `main` untouched. No paid service, billing activation, merge, or deployment.

---

## Latest verification — 2026-12-12 (CI #1422: async job-route error handling)

- Tested commit: `aec2fbc4b11001c46ec571743611589b1a90ad47` on `audit/production-readiness-2026-12-11`.
- GitHub Actions run [49007878251](https://github.com/yasir101811-ai/yasir/actions/runs/49007878251) completed with conclusion **success**: all **59 substantive workflow steps passed, 0 failed**.
- The run includes type-checking; mocked Gemini TTS adapter and speech-job contract tests; quota/WAV execution and owner-scoped speech persistence tests; story chunking, ordered worker and recovery; quota ledger and retry policy; Firestore Emulator security rules; character identity/reference continuity; ZIP/media integrity; owner-scoped job and asset HTTP authorization; browser build; Docker image build; and a running-container `/api/health` smoke test.
- The tested changes include Express async error forwarding for job routes and an HTTP regression test for a rejected job-list read.
- This is repository CI verification only. It does not verify live Urdu TTS, actual image/video generation, lip-sync, authenticated Chrome acceptance, or durable storage across host replacement/redeploy.
- PR #1 remains open and Draft; `main` remains untouched. No merge, deployment, billing activation, or paid service use occurred.
- Release state remains **NOT READY FOR PRODUCTION**.

---

## Latest verification — 2026-12-12 (CI #1419: complete Docker runtime check)

- Tested commit: `e036b98b0183a85a11af93c69e33b2099339fc50` on `audit/production-readiness-2026-12-11`.
- GitHub Actions run [49007314771](https://github.com/yasir101811-ai/yasir/actions/runs/49007314771) completed with conclusion **success**: **62/62 workflow steps passed, 0 failed**.
- The run includes the actual Job API HTTP owner-enforcement tests, Firestore Emulator security rules, character identity/reference checks, ZIP restore/media integrity, Browser Build, Docker image build, and a running Docker container `/api/health` smoke test. The runtime health test passed with strict Free Mode and public-response privacy assertions.
- This is repository CI verification only. It does not verify live Urdu TTS, actual image/video generation, lip-sync, authenticated Chrome acceptance, or durable storage across host replacement/redeploy.
- PR #1 remains open and Draft; `main` remains untouched. No merge, deployment, billing activation, or paid service use occurred.
- Release state remains **NOT READY FOR PRODUCTION**.

---
## Latest verification — 2026-12-12 (CI #1417: health endpoint privacy)

- Tested commit: `55342bd7303b965f7a0bbf8516654accd8f979e6` on `audit/production-readiness-2026-12-11`.
- GitHub Actions run [49006935613](https://github.com/yasir101811-ai/yasir/actions/runs/49006935613) completed with conclusion **success**: **62/62 workflow steps passed, 0 failed**.
- The run includes TypeScript, Gemini TTS adapter and speech-contract tests (mocked; no live provider request), story analysis/chunk worker/quota/recovery tests, Firestore Rules lint and emulator tests, character identity/reference safeguards, ZIP restore/media integrity, project/job/export HTTP authorization, storage safety diagnostics, Browser Build, Docker image build, and a running-container `/api/health` smoke test.
- The public health response is restricted to operational status and non-sensitive Free Mode policy; Gemini key presence and Firebase/Firestore identity details are not exposed.
- This is repository CI verification only. It does not verify live AI provider entitlement, real Urdu TTS generation, automated image/video generation, lip-sync, authenticated Chrome acceptance, or durable storage across host replacement/redeploy.
- PR #1 remains open and Draft; `main` remains untouched. No merge, deployment, billing activation, or paid service use occurred.
- Release state remains **NOT READY FOR PRODUCTION**.

---

## Latest verification — 2026-12-12 (CI #1383: TTS adapter + Docker health)

- Tested commit: `bbfdaa68811c13d3a6f501285c93a7257883826f` on `audit/production-readiness-2026-12-11`.
- GitHub Actions run [48994286400](https://github.com/yasir101811-ai/yasir/actions/runs/48994286400) completed with conclusion **success**: **54/54 workflow steps passed, 0 failed**.
- The run includes TypeScript, provider availability reporting, validated Gemini TTS adapter tests (mocked SDK; no live provider call), API parsing, Firestore rules lint/emulator tests, story/job/quota/recovery tests, character identity and ZIP/media integrity tests, Browser Build, Docker image build, and a running-container `/api/health` smoke test asserting strict Free Mode flags.
- TTS remains an adapter only: no authenticated speech endpoint, persisted speech job, UI workflow, or real Gemini audio generation has been integrated or tested. Urdu speech quality/support and stable voice identity remain unverified.
- Docker smoke testing verifies the container starts and health endpoint responds; it does not prove persistent cloud storage, multi-instance durability, or production hosting.
- PR #1 remains open and Draft; `main` remains untouched. No merge, deployment, billing activation, or paid service use occurred.
- Release state remains **NOT READY FOR PRODUCTION**.

---

## Latest verification — 2026-12-12 (strict Free Mode container health assertions)

- Tested commit: `71514f5ba2c5ec12cdb1bc194a2bcdb52e97abb8` on `audit/production-readiness-2026-12-11`.
- GitHub Actions run [48992358996](https://github.com/yasir101811-ai/yasir/actions/runs/48992358996) completed with conclusion **success**: all **52 substantive workflow steps passed, 0 failed** (the GitHub job display includes an additional final bookkeeping step).
- The running Docker container health smoke test now asserts `ok: true`, the expected API service name, `freeMode: true`, `paidFeaturesEnabled: false`, and a non-empty model allowlist. Docker image build and this runtime assertion both passed.
- This remains repository CI only. It does not verify live AI-provider entitlement, automated image/video generation, Urdu TTS, lip-sync, authenticated Chrome acceptance, or durable hosting across redeploys.
- PR #1 remains open and Draft; `main` remains untouched. No merge, deployment, billing activation, or paid service use occurred.
- Release state remains **NOT READY FOR PRODUCTION**.

---

## Latest verification — 2026-12-12 (Docker container health smoke test)

- Tested commit: `5c55d9c1af9e26c74fdf5d4c33aec003ff225797` on `audit/production-readiness-2026-12-11`.
- GitHub Actions run [48969840018](https://github.com/yasir101811-ai/yasir/actions/runs/48969840018) completed with conclusion **success**: **46/46 workflow steps passed, 0 failed**.
- This run verifies TypeScript, API response parsing, Google Sign-In error guidance, Firestore Rules lint and emulator tests, story limits/chunking/analysis worker/recovery/quota tests, character reference and identity integrity, ZIP export/restore and media safety, asset filesystem/deletion safeguards, storage path/single-instance/durability diagnostics, browser production build, Docker image build, and a running-container `/api/health` smoke test.
- The latest UI localization commit also updates Jobs & Files job, retry, cancel, and download feedback in Urdu.
- This is repository CI verification only. It does not publish a live website or verify authenticated Chrome acceptance, live Firebase configuration, actual AI provider entitlement, or durable free hosting.
- PR #1 remains open and Draft; `main` remains untouched. No merge, deployment, billing activation, or paid service use occurred.
- Automated image/video generation, Urdu TTS, and lip-sync providers remain unconnected. Current media workflow uses prompts/scripts and manual uploads.
- Release state remains **NOT READY FOR PRODUCTION** until the external release gates below are completed.

---

# Dastaan Studio — Current Verified Status

Last updated: 2026-12-12
Release state: **NOT READY FOR PRODUCTION**
Operating constraint: **Strict Free Mode** — no paid API usage, billing activation, credit card, or Firebase Blaze upgrade.
Delivery target: **Chrome browser only** on desktop/laptop and mobile. No PWA install flow, APK, or desktop installer.

## Latest verification — 2026-12-12 (project media deletion safety)

- Tested commit: `215ceb71ea8c5b7a54daed8e60b7205928c7a578` on `audit/production-readiness-2026-12-11`.
- GitHub Actions run [48943953148](https://github.com/yasir101811-ai/yasir/actions/runs/48943953148) completed with conclusion **success**: **47/47 workflow steps passed, 0 failed**.
- The run includes TypeScript, API response and Google sign-in error tests, Firestore Rules lint and emulator tests, story-analysis/chunk-worker/quota/recovery tests, character identity/reference integrity, ZIP restore/media integrity, duplicate-project safety, owner-verified asset deletion, storage path and single-instance safeguards, browser production build, Docker image build, and a running-container `/api/health` smoke test.
- Firestore Emulator tests now verify asset records cannot be deleted before owner archiving, other users cannot archive/delete the asset, and the owner can delete the record after archiving.
- Project deletion now removes each media binary through the authenticated owner-verified API before deleting its Firestore asset record; a failed file verification/deletion stops project deletion so the project remains available for retry.
- This is repository CI verification only. It does not publish a live website or verify authenticated Chrome acceptance, the user's live Firebase configuration, actual AI provider entitlement, or durable free hosting.
- PR #1 remains open and Draft; `main` remains untouched. No merge, deployment, billing activation, or paid service use occurred.
- Automated image/video generation, Urdu TTS, and lip-sync providers remain unconnected. Current media workflow uses prompts/scripts and manual uploads.
- Release state remains **NOT READY FOR PRODUCTION** until the external release gates below are completed.

---

# Dastaan Studio — Current Verified Status

Last updated: 2026-12-12
Release state: **NOT READY FOR PRODUCTION**
Operating constraint: **Strict Free Mode** — no paid API usage, billing activation, credit card, or Firebase Blaze upgrade.
Delivery target: **Chrome browser only** on desktop/laptop and mobile. No PWA install flow, APK, or desktop installer.

## Latest verification — 2026-12-12 (API response parser CI)

- Branch: `audit/production-readiness-2026-12-11`.
- Tested commit: `12c2f9adb8a2003c4b8175a73f7aee12b831db4c`.
- GitHub Actions run [48940791433](https://github.com/yasir101811-ai/yasir/actions/runs/48940791433) completed with conclusion **success**.
- All workflow steps passed, including TypeScript, the newly wired API response parsing test, Firestore Rules lint/emulator tests, story analysis/chunk worker/quota/recovery tests, character identity/reference checks, ZIP restore/media safety checks, browser production build, Docker image build, and the running-container `/api/health` smoke test.
- The API parser tests cover valid JSON, structured HTTP errors, non-JSON server responses, malformed JSON, and empty successful responses.
- This is repository CI verification only. It does not publish a live website or verify authenticated Chrome acceptance, the user's live Firebase configuration, AI provider entitlement, or durable free hosting.
- PR #1 remains open and Draft; `main` remains untouched. No merge, deployment, billing activation, or paid service use occurred.
- Automated image/video generation, Urdu TTS, and lip-sync providers remain unconnected. Current video/audio production remains prompt/script preparation plus manual media uploads.
- Release state remains **NOT READY FOR PRODUCTION** until the external release gates below are completed.

---

Last updated: 2026-12-12
Release state: **NOT READY FOR PRODUCTION**
Operating constraint: **Strict Free Mode** — no paid API usage, billing activation, credit card, or Firebase Blaze upgrade.
Delivery target: **Chrome browser only** on desktop/laptop and mobile. No PWA install flow, APK, or desktop installer.

## Latest verification update — 2026-12-12 (commit 154fa20)

- GitHub Actions run [48937953162](https://github.com/yasir101811-ai/yasir/actions/runs/48937953162) completed with conclusion **success** on commit `154fa20d9abd661e752597bb1bda67c37b0a3a8e`.
- Workflow steps: **45 successful, 0 failed**; TypeScript, Firestore Rules lint/emulator tests, story analysis and quota/recovery tests, character identity/reference checks, ZIP restore/media safety checks, browser production build, Docker image build, and running-container `/api/health` smoke test passed.
- The Firebase Auth state-listener error path in this commit clears the user, surfaces an auth error, and marks auth initialization complete instead of leaving the UI waiting indefinitely.
- This is CI verification only. It does not publish a live website or verify authenticated Chrome acceptance, the user's Firebase project/domain/rules, AI provider entitlement, or durable free hosting.
- PR #1 remains open and Draft; `main` remains untouched. No merge, deployment, billing activation, or paid service use occurred.
- Release state remains **NOT READY FOR PRODUCTION** until the external release gates below are completed.

---

## Latest verification update — 2026-12-12
## Latest verification update — 2026-12-12 (CI refresh)

- Latest CI run `48932431065` completed successfully on documentation commit `f5db520e058a8ad85702908336b700c99bdec34e`: **44/44 workflow steps passed**.
- The run includes application type-checking, Firestore rules lint and emulator tests, story analysis/chunk worker/quota/recovery tests, character identity/reference integrity, ZIP restore, media ownership/deletion checks, browser production build, Docker image build, and the running-container `/api/health` smoke test.
- This is CI verification only; it does not constitute live Chrome acceptance, live Firebase account validation, free AI-provider entitlement, durable hosting, or a published website.
- PR #1 remains open and Draft; `main` remains untouched. No merge, deployment, billing activation, or paid service use occurred.
- Release state remains **NOT READY FOR PRODUCTION** until the external release gates below are completed.


- The latest branch CI run `48931787469` completed successfully on commit `b0d9a10a673d56661a3bb2582677c2e18a4c2a52`: **44/44 workflow steps passed**.
- This run includes the dedicated Firestore Security Rules lint step, TypeScript, all configured story/quota/recovery/identity/ZIP/media security tests, browser production build, Docker image build, and a running-container `/api/health` smoke test.
- This verifies the tested repository commit and container startup in CI only. It does not publish a live website, verify a user's Firebase account, prove provider free-tier entitlement, or establish durable production storage.
- PR #1 remains open and Draft; `main` is untouched and no deployment or paid service has been activated.
- Release state remains **NOT READY FOR PRODUCTION** until the external acceptance and hosting gates below are completed.

## Current verified checkpoint

- Active branch: `audit/production-readiness-2026-12-11`; verified code head before this documentation refresh: `754136d60926238d84ac681413e1a00a0581e256`.
- Draft PR #1 remains open and unmerged. `main` is untouched. No deployment has been performed.
- CI run `48930991468` passed on that exact code head: all 40 workflow steps succeeded, including TypeScript, story analysis/worker/quota/recovery tests, Firestore Emulator security rules, character reference/identity continuity, export integrity, ZIP restore validation, owner-verified asset deletion and HTTP mapping, production browser build, Docker image build, and a running-container `/api/health` smoke test.
- ZIP restore verifies paths, expanded sizes before decompression, manifest coverage, SHA-256, project metadata, and media. Failure cleanup attempts owner-verified media deletion, Firestore asset metadata deletion, and partial-project deletion; cleanup failures are reported.
- ZIP restore now temporarily creates restored characters unlocked, rebinds verified primary/additional reference assets and hashes, then reapplies the original identity lock. Firestore Emulator tests cover primary-reference restoration before locking and reject changing the primary reference after lock.
- Additional character reference SHA-256 metadata is now persisted by the client service and permitted by Firestore rules. Locked character additional reference IDs remain append-only. Client and server reference-binding code validate hashes before use.
- Full-story AI analysis is integrated through a persisted sequential worker for up to 180,000 characters (up to 16 chunks) with per-attempt quota reservations, ordered merge, and recovery tests. Single-call episode planning remains capped at 100,000 combined source characters. Real-provider semantic continuity is not established.
- Stored character identity uses permanent IDs, locked face/hair/age/build traits, reference IDs/hashes, and per-scene bindings. Tests protect stored identity; they do not prove that generated media will preserve a face.
- Repository CI is not live browser acceptance. No authenticated desktop/mobile Chrome pass has been demonstrated.

## Remaining release blockers — external access or explicit decisions required

1. **Authenticated browser acceptance:** Sign-in, TXT/DOCX/PDF import, exact text preservation, save/reload, character references, episode editing, media upload/download, JSON/ZIP restore, and rollback must be tested in Chrome desktop and mobile using the user's authorized Firebase account.
2. **AI provider entitlement:** Actual free-tier Gemini access must be tested with the user's existing credentials only. The app's model allowlist is not proof of account access. Do not activate billing or paid fallbacks.
3. **Free durable hosting:** No host has been selected and verified that satisfies zero-cost, HTTPS, durable storage, and the app's local persistent-storage requirements. Ephemeral storage is not acceptable.
4. **Live Firebase configuration:** Admin credentials, authorized HTTPS domain, deployed Firestore rules, persistent-volume restart, and backup/restore remain unverified.
5. **Automated media generation:** Image/video generation, Urdu TTS, and lip-sync providers are not connected. Current workflow uses prompts/scripts plus manual MP4/WAV/MP3 uploads.
6. **Release authorization:** Keep PR #1 Draft and unmerged. Do not merge or deploy without explicit user approval after all external gates pass.

## Non-negotiable limitations

- Strict zero-cost mode remains in force: no paid APIs, subscriptions, billing activation, credit card, paid hosting, or Firebase Blaze.
- Jobs, quota, and media currently use local storage safeguards and one server process. Durable redeploy behavior, cross-file transactions, and multi-instance operation are not established.
- No live website URL exists. Docker smoke testing ran only inside GitHub Actions and did not publish the service.
- The app is not production-ready until the external release gates above are verified.

## Verified CI evidence

- Workflow: `Browser App Checks`
- Run: https://github.com/yasir101811-ai/yasir/actions/runs/48930991468
- Tested commit: `754136d60926238d84ac681413e1a00a0581e256`
- Result: **40/40 workflow steps successful**, including Docker build and running-container health check.
- Draft PR: https://github.com/yasir101811-ai/yasir/pull/1

## Change-control

- Keep work on `audit/production-readiness-2026-12-11`.
- Keep `main` untouched until all release gates pass.
- Keep PR #1 Draft; merging and deployment require explicit user approval.


Last updated: 2026-12-11 (deployment container smoke test verified)
Release state: **NOT READY FOR PRODUCTION**
Operating constraint: **Strict Free Mode** — no paid API usage, billing activation, credit card, or Firebase Blaze upgrade.
Delivery target: **Chrome browser only** on desktop/laptop and mobile. No PWA install flow, APK, or desktop installer.

## Current release checkpoint (2026-12-11)

- Commit `2b39539`: Push and Pull Request CI both passed, including Docker image build and a running-container `/api/health` smoke test. This verifies the container starts in CI; it does not deploy the service.
- Current branch head `33f845229f1de200f4af603632dc70a53c8a0d9b`: status checkpoint updated. Its Push CI run `48851650998` is in progress; verify the result before marking this head green.
- Pull Request #1 remains Draft on `audit/production-readiness-2026-12-11`; `main` has not been changed.
- No production host, HTTPS URL, persistent volume, live Firebase authentication/rules acceptance, or desktop/mobile Chrome end-to-end run has been verified.
- Jobs/quota remain local JSON and require one server process on a persistent mounted volume. The server now enforces this with an exclusive lock file; duplicate processes fail startup. Do not use ephemeral storage or scale out.
- Outside Google Cloud, Firebase Admin credentials must be supplied through the host secret manager / read-only secret mount. Never commit credentials or bake them into the image. Configure the final HTTPS domain in Firebase Authentication.
- Six release gates: (1) latest CI on `ccce034`; (2) verify a genuinely free host with persistent storage and HTTPS; (3) configure and verify Firebase Admin credentials, Authentication authorized domain, and live Firestore rules; (4) set production environment and verify persistent-volume restart/backup behavior; (5) run authenticated Chrome acceptance on desktop and mobile for login, story import, save, jobs, and downloads; (6) obtain explicit user approval before converting the Draft PR to a release, merging, and deploying.
- Do not claim generated video, provider entitlement, visual character consistency in generated media, or full production readiness unless the actual provider and complete workflow are verified.

## What has been verified in repository CI

| Area | Current status | Evidence / limitation |
|---|---|---|
| TypeScript | PASS | Latest successful CI runs `48783431560` (PR) and `48783424833` (push) on commit `30d338996841c1c02f21af7d55ba0265a5e5c572` checked the application types. |
| Production web build | PASS | Latest successful CI runs `48783431560` (PR) and `48783424833` (push) on commit `30d338996841c1c02f21af7d55ba0265a5e5c572` completed the Vite production build. |
| Automatic story length guard | PASS | Tests cover 100,000-character boundaries and combined Story Bible + selected story for episode planning. Oversized automatic requests are rejected; they are **not chunked**. |
| Lossless story chunking foundation | CI PASS; NOT INTEGRATED | Latest PR run `48784661323` and push run `48784652329` pass source-authoritative validation: exact core and overlap ranges are checked against the submitted source; forged/altered chunks are rejected; Unicode boundaries and 180,000-character reconstruction remain covered. This utility is **not integrated into AI orchestration**; it does not yet provide chunk-by-chunk analysis or semantic reconciliation. |
| Firestore security rules | CI PASS | Emulator tests exercise owner read/create and denial cases, including cross-user and unverified access, locked character identity protections, and server-managed user quota/storage counters. This does **not** prove the live Firebase project has the latest rules deployed. |
| Free-tier eligibility messaging | HONESTLY UNVERIFIED | The model allowlist is not proof of project entitlement. Gemini access can fail with provider permission/quota errors. |
| Chrome-only shell | SOURCE CHANGED | PWA/install workflow was removed from the source. Actual signed-in Chrome testing on desktop and mobile remains outstanding. |
| Upload input validation | CI TESTED | Authenticated story/media upload routes use strict canonical base64 decoding, explicit MIME allowlist and common signature checks; JSON body limit is 48 MB to accommodate 35 MB binary uploads after base64 expansion. Not malware scanning or deep format validation. Files remain local. See `docs/UPLOAD_VALIDATION.md`. |
| Original story preservation | IMPLEMENTED, NOT FULLY ACCEPTANCE-TESTED | The editor and upload/extraction paths are present. Save now rejects text above 180,000 characters instead of silently truncating; automatic AI processing now uses the persisted sequential chunk worker and restart-recovery path; keep the 100,000-character safety limit until full 180,000-character acceptance tests pass. |
| Character continuity | LOCKED-FIELD SECURITY ENFORCED; VISUAL GENERATION NOT VERIFIED | Firestore rules now prevent edits to locked character identity fields and primary reference checksum; additional angle references may only be appended, not removed/replaced. AI planning payloads now include age, face, hair, build, identifiers, wardrobe, voice and reference asset IDs/hashes, with explicit instructions to preserve locked identity in every episode/scene. Emulator tests cover lock invariants. There is no verified image/video generation provider to prove visual identity across generated episodes. |
| MP4 / audio production | MANUAL WORKFLOW ONLY | Manual upload/download and prompt preparation exist. Automated video, image, Urdu TTS, and lip-sync providers are not verified as connected. |
| Individual asset file writes | CI TESTED; PAIR NOT TRANSACTIONAL | Binary and metadata files are individually published through flushed same-directory temp files and atomic no-overwrite links; a metadata failure rolls back the newly written binary. A crash between the two files can still leave an orphan; local disk remains non-durable across ephemeral redeploys. |
| Jobs, usage and media persistence | LOCAL-DISK SAFEGUARDS IMPROVED; NOT PRODUCTION-DURABLE | Jobs/usage JSON now fail closed on malformed data, use unique temp files + fsync + atomic rename; the JSON writer also fsyncs the parent directory on supported POSIX filesystems to persist the rename entry. Startup reconciles orphaned quota reservations against persisted jobs. Processing jobs with already-committed quota are not auto-replayed after restart, preventing a second provider request. Uploaded assets and JSON files remain local disk; cross-process transactions, multi-instance coordination, and redeploy durability are not established. |
| Quota accounting | SINGLE-CALL FLOW VERIFIED; BATCH RESERVATION PERSISTED; PER-ATTEMPT JOB STATE INTEGRATED; CHUNK ORCHESTRATION NOT INTEGRATED | Each provider-attempt execution now commits its own reservation immediately before the provider call; every automatic transient retry receives a fresh reservation and consumes another daily slot. Provider configuration is preflighted before commit. A timeout/provider error after invocation begins is conservatively charged because the provider may have received it. The current generation functions issue one structured provider request per execution. A pure atomic `reserveQuotaBatch` ledger primitive now reserves all planned call IDs in one all-or-nothing ledger update. `reserveUserQuotaBatch` persists that batch to the user's `usage.json` ledger in one atomic file write; repeated batches are idempotent, and insufficient capacity rejects the whole batch. CI run `48785643679` passed on commit `8552c8c15f2a33f9c3c6efea082f989daca50871`, including type-check, all listed tests, Firestore Emulator security tests, and Vite production build. Batch quota reservation and per-attempt reconciliation foundations are covered by CI; however, they are not yet wired into long-story job dispatch. Persisted jobs now record each provider attempt's reservation ID and state; automatic retries append a distinct attempt record. The worker marks calls committed before provider invocation, settles successful/failed calls, releases preflight failures, and startup reconciles a quota-committed attempt if the process stopped before its matching job-state write. Integration assertions cover failed-then-successful retry history and quota-exhausted terminal failure. Multi-call chunk orchestration is still not integrated. Jobs and quota remain separate local JSON files without cross-file transactions or multi-instance guarantees. Retry policy unit tests cover transient classification, unique retry reservation IDs, and quota-exhaustion stopping behavior; a real persisted-worker integration test verifies two separately committed attempts after a transient failure and proves quota exhaustion blocks the next provider call. |

## Latest CI evidence

Latest successful branch verification before per-attempt job integration:
- Push run ID: `48786260504`
- Tested commit: `99a0fc161c637f3747be78419fa7fa70cdb668ed`
- Result: `success`

Per-attempt job integration passed full CI: run `48786609689` on commit `011b02b8ee2c4462286a6b19697580b38c60ba6b`. The subsequent all-attempt reconciliation change is pending CI in push run `48786923324` and PR run `48786935946`.
- Completed: dependency installation, TypeScript, story-length safety, lossless chunking, quota reservation/recovery, atomic JSON persistence, story save limits, Free Mode model allowlist, upload/base64/MIME validation, atomic asset writes, Firestore Emulator security tests, and Vite production build.

Push and PR runs `48787309659` and `48787323309` both completed successfully, including the Story Analysis Merge foundation, type-check, Firestore Emulator suite, and Vite production build. The subsequent empty-Story-Bible-section fix passed both Push run `48787373980` and PR run `48787385483`. CI verifies repository code only; it does not establish deployed browser behavior, provider entitlement, visual identity in generated media, or durable production storage.

## Latest verified long-story planning and execution foundation

- Added a deterministic long-story analysis merge foundation (`server/storyAnalysisMerge.ts`) with unit tests and a CI step: it preserves chunk order, renumbers events, de-duplicates repeated subplot/location/character records, combines location associations, and gives locked character records precedence over conflicting generated appearance fields. This is only a merge primitive; it is **not wired into provider calls or job orchestration**, and no story limit has been raised. The merge foundation and its tests passed Push CI run `48787309659` and PR CI run `48787323309`, including Firestore Emulator tests and production build. A small empty-section handling fix subsequently passed Push CI run `48787373980` and PR CI run `48787385483`.
- Added `server/storyAnalysisPlan.ts`: deterministic chunk planning with exact source reconstruction, authoritative source SHA-256/length checks, stable per-chunk reservation IDs, max-chunk guard, and tamper detection. Unit tests and a CI step were added. This remains a planning primitive, not provider orchestration.
- Added `server/storyAnalysisExecution.ts`: pure sequential per-chunk attempt state machine. It requires source-order processing, stores structured chunk results, stops after failure, and treats a committed-but-interrupted provider call as uncertain rather than replaying it. Reserved attempts are released when a parent job is abandoned. Tests cover order, success, failure-stop, and recovery. It is not yet persisted in `PersistedJob` and is not connected to actual Gemini requests or quota batch reservation.
- Added `server/providerCallLedger.ts` with explicit per-call states (`reserved`, `committed`, `succeeded`, `failed`, `released`) and unit tests.
- Integrated attempt history into `PersistedJob`: initial requests and manual/automatic retries each persist a distinct reservation ID/state; provider calls are marked committed before invocation; successful and failed calls are settled; preflight failures release unstarted reservations; startup uses the quota ledger as the source of truth if a crash occurs between quota commit and job-state persistence. Integration tests now assert the actual persisted attempt history. This integration is awaiting CI run `48786609689`; it does not yet enable multi-call story chunking.
- Latest plan/execution state-machine CI was started on commit `19512ec4104e7f7b69a555d60df3bf65ac37855d`: Initial Push/PR runs `48787851877` and `48787855773` exposed a test-only mismatch: the tamper-rejection assertion expected a different valid error message. TypeScript passed; the implementation rejected tampered source as intended. The assertion was corrected in commit `aeb3fde2271d2bcedd704341cf0d002d7e83822d`; Push and PR runs `48788014293` and `48788024735` passed the plan test but found a test setup error in the execution test: malformed result validation was invoked on an uncommitted chunk, so the earlier state guard correctly rejected it first. The test now commits the chunk before supplying malformed output; fix commit `07e0689bcbe35d1e721303270bf727821cf6e48c` passed Push run `48788239493`; the subsequent documentation-only head `cac0e812ac644419cd915cdc1e52e5a7edd2a5c0` passed Push run `48788271961` and PR run `48788280046`. Both latest runs completed successfully with TypeScript, source chunking, merge, lossless plan, execution/crash-recovery, quota/job tests, Firestore Emulator, and production build. The PR remains open and Draft.

## Latest merge-input hardening (2026-12-11)

- The merge primitive now validates provider-returned structures field-by-field before combining them: required strings, string arrays, event records, locations, character records, optional identity fields, and boolean continuity locks.
- Empty permanent character codes/names/roles/voice profile names are rejected. Duplicate permanent character codes in the locked registry are rejected before any merge, preventing ambiguous identity-lock selection.
- Tests cover malformed event/location/character fields, invalid locked registries, empty identity codes, and duplicate locked IDs.
- Push and PR CI both passed on commit `fa01af69ac48118a220ca3bf21f5772805b8fb67` (runs `48791261102` and `48791269995`). An earlier intermediate test run failed because its assertion still expected the previous generic error text; the assertion was corrected and the `fa01af69` runs passed.
- The additional empty/duplicate identity-key tests are on current branch head `e36a7e71b5a8c5a1063790d3ee5f30b9adc28123`; its Push run `48791550518` and PR verification are pending. Do not mark this latest test set green until both complete.
- These changes harden the deterministic merge boundary only. Long-story chunk execution remains unintegrated with persisted jobs and real provider calls; the 100,000-character automatic-analysis limit remains in force.

## Release blockers still open

1. **Quota durability and multi-call metering:** each current provider attempt, including automatic transient retries, receives its own quota reservation. An all-or-nothing multi-call reservation is now persisted in the user's local usage ledger and is restart-reconciled by reservation ID against persisted job status. However, job records and quota remain separate JSON files without cross-file transactions or multi-instance guarantees. The per-attempt state machine improves crash handling but cannot make two separate files transactional. Startup reconciliation now inspects every persisted provider attempt (not only the latest reservation pointer), keeps charges for committed/succeeded/failed provider calls, and releases never-started reservations for terminal jobs. Added a quota-ledger test for mixed attempt histories; Latest long-story plan/execution verification passed Push run `48788239493` and latest PR run `48788280046`. Do not enable multi-call chunk orchestration until job-level call states, crash recovery, cancellation/retry behavior, and transactional or single-instance durability tests are complete. Multi-instance use remains unsafe.
2. **Durable storage:** move job records, quota ledger, and media assets from local disk to a supported durable store, or explicitly restrict deployment to a single persistent server instance with tested backups. Do not enable paid cloud services.
3. **Long-story processing:** automatic AI analysis still has a 100,000-character safety limit. Lossless chunk splitting, source-hash-bound plans, per-chunk reservation IDs, merge foundation, and a pure sequential/recovery state machine now exist with tests. They are not yet persisted together in `PersistedJob`, atomically batch-reserved before dispatch, or connected to real provider calls. Stable character/event reconciliation, chronology checks, and end-to-end 180,000-character acceptance tests remain open. Support the full 180,000-character editor limit only after this end-to-end path passes. Never silently truncate.
4. **Provider access:** `gemini-3.5-flash-lite` is no longer selectable until verified. Test the exact remaining `gemini-4-hydrogen` model using the user's actual project credentials without enabling billing. Do not call a model “verified” until it succeeds.
5. **Browser acceptance:** test sign-in, story input, jobs, download and responsive layout in real Chrome on desktop and mobile.
6. **Deployment:** establish a real HTTPS hosting target and verify environment configuration, durable storage, restart behavior, and security rules. No production URL is currently verified.

## Safety and release policy

- Keep pull request #1 in **Draft** and do not merge until release blockers are resolved and the user explicitly approves.
- Do not claim production-ready, zero-issues, live-deployed, or fully tested on the basis of a successful build alone.
- Do not enable paid APIs, billing, Firebase Blaze, or hidden-cost services.
- Keep manual editing, prompt export, and user-supplied authorized media as honest fallbacks when an AI provider is unavailable.


## Verification update — 2026-12-11

The long-story planning and execution test suite is no longer pending:
- Push run `48788239493` passed on code commit `07e0689bcbe35d1e721303270bf727821cf6e48c`.
- Latest branch-head Push run `48788271961` and PR run `48788280046` both passed on `cac0e812ac644419cd915cdc1e52e5a7edd2a5c0`.
- Verified steps include TypeScript, story length guard, lossless chunking, analysis merge, source-hash-bound planning, sequential execution/crash recovery, quota/job retry tests, provider-call ledger, atomic JSON, Firestore Emulator rules, and Vite production build.

These results validate the tested foundations only. Long-story analysis remains capped at 100,000 characters and is not enabled: the plan/execution ledger is not yet persisted as part of a long-story job, batch quota reservation is not coordinated with job persistence as one durable transaction, and chunk calls are not dispatched to Gemini or merged in an end-to-end worker. The separate local JSON files also remain single-instance/local-disk only. Do not raise the automatic story limit or claim end-to-end long-story support until those gates pass.

## Verification update — 2026-12-11 (latest)

- Latest fully completed branch-head Push run `48790264454` and PR run `48790273066` both passed on commit `12daf62ce8915e58c4709ae964620285639a6836`.
- This includes TypeScript, story-length safety, lossless source chunking, story-analysis merge, lossless plan validation, execution/crash-recovery tests, quota reservation, retry integration, provider-call restart safety, atomic JSON persistence, upload validation, Firestore Emulator security tests, and production browser build.
- Further hardening now validates that execution plans have contiguous, in-bounds source/context ranges and job-bound deterministic reservation IDs; rejects malformed settlement payloads; and enforces that a committed or failed chunk immediately follows the fully succeeded source prefix. Regression tests were added for forged plans, cross-job reservation IDs, malformed settlements, and out-of-order attempts.
- A stricter ordering invariant exposed one outdated test expectation (the implementation rejected a forged ledger earlier than the older assertion expected). TypeScript and all earlier tests passed; the execution test stopped at that assertion. The test expectation was corrected in commit `def3474bc75a5f736aa8278ff9943a4765adc3c9`; its Push/PR CI runs must pass before calling the latest code verified.
- None of these changes enable multi-call story processing: the plan/execution state remains a tested foundation and is not yet persisted in `PersistedJob` or connected to actual per-chunk provider calls. The 100,000-character automatic-analysis guard remains in force. The PR remains Draft; no merge or deployment has been performed.

## Current branch update — 2026-12-11 (supersedes earlier historical notes above)

The earlier sections above contain historical snapshots. The following is the current implementation state on the active audit branch:

- **Long-story worker:** the chunk plan and execution state are now integrated with persisted full-story jobs, per-chunk quota reservations, sequential provider dispatch, saved-result merge, cancellation handling, and restart recovery. Integration tests cover 30,000-character success, 50,000-character provider failure, queued and in-flight cancellation, restart after all chunks finish but before merge persistence, and partial-prefix restart recovery. The automatic story-analysis limit remains guarded; do not increase it until the full acceptance matrix is complete.
- **Character references:** permanent character codes, primary and additional reference IDs/hashes are bound to scenes; UI previews verify SHA-256; export rejects missing, changed, cross-owner, cross-project, or cross-character references. This verifies reference-file integrity and binding, not that an image/video model has consumed the references or maintained visual identity in generated footage.
- **ZIP export:** owner/project/asset metadata, filename/path safety, checksums, exact byte size, nested-archive exclusion, duplicate paths, per-file and aggregate limits, character reference integrity, and media MIME signatures are checked before export. ZIP remains an export of story/production files and user-supplied media; it does not generate video.
- **Asset filesystem:** download and ZIP paths now read assets through a no-follow, non-blocking file descriptor where supported, then validate the opened descriptor is a regular file. The helper rejects non-regular paths before opening; tests cover ordinary files, directories, symlinks, and Linux FIFO paths. Push and PR CI both passed on commit `0ad1c5f`.
- **ZIP transport:** the verified ZIP is now returned as a binary application/zip response with integrity metadata headers, avoiding base64 expansion and a second browser-side decode copy. Browser code checks declared ZIP byte size before download.
- **Media download:** stored size, exact byte-size metadata, SHA-256, MIME signature, ownership and project identity are checked before sending bytes.
- **Browser download identity:** single-file, batch, and folder-picker downloads compare the server-verified SHA-256 with the asset hash saved in the project record before allowing the download.
- **Latest verified branch CI:** Push run `48846699771` and PR run `48846707591` both passed on commit `0ad1c5f`. The verified changes include asset filesystem safety tests, no-follow/non-blocking asset reads, ZIP media MIME-signature checks, strict byte-size metadata, and saved-checksum validation on browser downloads.
- **Deployment remains blocked:** no verified production URL or hosting environment is configured. Local JSON/media storage is not durable across ephemeral hosts and is not safe for multiple server instances. Real Chrome login and end-to-end acceptance on desktop/mobile remain outstanding.
- **Provider remains unverified:** the allowlist does not prove free-tier entitlement. No verified free image/video/TTS/lip-sync provider is connected. No generated video or Urdu voice output should be claimed.
- **Release state remains NOT READY FOR PRODUCTION.** Keep PR #1 Draft and do not merge or deploy without explicit user approval. Do not enable billing, paid services, or Firebase Blaze.


## Story text extraction integrity — 2026-12-11

- TXT extraction no longer trims leading or trailing whitespace from the extracted story text. It still removes a leading UTF-8 BOM and normalizes CRLF line endings to LF; the uploaded original file remains preserved byte-for-byte when story-file preservation is enabled.
- Empty/whitespace-only TXT uploads continue to be rejected, while meaningful whitespace around story content is retained.
- Added a regression test covering Urdu Unicode, leading/trailing spaces, blank lines, CRLF normalization, character/word counts, byte-size reporting, and whitespace-only rejection. The test is included in CI.
- This change is awaiting Push and PR CI. It does not claim DOCX/PDF extraction is lossless for every document feature; scanned PDF OCR remains unavailable in Free Mode.

- DOCX extraction now processes Word text runs and explicit tab/line-break elements in document order, and retains whitespace inside paragraphs rather than trimming it away. Added a generated DOCX fixture covering Urdu text, XML entities, tabs, line breaks, paragraph boundaries, and leading/trailing spaces.
- The extractor regression suite currently covers TXT and DOCX. PDF extraction still needs dedicated fixtures for reading order, page boundaries, empty/scanned pages, and Urdu text; OCR remains unavailable.

- Added a generated two-page PDF regression fixture: one page with a text layer and one empty/scanned-like page. Tests assert page count, extracted text, explicit no-OCR warning, and rejection of image-only PDFs. These PDF tests are awaiting CI verification; they do not provide OCR.

- PDF extraction now emits an explicit warning that reconstructed spacing and reading order may differ from the original page layout; the regression fixture asserts this warning alongside the empty/scanned-page warning.

- PDF.js page resources are explicitly cleaned up after page text extraction to reduce retained document resources during repeated uploads.

- Verified PDF text-layer, two-page/empty-page warning, and image-only rejection tests on commit `d62c1e7`: both Push and PR CI passed, including the browser production build. A follow-up cleanup removes a redundant second PDF cleanup call on the image-only error path.

- Added DOCX negative-path regression tests for corrupted ZIP uploads and valid ZIP archives missing `word/document.xml`; these assert explicit, user-readable rejection paths. New test CI is pending.

- TXT extraction now decodes UTF-8 in fatal mode and rejects malformed byte sequences with a clear message instead of silently inserting Unicode replacement characters. A regression test covers an invalid UTF-8 byte sequence; CI pending.

- PDF extraction now releases page resources in a `finally` block, including when an individual page fails during text extraction; this closes the earlier success-path-only cleanup gap. The latest change is awaiting CI.

- DOCX story extraction now preserves intentional empty paragraphs instead of silently dropping their positions. A regression fixture covers blank-paragraph retention. The importer also explicitly warns that headers, footers, footnotes, comments, and embedded images are outside its main-document paragraph extraction scope.

- Hosting compatibility: the Express server now honors a validated `PORT` environment variable (1–65535), defaulting to 3000. This removes the previous hard-coded-port obstacle on platforms that assign their own listening port. A dedicated unit test and CI step cover default, valid boundary, and invalid values. This does not resolve persistent-storage or production-host verification requirements.

- Hosting configuration is more portable: the server honors validated `PORT` and now supports `DASTAAN_DATA_DIR` as an absolute persistent-volume path. Jobs, quota records, and uploaded assets share this data root. Unit tests and CI steps cover default paths, configured paths, and invalid relative paths. This enables a host with a mounted persistent disk but does not make local JSON storage multi-instance safe; run a single app instance until shared transactional storage is implemented.

## Hosting configuration verification — 2026-12-11

- The server now accepts the hosting platform's validated `PORT` value (integer 1–65535; default 3000) and a configurable absolute `DASTAAN_DATA_DIR` shared by job records, quota records, and uploaded assets.
- Dedicated unit tests cover default and configured paths, invalid relative storage paths, valid port boundaries, and invalid port values. Both Push run `48850376533` and Pull Request run `48850385076` passed on commit `00ee8ab26b16946d072fda8bca9f41595f38ccc9`, including the production browser build and all configured CI checks.
- This only makes the application configurable for a host that provides a persistent mounted volume. The current JSON storage is still single-instance only; no production host, persistent volume, Firebase live-rule deployment, or real Chrome login/upload/job/download acceptance has been verified. Do not merge or deploy without the required release approval and acceptance checks.

- A Dockerfile and `.dockerignore` now package the Vite browser app and Express API together, exclude local data and environment secrets from the image, and default the persistent data root to `/app/data`. Deployment instructions include a named-volume example and require a single instance. A Docker image build has been added to CI; its first run is pending. This creates a reproducible container artifact, not a live website or a confirmed zero-cost host.

- Container CI now also starts the built image and polls `/api/health`, so the Docker path is checked beyond image compilation. This smoke test is pending on the latest branch head; it does not replace real Firebase sign-in or persistent-volume acceptance.


## Firebase Admin credential scope clarification — 2026-12-11

- Source review confirms `server.ts` imports Firebase Admin Auth only for `verifyIdToken`; it does not use Admin Firestore, user-management, custom-token signing, or other privileged Admin APIs.
- The Admin app is initialized with the Firebase `projectId` from `firebase-applet-config.json`. Firebase's ID-token verification documentation states that verification requires a project ID and describes explicit `projectId` as a supported source. Do not create or mount a long-lived service-account private key solely for this verification path. If privileged Admin API features are added later, review and configure their credential requirements separately.
- Still unverified: real Firebase Google sign-in, final authorized domain, live Firestore rules deployment, and authenticated browser acceptance. This clarification removes an unnecessary secret-key deployment prerequisite; it does not mark Firebase production acceptance complete.


## Firebase Admin credential scope clarification — 2026-12-11

- Source review confirms `server.ts` imports Firebase Admin Auth only for `verifyIdToken`; it does not use Admin Firestore, user-management, custom-token signing, or other privileged Admin APIs.
- The Admin app is initialized with the Firebase `projectId` from `firebase-applet-config.json`. Firebase's ID-token verification documentation states that verification requires a project ID and describes explicit `projectId` as a supported source. Do not create or mount a long-lived service-account private key solely for this verification path. If privileged Admin API features are added later, review and configure their credential requirements separately.
- Still unverified: real Firebase Google sign-in, final authorized domain, live Firestore rules deployment, and authenticated browser acceptance. This clarification removes an unnecessary secret-key deployment prerequisite; it does not mark Firebase production acceptance complete.


## Single-instance storage guard — 2026-12-11

- Added `server/singleInstanceLock.ts`: server startup exclusively creates `.dastaan-server.lock` inside `DASTAAN_DATA_DIR` before job recovery or worker startup. A second process targeting the same directory fails closed and reports the lock owner details instead of concurrently overwriting local JSON job/quota ledgers.
- Graceful SIGINT/SIGTERM closes the HTTP server before releasing the lock. The process exit hook also releases it after startup failure. Release is token-checked and idempotent so a process cannot remove another process's lock.
- Crash safety is fail-closed: the server never auto-deletes a stale-looking lock. After confirming the prior process is gone, an operator must remove `.dastaan-server.lock` manually before restarting. This avoids unsafe PID/staleness guesses.
- Added `server/singleInstanceLock.test.ts` and `npm run test:single-instance-lock`; CI runs the test. It covers exclusive acquisition, duplicate-start rejection, active-lock preservation, idempotent release, and stale-lock preservation. Commit `4ccc342` passed Push and PR CI including this test, Docker build, and container health smoke test.
- Added `server/storageDiagnostics.ts` to probe exclusive create, fsync, same-directory rename, read-back and cleanup on the actual shared data directory. The diagnostic deliberately continues to warn that host restart/redeploy durability is not proven. Commit `1fc3cb8` passed both Push CI run `48852858780` and Pull Request CI run `48852870510`, including the storage diagnostic test, TypeScript check, full browser build, Docker image build, and running-container `/api/health` smoke test.
- These guards prevent concurrent app processes from racing local JSON stores and prove basic disk write/rename behavior. They do not replace a persistent disk, provide multi-host coordination, or make jobs and quota separate files transactional.


## Zero-cost hosting investigation — 2026-12-11

- Render Free web services are not suitable for the current local-file job/media store: the filesystem is ephemeral across restart, redeploy and idle spin-down, and persistent disks are not available on Free. Its Free Postgres expires after 30 days. Source: https://render.com/docs/free
- Firebase App Hosting is not a strict-Spark option: its documentation requires the Blaze pay-as-you-go plan, even though some usage allowances are no-cost. Do not enable Blaze under the user's zero-billing constraint. Source: https://firebase.google.com/docs/app-hosting/costs
- Enzonic's Node.js page advertises a free 512 MB / 1 GB server with a manual check-in at least every 7 days; missed check-in stops the app, though the page says files are not deleted. Its separate Enzonic Deploy offer says Express API routes scale to zero. A third web-hosting page claims a free 24/7 persistent server with 1 GB storage and backups, but also labels free capacity as waitlisted; the exact product, current eligibility, backup retention/restore, and whether this is the same offer as the weekly-check-in Node.js server are not clear from the public pages. No account has been created and no test deployment or restart/restore test has been performed. Therefore Enzonic remains an unverified candidate, not a selected production host. Sources: https://enzonic.com/nodejs and https://enzonic.com/web-hosting
- No hosting provider has been selected or connected. No account, card, paid plan, billing upgrade, or deployment was created.


## Latest CI verification — 2026-12-12

- Commit `1bdbdc3c45113bd5d18da413d2ba2ab732413c56` passed Pull Request workflow run [48991406606](https://github.com/yasir101811-ai/yasir/actions/runs/48991406606): **52/52 workflow steps completed successfully, 0 failures**. This includes the Firestore Rules Emulator assertions for project character/episode counter upper bounds, TypeScript checks, browser build, Docker image build, and running-container `/api/health` smoke test.
- The counter assertions prove that direct client writes above the configured 500 project counter limit are denied by Firestore rules. They do not prove server-side count reconciliation against every subcollection record.
- This is repository CI verification only. It does not verify live Firebase credentials/rules, real authenticated Chrome acceptance, AI media providers, or persistent storage across host redeploys. The PR remains Draft; `main` is unchanged; no deployment or billing action was taken.


## Speech and production scope checkpoint — 2026-12-13

- Subtitles/captions are explicitly not required and are excluded from the drama production acceptance criteria. No subtitle-generation dependency or paid service should be introduced.
- In-scope media work remains: persistent character visual identity across episodes, 8–10 stable Urdu character voice profiles, scene-bound speech generation and storage, audio/video timing, lip-sync only if a compatible zero-cost provider is verified, and finished video export.
- Speech scaffolding currently includes the Gemini TTS adapter, scene-required speech request contract and persisted metadata, WAV validation/storage, character/episode/scene identity mapping, atomic Firestore asset registration, and audio preview for assets that are already registered.
- Still incomplete: an authenticated speech-generation endpoint and orchestration from verified Firebase identity through provider invocation, quota handling, local persistence, Firestore registration and cleanup on partial failure; browser UI for requesting scene dialogue and showing generation status; live Urdu voice listening tests for 8–10 profiles and emotional delivery; verified no-card/no-billing provider entitlement; audio/video assembly and lip-sync; and a measured 15–20 minute export run.
- The scene-required speech metadata change includes assertions in `server/providers/speechAssetStorage.test.ts`. A prior workflow run was cancelled while the Docker image build was still in progress after 62 successful steps and no reported failed steps. That cancelled run is not a passing CI result. The latest branch-head commits still require a fresh completed CI run.
- The speech integration gate document was reconciled with the actual registration-only endpoint and now explicitly excludes subtitles.
- Draft PR #1 remains open and unmerged. Do not merge, deploy, enable billing, use paid APIs, or require a card.


### Latest speech hardening checkpoint — 2026-12-13
- Fixed a runtime validation bug in speech asset persistence: regular-expression checks previously coerced missing scene IDs into the string `"undefined"`; IDs are now accepted only when they are actual strings matching the safe-ID pattern. This directly addresses the failing owner-scoped speech asset test observed in CI run [49109418526](https://github.com/yasir101811-ai/yasir/actions/runs/49109418526).
- Scene save snapshots now assign stable generated scene IDs when a valid ID is absent and preserve existing valid IDs. Tests cover generated IDs and historical ID preservation. This closes a data-model gap: manually added scenes previously did not assign `sceneId`, despite speech requests requiring one.
- Actual Firestore schema inspection confirms character and episode documents persist the fields required by speech registration (`id`, `projectId`, `ownerId`, permanent character code, voice profile revision, consent flag, episode number and scene list). This is a schema inspection, not a live Firestore emulator/end-to-end route test.
- CI run [49109418526](https://github.com/yasir101811-ai/yasir/actions/runs/49109418526) failed at the owner-scoped speech storage test; the failure exposed the missing-ID coercion above. The type-check and earlier speech provider/contract/execution tests passed, but subsequent steps were skipped. The fix and scene-ID tests are on newer commits and still require a fresh completed CI run.


### Gemini TTS adapter protocol and Urdu support checkpoint — 2026-12-13
- Corrected the TTS adapter to use the currently documented JavaScript `interactions.create()` API, `speech_metadata` annotation, `response_format`, and `generation_config.speech_config` voice array. The previous `generateContent` request shape did not match the current Gemini 3.8 TTS guide.
- Added a local allowlist for the 30 documented Gemini prebuilt voice names and tests rejecting unsupported names.
- Important language caveat: the current official Gemini 3.8 TTS supported-language table does not list Urdu. Although the model is described as supporting 130+ languages, Urdu must not be represented as officially supported until Google clarifies the omission and a real Pakistani Urdu sample passes listening review.
- CI tests use a mocked SDK response only. No live provider request, actual audio generation, Urdu pronunciation review, or free/no-card account entitlement check has been performed.
- Latest adapter commits: `ad39d2e` (Interactions API), `bce9037` (voice allowlist), and `0c6da88` (test coverage). Fresh CI is required for the final branch head.
