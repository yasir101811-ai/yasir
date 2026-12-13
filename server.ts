import 'dotenv/config';
import { validateCharacterExportReferences } from './server/characterExportIntegrity.ts';
import { MAX_EXPORT_ASSET_BYTES, verifyExportAsset } from './server/exportAssetIntegrity.ts';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import JSZip from 'jszip';
import { initializeApp as initializeAdminApp, getApps as getAdminApps, getApp as getAdminApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import { verifyProjectOwnership } from './server/projectOwnership.ts';
import {
  FREE_MODE_DAILY_LIMIT,
  FREE_TIER_MODELS,
  UNAVAILABLE_IN_FREE_MODE_MSG,
  assertFreeTierModel,
  getFullCapabilitiesPayload,
  getUserUsage,
} from './server/freeTierPolicy.ts';
import {
  cancelUserJob,
  enqueueJob,
  getUserJob,
  listUserJobs,
  resumePendingJobs,
  retryUserJob,
  type JobType,
} from './server/jobStore.ts';
import { extractStoryFromBuffer } from './server/storyExtractor.ts';
import { assertUploadMimeMatches, assertUploadSize, decodeStrictBase64, sanitizeUploadFileName } from './server/uploadValidation.ts';
import { writeNewFileAtomic } from './server/atomicAssetFile.ts';
import { ensureRealDirectoryTree, readRegularAssetFile } from './server/assetFilesystem.ts';
import { deleteOwnedAssetFiles } from './server/assetDeletion.ts';
import { getAssetDeletionHttpStatus } from './server/assetDeletionHttp.ts';
import { createJobRouter } from './server/jobRoutes.ts';
import { createProjectExportAuthorizationMiddleware } from './server/projectExportAccess.ts';
import { getProviderMatrix, probeGeminiTextAccess } from './server/providers/providerRegistry.ts';
import { resolveAppPort } from './server/listenPort.ts';
import { resolveDataDirectory } from './server/storagePaths.ts';
import { acquireSingleInstanceLock } from './server/singleInstanceLock.ts';
import { probeStorageDirectory } from './server/storageDiagnostics.ts';
import { registerSpeechAssetInFirestore } from './server/providers/speechFirestoreRegistration.ts';

const firebaseConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf-8')) as {
  projectId: string;
  firestoreDatabaseId: string;
};

const adminApp = getAdminApps().length
  ? getAdminApp()
  : initializeAdminApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAdminAuth(adminApp);
const adminDb = getAdminFirestore(adminApp, firebaseConfig.firestoreDatabaseId);

const DATA_DIR = resolveDataDirectory(process.env.DASTAAN_DATA_DIR);
const ASSETS_BASE_DIR = path.join(DATA_DIR, 'assets');
if (!fs.existsSync(ASSETS_BASE_DIR)) {
  fs.mkdirSync(ASSETS_BASE_DIR, { recursive: true });
}

interface AuthenticatedRequest extends Request {
  uid?: string;
  userEmail?: string;
}

function isValidSafeId(val: unknown): val is string {
  return typeof val === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(val);
}

async function ensureProjectOwner(req: AuthenticatedRequest, res: Response, projectId: unknown): Promise<boolean> {
  if (!isValidSafeId(projectId)) {
    res.status(400).json({ error: 'Invalid projectId.' });
    return false;
  }
  const result = await verifyProjectOwnership(req.uid!, projectId, async (id) => {
    const snapshot = await adminDb.collection('projects').doc(id).get();
    if (!snapshot.exists) return null;
    const data = snapshot.data();
    return typeof data?.ownerId === 'string' ? data.ownerId : null;
  });
  if (result.ok) return true;
  if (result.reason === 'unavailable') {
    console.error('Project ownership lookup failed; request denied.');
    res.status(503).json({ error: 'Project ownership could not be verified. Please retry.' });
    return false;
  }
  res.status(403).json({ error: 'Project not found or access denied.' });
  return false;
}

function resolveConfinedPath(baseDir: string, ...segments: string[]): string {
  const resolved = path.resolve(baseDir, ...segments);
  const normalizedBase = baseDir.endsWith(path.sep) ? baseDir : baseDir + path.sep;
  if (!resolved.startsWith(normalizedBase)) {
    throw new Error('Invalid path access outside storage boundary.');
  }
  return resolved;
}

async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Sign in with Google to access studio endpoints.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Missing bearer token.' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (decoded.email_verified !== true) {
      res.status(403).json({ error: 'Verified email required.' });
      return;
    }
    req.uid = decoded.uid;
    req.userEmail = decoded.email;
    next();
  } catch (err) {
    // Keep Firebase verifier internals out of client responses.
    // The client only needs to know that the supplied session is invalid.
    console.warn('Firebase ID token verification failed.');
    res.status(401).json({
      error: 'Invalid or expired authentication token.',
    });
  }
}

const ALLOWED_JOB_TYPES: readonly JobType[] = [
  'full_story_analysis',
  'episode_plan',
  'story_outline',
  'scene_breakdown',
  'urdu_dialogue',
  'continuity_audit',
  'prompt_synthesis',
];

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  // 35 MB binary uploads expand to roughly 47 MB when base64-encoded.
  app.use(express.json({ limit: '48mb' }));

  app.get('/api/health', (_req, res) => {
    const hasGeminiKey = Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    );
    res.json({
      ok: true,
      service: 'Dastaan Studio API',
      freeMode: true,
      paidFeaturesEnabled: false,
      allowedModels: FREE_TIER_MODELS,
      dailyLimit: FREE_MODE_DAILY_LIMIT,
      // Keep public health limited to operational status and non-sensitive policy.
    });
  });

  app.get('/api/capabilities', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json(getFullCapabilitiesPayload(req.uid!));
  });

  app.all('/api/paid/:feature', requireAuth, (_req, res) => {
    res.status(403).json({
      error: UNAVAILABLE_IN_FREE_MODE_MSG,
      availableInFreeMode: false,
      paidFeaturesEnabled: false,
    });
  });

  // Extract TXT / DOCX / PDF story files and preserve original file
  app.post('/api/stories/extract', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { projectId, fileName, mimeType, base64Data, preserveFile } = req.body as {
        projectId?: string;
        fileName?: string;
        mimeType?: string;
        base64Data?: string;
        preserveFile?: boolean;
      };

      if (preserveFile !== false && !await ensureProjectOwner(req, res, projectId)) return;
      if (!fileName || !base64Data) {
        res.status(400).json({ error: 'fileName and base64Data are required.' });
        return;
      }

      const safeFileName = sanitizeUploadFileName(fileName);

      const buffer = decodeStrictBase64(base64Data);
      if (buffer.length === 0 || buffer.length > 25 * 1024 * 1024) {
        res.status(400).json({ error: 'Story file must be between 1 byte and 25 MB.' });
        return;
      }

      const extension = path.extname(safeFileName).toLowerCase();
      const resolvedMime = mimeType && mimeType !== 'application/octet-stream'
        ? mimeType
        : extension === '.txt' ? 'text/plain'
          : extension === '.pdf' ? 'application/pdf'
            : extension === '.docx' ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
              : '';
      assertUploadMimeMatches(resolvedMime, buffer);
      const extraction = await extractStoryFromBuffer(buffer, safeFileName, resolvedMime);
      const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');

      let assetId: string | undefined;
      if (preserveFile !== false && isValidSafeId(projectId)) {
        assetId = `story_${crypto.randomBytes(6).toString('hex')}`;
        const projectDir = resolveConfinedPath(ASSETS_BASE_DIR, req.uid!, projectId);
        ensureRealDirectoryTree(ASSETS_BASE_DIR, req.uid!, projectId);
        const assetPath = resolveConfinedPath(projectDir, `${assetId}.bin`);
        const metaPath = resolveConfinedPath(projectDir, `${assetId}.meta.json`);
        writeNewFileAtomic(assetPath, buffer);
        try {
          writeNewFileAtomic(metaPath, Buffer.from(JSON.stringify({
            assetId,
            projectId,
            ownerId: req.uid,
            fileName: safeFileName.slice(0, 200),
            mimeType: resolvedMime,
            byteSize: buffer.length,
            sha256,
            createdAt: new Date().toISOString(),
          })));
        } catch (error) {
          try { fs.unlinkSync(assetPath); } catch { /* keep original metadata error */ }
          throw error;
        }
      }

      res.json({
        ...extraction,
        sha256,
        assetId,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Story text extraction failed.',
      });
    }
  });

  app.post('/api/estimate', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const { jobType, model, plannedUnits } = req.body as {
        jobType?: string;
        model?: string;
        plannedUnits?: number;
      };
      const verifiedModel = assertFreeTierModel(model || 'gemini-4-hydrogen');
      const usage = getUserUsage(req.uid!);
      const units = typeof plannedUnits === 'number' && plannedUnits > 0 ? Math.min(60, plannedUnits) : 1;
      const idempotencyKey = `idem_${crypto.randomBytes(10).toString('hex')}`;

      res.json({
        freeMode: true,
        eligibleOnFreeTier: null,
        eligibilityStatus: 'unverified',
        jobType: jobType || 'scene_breakdown',
        model: verifiedModel,
        plannedUnits: units,
        estimatedCostUsd: 0,
        estimatedApiCalls: 1,
        dailyUsed: usage.used,
        dailyLimit: usage.limit,
        remainingToday: usage.remaining,
        idempotencyKey,
        warning:
          `The model is on the app allowlist, but access for this Gemini project/local endpoint has not been verified. The request may fail. The app temporarily reserves one daily quota slot while the job is queued or retried, commits it only after successful generation, and releases it after a terminal failure. This local JSON ledger is not safe for multiple server instances. ${usage.remaining <= 5 ? `Low daily quota: ${usage.remaining}/${usage.limit} remaining.` : `${usage.remaining} of ${usage.limit} daily requests remain.`}`,

      });
    } catch (err) {
      res.status(403).json({
        error: err instanceof Error ? err.message : UNAVAILABLE_IN_FREE_MODE_MSG,
        eligibleOnFreeTier: false,
      });
    }
  });

  app.post('/api/jobs', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { projectId, episodeId, sceneId, clipId, jobType, model, idempotencyKey, confirmed, payload } = req.body as {
        projectId?: string;
        episodeId?: string;
        sceneId?: string;
        clipId?: string;
        jobType?: JobType;
        model?: string;
        idempotencyKey?: string;
        confirmed?: boolean;
        payload?: {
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
            ageRange?: string;
            appearanceNotes?: string;
            facialFeatures?: string;
            hairstyle?: string;
            hairColour?: string;
            bodyBuild?: string;
            identifyingTraits?: string;
            wardrobeContinuity?: string;
            speakingStyle?: string;
            voiceProfileName: string;
            voiceTone?: string;
            voiceDeliveryStyle?: string;
            referenceAssetId?: string;
            referenceAssetHash?: string;
            additionalRefAssetIds?: string[];
            continuityLocked: boolean;
          }>;
        };
      };

      if (!await ensureProjectOwner(req, res, projectId)) return;
      if (confirmed !== true) {
        res.status(400).json({ error: 'Explicit user confirmation is required before running an AI job.' });
        return;
      }
      if (!isValidSafeId(projectId)) {
        res.status(400).json({ error: 'Invalid projectId.' });
        return;
      }
      if (episodeId && !isValidSafeId(episodeId)) {
        res.status(400).json({ error: 'Invalid episodeId.' });
        return;
      }
      if (!jobType || !ALLOWED_JOB_TYPES.includes(jobType)) {
        res.status(400).json({ error: UNAVAILABLE_IN_FREE_MODE_MSG });
        return;
      }
      if (!idempotencyKey || typeof idempotencyKey !== 'string' || idempotencyKey.length < 8) {
        res.status(400).json({ error: 'Valid idempotencyKey is required to prevent duplicate requests.' });
        return;
      }
      if (!payload || typeof payload.projectTitle !== 'string') {
        res.status(400).json({ error: 'Missing project payload context.' });
        return;
      }

      const { job, deduplicated } = await enqueueJob({
        ownerId: req.uid!,
        projectId,
        episodeId,
        sceneId,
        clipId,
        jobType,
        model: model || 'gemini-4-hydrogen',
        idempotencyKey,
        payload,
      });

      res.status(deduplicated ? 200 : 202).json({
        job,
        deduplicated,
        usage: getUserUsage(req.uid!),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const status = msg.includes(UNAVAILABLE_IN_FREE_MODE_MSG) ? 403 : msg.includes('Daily Free Mode limit') ? 429 : 400;
      res.status(status).json({ error: msg });
    }
  });

  app.use('/api/jobs', createJobRouter({
    requireAuth,
    getUid: (req) => (req as AuthenticatedRequest).uid!,
    ensureProjectOwner: (req, res, projectId) => ensureProjectOwner(req as AuthenticatedRequest, res, projectId),
    listUserJobs,
    getUserJob,
    retryUserJob,
    cancelUserJob,
    getUserUsage,
  }));

  // Register a server-persisted generated WAV against its trusted character and episode records.
  app.post('/api/speech/assets/:projectId/:assetId/register', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { projectId, assetId } = req.params;
      const { characterId } = req.body as { characterId?: string };
      if (!await ensureProjectOwner(req, res, projectId)) return;
      if (!isValidSafeId(projectId) || !isValidSafeId(assetId) || !isValidSafeId(characterId)) {
        res.status(400).json({ error: 'Valid projectId, assetId, and characterId are required.' });
        return;
      }
      const projectDir = resolveConfinedPath(ASSETS_BASE_DIR, req.uid!, projectId);
      const metaPath = resolveConfinedPath(projectDir, `${assetId}.meta.json`);
      if (!fs.existsSync(metaPath)) {
        res.status(404).json({ error: 'Persisted speech asset metadata was not found.' });
        return;
      }
      const metadata = JSON.parse(readRegularAssetFile(metaPath).toString('utf-8')) as Record<string, unknown>;
      if (metadata.assetId !== assetId || metadata.projectId !== projectId || metadata.ownerId !== req.uid
        || metadata.mimeType !== 'audio/wav' || metadata.fileName !== `${assetId}.wav`) {
        res.status(403).json({ error: 'Persisted speech asset ownership or metadata verification failed.' });
        return;
      }
      const filePath = resolveConfinedPath(projectDir, `${assetId}.bin`);
      if (!fs.existsSync(filePath)) {
        res.status(404).json({ error: 'Persisted speech WAV file was not found.' });
        return;
      }
      const audioBytes = readRegularAssetFile(filePath);
      const actualHash = crypto.createHash('sha256').update(audioBytes).digest('hex');
      if (metadata.byteSize !== audioBytes.length || metadata.sha256 !== actualHash) {
        res.status(409).json({ error: 'Persisted speech WAV failed its integrity check.' });
        return;
      }
      const record = await registerSpeechAssetInFirestore({
        db: adminDb,
        ownerId: req.uid!,
        projectId,
        characterId,
        metadata: metadata as never,
        timestamp: new Date(),
      });
      res.status(201).json({ asset: record });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Speech asset registration failed.';
      const status = /already registered/.test(message) ? 409
        : /not found/.test(message) ? 404
          : /ownership|mismatch|identity|consent|bound/.test(message) ? 403 : 400;
      res.status(status).json({ error: message });
    }
  });

  // Persistent Manual Asset Upload (character refs, manual MP4/WebM clips, WAV/MP3 audio, story files)
  app.post('/api/assets/upload', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { projectId, assetId, fileName, mimeType, base64Data, rightsAuthorized } = req.body as {
        projectId?: string;
        assetId?: string;
        fileName?: string;
        mimeType?: string;
        base64Data?: string;
        rightsAuthorized?: boolean;
      };

      if (!await ensureProjectOwner(req, res, projectId)) return;
      if (!isValidSafeId(projectId) || !isValidSafeId(assetId)) {
        res.status(400).json({ error: 'Invalid projectId or assetId.' });
        return;
      }
      if (rightsAuthorized !== true) {
        res.status(400).json({ error: 'You must confirm rights authorization before uploading reference assets.' });
        return;
      }
      if (!fileName || !mimeType || !base64Data) {
        res.status(400).json({ error: 'Missing fileName, mimeType, or file data.' });
        return;
      }

      const buffer = decodeStrictBase64(base64Data);
      assertUploadSize(mimeType, buffer.length);
      assertUploadMimeMatches(mimeType, buffer);
      const safeFileName = sanitizeUploadFileName(fileName);
      const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
      const projectDir = resolveConfinedPath(ASSETS_BASE_DIR, req.uid!, projectId);
      ensureRealDirectoryTree(ASSETS_BASE_DIR, req.uid!, projectId);
      const filePath = resolveConfinedPath(projectDir, `${assetId}.bin`);
      const metaPath = resolveConfinedPath(projectDir, `${assetId}.meta.json`);

      writeNewFileAtomic(filePath, buffer);
      try {
        writeNewFileAtomic(metaPath, Buffer.from(JSON.stringify({
          assetId,
          projectId,
          ownerId: req.uid,
          fileName: safeFileName.slice(0, 200),
          mimeType,
          byteSize: buffer.length,
          sha256,
          createdAt: new Date().toISOString(),
        })));
      } catch (error) {
        try { fs.unlinkSync(filePath); } catch { /* keep original metadata error */ }
        throw error;
      }

      res.status(201).json({
        assetId,
        fileName: safeFileName.slice(0, 200),
        mimeType,
        byteSize: buffer.length,
        sha256,
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Asset upload failed.' });
    }
  });

  app.delete('/api/assets/:projectId/:assetId', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { projectId, assetId } = req.params;
      if (!await ensureProjectOwner(req, res, projectId)) return;
      if (!isValidSafeId(projectId) || !isValidSafeId(assetId)) {
        res.status(400).json({ error: 'Invalid asset parameters.' });
        return;
      }
      deleteOwnedAssetFiles({
        baseDir: ASSETS_BASE_DIR,
        ownerId: req.uid!,
        projectId,
        assetId,
      });
      res.status(204).end();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Asset deletion failed.';
      res.status(getAssetDeletionHttpStatus(err)).json({ error: message });
    }
  });

  app.get('/api/assets/:projectId/:assetId/download', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { projectId, assetId } = req.params;
      if (!await ensureProjectOwner(req, res, projectId)) return;
      if (!isValidSafeId(projectId) || !isValidSafeId(assetId)) {
        res.status(400).json({ error: 'Invalid asset parameters.' });
        return;
      }
      const projectDir = resolveConfinedPath(ASSETS_BASE_DIR, req.uid!, projectId);
      const filePath = resolveConfinedPath(projectDir, `${assetId}.bin`);
      const metaPath = resolveConfinedPath(projectDir, `${assetId}.meta.json`);
      if (!fs.existsSync(filePath) || !fs.existsSync(metaPath)) {
        res.status(404).json({ error: 'Asset not found.' });
        return;
      }
      const meta = JSON.parse(readRegularAssetFile(metaPath).toString('utf-8')) as {
        assetId?: unknown;
        projectId?: unknown;
        ownerId?: unknown;
        fileName?: unknown;
        mimeType?: unknown;
        sha256?: unknown;
        byteSize?: unknown;
      };
      if (meta.assetId !== assetId || meta.projectId !== projectId || meta.ownerId !== req.uid) {
        res.status(500).json({ error: 'Asset ownership metadata is invalid.' });
        return;
      }
      const safeFileName = sanitizeUploadFileName(meta.fileName);
      if (typeof meta.mimeType !== 'string') {
        res.status(500).json({ error: 'Asset MIME metadata is invalid.' });
        return;
      }
      const fileBytes = readRegularAssetFile(filePath);
      try {
        assertUploadSize(meta.mimeType, fileBytes.length);
      } catch {
        res.status(500).json({ error: 'Stored asset size is invalid.' });
        return;
      }
      if (meta.byteSize !== fileBytes.length) {
        res.status(500).json({ error: 'Stored asset size metadata does not match file contents.' });
        return;
      }
      const actualHash = crypto.createHash('sha256').update(fileBytes).digest('hex');
      if (typeof meta.sha256 !== 'string' || actualHash !== meta.sha256) {
        res.status(500).json({ error: 'File integrity checksum mismatch detected.' });
        return;
      }
      assertUploadMimeMatches(meta.mimeType, fileBytes);
      const asAttachment = req.query.download === '1';
      const asciiFileName = safeFileName.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/"/g, '');
      res.setHeader('Content-Type', meta.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Asset-SHA256', actualHash);
      res.setHeader(
        'Content-Disposition',
        `${asAttachment ? 'attachment' : 'inline'}; filename="${asciiFileName}"; filename*=UTF-8''${encodeURIComponent(safeFileName)}`
      );
      res.send(fileBytes);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to load asset.' });
    }
  });

  // Optional Flat ZIP Export (strictly NO nested ZIPs, preserves numeric order)
  app.post('/api/exports/zip', requireAuth, createProjectExportAuthorizationMiddleware(ensureProjectOwner), async (req: AuthenticatedRequest, res) => {
    try {
      const { project, characters, episodes, includeAssets } = req.body as {
        project?: {
          id: string;
          title: string;
          genre: string;
          language: string;
          logline: string;
          storyBible: string;
          originalStory?: string;
          syntheticDisclosureRequired: boolean;
        };
        characters?: Array<Record<string, unknown>>;
        episodes?: Array<{
          id: string;
          episodeNumber: number;
          title: string;
          synopsis: string;
          urduScript: string;
          voiceDirectionNotes: string;
          aiModelUsed: string;
          reviewStatus: string;
          syntheticDisclosureLabel?: string;
          scenes: Array<Record<string, unknown>>;
        }>;
        includeAssets?: Array<{ assetId: string; fileName: string; folder?: string; kind?: string; mimeType?: string; byteSize?: number; sha256?: string; characterId?: string; episodeId?: string; rightsAuthorized?: boolean; archived?: boolean; sourceType?: string; dramaOrder?: number; episodeOrder?: number; sceneOrder?: number; clipOrder?: number; durationSeconds?: number }>;
      };

      // Keep the body shape narrowed for the ZIP builder; authorization itself
      // has already been completed by createProjectExportAuthorizationMiddleware.
      if (!project || !isValidSafeId(project.id)) {
        res.status(400).json({ error: 'Valid project object is required.' });
        return;
      }

      // Refuse export if any character or saved scene identity reference
      // is missing, unverified, belongs to another owner, or has changed.
      const projectDir = resolveConfinedPath(ASSETS_BASE_DIR, req.uid!, project.id);
      const verifyCharacterReference = (assetId: unknown, expectedHash: unknown, label: string) => {
        if (assetId === undefined || assetId === null || assetId === '') return;
        if (typeof assetId !== 'string' || !isValidSafeId(assetId)) {
          throw new Error(`Export blocked: ${label} has an invalid reference asset ID.`);
        }
        if (typeof expectedHash !== 'string' || !/^[a-f0-9]{64}$/i.test(expectedHash)) {
          throw new Error(`Export blocked: ${label} has no valid SHA-256 identity checksum. Re-upload the approved reference image.`);
        }
        const filePath = resolveConfinedPath(projectDir, `${assetId}.bin`);
        const metaPath = resolveConfinedPath(projectDir, `${assetId}.meta.json`);
        if (!fs.existsSync(filePath) || !fs.existsSync(metaPath)) {
          throw new Error(`Export blocked: ${label} reference image is missing from project storage.`);
        }
        const bytes = readRegularAssetFile(filePath);
        const metadata = JSON.parse(readRegularAssetFile(metaPath).toString('utf-8')) as { sha256?: string; projectId?: string; ownerId?: string; assetId?: string };
        const actualHash = crypto.createHash('sha256').update(bytes).digest('hex');
        if (
          actualHash !== expectedHash.toLowerCase() ||
          metadata.sha256 !== actualHash ||
          metadata.projectId !== project.id ||
          metadata.ownerId !== req.uid ||
          metadata.assetId !== assetId
        ) {
          throw new Error(`Export blocked: ${label} reference image failed ownership or SHA-256 integrity verification.`);
        }
      };
      validateCharacterExportReferences(characters, episodes, verifyCharacterReference);

      const zip = new JSZip();
      const fileHashes: Record<string, { bytes: number; sha256: string }> = {};

      const addVerifiedFile = (zipPath: string, content: string | Buffer) => {
        const buf = typeof content === 'string' ? Buffer.from(content, 'utf-8') : content;
        fileHashes[zipPath] = {
          bytes: buf.length,
          sha256: crypto.createHash('sha256').update(buf).digest('hex'),
        };
        zip.file(zipPath, buf);
      };

      if (project.originalStory) {
        addVerifiedFile('original-story.txt', project.originalStory);
      }

      addVerifiedFile(
        'story-bible.md',
        `# ${project.title}\n\n- **Genre**: ${project.genre}\n- **Language**: ${project.language}\n- **Free Mode Export**: Yes ($0.00 paid AI usage)\n- **Synthetic Content Disclosure Required**: ${project.syntheticDisclosureRequired ? 'Yes' : 'No'}\n\n## Logline\n${project.logline}\n\n## Story Bible\n${project.storyBible || '_No story bible notes recorded._'}\n`
      );

      addVerifiedFile('characters-continuity.json', JSON.stringify(characters ?? [], null, 2));

      const safeEpisodes = [...(episodes ?? [])].sort((a, b) => a.episodeNumber - b.episodeNumber);
      for (const ep of safeEpisodes) {
        const epPad = String(ep.episodeNumber).padStart(2, '0');
        const orderedScenes = [...(ep.scenes || [])].sort(
          (a, b) => Number(a.sceneNumber || 0) - Number(b.sceneNumber || 0)
        );
        addVerifiedFile(
          `episodes/Episode_${epPad}.md`,
          `# Episode ${ep.episodeNumber}: ${ep.title}\n\n- Review Status: ${ep.reviewStatus}\n- AI Model Used: ${ep.aiModelUsed}\n- Disclosure: ${ep.syntheticDisclosureLabel || 'Standard'}\n\n## Synopsis\n${ep.synopsis}\n\n## Scenes (${orderedScenes.length})\n${orderedScenes
            .map(
              (s) =>
                `### Scene ${s.sceneNumber}: ${s.heading}\n- Clip Filename: ${s.mediaFileName || `Episode_${epPad}_Scene_${String(s.sceneNumber).padStart(2, '0')}_Clip_001.mp4`}\n- Location: ${s.location} (${s.timeOfDay})\n- Characters: ${Array.isArray(s.characterCodes) ? s.characterCodes.join(', ') : ''}\n- Camera: ${s.cameraDirection}\n- Duration: ${s.durationSeconds}s\n- Continuity: ${s.continuityNotes}\n\n#### Visual Prompt\n${s.visualPrompt}\n\n#### Video Prompt\n${s.videoPrompt || s.visualPrompt}\n\n#### Urdu Dialogue\n${s.urduDialogue}\n\n#### Voice Direction\n${s.voiceDirection}\n`
            )
            .join('\n---\n\n')}`
        );

        addVerifiedFile(
          `urdu-scripts/Episode_${epPad}_urdu_script.txt`,
          `${ep.title}\n====================\n\n${ep.urduScript || ''}\n\nVOICE DIRECTION NOTES\n---------------------\n${ep.voiceDirectionNotes || ''}\n`
        );

        addVerifiedFile(
          `production-prompts/Episode_${epPad}_prompts.json`,
          JSON.stringify(orderedScenes, null, 2)
        );
      }

      // Machine-readable snapshot makes the verified ZIP suitable for a future
      // restore workflow; human-readable exports above remain available too.
      addVerifiedFile(
        'project-data.json',
        JSON.stringify(
          {
            format: 'dastaan-studio-project-pack',
            version: 1,
            exportedAt: new Date().toISOString(),
            project,
            characters: characters ?? [],
            episodes: safeEpisodes,
            // Nested ZIP assets are intentionally omitted from the bundle, so
            // they must also be omitted from the restore manifest snapshot.
            assets: (includeAssets ?? [])
              .filter((asset) => typeof asset.fileName === 'string' && !asset.fileName.toLowerCase().endsWith('.zip'))
              .map((asset) => ({ ...asset })),
            mediaRestoreNote: 'Media binaries are stored as separate ZIP entries and verified by MANIFEST.sha256.json. Asset IDs must be remapped on restore.',
          },
          null,
          2
        )
      );

      // Include only verified, owner-scoped media files (strictly NO nested ZIPs).
      if (includeAssets !== undefined && !Array.isArray(includeAssets)) {
        throw new Error('Export blocked: media asset list is malformed.');
      }
      if (Array.isArray(includeAssets) && includeAssets.length > 60) {
        throw new Error('Export blocked: no more than 60 media assets can be included at once.');
      }
      if (Array.isArray(includeAssets) && includeAssets.length > 0) {
        const usedMediaPaths = new Set<string>();
        let totalMediaBytes = 0;
        const maxTotalMediaBytes = 250 * 1024 * 1024;
        for (const item of includeAssets) {
          if (!item || typeof item !== 'object') {
            throw new Error('Export blocked: media asset entry is malformed.');
          }
          if (!isValidSafeId(item.assetId)) {
            throw new Error('Export blocked: media asset has an invalid ID.');
          }
          const filePath = resolveConfinedPath(projectDir, `${item.assetId}.bin`);
          const metaPath = resolveConfinedPath(projectDir, `${item.assetId}.meta.json`);
          if (!fs.existsSync(filePath) || !fs.existsSync(metaPath)) {
            throw new Error(`Export blocked: media asset "${item.assetId}" is missing from project storage.`);
          }
          const bytes = readRegularAssetFile(filePath);
          const metadataBytes = readRegularAssetFile(metaPath);
          if (bytes.length < 1 || bytes.length > MAX_EXPORT_ASSET_BYTES) {
            throw new Error('Export blocked: media asset is empty, not a regular file, or exceeds the 35 MB per-file limit.');
          }
          totalMediaBytes += bytes.length;
          if (totalMediaBytes > maxTotalMediaBytes) {
            throw new Error('Export blocked: combined media files exceed the 250 MB ZIP export limit.');
          }
          const metadata = JSON.parse(metadataBytes.toString('utf-8')) as {
            assetId?: unknown; projectId?: unknown; ownerId?: unknown;
            fileName?: unknown; sha256?: unknown; byteSize?: unknown; mimeType?: unknown;
          };
          if (typeof metadata.mimeType !== 'string') {
            throw new Error('Export blocked: media asset MIME metadata is missing or invalid.');
          }
          assertUploadMimeMatches(metadata.mimeType, bytes);
          const verified = verifyExportAsset(item, project.id, req.uid!, metadata, bytes, usedMediaPaths);
          if (verified) {
            if (Object.prototype.hasOwnProperty.call(fileHashes, verified.zipPath)) {
              throw new Error(`Export blocked: media filename conflicts with an existing export file "${verified.zipPath}".`);
            }
            addVerifiedFile(verified.zipPath, verified.bytes);
          }
        }
      }

      addVerifiedFile(
        'SYNTHETIC_DISCLOSURE.txt',
        `Dastaan Studio Content & Rights Disclosure\n========================================\nProject: ${project.title}\nOperating Mode: Free Mode (no paid AI video/voice cloning services used)\nSynthetic Disclosure Required: ${project.syntheticDisclosureRequired ? 'YES' : 'NO'}\n`
      );

      addVerifiedFile(
        'MANIFEST.sha256.json',
        JSON.stringify(
          {
            exportedAt: new Date().toISOString(),
            projectId: project.id,
            nestedArchivesAllowed: false,
            fileCount: Object.keys(fileHashes).length + 1,
            files: fileHashes,
          },
          null,
          2
        )
      );

      const zipBuffer = await zip.generateAsync({
        type: 'nodebuffer',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
      });

      const verifiedZip = await JSZip.loadAsync(zipBuffer);
      const entryNames = Object.keys(verifiedZip.files).filter((k) => !verifiedZip.files[k].dir);
      for (const name of entryNames) {
        if (name.toLowerCase().endsWith('.zip')) {
          throw new Error('Nested ZIP detected and blocked.');
        }
        await verifiedZip.files[name].async('nodebuffer');
      }

      const zipSha256 = crypto.createHash('sha256').update(zipBuffer).digest('hex');
      const slug = project.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project';
      const bundleName = `${slug}-production-pack.zip`;

      const includedSections = ['original-story', 'story-bible', 'characters', 'episodes', 'urdu-scripts', 'prompts', 'media', 'manifest'];
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${bundleName}"`);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Export-Bundle-Name', encodeURIComponent(bundleName));
      res.setHeader('X-Export-File-Count', String(entryNames.length));
      res.setHeader('X-Export-Total-Bytes', String(zipBuffer.length));
      res.setHeader('X-Export-SHA256', zipSha256);
      res.setHeader('X-Export-Integrity-Verified', 'true');
      res.setHeader('X-Export-Included-Sections', JSON.stringify(includedSections));
      res.send(zipBuffer);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'ZIP export failed integrity verification.',
      });
    }
  });

  // Live Server Diagnostics (never exposes secrets!)
  app.get('/api/diagnostics', requireAuth, async (req: AuthenticatedRequest, res) => {
    const checks: Array<{
      name: string;
      status: 'pass' | 'warn' | 'fail' | 'blocked';
      detail: string;
      affectedFeature: string;
      troubleshooting?: string;
    }> = [];

    checks.push({
      name: 'Application Health',
      status: 'pass',
      detail: `Express + Vite server running on port ${process.env.PORT || '3000'} in strict Free Mode.`,
      affectedFeature: 'All Studio UI & REST Endpoints',
    });

    checks.push({
      name: 'Authentication (Google Sign-In / Token Verifier)',
      status: 'pass',
      detail: `Verified Firebase ID token for user ${req.uid} (email_verified: true).`,
      affectedFeature: 'Account Isolation & Protected Routes',
    });

    // Probe the actual shared data directory used by jobs, quota and media.
    // A successful fsync/rename probe still cannot prove host-level persistence.
    const storageProbe = probeStorageDirectory(DATA_DIR);
    checks.push({
      name: 'File Storage',
      status: storageProbe.ok ? 'warn' : 'fail',
      detail: `${storageProbe.detail} Data directory is ${process.env.DASTAAN_DATA_DIR?.trim() ? 'explicitly configured' : 'using the default local ./data path'}; a persistent mounted volume across redeploys must still be verified with the hosting provider.`,
      affectedFeature: 'Manual Media Uploads, Job Queue & Quota Preservation',
      troubleshooting: storageProbe.ok
        ? 'Attach a persistent volume at DASTAAN_DATA_DIR and verify data survives a host restart and redeploy. Keep one server instance.'
        : 'Check DASTAAN_DATA_DIR permissions, available disk space, and whether the configured path is a writable directory.',
    });

    // Real AI Text probe
    const aiProbe = await probeGeminiTextAccess();
    checks.push({
      name: 'AI Text-Generation Access (gemini-4-hydrogen)',
      status: aiProbe.status,
      detail: aiProbe.detail,
      affectedFeature: 'Automatic Story Analysis, Episode Planning & Urdu Dialogue AI',
      troubleshooting: aiProbe.ok
        ? undefined
        : 'Attach a free-tier-eligible GEMINI_API_KEY in AI Studio Secrets or configure LOCAL_LLM_BASE_URL, or use manual planning tools.',
    });

    // Provider matrix checks
    for (const p of getProviderMatrix()) {
      if (p.modality === 'text') continue;
      checks.push({
        name: `${p.name} (${p.modality.toUpperCase()})`,
        status: p.connected ? 'pass' : 'blocked',
        detail: p.statusMessage,
        affectedFeature: p.name,
        troubleshooting: p.hardwareNote,
      });
    }

    // ZIP integrity self-test
    try {
      const z = new JSZip();
      z.file('probe.txt', 'دستان');
      const zb = await z.generateAsync({ type: 'nodebuffer' });
      const zr = await JSZip.loadAsync(zb);
      const txt = await zr.files['probe.txt'].async('string');
      checks.push({
        name: 'ZIP Integrity Engine (No Nested ZIP)',
        status: txt === 'دستان' ? 'pass' : 'fail',
        detail: 'JSZip archive creation and UTF-8 extraction verified.',
        affectedFeature: 'Optional Flat ZIP Export',
      });
    } catch (err) {
      checks.push({
        name: 'ZIP Integrity Engine',
        status: 'fail',
        detail: err instanceof Error ? err.message : 'ZIP check failed',
        affectedFeature: 'Optional Flat ZIP Export',
      });
    }

    const jobs = await listUserJobs(req.uid!);
    checks.push({
      name: 'Job Queue Storage Durability',
      status: 'warn',
      detail: `Local JSON disk store is readable (${jobs.length} jobs for your account), but cross-restart, redeploy, and multi-instance durability/coordination are not verified. Production durability is not established.`,
      affectedFeature: 'Background Analysis & Retry',
    });

    checks.push({
      name: 'Security Rules & Free-Mode Policy',
      status: 'warn',
      detail: `Paid-only model allowlist is active (${FREE_TIER_MODELS.join(', ')}). Firestore rules passed emulator allow/deny tests in CI; deployment to the live Firebase project is not verified by this diagnostic.`,
      affectedFeature: 'Zero-Budget Guard & Data Isolation',
    });

    res.json({
      checkedAt: new Date().toISOString(),
      freeMode: true,
      checks,
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // JSON job/quota files are not safe for concurrent server processes. Acquire
  // an exclusive lock before recovery or any background worker can touch them.
  const releaseStorageLock = acquireSingleInstanceLock(DATA_DIR);
  process.once('exit', releaseStorageLock);

  let httpServer: ReturnType<typeof app.listen> | undefined;
  const shutdown = (exitCode: number) => () => {
    if (!httpServer) {
      releaseStorageLock();
      process.exit(exitCode);
      return;
    }
    httpServer.close(() => {
      releaseStorageLock();
      process.exit(exitCode);
    });
  };
  process.once('SIGINT', shutdown(130));
  process.once('SIGTERM', shutdown(143));

  // Recover queued jobs and reconcile quota reservations before accepting API traffic.
  // If persisted state is corrupt, fail startup visibly instead of serving an empty/reset view.
  await resumePendingJobs();

  const PORT = resolveAppPort(process.env.PORT);
  httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Dastaan Studio server running on http://0.0.0.0:${PORT} (Free Mode active)`);
  });
}

void startServer().catch((error) => {
  console.error('Dastaan Studio startup failed; API was not opened:', error);
  process.exitCode = 1;
});
