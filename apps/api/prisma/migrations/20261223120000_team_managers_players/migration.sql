-- Team managers and players (A4, P1 to P4; decision 0018).
-- AlterEnum


ALTER TYPE "user_role" ADD VALUE 'TEAM_MANAGER';
ALTER TYPE "user_role" ADD VALUE 'REFEREE';

-- AlterTable
ALTER TABLE "age_groups" ADD COLUMN     "born_on_or_after" DATE;

-- CreateTable
CREATE TABLE "team_managers" (
    "team_entry_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "granted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "team_managers_pkey" PRIMARY KEY ("team_entry_id","user_id")
);

-- CreateTable
CREATE TABLE "players" (
    "id" UUID NOT NULL,
    "team_entry_id" UUID NOT NULL,
    "full_name" TEXT NOT NULL,
    "birth_date" DATE NOT NULL,
    "shirt_number" INTEGER,
    "passport_number" TEXT,
    "passport_expiry" DATE,
    "passport_checked_at" TIMESTAMPTZ(3),
    "passport_checked_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "players_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "team_managers_user_id_idx" ON "team_managers"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "players_team_entry_id_shirt_number_key" ON "players"("team_entry_id", "shirt_number");

-- AddForeignKey
ALTER TABLE "team_managers" ADD CONSTRAINT "team_managers_team_entry_id_fkey" FOREIGN KEY ("team_entry_id") REFERENCES "team_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_managers" ADD CONSTRAINT "team_managers_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "players" ADD CONSTRAINT "players_team_entry_id_fkey" FOREIGN KEY ("team_entry_id") REFERENCES "team_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "players" ADD CONSTRAINT "players_passport_checked_by_fkey" FOREIGN KEY ("passport_checked_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- CheckConstraints (rule 11: only these fields, bounded)
ALTER TABLE "players" ADD CONSTRAINT "players_full_name_check" CHECK (char_length("full_name") BETWEEN 1 AND 120);
ALTER TABLE "players" ADD CONSTRAINT "players_shirt_number_check" CHECK ("shirt_number" BETWEEN 0 AND 99);
ALTER TABLE "players" ADD CONSTRAINT "players_passport_number_check" CHECK (char_length("passport_number") BETWEEN 1 AND 40);
ALTER TABLE "players" ADD CONSTRAINT "players_passport_checked_check" CHECK (("passport_checked_at" IS NULL) OR ("passport_number" IS NOT NULL));
