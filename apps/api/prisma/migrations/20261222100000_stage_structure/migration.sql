-- Competitions in stages (decision 0012).

-- The structure is stored when a draw is locked.
ALTER TABLE "age_groups" ADD COLUMN "structure" JSONB;

-- Group fixtures now have codes too, and a group fed by an earlier stage has no teams
-- until they are known; a match's sides may be set teams.
ALTER TABLE "fixtures" DROP CONSTRAINT "fixtures_bracket_sides_check";
ALTER TABLE "fixtures" DROP CONSTRAINT "fixtures_pool_sides_check";

-- Every pool fixture gets the code its group fixture has in the structure: the pool's
-- name, the round, and its place among that pool's fixtures of the round ("A-R1-1").
UPDATE "fixtures" AS f
SET "code" = c."code"
FROM (
  SELECT f2."id",
         p."name" || '-R' || f2."round" || '-' ||
           ROW_NUMBER() OVER (PARTITION BY f2."pool_id", f2."round" ORDER BY f2."sequence") AS "code"
  FROM "fixtures" AS f2
  JOIN "pools" AS p ON p."id" = f2."pool_id"
  WHERE f2."stage" = 'POOL' AND f2."code" IS NULL
) AS c
WHERE f."id" = c."id";

ALTER TABLE "fixtures" ALTER COLUMN "code" SET NOT NULL;
ALTER TABLE "fixtures" ADD CONSTRAINT "fixtures_pool_sides_check" CHECK (("stage" = 'POOL') = ("pool_id" IS NOT NULL));
ALTER TABLE "fixtures" ADD CONSTRAINT "fixtures_sources_check" CHECK (("home_source" IS NULL) = ("away_source" IS NULL));
