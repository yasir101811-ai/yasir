import JSZip from 'jszip';

export interface ProjectPackSnapshot {
  format: 'dastaan-studio-project-pack';
  version: 1;
  project: Record<string, unknown>;
  characters: Array<Record<string, unknown>>;
  episodes: Array<Record<string, unknown>>;
  assets: Array<Record<string, unknown>>;
}

export interface VerifiedBrowserProjectPack {
  snapshot: ProjectPackSnapshot;
  media: Array<{ metadata: Record<string, unknown>; bytes: Uint8Array }>;
  fileCount: number;
  totalBytes: number;
}

const MAX_FILES = 500;
const MAX_FILE_BYTES = 35 * 1024 * 1024;
const MAX_TOTAL_BYTES = 250 * 1024 * 1024;
const MAX_ZIP_BYTES = 300 * 1024 * 1024;

function assertSafePath(name: string): void {
  if (
    !name || name.length > 512 || name.startsWith('/') || name.includes('\\') ||
    /^[a-z]:/i.test(name) || /[\u0000-\u001f\u007f]/.test(name) ||
    name.split('/').some((part) => !part || part === '.' || part === '..') ||
    name.toLowerCase().endsWith('.zip')
  ) throw new Error('ZIP میں غیر محفوظ یا Nested ZIP فائل موجود ہے۔');
}

async function sha256(bytes: Uint8Array): Promise<string> {
  const stableBytes = new Uint8Array(bytes);
  const digest = await crypto.subtle.digest('SHA-256', stableBytes.buffer as ArrayBuffer);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}


/**
 * Reject backups whose scene-level identity snapshots drift from the permanent
 * character registry. This prevents a ZIP restore from silently attaching a
 * different face/reference set to the same character code in later episodes.
 */
function validateSnapshotCharacterContinuity(
  snapshot: ProjectPackSnapshot,
  media: VerifiedBrowserProjectPack['media'],
): void {
  const charactersByCode = new Map<string, Record<string, unknown>>();
  const mediaById = new Map(media.map(({ metadata }) => [metadata.assetId as string, metadata]));
  const normalizedIds = (value: unknown, label: string): string[] => {
    if (value === undefined) return [];
    if (!Array.isArray(value) || value.some((id) => typeof id !== 'string' || !id.trim())) {
      throw new Error(`ZIP میں ${label} کے ریفرنس IDs درست نہیں۔`);
    }
    const ids = value as string[];
    if (new Set(ids).size !== ids.length) throw new Error(`ZIP میں ${label} کے ریفرنس IDs دہرائے گئے ہیں۔`);
    return [...ids].sort();
  };
  const assertRegisteredReference = (id: unknown, hash: unknown, label: string): void => {
    if (id === undefined || id === null || id === '') {
      if (hash !== undefined && hash !== '') throw new Error(`ZIP میں ${label} کا hash بغیر ریفرنس تصویر کے موجود ہے۔`);
      return;
    }
    if (typeof id !== 'string' || typeof hash !== 'string' || !/^[a-f0-9]{64}$/i.test(hash)) {
      throw new Error(`ZIP میں ${label} کی شناخت یا SHA-256 درست نہیں۔`);
    }
    const asset = mediaById.get(id);
    if (!asset || asset.kind !== 'character_ref' || asset.sha256 !== hash.toLowerCase()) {
      throw new Error(`ZIP میں ${label} کی ریفرنس تصویر رجسٹرڈ یا تصدیق شدہ نہیں۔`);
    }
  };

  for (const raw of snapshot.characters) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error('ZIP میں کرداروں کا شناختی ریکارڈ خراب ہے۔');
    }
    const character = raw as Record<string, unknown>;
    const code = typeof character.permanentCharacterCode === 'string'
      ? character.permanentCharacterCode.trim().toUpperCase() : '';
    if (!code || charactersByCode.has(code)) {
      throw new Error('ZIP میں کردار کا مستقل کوڈ خالی یا دہرایا گیا ہے۔');
    }
    if (typeof character.continuityLocked !== 'boolean') {
      throw new Error(`ZIP میں کردار ${code} کا شناختی لاک درست نہیں۔`);
    }
    charactersByCode.set(code, character);
    assertRegisteredReference(character.referenceAssetId, character.referenceAssetHash, `${code} کی بنیادی تصویر`);
    const extraIds = normalizedIds(character.additionalRefAssetIds, `${code}`);
    const rawHashes = character.additionalRefAssetHashes;
    if (rawHashes !== undefined && (!rawHashes || typeof rawHashes !== 'object' || Array.isArray(rawHashes))) {
      throw new Error(`ZIP میں ${code} کے اضافی ریفرنس hashes کا ریکارڈ درست نہیں۔`);
    }
    const hashes = (rawHashes || {}) as Record<string, unknown>;
    if (Object.keys(hashes).some((id) => !extraIds.includes(id))) {
      throw new Error(`ZIP میں ${code} کے اضافی ریفرنس hash غیر متعلقہ ہیں۔`);
    }
    for (const id of extraIds) assertRegisteredReference(id, hashes[id], `${code} کی اضافی تصویر`);
  }

  for (const episode of snapshot.episodes) {
    if (!episode || typeof episode !== 'object' || Array.isArray(episode)) {
      throw new Error('ZIP میں قسط کا ریکارڈ خراب ہے۔');
    }
    const scenes = (episode as Record<string, unknown>).scenes;
    if (scenes === undefined) continue;
    if (!Array.isArray(scenes)) throw new Error('ZIP میں قسط کے سینز کی فہرست درست نہیں۔');
    for (const scene of scenes) {
      if (!scene || typeof scene !== 'object' || Array.isArray(scene)) {
        throw new Error('ZIP میں سین کا ریکارڈ خراب ہے۔');
      }
      const bindings = (scene as Record<string, unknown>).characterReferenceBindings;
      if (bindings === undefined) continue;
      if (!Array.isArray(bindings)) throw new Error('ZIP میں سین کے کردار ریفرنس درست نہیں۔');
      for (const bindingValue of bindings) {
        if (!bindingValue || typeof bindingValue !== 'object' || Array.isArray(bindingValue)) {
          throw new Error('ZIP میں سین کا کردار شناختی ریکارڈ خراب ہے۔');
        }
        const binding = bindingValue as Record<string, unknown>;
        const code = typeof binding.permanentCharacterCode === 'string'
          ? binding.permanentCharacterCode.trim().toUpperCase() : '';
        const character = charactersByCode.get(code);
        if (!character) throw new Error(`ZIP میں سین کا کردار کوڈ ${code || '(خالی)'} مستقل کردار لائبریری میں موجود نہیں۔`);
        const same = (a: unknown, b: unknown) => (a ?? '') === (b ?? '');
        if (
          !same(binding.referenceAssetId, character.referenceAssetId) ||
          !same(binding.referenceAssetHash, character.referenceAssetHash) ||
          binding.identityLocked !== character.continuityLocked ||
          JSON.stringify(normalizedIds(binding.additionalRefAssetIds, code)) !==
            JSON.stringify(normalizedIds(character.additionalRefAssetIds, code))
        ) {
          throw new Error(`ZIP میں ${code} کی سین والی شناخت مستقل کردار لائبریری سے مختلف ہے۔`);
        }
        const rawBindingHashes = binding.additionalRefAssetHashes;
        if (rawBindingHashes !== undefined && (!rawBindingHashes || typeof rawBindingHashes !== 'object' || Array.isArray(rawBindingHashes))) {
          throw new Error(`ZIP میں ${code} کے سین کے اضافی ریفرنس hashes کا ریکارڈ درست نہیں۔`);
        }
        const rawCharacterHashes = character.additionalRefAssetHashes;
        if (rawCharacterHashes !== undefined && (!rawCharacterHashes || typeof rawCharacterHashes !== 'object' || Array.isArray(rawCharacterHashes))) {
          throw new Error(`ZIP میں ${code} کے اضافی ریفرنس hashes کا ریکارڈ درست نہیں۔`);
        }
        const bindingHashes = (rawBindingHashes || {}) as Record<string, unknown>;
        const characterHashes = (rawCharacterHashes || {}) as Record<string, unknown>;
        const expectedAdditionalIds = normalizedIds(character.additionalRefAssetIds, code);
        if (Object.keys(bindingHashes).some((id) => !expectedAdditionalIds.includes(id))) {
          throw new Error(`ZIP میں ${code} کے سین میں غیر متعلقہ اضافی ریفرنس hash موجود ہے۔`);
        }
        for (const id of expectedAdditionalIds) {
          if (!same(bindingHashes[id], characterHashes[id])) {
            throw new Error(`ZIP میں ${code} کی اضافی سین ریفرنس تصویر مستقل لائبریری سے مختلف ہے۔`);
          }
        }
      }
    }
  }
}

export async function verifyBrowserProjectPack(file: File): Promise<VerifiedBrowserProjectPack> {
  if (file.size < 1 || file.size > MAX_ZIP_BYTES) {
    throw new Error('ZIP فائل خالی ہے یا 300 MB حد سے بڑی ہے۔');
  }
  // Do not ask JSZip to CRC-scan entries during load: that can decompress them
  // before the central-directory expanded-size limits below are enforced.
  // Every extracted entry is authenticated against the SHA-256 manifest instead.
  const zip = await JSZip.loadAsync(file, { checkCRC32: false, createFolders: false });
  const names = Object.keys(zip.files).filter((name) => !zip.files[name].dir);
  if (names.length < 2 || names.length > MAX_FILES) {
    throw new Error('ZIP میں فائلوں کی تعداد درست نہیں۔');
  }

  const contents = new Map<string, Uint8Array>();
  let totalBytes = 0;
  for (const name of names) {
    assertSafePath(name);
    const entry = zip.files[name];
    if (entry.unsafeOriginalName && entry.unsafeOriginalName !== name) {
      throw new Error('ZIP میں تبدیل شدہ یا غیر محفوظ فائل پاتھ موجود ہے۔');
    }
    // Inspect ZIP central-directory metadata before decompression so a tiny
    // compressed entry cannot expand into an unbounded allocation.
    const declaredSize = (entry as unknown as { _data?: { uncompressedSize?: unknown } })._data?.uncompressedSize;
    if (!Number.isSafeInteger(declaredSize) || (declaredSize as number) < 1 ||
        (declaredSize as number) > MAX_FILE_BYTES) {
      throw new Error('ZIP میں خالی یا 35 MB سے بڑی فائل موجود ہے۔');
    }
    totalBytes += declaredSize as number;
    if (totalBytes > MAX_TOTAL_BYTES) throw new Error('ZIP کا کھلا ہوا ڈیٹا 250 MB حد سے زیادہ ہے۔');
    const bytes = await entry.async('uint8array');
    if (bytes.length !== declaredSize) {
      throw new Error('ZIP فائل کا اصل سائز درج شدہ سائز سے مختلف ہے۔');
    }
    if (totalBytes > MAX_TOTAL_BYTES) throw new Error('ZIP کا کھلا ہوا ڈیٹا 250 MB حد سے زیادہ ہے۔');
    contents.set(name, bytes);
  }

  const manifestBytes = contents.get('MANIFEST.sha256.json');
  const dataBytes = contents.get('project-data.json');
  if (!manifestBytes || !dataBytes) throw new Error('ZIP میں Manifest یا project-data.json موجود نہیں۔');

  let manifest: {
    projectId?: unknown;
    fileCount?: unknown;
    files?: Record<string, { bytes?: unknown; sha256?: unknown }>;
  };
  let snapshot: ProjectPackSnapshot;
  try {
    manifest = JSON.parse(new TextDecoder().decode(manifestBytes));
    snapshot = JSON.parse(new TextDecoder().decode(dataBytes));
  } catch {
    throw new Error('ZIP کا Manifest یا Project Data درست JSON نہیں۔');
  }
  if (
    !manifest || manifest.fileCount !== names.length ||
    typeof manifest.projectId !== 'string' ||
    !manifest.files || typeof manifest.files !== 'object' || Array.isArray(manifest.files) ||
    !snapshot || snapshot.format !== 'dastaan-studio-project-pack' || snapshot.version !== 1 ||
    !snapshot.project || typeof snapshot.project !== 'object' ||
    (snapshot.project as Record<string, unknown>).id !== manifest.projectId ||
    !Array.isArray(snapshot.characters) || !Array.isArray(snapshot.episodes) ||
    !Array.isArray(snapshot.assets)
  ) throw new Error('ZIP کا فارمیٹ، ورژن یا پروجیکٹ شناخت درست نہیں۔');

  const manifestNames = Object.keys(manifest.files);
  if (manifestNames.length !== names.length - 1 ||
      names.some((name) => name !== 'MANIFEST.sha256.json' && !Object.prototype.hasOwnProperty.call(manifest.files, name))) {
    throw new Error('Manifest میں ZIP کی ہر فائل کا ریکارڈ موجود نہیں۔');
  }
  for (const [name, record] of Object.entries(manifest.files)) {
    assertSafePath(name);
    const bytes = contents.get(name);
    if (!bytes || !record || record.bytes !== bytes.length ||
        typeof record.sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(record.sha256)) {
      throw new Error(`Manifest ریکارڈ درست نہیں: ${name}`);
    }
    if (await sha256(bytes) !== record.sha256.toLowerCase()) {
      throw new Error(`SHA-256 تصدیق ناکام: ${name}`);
    }
  }

  if (snapshot.characters.length > 150 || snapshot.episodes.length > 200 || snapshot.assets.length > 60) {
    throw new Error('ZIP میں کرداروں، اقساط یا میڈیا فائلوں کی تعداد مقررہ حد سے زیادہ ہے۔');
  }
  const media: VerifiedBrowserProjectPack['media'] = [];
  const seenAssetIds = new Set<string>();
  const seenMediaPaths = new Set<string>();
  for (const metadata of snapshot.assets) {
    if (!metadata || typeof metadata !== 'object' ||
        typeof metadata.fileName !== 'string' || !metadata.fileName.trim() ||
        metadata.fileName.length > 255 || metadata.fileName === '.' || metadata.fileName === '..' ||
        metadata.fileName.includes('/') || metadata.fileName.includes('\\') ||
        /[\u0000-\u001f\u007f]/.test(metadata.fileName) ||
        typeof metadata.assetId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(metadata.assetId) ||
        typeof metadata.mimeType !== 'string' || !metadata.mimeType.trim() || metadata.mimeType.length > 128 ||
        !Number.isSafeInteger(metadata.byteSize) || (metadata.byteSize as number) < 1 ||
        (metadata.byteSize as number) > MAX_FILE_BYTES ||
        typeof metadata.sha256 !== 'string' ||
        !/^[a-f0-9]{64}$/i.test(metadata.sha256)) {
      throw new Error('ZIP میں میڈیا Metadata نامکمل یا غلط ہے۔');
    }
    const path = `media/${metadata.fileName}`;
    if (seenAssetIds.has(metadata.assetId) || seenMediaPaths.has(path)) {
      throw new Error('ZIP میں ایک ہی میڈیا Asset ID یا فائل ایک سے زیادہ مرتبہ درج ہے۔');
    }
    seenAssetIds.add(metadata.assetId);
    seenMediaPaths.add(path);
    const bytes = contents.get(path);
    if (!bytes || bytes.length !== metadata.byteSize || await sha256(bytes) !== metadata.sha256.toLowerCase()) {
      throw new Error(`میڈیا فائل کی تصدیق ناکام: ${metadata.fileName}`);
    }
    media.push({ metadata, bytes });
  }
  validateSnapshotCharacterContinuity(snapshot, media);
  return { snapshot, media, fileCount: names.length, totalBytes };
}
