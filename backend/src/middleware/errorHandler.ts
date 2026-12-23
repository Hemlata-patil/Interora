import { Request, Response, NextFunction } from 'express';
import type { ApiError } from '../types';
import { isDatabaseConnectionError } from '../services/prisma.service';

// ─────────────────────────────────────────────────────────────────────────────
// Centralised error-handling middleware.
//
// Express identifies error-handling middleware by the 4-argument signature
// (err, req, res, next). It must be registered LAST in app.ts.
//
// Usage — throw from any route/controller:
//   throw new AppError(404, 'Resource not found');
//   or: next(new AppError(400, 'Validation failed'));
// ─────────────────────────────────────────────────────────────────────────────

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly isOperational: boolean;

  constructor(statusCode: number, message: string, isOperational = true) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = isOperational;
    Object.setPrototypeOf(this, new.target.prototype);
    Error.captureStackTrace(this, this.constructor);
  }
}

function looksTechnicalError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('prisma') ||
    lower.includes('ep-') ||
    lower.includes('.neon.tech') ||
    lower.includes('postgresql://') ||
    lower.includes('postgres://') ||
    lower.includes('econn') ||
    lower.includes('enotfound') ||
    lower.includes('etimedout') ||
    lower.includes('typeerror') ||
    lower.includes('referenceerror') ||
    lower.includes('syntaxerror') ||
    lower.includes('sql') ||
    lower.includes('invalid `') ||
    lower.includes('invocation:') ||
    message.includes('\n    at ') ||
    message.length > 260
  );
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(
  err: Error,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  // Safe handling of infrastructure / database connectivity failures
  if (isDatabaseConnectionError(err)) {
    console.error(`[DATABASE UNAVAILABLE] ${req.method} ${req.path} →`, (err as any).message);
    const body: ApiError = {
      success: false,
      message: 'Our database is taking a quick coffee break. Please try again in a few moments!',
    };
    res.status(503).json(body);
    return;
  }

  const isAppError = err instanceof AppError;
  const statusCode = isAppError ? err.statusCode : 500;

  // Log unexpected server errors strictly on the server console
  if (!isAppError || statusCode >= 500) {
    console.error(`[ERROR] ${req.method} ${req.path} →`, err);
  }

  // Never expose stack traces, SQL/Prisma internals, or raw crashes to end users
  let message = err.message || 'Something went a little sideways on our end.';
  if (!isAppError || statusCode >= 500 || looksTechnicalError(message)) {
    message =
      statusCode === 503
        ? 'Our servers are catching their breath right now. Please try again in a moment!'
        : 'Whoops! Something tripped behind the scenes. Please try again in a moment!';
  }

  const body: ApiError = {
    success: false,
    message,
  };

  res.status(statusCode).json(body);
}
