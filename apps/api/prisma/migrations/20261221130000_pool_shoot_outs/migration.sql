-- Shoot-outs in pool matches (decision 0011 §4).
ALTER TABLE "tournaments" ADD COLUMN     "pool_shoot_outs" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "shoot_out_loss" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "shoot_out_win" INTEGER NOT NULL DEFAULT 3,
ADD COLUMN     "shoot_out_winner_goal" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "tournaments" ADD CONSTRAINT "tournaments_shoot_out_points_check" CHECK (
  "shoot_out_loss" >= 0 AND "shoot_out_win" <= 10 AND "shoot_out_win" > "shoot_out_loss"
);
