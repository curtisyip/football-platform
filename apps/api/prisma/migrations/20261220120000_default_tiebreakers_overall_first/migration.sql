-- AlterTable
ALTER TABLE "tournaments" ALTER COLUMN "tiebreakers" SET DEFAULT ARRAY['goal-difference', 'goals-for', 'h2h-points', 'h2h-goal-difference', 'h2h-goals-for']::TEXT[];

