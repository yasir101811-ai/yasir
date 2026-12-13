# Local JSON persistence safety

The current server still stores jobs in `data/jobs.json` and daily quota records in `data/usage.json`. This is a single-process local-disk implementation, not a transactional database or a durable multi-instance store.

## Changes made

- JSON parse failures and unexpected top-level/nested structures now fail closed. They are no longer silently interpreted as empty job or quota databases, which could otherwise hide records and reset effective quota accounting.
- Writes use unique same-directory temporary files, exclusive creation, file flush, and atomic rename to avoid exposing partially written JSON files to readers.
- On worker startup, quota reservations are reconciled against persisted jobs:
  - active pending/queued/processing jobs keep their reservation;
  - completed jobs with a still-reserved slot are committed;
  - processing jobs whose slot was already committed before a crash are not automatically replayed; they are marked failed with a clear message so a provider request is not silently duplicated;
  - failed/cancelled jobs release a still-reserved slot;
  - reservations with no persisted job are released as interrupted enqueue attempts.
- Tests cover malformed JSON, unexpected shapes, atomic write/read, temp cleanup, quota recovery states, and reservations crossing UTC midnight.
- Added a lossless story chunking utility that keeps canonical non-overlapping source ranges separate from overlapping context windows. It avoids splitting UTF-16 surrogate pairs and can reconstruct the exact original source from core chunks. A focused test suite is registered in CI.

## Remaining limitations

Full-story analysis is now wired to the lossless chunk plan and worker: it creates up to 16 ordered source chunks, reserves quota per provider call, persists the execution/provider-call ledgers before each call, saves each validated result before advancing, and merges only after all chunks succeed. Locked character records are supplied to the merge and remain authoritative. The configured full-story-analysis ceiling is 180,000 characters, matching the editor limit; the plan still rejects stories requiring more than 16 chunks. This is deterministic structural merging, not semantic reconciliation: duplicated or evolving events, chronology conflicts, cross-chunk aliases, and subtle character continuity still require a human review. Episode planning is a separate, non-chunked operation capped at 100,000 combined source characters. Do not raise either limit until its complete end-to-end workflow and reconciliation tests justify it.

The job file and usage file are still separate. A process crash can occur between writes, and recovery only reconciles quota against the job snapshot available at startup. This does not provide a transaction across files, cross-process locking, or safe multi-instance coordination. File flush/rename also does not prove survival of an ephemeral host's redeploy or disk loss.

Do not deploy multiple server processes against the same files or use an ephemeral filesystem while assuming data is durable. Production still needs a shared transactional persistence layer or an explicitly provisioned persistent single-instance host with backup/restore and restart acceptance tests. No paid storage, billing, or Firebase plan change is included.
