import type { ProjectAsset } from '../../src/types/studio.ts';
import type { NawaCharacterSpeechAssetMetadata } from './nawaCharacterSpeechAssetStorage.ts';
import { buildNawaSpeechProjectAsset, type NawaProjectAssetRegistrationContext } from './nawaSpeechProjectAsset.ts';
interface Snapshot { exists:boolean; data():Record<string,unknown>|undefined; }
interface DocumentReference { get():Promise<Snapshot>; }
interface Transaction {
 get(ref:DocumentReference):Promise<Snapshot>;
 create(ref:DocumentReference,data:Record<string,unknown>):void;
}
export interface NawaSpeechFirestoreLike {
 collection(name:string):{doc(id:string):DocumentReference&{collection(name:string):{doc(id:string):DocumentReference}}};
 runTransaction<T>(work:(transaction:Transaction)=>Promise<T>):Promise<T>;
}
const SAFE_ID=/^[A-Za-z0-9_-]{1,128}$/;
/** Strongly re-read the asset document before compensating for an ambiguous transaction error. */
export async function isNawaSpeechAssetRegistered(
 db:NawaSpeechFirestoreLike,projectId:string,assetId:string,
):Promise<boolean>{
 if(!SAFE_ID.test(projectId)||!SAFE_ID.test(assetId))
  throw new Error('Nawa asset lookup IDs are invalid.');
 const snapshot=await db.collection('projects').doc(projectId).collection('assets').doc(assetId).get();
 return snapshot.exists;
}

/** Re-reads trusted owner, character consent and scene binding in one Firestore transaction. */
export async function registerNawaSpeechAssetInFirestore(input:{
 db:NawaSpeechFirestoreLike; ownerId:string; projectId:string; characterId:string;
 metadata:NawaCharacterSpeechAssetMetadata; timestamp:unknown;
}):Promise<ProjectAsset>{
 const {db,ownerId,projectId,characterId,metadata,timestamp}=input;
 if(![ownerId,projectId,characterId,metadata?.episodeId,metadata?.assetId].every(v=>typeof v==='string'&&SAFE_ID.test(v))
  ||metadata.ownerId!==ownerId||metadata.projectId!==projectId)
  throw new Error('Nawa speech registration IDs or ownership metadata are invalid.');
 const projectRef=db.collection('projects').doc(projectId);
 const characterRef=projectRef.collection('characters').doc(characterId);
 const episodeRef=projectRef.collection('episodes').doc(metadata.episodeId);
 const assetRef=projectRef.collection('assets').doc(metadata.assetId);
 return db.runTransaction(async tx=>{
  const [ps,cs,es,as]=await Promise.all([tx.get(projectRef),tx.get(characterRef),tx.get(episodeRef),tx.get(assetRef)]);
  if(!ps.exists||!cs.exists||!es.exists)throw new Error('Nawa project, character or episode was not found.');
  if(as.exists)throw new Error('Nawa speech asset is already registered.');
  const project=ps.data()??{},character=cs.data()??{},episode=es.data()??{};
  if(project.id!==projectId||project.ownerId!==ownerId||character.id!==characterId
   ||character.ownerId!==ownerId||character.projectId!==projectId||episode.id!==metadata.episodeId
   ||episode.ownerId!==ownerId||episode.projectId!==projectId)
   throw new Error('Nawa Firestore ownership or record identity verification failed.');
  const context:NawaProjectAssetRegistrationContext={
   ownerId,projectId,episodeId:metadata.episodeId,sceneId:metadata.sceneId,
   voiceConsentVerified:character.voiceConsentVerified===true,
   character:{
    id:character.id as string,projectId:character.projectId as string,ownerId:character.ownerId as string,
    permanentCharacterCode:character.permanentCharacterCode as string,
    voiceProfileId:character.voiceProfileId as string,voiceProfileRevision:character.voiceProfileRevision as number,
    voiceProviderRef:character.voiceProviderRef as string,voiceConsentVerified:character.voiceConsentVerified===true,
   },
   episode:{
    id:episode.id as string,projectId:episode.projectId as string,ownerId:episode.ownerId as string,
    episodeNumber:episode.episodeNumber as number,episodeOrder:episode.episodeOrder as number|undefined,
    scenes:episode.scenes as NawaProjectAssetRegistrationContext['episode']['scenes'],
   },
  };
  const asset=buildNawaSpeechProjectAsset(metadata,context);
  const record={...asset,createdAt:timestamp};
  tx.create(assetRef,record as unknown as Record<string,unknown>);
  return record as ProjectAsset;
 });
}
