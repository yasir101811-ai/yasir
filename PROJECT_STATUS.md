# Dastaan Studio — Current Verified Status

Last updated: 2026-12-11
Release state: **NOT READY FOR PRODUCTION**
Operating constraint: **Strict Free Mode** — no paid API usage, billing activation, credit card, or Firebase Blaze upgrade.
Delivery target: **Chrome browser only** on desktop/laptop and mobile. No PWA install flow, APK, or desktop installer.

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
| Original story preservation | IMPLEMENTED, NOT FULLY ACCEPTANCE-TESTED | The editor and upload/extraction paths are present. Save now rejects text above 180,000 characters instead of silently truncating; automatic AI processing still rejects above 100,000 until chunk orchestration and reconciliation are implemented. |
| Character continuity | LOCKED-FIELD SECURITY ENFORCED; VISUAL GENERATION NOT VERIFIED | Firestore rules now prevent edits to locked character identity fields and primary reference checksum; additional angle references may only be appended, not removed/replaced. AI planning payloads now include age, face, hair, build, identifiers, wardrobe, voice and reference asset IDs/hashes, with explicit instructions to preserve locked identity in every episode/scene. Emulator tests cover lock invariants. There is no verified image/video generation provider to prove visual identity across generated episodes. |
| MP4 / audio production | MANUAL WORKFLOW ONLY | Manual upload/download and prompt preparation exist. Automated video, image, Urdu TTS, and lip-sync providers are not verified as connected. |
| Individual asset file writes | CI TESTED; PAIR NOT TRANSACTIONAL | Binary and metadata files are individually published through flushed same-directory temp files and atomic no-overwrite links; a metadata failure rolls back the newly written binary. A crash between the two files can still leave an orphan; local disk remains non-durable across ephemeral redeploys. |
| Jobs, usage and media persistence | LOCAL-DISK SAFEGUARDS IMPROVED; NOT PRODUCTION-DURABLE | Jobs/usage JSON now fail closed on malformed data, use unique temp files + fsync + atomic rename; the JSON writer also fsyncs the parent directory on supported POSIX filesystems to persist the rename entry. Startup reconciles orphaned quota reservations against persisted jobs. Processing jobs with already-committed quota are not auto-replayed after restart, preventing a second provider request. Uploaded assets and JSON files remain local disk; cross-process transactions, multi-instance coordination, and redeploy durability are not established. |
| Quota accounting | SINGLE-CALL FLOW VERIFIED; BATCH RESERVATION PERSISTED; PER-ATTEMPT JOB STATE INTEGRATED; CHUNK ORCHESTRATION NOT INTEGRATED | Each provider-attempt execution now commits its own reservation immediately before the provider call; every automatic transient retry receives a fresh reservation and consumes another daily slot. Provider configuration is preflighted before commit. A timeout/provider error after invocation begins is conservatively charged because the provider may have received it. The current generation functions issue one structured provider request per execution. A pure atomic `reserveQuotaBatch` ledger primitive now reserves all planned call IDs in one all-or-nothing ledger update. `reserveUserQuotaBatch` persists that batch to the user's `usage.json` ledger in one atomic file write; repeated batches are idempotent, and insufficient capacity rejects the whole batch. CI run `48785643679` passed on commit `8552c8c15f2a33f9c3c6efea082f989daca50871`, including type-check, all listed tests, Firestore Emulator security tests, and Vite production build. The next test addition covers restart reconciliation of a persisted batch (active hold retained, completed call committed, failed/orphaned holds released, committed call never refunded) and is pending CI. Persisted jobs now record each provider attempt's reservation ID and state; automatic retries append a distinct attempt record. The worker marks calls committed before provider invocation, settles successful/failed calls, releases preflight failures, and startup reconciles a quota-committed attempt if the process stopped before its matching job-state write. Integration assertions cover failed-then-successful retry history and quota-exhausted terminal failure. Multi-call chunk orchestration is still not integrated. Jobs and quota remain separate local JSON files without cross-file transactions or multi-instance guarantees. Jobs and quota remain separate local JSON files without cross-file transactions or multi-instance guarantees. Retry policy unit tests cover transient classification, unique retry reservation IDs, and quota-exhaustion stopping behavior; a real persisted-worker integration test verifies two separately committed attempts after a transient failure and proves quota exhaustion blocks the next provider call. |

## Latest CI evidence

Latest successful branch verification before per-attempt job integration:
- Push run ID: `48786260504`
- Tested commit: `99a0fc161c637f3747be78419fa7fa70cdb668ed`
- Result: `success`

Per-attempt job integration is under CI in run `48786609689` for commit `011b02b8ee2c4462286a6b19697580b38c60ba6b`.
- Completed: dependency installation, TypeScript, story-length safety, lossless chunking, quota reservation/recovery, atomic JSON persistence, story save limits, Free Mode model allowlist, upload/base64/MIME validation, atomic asset writes, Firestore Emulator security tests, and Vite production build.

Both latest CI runs completed successfully, including forged-chunk rejection tests, the Firestore Emulator suite, and Vite production build. CI verifies repository code only; it does not establish deployed browser behavior, provider entitlement, visual identity in generated media, or durable production storage.

## Latest in-progress work (not yet CI-verified)

- Added `server/providerCallLedger.ts` with explicit per-call states (`reserved`, `committed`, `succeeded`, `failed`, `released`) and unit tests.
- Integrated attempt history into `PersistedJob`: initial requests and manual/automatic retries each persist a distinct reservation ID/state; provider calls are marked committed before invocation; successful and failed calls are settled; preflight failures release unstarted reservations; startup uses the quota ledger as the source of truth if a crash occurs between quota commit and job-state persistence. Integration tests now assert the actual persisted attempt history. This integration is awaiting CI run `48786609689`; it does not yet enable multi-call story chunking.
- Previous full CI passed on commit `99a0fc161c637f3747be78419fa7fa70cdb668ed`, run `48786260504`.

## Release blockers still open

1. **Quota durability and multi-call metering:** each current provider attempt, including automatic transient retries, receives its own quota reservation. An all-or-nothing multi-call reservation is now persisted in the user's local usage ledger and is restart-reconciled by reservation ID against persisted job status. However, job records and quota remain separate JSON files without cross-file transactions or multi-instance guarantees. The per-attempt state machine improves crash handling but cannot make two separate files transactional. Do not enable multi-call chunk orchestration until job-level call states, crash recovery, cancellation/retry behavior, and transactional or single-instance durability tests are complete. Multi-instance use remains unsafe.
2. **Durable storage:** move job records, quota ledger, and media assets from local disk to a supported durable store, or explicitly restrict deployment to a single persistent server instance with tested backups. Do not enable paid cloud services.
3. **Long-story processing:** automatic AI analysis still has a 100,000-character safety limit. A lossless chunk-splitting foundation now exists, but chunk-by-chunk model orchestration, stable character/event reconciliation, chronology checks, and exact-source acceptance tests are not implemented. Support the full 180,000-character editor limit only after this end-to-end path passes. Never silently truncate.
4. **Provider access:** `gemini-3.5-flash-lite` is no longer selectable until verified. Test the exact remaining `gemini-4-hydrogen` model using the user's actual project credentials without enabling billing. Do not call a model “verified” until it succeeds.
5. **Browser acceptance:** test sign-in, story input, jobs, download and responsive layout in real Chrome on desktop and mobile.
6. **Deployment:** establish a real HTTPS hosting target and verify environment configuration, durable storage, restart behavior, and security rules. No production URL is currently verified.

## Safety and release policy

- Keep pull request #1 in **Draft** and do not merge until release blockers are resolved and the user explicitly approves.
- Do not claim production-ready, zero-issues, live-deployed, or fully tested on the basis of a successful build alone.
- Do not enable paid APIs, billing, Firebase Blaze, or hidden-cost services.
- Keep manual editing, prompt export, and user-supplied authorized media as honest fallbacks when an AI provider is unavailable.
