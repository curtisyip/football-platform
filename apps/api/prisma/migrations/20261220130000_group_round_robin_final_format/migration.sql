-- AlterEnum
ALTER TYPE "age_group_format" ADD VALUE IF NOT EXISTS 'GROUP_ROUND_ROBIN_FINAL';


-- One group holds up to 16 teams (decision 0011), so a draw position runs 1 to 16.
ALTER TABLE "pool_placements" DROP CONSTRAINT "pool_placements_position_check";
ALTER TABLE "pool_placements" ADD CONSTRAINT "pool_placements_position_check" CHECK ("position" IS NULL OR "position" BETWEEN 1 AND 16);
