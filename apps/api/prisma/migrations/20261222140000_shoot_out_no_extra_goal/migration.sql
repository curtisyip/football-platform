-- A pool shoot-out keeps the score as played by default (organiser, 22 December 2026).
ALTER TABLE "tournaments" ALTER COLUMN "shoot_out_winner_goal" SET DEFAULT false;

-- Tournaments that do not play shoot-outs take the new default: no table changes, since
-- the setting only counts once shoot-outs are on.
UPDATE "tournaments" SET "shoot_out_winner_goal" = false WHERE "pool_shoot_outs" = false;
