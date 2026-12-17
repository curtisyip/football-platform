-- CreateEnum
CREATE TYPE "user_role" AS ENUM ('ORGANISER', 'DESK');

-- CreateEnum
CREATE TYPE "age_group_format" AS ENUM ('POOLS_4X4_CUP8_PLATE8');

-- CreateEnum
CREATE TYPE "team_status" AS ENUM ('CONFIRMED', 'WITHDRAWN');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" "user_role" NOT NULL,
    "failed_sign_in_count" INTEGER NOT NULL DEFAULT 0,
    "failed_sign_in_window_from" TIMESTAMPTZ(3),
    "locked_until" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tournaments" (
    "id" UUID NOT NULL,
    "organiser_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "time_zone" TEXT NOT NULL DEFAULT 'Pacific/Auckland',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tournaments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "venues" (
    "id" UUID NOT NULL,
    "tournament_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "venues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pitches" (
    "id" UUID NOT NULL,
    "venue_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "pitches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "age_groups" (
    "id" UUID NOT NULL,
    "tournament_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "team_cap" INTEGER NOT NULL DEFAULT 16,
    "format" "age_group_format" NOT NULL DEFAULT 'POOLS_4X4_CUP8_PLATE8',
    "standings_public" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "age_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pools" (
    "id" UUID NOT NULL,
    "age_group_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "pools_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clubs" (
    "id" UUID NOT NULL,
    "organiser_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "name_key" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "clubs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "team_entries" (
    "id" UUID NOT NULL,
    "age_group_id" UUID NOT NULL,
    "club_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "status" "team_status" NOT NULL DEFAULT 'CONFIRMED',
    "seed" INTEGER,
    "contact_name" TEXT,
    "contact_email" TEXT,
    "contact_phone" TEXT,
    "withdrawn_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "team_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pool_placements" (
    "team_entry_id" UUID NOT NULL,
    "age_group_id" UUID NOT NULL,
    "pool_id" UUID NOT NULL,
    "position" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pool_placements_pkey" PRIMARY KEY ("team_entry_id")
);

-- CreateTable
CREATE TABLE "audit_entries" (
    "id" UUID NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actor_user_id" UUID,
    "actor_label" TEXT,
    "tournament_id" UUID,
    "action" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" UUID NOT NULL,
    "before" JSONB,
    "after" JSONB,

    CONSTRAINT "audit_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_token_hash_key" ON "sessions"("token_hash");

-- CreateIndex
CREATE INDEX "sessions_user_id_idx" ON "sessions"("user_id");

-- CreateIndex
CREATE INDEX "tournaments_organiser_id_idx" ON "tournaments"("organiser_id");

-- CreateIndex
CREATE UNIQUE INDEX "venues_tournament_id_name_key" ON "venues"("tournament_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "pitches_venue_id_name_key" ON "pitches"("venue_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "age_groups_tournament_id_name_key" ON "age_groups"("tournament_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "pools_age_group_id_name_key" ON "pools"("age_group_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "pools_age_group_id_id_key" ON "pools"("age_group_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "clubs_organiser_id_name_key_key" ON "clubs"("organiser_id", "name_key");

-- CreateIndex
CREATE INDEX "team_entries_club_id_idx" ON "team_entries"("club_id");

-- CreateIndex
CREATE UNIQUE INDEX "team_entries_age_group_id_name_key" ON "team_entries"("age_group_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "team_entries_age_group_id_id_key" ON "team_entries"("age_group_id", "id");

-- CreateIndex
CREATE INDEX "pool_placements_age_group_id_idx" ON "pool_placements"("age_group_id");

-- CreateIndex
CREATE UNIQUE INDEX "pool_placements_age_group_id_team_entry_id_key" ON "pool_placements"("age_group_id", "team_entry_id");

-- CreateIndex
CREATE UNIQUE INDEX "pool_placements_pool_id_position_key" ON "pool_placements"("pool_id", "position");

-- CreateIndex
CREATE INDEX "audit_entries_tournament_id_at_idx" ON "audit_entries"("tournament_id", "at");

-- CreateIndex
CREATE INDEX "audit_entries_entity_type_entity_id_idx" ON "audit_entries"("entity_type", "entity_id");

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tournaments" ADD CONSTRAINT "tournaments_organiser_id_fkey" FOREIGN KEY ("organiser_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "venues" ADD CONSTRAINT "venues_tournament_id_fkey" FOREIGN KEY ("tournament_id") REFERENCES "tournaments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pitches" ADD CONSTRAINT "pitches_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "venues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "age_groups" ADD CONSTRAINT "age_groups_tournament_id_fkey" FOREIGN KEY ("tournament_id") REFERENCES "tournaments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pools" ADD CONSTRAINT "pools_age_group_id_fkey" FOREIGN KEY ("age_group_id") REFERENCES "age_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clubs" ADD CONSTRAINT "clubs_organiser_id_fkey" FOREIGN KEY ("organiser_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_entries" ADD CONSTRAINT "team_entries_age_group_id_fkey" FOREIGN KEY ("age_group_id") REFERENCES "age_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_entries" ADD CONSTRAINT "team_entries_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pool_placements" ADD CONSTRAINT "pool_placements_age_group_id_team_entry_id_fkey" FOREIGN KEY ("age_group_id", "team_entry_id") REFERENCES "team_entries"("age_group_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pool_placements" ADD CONSTRAINT "pool_placements_age_group_id_pool_id_fkey" FOREIGN KEY ("age_group_id", "pool_id") REFERENCES "pools"("age_group_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_entries" ADD CONSTRAINT "audit_entries_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_entries" ADD CONSTRAINT "audit_entries_tournament_id_fkey" FOREIGN KEY ("tournament_id") REFERENCES "tournaments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Checks Prisma cannot express (added by hand).
ALTER TABLE "users" ADD CONSTRAINT "users_email_lower_check" CHECK ("email" = lower("email"));
ALTER TABLE "tournaments" ADD CONSTRAINT "tournaments_dates_check" CHECK ("end_date" >= "start_date");
ALTER TABLE "age_groups" ADD CONSTRAINT "age_groups_team_cap_check" CHECK ("team_cap" > 0);
ALTER TABLE "team_entries" ADD CONSTRAINT "team_entries_seed_check" CHECK ("seed" IS NULL OR "seed" > 0);
ALTER TABLE "pool_placements" ADD CONSTRAINT "pool_placements_position_check" CHECK ("position" IS NULL OR "position" BETWEEN 1 AND 4);
