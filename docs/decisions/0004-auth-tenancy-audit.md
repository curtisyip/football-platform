# 0004: Sign-in, sessions, data separation and audit (Phase 1)

Status: accepted. Date: 13 December 2026.

## Context

Phase 1 adds the first state that belongs to someone: accounts, tournaments, clubs and teams. CLAUDE.md fixes the outline: email and password, accounts made by hand, httpOnly same-site cookie sessions, one origin, CSRF protection, no tokens in browser JavaScript, every change audit-logged. This record fills in the details, which we want to settle once and not reinvent in each module.

## Decisions

### 1. Accounts (A1, A2)

- A user has an email (stored lower-cased, unique), a display name, a password hash and a role: **organiser** or **desk**.
  - Organisers create and own tournaments.
  - Desk users can sign in, but see nothing until desk access to a tournament exists. That table arrives with the score desk in Phase 4.
- Accounts are created by a script (`pnpm --filter @football/api user:create`), run by the developer. It asks for the password without echoing it. There is no sign-up page and no password reset page. If someone forgets their password, the same script sets a new one.
- Passwords must be **15 to 128 characters**, with no rules about character types. This follows NIST SP 800-63B for single-factor passwords. Passphrases are encouraged.

### 2. Password hashing

- Hashing uses Node's built-in `crypto.scrypt`, so there is no native add-on to build and no new dependency.
- Parameters: N = 2^17, r = 8, p = 1, a 16-byte random salt and a 64-byte key. This is OWASP's scrypt minimum.
- The parameters are stored with the hash (`scrypt$N$r$p$salt$hash`), so they can be raised later. Older hashes are then upgraded the next time that user signs in.
- Hashes are compared with `timingSafeEqual`.
- When the email is unknown, a dummy hash is still checked. This means the response time doesn't reveal whether an account exists.
- Sign-in failures always give the same message: "Email or password is incorrect."
- **Throttling:** after 10 failures within 15 minutes, that account refuses sign-in for 15 minutes. The counts are stored on the user row, so the limit still works with more than one app instance. Per-IP limits wait until there's a public deployment (Phase 6).

### 3. Sessions

- A session is a row in Postgres. The cookie holds only a random 32-byte token; the database stores its SHA-256 hash, so a leaked database backup can't be used to sign in.
- **Cookie settings:**
  - Name: `sid` in development; `__Host-sid` over HTTPS, which locks the cookie to the exact host, with no `Domain` attribute and path `/`.
  - Attributes: `HttpOnly`, `SameSite=Lax`, `Secure` over HTTPS.
- **Lifetime:**
  - A session ends after **7 days without use** or **30 days in total**, whichever comes first.
  - Last use is updated at most every 5 minutes, so reads don't each cause a database write.
- Signing in always creates a new token. Signing out deletes the session row and clears the cookie.
- No new libraries: no Passport and no `express-session`. A small Nest guard reads the cookie, loads the session and puts the user on the request. Every `/api` route needs a signed-in user unless it is explicitly marked public; only sign-in and health are.

### 4. CSRF protection

`SameSite=Lax` already stops other sites from sending the cookie with a POST. As a second, independent check, every request that changes something (POST, PUT, PATCH or DELETE under `/api`) must:

- carry the header `X-Requested-With: football-app`. A cross-site form can't set a custom header, and setting one from another origin's script triggers a CORS preflight, which we never approve;
- if the browser sends `Sec-Fetch-Site`, have it equal `same-origin`;
- if the browser sends `Origin`, have it match `APP_ORIGIN`. This is a new setting: `http://localhost:5173` in development, and the public origin once deployed.

The sign-in request is checked too, so another site can't sign a user into an account the attacker controls. The web app's `fetch` wrapper adds the header, so pages never deal with it.

### 5. Keeping organisers' data separate (A3)

- Every query on an organiser's data is filtered by the signed-in user, inside the service. For example, a tournament is looked up by `id` and `organiserId` together. Child records (age groups, pools, teams, placements) are reached through their tournament, never by their own ID alone.
- Anything that belongs to someone else gives **404 Not Found**, exactly like an ID that doesn't exist. It never gives 403, which would confirm that the record exists. Tests cover this for each resource.
- IDs are UUIDs, version 7, so they are not sequential and reveal nothing about other records. They are not the protection, though: the filter is.

### 6. Clubs belong to one organiser (C3)

- Each club belongs to one organiser, and clubs are never shared between organisers. One organiser therefore never sees another's club list. The same real club may exist once per organiser; that's harmless in the MVP and can be merged if the long-term vision ever needs it.
- When a team is entered, the club name is matched on a normalised key (lower case, trimmed, single spaces). An exact match reuses the existing club.
- Names that are similar but not equal, such as "Eastern Suburbs AFC" and "Eastern Suburbs", produce a warning and don't block anything (rule 6). The similarity check is a pure function in `packages/engine`.

### 7. Audit entries (L1, N8)

- An audit entry records:
  - the time;
  - who: a user, or a named script such as "seed script" or "data load", which has no user;
  - the tournament, where there is one;
  - an action name such as `team.create`, `team.update`, `team.withdraw` or `pool-placement.move`;
  - the type and ID of the record changed;
  - before and after values as JSON.
- A change and its audit entry are written in **one database transaction** through a single `AuditService`, so neither can be saved without the other.
- Entries are append-only. The application never updates or deletes them. A database rule enforcing this can be added later if needed.
- **Personal data stays out of the log.** For a team's adult contact, the entry records *which* fields changed, not their values. Password hashes and session tokens are never logged. This keeps deleting a contact (N11, retention) a single change, rather than a search through the log.
- Account creation and password resets are audit entries. Sign-ins and sign-outs aren't: they go to the application log, because they change no tournament data.

### 8. Rule settings are added in the phase that uses them (B3)

Phase 1 creates a tournament with its name, dates, venues, pitches and time zone (B1). It also creates age groups with their team cap, format and standings visibility (B2, B4). The B3 settings are each added, with their documented default, in the phase that first reads them:

| Setting | Phase |
|---|---|
| Points for a win, draw and loss; tiebreaker order; three-way tie handling; forfeit score | 3 (standings) |
| Seeding map from pools to bracket slots | 5 (brackets) |
| Minimum rest gap; match duration | 9 (scheduling) |

This doesn't change the requirement. It only avoids settings screens for values nothing reads yet.

### 9. Time

- Every instant is stored as `timestamptz`. Tournament start and end dates are plain dates.
- Each tournament has an IANA time zone, `Pacific/Auckland` by default (domain model principle 5).

## Costs accepted

- Hand-made sessions and CSRF checks are ours to get right. They are small, and the tests cover the cookie attributes, expiry, the header and origin checks, and 404s across organisers.
- With no reset page, a forgotten password needs the developer. That's acceptable while accounts are made by hand.
- Clubs separate for each organiser may need a merge if the long-term vision returns.

## Revisit when

- More than a handful of people need accounts. Add invitations then, which also means outbound email.
- A public deployment exists. Add per-IP throttling and review the cookie settings on the real host.
- The organiser needs settings per age group (domain model §8).
