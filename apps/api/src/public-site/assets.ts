import { createHash } from "node:crypto";
import { THEMES, type ThemeName } from "@football/schemas";

/**
 * The public site's one stylesheet (J10; decision 0019), served from a path with its own
 * hash so browsers and the CDN keep it for a year and every page shares it. Each page
 * inlines only its theme's colours (themeStyle), so pages stay small on weak signal (N1).
 *
 * Layout after the Cup Manager event sites: a white header, a dark page head with the
 * title in a box, counters and progress by day, match cards with dark team rows and the
 * winner's score highlighted, and dark group tables. Colours come from the theme.
 */
const FONT_LATIN =
  "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD";
const FONT_EXT =
  "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF";
const fontFaces = [700, 800]
  .flatMap((w) => [
    `@font-face{font-family:Display;font-weight:${w};font-display:swap;src:url(/static/fonts/barlow-condensed-${w}.woff2) format("woff2");unicode-range:${FONT_LATIN}}`,
    `@font-face{font-family:Display;font-weight:${w};font-display:swap;src:url(/static/fonts/barlow-condensed-ext-${w}.woff2) format("woff2");unicode-range:${FONT_EXT}}`,
  ])
  .join("\n");

export const SITE_CSS = `${fontFaces}
:root{--ink:#141a22;--muted:#5a6472;--line:#e3e7ec;--bg:#f4f5f7;--card:#fff;--display:Display,"Arial Narrow","Roboto Condensed",sans-serif-condensed,system-ui,sans-serif;--shadow:0 1px 2px rgba(16,24,40,.06),0 2px 8px rgba(16,24,40,.05)}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;scroll-behavior:smooth}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
body{margin:0;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;color:var(--ink);background:var(--bg)}
a{color:var(--brand);text-underline-offset:2px}
a:focus-visible,summary:focus-visible,button:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid var(--accent);outline-offset:2px;border-radius:.25rem}
.wrap{max-width:72rem;margin:0 auto;padding:0 1rem}
@media(min-width:48rem){.wrap{padding:0 1.5rem}}
.display,h1,h2,.brand,.menu a{font-family:var(--display)}
/* Header */
header.site{background:#fff;border-bottom:1px solid var(--line);position:relative;z-index:3}
header.site .bar{max-width:72rem;margin:0 auto;padding:.35rem 1rem;display:flex;flex-wrap:wrap;align-items:center;gap:.25rem 1rem}
@media(min-width:48rem){header.site .bar{padding:.5rem 1.5rem}}
.brand{color:var(--deep);text-decoration:none;font-weight:800;font-size:1.3rem;letter-spacing:.01em;display:inline-flex;align-items:center;gap:.55rem;min-height:44px;margin-right:auto;line-height:1.1}
.brand::before{content:"";width:1.6rem;height:1.6rem;flex:none;border-radius:50%;background:var(--deep) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M12 7.2l4.2 3-1.6 4.9H9.4L7.8 10.2z' fill='%23fff'/%3E%3Cpath d='M12 1v6.2M16.2 10.2l6.2-1.8M14.6 15.1l3.6 5.6M9.4 15.1l-3.6 5.6M7.8 10.2L1.6 8.4' stroke='%23fff' stroke-width='1.4' fill='none'/%3E%3C/svg%3E") center/80% no-repeat}
.menu{display:flex;gap:.15rem;overflow-x:auto;max-width:100%;scrollbar-width:none}
.menu a{color:var(--ink);text-decoration:none;font-weight:700;font-size:1rem;letter-spacing:.04em;text-transform:uppercase;padding:.6rem .7rem;white-space:nowrap;border-bottom:3px solid transparent}
.menu a:hover{color:var(--brand)}
.menu a[aria-current]{border-bottom-color:var(--accent);color:var(--deep)}
/* Page head: a dark band, the tournament photo behind it when there is one */
.pagehead{position:relative;color:#fff;background:linear-gradient(135deg,var(--deep),var(--darker));overflow:hidden}
.pagehead.has-media{background-size:cover;background-position:center}
.pagehead.has-media::before{content:"";position:absolute;inset:0;background:linear-gradient(to bottom,rgba(10,14,22,.55),rgba(10,14,22,.75))}
.pagehead .wrap{position:relative;padding-top:.75rem;padding-bottom:2.25rem;text-align:center}
.crumbs{text-align:left;font-size:.75rem;font-weight:700;letter-spacing:.1em;text-transform:uppercase;margin-bottom:1rem}
.crumbs a{color:#fff;opacity:.85;text-decoration:none;border-bottom:1px solid rgba(255,255,255,.5)}
.crumbs .sep{opacity:.6;margin:0 .45rem}
.titlebox{display:inline-block;background:rgba(10,14,22,.55);border-left:.35rem solid var(--accent);border-radius:.35rem;padding:.55rem 1.5rem .7rem;max-width:100%}
.titlebox h1{margin:0;font-size:clamp(2.2rem,7vw,4.25rem);line-height:1;font-weight:800;text-transform:uppercase;letter-spacing:.01em;overflow-wrap:anywhere}
.titlebox .sub{margin:.35rem 0 0;font-size:.75rem;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:var(--accent)}
.headpills{display:flex;flex-wrap:wrap;justify-content:center;gap:.5rem;margin-top:1.25rem}
.headpills a{display:inline-flex;align-items:center;min-height:44px;padding:.45rem 1.15rem;border-radius:999px;background:var(--accent);color:var(--accent-ink);font-family:var(--display);font-weight:800;font-size:1.05rem;letter-spacing:.03em;text-transform:uppercase;text-decoration:none}
.headpills a.ghost{background:rgba(255,255,255,.12);color:#fff;border:1px solid rgba(255,255,255,.4)}
/* Counters and progress */
.counters{background:var(--darker);color:#fff}
.counters ul{list-style:none;margin:0 auto;padding:.85rem 1rem;max-width:72rem;display:flex;flex-wrap:wrap;justify-content:space-around;gap:.5rem 1.5rem}
.counters li{text-align:center;min-width:5rem}
.counters strong{display:block;font-family:var(--display);font-size:2rem;line-height:1;font-weight:800}
.counters span{font-size:.7rem;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:var(--accent)}
.progress{background:#fff;border-bottom:1px solid var(--line)}
.progress .wrap{padding-top:1.1rem;padding-bottom:1.1rem}
.progress h2{margin:0;text-align:center;font-size:1.6rem;line-height:1;font-weight:800;text-transform:uppercase}
.progress h2 span{display:block;font-family:system-ui,sans-serif;font-size:.72rem;letter-spacing:.16em;color:var(--muted);margin-top:.25rem}
.days{display:flex;gap:.35rem;margin-top:.85rem}
.day{flex:1 1 0;min-width:0}
.day .bar{height:.5rem;border-radius:999px;background:var(--line);overflow:hidden}
.day .bar i{display:block;height:100%;background:var(--accent)}
.day b{display:block;font-family:var(--display);font-size:1.15rem;line-height:1.1;margin-top:.35rem}
.day small{font-size:.7rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}
/* Content */
main.page{max-width:72rem;margin:0 auto;padding:1.25rem 1rem 3rem;display:block}
@media(min-width:48rem){main.page{padding:1.75rem 1.5rem 3.5rem}}
.narrow{max-width:46rem;margin-left:auto;margin-right:auto}
.page h2,.sec h2{font-size:1.75rem;line-height:1.1;font-weight:800;text-transform:uppercase;margin:2rem 0 .85rem;letter-spacing:.01em}
.page h2:first-child{margin-top:.25rem}
.page h2 a{color:inherit;text-decoration:none}
.page h2 a:hover{color:var(--brand)}
.page h3{font-size:.8rem;margin:1.25rem 0 .55rem;color:var(--muted);text-transform:uppercase;letter-spacing:.08em}
.muted{color:var(--muted);font-size:.9rem}
.card{background:var(--card);border:1px solid var(--line);border-radius:.75rem;padding:1.1rem 1.2rem;box-shadow:var(--shadow)}
.card>:first-child{margin-top:0}
.card>:last-child{margin-bottom:0}
.badge{display:inline-block;background:#fdf1d6;color:#5c4200;border-radius:999px;padding:0 .5rem;font-size:.78rem;font-weight:700}
.notice{background:#fff8e6;color:#3d2c00;border:1px solid #f4dfa6;border-left:.3rem solid #d99a06;border-radius:.6rem;padding:.6rem .85rem;margin:.5rem 0}
.notice .muted{color:#7a5d12}
.notices{margin:0 0 1rem}
.ph{font-style:italic;opacity:.8}
ul.plain{list-style:none;margin:0;padding:0}
ul.links{background:#fff;border:1px solid var(--line);border-radius:.75rem;overflow:hidden;box-shadow:var(--shadow)}
ul.links li+li{border-top:1px solid var(--line)}
ul.links li a{display:flex;align-items:center;justify-content:space-between;padding:.7rem 1rem;min-height:44px;text-decoration:none;font-weight:600}
ul.links li a::after{content:"";flex:none;width:.5rem;height:.5rem;border:solid #9aa4b1;border-width:2px 2px 0 0;transform:rotate(45deg);margin-left:.75rem}
ul.links li a:hover{background:var(--soft)}
/* Club badge: a logo, or the club's initials */
.crest{flex:none;width:2.4rem;align-self:stretch;display:flex;align-items:center;justify-content:center;background:#fff;color:var(--deep);font-family:var(--display);font-weight:800;font-size:.95rem;letter-spacing:.02em}
.crest img{width:1.9rem;height:1.9rem;object-fit:contain}
/* Match cards */
ul.matches{list-style:none;margin:0;padding:0;display:grid;gap:1.15rem .9rem}
@media(min-width:44rem){ul.matches{grid-template-columns:1fr 1fr}.one ul.matches{grid-template-columns:1fr}}
.match{position:relative;background:#fff;border:2px solid var(--deep);border-radius:.6rem;box-shadow:var(--shadow);margin-top:.35rem}
.match .tags{position:absolute;top:-.8rem;right:.6rem;display:flex;gap:.3rem;z-index:1}
.tag{display:inline-flex;align-items:center;gap:.25rem;background:var(--deep);color:#fff;border:2px solid var(--accent);border-radius:.3rem;padding:0 .4rem;font-size:.72rem;font-weight:800;line-height:1.35;font-variant-numeric:tabular-nums;white-space:nowrap}
.tag.done::before{content:"";width:.5rem;height:.28rem;border:solid currentColor;border-width:0 0 2px 2px;transform:translateY(-.08rem) rotate(-45deg)}
.tag.live{background:var(--accent);color:var(--accent-ink)}
.tag.warn{background:#fff8e6;color:#5c4200;border-color:#d99a06}
.match .side{display:flex;align-items:stretch;background:var(--deep);color:#fff;min-height:2.85rem}
.match .side:first-of-type{border-radius:.35rem .35rem 0 0;overflow:hidden}
.match .side+.side{border-top:1px solid rgba(255,255,255,.12)}
.match .nm{flex:1;min-width:0;display:flex;align-items:center;padding:.3rem .75rem;font-family:var(--display);font-weight:700;font-size:1.2rem;line-height:1.1;text-transform:uppercase;letter-spacing:.02em;opacity:.78}
.match .nm a,.match .nm .ph{color:#fff;text-decoration:none;overflow-wrap:anywhere}
.match .nm a:hover{text-decoration:underline}
.match .side.win .nm{opacity:1}
.match .sc{flex:none;width:3.2rem;display:flex;align-items:center;justify-content:center;font-family:var(--display);font-weight:800;font-size:1.65rem;background:rgba(255,255,255,.12);font-variant-numeric:tabular-nums}
.match .side.win .sc{background:var(--accent);color:var(--accent-ink)}
.match .meta{display:flex;flex-wrap:wrap;justify-content:space-between;gap:.15rem .75rem;padding:.45rem .75rem;font-size:.82rem;color:var(--muted);background:#f7f8fa;border-radius:0 0 .45rem .45rem}
.match .meta span{display:inline-flex;align-items:center;gap:.3rem}
.match .note{padding:.4rem .75rem 0;font-size:.82rem;font-weight:600;color:var(--ink)}
.match .notice{margin:.45rem .6rem .55rem;font-size:.85rem}
.match .meta s{opacity:.8}
/* Group tables */
.table{border-radius:.6rem;overflow:hidden;box-shadow:0 4px 14px rgba(16,24,40,.12);border:2px solid var(--deep);background:var(--deep)}
table{width:100%;border-collapse:collapse}
.table th,.table td{padding:.55rem .5rem;text-align:left;color:#fff}
.table thead th{background:var(--deep);font-family:var(--display);font-size:1.05rem;font-weight:800;letter-spacing:.03em;text-transform:uppercase;color:var(--accent)}
.table thead th.grp{color:#fff;font-size:1.25rem}
.table tbody tr{border-top:1px solid rgba(255,255,255,.12)}
.table td.pos{width:2.4rem;text-align:center;font-weight:800;background:rgba(255,255,255,.06)}
.table td.tm{font-family:var(--display);font-weight:700;font-size:1.15rem;text-transform:uppercase;letter-spacing:.02em;line-height:1.15}
.table td.tm a{color:#fff;text-decoration:none}
.table td.tm a:hover{text-decoration:underline}
.table .n{text-align:right;font-variant-numeric:tabular-nums}
.table th.pts,.table td.pts{background:var(--accent);color:var(--accent-ink);text-align:center;font-family:var(--display);font-weight:800;font-size:1.25rem;width:3rem}
.table tr.me td{background:rgba(255,255,255,.14)}
.table tr.me td.pts{background:var(--accent)}
.table td.gd{color:rgba(255,255,255,.7);font-size:.85rem}
.table td a{color:#fff}
.table th.grp a{color:#fff;text-decoration:none}
.table th.grp a:hover{text-decoration:underline}
.grp-sec{margin-bottom:1.5rem}
.sortorder{font-size:.82rem;color:var(--muted);margin:.45rem 0 0}
.sortorder b{color:var(--ink)}
.hide-sm{display:none}
@media(min-width:30rem){.hide-sm{display:table-cell}}
/* Category bars (age groups) and stage links */
.bars{list-style:none;margin:0;padding:0;display:grid;gap:.55rem}
@media(min-width:40rem){.bars{grid-template-columns:1fr 1fr}}
.bars a{display:flex;align-items:center;justify-content:space-between;gap:1rem;min-height:3rem;padding:.4rem 1.1rem;border-radius:999px;background:var(--deep);color:#fff;text-decoration:none;font-family:var(--display);font-weight:800;font-size:1.35rem;text-transform:uppercase;letter-spacing:.02em;box-shadow:var(--shadow)}
.bars a span{font-size:1.05rem;color:var(--accent)}
.bars a:hover{background:var(--brand)}
.stages{margin:1.5rem auto 0;text-align:center;max-width:24rem}
.stages p{margin:0 0 .6rem;font-family:var(--display);font-weight:800;font-size:1.4rem;text-transform:uppercase}
.stages a{display:inline-flex;align-items:center;min-height:44px;padding:.4rem 1.2rem;margin:.2rem;border-radius:999px;background:var(--accent);color:var(--accent-ink);font-family:var(--display);font-weight:800;font-size:1.1rem;text-transform:uppercase;text-decoration:none}
/* Placings, squad and the next match */
ol.placings,ul.squad{list-style:none;margin:0;padding:0;background:#fff;border:1px solid var(--line);border-radius:.75rem;overflow:hidden;box-shadow:var(--shadow)}
ol.placings li,ul.squad li{display:flex;align-items:center;gap:.85rem;padding:.6rem 1rem;font-weight:600}
ol.placings li+li,ul.squad li+li{border-top:1px solid var(--line)}
ol.placings a{text-decoration:none}
ul.squad .no{min-width:2.2rem;text-align:center;font-weight:800;font-size:.85rem;color:#fff;background:var(--deep);border-radius:999px;padding:.15rem 0}
ul.squad .no:empty{background:var(--line)}
ol.placings .pos{min-width:2.6rem;text-align:center;font-weight:800;font-size:.85rem;color:var(--muted);background:var(--line);border-radius:999px;padding:.2rem 0}
ol.placings li:nth-child(1) .pos{background:#f6d365;color:#4a3700}
ol.placings li:nth-child(2) .pos{background:#dfe4e8;color:#30383f}
ol.placings li:nth-child(3) .pos{background:#e9b98f;color:#4a2508}
.next{background:linear-gradient(135deg,var(--deep),var(--darker));color:#fff;border:0;border-left:.35rem solid var(--accent)}
.next h2{font-size:1rem!important;letter-spacing:.12em!important;color:var(--accent);margin:0 0 .4rem!important}
.next p{font-size:1.15rem;line-height:1.55;font-weight:600}
.next strong{display:inline-block;background:var(--accent);color:var(--accent-ink);font-size:.85rem;line-height:1.5;border-radius:999px;padding:0 .65rem}
.next .muted{color:rgba(255,255,255,.75)}
.record{display:flex;flex-wrap:wrap;justify-content:center;align-items:flex-end;gap:1rem 2.5rem;margin-top:1.25rem}
.record dl{display:flex;gap:1.25rem;margin:0}
.record dl div{text-align:center}
.record dt{font-size:.7rem;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:var(--accent)}
.record dd{margin:0;font-family:var(--display);font-weight:800;font-size:2.4rem;line-height:1}
.form{display:flex;gap:.25rem;align-items:center}
.form b{display:inline-flex;align-items:center;justify-content:center;width:1.7rem;height:1.7rem;border-radius:.3rem;font-family:var(--display);font-weight:800;font-size:1.1rem}
.form .W{background:#3fbf6a;color:#062712}.form .D{background:#cfd6de;color:#1d242c}.form .L{background:#e0525a;color:#fff}
.teamcrest{display:inline-flex;width:4.5rem;height:4.5rem;border-radius:.6rem;background:#fff;color:var(--deep);align-items:center;justify-content:center;font-family:var(--display);font-weight:800;font-size:1.9rem;margin-bottom:.75rem;box-shadow:0 4px 14px rgba(0,0,0,.25)}
.teamcrest img{width:3.6rem;height:3.6rem;object-fit:contain}
.match .meta a{color:inherit;text-decoration:underline;text-decoration-color:var(--line);text-underline-offset:.15em}
.match .meta a:hover{color:var(--brand);text-decoration-color:currentColor}
.filters,.search{display:flex;flex-wrap:wrap;align-items:flex-end;gap:.6rem .75rem;margin:0 0 1rem}
.filters label{display:flex;flex-direction:column;gap:.2rem;font-size:.72rem;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);flex:1 1 9rem;max-width:16rem}
.filters select,.search input{font:inherit;font-size:1rem;min-height:44px;padding:.4rem .6rem;border:1px solid #c4cbd4;border-radius:.45rem;background:#fff;color:var(--ink)}
.search input{flex:1 1 14rem;max-width:28rem}
.band .search{justify-content:center;margin-bottom:1.25rem}
.filters button,.search button{font-family:var(--display);font-weight:800;font-size:1.05rem;letter-spacing:.03em;text-transform:uppercase;min-height:44px;padding:.4rem 1.2rem;border:0;border-radius:999px;background:var(--brand);color:#fff;cursor:pointer}
.filters .clear{align-self:center;color:var(--brand);font-weight:700}
.games{overflow-x:auto;background:var(--deep);border-radius:.6rem;box-shadow:var(--shadow);margin-bottom:1.5rem}
.games table{width:100%;border-collapse:collapse;color:#fff;font-size:.9rem}
.games th{font-family:var(--display);font-weight:800;font-size:.85rem;letter-spacing:.06em;text-transform:uppercase;color:var(--accent);text-align:left;padding:.55rem .5rem;background:var(--darker)}
.games td{padding:.45rem .5rem;border-top:1px solid rgba(255,255,255,.1);vertical-align:middle}
.games tr.live td{background:rgba(255,255,255,.07)}
.games .no,.games .tm{white-space:nowrap;font-variant-numeric:tabular-nums}
.games .no{color:rgba(255,255,255,.65);font-size:.8rem}
.games .tm{font-weight:800}
.games .lb small{display:block;color:rgba(255,255,255,.7)}
.games td.h,.games td.w{font-family:var(--display);font-weight:700;font-size:1.02rem;text-transform:uppercase;letter-spacing:.02em}
.games .t{display:flex;align-items:center;gap:.45rem}
.games td.h .t{flex-direction:row-reverse;text-align:right}
.games td.win{color:var(--accent)}
.games td a{color:inherit;text-decoration:none}
.games td a:hover{text-decoration:underline}
.games .crest{width:1.9rem;height:1.9rem;border-radius:.3rem;font-size:.75rem;align-self:center}
.games .crest img{width:1.5rem;height:1.5rem}
.games td.sc{text-align:center;white-space:nowrap}
.games td.sc a{display:inline-block;min-width:4.2rem;padding:.3rem .55rem;border-radius:.35rem;background:var(--accent);color:var(--accent-ink);font-family:var(--display);font-weight:800;font-size:1.1rem;font-variant-numeric:tabular-nums}
@media(max-width:47.99rem){
.games thead{display:none}
.games table,.games tbody,.games td{display:block}
.games tr{display:grid;grid-template-columns:auto 1fr auto;gap:.3rem .5rem;padding:.6rem .7rem;border-top:1px solid rgba(255,255,255,.12)}
.games tr:first-child{border-top:0}
.games td{border:0;padding:0}
.games td.no{display:none}
.games td.tm,.games td.pi,.games td.lb{grid-row:1;font-size:.78rem;color:rgba(255,255,255,.75)}
.games td.tm{grid-column:1;color:#fff}
.games td.lb{grid-column:2}
.games td.pi{grid-column:3;text-align:right}
.games td.h,.games td.w{grid-column:1/3;font-size:1rem}
.games td.h{grid-row:2}
.games td.w{grid-row:3}
.games td.h .t{flex-direction:row;text-align:left}
.games td.sc{grid-row:2/4;grid-column:3;align-self:center}
.games td.sc a{min-width:3.8rem}
}
.board{display:grid;grid-template-columns:1fr auto 1fr;align-items:start;gap:.75rem;max-width:44rem;margin:1.25rem auto 0;color:#fff}
.board .bt{display:flex;flex-direction:column;align-items:center;text-align:center;gap:.1rem;color:#fff;text-decoration:none;font-family:var(--display);font-weight:800;font-size:1.15rem;text-transform:uppercase;letter-spacing:.02em;line-height:1.15;overflow-wrap:anywhere}
.board a.bt:hover span{text-decoration:underline}
.board .bt.win span{color:var(--accent)}
.board .bs{text-align:center;min-width:6.5rem}
.board .big{margin:0;font-family:var(--display);font-weight:800;font-size:3.4rem;line-height:1;font-variant-numeric:tabular-nums}
.board .big span{margin:0 .2em;opacity:.6}
.board .when{margin:.4rem 0 0;font-size:.85rem;color:rgba(255,255,255,.8)}
.board .when b{display:block;font-size:1.1rem;color:#fff}
.board .state{display:inline-block;margin:.5rem 0 0;padding:.1rem .55rem;border-radius:.3rem;background:var(--accent);color:var(--accent-ink);font-size:.72rem;font-weight:800;letter-spacing:.1em;text-transform:uppercase}
.board .state.postponed,.board .state.cancelled{background:#fff8e6;color:#5c4200}
.where{text-align:center;margin:.85rem 0 0;color:rgba(255,255,255,.85);font-weight:600}
@media(min-width:48rem){.board .bt{font-size:1.5rem}.board .big{font-size:4.5rem}}
.cols{display:grid;gap:1rem}
@media(min-width:44rem){.cols{grid-template-columns:repeat(3,1fr)}.cols ul.matches{grid-template-columns:1fr}}
.cols h2{font-size:1.3rem!important;margin-top:.5rem!important}
/* Footer */
.site-foot{background:var(--darker);color:rgba(255,255,255,.75);font-size:.92rem;padding:3rem 0 1.5rem}
.foot-cols{display:flex;flex-wrap:wrap;gap:2rem 3rem}
.foot-cols>*{flex:1 1 10rem}
.foot-cols>:first-child{flex:2 1 16rem}
.site-foot h2{font-family:var(--display);font-size:1.05rem;text-transform:uppercase;letter-spacing:.08em;color:#fff;margin:0 0 .75rem}
.site-foot p{margin:0 0 .4rem}
.site-foot ul{list-style:none;margin:0;padding:0}
.site-foot li a{display:inline-block;padding:.3rem 0}
.site-foot a{color:#fff;text-decoration:none}
.site-foot a:hover{text-decoration:underline}
.foot-name{font-family:var(--display);font-size:1.5rem;font-weight:800;text-transform:uppercase;color:#fff}
.foot-base{margin-top:2.5rem;padding-top:1.25rem;border-top:1px solid rgba(255,255,255,.14);font-size:.85rem}
.foot-base .refresh{margin-left:.35rem;padding:.35rem .9rem;border-radius:999px;border:1px solid rgba(255,255,255,.35);font-weight:600}
/* Home */
.hero{position:relative;overflow:hidden;color:#fff;background:linear-gradient(135deg,var(--deep),var(--darker));display:flex;align-items:center;min-height:22rem;text-align:center}
@media(min-width:48rem){.hero{min-height:min(70vh,34rem)}}
.hero-media{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.hero-video{display:none}
@media(min-width:64rem) and (prefers-reduced-motion:no-preference){.hero-video{display:block}}
.hero.has-media::after{content:"";position:absolute;inset:0;background:linear-gradient(to bottom,rgba(10,14,22,.45),rgba(10,14,22,.7))}
.hero-in{position:relative;z-index:1;width:100%;padding-top:3rem;padding-bottom:3.5rem}
.hero .titlebox h1{font-size:clamp(2.4rem,8vw,5rem)}
.hero .lede{font-size:1.05rem;margin:1rem auto 0;color:rgba(255,255,255,.9);max-width:40rem}
.eyebrow{margin:0;font-size:.78rem;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:var(--brand)}
.btn{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:.6rem 1.4rem;border-radius:999px;font-family:var(--display);font-weight:800;font-size:1.15rem;letter-spacing:.03em;text-transform:uppercase;text-decoration:none;border:2px solid transparent}
.btn.primary{background:var(--accent);color:var(--accent-ink)}
.btn.ghost{color:#fff;border-color:rgba(255,255,255,.7)}
.btn.ghost:hover{background:rgba(255,255,255,.12)}
.btn.outline{color:var(--deep);border-color:var(--deep);background:#fff}
.btn.outline:hover{background:var(--soft)}
.band{padding:2.75rem 0}
@media(min-width:48rem){.band{padding:4rem 0}}
.band.alt{background:#fff}
.sec-head{margin-bottom:1.5rem;text-align:center}
.sec-head h2{font-size:clamp(1.9rem,4vw,2.6rem);line-height:1.05;margin:.2rem 0 0;font-weight:800;text-transform:uppercase}
.band h3{font-family:var(--display);font-size:1.35rem;text-transform:uppercase;margin:0 0 .85rem}
.g2,.g3{display:grid;gap:1.25rem;align-items:start}
@media(min-width:48rem){.g2{grid-template-columns:1fr 1fr;gap:2rem}.g3.n2{grid-template-columns:repeat(2,1fr)}.g3.n3{grid-template-columns:repeat(3,1fr)}}
.g3{align-items:stretch}
.about p{font-size:1.05rem;max-width:38rem}
.dates h3{font-size:1rem;letter-spacing:.08em;color:var(--muted)}
.dates ul{list-style:none;margin:0;padding:0}
.dates li{display:flex;flex-direction:column;padding:.6rem 0;border-top:1px solid var(--line)}
.dates li:first-child{border-top:0;padding-top:0}
.dates li strong{color:var(--brand)}
.more{margin:1.75rem 0 0;text-align:center}
.venue h3{margin-bottom:.35rem}
.venue p{margin:.25rem 0}
.map{display:inline-flex;align-items:center;min-height:44px;font-weight:700;text-decoration:none}
.map::after{content:"";width:.45rem;height:.45rem;border:solid currentColor;border-width:2px 2px 0 0;transform:rotate(45deg);margin-left:.5rem}
.contact{background:linear-gradient(135deg,var(--deep),var(--darker));color:#fff}
.contact .eyebrow{color:var(--accent)}
.contact h2{font-size:clamp(1.6rem,3vw,2.2rem);margin:.3rem 0 .4rem;font-weight:800;text-transform:uppercase}
.contact p{margin:0;color:rgba(255,255,255,.85)}
.contact-in{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:1.25rem}
.contact .btn{word-break:break-all;text-transform:none;font-family:inherit;font-size:1rem}
details{margin-top:.35rem}
details summary{cursor:pointer;font-weight:700;color:var(--brand);min-height:44px;display:flex;align-items:center}
details ul.links{margin-top:.5rem}
.follow{display:inline-flex;align-items:center;gap:.4rem;min-height:44px;margin-top:1rem;padding:.45rem 1.15rem;border:0;border-radius:999px;background:var(--accent);color:var(--accent-ink);font-family:var(--display);font-weight:800;font-size:1.05rem;letter-spacing:.03em;text-transform:uppercase;cursor:pointer}
.follow::before{content:"☆";font-size:1.1em}
.follow[aria-pressed="true"]{background:rgba(255,255,255,.12);color:#fff;border:1px solid rgba(255,255,255,.5)}
.follow[aria-pressed="true"]::before{content:"★";color:var(--accent)}
.match.mine{border-color:var(--accent);box-shadow:0 0 0 2px var(--accent)}
.games tr.mine td{background:rgba(255,255,255,.08)}
.games tr.mine td:first-child{box-shadow:inset 4px 0 0 var(--accent)}
body.mine-only .games tr:not(.mine){display:none}
@media(max-width:47.99rem){.games tr.mine{background:rgba(255,255,255,.08);box-shadow:inset 4px 0 0 var(--accent)}.games tr.mine td,.games tr.mine td:first-child{background:none;box-shadow:none}}
.mine-only-label{flex-direction:row!important;align-items:center;gap:.5rem!important;align-self:center;min-height:44px;font-size:.85rem!important}
.mine-only-label input{width:1.2rem;height:1.2rem;accent-color:var(--brand)}
ul.myteams{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;justify-content:center;gap:.5rem}
ul.myteams a{display:inline-flex;align-items:center;gap:.35rem;min-height:44px;padding:.45rem 1rem;border-radius:999px;background:var(--deep);color:#fff;font-family:var(--display);font-weight:800;letter-spacing:.02em;text-transform:uppercase;text-decoration:none}
ul.myteams a::before{content:"★";color:var(--accent)}
[hidden]{display:none!important}
.narrow>section+section{margin-top:2.75rem}
.narrow>section .table{margin-bottom:1rem}
.table .muted{color:rgba(255,255,255,.65)}
ul.awards{list-style:none;margin:0 0 .75rem;padding:0;display:grid;gap:.75rem}
@media(min-width:40rem){ul.awards{grid-template-columns:1fr 1fr}}
ul.awards li{background:#fff;border:1px solid var(--line);border-top:4px solid var(--accent);border-radius:.6rem;padding:.75rem .9rem;box-shadow:var(--shadow)}
ul.awards .aw{margin:0 0 .4rem;font-family:var(--display);font-weight:800;font-size:.9rem;letter-spacing:.08em;text-transform:uppercase;color:var(--brand)}
ul.awards .who{display:flex;align-items:center;gap:.6rem;margin:.3rem 0 0;font-weight:700}
ul.awards .who .crest{width:2rem;height:2rem;border:1px solid var(--line);border-radius:.3rem;align-self:center}
ul.awards .who a{color:var(--ink)}
ul.awards .who small{display:block;font-weight:400;color:var(--muted);font-size:.82rem}
ul.goals{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:1fr 1fr;gap:.25rem 1.5rem}
ul.goals li{font-size:.95rem}
ul.goals li.a{text-align:right}
ul.goals .n{color:var(--muted);font-size:.85rem;margin-left:.3rem}
`;

export const SITE_CSS_PATH = `/static/css/site-${createHash("sha256").update(SITE_CSS).digest("hex").slice(0, 12)}.css`;

/** One theme's colours as CSS variables, inlined in each page (J11). */
export function themeStyle(name: ThemeName): string {
  const t = THEMES[name] ?? THEMES.forest;
  return `:root{--deep:${t.deep};--darker:${t.darker};--brand:${t.brand};--soft:${t.soft};--accent:${t.accent};--accent-ink:${t.accentInk}}`;
}

/**
 * The public site's one script (decision 0019), an enhancement only: every page works
 * without it.
 *
 * "Follow my teams" (J4) keeps the followed teams in this browser's localStorage, per
 * tournament, and never sends them anywhere. It highlights their matches, shows them on
 * the home page, and filters the matches table to them.
 *
 * Live refresh (J9): while the page is visible, every 30 seconds it asks the tiny,
 * CDN-cached /version. When that has moved on, it fetches the page again and swaps in
 * everything below the header, keeping the scroll position. It waits while someone is
 * typing or has a list open, and tries again on the next check.
 */
export const SITE_JS = `(function () {
  "use strict";
  var host = document.querySelector("[data-t]");
  if (!host) return;
  var t = host.getAttribute("data-t");
  var key = "follow:" + t;
  function load() {
    try {
      var v = JSON.parse(localStorage.getItem(key) || "[]");
      return Array.isArray(v)
        ? v.filter(function (x) { return x && typeof x.id === "string" && typeof x.name === "string"; })
        : [];
    } catch (e) { return []; }
  }
  function save(v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {} }
  function ids() { return load().map(function (x) { return x.id; }); }
  function each(sel, fn) { Array.prototype.forEach.call(document.querySelectorAll(sel), fn); }
  function paint() {
    var list = load(), mine = ids();
    each("[data-teams]", function (el) {
      var on = el.getAttribute("data-teams").split(" ").some(function (i) { return i && mine.indexOf(i) >= 0; });
      el.classList.toggle("mine", on);
    });
    each("[data-follow]", function (b) {
      var on = mine.indexOf(b.getAttribute("data-follow")) >= 0;
      b.hidden = false;
      b.setAttribute("aria-pressed", on ? "true" : "false");
      b.textContent = on ? "Following" : "Follow this team";
    });
    var box = document.getElementById("my-teams");
    if (box) {
      box.hidden = list.length === 0;
      var ul = box.querySelector("ul");
      ul.textContent = "";
      list.forEach(function (x) {
        var li = document.createElement("li"), a = document.createElement("a");
        a.href = "/t/" + t + "/team/" + x.id;
        a.textContent = x.name;
        li.appendChild(a);
        ul.appendChild(li);
      });
    }
    var only = document.getElementById("mine-only");
    if (only) {
      only.parentNode.hidden = mine.length === 0;
      if (mine.length === 0) only.checked = false;
      document.body.classList.toggle("mine-only", only.checked);
      each(".games", function (g) {
        var sec = g.parentNode;
        sec.hidden = only.checked && !g.querySelector("tr.mine");
      });
    }
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-follow]");
    if (!b) return;
    var id = b.getAttribute("data-follow"), list = load(), i = ids().indexOf(id);
    if (i >= 0) list.splice(i, 1);
    else list.push({ id: id, name: b.getAttribute("data-name") || "" });
    save(list);
    paint();
  });
  document.addEventListener("change", function (e) {
    if (e.target && e.target.id === "mine-only") paint();
  });
  window.addEventListener("storage", function (e) { if (e.key === key) paint(); });

  var shown = host.getAttribute("data-v"), busy = false;
  function settled() {
    var a = document.activeElement;
    return !document.querySelector("details[open]") &&
      !(a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName) && a.type !== "checkbox");
  }
  function swap(text) {
    if (!text || !settled()) return;
    var doc = new DOMParser().parseFromString(text, "text/html");
    var next = doc.querySelector("[data-t]");
    if (!next || next.getAttribute("data-t") !== t) return;
    var v = next.getAttribute("data-v");
    if (!v || v === shown) return;
    var only = document.getElementById("mine-only"), was = !!(only && only.checked);
    var y = window.scrollY, body = document.body;
    Array.prototype.slice.call(body.children).forEach(function (c) { if (c !== host) body.removeChild(c); });
    Array.prototype.slice.call(doc.body.children).forEach(function (c) {
      if (!c.hasAttribute("data-t")) body.appendChild(document.importNode(c, true));
    });
    shown = v;
    host.setAttribute("data-v", v);
    var again = document.getElementById("mine-only");
    if (again && was) again.checked = true;
    window.scrollTo(0, y);
    paint();
  }
  function check() {
    if (busy || document.hidden || !window.fetch || !window.DOMParser) return;
    busy = true;
    fetch("/t/" + t + "/version", { headers: { Accept: "application/json" } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d || d.version === shown) return null;
        return fetch(location.href, { headers: { Accept: "text/html" } })
          .then(function (r) { return r.ok ? r.text() : null; })
          .then(swap);
      })
      .catch(function () {})
      .then(function () { busy = false; });
  }
  setInterval(check, 30000);
  document.addEventListener("visibilitychange", function () { if (!document.hidden) check(); });
  paint();
})();
`;

export const SITE_JS_PATH = `/static/js/site-${createHash("sha256").update(SITE_JS).digest("hex").slice(0, 12)}.js`;
