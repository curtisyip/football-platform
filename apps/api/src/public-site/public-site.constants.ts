/** Injection token for the absolute origin used in canonical and link-preview URLs. */
export const PUBLIC_BASE_URL = Symbol("PUBLIC_BASE_URL");

/**
 * Cache policy for public pages (CLAUDE.md, architecture rule 9; J7, J8).
 * - Browsers revalidate every time (max-age=0), so a refresh shows new scores.
 * - The CDN keeps a page for 30 s (s-maxage), refreshing in the background for 30 s more.
 * - If the origin errors, the CDN may serve its last copy for up to a day (stale-if-error).
 * Values are provisional until the Phase 0 hosting spike confirms how the chosen CDN honours them.
 */
export const PUBLIC_PAGE_CACHE_CONTROL =
  "public, max-age=0, s-maxage=30, stale-while-revalidate=30, stale-if-error=86400";

/** Error responses must never be cached, so the CDN falls back to its last good copy. */
export const PUBLIC_ERROR_CACHE_CONTROL = "no-store";
