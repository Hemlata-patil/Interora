import { Request, Response, NextFunction } from 'express';
import * as superAdminTpoService from '../services/superAdminTpo.service';
import {
  listTposQuerySchema,
  parseSuperAdminSchema,
} from '../validators/superAdmin.validators';
import { AppError } from '../middleware/errorHandler';
import type { ApiError, ApiSuccess, PaginatedResponse } from '../types';
import type { SafeTpoRecord } from '../services/superAdminTpo.service';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function extractTpoId(req: Request): string {
  const raw = req.params.id;
  const id = Array.isArray(raw) ? raw[0] : raw;
  if (!id || !UUID_REGEX.test(id)) {
    throw new AppError(400, 'Invalid TPO id format. Expected a valid UUID.');
  }
  return id;
}

function requireAuthenticatedSuperAdmin(req: Request) {
  if (!req.superAdmin || req.superAdmin.role !== 'super_admin') {
    throw new AppError(401, 'Super Admin authentication required.');
  }
  return req.superAdmin;
}

export async function listTposController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    requireAuthenticatedSuperAdmin(req);

    const parsed = parseSuperAdminSchema(listTposQuerySchema, req.query);
    if (!parsed.success) {
      const body: ApiError = {
        success: false,
        message: 'Validation failed',
        errors: parsed.errors,
      };
      res.status(400).json(body);
      return;
    }

    const result = await superAdminTpoService.listTpos(parsed.data);

    const body: PaginatedResponse<SafeTpoRecord> = {
      success: true,
      data: result.items,
      meta: result.meta,
    };
    res.status(200).json(body);
  } catch (err) {
    next(err);
  }
}

export async function getTpoByIdController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    requireAuthenticatedSuperAdmin(req);
    const id = extractTpoId(req);

    const tpo = await superAdminTpoService.getTpoById(id);

    const body: ApiSuccess<SafeTpoRecord> = {
      success: true,
      data: tpo,
    };
    res.status(200).json(body);
  } catch (err) {
    next(err);
  }
}

export async function createTpoController(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    requireAuthenticatedSuperAdmin(req);
    throw new AppError(
      403,
      'Super Admin cannot create TPO accounts directly. Institute Deans manage TPO accounts for their assigned institute.'
    );
  } catch (err) {
    next(err);
  }
}

export async function updateTpoController(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    requireAuthenticatedSuperAdmin(req);
    throw new AppError(
      403,
      'Super Admin cannot modify TPO accounts directly. Institute Deans manage TPO accounts for their assigned institute.'
    );
  } catch (err) {
    next(err);
  }
}

export async function updateTpoStatusController(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    requireAuthenticatedSuperAdmin(req);
    throw new AppError(
      403,
      'Super Admin cannot activate or deactivate TPO accounts directly. Institute Deans manage TPO accounts for their assigned institute.'
    );
  } catch (err) {
    next(err);
  }
}
