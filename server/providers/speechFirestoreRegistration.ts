import { buildSpeechProjectAsset } from './speechProjectAsset.ts';
import type { SpeechAssetMetadata } from './speechAssetStorage.ts';

interface Snapshot { exists: boolean; data(): Record<string, unknown> | undefined; }
interface DocumentReference { get(): Promise<Snapshot>; }
interface Transaction {
  get(ref: DocumentReference): Promise<Snapshot>;
  create(ref: DocumentReference, data: Record<string, unknown>): void;
}
interface FirestoreLike {
  collection(name: string): { doc(id: string): DocumentReference & {
    collection(name: string): { doc(id: string): DocumentReference };
  } };
  runTransaction<T>(work: (transaction: Transaction) => Promise<T>): Promise<T>;
}
const SAFE_ID = /^[A-Za-z0-9_-]{1,128}$/;

/** Atomically verifies owner-scoped Firestore context and registers a generated WAV asset. */
export async function registerSpeechAssetInFirestore(input: {
  db: FirestoreLike;
  ownerId: string;
  projectId: string;
  characterId: string;
  metadata: SpeechAssetMetadata;
  timestamp: unknown;
}): Promise<Record<string, unknown>> {
  const { db, ownerId, projectId, characterId, metadata, timestamp } = input;
  if (![ownerId, projectId, characterId, metadata?.episodeId, metadata?.assetId].every(
    (value) => typeof value === 'string' && SAFE_ID.test(value),
  )) throw new Error('Speech registration IDs are invalid.');
  if (metadata.ownerId !== ownerId || metadata.projectId !== projectId) {
    throw new Error('Speech registration metadata owner or project mismatch.');
  }

  const projectRef = db.collection('projects').doc(projectId);
  const characterRef = projectRef.collection('characters').doc(characterId);
  const episodeRef = projectRef.collection('episodes').doc(metadata.episodeId);
  const assetRef = projectRef.collection('assets').doc(metadata.assetId);

  return db.runTransaction(async (transaction) => {
    const [projectSnapshot, characterSnapshot, episodeSnapshot, assetSnapshot] = await Promise.all([
      transaction.get(projectRef), transaction.get(characterRef),
      transaction.get(episodeRef), transaction.get(assetRef),
    ]);
    if (!projectSnapshot.exists || !characterSnapshot.exists || !episodeSnapshot.exists) {
      throw new Error('Speech registration project, character, or episode was not found.');
    }
    if (assetSnapshot.exists) throw new Error('Speech asset is already registered; refusing duplicate registration.');
    const project = projectSnapshot.data() ?? {};
    const character = characterSnapshot.data() ?? {};
    const episode = episodeSnapshot.data() ?? {};
    if (project.id !== projectId || project.ownerId !== ownerId
      || character.id !== characterId || character.ownerId !== ownerId
      || episode.id !== metadata.episodeId || episode.ownerId !== ownerId
      || character.projectId !== projectId || episode.projectId !== projectId) {
      throw new Error('Speech registration ownership or record identity verification failed.');
    }
    const asset = buildSpeechProjectAsset(metadata, {
      ownerId, projectId,
      character: character as never,
      episode: episode as never,
    });
    const record = { ...asset, createdAt: timestamp };
    transaction.create(assetRef, record);
    return record;
  });
}
