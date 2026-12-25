import { Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth.middleware';
import {
  createDeanTpoController,
  getDeanOverviewController,
  listDeanDepartmentsController,
  listDeanFacultyController,
  listDeanHodsController,
  listDeanTposController,
  updateDeanTpoController,
  updateDeanTpoStatusController,
} from '../controllers/dean.controller';

// ─────────────────────────────────────────────────────────────────────────────
// Dean / Institute Admin Routes — mounted at /api/dean
// Strictly isolated to authenticated 'dean' role and DB-backed instituteId.
// ─────────────────────────────────────────────────────────────────────────────

const deanRouter = Router();

deanRouter.use(authenticate, requireRole('dean'));

deanRouter.get('/overview', getDeanOverviewController);
deanRouter.get('/departments', listDeanDepartmentsController);
deanRouter.get('/hods', listDeanHodsController);
deanRouter.get('/faculty', listDeanFacultyController);

deanRouter.get('/tpos', listDeanTposController);
deanRouter.post('/tpos', createDeanTpoController);
deanRouter.patch('/tpos/:id', updateDeanTpoController);
deanRouter.patch('/tpos/:id/status', updateDeanTpoStatusController);

export default deanRouter;
