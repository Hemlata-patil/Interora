-- Stage 4B-2D: Make departments strictly institute-scoped
-- Precondition: all existing departments must have a non-null institute_id (completed in Stage 4B-2C backfill).

-- DropIndex: remove global unique index on departments.code
DROP INDEX "departments_code_key";

-- AlterTable: enforce NOT NULL on departments.institute_id
ALTER TABLE "departments"
ALTER COLUMN "institute_id" SET NOT NULL;

-- CreateIndex: add composite unique index scoped per institute
CREATE UNIQUE INDEX "departments_institute_id_code_key"
ON "departments"("institute_id", "code");
