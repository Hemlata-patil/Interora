-- Stage 5 (Part 1): Add canonical 'dean' role to AppRole enum.
-- Separate migration so PostgreSQL commits the new enum label before constraints reference it.
ALTER TYPE "AppRole" ADD VALUE IF NOT EXISTS 'dean';
