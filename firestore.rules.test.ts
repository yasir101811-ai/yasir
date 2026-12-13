import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';

const PROJECT_ID = 'demo-dastaan-studio';
let testEnv: RulesTestEnvironment;

const validProject = (ownerId: string, projectId = 'project_1') => ({
  id: projectId,
  ownerId,
  title: 'Test Drama',
  genre: 'Drama',
  language: 'Urdu',
  logline: 'A family drama used only for security rules tests.',
  storyBible: '',
  syntheticDisclosureRequired: true,
  status: 'active',
  episodeCount: 0,
  characterCount: 0,
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
});

async function seedUserProfile(uid: string) {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), `users/${uid}`), {
      uid,
      email: `${uid}@example.test`,
      displayName: 'Creator',
      role: 'creator',
      dailyFreeAiCalls: 0,
      dailyQuotaDate: '2026-12-11',
      storageBytesUsed: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });
}

async function seedProject(ownerId: string) {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'projects/project_1'), {
      ...validProject(ownerId),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });
}

async function seedLockedCharacter(ownerId: string) {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'projects/project_1/characters/char_1'), {
      id: 'char_1',
      projectId: 'project_1',
      ownerId,
      permanentCharacterCode: 'CHAR-001',
      name: 'Amina',
      role: 'Lead',
      ageRange: '30s',
      appearanceNotes: 'Oval face, distinctive eyes',
      facialFeatures: 'Oval face, dark eyes',
      hairstyle: 'Long braided hair',
      hairColour: 'Black',
      bodyBuild: 'Average',
      identifyingTraits: 'Small mole near left eyebrow',
      wardrobeContinuity: 'Blue shawl and cream dress',
      speakingStyle: 'Measured and warm',
      relationships: 'Daughter of the family',
      characterDevelopment: 'Starts cautious',
      voiceProfileName: 'Amina-Voice',
      voiceTone: 'Warm',
      voiceDeliveryStyle: 'calm',
      voiceProviderRef: 'human-actor-direct',
      voiceConsentVerified: true,
      referenceAssetId: 'ref_primary',
      referenceAssetHash: 'a'.repeat(64),
      referenceImageName: 'amina-reference.png',
      additionalRefAssetIds: ['ref_angle_1'],
      additionalRefAssetHashes: { ref_angle_1: 'c'.repeat(64) },
      continuityLocked: true,
      rightsAuthorized: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });
}

async function seedUnlockedCharacter(ownerId: string) {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, 'projects/project_1/characters/char_2'), {
      id: 'char_2',
      projectId: 'project_1',
      ownerId,
      permanentCharacterCode: 'CHAR-002',
      name: 'Restored Amina',
      role: 'Lead',
      voiceProfileName: 'Amina-Voice',
      continuityLocked: false,
      rightsAuthorized: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });
}

async function run() {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: fs.readFileSync('firestore.rules', 'utf8'),
    },
  });

  try {
    await seedProject('owner_1');
    await seedUserProfile('owner_1');
    await seedLockedCharacter('owner_1');
    await seedUnlockedCharacter('owner_1');

    const owner = testEnv.authenticatedContext('owner_1', {
      email: 'owner@example.test',
      email_verified: true,
    }).firestore();

    const otherVerifiedUser = testEnv.authenticatedContext('owner_2', {
      email: 'other@example.test',
      email_verified: true,
    }).firestore();

    const unverifiedUser = testEnv.authenticatedContext('owner_3', {
      email: 'unverified@example.test',
      email_verified: false,
    }).firestore();

    const anonymous = testEnv.unauthenticatedContext().firestore();

    const newUser = testEnv.authenticatedContext('owner_6', {
      email: 'new-user@example.test',
      email_verified: true,
    }).firestore();
    await assertFails(setDoc(doc(newUser, 'users/owner_6'), {
      uid: 'owner_6',
      email: 'new-user@example.test',
      displayName: 'Creator',
      role: 'creator',
      dailyFreeAiCalls: 40,
      dailyQuotaDate: '2026-12-11',
      storageBytesUsed: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }));
    await assertFails(setDoc(doc(newUser, 'users/owner_6'), {
      uid: 'owner_6',
      email: 'new-user@example.test',
      displayName: 'Creator',
      role: 'creator',
      dailyFreeAiCalls: 0,
      dailyQuotaDate: '2026-12-11',
      storageBytesUsed: 1024,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }));

    await assertSucceeds(updateDoc(doc(owner, 'users/owner_1'), {
      displayName: 'Updated Creator',
      updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(owner, 'users/owner_1'), {
      dailyFreeAiCalls: 1,
      updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(owner, 'users/owner_1'), {
      dailyQuotaDate: '2099-01-01',
      updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(owner, 'users/owner_1'), {
      storageBytesUsed: 1,
      updatedAt: serverTimestamp(),
    }));

    await assertSucceeds(getDoc(doc(owner, 'projects/project_1')));

    // Project-level counters must remain within the same limits enforced by
    // the application transaction, even when a client writes directly.
    await assertSucceeds(updateDoc(doc(owner, 'projects/project_1'), {
      characterCount: 500,
      updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(owner, 'projects/project_1'), {
      characterCount: 501,
      updatedAt: serverTimestamp(),
    }));
    await assertSucceeds(updateDoc(doc(owner, 'projects/project_1'), {
      characterCount: 0,
      updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(owner, 'projects/project_1'), {
      episodeCount: 501,
      updatedAt: serverTimestamp(),
    }));

    await assertFails(getDoc(doc(otherVerifiedUser, 'projects/project_1')));
    await assertFails(getDoc(doc(unverifiedUser, 'projects/project_1')));
    await assertFails(getDoc(doc(anonymous, 'projects/project_1')));

    await assertFails(updateDoc(doc(owner, 'projects/project_1/characters/char_1'), {
      facialFeatures: 'Different face',
      updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(owner, 'projects/project_1/characters/char_1'), {
      hairstyle: 'Different hairstyle',
      updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(owner, 'projects/project_1/characters/char_1'), {
      referenceAssetHash: 'b'.repeat(64),
      updatedAt: serverTimestamp(),
    }));

    // Permanent IDs cannot be changed after registration.
    await assertFails(updateDoc(doc(owner, 'projects/project_1/characters/char_1'), {
      permanentCharacterCode: 'CHAR-999',
      updatedAt: serverTimestamp(),
    }));

    // Character code registry entries are owner-readable, immutable, and non-recyclable.
    const codeReservation = doc(owner, 'projects/project_1/characterCodes/CHAR-002');
    await assertSucceeds(setDoc(codeReservation, {
      ownerId: 'owner_1',
      projectId: 'project_1',
      permanentCharacterCode: 'CHAR-002',
      characterId: 'char_2',
      createdAt: serverTimestamp(),
    }));
    await assertSucceeds(getDoc(codeReservation));
    await assertFails(setDoc(codeReservation, {
      ownerId: 'owner_1',
      projectId: 'project_1',
      permanentCharacterCode: 'CHAR-002',
      characterId: 'char_3',
      createdAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(codeReservation, { characterId: 'char_3' }));
    await assertFails(deleteDoc(codeReservation));
    await assertFails(getDoc(doc(otherVerifiedUser, 'projects/project_1/characterCodes/CHAR-002')));
    await assertSucceeds(updateDoc(doc(owner, 'projects/project_1/characters/char_1'), {
      characterDevelopment: 'Learns to trust her family',
      updatedAt: serverTimestamp(),
    }));
    await assertSucceeds(updateDoc(doc(owner, 'projects/project_1/characters/char_1'), {
      additionalRefAssetIds: ['ref_angle_1', 'ref_angle_2'],
      additionalRefAssetHashes: { ref_angle_1: 'c'.repeat(64), ref_angle_2: 'd'.repeat(64) },
      updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(owner, 'projects/project_1/characters/char_1'), {
      additionalRefAssetIds: ['ref_angle_2'],
      additionalRefAssetHashes: { ref_angle_2: 'd'.repeat(64) },
      updatedAt: serverTimestamp(),
    }));

    // Voice profile fields are accepted on unlocked characters and validated.
    await assertSucceeds(updateDoc(doc(owner, 'projects/project_1/characters/char_2'), {
      voiceProfileId: 'voice_char_2', voiceProfileRevision: 1, updatedAt: serverTimestamp(),
    }));
    await assertSucceeds(updateDoc(doc(owner, 'projects/project_1/characters/char_2'), {
      voiceProfileRevision: 2, voiceTone: 'Gentle', voiceAgeCategory: 'child', updatedAt: serverTimestamp(),
    }));
    await assertSucceeds(updateDoc(doc(owner, 'projects/project_1/characters/char_2'), {
      voiceAgeCategory: 'elder', updatedAt: serverTimestamp(),
    }));
    await assertSucceeds(updateDoc(doc(owner, 'projects/project_1/characters/char_2'), {
      voicePitchSemitones: 3, voicePlaybackRate: 1.04, updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(owner, 'projects/project_1/characters/char_2'), {
      voicePitchSemitones: 4.5, updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(owner, 'projects/project_1/characters/char_2'), {
      voicePlaybackRate: 1.2, updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(owner, 'projects/project_1/characters/char_1'), {
      voicePitchSemitones: -2, updatedAt: serverTimestamp(),
    }));
    await assertSucceeds(updateDoc(doc(owner, 'projects/project_1/characters/char_2'), {
      voiceTone: 'و'.repeat(1_000), updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(owner, 'projects/project_1/characters/char_2'), {
      voiceTone: 'و'.repeat(1_001), updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(owner, 'projects/project_1/characters/char_2'), {
      voiceAgeCategory: 'infant-robot', updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(owner, 'projects/project_1/characters/char_1'), {
      voiceAgeCategory: 'child', updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(owner, 'projects/project_1/characters/char_2'), {
      voiceProfileId: 'invalid id', updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(owner, 'projects/project_1/characters/char_2'), {
      voiceProfileRevision: 0, updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(owner, 'projects/project_1/characters/char_1'), {
      voiceProfileId: 'voice_char_1', voiceProfileRevision: 1, updatedAt: serverTimestamp(),
    }));

    // ZIP restore must set primary reference IDs/hashes before re-applying the identity lock.
    await assertSucceeds(updateDoc(doc(owner, 'projects/project_1/characters/char_2'), {
      referenceAssetId: 'restored_primary',
      referenceAssetHash: 'b'.repeat(64),
      referenceImageName: 'restored-reference.png',
      updatedAt: serverTimestamp(),
    }));
    await assertSucceeds(updateDoc(doc(owner, 'projects/project_1/characters/char_2'), {
      continuityLocked: true,
      updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(owner, 'projects/project_1/characters/char_2'), {
      referenceAssetId: 'changed_primary',
      updatedAt: serverTimestamp(),
    }));

    await assertSucceeds(setDoc(
      doc(owner, 'projects/project_2'),
      validProject('owner_1', 'project_2'),
    ));

    await assertFails(setDoc(
      doc(owner, 'projects/project_3'),
      { ...validProject('owner_1', 'project_3'), isAdmin: true },
    ));

    await assertFails(setDoc(
      doc(owner, 'projects/project_4'),
      validProject('owner_2', 'project_4'),
    ));

    await assertFails(setDoc(
      doc(unverifiedUser, 'projects/project_5'),
      validProject('owner_3', 'project_5'),
    ));

    // Asset records must be archived by their owner before deletion.
    const assetData = (id: string) => ({
      id,
      projectId: 'project_1',
      ownerId: 'owner_1',
      kind: 'manual_video',
      fileName: `${id}.mp4`,
      mimeType: 'video/mp4',
      byteSize: 1024,
      sha256: 'e'.repeat(64),
      rightsAuthorized: true,
      archived: false,
      createdAt: serverTimestamp(),
    });
    const ownerAsset = doc(owner, 'projects/project_1/assets/asset_owner');
    await assertSucceeds(setDoc(ownerAsset, assetData('asset_owner')));
    await assertFails(deleteDoc(ownerAsset));
    await assertFails(updateDoc(doc(otherVerifiedUser, 'projects/project_1/assets/asset_owner'), {
      archived: true,
    }));
    await assertSucceeds(updateDoc(ownerAsset, { archived: true }));
    await assertFails(updateDoc(ownerAsset, { sha256: 'f'.repeat(64) }));
    await assertSucceeds(deleteDoc(ownerAsset));

    const protectedAsset = doc(owner, 'projects/project_1/assets/asset_protected');
    await assertSucceeds(setDoc(protectedAsset, assetData('asset_protected')));
    await assertFails(deleteDoc(doc(otherVerifiedUser, 'projects/project_1/assets/asset_protected')));
    await assertFails(updateDoc(doc(otherVerifiedUser, 'projects/project_1/assets/asset_protected'), {
      archived: true,
    }));

    const generatedAudio = doc(owner, 'projects/project_1/assets/asset_generated_audio');
    await assertSucceeds(setDoc(generatedAudio, {
      id: 'asset_generated_audio',
      projectId: 'project_1',
      ownerId: 'owner_1',
      kind: 'generated_audio',
      sourceType: 'ai_generated',
      fileName: 'speech.wav',
      mimeType: 'audio/wav',
      byteSize: 46,
      sha256: 'a'.repeat(64),
      rightsAuthorized: false,
      archived: false,
      createdAt: serverTimestamp(),
    }));
    await assertSucceeds(updateDoc(generatedAudio, { archived: true }));
    await assertSucceeds(deleteDoc(generatedAudio));

    console.log('Firestore rules emulator tests passed (36 allow/deny assertions, including generated AI audio metadata).');
  } finally {
    await testEnv.cleanup();
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
