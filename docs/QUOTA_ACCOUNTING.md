# Free Mode quota accounting

## Current lifecycle

Each queued job starts with a unique reservation for its first provider attempt. The current generation functions make one structured provider request per job execution.

- **Reserved:** counts against the daily limit while queued, before a provider attempt starts.
- **Committed:** immediately before entering the provider call, after model allowlist and provider credential/configuration preflight. This is intentionally conservative: timeouts and provider errors after invocation begins still consume a slot because the provider may have received the request.
- **Released:** a reservation is released only when the provider call was not entered (for example, local validation/configuration failure) or a queued job is cancelled before processing.
- **Automatic retry:** each transient retry gets a fresh reservation ID and therefore consumes another daily slot. The previous attempt remains committed. If the daily limit has been reached, the automatic retry is stopped and the job becomes failed with an explicit quota error.
- **Manual retry:** a failed job receives a new reservation ID.
- **Idempotency:** repeating reserve or commit for the same reservation ID does not add another slot or committed use. A committed reservation is never refunded. A released ID cannot be reused.
- **UTC day:** reservations are associated with the UTC day on which they were created, including jobs that finish after midnight.
- **Legacy migration:** legacy `usage.json` records (`date` + `count`) are migrated into per-day entries without losing the current day's existing count.

## Startup recovery

On startup, the server reconciles quota reservations against the persisted job snapshot before opening API traffic:

- Active pending/queued/processing jobs retain their reservation.
- Completed jobs with a still-reserved slot are committed.
- Failed/cancelled jobs release any still-reserved slot.
- Reservations with no corresponding persisted job are released as interrupted enqueue attempts.
- A processing job whose quota was already committed before a crash is marked failed for manual review/retry instead of being automatically replayed, avoiding an unintentional duplicate provider request.

## Important metering limitation

**The current implementation charges one quota slot for each provider-attempt execution, including each automatic transient retry.** Current job types issue one structured provider request per execution, so this closes the previous retry-under-counting gap for today's single-call job flow.

This is not yet a general per-invocation call ledger for multi-call jobs. Before long-story chunk orchestration, each chunk extraction, reconciliation, chronology validation, and any retry must receive its own persisted idempotent call ID and reservation. A single job-level reservation must never be reused for several provider calls. Do not enable multi-call chunk orchestration until that call-level ledger is integrated and tested for partial failures, cancellation, restart recovery, and idempotent replay.

A quota slot is committed just before entering the provider call. If the process crashes after commit but before the request is actually sent, the slot may be conservatively consumed without a completed network request. This avoids replaying a potentially-sent request without charging it.

## Tests

Run `npm run test:quota-ledger`, `npm run test:job-retry-policy`, and `npm run test:job-retry-integration`. The quota ledger tests cover duplicate reserve/commit/release, daily limit enforcement, retry IDs, legacy usage migration, reservations crossing UTC midnight, and startup reconciliation states. The retry-policy tests cover transient-error classification, a distinct reservation ID for each automatic retry, and stopping retries when the daily quota reservation fails. The worker integration test drives the real persisted job worker with a mocked local OpenAI-compatible endpoint: it verifies that a transient first attempt followed by success commits two separate daily slots, and that exhausting the quota prevents a second provider attempt. All three suites are included in GitHub Actions.

## Known limits — not yet production-safe

The current implementation stores quota data in `data/usage.json` and job data in `data/jobs.json`. Each JSON file is written to a unique same-directory temporary file, file contents are flushed, the file is atomically renamed, and the parent directory is fsynced on supported POSIX filesystems. This improves single-file crash durability but the two-file operation is not a database transaction. A process crash between the writes can leave an orphan reservation or an incomplete job. The in-process job lock does not coordinate multiple Node processes or server instances. Startup reconciliation reduces orphaned reservations after a single-process restart, but it cannot make the two files transactional or provide multi-instance safety.

Therefore:
- Run only a single server process if using this local-file implementation.
- Do not scale to multiple instances or deploy on ephemeral storage and assume quotas/jobs survive.
- Production release still requires a transactional shared store for jobs and quota reservations, or a strictly single persistent instance with tested crash recovery and backup/restore.
- Do not interpret a successful CI run as proof of deployed storage durability.

No paid API, billing, or Firebase plan change is part of this implementation.
