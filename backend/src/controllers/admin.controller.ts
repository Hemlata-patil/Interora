import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import * as adminService from '../services/admin.service';
import { AppError } from '../middleware/errorHandler';
import { requireActiveInstituteId } from '../middleware/auth.middleware';
import { strongPasswordSchema } from '../validators/auth.validators';
import type { ApiSuccess } from '../types';

function parseOrThrow400<T>(schema: z.ZodType<T>, raw: unknown): T {
  const result = schema.safeParse(raw);
  if (result.success) return result.data;
  const firstMsg = result.error.issues[0]?.message || 'Validation failed.';
  throw new AppError(400, firstMsg);
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function extractIdParam(req: Request, paramName = 'id'): string {
  const raw = req.params[paramName];
  const id = Array.isArray(raw) ? raw[0] : raw;
  if (!id || !UUID_REGEX.test(id)) {
    throw new AppError(400, `Invalid ${paramName} format. Expected a valid UUID.`);
  }
  return id;
}

// ── Validation Schemas ────────────────────────────────────────────────────────

const createCompanySchema = z.object({
  companyName: z
    .string({ required_error: 'Company name is required' })
    .trim()
    .min(1, 'Company name cannot be empty')
    .max(200, 'Company name cannot exceed 200 characters'),
  industryDomain: z.string().trim().max(100).optional(),
  contactPerson: z
    .string({ required_error: 'Contact person is required' })
    .trim()
    .min(1, 'Contact person cannot be empty')
    .max(150),
  email: z
    .string({ required_error: 'Official email is required' })
    .email('A valid email address is required')
    .trim()
    .toLowerCase(),
  phone: z.string().trim().max(30).optional(),
  website: z.string().trim().max(255).optional(),
  status: z.enum(['Approved', 'Pending']).optional().default('Approved'),
  tempPassword: z.string().min(6).optional(),
});

const rejectCompanySchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

const createFacultySchema = z.object({
  name: z
    .string({ required_error: 'Name is required' })
    .trim()
    .min(1, 'Name cannot be empty')
    .max(150),
  email: z
    .string({ required_error: 'Email is required' })
    .email('A valid email address is required')
    .trim()
    .toLowerCase(),
  facultyId: z
    .string({ required_error: 'Faculty ID is required' })
    .trim()
    .min(1, 'Faculty ID cannot be empty')
    .max(50),
  departmentId: z
    .string({ required_error: 'Department ID is required' })
    .uuid('Department ID must be a valid UUID.'),
  designation: z.string().trim().max(100).optional(),
  phone: z.string().trim().max(30).optional(),
  password: strongPasswordSchema,
  batch: z.string().trim().max(20).optional(),
}).strict();

const updateFacultySchema = z.object({
  name: z.string().trim().min(1).max(150).optional(),
  departmentId: z.string().uuid('Department ID must be a valid UUID.').optional(),
  designation: z.string().trim().max(100).optional(),
  phone: z.string().trim().max(30).optional(),
  status: z.enum(['Active', 'Inactive']).optional(),
}).strict();

const createHODSchema = z.object({
  name: z
    .string({ required_error: 'Name is required' })
    .trim()
    .min(1, 'Name cannot be empty')
    .max(150),
  email: z
    .string({ required_error: 'Email is required' })
    .email('A valid email address is required')
    .trim()
    .toLowerCase(),
  departmentId: z
    .string({ required_error: 'Department ID is required' })
    .uuid('Department ID must be a valid UUID.'),
  password: strongPasswordSchema,
}).strict();

// ── Controllers ───────────────────────────────────────────────────────────────

/** GET /api/admin/metrics */
export async function getAdminMetricsController(
  req: Request,
  res: Response<ApiSuccess>,
  next: NextFunction
): Promise<void> {
  try {
    const callerInstituteId = await requireActiveInstituteId(req.user);
    const domain = req.query.domain as string | undefined;
    const dataYear = req.query.dataYear as string | undefined;
    const academicYear = req.query.academicYear as string | undefined;

    const data = await adminService.getAdminMetrics(
      callerInstituteId,
      domain,
      dataYear,
      academicYear
    );
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

/** GET /api/admin/metrics/filters */
export async function getAdminFilterOptionsController(
  req: Request,
  res: Response<ApiSuccess>,
  next: NextFunction
): Promise<void> {
  try {
    const callerInstituteId = await requireActiveInstituteId(req.user);
    const data = await adminService.getAdminFilterOptions(callerInstituteId);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

/** GET /api/admin/metrics/export */
export async function exportAdminMetricsExcelController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const callerInstituteId = await requireActiveInstituteId(req.user);
    const domain = req.query.domain as string | undefined;
    const dataYear = req.query.dataYear as string | undefined;
    const academicYear = req.query.academicYear as string | undefined;

    const buffer = await adminService.generateAdminMetricsExcel(
      callerInstituteId,
      domain,
      dataYear,
      academicYear
    );

    res.setHeader('Content-Disposition', 'attachment; filename="system_analytics.xlsx"');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}

/** GET /api/admin/companies */
export async function listCompaniesController(
  _req: Request,
  res: Response<ApiSuccess>,
  next: NextFunction
): Promise<void> {
  try {
    const data = await adminService.listCompanies();
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

/** POST /api/admin/companies */
export async function createCompanyController(
  req: Request,
  res: Response<ApiSuccess>,
  next: NextFunction
): Promise<void> {
  try {
    const input = createCompanySchema.parse(req.body);
    const data = await adminService.createCompany(input);
    res.status(201).json({
      success: true,
      message: `Company "${data.companyName}" successfully registered.`,
      data,
    });
  } catch (err) {
    next(err);
  }
}

/** PATCH /api/admin/companies/:id/approval */
export async function approveCompanyController(
  req: Request,
  res: Response<ApiSuccess>,
  next: NextFunction
): Promise<void> {
  try {
    const companyId = extractIdParam(req);
    const data = await adminService.approveCompany(companyId);
    res.status(200).json({
      success: true,
      message: 'Company registration approved successfully.',
      data,
    });
  } catch (err) {
    next(err);
  }
}

/** PATCH /api/admin/companies/:id/rejection */
export async function rejectCompanyController(
  req: Request,
  res: Response<ApiSuccess>,
  next: NextFunction
): Promise<void> {
  try {
    const companyId = extractIdParam(req);
    const parsed = rejectCompanySchema.parse(req.body);
    const data = await adminService.rejectCompany(companyId, parsed.reason);
    res.status(200).json({
      success: true,
      message: 'Company registration rejected.',
      data,
    });
  } catch (err) {
    next(err);
  }
}

/** POST /api/admin/companies/:id/invite */
export async function sendCompanyInvitationController(
  req: Request,
  res: Response<ApiSuccess>,
  next: NextFunction
): Promise<void> {
  try {
    const companyId = extractIdParam(req);
    const { companyName, officialEmail } = req.body || {};
    const data = await adminService.sendCompanyInvitation(companyId, companyName, officialEmail);
    res.status(200).json({
      success: true,
      message: data.message,
      data,
    });
  } catch (err) {
    next(err);
  }
}

/** GET /api/admin/faculty */
export async function listFacultyController(
  req: Request,
  res: Response<ApiSuccess>,
  next: NextFunction
): Promise<void> {
  try {
    const callerInstituteId = await requireActiveInstituteId(req.user);
    const data = await adminService.listFacultyMentors(callerInstituteId);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

/** POST /api/admin/faculty */
export async function createFacultyController(
  req: Request,
  res: Response<ApiSuccess>,
  next: NextFunction
): Promise<void> {
  try {
    const callerInstituteId = await requireActiveInstituteId(req.user);
    const input = parseOrThrow400(createFacultySchema, req.body);
    const data = await adminService.createFacultyMentor(input, callerInstituteId);
    res.status(201).json({
      success: true,
      message: `Faculty mentor "${data.name}" successfully registered.`,
      data,
    });
  } catch (err) {
    next(err);
  }
}

/** PATCH /api/admin/faculty/:id */
export async function updateFacultyController(
  req: Request,
  res: Response<ApiSuccess>,
  next: NextFunction
): Promise<void> {
  try {
    const callerInstituteId = await requireActiveInstituteId(req.user);
    const id = extractIdParam(req);
    const input = parseOrThrow400(updateFacultySchema, req.body);
    const data = await adminService.updateFacultyMentor(id, input, callerInstituteId);
    res.status(200).json({
      success: true,
      message: 'Faculty mentor updated successfully.',
      data,
    });
  } catch (err) {
    next(err);
  }
}

/** DELETE /api/admin/faculty/:id */
export async function deleteFacultyController(
  req: Request,
  res: Response<ApiSuccess>,
  next: NextFunction
): Promise<void> {
  try {
    const callerInstituteId = await requireActiveInstituteId(req.user);
    const id = extractIdParam(req);
    await adminService.deleteFacultyMentor(id, callerInstituteId);
    res.status(200).json({
      success: true,
      message: 'Faculty mentor deleted successfully.',
    });
  } catch (err) {
    next(err);
  }
}

/** GET /api/admin/applications */
export async function listAdminApplicationsController(
  req: Request,
  res: Response<ApiSuccess>,
  next: NextFunction
): Promise<void> {
  try {
    const callerInstituteId = await requireActiveInstituteId(req.user);
    const data = await adminService.listAdminApplications(callerInstituteId);
    res.status(200).json({
      success: true,
      data,
    });
  } catch (err) {
    next(err);
  }
}

/** GET /api/admin/users */
export async function listAdminUsersController(
  req: Request,
  res: Response<ApiSuccess>,
  next: NextFunction
): Promise<void> {
  try {
    const callerInstituteId = await requireActiveInstituteId(req.user);
    const data = await adminService.listAdminUsers(callerInstituteId);
    res.status(200).json({
      success: true,
      data,
    });
  } catch (err) {
    next(err);
  }
}

/** POST /api/admin/hod */
export async function createHODController(
  req: Request,
  res: Response<ApiSuccess>,
  next: NextFunction
): Promise<void> {
  try {
    const callerInstituteId = await requireActiveInstituteId(req.user);
    const input = parseOrThrow400(createHODSchema, req.body);
    const data = await adminService.createHODAccount(input, callerInstituteId);
    res.status(201).json({
      success: true,
      message: 'HOD account created successfully',
      data,
    });
  } catch (err) {
    next(err);
  }
}

const updateHODSchema = z.object({
  name: z.string().trim().min(1).max(150).optional(),
  email: z.string().email().trim().toLowerCase().optional(),
  departmentId: z.string().uuid('Department ID must be a valid UUID.').optional(),
  status: z.enum(['active', 'inactive']).optional(),
}).strict();

/** PATCH /api/admin/hod/:id */
export async function updateHODController(
  req: Request,
  res: Response<ApiSuccess>,
  next: NextFunction
): Promise<void> {
  try {
    const callerInstituteId = await requireActiveInstituteId(req.user);
    const id = extractIdParam(req);
    const input = parseOrThrow400(updateHODSchema, req.body);
    const data = await adminService.updateHODAccount(id, input, callerInstituteId);
    res.status(200).json({
      success: true,
      message: 'HOD updated successfully.',
      data,
    });
  } catch (err) {
    next(err);
  }
}

