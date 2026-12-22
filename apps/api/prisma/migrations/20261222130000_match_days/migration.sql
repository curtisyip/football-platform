-- Match days for leagues over weeks (decision 0012 §7): a date per fixture, empty by default.
ALTER TABLE "fixtures" ADD COLUMN "match_day" DATE;
