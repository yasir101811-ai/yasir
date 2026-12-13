import type { ValidatedSpeechJobRequest } from './speechJobContract.ts';

interface Snapshot { exists: boolean; data(): Record<string, unknown> | undefined; }
interface DocumentReference { get(): Promise<Snapshot>; collection(name: string): { doc(id: string): DocumentReference }; }
interface FirestoreLike { collection(name: string): { doc(id: string): DocumentReference }; }
const SAFE_ID = /^[A-Za-z0-9_-]{1,128}$/;

/** Fail-closed preflight. Run before quota reservation or any paid/remote provider call. */
export async function authorizeSpeechRequest(input: {
  db: FirestoreLike;
  ownerId: string;
  characterId: string;
  request: ValidatedSpeechJobRequest;
}): Promise<void> {
  const { db, ownerId, characterId, request } = input;
  if (typeof ownerId !== 'string' || !SAFE_ID.test(ownerId)
    || typeof characterId !== 'string' || !SAFE_ID.test(characterId)
    || !request || !SAFE_ID.test(request.projectId)
    || !SAFE_ID.test(request.episodeId) || !SAFE_ID.test(request.sceneId)) {
    throw new Error('Speech authorization identifiers are invalid.');
  }
  const projectRef = db.collection('projects').doc(request.projectId);
  const characterRef = projectRef.collection('characters').doc(characterId);
  const episodeRef = projectRef.collection('episodes').doc(request.episodeId);
  let projectSnapshot: Snapshot, characterSnapshot: Snapshot, episodeSnapshot: Snapshot;
  try {
    [projectSnapshot, characterSnapshot, episodeSnapshot] = await Promise.all([
      projectRef.get(), characterRef.get(), episodeRef.get(),
    ]);
  } catch {
    throw new Error('Speech authorization records could not be verified; generation denied.');
  }
  if (!projectSnapshot.exists || !characterSnapshot.exists || !episodeSnapshot.exists) {
    throw new Error('Speech authorization project, character, or episode was not found.');
  }
  const project = projectSnapshot.data() ?? {};
  const character = characterSnapshot.data() ?? {};
  const episode = episodeSnapshot.data() ?? {};
  if (project.ownerId !== ownerId || character.ownerId !== ownerId || episode.ownerId !== ownerId
    || character.projectId !== request.projectId || episode.projectId !== request.projectId
    || (character.id !== undefined && character.id !== characterId)
    || (episode.id !== undefined && episode.id !== request.episodeId)) {
    throw new Error('Speech authorization ownership or record identity verification failed.');
  }
  if (character.permanentCharacterCode !== request.permanentCharacterCode
    || character.voiceProfileId !== request.voiceProfileId
    || character.voiceProfileRevision !== request.voiceProfileRevision
    || character.voiceProviderRef !== request.voice
    || character.voiceConsentVerified !== true) {
    throw new Error('Speech authorization character voice profile or verified consent mismatch.');
  }
  if (!Array.isArray(episode.scenes)) {
    throw new Error('Speech authorization episode scenes are invalid.');
  }
  const scene = episode.scenes.find((candidate: unknown) =>
    !!candidate && typeof candidate === 'object'
    && (candidate as Record<string, unknown>).sceneId === request.sceneId);
  if (!scene || !Array.isArray((scene as Record<string, unknown>).characterCodes)
    || !((scene as Record<string, unknown>).characterCodes as unknown[]).includes(request.permanentCharacterCode)) {
    throw new Error('Speech authorization scene does not contain the selected character.');
  }
}
