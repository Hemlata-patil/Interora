import { Router } from 'express';
import { authenticateSuperAdmin } from '../middleware/superAdminAuth.middleware';
import { getSuperAdminOverviewController } from '../controllers/superAdminOverview.controller';
import {
  createInstituteController,
  getInstituteByIdController,
  listInstitutesController,
  replaceInstituteDeanController,
  updateInstituteController,
  updateInstituteDeanStatusController,
  updateInstituteStatusController,
} from '../controllers/superAdminInstitute.controller';
import {
  createTpoController,
  getTpoByIdController,
  listTposController,
  updateTpoController,
  updateTpoStatusController,
} from '../controllers/superAdminTpo.controller';

// ─────────────────────────────────────────────────────────────────────────────
// Protected Super Admin routes — mounted at /api/super-admin
//
// All routes under this router require an isolated Super Admin session via
// authenticateSuperAdmin (distinct secret, audience, issuer, cookie).
// Hard delete of institutes and TPO accounts is intentionally omitted.
// ─────────────────────────────────────────────────────────────────────────────

const superAdminRouter = Router();

superAdminRouter.use(authenticateSuperAdmin);

superAdminRouter.get('/overview', getSuperAdminOverviewController);

// ── Stage 3A: Institute Management CRUD ──────────────────────────────────────
superAdminRouter.get('/institutes', listInstitutesController);
superAdminRouter.get('/institutes/:id', getInstituteByIdController);
superAdminRouter.post('/institutes', createInstituteController);
superAdminRouter.patch('/institutes/:id', updateInstituteController);
superAdminRouter.patch('/institutes/:id/status', updateInstituteStatusController);
superAdminRouter.post('/institutes/:id/dean/replace', replaceInstituteDeanController);
superAdminRouter.patch('/institutes/:id/dean/status', updateInstituteDeanStatusController);

// ── Stage 4A: Institute-Scoped TPO Management CRUD ───────────────────────────
superAdminRouter.get('/tpos', listTposController);
superAdminRouter.get('/tpos/:id', getTpoByIdController);
superAdminRouter.post('/tpos', createTpoController);
superAdminRouter.patch('/tpos/:id', updateTpoController);
superAdminRouter.patch('/tpos/:id/status', updateTpoStatusController);

export default superAdminRouter;
