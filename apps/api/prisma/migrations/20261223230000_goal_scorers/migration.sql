-- J13; decision 0019: goal scorers, and the setting that shows them publicly.
-- CreateEnum
CREATE TYPE "goal_kind" AS ENUM ('PLAYER', 'OWN_GOAL', 'UNKNOWN');

-- AlterTable
ALTER TABLE "tournaments" ADD COLUMN     "show_scorers" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "goals" (
    "id" UUID NOT NULL,
    "result_id" UUID NOT NULL,
    "side" "side" NOT NULL,
    "position" INTEGER NOT NULL,
    "kind" "goal_kind" NOT NULL,
    "player_id" UUID,

    CONSTRAINT "goals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "goals_player_id_idx" ON "goals"("player_id");

-- CreateIndex
CREATE UNIQUE INDEX "goals_result_id_position_key" ON "goals"("result_id", "position");

-- AddForeignKey
ALTER TABLE "goals" ADD CONSTRAINT "goals_result_id_fkey" FOREIGN KEY ("result_id") REFERENCES "results"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goals" ADD CONSTRAINT "goals_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Only a player's goal names a player; positions count from 0.
ALTER TABLE "goals" ADD CONSTRAINT "goals_player_only_for_player_kind" CHECK ("kind" = 'PLAYER' OR "player_id" IS NULL);
ALTER TABLE "goals" ADD CONSTRAINT "goals_position_not_negative" CHECK ("position" >= 0);
