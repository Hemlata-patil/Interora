import { Router, Request, Response, NextFunction } from 'express';
import { InstituteStatus } from '@prisma/client';
import prisma, { withDbRetry } from '../services/prisma.service';
import type { ApiSuccess } from '../types';

// ─────────────────────────────────────────────────────────────────────────────
// Public Active-Institute Discovery Routes — mounted at /api/institutes
//
// Exposes ONLY non-sensitive public fields for active institutes so prospective
// students can select their institute during self-registration.
// Never exposes domain, contact emails/phones, creator IDs, or inactive rows.
// ─────────────────────────────────────────────────────────────────────────────

const institutePublicRouter = Router();

export interface PublicInstituteSummary {
  id: string;
  code: string;
  name: string;
  city: string | null;
  state: string | null;
}

institutePublicRouter.get(
  '/public',
  async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const institutes: PublicInstituteSummary[] = await withDbRetry(() =>
        prisma.institute.findMany({
          where: { status: InstituteStatus.active },
          orderBy: [{ name: 'asc' }, { code: 'asc' }],
          select: {
            id: true,
            code: true,
            name: true,
            city: true,
            state: true,
          },
        })
      );

      const body: ApiSuccess<PublicInstituteSummary[]> = {
        success: true,
        data: institutes,
      };
      res.status(200).json(body);
    } catch (err) {
      next(err);
    }
  }
);

export default institutePublicRouter;
