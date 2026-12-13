import fs from 'node:fs';
import path from 'node:path';
import { resolveDataDirectory } from './storagePaths.ts';
import { readJsonFile, writeJsonFileAtomic } from './atomicJsonFile.ts';
import { getProviderMatrix } from './providers/providerRegistry.ts';
import { commitQuota, getQuotaSnapshot, reconcileQuotaReservations, releaseQuota, reserveQuota, reserveQuotaBatch, type UserUsageLedger } from './quotaLedger.ts';

export const FREE_TIER_MODELS = ['gemini-4-hydrogen', 'local-llm'] as const;
export type FreeTierModel = (typeof FREE_TIER_MODELS)[number];

export const PAID_ONLY_MODELS = [
  'gemini-4-carbon',
  'gemini-4-neon',
  'gemini-4-argon',
  'gemini-3-pro-image',
  'gemini-nano-banana-3',
  'gemini-3.1-flash-lite-image',
  'gemini-omni-1.2-flash',
  'genie-4',
  'lyria-3-clip-preview',
  'lyria-3-pro-preview',
] as const;

export const FREE_MODE_DAILY_LIMIT = 40;
export const UNAVAILABLE_IN_FREE_MODE_MSG = 'This feature is unavailable in Free Mode.';

export const STUDIO_FEATURES = {
  full_story_analysis: {
    label: 'Complete Story Analysis & Story Bible',
    availableInFreeMode: true,
    model: 'gemini-4-hydrogen' as FreeTierModel,
    freeAlternative: 'Review & edit Story Bible, characters, locations, and timeline manually.',
  },
  episode_plan: {
    label: 'Automatic Episode, Scene & Shot Planning',
    availableInFreeMode: true,
    model: 'gemini-4-hydrogen' as FreeTierModel,
    freeAlternative: 'Create and edit episodes, scenes, clip durations, and prompts manually.',
  },
  story_outline: {
    label: 'Story Bible & Episode Outline',
    availableInFreeMode: true,
    model: 'gemini-4-hydrogen' as FreeTierModel,
    freeAlternative: 'Edit your story bible and episode outline manually at any time.',
  },
  scene_breakdown: {
    label: 'Automatic Scene & Shot Breakdown',
    availableInFreeMode: true,
    model: 'gemini-4-hydrogen' as FreeTierModel,
    freeAlternative: 'Add and reorder scene cards manually in the episode breakdown editor.',
  },
  urdu_dialogue: {
    label: 'Urdu Dialogue & Voice Script Preparation',
    availableInFreeMode: true,
    model: 'gemini-4-hydrogen' as FreeTierModel,
    freeAlternative: 'Author Urdu dialogue and speaker cues directly in the script editor.',
  },
  continuity_audit: {
    label: 'Character Continuity Audit',
    availableInFreeMode: true,
    model: 'gemini-4-hydrogen' as FreeTierModel,
    freeAlternative: 'Review locked character IDs, wardrobe notes, and voice tags side-by-side.',
  },
  ai_image_generation: {
    label: 'AI Character & Storyboard Image Generation',
    availableInFreeMode: false,
    message: UNAVAILABLE_IN_FREE_MODE_MSG,
    freeAlternative:
      'Upload authorized character reference images (PNG/JPEG/WebP) from your device and export shot image prompts.',
  },
  ai_video_generation: {
    label: 'AI Video Clip Generation',
    availableInFreeMode: false,
    message: 'Video generation is currently unavailable because no working video provider is connected.',
    freeAlternative:
      'Use auto-prepared shot video prompts and upload manually rendered Episode_XX_Scene_XX_Clip_XXX.mp4 files.',
  },
  ai_voice_generation: {
    label: 'AI Urdu Voice-Over & Voice Cloning',
    availableInFreeMode: false,
    message: 'No Urdu TTS provider has verified free, no-card access for this account. Automatic voice generation stays disabled until a real Urdu audio test and zero-cost eligibility check both pass.',
    freeAlternative:
      'Keep the permanent character voice profiles and dialogue/emotion cues; attach manually recorded WAV files until a verified zero-cost TTS provider is available.',
  },
  ai_lipsync: {
    label: 'AI Facial Lip-Sync',
    availableInFreeMode: false,
    message: UNAVAILABLE_IN_FREE_MODE_MSG,
    freeAlternative:
      'Keep separate MP4 video and WAV/MP3 Urdu dialogue files organized in numeric order.',
  },
};

export function isFreeTierModel(model: string): model is FreeTierModel {
  return (FREE_TIER_MODELS as readonly string[]).includes(model);
}

export function assertFreeTierModel(model: string): FreeTierModel {
  if (!isFreeTierModel(model)) {
    throw new Error(
      `${UNAVAILABLE_IN_FREE_MODE_MSG} Model "${model}" is not on the app's Free Mode allowlist (${FREE_TIER_MODELS.join(', ')}).`
    );
  }
  if (model === 'local-llm' && !process.env.LOCAL_LLM_BASE_URL?.trim()) {
    throw new Error('LOCAL_LLM_BASE_URL is not configured on the server for local-llm.');
  }
  return model;
}

export function getFullCapabilitiesPayload(uid: string) {
  const usage = getUserUsage(uid);
  return {
    freeMode: true as const,
    paidFeaturesEnabled: false as const,
    dailyLimit: usage.limit,
    dailyUsed: usage.used,
    remainingToday: usage.remaining,
    quotaDate: usage.date,
    allowedModels: FREE_TIER_MODELS,
    providers: getProviderMatrix(),
    features: STUDIO_FEATURES,
  };
}

const DATA_DIR = resolveDataDirectory(process.env.DASTAAN_DATA_DIR);
const USAGE_FILE = path.join(DATA_DIR, 'usage.json');

interface UsageRecord {
  [uid: string]: UserUsageLedger;
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function isUsageRecord(value: unknown): value is UsageRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.values(value as Record<string, unknown>).every((entry) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false;
    const record = entry as Record<string, unknown>;
    if (record.date !== undefined && typeof record.date !== 'string') return false;
    if (record.count !== undefined && (typeof record.count !== 'number' || !Number.isFinite(record.count) || record.count < 0)) return false;
    if (record.days === undefined) return true;
    if (!record.days || typeof record.days !== 'object' || Array.isArray(record.days)) return false;
    return Object.values(record.days as Record<string, unknown>).every((day) => {
      if (!day || typeof day !== 'object' || Array.isArray(day)) return false;
      const value = day as Record<string, unknown>;
      if (typeof value.used !== 'number' || !Number.isFinite(value.used) || value.used < 0) return false;
      if (!value.reservations || typeof value.reservations !== 'object' || Array.isArray(value.reservations)) return false;
      return Object.values(value.reservations as Record<string, unknown>).every(
        (state) => state === 'reserved' || state === 'committed' || state === 'released'
      );
    });
  });
}

function readUsage(): UsageRecord {
  ensureDataDir();
  return readJsonFile<UsageRecord>(USAGE_FILE, {}, isUsageRecord);
}

function writeUsage(usage: UsageRecord): void {
  writeJsonFileAtomic(USAGE_FILE, usage);
}

export function getUserUsage(uid: string): {
  date: string;
  used: number;
  committed: number;
  reserved: number;
  limit: number;
  remaining: number;
} {
  const today = todayKey();
  return getQuotaSnapshot(readUsage()[uid], today, FREE_MODE_DAILY_LIMIT);
}

export function reserveUserQuota(
  uid: string,
  reservationId: string
): ReturnType<typeof getUserUsage> {
  const today = todayKey();
  const usage = readUsage();
  usage[uid] = reserveQuota(usage[uid], today, reservationId, FREE_MODE_DAILY_LIMIT);
  writeUsage(usage);
  return getQuotaSnapshot(usage[uid], today, FREE_MODE_DAILY_LIMIT);
}

/**
 * Persist an all-or-nothing reservation for a planned multi-provider-call job.
 * The returned ledger is written once, so callers never reserve only a prefix
 * of the planned calls when the daily free allowance is insufficient.
 */
export function reserveUserQuotaBatch(
  uid: string,
  reservationIds: string[]
): ReturnType<typeof getUserUsage> {
  if (!uid.trim()) throw new Error('A user ID is required for quota reservation.');
  const today = todayKey();
  const usage = readUsage();
  usage[uid] = reserveQuotaBatch(usage[uid], today, reservationIds, FREE_MODE_DAILY_LIMIT);
  writeUsage(usage);
  return getQuotaSnapshot(usage[uid], today, FREE_MODE_DAILY_LIMIT);
}

export function commitUserQuota(uid: string, reservationId: string): ReturnType<typeof getUserUsage> {
  const usage = readUsage();
  const entry = usage[uid];
  const reservationDate = Object.entries(entry?.days || {}).find(
    ([, day]) => Object.prototype.hasOwnProperty.call(day.reservations || {}, reservationId)
  )?.[0] || entry?.date || todayKey();
  usage[uid] = commitQuota(entry, reservationDate, reservationId);
  writeUsage(usage);
  return getQuotaSnapshot(usage[uid], todayKey(), FREE_MODE_DAILY_LIMIT);
}

export function releaseUserQuota(uid: string, reservationId: string): ReturnType<typeof getUserUsage> {
  const usage = readUsage();
  const entry = usage[uid];
  const reservationDate = Object.entries(entry?.days || {}).find(
    ([, day]) => Object.prototype.hasOwnProperty.call(day.reservations || {}, reservationId)
  )?.[0] || entry?.date || todayKey();
  usage[uid] = releaseQuota(entry, reservationDate, reservationId);
  writeUsage(usage);
  return getQuotaSnapshot(usage[uid], todayKey(), FREE_MODE_DAILY_LIMIT);
}

export function reconcileQuotaForPersistedJobs(
  jobs: Array<{
    ownerId: string;
    quotaReservationId?: string;
    status: string;
    providerCalls?: Array<{ reservationId: string; state: string }>;
  }>
): void {
  const usage = readUsage();
  const statusesByOwner: Record<string, Record<string, string>> = {};
  for (const job of jobs) {
    statusesByOwner[job.ownerId] ||= {};
    const mapped = statusesByOwner[job.ownerId];
    if (job.providerCalls?.length) {
      for (const call of job.providerCalls) {
        // A committed/settled call means the provider may have received it:
        // preserve its charge even if a crash interrupted the job write.
        if (call.state === 'committed' || call.state === 'succeeded' || call.state === 'failed') {
          mapped[call.reservationId] = 'completed';
        } else if (call.state === 'released') {
          mapped[call.reservationId] = 'failed';
        } else {
          mapped[call.reservationId] =
            ['pending', 'queued', 'processing', 'running'].includes(job.status)
              ? job.status
              : 'failed';
        }
      }
    }
    // Legacy jobs may not yet have a providerCalls array.
    if (job.quotaReservationId && !mapped[job.quotaReservationId]) {
      mapped[job.quotaReservationId] = job.status;
    }
  }

  let changed = false;
  for (const [uid, entry] of Object.entries(usage)) {
    const reconciled = reconcileQuotaReservations(entry, statusesByOwner[uid] || {});
    if (JSON.stringify(reconciled) !== JSON.stringify(entry)) {
      usage[uid] = reconciled || entry;
      changed = true;
    }
  }
  if (changed) writeUsage(usage);
}

export function getUserQuotaReservationState(
  uid: string,
  reservationId: string
): 'reserved' | 'committed' | 'released' | undefined {
  const entry = readUsage()[uid];
  for (const day of Object.values(entry?.days || {})) {
    const state = day.reservations?.[reservationId];
    if (state) return state;
  }
  return undefined;
}
