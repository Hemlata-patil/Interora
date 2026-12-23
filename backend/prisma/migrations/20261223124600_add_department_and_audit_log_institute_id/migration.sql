-- Stage 4B-1: Additive nullable institute_id on departments and audit_logs
-- Existing Department.code unique constraint is intentionally preserved until callers are refactored.

-- AlterTable: departments
ALTER TABLE "departments"
ADD COLUMN "institute_id" UUID;

-- AlterTable: audit_logs
ALTER TABLE "audit_logs"
ADD COLUMN "institute_id" UUID;

-- CreateIndex: departments
CREATE INDEX "idx_departments_institute" ON "departments"("institute_id");

-- CreateIndex: audit_logs
CREATE INDEX "idx_audit_logs_institute_created_at" ON "audit_logs"("institute_id", "created_at" DESC);

-- AddForeignKey: departments -> institutes (RESTRICT delete)
ALTER TABLE "departments"
ADD CONSTRAINT "departments_institute_id_fkey"
FOREIGN KEY ("institute_id") REFERENCES "institutes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey: audit_logs -> institutes (SET NULL delete)
ALTER TABLE "audit_logs"
ADD CONSTRAINT "audit_logs_institute_id_fkey"
FOREIGN KEY ("institute_id") REFERENCES "institutes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
