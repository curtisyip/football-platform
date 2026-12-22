import { describe, expect, it } from "vitest";
import { toCsv } from "./csv.js";

describe("toCsv (K1; decision 0016)", () => {
  it("quotes commas, quotes and line breaks, and ends lines with CRLF after a BOM", () => {
    expect(
      toCsv([
        ["Team", "Goals"],
        ['Kauri "Park", U10', 3],
        ["Two\nlines", null],
      ]),
    ).toBe('\uFEFFTeam,Goals\r\n"Kauri ""Park"", U10",3\r\n"Two\nlines",\r\n');
  });

  it("keeps a text cell that looks like a formula from running as one", () => {
    expect(toCsv([["=HYPERLINK(1)", "+1", "-2", "@x", "Waitākere"]])).toBe(
      "\uFEFF'=HYPERLINK(1),'+1,'-2,'@x,Waitākere\r\n",
    );
  });

  it("writes negative numbers as numbers", () => {
    expect(toCsv([[-3, 0]])).toBe("\uFEFF-3,0\r\n");
  });
});
