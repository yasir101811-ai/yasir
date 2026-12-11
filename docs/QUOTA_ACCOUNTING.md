# Free Mode quota accounting

## Current lifecycle

Each newly enqueued AI job receives one unique reservation ID and reserves one daily slot before it is written to the job queue.

- **Reserved:** counts against the daily limit while queued, processing, or waiting for an automatic transient retry.
- **Committed:** after the job's generation function returns successfully, the reservation is committed as one used slot.
- **Released:** terminal generation failure or cancellation while its reservation is still held releases the slot.
- **Automatic retry:** transient retries keep the same reservation; they do not reserve again.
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

**One quota slot currently represents one AI job, not one underlying provider API invocation.** The current generation paths generally make one structured model request per job, and automatic transient retries reuse the same reservation. This is not a per-token or per-provider-call billing meter.

This distinction becomes critical before integrating long-story chunking: a chunked job may call the model several times (chunk extraction, reconciliation, chronology validation, etc.). Counting that entire pipeline as one slot could undercount actual provider requests and exceed the intended Free Mode quota. Do not enable multi-call chunk orchestration until the quota policy is explicitly defined and implemented for every provider invocation, including retries, partial failures, cancellation, and restart recovery. Any new call ledger must be idempotent and safely persisted with the job state.

## Tests

Run `npm run test:quota-ledger`. Tests cover duplicate reserve/commit/release, daily limit enforcement, retry IDs, legacy usage migration, reservations crossing UTC midnight, and startup reconciliation states. This suite is included in GitHub Actions.

## Known limits — not yet production-safe

The current implementation stores quota data in `data/usage.json` and job data in `data/jobs.json`. Each file is atomically replaced, but the two-file operation is not a database transaction. A process crash between the writes can leave an orphan reservation or an incomplete job. The in-process job lock does not coordinate multiple Node processes or server instances. Startup reconciliation reduces orphaned reservations after a single-process restart, but it cannot make the two files transactional or provide multi-instance safety.

Therefore:
- Run only a single server process if using this local-file implementation.
- Do not scale to multiple instances or deploy on ephemeral storage and assume quotas/jobs survive.
- Production release still requires a transactional shared store for jobs and quota reservations, or a strictly single persistent instance with tested crash recovery and backup/restore.
- Do not interpret a successful CI run as proof of deployed storage durability.

No paid API, billing, or Firebase plan change is part of this implementation.
