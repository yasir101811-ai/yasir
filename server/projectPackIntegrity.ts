import { createHash } from 'node:crypto';

export const MAX_PROJECT_PACK_FILES = 500;
export const MAX_PROJECT_PACK_FILE_BYTES = 35 * 1024 * 1024;
export const MAX_PROJECT_PACK_TOTAL_BYTES = 250 * 1024 * 1024;

export interface ProjectPackEntry {
  name: string;
  bytes: Buffer;
}

interface ProjectPackManifest {
  projectId: string;
  fileCount: number;
  files: Record<string, { bytes: number; sha256: string }>;
}

export interface VerifiedProjectPack {
  projectData: Record<string, unknown>;
  files: Map<string, Buffer>;
  projectId: string;
  totalBytes: number;
}

function assertSafePackPath(name: string): void {
  if (
    typeof name !== 'string' ||
    !name ||
    name.length > 512 ||
    name.startsWith('/') ||
    name.includes('\\') ||
    /^[a-z]:/i.test(name) ||
    /[\u0000-\u001f\u007f]/.test(name)
  ) {
    throw new Error('Project pack contains an unsafe file path.');
  }
  const segments = name.split('/');
  if (segments.some((part) => !part || part === '.' || part === '..')) {
    throw new Error('Project pack contains a path traversal entry.');
  }
  if (name.toLowerCase().endsWith('.zip')) {
    throw new Error('Nested ZIP files are not permitted in a project pack.');
  }
}

export function verifyProjectPackEntries(entries: ProjectPackEntry[]): VerifiedProjectPack {
  if (!Array.isArray(entries) || entries.length < 2 || entries.length > MAX_PROJECT_PACK_FILES) {
    throw new Error('Project pack has an invalid file count.');
  }

  const byName = new Map<string, Buffer>();
  let totalBytes = 0;
  for (const entry of entries) {
    if (!entry || typeof entry.name !== 'string' || !Buffer.isBuffer(entry.bytes)) {
      throw new Error('Project pack contains a malformed file entry.');
    }
    assertSafePackPath(entry.name);
    if (byName.has(entry.name)) {
      throw new Error('Project pack contains duplicate file paths.');
    }
    if (entry.bytes.length < 1 || entry.bytes.length > MAX_PROJECT_PACK_FILE_BYTES) {
      throw new Error('Project pack contains an empty file or a file over the 35 MB limit.');
    }
    totalBytes += entry.bytes.length;
    if (totalBytes > MAX_PROJECT_PACK_TOTAL_BYTES) {
      throw new Error('Project pack exceeds the 250 MB uncompressed limit.');
    }
    byName.set(entry.name, entry.bytes);
  }

  const manifestBytes = byName.get('MANIFEST.sha256.json');
  const projectDataBytes = byName.get('project-data.json');
  if (!manifestBytes || !projectDataBytes) {
    throw new Error('Project pack is missing its manifest or project-data.json.');
  }

  let manifest: ProjectPackManifest;
  let projectData: Record<string, unknown>;
  try {
    manifest = JSON.parse(manifestBytes.toString('utf8')) as ProjectPackManifest;
    projectData = JSON.parse(projectDataBytes.toString('utf8')) as Record<string, unknown>;
  } catch {
    throw new Error('Project pack metadata is not valid JSON.');
  }

  if (
    !manifest ||
    typeof manifest !== 'object' ||
    typeof manifest.projectId !== 'string' ||
    !manifest.projectId ||
    !Number.isSafeInteger(manifest.fileCount) ||
    manifest.fileCount !== entries.length ||
    !manifest.files ||
    typeof manifest.files !== 'object' ||
    Array.isArray(manifest.files)
  ) {
    throw new Error('Project pack manifest metadata is malformed.');
  }

  if (
    !projectData ||
    typeof projectData !== 'object' ||
    Array.isArray(projectData) ||
    projectData.format !== 'dastaan-studio-project-pack' ||
    projectData.version !== 1 ||
    !projectData.project ||
    typeof projectData.project !== 'object' ||
    (projectData.project as Record<string, unknown>).id !== manifest.projectId ||
    !Array.isArray(projectData.characters) ||
    !Array.isArray(projectData.episodes)
  ) {
    throw new Error('Project pack data format, version, or project identity is invalid.');
  }

  const manifestNames = Object.keys(manifest.files);
  if (manifestNames.length !== entries.length - 1) {
    throw new Error('Project pack manifest does not describe every exported file.');
  }

  const manifestNameSet = new Set(manifestNames);
  for (const name of byName.keys()) {
    if (name !== 'MANIFEST.sha256.json' && !manifestNameSet.has(name)) {
      throw new Error(`Project pack contains a file not listed in its manifest: ${name}`);
    }
  }

  for (const [name, record] of Object.entries(manifest.files)) {
    assertSafePackPath(name);
    const bytes = byName.get(name);
    if (
      !bytes ||
      !record ||
      !Number.isSafeInteger(record.bytes) ||
      record.bytes !== bytes.length ||
      typeof record.sha256 !== 'string' ||
      !/^[a-f0-9]{64}$/i.test(record.sha256)
    ) {
      throw new Error(`Project pack manifest entry is missing or malformed: ${name}`);
    }
    const actualHash = createHash('sha256').update(bytes).digest('hex');
    if (actualHash !== record.sha256.toLowerCase()) {
      throw new Error(`Project pack SHA-256 verification failed: ${name}`);
    }
  }

  if (manifestNames.some((name) => name === 'MANIFEST.sha256.json')) {
    throw new Error('Project pack manifest must not recursively include itself.');
  }

  return {
    projectData,
    files: byName,
    projectId: manifest.projectId,
    totalBytes,
  };
}
