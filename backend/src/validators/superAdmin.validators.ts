import { z } from 'zod';
import { strongPasswordSchema } from './auth.validators';

export const superAdminLoginSchema = z.object({
  email: z
    .string({ required_error: 'Email is required' })
    .email('A valid email address is required')
    .toLowerCase()
    .trim(),
  password: z
    .string({ required_error: 'Password is required' })
    .min(1, 'Password is required'),
});

export type SuperAdminLoginInput = z.infer<typeof superAdminLoginSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Stage 3A: Institute Management Validators
// ─────────────────────────────────────────────────────────────────────────────

const INSTITUTE_CODE_REGEX = /^[A-Z0-9][A-Z0-9_-]*$/;
const DOMAIN_REGEX =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const PHONE_REGEX = /^[+\d\s().-]{7,30}$/;

function blankToNullPreprocess(val: unknown): unknown {
  if (val === undefined) return undefined;
  if (val === null) return null;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    return trimmed.length === 0 ? null : trimmed;
  }
  return val;
}

const instituteCodeSchema = z
  .string({ required_error: 'Institute code is required.' })
  .trim()
  .transform((v) => v.toUpperCase())
  .refine((v) => v.length >= 2 && v.length <= 30, {
    message: 'Institute code must be between 2 and 30 characters.',
  })
  .refine((v) => INSTITUTE_CODE_REGEX.test(v), {
    message:
      'Institute code must start with a letter or digit and contain only letters, digits, hyphens, or underscores.',
  });

const instituteNameSchema = z
  .string({ required_error: 'Institute name is required.' })
  .trim()
  .min(2, 'Institute name must be at least 2 characters.')
  .max(200, 'Institute name cannot exceed 200 characters.');

const optionalDomainSchema = z.preprocess(
  blankToNullPreprocess,
  z
    .string()
    .max(150, 'Domain cannot exceed 150 characters.')
    .transform((v) => v.toLowerCase())
    .refine((v) => DOMAIN_REGEX.test(v), {
      message: 'Domain must be a valid hostname (e.g. campus.interora.edu).',
    })
    .nullable()
    .optional()
);

const optionalLocationField = (label: string) =>
  z.preprocess(
    blankToNullPreprocess,
    z
      .string()
      .max(100, `${label} cannot exceed 100 characters.`)
      .nullable()
      .optional()
  );

const optionalContactEmailSchema = z.preprocess(
  blankToNullPreprocess,
  z
    .string()
    .max(255, 'Contact email cannot exceed 255 characters.')
    .email('A valid contact email address is required.')
    .transform((v) => v.toLowerCase())
    .nullable()
    .optional()
);

const optionalContactPhoneSchema = z.preprocess(
  blankToNullPreprocess,
  z
    .string()
    .max(30, 'Contact phone cannot exceed 30 characters.')
    .refine((v) => PHONE_REGEX.test(v), {
      message: 'Contact phone must be 7–30 characters using digits, spaces, +, -, or parentheses.',
    })
    .nullable()
    .optional()
);

export const listInstitutesQuerySchema = z.object({
  search: z
    .string()
    .trim()
    .max(100, 'Search query cannot exceed 100 characters.')
    .optional(),
  status: z
    .enum(['all', 'active', 'inactive'], {
      errorMap: () => ({ message: "Status filter must be 'all', 'active', or 'inactive'." }),
    })
    .optional()
    .default('all'),
  page: z.coerce
    .number()
    .int('Page must be an integer.')
    .min(1, 'Page must be at least 1.')
    .default(1),
  limit: z.coerce
    .number()
    .int('Limit must be an integer.')
    .min(1, 'Limit must be at least 1.')
    .max(100, 'Limit cannot exceed 100.')
    .default(10),
});

export type ListInstitutesQueryInput = z.infer<typeof listInstitutesQuerySchema>;

export const deanAccountInputSchema = z
  .object({
    fullName: z
      .string({ required_error: 'Dean full name is required.' })
      .trim()
      .min(2, 'Dean full name must be at least 2 characters.')
      .max(150, 'Dean full name cannot exceed 150 characters.'),
    email: z
      .string({ required_error: 'Dean email is required.' })
      .trim()
      .toLowerCase()
      .email('A valid Dean email address is required.')
      .max(255, 'Dean email cannot exceed 255 characters.'),
    password: strongPasswordSchema,
    phone: optionalContactPhoneSchema,
  })
  .strict();

export type DeanAccountInput = z.infer<typeof deanAccountInputSchema>;

export const createInstituteSchema = z
  .object({
    code: instituteCodeSchema,
    name: instituteNameSchema,
    domain: optionalDomainSchema,
    city: optionalLocationField('City'),
    state: optionalLocationField('State'),
    contactEmail: optionalContactEmailSchema,
    contactPhone: optionalContactPhoneSchema,
    dean: deanAccountInputSchema,
  })
  .strict();

export type CreateInstituteInput = z.infer<typeof createInstituteSchema>;

export const replaceInstituteDeanSchema = deanAccountInputSchema;
export type ReplaceInstituteDeanInput = z.infer<typeof replaceInstituteDeanSchema>;

export const updateInstituteDeanStatusSchema = z
  .object({
    status: z.enum(['active', 'inactive'], {
      errorMap: () => ({ message: "Status must be 'active' or 'inactive'." }),
    }),
  })
  .strict();
export type UpdateInstituteDeanStatusInput = z.infer<typeof updateInstituteDeanStatusSchema>;

export const updateInstituteSchema = z
  .object({
    code: instituteCodeSchema.optional(),
    name: instituteNameSchema.optional(),
    domain: optionalDomainSchema,
    city: optionalLocationField('City'),
    state: optionalLocationField('State'),
    contactEmail: optionalContactEmailSchema,
    contactPhone: optionalContactPhoneSchema,
  })
  .strict()
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: 'At least one institute field must be provided for update.',
  });

export type UpdateInstituteInput = z.infer<typeof updateInstituteSchema>;

export const updateInstituteStatusSchema = z
  .object({
    status: z.enum(['active', 'inactive'], {
      errorMap: () => ({ message: "Status must be 'active' or 'inactive'." }),
    }),
  })
  .strict();

export type UpdateInstituteStatusInput = z.infer<typeof updateInstituteStatusSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Stage 4A: TPO Management Validators
// ─────────────────────────────────────────────────────────────────────────────

const optionalDesignationSchema = z.preprocess(
  blankToNullPreprocess,
  z
    .string()
    .max(100, 'Designation cannot exceed 100 characters.')
    .nullable()
    .optional()
);

const tpoPasswordSchema = z
  .string({ required_error: 'Initial password is required.' })
  .refine((v) => v.trim().length > 0, {
    message: 'Initial password cannot be blank or whitespace-only.',
  })
  .refine((v) => v === v.trim(), {
    message: 'Initial password must not contain leading or trailing whitespace.',
  })
  .refine((v) => v.length >= 12, {
    message: 'Initial password must be at least 12 characters.',
  })
  .refine((v) => Buffer.byteLength(v, 'utf8') <= 72, {
    message: 'Initial password cannot exceed 72 UTF-8 bytes.',
  })
  .refine((v) => /[A-Z]/.test(v) && /[a-z]/.test(v), {
    message: 'Initial password must contain both uppercase and lowercase letters.',
  })
  .refine((v) => /[0-9]/.test(v), {
    message: 'Initial password must contain at least one number.',
  })
  .refine((v) => /[^A-Za-z0-9\s]/.test(v), {
    message: 'Initial password must contain at least one special character.',
  });

export const listTposQuerySchema = z.object({
  search: z
    .string()
    .trim()
    .max(100, 'Search query cannot exceed 100 characters.')
    .optional(),
  instituteId: z
    .union([
      z.literal('all'),
      z.string().uuid('instituteId filter must be a valid UUID or "all".'),
    ])
    .optional()
    .default('all'),
  status: z
    .enum(['all', 'active', 'inactive', 'suspended'], {
      errorMap: () => ({
        message: "Status filter must be 'all', 'active', 'inactive', or 'suspended'.",
      }),
    })
    .optional()
    .default('all'),
  page: z.coerce
    .number()
    .int('Page must be an integer.')
    .min(1, 'Page must be at least 1.')
    .default(1),
  limit: z.coerce
    .number()
    .int('Limit must be an integer.')
    .min(1, 'Limit must be at least 1.')
    .max(100, 'Limit cannot exceed 100.')
    .default(10),
});

export type ListTposQueryInput = z.infer<typeof listTposQuerySchema>;

export const createTpoSchema = z
  .object({
    fullName: z
      .string({ required_error: 'Full name is required.' })
      .trim()
      .min(2, 'Full name must be at least 2 characters.')
      .max(150, 'Full name cannot exceed 150 characters.'),
    email: z
      .string({ required_error: 'Official email is required.' })
      .trim()
      .max(255, 'Email cannot exceed 255 characters.')
      .email('A valid email address is required.')
      .transform((v) => v.toLowerCase()),
    instituteId: z
      .string({ required_error: 'Assigned institute is required.' })
      .uuid('Assigned institute must be a valid UUID.'),
    initialPassword: tpoPasswordSchema,
    phone: optionalContactPhoneSchema,
    designation: optionalDesignationSchema,
  })
  .strict();

export type CreateTpoInput = z.infer<typeof createTpoSchema>;

export const updateTpoSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, 'Full name must be at least 2 characters.')
      .max(150, 'Full name cannot exceed 150 characters.')
      .optional(),
    email: z
      .string()
      .trim()
      .max(255, 'Email cannot exceed 255 characters.')
      .email('A valid email address is required.')
      .transform((v) => v.toLowerCase())
      .optional(),
    instituteId: z.string().uuid('Assigned institute must be a valid UUID.').optional(),
    phone: optionalContactPhoneSchema,
    designation: optionalDesignationSchema,
  })
  .strict()
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: 'At least one TPO field must be provided for update.',
  });

export type UpdateTpoInput = z.infer<typeof updateTpoSchema>;

export const updateTpoStatusSchema = z
  .object({
    status: z.enum(['active', 'inactive'], {
      errorMap: () => ({ message: "Status must be 'active' or 'inactive'." }),
    }),
  })
  .strict();

export type UpdateTpoStatusInput = z.infer<typeof updateTpoStatusSchema>;

export function parseSuperAdminSchema<Output>(
  schema: z.ZodType<Output, z.ZodTypeDef, unknown>,
  input: unknown
): { success: true; data: Output } | { success: false; errors: Record<string, string[]> } {
  const result = schema.safeParse(input);
  if (result.success) {
    return { success: true, data: result.data };
  }
  const errors: Record<string, string[]> = {};
  for (const issue of result.error.issues) {
    const field = issue.path.join('.') || '_';
    if (!errors[field]) errors[field] = [];
    errors[field].push(issue.message);
  }
  return { success: false, errors };
}
