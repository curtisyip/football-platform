import { html, type SafeHtml } from "./html.js";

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
}

// Inline CSS keeps each page to one request on weak signal (N1). No JavaScript (N2).
const STYLES = `
*{box-sizing:border-box}
body{margin:0;font:16px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1a1a1a;background:#f6f7f6}
main{max-width:40rem;margin:0 auto;padding:1rem}
h1{font-size:1.4rem;margin:.25rem 0 1rem}
h2{font-size:1.05rem;margin:1.5rem 0 .5rem}
.card{background:#fff;border:1px solid #dde3dd;border-radius:.5rem;padding:1rem}
.next{border-left:.35rem solid #22783c}
.muted{color:#555;font-size:.9rem}
table{width:100%;border-collapse:collapse;background:#fff}
th,td{padding:.5rem;border-bottom:1px solid #e5e9e5;text-align:left}
td.n,th.n{text-align:right}
footer{margin:2rem 0 1rem;color:#555;font-size:.85rem}
a{color:#1d5f30}
nav.crumbs{font-size:.9rem;margin-bottom:.25rem}
nav.crumbs a{display:inline-block;padding:.35rem 0}
ul.plain{list-style:none;margin:0;padding:0}
ul.links li a{display:block;padding:.6rem 0;min-height:44px}
ul.matches{list-style:none;margin:0;padding:0;display:grid;gap:.5rem}
.match{background:#fff;border:1px solid #dde3dd;border-radius:.5rem;padding:.6rem .75rem}
.match .side{display:flex;justify-content:space-between;gap:.5rem}
.match .label{color:#555;font-size:.85rem}
.win{font-weight:600}
.ph{font-style:italic;color:#666}
.badge{display:inline-block;background:#fdf1d6;color:#5c4200;border-radius:.25rem;padding:0 .35rem;font-size:.8rem}
.cols{display:grid;gap:1rem}
@media(min-width:44rem){.cols{grid-template-columns:repeat(3,1fr)}main.wide{max-width:64rem}}
.hide-sm{display:none}
@media(min-width:30rem){.hide-sm{display:table-cell}}
.refresh{display:inline-block;padding:.6rem 0}
`;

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
<style>${STYLES}</style>
</head>
<body>
${body}
</body>
</html>
`.value;
}
