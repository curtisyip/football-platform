-- No placing-matches format until the organiser knows it (decision 0011, point 5).
-- Postgres cannot drop an enum value, so the type is rebuilt. Fails, and changes nothing,
-- if any age group still uses the dropped value.
ALTER TYPE "age_group_format" RENAME TO "age_group_format_old";
CREATE TYPE "age_group_format" AS ENUM ('POOLS_4X4_CUP8_PLATE8', 'GROUP_ROUND_ROBIN_FINAL');
ALTER TABLE "age_groups" ALTER COLUMN "format" DROP DEFAULT;
ALTER TABLE "age_groups" ALTER COLUMN "format" TYPE "age_group_format" USING ("format"::text::"age_group_format");
ALTER TABLE "age_groups" ALTER COLUMN "format" SET DEFAULT 'POOLS_4X4_CUP8_PLATE8';
DROP TYPE "age_group_format_old";
