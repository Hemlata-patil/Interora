-- Add nullable institute_id to profiles so multiple TPOs can belong to one institute
ALTER TABLE "profiles"
ADD COLUMN "institute_id" UUID;

-- Index for institute-scoped profile lookups
CREATE INDEX "idx_profiles_institute" ON "profiles"("institute_id");

-- Enforce restrictive delete on institute -> profiles
ALTER TABLE "profiles"
ADD CONSTRAINT "profiles_institute_id_fkey"
FOREIGN KEY ("institute_id") REFERENCES "institutes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Database-level guarantee: every TPO account must belong to an institute
ALTER TABLE "profiles"
ADD CONSTRAINT "chk_profiles_tpo_requires_institute"
CHECK ("role" <> 'tpo' OR "institute_id" IS NOT NULL);
