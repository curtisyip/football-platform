-- Referee appointments kept while a draw is unlocked (R2; decision 0018 §6).
-- CreateTable
CREATE TABLE "held_referee_appointments" (
    "age_group_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "tournament_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "home_team_id" UUID,
    "away_team_id" UUID,
    "home_source" TEXT,
    "away_source" TEXT,

    CONSTRAINT "held_referee_appointments_pkey" PRIMARY KEY ("age_group_id","code")
);

-- CreateIndex
CREATE INDEX "held_referee_appointments_tournament_id_user_id_idx" ON "held_referee_appointments"("tournament_id", "user_id");

-- AddForeignKey
ALTER TABLE "held_referee_appointments" ADD CONSTRAINT "held_referee_appointments_age_group_id_fkey" FOREIGN KEY ("age_group_id") REFERENCES "age_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "held_referee_appointments" ADD CONSTRAINT "held_referee_appointments_tournament_id_user_id_fkey" FOREIGN KEY ("tournament_id", "user_id") REFERENCES "referee_access"("tournament_id", "user_id") ON DELETE CASCADE ON UPDATE CASCADE;

