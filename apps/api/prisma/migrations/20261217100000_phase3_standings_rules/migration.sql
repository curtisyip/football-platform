-- AlterTable
ALTER TABLE "tournaments" ADD COLUMN     "points_draw" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "points_loss" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "points_win" INTEGER NOT NULL DEFAULT 3,
ADD COLUMN     "reapply_head_to_head" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "tiebreakers" TEXT[] DEFAULT ARRAY['h2h-points', 'h2h-goal-difference', 'h2h-goals-for', 'goal-difference', 'goals-for']::TEXT[];


-- Checks Prisma cannot express (added by hand; decision 0006 §1). The API checks the same
-- rules with friendlier messages; duplicates in the list are refused by the API only.
ALTER TABLE "tournaments" ADD CONSTRAINT "tournaments_points_check" CHECK (
  "points_loss" >= 0 AND "points_win" <= 10 AND "points_win" > "points_draw" AND "points_draw" >= "points_loss"
);
ALTER TABLE "tournaments" ADD CONSTRAINT "tournaments_tiebreakers_check" CHECK (
  "tiebreakers" IS NOT NULL
  AND cardinality("tiebreakers") >= 1
  AND "tiebreakers" <@ ARRAY['h2h-points', 'h2h-goal-difference', 'h2h-goals-for', 'goal-difference', 'goals-for', 'wins', 'goals-against']::TEXT[]
);
