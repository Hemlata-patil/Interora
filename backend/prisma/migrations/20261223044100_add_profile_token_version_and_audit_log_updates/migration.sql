-- Add token_version to profiles for session revocation & backward-compatible JWT rollout
ALTER TABLE "profiles"
ADD COLUMN "token_version" INTEGER NOT NULL DEFAULT 0;

-- Allow nullable entity_id for auth/system audit records, add actor_role, and add query indexes
ALTER TABLE "audit_logs"
ADD COLUMN "actor_role" VARCHAR(30),
ALTER COLUMN "entity_id" DROP NOT NULL;

CREATE INDEX "idx_audit_logs_created_at" ON "audit_logs"("created_at" DESC);
CREATE INDEX "idx_audit_logs_actor_id" ON "audit_logs"("actor_id");
CREATE INDEX "idx_audit_logs_entity" ON "audit_logs"("entity_type", "entity_id");
