-- CreateEnum
CREATE TYPE "InstituteStatus" AS ENUM ('active', 'inactive');

-- CreateTable
CREATE TABLE "institutes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" VARCHAR(30) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "domain" VARCHAR(150),
    "city" VARCHAR(100),
    "state" VARCHAR(100),
    "contact_email" VARCHAR(255),
    "contact_phone" VARCHAR(30),
    "status" "InstituteStatus" NOT NULL DEFAULT 'active',
    "deactivated_at" TIMESTAMP(3),
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "institutes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "institutes_code_key" ON "institutes"("code");

-- CreateIndex
CREATE UNIQUE INDEX "institutes_domain_key" ON "institutes"("domain");

-- CreateIndex
CREATE INDEX "idx_institutes_status" ON "institutes"("status");

-- CreateIndex
CREATE INDEX "idx_institutes_created_by" ON "institutes"("created_by_id");

-- AddForeignKey
ALTER TABLE "institutes" ADD CONSTRAINT "institutes_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
