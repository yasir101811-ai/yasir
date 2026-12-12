import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { verifyProjectPackEntries } from './projectPackIntegrity.ts';

const projectData = Buffer.from(JSON.stringify({
  format: 'dastaan-studio-project-pack',
  version: 1,
  project: { id: 'project_1' },
  characters: [{ permanentCharacterCode: 'CHAR-001' }],
  episodes: [{ episodeNumber: 1 }],
}));
const story = Buffer.from('original story');
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const manifest = Buffer.from(JSON.stringify({
  projectId: 'project_1',
  fileCount: 3,
  files: {
    'project-data.json': { bytes: projectData.length, sha256: hash(projectData) },
    'original-story.txt': { bytes: story.length, sha256: hash(story) },
  },
}));
const entries = [
  { name: 'project-data.json', bytes: projectData },
  { name: 'original-story.txt', bytes: story },
  { name: 'MANIFEST.sha256.json', bytes: manifest },
];

const verified = verifyProjectPackEntries(entries);
assert.equal(verified.projectId, 'project_1');
assert.equal(verified.projectData.format, 'dastaan-studio-project-pack');
assert.equal(verified.files.size, 3);

const tampered = Buffer.from('modified story');
assert.throws(
  () => verifyProjectPackEntries([
    { name: 'project-data.json', bytes: projectData },
    { name: 'original-story.txt', bytes: tampered },
    { name: 'MANIFEST.sha256.json', bytes: manifest },
  ]),
  /SHA-256 verification failed/,
);
assert.throws(
  () => verifyProjectPackEntries([...entries, { name: '../escape.txt', bytes: story }]),
  /path traversal/,
);
assert.throws(
  () => verifyProjectPackEntries([...entries, { name: 'media/backup.zip', bytes: story }]),
  /Nested ZIP/,
);
assert.throws(
  () => verifyProjectPackEntries([
    ...entries,
    { name: 'original-story.txt', bytes: story },
  ]),
  /duplicate file paths/,
);
assert.throws(
  () => verifyProjectPackEntries([
    ...entries,
    { name: 'extra.txt', bytes: story },
  ]),
  /file count|manifest does not describe|metadata is malformed/,
);

console.log('Project pack integrity tests passed.');
