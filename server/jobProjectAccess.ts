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


/**
 * Run a job action only after resolving the caller-scoped job and verifying
 * current project ownership. The action is never invoked for missing or
 * unauthorized jobs; action errors deliberately propagate to the route.
 */
export async function runAuthorizedUserJobAction<T extends UserJobProject, R>(
  uid: string,
  jobId: string,
  getUserJob: UserJobLookup<T>,
  verifyProjectOwner: ProjectOwnerVerifier,
  action: (job: T) => Promise<R>,
): Promise<
  | { ok: true; job: T; value: R }
  | { ok: false; reason: 'not_found' | 'denied' }
> {
  const access = await getAuthorizedUserJob(uid, jobId, getUserJob, verifyProjectOwner);
  if (!access.ok) return access;
  const value = await action(access.job);
  return { ok: true, job: access.job, value };
}
