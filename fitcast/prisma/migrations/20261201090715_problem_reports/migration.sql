-- CreateEnum
CREATE TYPE "ProblemKind" AS ENUM ('FITTING_3D', 'RECOMMENDATION', 'WARDROBE', 'OTHER');

-- CreateEnum
CREATE TYPE "ProblemStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'DISMISSED');

-- CreateTable
CREATE TABLE "problem_reports" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "kind" "ProblemKind" NOT NULL,
    "message" VARCHAR(1000) NOT NULL,
    "page" VARCHAR(200) NOT NULL,
    "item_ids" TEXT[],
    "context" JSONB,
    "status" "ProblemStatus" NOT NULL DEFAULT 'OPEN',
    "status_changed_at" TIMESTAMP(3),
    "status_changed_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "problem_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "problem_reports_status_created_at_idx" ON "problem_reports"("status", "created_at");

-- CreateIndex
CREATE INDEX "problem_reports_user_id_created_at_idx" ON "problem_reports"("user_id", "created_at");

-- AddForeignKey
ALTER TABLE "problem_reports" ADD CONSTRAINT "problem_reports_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "problem_reports" ADD CONSTRAINT "problem_reports_status_changed_by_id_fkey" FOREIGN KEY ("status_changed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
