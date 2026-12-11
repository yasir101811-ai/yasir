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
| Original story preservation | IMPLEMENTED, NOT FULLY ACCEPTANCE-TESTED | The editor and upload/extraction paths are present. Automatic processing currently rejects over-limit input rather than silently truncating it. |
| Character continuity | IMPLEMENTED IN DATA/PROMPT DESIGN, NOT GENERATION-VERIFIED | Persistent character codes and continuity fields are supplied to text planning. There is no verified image/video generation provider to prove visual identity across episodes. |
| MP4 / audio production | MANUAL WORKFLOW ONLY | Manual upload/download and prompt preparation exist. Automated video, image, Urdu TTS, and lip-sync providers are not verified as connected. |
| Jobs, usage and media persistence | NOT PRODUCTION-DURABLE | Jobs, usage and uploaded assets use local disk JSON/files. Restart/redeploy persistence and multi-instance coordination are not established. Diagnostics now report this as a warning. |
| Quota accounting | PARTIALLY IMPROVED; NOT PRODUCTION-SAFE | Jobs now reserve an idempotent quota slot, commit it only after successful generation, and release it on terminal failure or queued cancellation. Duplicate retries cannot double-reserve; committed units cannot be refunded twice. Pure ledger tests cover limits, retries, legacy migration, and UTC midnight. The ledger is still local JSON, separate from the job file, and has no cross-process transaction or crash-reconciliation guarantee; multi-instance deployment remains blocked. |

## Latest CI evidence

Latest successful code verification:
- Run ID: `48765453991`
- Tested commit: `3f3b68478dd488a181cdf24b4841560d61b51224`
- Result: `success`
- Completed: dependency installation, TypeScript, story-limit tests, quota-ledger lifecycle tests, Firestore emulator tests, and Vite production build.

A documentation-only quota accounting note was committed afterward. This CI verification does not establish deployed browser behavior, provider entitlement, or durable production storage.

## Release blockers still open

1. **Quota durability/atomicity:** move the idempotent reservation ledger into a transactional store shared with job state, or otherwise implement tested crash recovery and single-instance deployment guarantees. Current JSON-file ledger is not safe across multiple server instances and can leave an orphaned reservation if the process stops between file writes.
2. **Durable storage:** move job records, quota ledger, and media assets from local disk to a supported durable store, or explicitly restrict deployment to a single persistent server instance with tested backups. Do not enable paid cloud services.
3. **Long-story processing:** implement tested, source-preserving chunking/reconciliation for the editor's supported length (currently up to 180,000 characters), or clearly keep the lower automatic limit. Never silently truncate.
4. **Provider access:** verify the exact free-tier provider/model using the user's actual eligible project credentials without enabling billing. Do not call an allowlisted model “verified” until it succeeds.
5. **Browser acceptance:** test sign-in, story input, jobs, download and responsive layout in real Chrome on desktop and mobile.
6. **Deployment:** establish a real HTTPS hosting target and verify environment configuration, durable storage, restart behavior, and security rules. No production URL is currently verified.

## Safety and release policy

- Keep pull request #1 in **Draft** and do not merge until release blockers are resolved and the user explicitly approves.
- Do not claim production-ready, zero-issues, live-deployed, or fully tested on the basis of a successful build alone.
- Do not enable paid APIs, billing, Firebase Blaze, or hidden-cost services.
- Keep manual editing, prompt export, and user-supplied authorized media as honest fallbacks when an AI provider is unavailable.
