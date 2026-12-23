import type { ThemeName } from "@football/schemas";
import { SITE_CSS_PATH, SITE_JS_PATH, themeStyle } from "./assets.js";
import { html, SafeHtml } from "./html.js";

export interface PageMeta {
  title: string;
  description: string;
  /** Absolute URL of this page. */
  canonicalUrl: string;
  /** Absolute URL of a PNG or JPEG, at least 300 px wide (WhatsApp ignores SVG). */
  imageUrl: string;
  imageWidth: number;
  imageHeight: number;
  siteName: string;
  noindex?: boolean;
  /** The tournament's colour theme (J11); the default green when not given. */
  theme?: ThemeName;
  /** The site script (decision 0019): tournament pages only, never the spike. */
  script?: boolean;
}

/**
 * Every public page: one shared, long-cached stylesheet plus its theme's colours inline
 * (decision 0019). Core content needs no JavaScript (N2).
 */
export function renderPage(meta: PageMeta, body: SafeHtml): string {
  // Every page, including the spike, goes through here.
  return html`<!doctype html>
<html lang="en-NZ">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${meta.title}</title>
<meta name="description" content="${meta.description}">
<link rel="canonical" href="${meta.canonicalUrl}">
${meta.noindex ? html`<meta name="robots" content="noindex">` : ""}
<meta property="og:type" content="website">
<meta property="og:site_name" content="${meta.siteName}">
<meta property="og:title" content="${meta.title}">
<meta property="og:description" content="${meta.description}">
<meta property="og:url" content="${meta.canonicalUrl}">
<meta property="og:image" content="${meta.imageUrl}">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="${meta.imageWidth}">
<meta property="og:image:height" content="${meta.imageHeight}">
<meta name="twitter:card" content="summary_large_image">
<link rel="preload" href="/static/fonts/barlow-condensed-800.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${SITE_CSS_PATH}">
<style>${new SafeHtml(themeStyle(meta.theme ?? "forest"))}</style>
${meta.script ? html`<script src="${SITE_JS_PATH}" defer></script>` : ""}
</head>
<body>
${body}
</body>
</html>
`.value;
}
