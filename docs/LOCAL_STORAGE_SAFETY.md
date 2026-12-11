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

## Remaining limitations

The job file and usage file are still separate. A process crash can occur between writes, and recovery only reconciles quota against the job snapshot available at startup. This does not provide a transaction across files, cross-process locking, or safe multi-instance coordination. File flush/rename also does not prove survival of an ephemeral host's redeploy or disk loss.

Do not deploy multiple server processes against the same files or use an ephemeral filesystem while assuming data is durable. Production still needs a shared transactional persistence layer or an explicitly provisioned persistent single-instance host with backup/restore and restart acceptance tests. No paid storage, billing, or Firebase plan change is included.
