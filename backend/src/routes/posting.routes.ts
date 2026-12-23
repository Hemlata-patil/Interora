import { Router, Request, Response, NextFunction } from 'express';
import {
  listMarketplacePostingsController,
  getPostingByIdController,
  createPostingController,
  updatePostingController,
  deletePostingController,
  createTaskTemplateController,
  updateTaskTemplateController,
  deleteTaskTemplateController,
  createMilestoneTemplateController,
  updateMilestoneTemplateController,
  deleteMilestoneTemplateController,
} from '../controllers/posting.controller';
import {
  authenticate,
  requireRole,
  resolveRegularSessionFromToken,
} from '../middleware/auth.middleware';
import { env } from '../config/env';

// ─────────────────────────────────────────────────────────────────────────────
// Optional Authentication Middleware
// Allows public visitors to view marketplace postings while populating
// req.user for authenticated regular users (enabling company owners/admins to view drafts).
// Shares resolveRegularSessionFromToken() so Super Admin tokens and invalidated
// tokenVersions are rejected consistently across all endpoints.
// ─────────────────────────────────────────────────────────────────────────────

async function optionalAuthenticate(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  const token: string | undefined = req.cookies?.[env.COOKIE_NAME];
  if (!token) {
    return next();
  }

  try {
    req.user = await resolveRegularSessionFromToken(token);
  } catch {
    // If the token is invalid, expired, revoked, or Super Admin, continue as unauthenticated guest
  }

  next();
}

// ─────────────────────────────────────────────────────────────────────────────
// Router Definition — mounted at /api/postings
// ─────────────────────────────────────────────────────────────────────────────

const router = Router();

// ── Public / Student marketplace browsing ────────────────────────────────────
router.get('/', optionalAuthenticate, listMarketplacePostingsController);
router.get('/:id', optionalAuthenticate, getPostingByIdController);

// ── Company / Admin posting management ───────────────────────────────────────
router.post('/', authenticate, requireRole('company', 'admin'), createPostingController);
router.patch('/:id', authenticate, requireRole('company', 'admin'), updatePostingController);
router.delete('/:id', authenticate, requireRole('company', 'admin'), deletePostingController);

// ── Task Template APIs ───────────────────────────────────────────────────────
router.post(
  '/:postingId/task-templates',
  authenticate,
  requireRole('company', 'admin'),
  createTaskTemplateController
);
router.patch(
  '/:postingId/task-templates/:templateId',
  authenticate,
  requireRole('company', 'admin'),
  updateTaskTemplateController
);
router.delete(
  '/:postingId/task-templates/:templateId',
  authenticate,
  requireRole('company', 'admin'),
  deleteTaskTemplateController
);

// ── Milestone Template APIs ──────────────────────────────────────────────────
router.post(
  '/:postingId/milestone-templates',
  authenticate,
  requireRole('company', 'admin'),
  createMilestoneTemplateController
);
router.patch(
  '/:postingId/milestone-templates/:templateId',
  authenticate,
  requireRole('company', 'admin'),
  updateMilestoneTemplateController
);
router.delete(
  '/:postingId/milestone-templates/:templateId',
  authenticate,
  requireRole('company', 'admin'),
  deleteMilestoneTemplateController
);

export default router;
