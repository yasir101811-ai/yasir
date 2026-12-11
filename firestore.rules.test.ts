import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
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

async function seedProject(ownerId: string) {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'projects/project_1'), {
      ...validProject(ownerId),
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

    await assertSucceeds(getDoc(doc(owner, 'projects/project_1')));
    await assertFails(getDoc(doc(otherVerifiedUser, 'projects/project_1')));
    await assertFails(getDoc(doc(unverifiedUser, 'projects/project_1')));
    await assertFails(getDoc(doc(anonymous, 'projects/project_1')));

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

    console.log('Firestore rules emulator tests passed (8 allow/deny assertions).');
  } finally {
    await testEnv.cleanup();
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
