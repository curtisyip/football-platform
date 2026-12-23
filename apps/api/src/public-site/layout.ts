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
:root{--deep:#0b3d24;--darker:#072a19;--brand:#17663a;--brand-soft:#e7f3eb;--ink:#142019;--muted:#56635a;--line:#e1e7e2;--bg:#f2f5f2;--gold:#f2c230;--shadow:0 1px 2px rgba(16,40,24,.06),0 2px 8px rgba(16,40,24,.04);--stripes:repeating-linear-gradient(90deg,rgba(255,255,255,.035) 0 3rem,transparent 3rem 6rem)}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;scroll-behavior:smooth}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
body{margin:0;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;color:var(--ink);background:var(--bg)}
a{color:var(--brand);text-underline-offset:2px}
a:focus-visible,summary:focus-visible{outline:3px solid var(--gold);outline-offset:2px;border-radius:.25rem}
.wrap{max-width:72rem;margin:0 auto;padding:0 1rem}
@media(min-width:48rem){.wrap{padding:0 1.5rem}}
header.site{background:var(--darker);color:#fff}
header.site .bar{max-width:72rem;margin:0 auto;padding:.4rem 1rem;display:flex;flex-wrap:wrap;align-items:center;gap:.25rem 1.5rem}
@media(min-width:48rem){header.site .bar{padding:.4rem 1.5rem}}
.brand{color:#fff;text-decoration:none;font-weight:800;display:inline-flex;align-items:center;gap:.55rem;min-height:44px;margin-right:auto}
.brand::before{content:"";width:1.5rem;height:1.5rem;flex:none;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Ccircle cx='12' cy='12' r='11' fill='%23fff'/%3E%3Cpath d='M12 7.2l4.2 3-1.6 4.9H9.4L7.8 10.2z' fill='%230b3d24'/%3E%3Cpath d='M12 1v6.2M16.2 10.2l6.2-1.8M14.6 15.1l3.6 5.6M9.4 15.1l-3.6 5.6M7.8 10.2L1.6 8.4' stroke='%230b3d24' stroke-width='1.3' fill='none'/%3E%3C/svg%3E") center/contain no-repeat}
.menu{display:flex;gap:.25rem;overflow-x:auto;max-width:100%;scrollbar-width:none}
.menu a{color:#d4e8db;text-decoration:none;font-weight:600;font-size:.92rem;padding:.6rem .7rem;white-space:nowrap;border-radius:.5rem}
.menu a:hover,.menu a[aria-current]{color:#fff;background:rgba(255,255,255,.1)}
main.page{max-width:46rem;margin:0 auto;padding:1rem 1rem 3rem;display:block}
main.page.wide{max-width:64rem}
.page h1{font-size:1.85rem;line-height:1.15;margin:.35rem 0 1rem;font-weight:850;letter-spacing:-.015em}
.page h2{font-size:1.15rem;margin:1.9rem 0 .7rem;display:flex;align-items:center;gap:.5rem}
.page h2::before{content:"";width:.3rem;height:1.15em;border-radius:2px;background:var(--gold);flex:none}
.page h2 a{text-decoration:none}
.page h3{font-size:.8rem;margin:1.25rem 0 .5rem;color:var(--muted);text-transform:uppercase;letter-spacing:.06em}
.card{background:#fff;border:1px solid var(--line);border-radius:1rem;padding:1.1rem 1.2rem;box-shadow:var(--shadow)}
.page .card h2::before{display:none}
.card>:first-child{margin-top:0}
.card>:last-child{margin-bottom:0}
.next{background:var(--stripes),linear-gradient(135deg,var(--deep),var(--brand));color:#fff;border:0;padding:1.15rem 1.25rem}
.page .next h2{font-size:.8rem;text-transform:uppercase;letter-spacing:.08em;color:#bfe3cb;margin-bottom:.5rem}
.next p{font-size:1.2rem;line-height:1.55;font-weight:600}
.next strong{display:inline-block;background:var(--gold);color:#241c00;font-size:.85rem;line-height:1.5;border-radius:999px;padding:0 .65rem}
.next .muted{color:#bfe3cb}
.next .badge{background:var(--gold);color:#241c00}
td a,.match a,ol.placings a{text-decoration:none}
td a:hover,.match a:hover,ol.placings a:hover{text-decoration:underline}
.muted{color:var(--muted);font-size:.9rem}
.table{background:#fff;border:1px solid var(--line);border-radius:1rem;overflow:hidden;box-shadow:var(--shadow)}
table{width:100%;border-collapse:collapse}
th,td{padding:.6rem;border-bottom:1px solid #edf1ee;text-align:left}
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
.site-foot{background:var(--darker);color:#b9d2c2;font-size:.92rem;padding:3rem 0 1.5rem}
.foot-cols{display:flex;flex-wrap:wrap;gap:2rem 3rem}
.foot-cols>*{flex:1 1 10rem}
.foot-cols>:first-child{flex:2 1 16rem}
.site-foot h2{font-size:.78rem;text-transform:uppercase;letter-spacing:.1em;color:#fff;margin:0 0 .75rem}
.site-foot p{margin:0 0 .4rem}
.site-foot ul{list-style:none;margin:0;padding:0}
.site-foot li a{display:inline-block;padding:.3rem 0}
.site-foot a{color:#e3f1e8;text-decoration:none}
.site-foot a:hover{text-decoration:underline}
.foot-name{font-size:1.2rem;font-weight:800;color:#fff}
.foot-base{margin-top:2.5rem;padding-top:1.25rem;border-top:1px solid rgba(255,255,255,.12);font-size:.85rem}
.foot-base .refresh{margin-left:.35rem;padding:.35rem .9rem;border-radius:999px;border:1px solid rgba(255,255,255,.3);font-weight:600}
nav.crumbs{font-size:.85rem;margin:.75rem 0 .1rem}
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
ul.matches{list-style:none;margin:0;padding:0;display:grid;gap:.6rem}
@media(min-width:44rem){main.page:not(.wide) ul.matches{grid-template-columns:1fr 1fr}}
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
ol.placings,ul.squad{list-style:none;margin:0;padding:0;background:#fff;border:1px solid var(--line);border-radius:1rem;overflow:hidden;box-shadow:var(--shadow)}
ol.placings li,ul.squad li{display:flex;align-items:center;gap:.85rem;padding:.6rem 1rem;font-weight:600}
ol.placings li+li,ul.squad li+li{border-top:1px solid #edf1ee}
ul.squad .no{min-width:2.2rem;text-align:center;font-weight:800;font-size:.85rem;color:#fff;background:var(--brand);border-radius:.4rem;padding:.15rem 0}
ul.squad .no:empty{background:#eef2ef}
ol.placings .pos{min-width:2.6rem;text-align:center;font-weight:800;font-size:.85rem;color:var(--muted);background:#eef2ef;border-radius:999px;padding:.2rem 0}
ol.placings li:nth-child(1) .pos{background:#f6d365;color:#4a3700}
ol.placings li:nth-child(2) .pos{background:#dfe4e8;color:#30383f}
ol.placings li:nth-child(3) .pos{background:#e9b98f;color:#4a2508}
.cols{display:grid;gap:1rem}
.page .cols h2{margin-top:.5rem}
@media(min-width:44rem){.cols{grid-template-columns:repeat(3,1fr)}.cols>section{background:#e9eee9;border-radius:1rem;padding:.25rem .75rem .75rem}}
.hide-sm{display:none}
@media(min-width:30rem){.hide-sm{display:table-cell}}
`);

// Only the home page has the hero, the figures and the full-width sections (decision 0017):
// other pages stay within one round trip on weak signal (N1).
export const HOME_STYLES = new SafeHtml(`
.hero{position:relative;overflow:hidden;color:#fff;background:var(--stripes),linear-gradient(135deg,var(--deep),var(--brand));display:flex;align-items:flex-end;min-height:24rem}
@media(min-width:48rem){.hero{min-height:min(72vh,38rem)}}
.hero::before{content:"";position:absolute;right:-5rem;top:50%;width:16rem;height:16rem;margin-top:-8rem;border:2px solid rgba(255,255,255,.12);border-radius:50%}
.hero.has-media::before{display:none}
.hero-media{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.hero-video{display:none}
@media(min-width:64rem) and (prefers-reduced-motion:no-preference){.hero-video{display:block}}
.hero.has-media::after{content:"";position:absolute;inset:0;background:linear-gradient(to top,rgba(5,26,15,.9),rgba(5,26,15,.45) 55%,rgba(5,26,15,.25))}
.hero-in{position:relative;z-index:1;width:100%;padding-top:3rem;padding-bottom:4.5rem}
.hero h1{font-size:clamp(2.1rem,6vw,3.75rem);line-height:1.05;margin:.4rem 0 .75rem;font-weight:850;letter-spacing:-.02em;max-width:44rem;text-shadow:0 2px 16px rgba(0,0,0,.25)}
.hero .lede{font-size:1.1rem;margin:0 0 1.5rem;color:#e3f1e8;max-width:40rem}
.eyebrow{margin:0;font-size:.8rem;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:var(--brand)}
.hero .eyebrow{display:inline-block;color:#241c00;background:var(--gold);border-radius:999px;padding:.2rem .75rem;letter-spacing:.06em}
.cta{display:flex;flex-wrap:wrap;gap:.75rem;margin:0}
.btn{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:.7rem 1.4rem;border-radius:999px;font-weight:700;text-decoration:none;border:2px solid transparent}
.btn.primary{background:var(--gold);color:#241c00}
.btn.primary:hover{background:#ffd54a}
.btn.ghost{color:#fff;border-color:rgba(255,255,255,.7)}
.btn.ghost:hover{background:rgba(255,255,255,.12)}
.btn.outline{color:var(--brand);border-color:var(--brand);background:#fff}
.btn.outline:hover{background:var(--brand-soft)}
.stats{list-style:none;margin:-2.5rem 0 0;padding:0;position:relative;z-index:2;display:grid;grid-template-columns:1fr 1fr;background:#fff;border-radius:1rem;box-shadow:0 8px 30px rgba(16,40,24,.12);overflow:hidden}
@media(min-width:48rem){.stats{grid-template-columns:repeat(4,1fr)}}
.stats li{padding:1.1rem 1rem;text-align:center;border-top:1px solid var(--line)}
.stats li:nth-child(-n+2){border-top:0}
.stats li:nth-child(even){border-left:1px solid var(--line)}
@media(min-width:48rem){.stats li{border-top:0}.stats li+li{border-left:1px solid var(--line)}}
.stats strong{display:block;font-size:2.1rem;line-height:1.1;font-weight:850;color:var(--brand)}
.stats span{font-size:.78rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}
.band{padding:3rem 0}
@media(min-width:48rem){.band{padding:4.5rem 0}}
.band.alt{background:#fff}
.sec-head{margin-bottom:1.5rem}
.sec-head h2{font-size:clamp(1.6rem,3.5vw,2.25rem);line-height:1.15;margin:.3rem 0 0;font-weight:850;letter-spacing:-.015em}
.band h3{font-size:1.1rem;margin:0 0 .75rem}
.g2,.g3,.g4{display:grid;gap:1.25rem;align-items:start}
@media(min-width:48rem){.g2{grid-template-columns:1fr 1fr;gap:2rem}.g3.n2{grid-template-columns:repeat(2,1fr)}.g3.n3{grid-template-columns:repeat(3,1fr)}}
.g3{align-items:stretch}
@media(min-width:34rem){.g4.n2,.g4.n4{grid-template-columns:repeat(2,1fr)}}
@media(min-width:48rem){.g4.n3{grid-template-columns:repeat(3,1fr)}}
@media(min-width:64rem){.g4.n4{grid-template-columns:repeat(4,1fr)}}
@media(min-width:44rem){.spread.n2 ul.matches,.spread.n4 ul.matches{grid-template-columns:1fr 1fr}.spread.n3 ul.matches{grid-template-columns:repeat(3,1fr)}}
@media(min-width:64rem){.spread.n4 ul.matches{grid-template-columns:repeat(4,1fr)}}
.about p{font-size:1.05rem;color:#2c3a31;max-width:38rem}
.dates h3{font-size:.8rem;text-transform:uppercase;letter-spacing:.08em;color:var(--muted)}
.dates ul{list-style:none;margin:0;padding:0}
.dates li{display:flex;flex-direction:column;padding:.6rem 0;border-top:1px solid var(--line)}
.dates li:first-child{border-top:0;padding-top:0}
.dates li strong{color:var(--brand)}
.more{margin:1.75rem 0 0;text-align:center}
.venue h3{margin-bottom:.35rem}
.venue p{margin:.25rem 0}
.map{display:inline-flex;align-items:center;min-height:44px;font-weight:700;text-decoration:none}
.map::after{content:"";width:.45rem;height:.45rem;border:solid currentColor;border-width:2px 2px 0 0;transform:rotate(45deg);margin-left:.5rem}
.contact{background:var(--stripes),linear-gradient(135deg,var(--deep),var(--brand));color:#fff}
.contact .eyebrow{color:var(--gold)}
.contact h2{font-size:clamp(1.5rem,3vw,2rem);margin:.3rem 0 .4rem;font-weight:850}
.contact p{margin:0;color:#d4e8db}
.contact-in{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:1.25rem}
.contact .btn{word-break:break-all}
.group{border-top:.35rem solid var(--brand)}
.group:nth-child(4n+2){border-top-color:#0e7490}
.group:nth-child(4n+3){border-top-color:#4f46e5}
.group:nth-child(4n+4){border-top-color:#c2410c}
.group h3{margin:0 0 .15rem;font-size:1.75rem;font-weight:850}
.group h3 a{color:var(--ink);text-decoration:none}
.group p{margin:0 0 .85rem}
details summary{cursor:pointer;display:inline-flex;align-items:center;gap:.4rem;min-height:44px;padding:.4rem 1rem;border-radius:999px;background:var(--brand-soft);color:var(--brand);font-weight:700;list-style:none}
details summary::-webkit-details-marker{display:none}
details summary::after{content:"";width:.4rem;height:.4rem;border:solid currentColor;border-width:0 2px 2px 0;transform:translateY(-.1rem) rotate(45deg);margin-left:.2rem}
details[open] summary::after{transform:translateY(.1rem) rotate(225deg)}
details ul.links{margin-top:.75rem;box-shadow:none}
main>.wrap>.notices{margin:1.5rem 0 0}
`);

export function renderPage(meta: PageMeta, body: SafeHtml, extraStyles?: SafeHtml): string {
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
<style>${STYLES}${extraStyles ?? ""}</style>
</head>
<body>
${body}
</body>
</html>
`.value;
}
