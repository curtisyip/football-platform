-- CreateEnum
CREATE TYPE "result_outcome" AS ENUM ('PLAYED', 'FORFEIT');

-- CreateEnum
CREATE TYPE "side" AS ENUM ('HOME', 'AWAY');

-- AlterTable
ALTER TABLE "fixtures" ADD COLUMN     "result_version" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "started_at" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "tournaments" ADD COLUMN     "forfeit_goals" INTEGER NOT NULL DEFAULT 3;

-- CreateTable
CREATE TABLE "results" (
    "id" UUID NOT NULL,
    "fixture_id" UUID NOT NULL,
    "outcome" "result_outcome" NOT NULL,
    "forfeited_by" "side",
    "home_goals" INTEGER NOT NULL,
    "away_goals" INTEGER NOT NULL,
    "entered_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "score_saves" (
    "key" UUID NOT NULL,
    "fixture_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "result_version" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "score_saves_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "desk_access" (
    "tournament_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "granted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "desk_access_pkey" PRIMARY KEY ("tournament_id","user_id")
);

-- CreateTable
CREATE TABLE "tie_decisions" (
    "id" UUID NOT NULL,
    "pool_id" UUID NOT NULL,
    "set_key" TEXT NOT NULL,
    "team_ids" UUID[],
    "decided_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tie_decisions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "results_fixture_id_key" ON "results"("fixture_id");

-- CreateIndex
CREATE INDEX "score_saves_fixture_id_idx" ON "score_saves"("fixture_id");

-- CreateIndex
CREATE INDEX "desk_access_user_id_idx" ON "desk_access"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "tie_decisions_pool_id_set_key_key" ON "tie_decisions"("pool_id", "set_key");

-- AddForeignKey
ALTER TABLE "results" ADD CONSTRAINT "results_fixture_id_fkey" FOREIGN KEY ("fixture_id") REFERENCES "fixtures"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "score_saves" ADD CONSTRAINT "score_saves_fixture_id_fkey" FOREIGN KEY ("fixture_id") REFERENCES "fixtures"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "desk_access" ADD CONSTRAINT "desk_access_tournament_id_fkey" FOREIGN KEY ("tournament_id") REFERENCES "tournaments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "desk_access" ADD CONSTRAINT "desk_access_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tie_decisions" ADD CONSTRAINT "tie_decisions_pool_id_fkey" FOREIGN KEY ("pool_id") REFERENCES "pools"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Checks Prisma cannot express (added by hand; decision 0007).
ALTER TABLE "results" ADD CONSTRAINT "results_goals_check" CHECK ("home_goals" BETWEEN 0 AND 99 AND "away_goals" BETWEEN 0 AND 99);
ALTER TABLE "results" ADD CONSTRAINT "results_forfeit_check" CHECK (("outcome" = 'FORFEIT') = ("forfeited_by" IS NOT NULL));
ALTER TABLE "tournaments" ADD CONSTRAINT "tournaments_forfeit_goals_check" CHECK ("forfeit_goals" BETWEEN 1 AND 20);
ALTER TABLE "fixtures" ADD CONSTRAINT "fixtures_result_version_check" CHECK ("result_version" >= 0);
ALTER TABLE "tie_decisions" ADD CONSTRAINT "tie_decisions_teams_check" CHECK ("team_ids" IS NOT NULL AND cardinality("team_ids") >= 2);
