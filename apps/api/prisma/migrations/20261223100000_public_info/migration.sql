-- The public home page (decision 0017): hero links, About, key dates, organiser contact.
ALTER TABLE "tournaments" ADD COLUMN     "about" TEXT,
ADD COLUMN     "contact_email" TEXT,
ADD COLUMN     "contact_name" TEXT,
ADD COLUMN     "hero_image_url" TEXT,
ADD COLUMN     "hero_video_url" TEXT,
ADD COLUMN     "key_dates" TEXT;

-- Links are https only and short; the texts have the same limits as the API.
ALTER TABLE "tournaments"
  ADD CONSTRAINT "tournaments_hero_image_url_check" CHECK (hero_image_url ~ '^https://' AND length(hero_image_url) <= 500),
  ADD CONSTRAINT "tournaments_hero_video_url_check" CHECK (hero_video_url ~ '^https://' AND length(hero_video_url) <= 500),
  ADD CONSTRAINT "tournaments_about_check" CHECK (length(about) <= 2000),
  ADD CONSTRAINT "tournaments_key_dates_check" CHECK (length(key_dates) <= 1000),
  ADD CONSTRAINT "tournaments_contact_name_check" CHECK (length(contact_name) <= 120),
  ADD CONSTRAINT "tournaments_contact_email_check" CHECK (length(contact_email) <= 200);
