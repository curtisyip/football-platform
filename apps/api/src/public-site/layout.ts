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
:root{--deep:#0b3d24;--brand:#17663a;--brand-soft:#e7f3eb;--ink:#142019;--muted:#56635a;--line:#e1e7e2;--bg:#f2f5f2;--gold:#f2c230;--shadow:0 1px 2px rgba(16,40,24,.06),0 2px 8px rgba(16,40,24,.04)}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;font:16px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;color:var(--ink);background:var(--bg)}
a{color:var(--brand);text-underline-offset:2px}
a:focus-visible,summary:focus-visible{outline:3px solid var(--gold);outline-offset:2px;border-radius:.25rem}
.top{color:#fff;background:repeating-linear-gradient(90deg,rgba(255,255,255,.035) 0 3rem,transparent 3rem 6rem),linear-gradient(135deg,var(--deep),var(--brand));position:relative;overflow:hidden}
.top .in{max-width:46rem;margin:0 auto;padding:.8rem 1rem;position:relative}
.top.wide .in{max-width:64rem}
.top a{color:#fff;text-decoration:none;font-weight:700;display:inline-flex;align-items:center;gap:.55rem;min-height:2rem}
.top a::before{content:"";width:1.4rem;height:1.4rem;flex:none;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Ccircle cx='12' cy='12' r='11' fill='%23fff'/%3E%3Cpath d='M12 7.2l4.2 3-1.6 4.9H9.4L7.8 10.2z' fill='%230b3d24'/%3E%3Cpath d='M12 1v6.2M16.2 10.2l6.2-1.8M14.6 15.1l3.6 5.6M9.4 15.1l-3.6 5.6M7.8 10.2L1.6 8.4' stroke='%230b3d24' stroke-width='1.3' fill='none'/%3E%3C/svg%3E") center/contain no-repeat}
.top.home .in{padding:2rem 1rem 2.25rem}
.top.home::after{content:"";position:absolute;right:-4rem;top:50%;width:13rem;height:13rem;margin-top:-6.5rem;border:2px solid rgba(255,255,255,.12);border-radius:50%}
.top.home::before{content:"";position:absolute;right:2.5rem;top:0;bottom:0;border-left:2px solid rgba(255,255,255,.12)}
.top h1{font-size:1.9rem;line-height:1.15;margin:0 0 .6rem;font-weight:800;letter-spacing:-.01em;max-width:30rem}
.top p{margin:0;display:inline-block;background:rgba(255,255,255,.14);color:#fff;font-size:.9rem;font-weight:600;border-radius:999px;padding:.25rem .75rem}
main{max-width:46rem;margin:0 auto;padding:1rem}
main.wide{max-width:64rem}
h1{font-size:1.75rem;line-height:1.15;margin:.35rem 0 1rem;font-weight:800;letter-spacing:-.01em}
h2{font-size:1.15rem;margin:1.9rem 0 .7rem;display:flex;align-items:center;gap:.5rem}
h2::before{content:"";width:.3rem;height:1.15em;border-radius:2px;background:var(--gold);flex:none}
h2 a{text-decoration:none}
h3{font-size:.8rem;margin:1.25rem 0 .5rem;color:var(--muted);text-transform:uppercase;letter-spacing:.06em}
.card{background:#fff;border:1px solid var(--line);border-radius:1rem;padding:1rem 1.1rem;box-shadow:var(--shadow)}
.card h2::before{display:none}
.card>:first-child{margin-top:0}
.card>:last-child{margin-bottom:0}
.next{background:repeating-linear-gradient(90deg,rgba(255,255,255,.035) 0 3rem,transparent 3rem 6rem),linear-gradient(135deg,var(--deep),var(--brand));color:#fff;border:0;padding:1.15rem 1.25rem}
.next h2{font-size:.8rem;text-transform:uppercase;letter-spacing:.08em;color:#bfe3cb;margin-bottom:.5rem}
.next p{font-size:1.2rem;line-height:1.55;font-weight:600}
.next strong{display:inline-block;background:var(--gold);color:#241c00;font-size:.85rem;line-height:1.5;border-radius:999px;padding:0 .65rem}
.next .muted{color:#bfe3cb}
.next .badge{background:var(--gold);color:#241c00}
td a,.match a,ol.placings a{text-decoration:none}
td a:hover,.match a:hover,ol.placings a:hover{text-decoration:underline}
.muted{color:var(--muted);font-size:.9rem}
.table{background:#fff;border:1px solid var(--line);border-radius:1rem;overflow:hidden;box-shadow:var(--shadow)}
table{width:100%;border-collapse:collapse}
th,td{padding:.6rem .6rem;border-bottom:1px solid #edf1ee;text-align:left}
th:first-child,td:first-child{padding-left:.9rem}
th:last-child,td:last-child{padding-right:.9rem}
tr:last-child td{border-bottom:0}
th{background:#f7f9f7;color:var(--muted);font-size:.72rem;font-weight:700;text-transform:uppercase;letter-spacing:.05em}
td:first-child{font-weight:700;color:var(--muted);width:2.5rem}
td a{font-weight:600}
td.n,th.n{text-align:right;font-variant-numeric:tabular-nums}
td.pts{font-weight:800;font-size:1.05rem}
tr.me td{background:var(--brand-soft)}
tr.me td:first-child{box-shadow:inset .25rem 0 var(--brand);color:var(--brand)}
footer{margin:2.5rem 0 1rem;padding-top:1rem;border-top:1px solid var(--line);color:var(--muted);font-size:.85rem;text-align:center}
footer .refresh{margin-left:.35rem;padding:.4rem .9rem;border-radius:999px;background:#fff;border:1px solid var(--line);font-weight:600;text-decoration:none}
nav.crumbs{font-size:.85rem;margin:.25rem 0 .1rem}
nav.crumbs a{display:inline-block;padding:.35rem .75rem;border-radius:999px;background:#fff;border:1px solid var(--line);font-weight:600;text-decoration:none}
ul.plain{list-style:none;margin:0;padding:0}
ul.links{background:#fff;border:1px solid var(--line);border-radius:1rem;overflow:hidden;box-shadow:var(--shadow)}
ul.links li+li{border-top:1px solid #edf1ee}
ul.links li a{display:flex;align-items:center;justify-content:space-between;padding:.7rem 1rem;min-height:44px;text-decoration:none;font-weight:600}
ul.links li a::after{content:"";flex:none;width:.5rem;height:.5rem;border:solid #a4b2a8;border-width:2px 2px 0 0;transform:rotate(45deg);margin-left:.75rem}
ul.links li a:hover{background:#f7faf8}
.pills{display:flex;flex-wrap:wrap;gap:.5rem;margin:0 0 1.25rem}
.pill{display:inline-flex;align-items:center;padding:.55rem 1.1rem;min-height:44px;border-radius:999px;background:#fff;border:1px solid #b9d3c1;font-weight:700;text-decoration:none;box-shadow:var(--shadow)}
.pill:hover{background:var(--brand-soft)}
.pill.main{background:var(--brand);border-color:var(--brand);color:#fff}
.pill.main::after{content:"";width:.45rem;height:.45rem;border:solid currentColor;border-width:2px 2px 0 0;transform:rotate(45deg);margin-left:.6rem}
.pill.main:hover{background:var(--deep)}
.groups{display:grid;gap:1rem;align-items:start}
@media(min-width:44rem){.groups{grid-template-columns:1fr 1fr}}
.group{border-top:.35rem solid var(--brand)}
.group:nth-child(4n+2){border-top-color:#0e7490}
.group:nth-child(4n+3){border-top-color:#4f46e5}
.group:nth-child(4n+4){border-top-color:#c2410c}
.group h2{margin:0 0 .15rem;font-size:1.6rem;font-weight:800}
.group h2 a{color:var(--ink)}
.group p{margin:0 0 .85rem}
details summary{cursor:pointer;display:inline-flex;align-items:center;gap:.4rem;min-height:44px;padding:.4rem 1rem;border-radius:999px;background:var(--brand-soft);color:var(--brand);font-weight:700;list-style:none}
details summary::-webkit-details-marker{display:none}
details summary::after{content:"";width:.4rem;height:.4rem;border:solid currentColor;border-width:0 2px 2px 0;transform:translateY(-.1rem) rotate(45deg);margin-left:.2rem}
details[open] summary::after{transform:translateY(.1rem) rotate(225deg)}
details ul.links{margin-top:.75rem;box-shadow:none}
ul.matches{list-style:none;margin:0;padding:0;display:grid;gap:.6rem}
@media(min-width:44rem){main:not(.wide) ul.matches{grid-template-columns:1fr 1fr}}
.match{background:#fff;border:1px solid var(--line);border-radius:.9rem;padding:.65rem .85rem .7rem;box-shadow:var(--shadow)}
.match .side{display:flex;justify-content:space-between;align-items:center;gap:.75rem;padding:.15rem 0}
.match .side>span:first-child{min-width:0}
.match .side>span:last-child{flex:none;min-width:2rem;height:2rem;padding:0 .35rem;display:inline-flex;align-items:center;justify-content:center;border-radius:.5rem;background:#eef2ef;font-variant-numeric:tabular-nums;font-weight:700;font-size:1.05rem}
.match .side>span:last-child:empty{background:transparent;border:1px dashed #d3dcd5}
.match .side>span.win:last-child{background:var(--brand);color:#fff}
.match .label{color:var(--muted);font-size:.78rem;font-weight:600;margin-bottom:.35rem;padding-bottom:.4rem;border-bottom:1px solid #edf1ee}
.match .note{color:var(--muted);font-size:.8rem;margin-top:.35rem}
.win{font-weight:700}
.ph{font-style:italic;color:#6b766f}
.notice{background:#fff8e6;color:#3d2c00;border:1px solid #f4dfa6;border-left:.3rem solid #d99a06;border-radius:.6rem;padding:.6rem .85rem;margin:.5rem 0}
.notice .muted{color:#7a5d12}
.notices{margin:.75rem 0}
.match .notice{font-size:.85rem;margin:.5rem 0 0}
.badge{display:inline-block;background:#fdf1d6;color:#5c4200;border-radius:999px;padding:0 .5rem;font-size:.78rem;font-weight:700}
ol.placings{list-style:none;margin:0;padding:0;background:#fff;border:1px solid var(--line);border-radius:1rem;overflow:hidden;box-shadow:var(--shadow)}
ol.placings li{display:flex;align-items:center;gap:.85rem;padding:.6rem 1rem;font-weight:600}
ol.placings li+li{border-top:1px solid #edf1ee}
ol.placings .pos{min-width:2.6rem;text-align:center;font-weight:800;font-size:.85rem;color:var(--muted);background:#eef2ef;border-radius:999px;padding:.2rem 0}
ol.placings li:nth-child(1) .pos{background:#f6d365;color:#4a3700}
ol.placings li:nth-child(2) .pos{background:#dfe4e8;color:#30383f}
ol.placings li:nth-child(3) .pos{background:#e9b98f;color:#4a2508}
.cols{display:grid;gap:1rem}
.cols h2{margin-top:.5rem}
@media(min-width:44rem){.cols{grid-template-columns:repeat(3,1fr)}.cols>section{background:#e9eee9;border-radius:1rem;padding:.25rem .75rem .75rem}}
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
