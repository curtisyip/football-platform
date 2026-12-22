-- Scheduling (F1, F2; decision 0014).
-- AlterTable
ALTER TABLE "fixtures" ADD COLUMN     "pitch_id" UUID,
ADD COLUMN     "starts_at" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "tournaments" ADD COLUMN     "match_minutes" INTEGER NOT NULL DEFAULT 30,
ADD COLUMN     "min_rest_minutes" INTEGER NOT NULL DEFAULT 30;

-- CreateIndex
CREATE INDEX "fixtures_pitch_id_starts_at_idx" ON "fixtures"("pitch_id", "starts_at");

-- AddForeignKey
ALTER TABLE "fixtures" ADD CONSTRAINT "fixtures_pitch_id_fkey" FOREIGN KEY ("pitch_id") REFERENCES "pitches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- A placement is a pitch and a kick-off together, or neither.
ALTER TABLE "fixtures" ADD CONSTRAINT "fixtures_placement_whole"
  CHECK (("pitch_id" IS NULL) = ("starts_at" IS NULL));

-- Schedule rules stay in sensible ranges (the API checks them first).
ALTER TABLE "tournaments" ADD CONSTRAINT "tournaments_match_minutes_range"
  CHECK ("match_minutes" BETWEEN 5 AND 180);
ALTER TABLE "tournaments" ADD CONSTRAINT "tournaments_min_rest_minutes_range"
  CHECK ("min_rest_minutes" BETWEEN 0 AND 600);
