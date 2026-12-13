export function getAssetDeletionHttpStatus(error: unknown): number {
  const message = error instanceof Error ? error.message : 'Asset deletion failed.';
  return /ownership metadata/i.test(message) ? 403
    : /metadata is missing/i.test(message) ? 409 : 400;
}
