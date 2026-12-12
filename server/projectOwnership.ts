export type ProjectOwnerLookup = (projectId: string) => Promise<string | null>;

export type ProjectOwnershipResult =
  | { ok: true }
  | { ok: false; reason: 'invalid' | 'not_found' | 'not_owner' | 'unavailable' };

const SAFE_ID = /^[a-zA-Z0-9_-]{1,128}$/;

export async function verifyProjectOwnership(
  uid: string,
  projectId: string,
  lookup: ProjectOwnerLookup,
): Promise<ProjectOwnershipResult> {
  if (typeof uid !== 'string' || uid.length === 0 || !SAFE_ID.test(projectId)) {
    return { ok: false, reason: 'invalid' };
  }
  try {
    const ownerId = await lookup(projectId);
    if (ownerId === null) return { ok: false, reason: 'not_found' };
    if (ownerId !== uid) return { ok: false, reason: 'not_owner' };
    return { ok: true };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}
