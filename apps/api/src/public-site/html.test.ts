import { describe, expect, it } from "vitest";
import { escapeHtml, html, SafeHtml } from "./html.js";

describe("html", () => {
  it("escapes interpolated strings", () => {
    expect(html`<p>${`<script>alert("x")</script> & 'y'`}</p>`.value).toBe(
      "<p>&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;y&#39;</p>",
    );
  });

  it("escapes values inside attributes", () => {
    expect(html`<meta content="${'" onload="x'}">`.value).toBe(
      '<meta content="&quot; onload=&quot;x">',
    );
  });

  it("does not double-escape nested html", () => {
    const inner = html`<b>${"a&b"}</b>`;
    expect(html`<p>${inner}</p>`.value).toBe("<p><b>a&amp;b</b></p>");
  });

  it("joins arrays and drops null and undefined", () => {
    const list = html`<ul>${["a", "<b>"].map((x) => html`<li>${x}</li>`)}${null}${undefined}</ul>`;
    expect(list.value).toBe("<ul><li>a</li><li>&lt;b&gt;</li></ul>");
  });

  it("renders numbers", () => {
    expect(html`${0}–${3}`.value).toBe("0–3");
  });

  it("exposes escapeHtml and SafeHtml for callers", () => {
    expect(escapeHtml("<")).toBe("&lt;");
    expect(String(new SafeHtml("<i>"))).toBe("<i>");
  });
});
