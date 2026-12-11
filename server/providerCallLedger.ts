export type ProviderCallState =
  | 'reserved'
  | 'committed'
  | 'succeeded'
  | 'failed'
  | 'released';

export interface ProviderCallRecord {
  reservationId: string;
  state: ProviderCallState;
}

export type ProviderCallLedger = ProviderCallRecord[];

/** Build the persisted per-call state from an already-reserved quota batch. */
export function createProviderCallLedger(reservationIds: string[]): ProviderCallLedger {
  if (reservationIds.length === 0) throw new Error('At least one provider call is required.');
  if (reservationIds.some((id) => typeof id !== 'string' || !id.trim())) {
    throw new Error('Every provider call needs a non-empty reservation ID.');
  }
  if (new Set(reservationIds).size !== reservationIds.length) {
    throw new Error('Provider call reservation IDs must be unique.');
  }
  return reservationIds.map((reservationId) => ({ reservationId, state: 'reserved' }));
}

/**
 * Mark the call committed immediately before entering the provider. A committed
 * call is never automatically replayed after a crash because delivery may have
 * reached the provider even when the response was lost.
 */
export function commitProviderCall(
  ledger: ProviderCallLedger,
  reservationId: string
): ProviderCallLedger {
  return transition(ledger, reservationId, 'reserved', 'committed');
}

/** Settle a call whose provider invocation has returned or failed. */
export function settleProviderCall(
  ledger: ProviderCallLedger,
  reservationId: string,
  outcome: 'succeeded' | 'failed'
): ProviderCallLedger {
  return transition(ledger, reservationId, 'committed', outcome);
}

/** Only a call that never entered the provider can release its reserved slot. */
export function releaseProviderCall(
  ledger: ProviderCallLedger,
  reservationId: string
): ProviderCallLedger {
  return transition(ledger, reservationId, 'reserved', 'released');
}

/**
 * Startup policy: keep unstarted calls only while the parent job is active.
 * Started/committed calls remain committed and are never replayed automatically.
 */
export function recoverProviderCallLedger(
  ledger: ProviderCallLedger,
  parentJobStatus: 'pending' | 'queued' | 'processing' | 'running' | 'completed' | 'failed' | 'cancelled'
): ProviderCallLedger {
  if (parentJobStatus === 'pending' || parentJobStatus === 'queued') return ledger.map((call) => ({ ...call }));
  return ledger.map((call) =>
    call.state === 'reserved' ? { ...call, state: 'released' } : { ...call }
  );
}

function transition(
  ledger: ProviderCallLedger,
  reservationId: string,
  expected: ProviderCallState,
  next: ProviderCallState
): ProviderCallLedger {
  const index = ledger.findIndex((call) => call.reservationId === reservationId);
  if (index < 0) throw new Error(`Provider call "${reservationId}" was not found.`);
  const current = ledger[index];
  if (current.state === next) return ledger.map((call) => ({ ...call }));
  if (current.state !== expected) {
    throw new Error(`Invalid provider call transition: ${current.state} -> ${next}.`);
  }
  return ledger.map((call, i) => i === index ? { ...call, state: next } : { ...call });
}

/** Validate persisted ledgers before they are trusted for quota recovery. */
export function isValidProviderCallLedger(value: unknown): value is ProviderCallLedger {
  if (!Array.isArray(value) || value.length === 0) return false;
  const ids = new Set<string>();
  let committedCount = 0;
  for (const call of value) {
    if (!call || typeof call !== 'object' || Array.isArray(call)) return false;
    const record = call as Record<string, unknown>;
    if (typeof record.reservationId !== 'string' || !record.reservationId.trim()
      || !['reserved', 'committed', 'succeeded', 'failed', 'released'].includes(String(record.state))
      || ids.has(record.reservationId)) return false;
    ids.add(record.reservationId);
    if (record.state === 'committed') committedCount += 1;
  }
  // The worker is sequential: at most one provider call can be in flight per job.
  return committedCount <= 1;
}
