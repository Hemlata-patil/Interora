import { Request, Response, NextFunction } from 'express';
import * as hodService from '../services/hod.service';
import { requireActiveInstituteId } from '../middleware/auth.middleware';
import { strongPasswordSchema } from '../validators/auth.validators';
import { AppError } from '../middleware/errorHandler';
import type { ApiSuccess } from '../types';

function shouldRefresh(req: Request): boolean {
  const val = req.query.refresh;
  return val === 'true' || val === '1';
}

async function resolveHodContext(req: Request): Promise<{ hodId: string; instituteId: string }> {
  const hodId = req.user?.id;
  if (!hodId) {
    throw new AppError(401, 'Unauthorized');
  }
  const instituteId = await requireActiveInstituteId(req.user);
  return { hodId, instituteId };
}

export async function getDashboardOverviewController(
  req: Request,
  res: Response<ApiSuccess>,
  next: NextFunction
): Promise<void> {
  try {
    const { hodId, instituteId } = await resolveHodContext(req);
    const data = await hodService.getDashboardOverview(hodId, instituteId, shouldRefresh(req));
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getDashboardController(
  req: Request,
  res: Response<ApiSuccess>,
  next: NextFunction
): Promise<void> {
  try {
    const { hodId, instituteId } = await resolveHodContext(req);
    const data = await hodService.getDashboardMetrics(hodId, instituteId, shouldRefresh(req));
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getFacultyController(
  req: Request,
  res: Response<ApiSuccess>,
  next: NextFunction
): Promise<void> {
  try {
    const { hodId, instituteId } = await resolveHodContext(req);
    const data = await hodService.getDepartmentFaculty(hodId, instituteId, shouldRefresh(req));
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getStudentsController(
  req: Request,
  res: Response<ApiSuccess>,
  next: NextFunction
): Promise<void> {
  try {
    const { hodId, instituteId } = await resolveHodContext(req);
    const data = await hodService.getDepartmentStudents(hodId, instituteId, shouldRefresh(req));
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function assignFacultyController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { hodId, instituteId } = await resolveHodContext(req);
    const { studentId, facultyId } = req.body;

    if (!studentId || !facultyId) {
      res.status(400).json({ success: false, error: { code: 400, message: 'Missing studentId or facultyId' } });
      return;
    }

    const data = await hodService.assignFacultyToStudent(hodId, instituteId, studentId, facultyId);
    res.status(200).json({ success: true, message: 'Faculty assigned successfully.', data });
  } catch (err) {
    next(err);
  }
}

export async function bulkAssignFacultyController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { hodId, instituteId } = await resolveHodContext(req);
    const { studentIds, facultyId, reassignExisting } = req.body;

    if (!Array.isArray(studentIds) || studentIds.length === 0 || !facultyId) {
      res.status(400).json({
        success: false,
        error: { code: 400, message: 'Missing or invalid studentIds array or facultyId' },
      });
      return;
    }

    const data = await hodService.bulkAssignFacultyToStudents(hodId, instituteId, {
      studentIds,
      facultyId,
      reassignExisting: Boolean(reassignExisting),
    });

    res.status(200).json({ success: true, message: data.message, data });
  } catch (err) {
    next(err);
  }
}

export async function createFacultyController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { hodId, instituteId } = await resolveHodContext(req);

    const { name, email, designation, phone, password } = req.body;
    if (!name || !email) {
      res.status(400).json({ success: false, error: { code: 400, message: 'Missing name or email' } });
      return;
    }

    const passwordCheck = strongPasswordSchema.safeParse(password);
    if (!passwordCheck.success) {
      res.status(400).json({
        success: false,
        error: {
          code: 400,
          message: passwordCheck.error.issues[0]?.message || 'A strong password is required.',
        },
      });
      return;
    }

    const data = await hodService.createDepartmentFaculty(hodId, instituteId, {
      name,
      email,
      designation,
      phone,
      password: passwordCheck.data,
    });

    res.status(201).json({ success: true, message: 'Faculty created successfully', data });
  } catch (err) {
    next(err);
  }
}

export async function deactivateFacultyController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { hodId, instituteId } = await resolveHodContext(req);

    const facultyId = String(req.params.id);
    const { status } = req.body;

    if (status !== 'active' && status !== 'inactive') {
      res.status(400).json({ success: false, error: { code: 400, message: 'Invalid status' } });
      return;
    }

    const data = await hodService.updateFacultyStatus(hodId, instituteId, facultyId, status);
    res.status(200).json({ success: true, message: 'Faculty status updated successfully', data });
  } catch (err) {
    next(err);
  }
}

export async function getInternshipsController(
  req: Request,
  res: Response<ApiSuccess>,
  next: NextFunction
): Promise<void> {
  try {
    const { hodId, instituteId } = await resolveHodContext(req);
    const data = await hodService.getDepartmentInternships(hodId, instituteId, shouldRefresh(req));
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getProgressController(
  req: Request,
  res: Response<ApiSuccess>,
  next: NextFunction
): Promise<void> {
  try {
    const { hodId, instituteId } = await resolveHodContext(req);
    const data = await hodService.getDepartmentStudentProgress(hodId, instituteId, shouldRefresh(req));
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}
