import { Request, Response, NextFunction } from 'express';
import { getSuperAdminOverview } from '../services/superAdminOverview.service';
import { AppError } from '../middleware/errorHandler';
import type { ApiSuccess } from '../types';

export async function getSuperAdminOverviewController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.superAdmin || req.superAdmin.role !== 'super_admin') {
      throw new AppError(401, 'Super Admin authentication required.');
    }

    const overview = await getSuperAdminOverview();

    const body: ApiSuccess<typeof overview> = {
      success: true,
      data: overview,
    };
    res.status(200).json(body);
  } catch (err) {
    next(err);
  }
}
