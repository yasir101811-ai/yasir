import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { assertTextWithinLimit, MAX_ORIGINAL_STORY_CHARS, MAX_STORY_BIBLE_CHARS } from './storyInputLimits';
import { assertProjectMediaCanBeDuplicated } from './projectDuplicateSafety';
import { deleteManualAsset } from './api';
import { assertCharacterReferenceSet } from './characterReferenceIntegrity';
import { resolveVoiceProfileRevision } from './voiceProfileRevision';
import { getProjectCharacterCountAfterAdd } from './projectCharacterLimit';
import { assertEpisodeSceneReferenceBindings } from './episodeSceneIntegrity';
import { attachMissingSceneCharacterReferences } from './sceneCharacterSnapshots';
import { isEquivalentRegisteredAsset } from './assetRegistrationRecovery';
import type {
  CharacterProfile,
  DramaProject,
  Episode,
  ExportRecord,
  GenerationJob,
  ProjectAsset,
  StoryAnalysis,
  StoryLocation,
} from '../types/studio';

function makeSafeId(prefix: string): string {
  const rand = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  return `${prefix}_${rand}`;
}

export async function ensureUserProfile() {
  const user = auth.currentUser;
  if (!user) return;
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      // Quota and storage counters are server-owned. Never seed them from
      // client-provided values, because Firestore rules require zero on create.
      await setDoc(ref, {
        uid: user.uid,
        email: (user.email || 'creator@example.com').slice(0, 254),
        displayName: (user.displayName || user.email?.split('@')[0] || 'Studio Creator').slice(0, 120),
        role: 'creator',
        dailyFreeAiCalls: 0,
        dailyQuotaDate: new Date().toISOString().slice(0, 10),
        storageBytesUsed: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      // Firestore rules intentionally permit only displayName and updatedAt
      // to be changed by the signed-in browser. Usage counters stay server-owned.
      const displayName = (user.displayName || user.email?.split('@')[0] || 'Studio Creator').slice(0, 120);
      const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (snap.data().displayName !== displayName) updates.displayName = displayName;
      await updateDoc(ref, updates);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function listUserProjects(): Promise<DramaProject[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = 'projects';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as DramaProject);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createDramaProject(input: {
  title: string;
  genre: string;
  language: 'Urdu' | 'Urdu + English' | 'English';
  logline: string;
  storyBible: string;
  originalStory?: string;
  storySourceType?: 'pasted' | 'txt' | 'docx' | 'pdf';
  storySourceFileName?: string;
  preferredEpisodeCount?: number;
  desiredEpisodeMinutes?: number;
  supportedClipSeconds?: number;
  syntheticDisclosureRequired: boolean;
}): Promise<DramaProject> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Authentication required.');
  assertTextWithinLimit(input.originalStory || '', 'Original story', MAX_ORIGINAL_STORY_CHARS);
  assertTextWithinLimit(input.storyBible, 'Story Bible', MAX_STORY_BIBLE_CHARS);
  const id = makeSafeId('proj');
  const path = `projects/${id}`;
  const record: DramaProject = {
    id,
    ownerId: uid,
    title: input.title.trim().slice(0, 160) || 'Untitled Drama',
    genre: input.genre.trim().slice(0, 80) || 'Drama',
    language: input.language,
    logline: input.logline.trim().slice(0, 600) || 'Original drama production project.',
    storyBible: input.storyBible,
    ...(input.originalStory ? { originalStory: input.originalStory } : {}),
    ...(input.storySourceType ? { storySourceType: input.storySourceType } : {}),
    ...(input.storySourceFileName
      ? { storySourceFileName: input.storySourceFileName.slice(0, 255) }
      : {}),
    preferredEpisodeCount: Math.max(1, Math.min(200, input.preferredEpisodeCount || 3)),
    desiredEpisodeMinutes: Math.max(1, Math.min(180, input.desiredEpisodeMinutes || 5)),
    supportedClipSeconds: Math.max(2, Math.min(60, input.supportedClipSeconds || 5)),
    syntheticDisclosureRequired: input.syntheticDisclosureRequired,
    status: 'active',
    episodeCount: 0,
    characterCount: 0,
  };
  try {
    await setDoc(doc(db, 'projects', id), {
      ...record,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return record;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateDramaProject(
  projectId: string,
  updates: Partial<
    Pick<
      DramaProject,
      | 'title'
      | 'genre'
      | 'language'
      | 'logline'
      | 'storyBible'
      | 'originalStory'
      | 'storySourceType'
      | 'storySourceFileName'
      | 'storySourceAssetId'
      | 'storyAnalysis'
      | 'locations'
      | 'preferredEpisodeCount'
      | 'desiredEpisodeMinutes'
      | 'supportedClipSeconds'
      | 'syntheticDisclosureRequired'
      | 'status'
      | 'episodeCount'
      | 'characterCount'
    >
  >
): Promise<void> {
  if (updates.storyBible !== undefined) {
    assertTextWithinLimit(updates.storyBible, 'Story Bible', MAX_STORY_BIBLE_CHARS);
  }
  if (updates.originalStory !== undefined) {
    assertTextWithinLimit(updates.originalStory, 'Original story', MAX_ORIGINAL_STORY_CHARS);
  }
  const path = `projects/${projectId}`;
  try {
    const sanitized: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.title !== undefined) sanitized.title = updates.title.trim().slice(0, 160);
    if (updates.genre !== undefined) sanitized.genre = updates.genre.trim().slice(0, 80);
    if (updates.language !== undefined) sanitized.language = updates.language;
    if (updates.logline !== undefined)
      sanitized.logline = updates.logline.trim().slice(0, 600) || 'Original drama project.';
    if (updates.storyBible !== undefined) sanitized.storyBible = updates.storyBible;
    if (updates.originalStory !== undefined) sanitized.originalStory = updates.originalStory;
    if (updates.storySourceType !== undefined) sanitized.storySourceType = updates.storySourceType;
    if (updates.storySourceFileName !== undefined)
      sanitized.storySourceFileName = updates.storySourceFileName.slice(0, 255);
    if (updates.storySourceAssetId !== undefined)
      sanitized.storySourceAssetId = updates.storySourceAssetId.slice(0, 128);
    if (updates.storyAnalysis !== undefined) sanitized.storyAnalysis = updates.storyAnalysis;
    if (updates.locations !== undefined) sanitized.locations = updates.locations.slice(0, 60);
    if (updates.preferredEpisodeCount !== undefined)
      sanitized.preferredEpisodeCount = Math.max(
        1,
        Math.min(200, Math.floor(updates.preferredEpisodeCount))
      );
    if (updates.desiredEpisodeMinutes !== undefined)
      sanitized.desiredEpisodeMinutes = Math.max(
        1,
        Math.min(180, Math.floor(updates.desiredEpisodeMinutes))
      );
    if (updates.supportedClipSeconds !== undefined)
      sanitized.supportedClipSeconds = Math.max(
        2,
        Math.min(60, Math.floor(updates.supportedClipSeconds))
      );
    if (updates.syntheticDisclosureRequired !== undefined)
      sanitized.syntheticDisclosureRequired = updates.syntheticDisclosureRequired;
    if (updates.status !== undefined) sanitized.status = updates.status;
    if (updates.episodeCount !== undefined) sanitized.episodeCount = updates.episodeCount;
    if (updates.characterCount !== undefined) sanitized.characterCount = updates.characterCount;

    await updateDoc(doc(db, 'projects', projectId), sanitized);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function duplicateDramaProject(sourceProject: DramaProject): Promise<DramaProject> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Authentication required.');
  const [chars, eps, sourceAssets] = await Promise.all([
    listProjectCharacters(sourceProject.id),
    listProjectEpisodes(sourceProject.id),
    listProjectAssets(sourceProject.id),
  ]);

  // Asset binaries are stored under the source project directory. Copying only
  // Firestore IDs would create broken character and scene media references.
  const hasCharacterMediaRefs = chars.some((character) =>
    Boolean(character.referenceAssetId) || (character.additionalRefAssetIds?.length ?? 0) > 0
  );
  const hasSceneMediaRefs = eps.some((episode) =>
    (Array.isArray(episode.scenes) ? episode.scenes : []).some((scene) =>
      Boolean(scene.manualMediaAssetId) || Boolean(scene.manualAudioAssetId) ||
      (Array.isArray(scene.characterReferenceBindings) ? scene.characterReferenceBindings : []).some((binding) =>
        Boolean(binding.referenceAssetId) ||
        (Array.isArray(binding.additionalRefAssetIds) && binding.additionalRefAssetIds.length > 0)
      )
    )
  );
  assertProjectMediaCanBeDuplicated({
    assetCount: sourceAssets.length,
    hasCharacterMediaRefs,
    hasSceneMediaRefs,
    hasStorySourceAsset: Boolean(sourceProject.storySourceAssetId),
  });

  const newProject = await createDramaProject({
    title: `${sourceProject.title} (Copy)`.slice(0, 160),
    genre: sourceProject.genre,
    language: sourceProject.language,
    logline: sourceProject.logline,
    storyBible: sourceProject.storyBible,
    originalStory: sourceProject.originalStory,
    storySourceType: sourceProject.storySourceType,
    storySourceFileName: sourceProject.storySourceFileName,
    preferredEpisodeCount: sourceProject.preferredEpisodeCount,
    desiredEpisodeMinutes: sourceProject.desiredEpisodeMinutes,
    supportedClipSeconds: sourceProject.supportedClipSeconds,
    syntheticDisclosureRequired: sourceProject.syntheticDisclosureRequired,
  });

  try {
  if (sourceProject.storyAnalysis || sourceProject.locations) {
    await updateDramaProject(newProject.id, {
      ...(sourceProject.storyAnalysis ? { storyAnalysis: sourceProject.storyAnalysis } : {}),
      ...(sourceProject.locations ? { locations: sourceProject.locations } : {}),
    });
  }

  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    await createCharacterProfile(
      newProject.id,
      {
        permanentCharacterCode: c.permanentCharacterCode,
        name: c.name,
        role: c.role,
        ageRange: c.ageRange,
        appearanceNotes: c.appearanceNotes,
        facialFeatures: c.facialFeatures,
        hairstyle: c.hairstyle,
        hairColour: c.hairColour,
        bodyBuild: c.bodyBuild,
        identifyingTraits: c.identifyingTraits,
        wardrobeContinuity: c.wardrobeContinuity,
        speakingStyle: c.speakingStyle,
        relationships: c.relationships,
        characterDevelopment: c.characterDevelopment,
        voiceProfileName: c.voiceProfileName,
        voiceAgeCategory: c.voiceAgeCategory,
        voicePitchSemitones: c.voicePitchSemitones,
        voicePlaybackRate: c.voicePlaybackRate,
        voiceTone: c.voiceTone,
        voiceDeliveryStyle: c.voiceDeliveryStyle,
        voiceProviderRef: c.voiceProviderRef,
        voiceConsentVerified: c.voiceConsentVerified,
        referenceAssetId: c.referenceAssetId,
        referenceAssetHash: c.referenceAssetHash,
        referenceImageName: c.referenceImageName,
        additionalRefAssetIds: c.additionalRefAssetIds,
        additionalRefAssetHashes: c.additionalRefAssetHashes,
        continuityLocked: c.continuityLocked,
        rightsAuthorized: c.rightsAuthorized,
      },
      i + 1
    );
  }

  const duplicatedCharacterRoster = await listProjectCharacters(newProject.id);

  for (let i = 0; i < eps.length; i++) {
    const ep = eps[i];
    const createdEp = await createEpisode(
      newProject.id,
      {
        episodeNumber: ep.episodeNumber,
        title: ep.title,
        synopsis: ep.synopsis,
        targetDurationMinutes: ep.targetDurationMinutes,
        storyDivisionSummary: ep.storyDivisionSummary,
      },
      i + 1
    );
    await updateEpisode(newProject.id, createdEp.id, {
      urduScript: ep.urduScript,
      voiceDirectionNotes: ep.voiceDirectionNotes,
      scenes: ep.scenes,
      aiModelUsed: ep.aiModelUsed,
      reviewStatus: ep.reviewStatus,
      syntheticDisclosureLabel: ep.syntheticDisclosureLabel,
      status: ep.status,
    }, duplicatedCharacterRoster);
  }

  return newProject;
  } catch (error) {
    try {
      await deleteDramaProjectSafely(newProject.id);
    } catch (cleanupError) {
      const detail = cleanupError instanceof Error ? cleanupError.message : String(cleanupError);
      throw new Error(`Project duplication failed and partial copy cleanup also failed: ${detail}`);
    }
    throw error;
  }
}

export async function deleteDramaProjectSafely(projectId: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Authentication required.');
  const path = `projects/${projectId}`;
  try {
    // Remove owned media binaries through the authenticated server endpoint before
    // deleting their Firestore metadata. If any file cannot be verified/deleted,
    // stop and keep the project document so the user can retry safely.
    const [charsSnap, epsSnap, assetsSnap] = await Promise.all([
      getDocs(query(collection(db, `projects/${projectId}/characters`), where('ownerId', '==', uid))),
      getDocs(query(collection(db, `projects/${projectId}/episodes`), where('ownerId', '==', uid))),
      getDocs(query(collection(db, `projects/${projectId}/assets`), where('ownerId', '==', uid))),
    ]);

    for (const assetDoc of assetsSnap.docs) {
      const asset = assetDoc.data() as ProjectAsset;
      // The API validates owner/project/asset metadata and refuses unsafe paths.
      await deleteManualAsset(projectId, asset.id);
      // Firestore rules allow asset deletion only after it has been archived.
      if (asset.archived !== true) {
        await updateDoc(assetDoc.ref, { archived: true });
      }
      await deleteDoc(assetDoc.ref);
    }

    const batch = writeBatch(db);
    for (const d of charsSnap.docs) {
      const data = d.data() as CharacterProfile;
      if (data.continuityLocked) {
        await updateDoc(d.ref, { continuityLocked: false, updatedAt: serverTimestamp() });
      }
      batch.delete(d.ref);
    }
    for (const d of epsSnap.docs) {
      batch.delete(d.ref);
    }
    batch.delete(doc(db, 'projects', projectId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function restoreProjectFromBackup(
  backup: {
    project: DramaProject;
    characters?: CharacterProfile[];
    episodes?: Episode[];
  },
  options: { deferCharacterIdentityLocks?: boolean } = {}
): Promise<DramaProject> {
  const p = backup.project;
  const restored = await createDramaProject({
    title: `${p.title} (Restored)`,
    genre: p.genre || 'Drama',
    language: p.language || 'Urdu',
    logline: p.logline || 'Restored drama project.',
    storyBible: p.storyBible || '',
    originalStory: p.originalStory,
    storySourceType: p.storySourceType,
    storySourceFileName: p.storySourceFileName,
    preferredEpisodeCount: p.preferredEpisodeCount,
    desiredEpisodeMinutes: p.desiredEpisodeMinutes,
    supportedClipSeconds: p.supportedClipSeconds,
    syntheticDisclosureRequired: Boolean(p.syntheticDisclosureRequired),
  });

  try {
    if (p.storyAnalysis || p.locations) {
      await updateDramaProject(restored.id, {
        ...(p.storyAnalysis ? { storyAnalysis: p.storyAnalysis } : {}),
        ...(p.locations ? { locations: p.locations } : {}),
      });
    }

    const chars = backup.characters || [];
    for (let i = 0; i < chars.length; i++) {
      const c = chars[i];
      await createCharacterProfile(
        restored.id,
        {
          permanentCharacterCode: c.permanentCharacterCode || `CHAR-${String(i + 1).padStart(3, '0')}`,
          name: c.name || `Character ${i + 1}`,
          role: c.role || 'Supporting',
          ageRange: c.ageRange,
          appearanceNotes: c.appearanceNotes,
          facialFeatures: c.facialFeatures,
          hairstyle: c.hairstyle,
          hairColour: c.hairColour,
          bodyBuild: c.bodyBuild,
          identifyingTraits: c.identifyingTraits,
          wardrobeContinuity: c.wardrobeContinuity,
          speakingStyle: c.speakingStyle,
          relationships: c.relationships,
          characterDevelopment: c.characterDevelopment,
          voiceProfileName: c.voiceProfileName || `${c.name || 'Char'}-Voice`,
          voiceTone: c.voiceTone,
          voiceDeliveryStyle: c.voiceDeliveryStyle,
          voiceProviderRef: c.voiceProviderRef,
          voiceConsentVerified: c.voiceConsentVerified,
          // ZIP restore temporarily leaves identity unlocked so verified
          // reference binaries can be rebound before the original lock is re-applied.
          continuityLocked: options.deferCharacterIdentityLocks ? false : Boolean(c.continuityLocked),
          rightsAuthorized: Boolean(c.rightsAuthorized),
        },
        i + 1
      );
    }

    const eps = backup.episodes || [];
    const restoredCharacterRoster = await listProjectCharacters(restored.id);
    for (let i = 0; i < eps.length; i++) {
      const ep = eps[i];
      const createdEp = await createEpisode(
        restored.id,
        {
          episodeNumber: ep.episodeNumber || i + 1,
          title: ep.title || `Episode ${i + 1}`,
          synopsis: ep.synopsis || '',
          targetDurationMinutes: ep.targetDurationMinutes,
          storyDivisionSummary: ep.storyDivisionSummary,
        },
        i + 1
      );
      await updateEpisode(restored.id, createdEp.id, {
        urduScript: ep.urduScript || '',
        voiceDirectionNotes: ep.voiceDirectionNotes || '',
        scenes: ep.scenes || [],
        reviewStatus: ep.reviewStatus || 'draft',
        status: ep.status || 'planning',
      }, restoredCharacterRoster);
    }

    return restored;
  } catch (error) {
    try {
      await deleteDramaProjectSafely(restored.id);
    } catch (cleanupError) {
      const detail = cleanupError instanceof Error ? cleanupError.message : String(cleanupError);
      throw new Error(`Restore failed and partial project cleanup also failed: ${detail}`);
    }
    throw error;
  }
}

export async function listProjectCharacters(projectId: string): Promise<CharacterProfile[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = `projects/${projectId}/characters`;
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(150));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as CharacterProfile)
      .sort((a, b) => a.permanentCharacterCode.localeCompare(b.permanentCharacterCode));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createCharacterProfile(
  projectId: string,
  input: Omit<CharacterProfile, 'id' | 'projectId' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  nextCharacterCount: number
): Promise<CharacterProfile> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Authentication required.');
  const id = makeSafeId('char');
  const path = `projects/${projectId}/characters/${id}`;
  const cleanCode = input.permanentCharacterCode
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 32);

  assertCharacterReferenceSet(input);
  const additionalRefAssetIds = input.additionalRefAssetIds || [];
  const additionalRefAssetHashes = input.additionalRefAssetHashes || {};
  if (input.voicePitchSemitones !== undefined && (!Number.isFinite(input.voicePitchSemitones) || input.voicePitchSemitones < -4 || input.voicePitchSemitones > 4)) {
    throw new Error('Voice pitch must be between -4 and +4 semitones.');
  }
  if (input.voicePlaybackRate !== undefined && (!Number.isFinite(input.voicePlaybackRate) || input.voicePlaybackRate < 0.88 || input.voicePlaybackRate > 1.08)) {
    throw new Error('Voice playback rate must be between 0.88x and 1.08x.');
  }

  const docData: CharacterProfile = {
    id,
    projectId,
    ownerId: uid,
    permanentCharacterCode: cleanCode || `CHAR-${Date.now().toString().slice(-4)}`,
    name: input.name.trim().slice(0, 100),
    role: input.role.trim().slice(0, 100),
    ageRange: (input.ageRange || '').slice(0, 80),
    appearanceNotes: (input.appearanceNotes || '').slice(0, 2000),
    facialFeatures: (input.facialFeatures || '').slice(0, 1000),
    hairstyle: (input.hairstyle || '').slice(0, 400),
    hairColour: (input.hairColour || '').slice(0, 120),
    bodyBuild: (input.bodyBuild || '').slice(0, 240),
    identifyingTraits: (input.identifyingTraits || '').slice(0, 1000),
    wardrobeContinuity: (input.wardrobeContinuity || '').slice(0, 2000),
    speakingStyle: (input.speakingStyle || '').slice(0, 600),
    relationships: (input.relationships || '').slice(0, 1500),
    characterDevelopment: (input.characterDevelopment || '').slice(0, 1500),
    voiceProfileName: input.voiceProfileName.trim().slice(0, 120),
    voiceAgeCategory: input.voiceAgeCategory || 'adult',
    ...(input.voicePitchSemitones !== undefined ? { voicePitchSemitones: input.voicePitchSemitones } : {}),
    ...(input.voicePlaybackRate !== undefined ? { voicePlaybackRate: input.voicePlaybackRate } : {}),
    voiceProfileId: input.voiceProfileId || `voice_${id}`,
    voiceProfileRevision: Number.isSafeInteger(input.voiceProfileRevision) && (input.voiceProfileRevision || 0) > 0 ? input.voiceProfileRevision! : 1,
    voiceTone: (input.voiceTone || '').slice(0, 1_000),
    voiceDeliveryStyle: (input.voiceDeliveryStyle || 'calm').slice(0, 120),
    voiceProviderRef: (input.voiceProviderRef || 'human-actor-direct').slice(0, 200),
    voiceConsentVerified: Boolean(input.voiceConsentVerified),
    referenceAssetId: (input.referenceAssetId || '').slice(0, 128),
    referenceAssetHash: (input.referenceAssetHash || '').slice(0, 128),
    referenceImageName: (input.referenceImageName || '').slice(0, 255),
    additionalRefAssetIds,
    ...(Object.keys(additionalRefAssetHashes).length ? { additionalRefAssetHashes } : {}),
    continuityLocked: Boolean(input.continuityLocked),
    rightsAuthorized: Boolean(input.rightsAuthorized),
  };

  try {
    const characterRef = doc(db, `projects/${projectId}/characters`, id);
    const projectRef = doc(db, 'projects', projectId);
    // Character codes are immutable and reserved in a deterministic registry.
    // The transaction prevents two tabs from creating the same permanent ID.
    const codeRef = doc(db, `projects/${projectId}/characterCodes`, docData.permanentCharacterCode);
    const legacyQuery = query(
      collection(db, `projects/${projectId}/characters`),
      where('ownerId', '==', uid),
      where('permanentCharacterCode', '==', docData.permanentCharacterCode),
      limit(1),
    );
    // Older projects predate the registry; check those records before reserving.
    const legacyMatches = await getDocs(legacyQuery);
    if (!legacyMatches.empty) {
      throw new Error(`Permanent character code "${docData.permanentCharacterCode}" is already in use. Choose a new code.`);
    }
    await runTransaction(db, async (transaction) => {
      const codeSnapshot = await transaction.get(codeRef);
      if (codeSnapshot.exists()) {
        throw new Error(`Permanent character code "${docData.permanentCharacterCode}" is already in use. Choose a new code.`);
      }
      transaction.set(codeRef, {
        ownerId: uid,
        projectId,
        permanentCharacterCode: docData.permanentCharacterCode,
        characterId: id,
        createdAt: serverTimestamp(),
      });
      transaction.set(characterRef, {
        ...docData,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      transaction.update(projectRef, {
        characterCount: nextCharacterCount,
        updatedAt: serverTimestamp(),
      });
    });
    return docData;
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Permanent character code "')) throw err;
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateCharacterProfile(
  projectId: string,
  characterId: string,
  updates: Partial<CharacterProfile>
): Promise<void> {
  const path = `projects/${projectId}/characters/${characterId}`;
  if (updates.permanentCharacterCode !== undefined) {
    throw new Error('Permanent character codes cannot be changed. Create a new character identity instead.');
  }
  if (updates.voiceProfileId !== undefined || updates.voiceProfileRevision !== undefined) {
    throw new Error('Voice profile identity and revision are managed automatically; edit voice settings instead.');
  }
  try {
    const referenceFieldsChanged =
      updates.referenceAssetId !== undefined ||
      updates.referenceAssetHash !== undefined ||
      updates.additionalRefAssetIds !== undefined ||
      updates.additionalRefAssetHashes !== undefined;
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.name !== undefined) payload.name = updates.name.trim().slice(0, 100);
    if (updates.role !== undefined) payload.role = updates.role.trim().slice(0, 100);
    if (updates.ageRange !== undefined) payload.ageRange = updates.ageRange.slice(0, 80);
    if (updates.appearanceNotes !== undefined)
      payload.appearanceNotes = updates.appearanceNotes.slice(0, 2000);
    if (updates.facialFeatures !== undefined)
      payload.facialFeatures = updates.facialFeatures.slice(0, 1000);
    if (updates.hairstyle !== undefined) payload.hairstyle = updates.hairstyle.slice(0, 400);
    if (updates.hairColour !== undefined) payload.hairColour = updates.hairColour.slice(0, 120);
    if (updates.bodyBuild !== undefined) payload.bodyBuild = updates.bodyBuild.slice(0, 240);
    if (updates.identifyingTraits !== undefined)
      payload.identifyingTraits = updates.identifyingTraits.slice(0, 1000);
    if (updates.wardrobeContinuity !== undefined)
      payload.wardrobeContinuity = updates.wardrobeContinuity.slice(0, 2000);
    if (updates.speakingStyle !== undefined)
      payload.speakingStyle = updates.speakingStyle.slice(0, 600);
    if (updates.relationships !== undefined)
      payload.relationships = updates.relationships.slice(0, 1500);
    if (updates.characterDevelopment !== undefined)
      payload.characterDevelopment = updates.characterDevelopment.slice(0, 1500);
    if (updates.voiceProfileName !== undefined)
      payload.voiceProfileName = updates.voiceProfileName.trim().slice(0, 120);
    if (updates.voiceAgeCategory !== undefined) {
      if (!['child', 'teen', 'adult', 'elder'].includes(updates.voiceAgeCategory)) throw new Error('Unsupported voice age category.');
      payload.voiceAgeCategory = updates.voiceAgeCategory;
    }
    if (updates.voicePitchSemitones !== undefined) {
      if (!Number.isFinite(updates.voicePitchSemitones) || updates.voicePitchSemitones < -4 || updates.voicePitchSemitones > 4) throw new Error('Voice pitch must be between -4 and +4 semitones.');
      payload.voicePitchSemitones = updates.voicePitchSemitones;
    }
    if (updates.voicePlaybackRate !== undefined) {
      if (!Number.isFinite(updates.voicePlaybackRate) || updates.voicePlaybackRate < 0.88 || updates.voicePlaybackRate > 1.08) throw new Error('Voice playback rate must be between 0.88x and 1.08x.');
      payload.voicePlaybackRate = updates.voicePlaybackRate;
    }
    if (updates.voiceTone !== undefined) payload.voiceTone = updates.voiceTone.slice(0, 1_000);
    if (updates.voiceDeliveryStyle !== undefined)
      payload.voiceDeliveryStyle = String(updates.voiceDeliveryStyle).slice(0, 120);
    if (updates.voiceProviderRef !== undefined)
      payload.voiceProviderRef = updates.voiceProviderRef.slice(0, 200);
    if (updates.voiceConsentVerified !== undefined)
      payload.voiceConsentVerified = Boolean(updates.voiceConsentVerified);
    if (updates.referenceAssetId !== undefined)
      payload.referenceAssetId = updates.referenceAssetId.slice(0, 128);
    if (updates.referenceAssetHash !== undefined)
      payload.referenceAssetHash = updates.referenceAssetHash.slice(0, 128);
    if (updates.referenceImageName !== undefined)
      payload.referenceImageName = updates.referenceImageName.slice(0, 255);
    if (updates.additionalRefAssetIds !== undefined)
      payload.additionalRefAssetIds = updates.additionalRefAssetIds;
    if (updates.additionalRefAssetHashes !== undefined)
      payload.additionalRefAssetHashes = updates.additionalRefAssetHashes;
    if (updates.continuityLocked !== undefined) payload.continuityLocked = updates.continuityLocked;
    if (updates.rightsAuthorized !== undefined) payload.rightsAuthorized = updates.rightsAuthorized;

    const characterRef = doc(db, `projects/${projectId}/characters`, characterId);
    // Always transact against the latest profile so simultaneous voice edits cannot reuse a revision.
    await runTransaction(db, async (transaction) => {
      const current = await transaction.get(characterRef);
      if (!current.exists()) throw new Error('Character profile no longer exists.');
      const existing = current.data() as CharacterProfile;
      if (referenceFieldsChanged) {
        assertCharacterReferenceSet({
          referenceAssetId: updates.referenceAssetId !== undefined ? updates.referenceAssetId : existing.referenceAssetId,
          referenceAssetHash: updates.referenceAssetHash !== undefined ? updates.referenceAssetHash : existing.referenceAssetHash,
          additionalRefAssetIds: updates.additionalRefAssetIds !== undefined ? updates.additionalRefAssetIds : existing.additionalRefAssetIds,
          additionalRefAssetHashes: updates.additionalRefAssetHashes !== undefined ? updates.additionalRefAssetHashes : existing.additionalRefAssetHashes,
        });
      }
      const voiceProfile = resolveVoiceProfileRevision(existing, updates);
      payload.voiceProfileId = voiceProfile.voiceProfileId;
      payload.voiceProfileRevision = voiceProfile.voiceProfileRevision;
      transaction.update(characterRef, payload);
    });
  } catch (err) {
    // Keep deterministic character-reference validation feedback readable in the UI.
    // Only genuine Firestore/network failures should be wrapped with operation metadata.
    if (
      err instanceof Error &&
      (err.message.startsWith('Primary character reference') ||
        err.message.startsWith('Additional character reference') ||
        err.message === 'Character profile no longer exists.')
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteUnlockedCharacter(
  projectId: string,
  characterId: string,
  nextCharacterCount: number
): Promise<void> {
  const path = `projects/${projectId}/characters/${characterId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, `projects/${projectId}/characters`, characterId));
    batch.update(doc(db, 'projects', projectId), {
      characterCount: Math.max(0, nextCharacterCount),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function listProjectEpisodes(projectId: string): Promise<Episode[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = `projects/${projectId}/episodes`;
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(150));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as Episode)
      .sort((a, b) => a.episodeNumber - b.episodeNumber);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createEpisode(
  projectId: string,
  input: {
    episodeNumber: number;
    title: string;
    synopsis: string;
    targetDurationMinutes?: number;
    storyDivisionSummary?: string;
  },
  nextEpisodeCount: number
): Promise<Episode> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Authentication required.');
  const id = makeSafeId('ep');
  const path = `projects/${projectId}/episodes/${id}`;
  const epNum = Math.max(1, Math.floor(input.episodeNumber));
  const docData: Episode = {
    id,
    projectId,
    ownerId: uid,
    episodeNumber: epNum,
    episodeOrder: epNum,
    title: input.title.trim().slice(0, 160),
    synopsis: input.synopsis.slice(0, 4000),
    targetDurationMinutes: Math.max(1, Math.min(240, input.targetDurationMinutes || 5)),
    storyDivisionSummary: (input.storyDivisionSummary || '').slice(0, 1000),
    urduScript: '',
    voiceDirectionNotes: '',
    aiModelUsed: 'manual',
    scenes: [],
    reviewStatus: 'draft',
    syntheticDisclosureLabel: 'Free Mode — Human-edited / Free-tier text planning only',
    status: 'planning',
  };
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, `projects/${projectId}/episodes`, id), {
      ...docData,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'projects', projectId), {
      episodeCount: nextEpisodeCount,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return docData;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateEpisode(
  projectId: string,
  episodeId: string,
  updates: Partial<Episode>,
  characterRoster?: CharacterProfile[]
): Promise<void> {
  const path = `projects/${projectId}/episodes/${episodeId}`;
  // Freeze missing per-scene identity references at save time. Existing snapshots
  // always win, so later character-profile edits cannot rewrite episode history.
  const scenesWithIdentitySnapshots = updates.scenes === undefined
    ? undefined
    : attachMissingSceneCharacterReferences(
        updates.scenes,
        characterRoster ?? await listProjectCharacters(projectId)
      );
  // Validate identity snapshots before the Firestore write. Keep validation outside
  // the Firestore catch so actionable integrity errors are not masked.
  if (scenesWithIdentitySnapshots !== undefined) {
    assertEpisodeSceneReferenceBindings(scenesWithIdentitySnapshots);
  }
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.episodeNumber !== undefined) {
      payload.episodeNumber = updates.episodeNumber;
      payload.episodeOrder = updates.episodeNumber;
    }
    if (updates.title !== undefined) payload.title = updates.title.trim().slice(0, 160);
    if (updates.synopsis !== undefined) payload.synopsis = updates.synopsis.slice(0, 4000);
    if (updates.targetDurationMinutes !== undefined)
      payload.targetDurationMinutes = Math.max(1, Math.min(240, updates.targetDurationMinutes));
    if (updates.storyDivisionSummary !== undefined)
      payload.storyDivisionSummary = updates.storyDivisionSummary.slice(0, 1000);
    if (updates.urduScript !== undefined) payload.urduScript = updates.urduScript.slice(0, 60000);
    if (updates.voiceDirectionNotes !== undefined)
      payload.voiceDirectionNotes = updates.voiceDirectionNotes.slice(0, 12000);
    if (updates.aiModelUsed !== undefined) payload.aiModelUsed = updates.aiModelUsed;
    if (scenesWithIdentitySnapshots !== undefined) payload.scenes = scenesWithIdentitySnapshots.slice(0, 60);
    if (updates.reviewStatus !== undefined) payload.reviewStatus = updates.reviewStatus;
    if (updates.syntheticDisclosureLabel !== undefined)
      payload.syntheticDisclosureLabel = updates.syntheticDisclosureLabel.slice(0, 240);
    if (updates.status !== undefined) payload.status = updates.status;

    await updateDoc(doc(db, `projects/${projectId}/episodes`, episodeId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function applyFullAnalysisResults(
  project: DramaProject,
  existingCharacters: CharacterProfile[],
  result: {
    storyBibleAddition?: string;
    storyAnalysis?: StoryAnalysis;
    locations?: StoryLocation[];
    extractedCharacters?: Array<Partial<CharacterProfile>>;
  }
): Promise<{ addedCharacters: number }> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Authentication required.');

  const mergedBible = [project.storyBible, result.storyBibleAddition].filter(Boolean).join('\\n\\n');
  assertTextWithinLimit(mergedBible, 'Story Bible', MAX_STORY_BIBLE_CHARS);

  const existingCodes = new Set(existingCharacters.map((c) => c.permanentCharacterCode.toUpperCase()));
  const existingNames = new Set(existingCharacters.map((c) => c.name.trim().toLowerCase()));
  const pending: Array<{ ref: ReturnType<typeof doc>; codeRef: ReturnType<typeof doc>; data: CharacterProfile }> = [];

  for (const ch of result.extractedCharacters || []) {
    const rawName = (ch.name || '').trim();
    if (!rawName) continue;
    const code = (
      ch.permanentCharacterCode || `CHAR-${String(existingCharacters.length + pending.length + 1).padStart(3, '0')}`
    ).toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 32);
    if (!code) throw new Error('An extracted character has an invalid permanent character code.');
    if (existingCodes.has(code) || existingNames.has(rawName.toLowerCase())) continue;

    const id = makeSafeId('char');
    const characterRef = doc(db, `projects/${project.id}/characters`, id);
    const codeRef = doc(db, `projects/${project.id}/characterCodes`, code);
    const data: CharacterProfile = {
      id,
      projectId: project.id,
      ownerId: uid,
      permanentCharacterCode: code,
      name: rawName.slice(0, 100),
      role: (ch.role || 'Supporting Character').trim().slice(0, 100) || 'Supporting Character',
      ageRange: (ch.ageRange || '[UNKNOWN - NEEDS REVIEW]').slice(0, 80),
      appearanceNotes: (ch.appearanceNotes || '').slice(0, 2000),
      facialFeatures: (ch.facialFeatures || '[UNKNOWN - NEEDS REVIEW]').slice(0, 1000),
      hairstyle: (ch.hairstyle || '[UNKNOWN - NEEDS REVIEW]').slice(0, 400),
      hairColour: (ch.hairColour || '[UNKNOWN - NEEDS REVIEW]').slice(0, 120),
      bodyBuild: (ch.bodyBuild || '[UNKNOWN - NEEDS REVIEW]').slice(0, 240),
      identifyingTraits: (ch.identifyingTraits || '').slice(0, 1000),
      wardrobeContinuity: (ch.wardrobeContinuity || '[UNKNOWN - NEEDS REVIEW]').slice(0, 2000),
      speakingStyle: (ch.speakingStyle || '').slice(0, 600),
      relationships: (ch.relationships || '').slice(0, 1500),
      characterDevelopment: (ch.characterDevelopment || '').slice(0, 1500),
      voiceProfileName: (ch.voiceProfileName || `${rawName.replace(/\\s+/g, '-')}-Urdu`).slice(0, 120),
      voiceTone: (ch.voiceTone || '').slice(0, 1_000),
      voiceDeliveryStyle: (ch.voiceDeliveryStyle || 'calm').slice(0, 120),
      voiceProviderRef: 'human-actor-direct',
      voiceConsentVerified: Boolean(ch.voiceConsentVerified),
      referenceAssetId: '',
      referenceAssetHash: '',
      referenceImageName: '',
      additionalRefAssetIds: [],
      continuityLocked: false,
      // Text extracted from a story cannot establish media usage rights.
      rightsAuthorized: false,
    };
    assertCharacterReferenceSet(data);
    pending.push({ ref: characterRef, codeRef, data });
    existingCodes.add(code);
    existingNames.add(rawName.toLowerCase());
  }

  // Firestore transactions support at most 500 writes. Each new character
  // reserves one permanent code and creates one profile, plus one project update.
  if (pending.length > 249) {
    throw new Error('This analysis produced too many new characters for one safe save. Split the character list into batches of 249 or fewer.');
  }

  const projectRef = doc(db, 'projects', project.id);
  try {
    await runTransaction(db, async (transaction) => {
      const projectSnapshot = await transaction.get(projectRef);
      if (!projectSnapshot.exists() || projectSnapshot.data().ownerId !== uid) {
        throw new Error('Project not found or access denied. No analysis changes were saved.');
      }

      const codeSnapshots = await Promise.all(pending.map(({ codeRef }) => transaction.get(codeRef)));
      const duplicateIndex = codeSnapshots.findIndex((snapshot) => snapshot.exists());
      if (duplicateIndex >= 0) {
        const duplicateCode = pending[duplicateIndex].data.permanentCharacterCode;
        throw new Error(`Permanent character code "${duplicateCode}" is already in use. Refresh the character list and retry.`);
      }

      const projectData = projectSnapshot.data();
      const nextCharacterCount = getProjectCharacterCountAfterAdd(
        projectData.characterCount,
        existingCharacters.length,
        pending.length
      );

      const timestamp = serverTimestamp();
      for (const item of pending) {
        transaction.set(item.codeRef, {
          ownerId: uid,
          projectId: project.id,
          permanentCharacterCode: item.data.permanentCharacterCode,
          characterId: item.data.id,
          createdAt: timestamp,
        });
        transaction.set(item.ref, {
          ...item.data,
          createdAt: timestamp,
          updatedAt: timestamp,
        });
      }

      const projectUpdates: Record<string, unknown> = {
        storyBible: mergedBible,
        characterCount: nextCharacterCount,
        updatedAt: timestamp,
      };
      if (result.storyAnalysis !== undefined) projectUpdates.storyAnalysis = result.storyAnalysis;
      if (result.locations !== undefined) projectUpdates.locations = result.locations.slice(0, 60);
      transaction.update(projectRef, projectUpdates);
    });
  } catch (err) {
    if (err instanceof Error && (
      err.message.startsWith('Permanent character code "') ||
      err.message.startsWith('Project not found') ||
      err.message.startsWith('This analysis produced') ||
      err.message.startsWith('This project can contain at most 500 characters')
    )) throw err;
    handleFirestoreError(err, OperationType.UPDATE, `projects/${project.id}`);
  }

  return { addedCharacters: pending.length };
}
export async function applyEpisodePlanResults(
  projectId: string,
  existingEpisodes: Episode[],
  plans: NonNullable<GenerationJob['result']>['episodePlans'],
  model: GenerationJob['model']
): Promise<number> {
  if (!plans || plans.length === 0) return 0;
  let createdOrUpdated = 0;
  let count = existingEpisodes.length;
  const characterRoster = await listProjectCharacters(projectId);

  for (const plan of plans) {
    const match = existingEpisodes.find((e) => e.episodeNumber === plan.episodeNumber);
    if (match) {
      await updateEpisode(projectId, match.id, {
        title: plan.title,
        synopsis: plan.synopsis,
        targetDurationMinutes: plan.targetDurationMinutes,
        storyDivisionSummary: plan.storyDivisionSummary,
        urduScript: plan.urduScript,
        voiceDirectionNotes: plan.voiceDirectionNotes,
        scenes: plan.scenes,
        aiModelUsed: model,
        status: 'scripted',
      }, characterRoster);
    } else {
      count += 1;
      const created = await createEpisode(
        projectId,
        {
          episodeNumber: plan.episodeNumber,
          title: plan.title,
          synopsis: plan.synopsis,
          targetDurationMinutes: plan.targetDurationMinutes,
          storyDivisionSummary: plan.storyDivisionSummary,
        },
        count
      );
      await updateEpisode(projectId, created.id, {
        urduScript: plan.urduScript,
        voiceDirectionNotes: plan.voiceDirectionNotes,
        scenes: plan.scenes,
        aiModelUsed: model,
        status: 'scripted',
      }, characterRoster);
    }
    createdOrUpdated += 1;
  }
  return createdOrUpdated;
}

export async function listProjectAssets(projectId: string): Promise<ProjectAsset[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = `projects/${projectId}/assets`;
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ProjectAsset);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function registerProjectAsset(
  projectId: string,
  asset: Omit<ProjectAsset, 'ownerId' | 'projectId' | 'createdAt'>
): Promise<ProjectAsset> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Authentication required.');
  const path = `projects/${projectId}/assets/${asset.id}`;
  const docData: ProjectAsset = {
    ...asset,
    projectId,
    ownerId: uid,
    fileName: asset.fileName.slice(0, 255),
    mimeType: asset.mimeType.slice(0, 120),
  };
  const assetRef = doc(db, `projects/${projectId}/assets`, asset.id);
  const payload = {
    ...docData,
    createdAt: serverTimestamp(),
  };
  try {
    // A transaction makes create-or-verify atomic. Two uploads that race for
    // the same asset ID cannot overwrite one another's metadata.
    return await runTransaction(db, async (transaction) => {
      const existing = await transaction.get(assetRef);
      if (existing.exists()) {
        if (isEquivalentRegisteredAsset(existing.data(), docData)) {
          return existing.data() as ProjectAsset;
        }
        throw new Error(
          'An asset with this ID is already registered with different metadata. The uploaded file was kept unchanged.'
        );
      }
      transaction.set(assetRef, payload);
      return docData;
    });
  } catch (firstError) {
    // If the transaction committed but its acknowledgement was lost, a
    // second transaction reads the committed record and returns it. If the
    // first transaction did not commit, this safely retries the same create.
    try {
      return await runTransaction(db, async (transaction) => {
        const existing = await transaction.get(assetRef);
        if (existing.exists()) {
          if (isEquivalentRegisteredAsset(existing.data(), docData)) {
            return existing.data() as ProjectAsset;
          }
          throw new Error(
            'An asset with this ID is already registered with different metadata. The uploaded file was kept unchanged.'
          );
        }
        transaction.set(assetRef, payload);
        return docData;
      });
    } catch (recoveryError) {
      if (
        recoveryError instanceof Error &&
        recoveryError.message.startsWith('An asset with this ID')
      ) {
        throw recoveryError;
      }
      const recoveryMessage = recoveryError instanceof Error
        ? recoveryError.message
        : String(recoveryError);
      const firstMessage = firstError instanceof Error ? firstError.message : String(firstError);
      throw new Error(
        `Asset registration could not be confirmed. The uploaded file was kept to prevent data loss. Check the project assets before retrying. Original error: ${firstMessage}. Verification error: ${recoveryMessage}`
      );
    }
  }
}

export async function toggleAssetArchived(
  projectId: string,
  assetId: string,
  archived: boolean
): Promise<void> {
  const path = `projects/${projectId}/assets/${assetId}`;
  try {
    await updateDoc(doc(db, `projects/${projectId}/assets`, assetId), {
      archived,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteArchivedAsset(projectId: string, assetId: string): Promise<void> {
  const path = `projects/${projectId}/assets/${assetId}`;
  try {
    await deleteDoc(doc(db, `projects/${projectId}/assets`, assetId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function listProjectExports(projectId: string): Promise<ExportRecord[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = `projects/${projectId}/exports`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ExportRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function recordExportHistory(
  projectId: string,
  input: Omit<ExportRecord, 'id' | 'projectId' | 'ownerId' | 'createdAt'>
): Promise<ExportRecord> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Authentication required.');
  const id = makeSafeId('exp');
  const path = `projects/${projectId}/exports/${id}`;
  const docData: ExportRecord = {
    id,
    projectId,
    ownerId: uid,
    bundleName: input.bundleName.slice(0, 255),
    fileCount: input.fileCount,
    totalBytes: input.totalBytes,
    zipSha256: input.zipSha256,
    integrityVerified: input.integrityVerified,
    includedSections: input.includedSections.slice(0, 10),
  };
  try {
    await setDoc(doc(db, `projects/${projectId}/exports`, id), {
      ...docData,
      createdAt: serverTimestamp(),
    });
    return docData;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function syncJobToFirestore(job: GenerationJob): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const path = `jobs/${job.id}`;
  try {
    const ref = doc(db, 'jobs', job.id);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        id: job.id,
        projectId: job.projectId,
        ownerId: uid,
        episodeId: job.episodeId || '',
        jobType: job.jobType,
        provider: job.provider || 'google-gemini-free',
        model: job.model,
        idempotencyKey: job.idempotencyKey,
        status: job.status,
        attempts: job.attempts,
        maxAttempts: job.maxAttempts,
        estimatedCostUsd: 0,
        errorMessage: (job.errorMessage || '').slice(0, 1000),
        resultSummary: (job.resultSummary || '').slice(0, 1000),
        ...(job.completedAt ? { completedAt: job.completedAt.slice(0, 64) } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (snap.data()?.status !== 'completed') {
      await updateDoc(ref, {
        status: job.status,
        attempts: job.attempts,
        errorMessage: (job.errorMessage || '').slice(0, 1000),
        resultSummary: (job.resultSummary || '').slice(0, 1000),
        ...(job.completedAt ? { completedAt: job.completedAt.slice(0, 64) } : {}),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}
