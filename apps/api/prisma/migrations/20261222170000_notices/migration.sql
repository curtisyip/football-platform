-- Notices on the public site (I2, I3; decision 0015).
-- CreateTable
CREATE TABLE "notices" (
    "id" UUID NOT NULL,
    "tournament_id" UUID NOT NULL,
    "fixture_id" UUID,
    "text" TEXT NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cleared_at" TIMESTAMPTZ(3),

    CONSTRAINT "notices_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "notices_tournament_id_cleared_at_idx" ON "notices"("tournament_id", "cleared_at");

-- CreateIndex
CREATE INDEX "notices_fixture_id_idx" ON "notices"("fixture_id");

-- AddForeignKey
ALTER TABLE "notices" ADD CONSTRAINT "notices_tournament_id_fkey" FOREIGN KEY ("tournament_id") REFERENCES "tournaments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notices" ADD CONSTRAINT "notices_fixture_id_fkey" FOREIGN KEY ("fixture_id") REFERENCES "fixtures"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- A notice says something.
ALTER TABLE "notices" ADD CONSTRAINT "notices_text_not_blank" CHECK (length(btrim("text")) BETWEEN 1 AND 500);
