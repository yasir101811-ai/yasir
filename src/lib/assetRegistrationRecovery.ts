export type AssetRegistrationIdentity = {
  id: string;
  projectId: string;
  ownerId: string;
  kind: string;
  fileName: string;
  mimeType: string;
  byteSize: number;
  sha256: string;
  rightsAuthorized: boolean;
  archived: boolean;
  sourceType?: 'manual_upload' | 'sample_demo' | 'ai_generated';
};

/**
 * Confirms whether a Firestore record is the exact asset registration whose
 * write response was lost. Timestamps are deliberately excluded because
 * serverTimestamp() is resolved by Firestore and can differ on a safe retry.
 */
export function isEquivalentRegisteredAsset(
  existing: unknown,
  expected: AssetRegistrationIdentity
): boolean {
  if (!existing || typeof existing !== 'object' || Array.isArray(existing)) return false;
  const value = existing as Record<string, unknown>;
  return value.id === expected.id &&
    value.projectId === expected.projectId &&
    value.ownerId === expected.ownerId &&
    value.kind === expected.kind &&
    value.fileName === expected.fileName &&
    value.mimeType === expected.mimeType &&
    value.byteSize === expected.byteSize &&
    value.sha256 === expected.sha256 &&
    value.rightsAuthorized === expected.rightsAuthorized &&
    value.archived === expected.archived &&
    value.sourceType === expected.sourceType;
}
