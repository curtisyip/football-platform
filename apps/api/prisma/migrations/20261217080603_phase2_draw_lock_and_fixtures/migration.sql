-- CreateEnum
CREATE TYPE "stage" AS ENUM ('POOL');

-- AlterTable
ALTER TABLE "age_groups" ADD COLUMN     "draw_locked_at" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "fixtures" (
    "id" UUID NOT NULL,
    "age_group_id" UUID NOT NULL,
    "stage" "stage" NOT NULL,
    "pool_id" UUID,
    "round" INTEGER NOT NULL,
    "sequence" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "home_team_id" UUID,
    "away_team_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fixtures_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "fixtures_pool_id_idx" ON "fixtures"("pool_id");

-- CreateIndex
CREATE INDEX "fixtures_home_team_id_idx" ON "fixtures"("home_team_id");

-- CreateIndex
CREATE INDEX "fixtures_away_team_id_idx" ON "fixtures"("away_team_id");

-- CreateIndex
CREATE UNIQUE INDEX "fixtures_age_group_id_sequence_key" ON "fixtures"("age_group_id", "sequence");

-- AddForeignKey
ALTER TABLE "fixtures" ADD CONSTRAINT "fixtures_age_group_id_fkey" FOREIGN KEY ("age_group_id") REFERENCES "age_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fixtures" ADD CONSTRAINT "fixtures_age_group_id_pool_id_fkey" FOREIGN KEY ("age_group_id", "pool_id") REFERENCES "pools"("age_group_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fixtures" ADD CONSTRAINT "fixtures_age_group_id_home_team_id_fkey" FOREIGN KEY ("age_group_id", "home_team_id") REFERENCES "team_entries"("age_group_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fixtures" ADD CONSTRAINT "fixtures_age_group_id_away_team_id_fkey" FOREIGN KEY ("age_group_id", "away_team_id") REFERENCES "team_entries"("age_group_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- Checks Prisma cannot express (added by hand; decision 0005 §6).
ALTER TABLE "fixtures" ADD CONSTRAINT "fixtures_not_self_check" CHECK ("home_team_id" IS NULL OR "away_team_id" IS NULL OR "home_team_id" <> "away_team_id");
ALTER TABLE "fixtures" ADD CONSTRAINT "fixtures_pool_sides_check" CHECK ("stage" <> 'POOL' OR ("pool_id" IS NOT NULL AND "home_team_id" IS NOT NULL AND "away_team_id" IS NOT NULL));
ALTER TABLE "fixtures" ADD CONSTRAINT "fixtures_round_check" CHECK ("round" > 0 AND "sequence" > 0);
