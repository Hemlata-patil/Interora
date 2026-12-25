import express, { Application } from 'express';
import path from 'path';
import fs from 'fs';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { env } from './config/env';
import { authenticate } from './middleware/auth.middleware';
import { assertAdminSameInstituteByStudent } from './utils/instituteScope';
import prisma from './services/prisma.service';
import { requestLogger } from './middleware/requestLogger';
import { notFound } from './middleware/notFound';
import { errorHandler } from './middleware/errorHandler';
import apiRouter from './routes';
import rootRouter from './routes/root.routes';

// ─────────────────────────────────────────────────────────────────────────────
// Express application factory.
//
// Middleware order matters:
//  1. Security (helmet)
//  2. CORS  ← must be before route handlers
//  3. Body parsers
//  4. Cookie parser
//  5. Request logger
//  6. Routes
//  7. 404 handler
//  8. Error handler  ← must be last
// ─────────────────────────────────────────────────────────────────────────────

export function createApp(): Application {
  const app = express();

  // ── 1. Security headers ────────────────────────────────────────────────────
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

  // ── 2. CORS ────────────────────────────────────────────────────────────────
  // Allow the Vite frontend to send cookies (credentials: true).
  // The origin must be explicit (not '*') when credentials are enabled.
  app.use(
    cors({
      origin: env.FRONTEND_URL,
      credentials: true,                // Required for HTTP-only cookies
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })
  );

  // ── 3. Body parsers ────────────────────────────────────────────────────────
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  // ── 4. Cookie parser ───────────────────────────────────────────────────────
  // Parses Cookie header into req.cookies.
  // Future auth middleware will read env.COOKIE_NAME from req.cookies.
  app.use(cookieParser());

  // ── 5. Request logger ─────────────────────────────────────────────────────
  app.use(requestLogger);

  // ── 6. Routes & Static Files ──────────────────────────────────────────────
  // Secure uploaded resumes and attendance photos (require auth + ownership/institute check).
  // Avatars remain served statically with safe filename checks.
  app.use('/uploads/avatars', express.static(path.join(process.cwd(), 'uploads', 'avatars')));
  app.get('/uploads/:subdir(resumes|attendance)/:filename', authenticate, async (req, res, next) => {
    try {
      const subdir = req.params.subdir;
      const filename = path.basename(String(req.params.filename || ''));
      if (!filename || filename.includes('..') || filename !== req.params.filename) {
        return res.status(400).json({ success: false, message: 'Invalid file path.' });
      }
      const user = req.user;
      if (!user) {
        return res.status(401).json({ success: false, message: 'Authentication required.' });
      }
      const match = filename.match(/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})_/i);
      if (!match) {
        return res.status(403).json({ success: false, message: 'Access denied.' });
      }
      const ownerId = match[1];
      let allowed = ownerId === user.id;
      if (!allowed && user.role === 'admin') {
        await assertAdminSameInstituteByStudent(user, ownerId, 'Access denied. File belongs to a different institute.');
        allowed = true;
      } else if (!allowed && user.role === 'faculty') {
        const mapping = await prisma.facultyStudentAssignment.findUnique({
          where: { facultyId_studentId: { facultyId: user.id, studentId: ownerId } },
          select: { studentId: true },
        });
        allowed = Boolean(mapping);
      } else if (!allowed && (user.role === 'company' || user.role === 'mentor')) {
        const assign = await prisma.internshipAssignment.findFirst({
          where:
            user.role === 'company'
              ? { companyId: user.id, studentId: ownerId }
              : { industryMentorId: user.id, studentId: ownerId },
          select: { id: true },
        });
        allowed = Boolean(assign);
      }
      if (!allowed) {
        return res.status(403).json({ success: false, message: 'Access denied.' });
      }
      const filePath = path.join(process.cwd(), 'uploads', String(subdir), filename);
      if (!fs.existsSync(filePath)) {
        return res.status(404).json({ success: false, message: 'File not found.' });
      }
      return res.sendFile(filePath);
    } catch (err) {
      return next(err);
    }
  });
  app.use('/', rootRouter);       // GET /
  app.use('/api', apiRouter);     // GET /api/health, future /api/* routes

  // ── 7. 404 handler ────────────────────────────────────────────────────────
  app.use(notFound);

  // ── 8. Centralised error handler ──────────────────────────────────────────
  app.use(errorHandler);

  return app;
}

// ─────────────────────────────────────────────────────────────────────────────
// Cookie helpers — re-exported from utils/cookie.ts.
// Auth controllers should import directly from './utils/cookie'.
// ─────────────────────────────────────────────────────────────────────────────
export { buildCookieOptions, parseExpiryToMs } from './utils/cookie';
