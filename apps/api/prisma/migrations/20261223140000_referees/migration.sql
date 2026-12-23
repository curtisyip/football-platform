-- Referees and their match appointments (R1 to R3; decision 0018 §6).
-- CreateTable
CREATE TABLE "referee_access" (
    "tournament_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "granted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "referee_access_pkey" PRIMARY KEY ("tournament_id","user_id")
);

-- CreateTable
CREATE TABLE "referee_appointments" (
    "fixture_id" UUID NOT NULL,
    "tournament_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "appointed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "referee_appointments_pkey" PRIMARY KEY ("fixture_id")
);

-- CreateIndex
CREATE INDEX "referee_access_user_id_idx" ON "referee_access"("user_id");

-- CreateIndex
CREATE INDEX "referee_appointments_tournament_id_user_id_idx" ON "referee_appointments"("tournament_id", "user_id");

-- AddForeignKey
ALTER TABLE "referee_access" ADD CONSTRAINT "referee_access_tournament_id_fkey" FOREIGN KEY ("tournament_id") REFERENCES "tournaments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referee_access" ADD CONSTRAINT "referee_access_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referee_appointments" ADD CONSTRAINT "referee_appointments_fixture_id_fkey" FOREIGN KEY ("fixture_id") REFERENCES "fixtures"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referee_appointments" ADD CONSTRAINT "referee_appointments_tournament_id_user_id_fkey" FOREIGN KEY ("tournament_id", "user_id") REFERENCES "referee_access"("tournament_id", "user_id") ON DELETE CASCADE ON UPDATE CASCADE;

