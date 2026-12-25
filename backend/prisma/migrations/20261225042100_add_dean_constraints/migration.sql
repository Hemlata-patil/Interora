-- Stage 5 (Part 2): Database-level Dean invariants.
-- Does not promote legacy 'admin' accounts or modify existing TPO records.

-- 1. Every Dean account must belong to an institute
ALTER TABLE "profiles"
ADD CONSTRAINT "chk_profiles_dean_requires_institute"
CHECK ("role" <> 'dean' OR "institute_id" IS NOT NULL);

-- 2. At most ONE active Dean per institute (partial unique index)
CREATE UNIQUE INDEX "idx_profiles_one_active_dean_per_institute"
ON "profiles"("institute_id")
WHERE "role" = 'dean' AND "account_status" = 'active';
