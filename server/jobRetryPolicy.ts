import crypto from 'node:crypto';
import { reserveUserQuota } from './freeTierPolicy.ts';

type ReserveQuota = (ownerId: string, reservationId: string) => unknown;

export function isTransientProviderError(message: string): boolean {
  return /429|RESOURCE_EXHAUSTED|503|UNAVAILABLE|timeout|ECONNRESET/i.test(message);
}

/**
 * Reserve a distinct daily slot before an automatic retry is queued.
 * The callback is injectable so retry reservation behavior can be tested without
 * mutating the real on-disk quota ledger.
 */
export function reserveRetryAttemptQuota(
  ownerId: string,
  jobId: string,
  nextAttempt: number,
  reserve: ReserveQuota = reserveUserQuota
): { reservationId?: string; error?: string } {
  const reservationId = `job:${jobId}:attempt:${nextAttempt}:${crypto.randomBytes(6).toString('hex')}`;
  try {
    reserve(ownerId, reservationId);
    return { reservationId };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
