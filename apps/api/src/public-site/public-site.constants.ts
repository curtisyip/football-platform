/** Injection token for the absolute origin used in canonical and link-preview URLs. */
export const PUBLIC_BASE_URL = Symbol("PUBLIC_BASE_URL");

/**
 * Cache policy for public pages (CLAUDE.md, architecture rule 9; J7, J8).
 *
 * Browsers and the CDN get separate headers (RFC 9213 CDN-Cache-Control):
 * - Browsers revalidate every time, so a refresh shows new scores.
 * - The CDN keeps a page for 30 s, may serve it for 30 s more while refreshing in the
 *   background, and may serve its last copy for up to a day if the origin errors.
 *
 * Do not use s-maxage: it implies proxy-revalidate, which forbids serving stale content and
 * so disables stale-while-revalidate and stale-if-error (decision 0002).
 * Values are provisional until the Phase 6 hosting spike confirms how the chosen CDN honours them.
 */
export const PUBLIC_PAGE_CACHE_CONTROL = "public, max-age=0";
export const PUBLIC_PAGE_CDN_CACHE_CONTROL =
  "max-age=30, stale-while-revalidate=30, stale-if-error=86400";

/** Error responses must never be cached, so the CDN falls back to its last good copy. */
export const PUBLIC_ERROR_CACHE_CONTROL = "no-store";

/**
 * The live refresh check (J9; decision 0019): every open page asks every 30 seconds, so
 * the CDN answers for 15 seconds before asking the app again.
 */
export const PUBLIC_VERSION_CDN_CACHE_CONTROL =
  "max-age=15, stale-while-revalidate=15, stale-if-error=86400";
