-- Standalone PostgreSQL enum migration for AppRole.
-- Reconciles 'hod' (present in schema.prisma without a prior migration) and adds 'tpo' and 'super_admin'
-- before any subsequent migration or statement references these enum values.

ALTER TYPE "AppRole" ADD VALUE IF NOT EXISTS 'hod';
ALTER TYPE "AppRole" ADD VALUE IF NOT EXISTS 'tpo';
ALTER TYPE "AppRole" ADD VALUE IF NOT EXISTS 'super_admin';
