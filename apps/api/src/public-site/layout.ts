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
}

// Inline CSS keeps each page to one request on weak signal (N1). No JavaScript (N2).
// Trusted constant markup: it goes in unescaped (escaping its quotes broke the font).
const STYLES = new SafeHtml(`
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;font:16px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;color:#17201a;background:#f3f5f3}
a{color:#17663a;text-underline-offset:2px}
.top{background:#17663a;color:#fff}
.top .in{max-width:40rem;margin:0 auto;padding:.75rem 1rem}
.top.wide .in{max-width:64rem}
.top a{color:#fff;text-decoration:none;font-weight:600}
.top h1{font-size:1.5rem;line-height:1.2;margin:.25rem 0}
.top p{margin:0;color:#d5eadb;font-size:.9rem}
main{max-width:40rem;margin:0 auto;padding:1rem}
main.wide{max-width:64rem}
h1{font-size:1.5rem;line-height:1.2;margin:.25rem 0 1rem}
h2{font-size:1.1rem;margin:1.75rem 0 .6rem}
h2 a{text-decoration:none}
h3{font-size:1rem;margin:1.25rem 0 .5rem;color:#38463d}
.card{background:#fff;border:1px solid #dde4de;border-radius:.75rem;padding:1rem}
.next{border-left:.4rem solid #17663a}
.card>:first-child{margin-top:0}
.card>:last-child{margin-bottom:0}
td a,.match a,ol.placings a{text-decoration:none}
td a:hover,.match a:hover,ol.placings a:hover{text-decoration:underline}
.muted{color:#5b675f;font-size:.9rem}
.table{background:#fff;border:1px solid #dde4de;border-radius:.75rem;overflow:hidden}
table{width:100%;border-collapse:collapse}
th,td{padding:.55rem .6rem;border-bottom:1px solid #e8ece8;text-align:left}
tr:last-child td{border-bottom:0}
th{background:#f6f8f6;color:#5b675f;font-size:.8rem;font-weight:600}
td.n,th.n{text-align:right;font-variant-numeric:tabular-nums}
td.pts{font-weight:700}
tr.me td{background:#e8f4ec}
footer{margin:2rem 0 1rem;color:#5b675f;font-size:.85rem}
nav.crumbs{font-size:.9rem;margin-bottom:.25rem}
nav.crumbs a{display:inline-block;padding:.35rem 0}
ul.plain{list-style:none;margin:0;padding:0}
ul.links{background:#fff;border:1px solid #dde4de;border-radius:.75rem;overflow:hidden}
ul.links li+li{border-top:1px solid #e8ece8}
ul.links li a{display:block;padding:.7rem 1rem;min-height:44px;text-decoration:none}
.pills{display:flex;flex-wrap:wrap;gap:.5rem;margin:0 0 1rem}
.pill{display:inline-block;padding:.55rem 1rem;min-height:44px;border-radius:999px;background:#fff;border:1px solid #b9d3c1;font-weight:600;text-decoration:none}
.pill.main{background:#17663a;border-color:#17663a;color:#fff}
.groups{display:grid;gap:.75rem}
.group h2{margin:0 0 .25rem}
.group p{margin:0 0 .75rem}
details summary{cursor:pointer;padding:.5rem 0;color:#17663a;font-weight:600}
details ul.links{margin-top:.25rem}
ul.matches{list-style:none;margin:0;padding:0;display:grid;gap:.5rem}
.match{background:#fff;border:1px solid #dde4de;border-radius:.75rem;padding:.6rem .85rem}
.match .side{display:flex;justify-content:space-between;align-items:baseline;gap:.75rem;padding:.1rem 0}
.match .side>span:last-child{min-width:1.5rem;text-align:right;font-variant-numeric:tabular-nums;font-weight:600}
.match .label{color:#5b675f;font-size:.8rem;margin-bottom:.15rem}
.match .note{color:#5b675f;font-size:.8rem;margin-top:.15rem}
.win{font-weight:700}
.ph{font-style:italic;color:#6b766f}
.notice{background:#fdf1d6;color:#3d2c00;border-radius:.5rem;padding:.5rem .75rem;margin:.5rem 0}
.match .notice{font-size:.85rem;margin:.4rem 0 0}
.badge{display:inline-block;background:#fdf1d6;color:#5c4200;border-radius:.3rem;padding:0 .4rem;font-size:.8rem}
ol.placings{list-style:none;margin:0;padding:0;background:#fff;border:1px solid #dde4de;border-radius:.75rem;overflow:hidden}
ol.placings li{display:flex;gap:.75rem;padding:.6rem 1rem}
ol.placings li+li{border-top:1px solid #e8ece8}
ol.placings .pos{min-width:2.5rem;font-weight:700;color:#17663a}
.cols{display:grid;gap:1rem}
.cols h2{margin-top:.5rem}
@media(min-width:44rem){.cols{grid-template-columns:repeat(3,1fr)}}
.hide-sm{display:none}
@media(min-width:30rem){.hide-sm{display:table-cell}}
.refresh{display:inline-block;padding:.6rem 0}
`);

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
