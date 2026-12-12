import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import JSZip from 'jszip';
import { verifyBrowserProjectPack } from './projectPackRestore.ts';

const bytes = new TextEncoder().encode('reference image bytes');
const hash = (value: Uint8Array) => createHash('sha256').update(value).digest('hex');
const snapshot = {
  format: 'dastaan-studio-project-pack',
  version: 1,
  project: { id: 'project_1', title: 'Test Drama' },
  characters: [{ id: 'old_char_1', permanentCharacterCode: 'CHAR-001', continuityLocked: false }],
  episodes: [{ id: 'old_ep_1', episodeNumber: 1 }],
  assets: [{
    assetId: 'old_asset_1',
    fileName: 'ref.png',
    mimeType: 'image/png',
    byteSize: bytes.length,
    sha256: hash(bytes),
    kind: 'character_ref',
    rightsAuthorized: true,
  }],
};
async function makeZip(mediaBytes = bytes, extraPath?: string, assets = snapshot.assets, characters = snapshot.characters, episodes: unknown[] = snapshot.episodes): Promise<File> {
  const zip = new JSZip();
  const projectBytes = new TextEncoder().encode(JSON.stringify({ ...snapshot, assets, characters, episodes }));
  const storyBytes = new TextEncoder().encode('Original story');
  zip.file('project-data.json', projectBytes);
  zip.file('original-story.txt', storyBytes);
  zip.file('media/ref.png', mediaBytes);
  if (extraPath) zip.file(extraPath, 'unsafe');
  const files = {
    'project-data.json': { bytes: projectBytes.length, sha256: hash(projectBytes) },
    'original-story.txt': { bytes: storyBytes.length, sha256: hash(storyBytes) },
    'media/ref.png': { bytes: mediaBytes.length, sha256: hash(mediaBytes) },
  };
  const names = Object.keys(files);
  zip.file('MANIFEST.sha256.json', JSON.stringify({
    projectId: 'project_1',
    fileCount: names.length + 1,
    files,
  }));
  const blob = await zip.generateAsync({ type: 'blob' });
  return new File([blob], 'backup.zip', { type: 'application/zip' });
}

const valid = await verifyBrowserProjectPack(await makeZip());
assert.equal(valid.snapshot.project.title, 'Test Drama');
assert.equal(valid.media.length, 1);
assert.equal(valid.media[0].metadata.assetId, 'old_asset_1');

await assert.rejects(
  async () => verifyBrowserProjectPack(await makeZip(bytes, undefined, [...snapshot.assets, { ...snapshot.assets[0] }])),
  /Asset ID|فائل ایک سے زیادہ/i,
);
await assert.rejects(
  async () => verifyBrowserProjectPack(await makeZip(bytes, undefined, [{ ...snapshot.assets[0], fileName: '../ref.png' }])),
  /Metadata|نامکمل|غلط/i,
);


const matchingSceneBinding = {
  permanentCharacterCode: 'char-001',
  characterName: 'Test Character',
  additionalRefAssetIds: [],
  identityLocked: false,
};
const identityConsistent = await verifyBrowserProjectPack(await makeZip(
  bytes, undefined, snapshot.assets, snapshot.characters,
  [{ id: 'old_ep_1', episodeNumber: 1, scenes: [{ sceneNumber: 1, characterReferenceBindings: [matchingSceneBinding] }] }],
));
assert.equal(identityConsistent.snapshot.episodes.length, 1);

await assert.rejects(async () => verifyBrowserProjectPack(await makeZip(
  bytes, undefined, snapshot.assets, snapshot.characters,
  [{ id: 'old_ep_1', episodeNumber: 1, scenes: [{ sceneNumber: 1, characterReferenceBindings: [{
    ...matchingSceneBinding, additionalRefAssetHashes: { 'unregistered-ref': 'a'.repeat(64) },
  }] }] }],
)), /غیر متعلقہ اضافی ریفرنس hash/);

await assert.rejects(async () => verifyBrowserProjectPack(await makeZip(
  bytes, undefined, snapshot.assets,
  [...snapshot.characters, { id: 'old_char_2', permanentCharacterCode: 'char-001', continuityLocked: false }],
)), /مستقل کوڈ خالی یا دہرایا گیا/);

await assert.rejects(async () => verifyBrowserProjectPack(await makeZip(
  bytes, undefined, snapshot.assets, snapshot.characters,
  [{ id: 'old_ep_1', episodeNumber: 1, scenes: [{ sceneNumber: 1, characterReferenceBindings: [{
    ...matchingSceneBinding, referenceAssetId: 'different-face', referenceAssetHash: 'a'.repeat(64),
  }] }] }],
)), /سین والی شناخت مستقل کردار لائبریری سے مختلف/);

await assert.rejects(async () => verifyBrowserProjectPack(await makeZip(
  bytes, undefined, snapshot.assets, snapshot.characters,
  [{ id: 'old_ep_1', episodeNumber: 1, scenes: [{ sceneNumber: 1, characterReferenceBindings: [{
    ...matchingSceneBinding, permanentCharacterCode: 'CHAR-999',
  }] }] }],
)), /مستقل کردار لائبریری میں موجود نہیں/);


await assert.rejects(async () => verifyBrowserProjectPack(await makeZip(
  bytes, undefined, snapshot.assets,
  [{ ...snapshot.characters[0], additionalRefAssetHashes: [] } as typeof snapshot.characters[number] & { additionalRefAssetHashes: unknown }],
)), /اضافی ریفرنس hashes کا ریکارڈ درست نہیں/);

await assert.rejects(async () => verifyBrowserProjectPack(await makeZip(
  bytes, undefined, snapshot.assets, snapshot.characters,
  [{ id: 'old_ep_1', episodeNumber: 1, scenes: [{ sceneNumber: 1, characterReferenceBindings: [{
    ...matchingSceneBinding, additionalRefAssetHashes: [],
  }] }] }],
)), /سین کے اضافی ریفرنس hashes کا ریکارڈ درست نہیں/);

const modified = new TextEncoder().encode('modified media');
await assert.rejects(async () => verifyBrowserProjectPack(await makeZip(modified)), /SHA-256|media file|میڈیا فائل/i);
await assert.rejects(async () => verifyBrowserProjectPack(await makeZip(bytes, '../escape.txt')), /unsafe|غیر محفوظ/i);
// A safe-looking file that is absent from the signed manifest must not be restored.
await assert.rejects(async () => verifyBrowserProjectPack(await makeZip(bytes, 'unlisted.txt')), /Manifest|فارمیٹ|فائلوں کی تعداد/i);

// A highly compressible entry larger than the per-file expanded-size limit
// must be rejected from central-directory metadata before entry decompression.
const oversizedZip = new JSZip();
oversizedZip.file('oversized.bin', new Uint8Array(35 * 1024 * 1024 + 1));
oversizedZip.file('small.txt', 'small');
const oversizedBlob = await oversizedZip.generateAsync({ type: 'blob' });
const oversizedFile = new File([oversizedBlob], 'oversized.zip', { type: 'application/zip' });
await assert.rejects(async () => verifyBrowserProjectPack(oversizedFile), /35 MB/);

console.log('Browser ZIP restore verification tests passed.');
