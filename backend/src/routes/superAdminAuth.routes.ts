import { Router } from 'express';
import {
  superAdminLoginController,
  superAdminLogoutController,
  superAdminMeController,
} from '../controllers/superAdminAuth.controller';
import { authenticateSuperAdmin } from '../middleware/superAdminAuth.middleware';
import { superAdminLoginRateLimiter } from '../middleware/rateLimit.middleware';

// ─────────────────────────────────────────────────────────────────────────────
// Isolated Super Admin authentication routes — mounted at /api/super-admin/auth
//
// POST /api/super-admin/auth/login  → Rate-limited Super Admin login
// POST /api/super-admin/auth/logout → Clear isolated SA cookie only
// GET  /api/super-admin/auth/me     → Return authenticated Super Admin profile
//
// Public Super Admin registration is intentionally omitted.
// ─────────────────────────────────────────────────────────────────────────────

const superAdminAuthRouter = Router();

superAdminAuthRouter.post('/login', superAdminLoginRateLimiter, superAdminLoginController);
superAdminAuthRouter.post('/logout', superAdminLogoutController);
superAdminAuthRouter.get('/me', authenticateSuperAdmin, superAdminMeController);

export default superAdminAuthRouter;
