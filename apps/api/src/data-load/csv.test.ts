import { describe, expect, it } from "vitest";
import { parseCsv } from "./csv.js";

describe("parseCsv", () => {
  it("reads a header and rows, keyed by normalised column names", () => {
    const { header, rows } = parseCsv("Age group,Home goals\r\nU10,3\r\nU11,0\r\n");
    expect(header).toEqual(["age_group", "home_goals"]);
    expect(rows).toEqual([
      { line: 2, values: { age_group: "U10", home_goals: "3" } },
      { line: 3, values: { age_group: "U11", home_goals: "0" } },
    ]);
  });

  it("handles quoted fields with commas, quotes and line breaks", () => {
    const { rows } = parseCsv('team,club\n"Smith, J ""Jr""","Two\nLines"\nnext,row');
    expect(rows[0]?.values).toEqual({ team: 'Smith, J "Jr"', club: "Two\nLines" });
    expect(rows[1]).toEqual({ line: 4, values: { team: "next", club: "row" } });
  });

  it("ignores a byte order mark, blank lines and a missing final newline; trims values", () => {
    const { rows } = parseCsv("\uFEFFa,b\n\n  1 , 2 \n,\n3,4");
    expect(rows.map((r) => r.values)).toEqual([
      { a: "1", b: "2" },
      { a: "3", b: "4" },
    ]);
  });

  it("gives empty strings for missing trailing columns", () => {
    expect(parseCsv("a,b,c\n1").rows[0]?.values).toEqual({ a: "1", b: "", c: "" });
  });
});
