import { Request, Response, NextFunction } from 'express';
import * as superAdminInstituteService from '../services/superAdminInstitute.service';
import {
  createInstituteSchema,
  listInstitutesQuerySchema,
  parseSuperAdminSchema,
  replaceInstituteDeanSchema,
  updateInstituteDeanStatusSchema,
  updateInstituteSchema,
  updateInstituteStatusSchema,
} from '../validators/superAdmin.validators';
import { extractClientIp } from '../middleware/rateLimit.middleware';
import { AppError } from '../middleware/errorHandler';
import type { ApiError, ApiSuccess, PaginatedResponse } from '../types';
import type { InstituteRecord } from '../services/superAdminInstitute.service';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function extractInstituteId(req: Request): string {
  const raw = req.params.id;
  const id = Array.isArray(raw) ? raw[0] : raw;
  if (!id || !UUID_REGEX.test(id)) {
    throw new AppError(400, 'Invalid institute id format. Expected a valid UUID.');
  }
  return id;
}

function requireAuthenticatedSuperAdmin(req: Request) {
  if (!req.superAdmin || req.superAdmin.role !== 'super_admin') {
    throw new AppError(401, 'Super Admin authentication required.');
  }
  return req.superAdmin;
}

export async function listInstitutesController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    requireAuthenticatedSuperAdmin(req);

    const parsed = parseSuperAdminSchema(listInstitutesQuerySchema, req.query);
    if (!parsed.success) {
      const body: ApiError = { success: false, message: 'Validation failed', errors: parsed.errors };
      res.status(400).json(body);
      return;
    }

    const result = await superAdminInstituteService.listInstitutes(parsed.data);
    const body: PaginatedResponse<InstituteRecord> = {
      success: true,
      data: result.items,
      meta: result.meta,
    };
    res.status(200).json(body);
  } catch (err) {
    next(err);
  }
}

export async function getInstituteByIdController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    requireAuthenticatedSuperAdmin(req);
    const id = extractInstituteId(req);
    const institute = await superAdminInstituteService.getInstituteById(id);
    const body: ApiSuccess<InstituteRecord> = { success: true, data: institute };
    res.status(200).json(body);
  } catch (err) {
    next(err);
  }
}

export async function createInstituteController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = requireAuthenticatedSuperAdmin(req);

    const parsed = parseSuperAdminSchema(createInstituteSchema, req.body);
    if (!parsed.success) {
      const body: ApiError = { success: false, message: 'Validation failed', errors: parsed.errors };
      res.status(400).json(body);
      return;
    }

    const created = await superAdminInstituteService.createInstitute(parsed.data, actor, {
      ipAddress: extractClientIp(req),
    });

    const body: ApiSuccess<InstituteRecord> = {
      success: true,
      message: 'Institute and Dean account created successfully.',
      data: created,
    };
    res.status(201).json(body);
  } catch (err) {
    next(err);
  }
}

export async function updateInstituteController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = requireAuthenticatedSuperAdmin(req);
    const id = extractInstituteId(req);

    const parsed = parseSuperAdminSchema(updateInstituteSchema, req.body);
    if (!parsed.success) {
      const body: ApiError = { success: false, message: 'Validation failed', errors: parsed.errors };
      res.status(400).json(body);
      return;
    }

    const updated = await superAdminInstituteService.updateInstitute(id, parsed.data, actor, {
      ipAddress: extractClientIp(req),
    });

    const body: ApiSuccess<InstituteRecord> = {
      success: true,
      message: 'Institute updated successfully.',
      data: updated,
    };
    res.status(200).json(body);
  } catch (err) {
    next(err);
  }
}

export async function updateInstituteStatusController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = requireAuthenticatedSuperAdmin(req);
    const id = extractInstituteId(req);

    const parsed = parseSuperAdminSchema(updateInstituteStatusSchema, req.body);
    if (!parsed.success) {
      const body: ApiError = { success: false, message: 'Validation failed', errors: parsed.errors };
      res.status(400).json(body);
      return;
    }

    const updated = await superAdminInstituteService.updateInstituteStatus(
      id,
      parsed.data.status,
      actor,
      { ipAddress: extractClientIp(req) }
    );

    const body: ApiSuccess<InstituteRecord> = {
      success: true,
      message:
        updated.status === 'inactive'
          ? 'Institute deactivated successfully.'
          : 'Institute activated successfully.',
      data: updated,
    };
    res.status(200).json(body);
  } catch (err) {
    next(err);
  }
}

export async function replaceInstituteDeanController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = requireAuthenticatedSuperAdmin(req);
    const id = extractInstituteId(req);

    const parsed = parseSuperAdminSchema(replaceInstituteDeanSchema, req.body);
    if (!parsed.success) {
      const body: ApiError = { success: false, message: 'Validation failed', errors: parsed.errors };
      res.status(400).json(body);
      return;
    }

    const updated = await superAdminInstituteService.replaceInstituteDean(id, parsed.data, actor, {
      ipAddress: extractClientIp(req),
    });

    const body: ApiSuccess<InstituteRecord> = {
      success: true,
      message: 'Institute Dean replaced successfully.',
      data: updated,
    };
    res.status(200).json(body);
  } catch (err) {
    next(err);
  }
}

export async function updateInstituteDeanStatusController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = requireAuthenticatedSuperAdmin(req);
    const id = extractInstituteId(req);

    const parsed = parseSuperAdminSchema(updateInstituteDeanStatusSchema, req.body);
    if (!parsed.success) {
      const body: ApiError = { success: false, message: 'Validation failed', errors: parsed.errors };
      res.status(400).json(body);
      return;
    }

    const updated = await superAdminInstituteService.updateInstituteDeanStatus(
      id,
      parsed.data.status,
      actor,
      { ipAddress: extractClientIp(req) }
    );

    const body: ApiSuccess<InstituteRecord> = {
      success: true,
      message:
        parsed.data.status === 'inactive'
          ? 'Institute Dean deactivated successfully.'
          : 'Institute Dean activated successfully.',
      data: updated,
    };
    res.status(200).json(body);
  } catch (err) {
    next(err);
  }
}
