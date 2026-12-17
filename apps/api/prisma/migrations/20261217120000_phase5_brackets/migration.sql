-- CreateEnum
CREATE TYPE "decider" AS ENUM ('NORMAL', 'EXTRA_TIME', 'PENALTIES');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "stage" ADD VALUE 'CUP';
ALTER TYPE "stage" ADD VALUE 'PLATE';

-- AlterTable
ALTER TABLE "fixtures" ADD COLUMN     "away_source" TEXT,
ADD COLUMN     "code" TEXT,
ADD COLUMN     "home_source" TEXT;

-- AlterTable
ALTER TABLE "results" ADD COLUMN     "away_penalties" INTEGER,
ADD COLUMN     "away_team_id" UUID,
ADD COLUMN     "decided_by" "decider",
ADD COLUMN     "home_penalties" INTEGER,
ADD COLUMN     "home_team_id" UUID;

-- AlterTable
ALTER TABLE "tournaments" ADD COLUMN     "cup_seeding" TEXT[] DEFAULT ARRAY['A1', 'B2', 'C1', 'D2', 'B1', 'A2', 'D1', 'C2']::TEXT[],
ADD COLUMN     "plate_seeding" TEXT[] DEFAULT ARRAY['A3', 'B4', 'C3', 'D4', 'B3', 'A4', 'D3', 'C4']::TEXT[];

-- CreateIndex
CREATE UNIQUE INDEX "fixtures_age_group_id_code_key" ON "fixtures"("age_group_id", "code");


-- Hand-written checks (decision 0008). "stage" <> 'POOL' rather than naming the new values,
-- which Postgres does not allow in the transaction that adds them.
ALTER TABLE "fixtures" ADD CONSTRAINT "fixtures_bracket_sides_check" CHECK (
  ("stage" = 'POOL' AND "code" IS NULL AND "home_source" IS NULL AND "away_source" IS NULL)
  OR ("stage" <> 'POOL' AND "code" IS NOT NULL AND "home_source" IS NOT NULL AND "away_source" IS NOT NULL
      AND "pool_id" IS NULL AND "home_team_id" IS NULL AND "away_team_id" IS NULL)
);
ALTER TABLE "results" ADD CONSTRAINT "results_penalties_check" CHECK (
  ("home_penalties" IS NULL) = ("away_penalties" IS NULL)
  AND (("decided_by" = 'PENALTIES') = ("home_penalties" IS NOT NULL))
  AND ("home_penalties" IS NULL OR (
    "home_penalties" BETWEEN 0 AND 99 AND "away_penalties" BETWEEN 0 AND 99
    AND "home_penalties" <> "away_penalties" AND "home_goals" = "away_goals"))
);
ALTER TABLE "results" ADD CONSTRAINT "results_decider_check" CHECK ("decided_by" IS NULL OR "outcome" = 'PLAYED');
ALTER TABLE "tournaments" ADD CONSTRAINT "tournaments_seeding_check" CHECK (
  "cup_seeding" IS NOT NULL AND cardinality("cup_seeding") = 8
  AND "plate_seeding" IS NOT NULL AND cardinality("plate_seeding") = 8
);
