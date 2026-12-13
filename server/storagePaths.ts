import path from 'node:path';

export function resolveDataDirectory(
  configuredDirectory: string | undefined,
  workingDirectory = process.cwd(),
): string {
  if (configuredDirectory === undefined || configuredDirectory.trim() === '') {
    return path.resolve(workingDirectory, 'data');
  }
  if (!path.isAbsolute(configuredDirectory)) {
    throw new Error('DASTAAN_DATA_DIR must be an absolute path.');
  }
  return path.resolve(configuredDirectory);
}
