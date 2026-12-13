import type { NextFunction, Request, Response } from 'express';

export type ProjectExportOwnerCheck = (
  req: Request,
  res: Response,
  projectId: unknown,
) => Promise<boolean>;

/**
 * Fail-closed authorization gate for the ZIP export endpoint.
 * The export handler is never reached until the authenticated caller owns
 * the requested project.
 */
export function createProjectExportAuthorizationMiddleware(
  ensureProjectOwner: ProjectExportOwnerCheck,
) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const project = req.body?.project as { id?: unknown } | undefined;
    if (!project || typeof project !== 'object' || typeof project.id !== 'string' ||
        !/^[a-zA-Z0-9_-]{1,128}$/.test(project.id)) {
      res.status(400).json({ error: 'Valid project object is required.' });
      return;
    }

    try {
      const authorized = await ensureProjectOwner(req, res, project.id);
      if (!authorized) return;
      next();
    } catch {
      // A failed or ambiguous ownership lookup must never permit export.
      res.status(503).json({ error: 'Project ownership could not be verified. Please retry.' });
    }
  };
}
