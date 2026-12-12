import { auth } from './firebase';
import type {
  CapabilitiesResponse,
  CharacterProfile,
  DiagnosticCheckResult,
  DramaProject,
  Episode,
  FreeTierModel,
  GenerationJob,
  JobType,
} from '../types/studio';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sign in with Google first to access server features.');
  }
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

async function parseJsonResponse<T>(res: Response): Promise<T> {
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed with status ${res.status}`);
  }
  return data;
}

export async function fetchHealth(): Promise<{
  ok: boolean;
  freeMode: boolean;
  paidFeaturesEnabled: boolean;
  allowedModels: FreeTierModel[];
  dailyLimit: number;
  hasGeminiKey: boolean;
}> {
  const res = await fetch('/api/health');
  return parseJsonResponse(res);
}

export async function fetchCapabilities(): Promise<CapabilitiesResponse> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/capabilities', { headers });
  return parseJsonResponse(res);
}

export async function fetchDiagnostics(): Promise<{
  checkedAt: string;
  freeMode: boolean;
  checks: DiagnosticCheckResult[];
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/diagnostics', { headers });
  return parseJsonResponse(res);
}

export async function extractStoryFile(params: {
  projectId?: string;
  fileName: string;
  mimeType: string;
  base64Data: string;
  preserveFile?: boolean;
}): Promise<{
  sourceType: 'txt' | 'docx' | 'pdf';
  fileName: string;
  extractedText: string;
  characterCount: number;
  wordCount: number;
  pageCount?: number;
  warnings: string[];
  sha256: string;
  assetId?: string;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/stories/extract', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  return parseJsonResponse(res);
}

export async function estimateFreeJob(params: {
  jobType: JobType;
  model: FreeTierModel;
  plannedUnits: number;
}): Promise<{
  freeMode: boolean;
  eligibleOnFreeTier: boolean | null;
  eligibilityStatus: 'unverified';
  jobType: JobType;
  model: FreeTierModel;
  plannedUnits: number;
  estimatedCostUsd: number;
  estimatedApiCalls: number;
  dailyUsed: number;
  dailyLimit: number;
  remainingToday: number;
  idempotencyKey: string;
  warning: string;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/estimate', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  return parseJsonResponse(res);
}

export async function enqueueFreeJob(params: {
  projectId: string;
  episodeId?: string;
  sceneId?: string;
  clipId?: string;
  jobType: JobType;
  model: FreeTierModel;
  idempotencyKey: string;
  confirmed: boolean;
  payload: {
    projectTitle: string;
    genre: string;
    language: string;
    logline: string;
    storyBible: string;
    originalStory?: string;
    preferredEpisodeCount?: number;
    desiredEpisodeMinutes?: number;
    supportedClipSeconds?: number;
    episodeNumber?: number;
    episodeTitle?: string;
    episodeSynopsis?: string;
    existingUrduScript?: string;
    userNotes?: string;
    characters: Array<{
      permanentCharacterCode: string;
      name: string;
      role: string;
      appearanceNotes?: string;
      facialFeatures?: string;
      hairstyle?: string;
      hairColour?: string;
      bodyBuild?: string;
      identifyingTraits?: string;
      wardrobeContinuity?: string;
      voiceProfileName: string;
      voiceTone?: string;
      continuityLocked: boolean;
    }>;
  };
}): Promise<{ job: GenerationJob; deduplicated: boolean }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/jobs', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  return parseJsonResponse(res);
}

export async function fetchProjectJobs(projectId?: string): Promise<{ jobs: GenerationJob[] }> {
  const headers = await getAuthHeaders();
  const qs = projectId ? `?projectId=${encodeURIComponent(projectId)}` : '';
  const res = await fetch(`/api/jobs${qs}`, { headers });
  return parseJsonResponse(res);
}

export async function retryJob(jobId: string): Promise<{ job: GenerationJob }> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/retry`, {
    method: 'POST',
    headers,
  });
  return parseJsonResponse(res);
}

export async function cancelJob(jobId: string): Promise<{ job: GenerationJob }> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/cancel`, {
    method: 'POST',
    headers,
  });
  return parseJsonResponse(res);
}

export async function uploadManualAsset(params: {
  projectId: string;
  assetId: string;
  fileName: string;
  mimeType: string;
  base64Data: string;
  rightsAuthorized: boolean;
}): Promise<{
  assetId: string;
  fileName: string;
  mimeType: string;
  byteSize: number;
  sha256: string;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/assets/upload', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  return parseJsonResponse(res);
}

export async function deleteManualAsset(projectId: string, assetId: string): Promise<void> {
  const headers = await getAuthHeaders();
  const res = await fetch(
    `/api/assets/${encodeURIComponent(projectId)}/${encodeURIComponent(assetId)}`,
    { method: 'DELETE', headers }
  );
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || `Asset deletion failed (HTTP ${res.status}).`);
  }
}

export async function downloadAssetBlob(
  projectId: string,
  assetId: string,
  asAttachment = true,
  expectedSha256?: string,
): Promise<{ blob: Blob; sha256: string | null }> {
  const expected = expectedSha256?.trim().toLowerCase();
  if (expectedSha256 !== undefined && (!expected || !/^[a-f0-9]{64}$/.test(expected))) {
    throw new Error('Saved asset SHA-256 identity is invalid.');
  }
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required');
  const token = await user.getIdToken();
  const qs = asAttachment ? '?download=1' : '';
  const res = await fetch(
    `/api/assets/${encodeURIComponent(projectId)}/${encodeURIComponent(assetId)}/download${qs}`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!res.ok) {
    throw new Error(`Could not download asset (HTTP ${res.status}).`);
  }
  const blob = await res.blob();
  const sha256 = res.headers.get('X-Asset-SHA256');
  if (expected && (!sha256 || sha256.toLowerCase() !== expected)) {
    throw new Error('Downloaded file does not match the saved asset SHA-256 identity.');
  }
  return { blob, sha256 };
}

export async function fetchAssetBlobUrl(
  projectId: string,
  assetId: string,
  expectedSha256?: string,
): Promise<string> {
  const { blob, sha256: serverSha256 } = await downloadAssetBlob(projectId, assetId, false);
  if (expectedSha256) {
    const expected = expectedSha256.trim().toLowerCase();
    if (!/^[a-f0-9]{64}$/.test(expected)) {
      throw new Error('Stored character reference checksum is invalid. Re-upload the approved reference image.');
    }
    const bytes = await blob.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const actual = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
    if (actual !== expected || (serverSha256 && serverSha256.toLowerCase() !== actual)) {
      throw new Error('Character reference image integrity check failed. The saved image does not match this character’s locked identity.');
    }
  }
  return URL.createObjectURL(blob);
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportVerifiedZipBundle(params: {
  project: DramaProject;
  characters: CharacterProfile[];
  episodes: Episode[];
  includeAssets: Array<{ assetId: string; fileName: string; folder?: string; kind?: string; mimeType?: string; byteSize?: number; sha256?: string; characterId?: string; episodeId?: string; rightsAuthorized?: boolean; archived?: boolean; sourceType?: string; dramaOrder?: number; episodeOrder?: number; sceneOrder?: number; clipOrder?: number; durationSeconds?: number }>;
}): Promise<{
  bundleName: string;
  fileCount: number;
  totalBytes: number;
  zipSha256: string;
  integrityVerified: boolean;
  includedSections: string[];
  blob: Blob;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/exports/zip', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const data = (await res.json()) as { error?: string };
    throw new Error(data.error || `ZIP export failed with status ${res.status}`);
  }
  const bundleHeader = res.headers.get('X-Export-Bundle-Name');
  const sectionsHeader = res.headers.get('X-Export-Included-Sections');
  let includedSections: string[] = [];
  try {
    includedSections = sectionsHeader ? JSON.parse(sectionsHeader) as string[] : [];
  } catch {
    throw new Error('ZIP export returned invalid integrity metadata.');
  }
  const bundleName = bundleHeader ? decodeURIComponent(bundleHeader) : '';
  const fileCount = Number(res.headers.get('X-Export-File-Count'));
  const totalBytes = Number(res.headers.get('X-Export-Total-Bytes'));
  const zipSha256 = res.headers.get('X-Export-SHA256') || '';
  const integrityVerified = res.headers.get('X-Export-Integrity-Verified') === 'true';
  if (
    !bundleName ||
    !Number.isSafeInteger(fileCount) ||
    fileCount < 1 ||
    !Number.isSafeInteger(totalBytes) ||
    totalBytes < 1 ||
    !/^[a-f0-9]{64}$/i.test(zipSha256) ||
    !integrityVerified ||
    res.headers.get('Content-Type')?.split(';')[0] !== 'application/zip'
  ) {
    throw new Error('ZIP export failed integrity metadata verification.');
  }
  const blob = await res.blob();
  if (blob.size !== totalBytes) {
    throw new Error('ZIP export size does not match its verified metadata.');
  }
  return { bundleName, fileCount, totalBytes, zipSha256, integrityVerified, includedSections, blob };
}
