# Free Mode quota accounting

## Lifecycle

Each newly enqueued AI job receives a unique reservation ID and reserves one daily slot before it is written to the job queue.

- **Reserved:** counts against the daily limit while queued, processing, or waiting for an automatic transient retry.
- **Committed:** after generation returns successfully, the reservation is committed as one used request.
- **Released:** terminal generation failure or cancellation while still pending/queued releases the reservation.
- **Retry:** automatic transient retries keep the same reservation. A manual retry of a failed job receives a new reservation ID.
- **Idempotency:** repeating reserve or commit for the same reservation ID does not add another slot or committed use. A committed reservation is never refunded. A released ID cannot be reused.

The ledger migrates legacy `usage.json` records (`date` + `count`) into per-day entries without losing the current day's existing count. Reservations are associated with the UTC day on which they were created, including jobs that finish after midnight.

## Tests

Run `npm run test:quota-ledger`. Tests cover duplicate reserve/commit/release, daily limit enforcement, retry IDs, legacy usage migration, and reservations that cross UTC midnight. This test is included in GitHub Actions.

## Known limits — not yet production-safe

The current implementation stores quota data in `data/usage.json` and job data separately in `data/jobs.json`. Each file is atomically replaced, but the two-file operation is not a database transaction. A process crash between the writes can leave an orphan reservation or an incomplete job. The in-process job lock does not coordinate multiple Node processes or server instances. There is no automated reconciliation of orphan reservations.

Therefore:
- Run only a single server process if using this local-file implementation.
- Do not scale to multiple instances or deploy on ephemeral storage and assume quotas/jobs survive.
- Production release still requires a transactional shared store for jobs and quota reservations (or tested crash-recovery with equivalent guarantees).
- Do not interpret a successful CI run as proof of deployed storage durability.

No paid API, billing, or Firebase plan change is part of this implementation.
