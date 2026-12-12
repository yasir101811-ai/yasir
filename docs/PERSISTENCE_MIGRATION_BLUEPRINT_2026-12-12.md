# Dastaan Studio persistence migration blueprint

Date: 2026-12-12
Status: design only; no runtime migration or provider connection has been made.

## Why this boundary matters

The current server stores queued jobs in `jobs.json`, quota reservations in a separate JSON ledger, and uploaded media under a local assets directory. Job creation reserves quota and then writes the job record; recovery reconciles persisted jobs with quota reservations. Media deletion validates owner/project/asset metadata and filesystem paths. Project-pack export and restore depend on exact media bytes and SHA-256 integrity.

A move to PostgreSQL + S3-compatible storage must preserve those invariants. Merely changing the Docker host or pointing `DASTAAN_DATA_DIR` at an ephemeral container directory is unsafe.

## Existing modules (verified in current branch)

- `server/jobStore.ts`: durable job shape, idempotent enqueue, worker queue, retries, cancellation, recovery and chunk execution state. It currently reads/writes `jobs.json` through atomic JSON helpers.
- `server/quotaLedger.ts` and `server/freeTierPolicy.ts`: reservation states (`reserved`, `committed`, `released`), batch reservation, commit/release and reconciliation against persisted jobs.
- `server/storagePaths.ts`: resolves `DASTAAN_DATA_DIR`; requires an absolute configured path.
- `server/storageDiagnostics.ts`: checks exclusive create, fsync, same-directory rename, read-back and cleanup; explicitly does not prove durability after host replacement/redeploy.
- `server/assetFilesystem.ts`, `server/assetDeletion.ts`, `server/atomicAssetFile.ts`: local media writes, ownership/path checks, and safe deletion.
- `server/projectPackIntegrity.ts` and `src/lib/projectPackRestore.ts`: manifest, SHA-256, size/path validation and browser restore protections.

## Target architecture (provider-neutral ports)

Keep domain rules independent of the selected host and implement adapters behind narrow interfaces.

### 1. Job repository

Required operations:
- `getById(ownerId, jobId)`
- `listByOwner(ownerId, projectId?)`
- `findByIdempotencyKey(ownerId, projectId, key)`
- `insert(job)`
- `updateIfVersionMatches(job, expectedVersion)` (optimistic concurrency)

Required database constraints:
- Primary key on job ID.
- Unique idempotency key scoped to owner + project.
- Owner/project indexes for list and lookup.
- A version column or equivalent compare-and-swap guard to prevent lost updates.
- JSONB may store evolving job payload/result structures, but owner, project, status, timestamps and version should be indexed typed columns.

### 2. Atomic quota + job enqueue

**Critical invariant:** a job and all quota reservations needed for it must be committed in one PostgreSQL transaction.

Transaction outline:
1. Lock the owner's UTC-day quota row (`SELECT ... FOR UPDATE` or an equivalent serializable transaction).
2. Check idempotency under the unique constraint; return the existing job without reserving again.
3. Validate all reservation IDs are unique and not previously released.
4. Calculate committed + reserved usage and enforce the daily limit.
5. Insert the job and all reservation rows in the same transaction.
6. Commit; only after commit may the in-memory worker be notified.

If any step fails, neither the job nor quota reservations may remain. This replaces the current JSON rollback pattern with a database atomic transaction.

### 3. Quota ledger

Represent each reservation as a row with:
- owner ID, UTC quota date, reservation ID, state, created/updated timestamps, optional job ID.
- Unique key on (owner ID, reservation ID), plus indexes on (owner ID, quota date, state) and job ID.
- State transitions only: reserved -> committed OR reserved -> released. Committed reservations are never refunded by retry/cancel; released reservations cannot be reused.
- Batch reserve must be all-or-nothing.
- Recovery reconciliation must be idempotent and run before workers accept new work after process startup.

Do not store only a mutable daily counter: retain individual reservation rows to preserve audit/recovery semantics.

### 4. Worker and restart recovery

- Keep the current provider-call ledger and chunk execution state model.
- Persist each state transition before starting the next external provider call.
- Use a transactional outbox (or a database-backed claim/lease table) rather than relying only on an in-memory queue.
- Claim jobs with a lease expiry and monotonically increasing attempt/version; prevent two workers from processing the same job.
- On restart, recover expired leases and reconcile reservations from the durable job/provider-call ledgers.
- Never automatically replay a provider call whose outcome is uncertain after provider commit; preserve the existing no-duplicate-charge/no-unsafe-replay policy.
- Keep one worker process initially unless multi-worker locking and idempotency are proven.

### 5. Media object storage

S3-compatible object storage should hold binary media only; PostgreSQL stores metadata:
- owner ID, project ID, asset ID, object key, MIME, byte size, SHA-256, created time, archived/deleted state.
- Generate opaque object keys server-side; never accept a raw user-provided object key/path.
- Upload to a private bucket with server-side credentials; do not expose bucket secrets in the browser.
- Verify byte count and SHA-256 before marking metadata ready.
- Use a staged state (uploading -> ready -> deleting/deleted) so interrupted uploads/deletes can be reconciled.
- Deletion must repeat owner/project/asset checks in the API and database before deleting the exact object key.
- ZIP export must stream or bounded-download objects and re-check size/hash against metadata before building the manifest.
- ZIP restore must validate the complete pack first, upload objects, verify returned hashes, then commit metadata; rollback must remove only objects created by that restore attempt.
- Use short-lived signed URLs only if a later UI path requires direct browser transfer; keep authorization checks server-side.

### 6. Local development compatibility

- Retain the current JSON + local filesystem adapter for local development and CI.
- Add a storage backend selector only after repository interfaces and adapter contract tests exist.
- Do not silently auto-migrate JSON data on startup.
- A one-time migration utility must be explicit, dry-run by default, report counts/errors, preserve original files, and verify source/target record counts and hashes before cutover.
- Add a clear startup error if production mode is configured with local ephemeral storage and no persistent adapter.

## Acceptance tests required before a hosted pilot

1. Two concurrent enqueue requests with the same idempotency key create one job and one reservation set.
2. Concurrent requests at the quota limit cannot oversubscribe the daily allowance.
3. A failed transaction leaves no job and no orphan reservation.
4. Batch quota reserve is all-or-nothing, including duplicate/released IDs.
5. Crash/restart between enqueue, reservation, provider commit, provider result persistence, and completion recovers deterministically.
6. Two workers cannot claim the same job; expired leases recover safely.
7. An uncertain provider call is not replayed automatically.
8. Cross-owner and cross-project media reads/deletes fail.
9. Interrupted upload and delete reconcile without exposing partial media.
10. Object bytes, size and SHA-256 survive sleep/wake, restart and redeploy.
11. ZIP export/restore round-trip preserves media hashes and permanent character reference IDs.
12. Database backup restore plus object-store restore passes a complete project-pack integrity check.

## Implementation sequence

1. Introduce interfaces and contract tests while retaining JSON/local adapters; no behavior change.
2. Extract transactional quota/job service semantics and test against a real local PostgreSQL instance.
3. Implement PostgreSQL adapter and concurrency/restart tests.
4. Implement private S3 adapter and object lifecycle tests against a local S3-compatible test service.
5. Run full existing CI plus new adapter contract suites.
6. Only then perform a disposable, no-user-data hosted pilot and verify persistence through sleep, restart and redeploy.
7. Production migration requires written provider retention/backup terms, independent backups and explicit user approval.

## Explicit non-goals

- This document does not select Reverhost, EthioDeploy or any other host.
- It does not authorize creating accounts, entering credentials, deploying, spending money or moving user data.
- It does not claim production readiness, durable hosted storage, AI media generation or live browser acceptance.
