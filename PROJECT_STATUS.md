# Dastaan Studio — Current Verified Status

Last updated: 2026-12-11
Release state: **NOT READY FOR PRODUCTION**
Operating constraint: **Strict Free Mode** — no paid API usage, billing activation, credit card, or Firebase Blaze upgrade.
Delivery target: **Chrome browser only** on desktop/laptop and mobile. No PWA install flow, APK, or desktop installer.

## What has been verified in repository CI

| Area | Current status | Evidence / limitation |
|---|---|---|
| TypeScript | PASS | Latest GitHub Actions run completed the TypeScript check. |
| Production web build | PASS | Latest GitHub Actions run completed the Vite production build. |
| Automatic story length guard | PASS | Tests cover 100,000-character boundaries and combined Story Bible + selected story for episode planning. Oversized automatic requests are rejected; they are **not chunked**. |
| Firestore security rules | CI TESTED | Emulator tests exercise owner read/create and denial cases, including cross-user and unverified access. This does **not** prove the live Firebase project has the latest rules deployed. |
| Free-tier eligibility messaging | HONESTLY UNVERIFIED | The model allowlist is not proof of project entitlement. Gemini access can fail with provider permission/quota errors. |
| Chrome-only shell | SOURCE CHANGED | PWA/install workflow was removed from the source. Actual signed-in Chrome testing on desktop and mobile remains outstanding. |
| Upload input validation | CI TESTED | Authenticated story/media upload routes use strict canonical base64 decoding, explicit MIME allowlist and common signature checks; JSON body limit is 48 MB to accommodate 35 MB binary uploads after base64 expansion. Not malware scanning or deep format validation. Files remain local. See `docs/UPLOAD_VALIDATION.md`. |
| Original story preservation | IMPLEMENTED, NOT FULLY ACCEPTANCE-TESTED | The editor and upload/extraction paths are present. Save now rejects text above 180,000 characters instead of silently truncating; automatic AI processing still rejects above 100,000 until chunking is implemented. |
| Character continuity | LOCKED-FIELD SECURITY ENFORCED; VISUAL GENERATION NOT VERIFIED | Firestore rules now prevent edits to locked character identity fields and primary reference checksum; additional angle references may only be appended, not removed/replaced. AI planning payloads now include age, face, hair, build, identifiers, wardrobe, voice and reference asset IDs/hashes, with explicit instructions to preserve locked identity in every episode/scene. Emulator tests cover lock invariants. There is no verified image/video generation provider to prove visual identity across generated episodes. |
| MP4 / audio production | MANUAL WORKFLOW ONLY | Manual upload/download and prompt preparation exist. Automated video, image, Urdu TTS, and lip-sync providers are not verified as connected. |
| Individual asset file writes | CI TESTED; PAIR NOT TRANSACTIONAL | Binary and metadata files are individually published through flushed same-directory temp files and atomic no-overwrite links; a metadata failure rolls back the newly written binary. A crash between the two files can still leave an orphan; local disk remains non-durable across ephemeral redeploys. |
| Jobs, usage and media persistence | LOCAL-DISK SAFEGUARDS IMPROVED; NOT PRODUCTION-DURABLE | Jobs/usage JSON now fail closed on malformed data, use unique temp files + fsync + atomic rename, and startup reconciles orphaned quota reservations against persisted jobs. Processing jobs with already-committed quota are not auto-replayed after restart, preventing a second provider request. Uploaded assets and JSON files remain local disk; cross-process transactions, multi-instance coordination, and redeploy durability are not established. |
| Quota accounting | PARTIALLY IMPROVED; NOT PRODUCTION-SAFE | Jobs reserve idempotent quota slots, commit on success, and release on terminal failure/cancellation. Startup recovery reconciles reserved slots against persisted job states, releasing orphaned/terminal reservations and committing completed jobs. Tests cover duplicate operations, limits, retries, legacy migration, UTC midnight and recovery. The ledger remains separate local JSON; cross-process transaction and multi-instance guarantees are absent. |

## Latest CI evidence

Latest successful code verification:
- Run ID: `48770828119`
- Tested code commit: `94c51fa63773f1358f91af49340e4c2de982c28a`
- Result: `success`
- Completed: dependency installation, TypeScript, story-length safety, quota reservation/recovery tests, atomic JSON persistence tests, story save-limit tests, Free Mode model allowlist tests, strict upload/base64/MIME tests, atomic no-overwrite asset file tests, Firestore Emulator tests (14 allow/deny assertions including locked character identity), and Vite production build.

This verifies repository CI only. It does not establish deployed browser behavior, provider entitlement, visual identity in generated media, or durable production storage.

## Release blockers still open

1. **Quota durability/atomicity:** the new startup reconciliation reduces orphaned reservations after single-process crashes, but the ledger and jobs remain separate JSON files. Move them into a transactional shared store or keep a strictly single persistent instance with explicit backup/restore and restart tests. Multi-instance use remains unsafe.
2. **Durable storage:** move job records, quota ledger, and media assets from local disk to a supported durable store, or explicitly restrict deployment to a single persistent server instance with tested backups. Do not enable paid cloud services.
3. **Long-story processing:** automatic AI analysis still has a 100,000-character safety limit. The save layer now rejects stories above the 180,000-character editor limit rather than silently truncating them. Implement tested source-preserving chunking/reconciliation to support the full 180,000 characters. Never silently truncate.
4. **Provider access:** `gemini-3.5-flash-lite` is no longer selectable until verified. Test the exact remaining `gemini-4-hydrogen` model using the user's actual project credentials without enabling billing. Do not call a model “verified” until it succeeds.
5. **Browser acceptance:** test sign-in, story input, jobs, download and responsive layout in real Chrome on desktop and mobile.
6. **Deployment:** establish a real HTTPS hosting target and verify environment configuration, durable storage, restart behavior, and security rules. No production URL is currently verified.

## Safety and release policy

- Keep pull request #1 in **Draft** and do not merge until release blockers are resolved and the user explicitly approves.
- Do not claim production-ready, zero-issues, live-deployed, or fully tested on the basis of a successful build alone.
- Do not enable paid APIs, billing, Firebase Blaze, or hidden-cost services.
- Keep manual editing, prompt export, and user-supplied authorized media as honest fallbacks when an AI provider is unavailable.
