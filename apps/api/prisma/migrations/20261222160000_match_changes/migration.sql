-- Match states and changes (I1, I4; decision 0015).
-- CreateEnum
CREATE TYPE "match_state" AS ENUM ('SCHEDULED', 'POSTPONED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "match_change_kind" AS ENUM ('RESCHEDULE', 'POSTPONE', 'CANCEL', 'REINSTATE');

-- AlterTable
ALTER TABLE "fixtures" ADD COLUMN     "state" "match_state" NOT NULL DEFAULT 'SCHEDULED';

-- CreateTable
CREATE TABLE "match_changes" (
    "id" UUID NOT NULL,
    "fixture_id" UUID NOT NULL,
    "kind" "match_change_kind" NOT NULL,
    "before_starts_at" TIMESTAMPTZ(3),
    "before_pitch_name" TEXT,
    "after_starts_at" TIMESTAMPTZ(3),
    "after_pitch_name" TEXT,
    "changed_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "match_changes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "match_changes_fixture_id_created_at_idx" ON "match_changes"("fixture_id", "created_at");

-- AddForeignKey
ALTER TABLE "match_changes" ADD CONSTRAINT "match_changes_fixture_id_fkey" FOREIGN KEY ("fixture_id") REFERENCES "fixtures"("id") ON DELETE CASCADE ON UPDATE CASCADE;

