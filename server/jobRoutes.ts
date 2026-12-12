import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import { getAuthorizedUserJob, runAuthorizedUserJobAction } from './jobProjectAccess.ts';
import type { PersistedJob } from './jobStore.ts';

function asyncRoute(handler: (req: Request, res: Response) => Promise<void>): RequestHandler {
  return (req, res, next: NextFunction) => {
    void handler(req, res).catch(next);
  };
}

export interface JobRoutesDependencies {
  requireAuth: RequestHandler;
  getUid: (req: Request) => string;
  ensureProjectOwner: (req: Request, res: Response, projectId: unknown) => Promise<boolean>;
  listUserJobs: (uid: string, projectId?: string) => Promise<PersistedJob[]>;
  getUserJob: (uid: string, jobId: string) => Promise<PersistedJob | null>;
  retryUserJob: (uid: string, jobId: string) => Promise<PersistedJob>;
  cancelUserJob: (uid: string, jobId: string) => Promise<PersistedJob>;
  getUserUsage: (uid: string) => unknown;
}

const SAFE_ID = /^[a-zA-Z0-9_-]{1,128}$/;

export function createJobRouter(deps: JobRoutesDependencies) {
  const router = Router();

  router.get('/', deps.requireAuth, asyncRoute(async (req: Request, res) => {
    const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : undefined;
    if (projectId && !SAFE_ID.test(projectId)) {
      res.status(400).json({ error: 'Invalid projectId filter.' });
      return;
    }
    if (projectId && !await deps.ensureProjectOwner(req, res, projectId)) return;
    const uid = deps.getUid(req);
    const jobs = await deps.listUserJobs(uid, projectId);
    if (!projectId) {
      const projectIds = [...new Set(jobs.map((job) => job.projectId))];
      for (const id of projectIds) {
        if (!await deps.ensureProjectOwner(req, res, id)) return;
      }
    }
    res.json({ jobs, usage: deps.getUserUsage(uid) });
  }));

  router.get('/:id', deps.requireAuth, asyncRoute(async (req: Request, res) => {
    if (!SAFE_ID.test(req.params.id)) {
      res.status(400).json({ error: 'Invalid job ID.' });
      return;
    }
    const uid = deps.getUid(req);
    const access = await getAuthorizedUserJob(
      uid, req.params.id, deps.getUserJob,
      (projectId) => deps.ensureProjectOwner(req, res, projectId),
    );
    if (!access.ok) {
      if (access.reason === 'not_found') res.status(404).json({ error: 'Job not found.' });
      return;
    }
    res.json({ job: access.job });
  }));

  router.post('/:id/retry', deps.requireAuth, asyncRoute(async (req: Request, res) => {
    if (!SAFE_ID.test(req.params.id)) {
      res.status(400).json({ error: 'Invalid job ID.' });
      return;
    }
    const uid = deps.getUid(req);
    try {
      const result = await runAuthorizedUserJobAction(
        uid, req.params.id, deps.getUserJob,
        (projectId) => deps.ensureProjectOwner(req, res, projectId),
        () => deps.retryUserJob(uid, req.params.id),
      );
      if (!result.ok) {
        if (result.reason === 'not_found') res.status(404).json({ error: 'Job not found.' });
        return;
      }
      res.json({ job: result.value, usage: deps.getUserUsage(uid) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Retry failed.' });
    }
  }));

  router.post('/:id/cancel', deps.requireAuth, asyncRoute(async (req: Request, res) => {
    if (!SAFE_ID.test(req.params.id)) {
      res.status(400).json({ error: 'Invalid job ID.' });
      return;
    }
    const uid = deps.getUid(req);
    try {
      const result = await runAuthorizedUserJobAction(
        uid, req.params.id, deps.getUserJob,
        (projectId) => deps.ensureProjectOwner(req, res, projectId),
        () => deps.cancelUserJob(uid, req.params.id),
      );
      if (!result.ok) {
        if (result.reason === 'not_found') res.status(404).json({ error: 'Job not found.' });
        return;
      }
      res.json({ job: result.value });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Cancel failed.' });
    }
  }));

  return router;
}
