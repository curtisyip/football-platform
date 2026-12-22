# Restoring the database

Decision 0016 (N12). Two ways back from a bad change or a lost database. Never during a match if it can wait: a restore loses whatever was entered after the restore point.

## 1. Neon restore from history (first choice)

Neon keeps the database's history for the plan's restore window (see the project's settings in the Neon console).

1. In the Neon console, open the project, then **Backup & restore** (or the branch's **Restore**).
2. Choose the production branch and a time just before the problem. Where the console offers a preview of the data at that time, check it.
3. Restore. Neon keeps the replaced state as a backup branch, so a wrong choice can be undone.

The console's wording and steps above were written before the first rehearsal: confirm them in Phase 12 and correct this page.
4. Check https://football.boonweb.co.nz/api/health, then the tournament's public pages and the desk.
5. Results entered after the restore point are gone: re-enter them from the desk's printed match sheet (print-friendly page) or the volunteers' notes.

To rehearse without touching production, restore into a **new branch** instead and point a local API at it. Delete the branch afterwards.

## 2. From a dump into a clean database

`pnpm check:restore` proves a dump restores completely into a new, empty database (local or hosted source):

```bash
RESTORE_SOURCE_URL="$(grep '^DATABASE_URL_UNPOOLED=' .env.local | cut -d= -f2- | tr -d '"')" pnpm check:restore
```

To keep a dump before a tournament day:

```bash
docker compose exec -T -e RESTORE_SOURCE_URL db sh -c \
  'pg_dump --format=custom --schema=public --no-owner --no-privileges "$RESTORE_SOURCE_URL"' > backup.dump
```

It holds adults' contact details and password hashes: keep it private and delete it after the event. To load it into a new database, create the database, drop its empty `public` schema, then run `pg_restore --no-owner --no-privileges --exit-on-error -d <database> < backup.dump`, as the check script does, and run `pnpm --filter @football/api db:status` against it.
