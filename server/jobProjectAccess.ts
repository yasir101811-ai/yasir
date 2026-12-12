export interface UserJobProject {
  projectId: string;
}

export type UserJobLookup<T extends UserJobProject> = (uid: string, jobId: string) => Promise<T | null>;
export type ProjectOwnerVerifier = (projectId: string) => Promise<boolean>;

export type AuthorizedUserJob<T> =
  | { ok: true; job: T }
  | { ok: false; reason: 'not_found' | 'denied' };

/**
 * Resolve a job in the caller's own namespace, then verify current Firestore
 * project ownership before any route reads metadata or performs a mutation.
 */
export async function getAuthorizedUserJob<T extends UserJobProject>(
  uid: string,
  jobId: string,
  getUserJob: UserJobLookup<T>,
  verifyProjectOwner: ProjectOwnerVerifier,
): Promise<AuthorizedUserJob<T>> {
  const job = await getUserJob(uid, jobId);
  if (!job) return { ok: false, reason: 'not_found' };
  if (!await verifyProjectOwner(job.projectId)) return { ok: false, reason: 'denied' };
  return { ok: true, job };
}
