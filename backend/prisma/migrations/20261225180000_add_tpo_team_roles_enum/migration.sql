-- Stage 7: Add TPO team member roles to AppRole enum.
-- Additive enum values only; does not modify existing Head TPO, Dean, or Legacy Admin records.
ALTER TYPE "AppRole" ADD VALUE IF NOT EXISTS 'tpo_coordinator';
ALTER TYPE "AppRole" ADD VALUE IF NOT EXISTS 'tpo_staff';
ALTER TYPE "AppRole" ADD VALUE IF NOT EXISTS 'tpo_viewer';
