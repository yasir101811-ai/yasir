export type QuotaReservationState = 'reserved' | 'committed' | 'released';

export interface UsageDayLedger {
  used: number;
  reservations: Record<string, QuotaReservationState>;
}

export interface UserUsageLedger {
  // Legacy fields are retained for migration from the previous usage.json shape.
  date?: string;
  count?: number;
  days?: Record<string, UsageDayLedger>;
}

export interface QuotaSnapshot {
  date: string;
  used: number;
  committed: number;
  reserved: number;
  limit: number;
  remaining: number;
}

function readDay(entry: UserUsageLedger | undefined, date: string): UsageDayLedger {
  const existing = entry?.days?.[date];
  if (existing) {
    return {
      used: Math.max(0, Number(existing.used) || 0),
      reservations: { ...(existing.reservations || {}) },
    };
  }
  const legacyCount = entry?.date === date ? Math.max(0, Number(entry.count) || 0) : 0;
  return { used: legacyCount, reservations: {} };
}

function withDay(
  entry: UserUsageLedger | undefined,
  date: string,
  day: UsageDayLedger
): UserUsageLedger {
  const reserved = Object.values(day.reservations).filter((state) => state === 'reserved').length;
  return {
    ...(entry || {}),
    date,
    count: day.used + reserved,
    days: {
      ...(entry?.days || {}),
      [date]: day,
    },
  };
}

export function getQuotaSnapshot(
  entry: UserUsageLedger | undefined,
  date: string,
  limit: number
): QuotaSnapshot {
  const day = readDay(entry, date);
  const reserved = Object.values(day.reservations).filter((state) => state === 'reserved').length;
  const committed = day.used;
  const used = committed + reserved;
  return {
    date,
    used,
    committed,
    reserved,
    limit,
    remaining: Math.max(0, limit - used),
  };
}

export function reserveQuota(
  entry: UserUsageLedger | undefined,
  date: string,
  reservationId: string,
  limit: number
): UserUsageLedger {
  if (!reservationId.trim()) throw new Error('A quota reservation ID is required.');
  const priorState = Object.values(entry?.days || {})
    .map((day) => day.reservations?.[reservationId])
    .find((state) => state !== undefined);
  if (priorState === 'reserved' || priorState === 'committed') return entry || {};
  if (priorState === 'released') {
    throw new Error('This quota reservation was already released. A new reservation ID is required.');
  }
  const day = readDay(entry, date);

  const snapshot = getQuotaSnapshot(withDay(entry, date, day), date, limit);
  if (snapshot.used >= limit) {
    throw new Error(
      `Daily Free Mode limit reached (${limit} free AI requests per day). Edit scripts manually or try again after UTC midnight.`
    );
  }

  day.reservations[reservationId] = 'reserved';
  return withDay(entry, date, day);
}

/**
 * Atomically reserves every provider-call slot needed by a planned multi-call
 * job. If any ID is invalid/released or the daily budget is insufficient, the
 * original ledger is returned unchanged by throwing before any reservation is
 * written. Callers must persist this returned ledger in one write.
 */
export function reserveQuotaBatch(
  entry: UserUsageLedger | undefined,
  date: string,
  reservationIds: string[],
  limit: number
): UserUsageLedger {
  if (reservationIds.length === 0) throw new Error('At least one quota reservation ID is required.');
  if (reservationIds.some((id) => typeof id !== 'string' || !id.trim())) {
    throw new Error('Every quota reservation ID must be a non-empty string.');
  }
  if (new Set(reservationIds).size !== reservationIds.length) {
    throw new Error('Quota reservation IDs in a batch must be unique.');
  }

  const priorStates = new Map<string, QuotaReservationState | undefined>();
  for (const id of reservationIds) {
    const state = Object.values(entry?.days || {})
      .map((day) => day.reservations?.[id])
      .find((value) => value !== undefined);
    if (state === 'released') {
      throw new Error(`Quota reservation "${id}" was already released. A new reservation ID is required.`);
    }
    priorStates.set(id, state);
  }

  const newReservationCount = [...priorStates.values()].filter((state) => state === undefined).length;
  const day = readDay(entry, date);
  const snapshot = getQuotaSnapshot(withDay(entry, date, day), date, limit);
  if (snapshot.used + newReservationCount > limit) {
    throw new Error(
      `Daily Free Mode limit reached (${limit} free AI requests per day). The complete multi-call batch was not reserved.`
    );
  }

  for (const [id, state] of priorStates) {
    if (state === undefined) day.reservations[id] = 'reserved';
  }
  return withDay(entry, date, day);
}

export function commitQuota(
  entry: UserUsageLedger | undefined,
  date: string,
  reservationId: string
): UserUsageLedger {
  const day = readDay(entry, date);
  const state = day.reservations[reservationId];
  if (state === 'committed') return withDay(entry, date, day);
  if (state !== 'reserved') {
    throw new Error('Cannot commit a quota reservation that is missing or already released.');
  }
  day.reservations[reservationId] = 'committed';
  day.used += 1;
  return withDay(entry, date, day);
}

export function releaseQuota(
  entry: UserUsageLedger | undefined,
  date: string,
  reservationId: string
): UserUsageLedger {
  const day = readDay(entry, date);
  if (day.reservations[reservationId] === 'reserved') {
    day.reservations[reservationId] = 'released';
  }
  // Committed reservations are deliberately never refunded; repeated release calls are harmless.
  return withDay(entry, date, day);
}

export function reconcileQuotaReservations(
  entry: UserUsageLedger | undefined,
  jobStatuses: Record<string, string>
): UserUsageLedger | undefined {
  if (!entry?.days) return entry;
  let reconciled = entry;
  for (const [date, day] of Object.entries(entry.days)) {
    for (const [reservationId, state] of Object.entries(day.reservations || {})) {
      if (state !== 'reserved') continue;
      const jobStatus = jobStatuses[reservationId];
      if (jobStatus === 'completed') {
        reconciled = commitQuota(reconciled, date, reservationId);
      } else if (jobStatus === undefined || jobStatus === 'failed' || jobStatus === 'cancelled') {
        // A reservation with no persisted job is an interrupted enqueue; terminal jobs no longer need a hold.
        reconciled = releaseQuota(reconciled, date, reservationId);
      }
      // Pending/queued/processing/running jobs retain their reservation.
    }
  }
  return reconciled;
}
