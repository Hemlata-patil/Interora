import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import * as deanService from '../services/dean.service';
import { requireActiveInstituteId } from '../middleware/auth.middleware';
import { strongPasswordSchema } from '../validators/auth.validators';
import { extractClientIp } from '../middleware/rateLimit.middleware';
import { AppError } from '../middleware/errorHandler';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const createTpoSchema = z.object({
  fullName: z.string().trim().min(2).max(150),
  email: z.string().trim().toLowerCase().email().max(255),
  password: strongPasswordSchema,
  phone: z.string().trim().max(30).nullable().optional(),
  designation: z.string().trim().max(100).nullable().optional(),
});

const updateTpoSchema = z
  .object({
    fullName: z.string().trim().min(2).max(150).optional(),
    phone: z.string().trim().max(30).nullable().optional(),
    designation: z.string().trim().max(100).nullable().optional(),
  })
  .refine((d) => Object.values(d).some((v) => v !== undefined), {
    message: 'At least one field must be provided for update.',
  });

const statusSchema = z.object({
  status: z.enum(['active', 'inactive']),
});

async function resolveDeanContext(req: Request): Promise<{ deanId: string; instituteId: string }> {
  if (!req.user || req.user.role !== 'dean') {
    throw new AppError(403, 'Dean access required.');
  }
  const instituteId = await requireActiveInstituteId(req.user);
  return { deanId: req.user.id, instituteId };
}

function parseUuid(raw: string | string[] | undefined): string {
  const id = Array.isArray(raw) ? raw[0] : raw;
  if (!id || !UUID_REGEX.test(id)) {
    throw new AppError(400, 'Invalid ID format. Expected a valid UUID.');
  }
  return id;
}

export async function getDeanOverviewController(req: Request, res: Response, next: NextFunction) {
  try {
    const { instituteId } = await resolveDeanContext(req);
    const data = await deanService.getDeanOverview(instituteId);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function listDeanDepartmentsController(req: Request, res: Response, next: NextFunction) {
  try {
    const { instituteId } = await resolveDeanContext(req);
    const data = await deanService.listDeanDepartments(instituteId);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function listDeanHodsController(req: Request, res: Response, next: NextFunction) {
  try {
    const { instituteId } = await resolveDeanContext(req);
    const data = await deanService.listDeanHods(instituteId);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function listDeanFacultyController(req: Request, res: Response, next: NextFunction) {
  try {
    const { instituteId } = await resolveDeanContext(req);
    const data = await deanService.listDeanFaculty(instituteId);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function listDeanTposController(req: Request, res: Response, next: NextFunction) {
  try {
    const { instituteId } = await resolveDeanContext(req);
    const data = await deanService.listDeanTpos(instituteId);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function createDeanTpoController(req: Request, res: Response, next: NextFunction) {
  try {
    const { deanId, instituteId } = await resolveDeanContext(req);
    const parsed = createTpoSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: parsed.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
      });
      return;
    }
    const data = await deanService.createDeanTpo(deanId, instituteId, parsed.data, extractClientIp(req));
    res.status(201).json({ success: true, message: 'TPO account created successfully.', data });
  } catch (err) {
    next(err);
  }
}

export async function updateDeanTpoController(req: Request, res: Response, next: NextFunction) {
  try {
    const { deanId, instituteId } = await resolveDeanContext(req);
    const tpoId = parseUuid(req.params.id);
    const parsed = updateTpoSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: parsed.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
      });
      return;
    }
    const data = await deanService.updateDeanTpo(deanId, instituteId, tpoId, parsed.data, extractClientIp(req));
    res.status(200).json({ success: true, message: 'TPO account updated successfully.', data });
  } catch (err) {
    next(err);
  }
}

export async function updateDeanTpoStatusController(req: Request, res: Response, next: NextFunction) {
  try {
    const { deanId, instituteId } = await resolveDeanContext(req);
    const tpoId = parseUuid(req.params.id);
    const parsed = statusSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: parsed.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
      });
      return;
    }
    const data = await deanService.updateDeanTpoStatus(
      deanId,
      instituteId,
      tpoId,
      parsed.data.status,
      extractClientIp(req)
    );
    res.status(200).json({
      success: true,
      message: parsed.data.status === 'inactive' ? 'TPO account deactivated.' : 'TPO account activated.',
      data,
    });
  } catch (err) {
    next(err);
  }
}
