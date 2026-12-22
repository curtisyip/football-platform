-- An age group whose structure the organiser set (decision 0012): kept when the draw is
-- unlocked. A custom structure is always stored.
ALTER TABLE "age_groups" ADD COLUMN "custom_structure" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "age_groups" ADD CONSTRAINT "age_groups_custom_structure_check" CHECK (NOT "custom_structure" OR "structure" IS NOT NULL);
