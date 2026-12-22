import { groupFinalTemplate, poolsCupPlateTemplate } from "@football/engine";
import { describe, expect, it } from "vitest";
import { fromDraft, nextCode, sourceOptions, toDraft } from "./structure";

// The stage builder's working copy (B2; decision 0012 §6).

describe("the stage builder's draft", () => {
  it("gives back the structure it was made from, with nothing to fix", () => {
    for (const structure of [poolsCupPlateTemplate(), groupFinalTemplate(6)]) {
      const { structure: back, problems } = fromDraft(toDraft(structure));
      expect(problems).toEqual([]);
      expect(back).toEqual(JSON.parse(JSON.stringify(structure)));
    }
  });

  it("makes codes that are not used yet", () => {
    const draft = toDraft(groupFinalTemplate(4));
    expect(nextCode(draft, "group")).toBe("B");
    expect(nextCode(draft, "match")).toBe("M1");
    expect(nextCode(draft, "stage")).toBe("S1");
  });

  it("asks for every place still to choose, before the engine's checks", () => {
    const draft = toDraft(groupFinalTemplate(4));
    draft.stages[1]!.groups.push({
      code: "B",
      name: "Playoff",
      size: 2,
      rounds: 1,
      slots: [null, null],
    });
    draft.stages[1]!.matches[0]!.away = null;
    draft.placings.push({ position: 5, source: null });
    expect(fromDraft(draft).problems).toEqual([
      "Choose who fills place 1 in Playoff.",
      "Choose who fills place 2 in Playoff.",
      "Choose both sides of Final.",
      "Choose who finishes 5th.",
    ]);
  });

  it("names a blank stage, group or match", () => {
    const draft = toDraft(groupFinalTemplate(4));
    draft.stages[1]!.name = " ";
    draft.stages[1]!.matches[0]!.label = "";
    expect(fromDraft(draft).problems).toEqual([
      "Every stage needs a name.",
      "Every match needs a name.",
    ]);
  });

  it("offers a group only what earlier stages decide, and a match its own stage too", () => {
    const draft = toDraft(groupFinalTemplate(3));
    // A group in the final's stage takes only Pool A's places: the final is not before it.
    expect(sourceOptions(draft, 1, null).map((o) => o.label)).toEqual([
      "1st in Pool A",
      "2nd in Pool A",
      "3rd in Pool A",
    ]);
    expect(sourceOptions(draft, 0, null)).toEqual([]);
    // Final placings can take anything.
    expect(sourceOptions(draft, 2, null).map((o) => o.label)).toEqual([
      "1st in Pool A",
      "2nd in Pool A",
      "3rd in Pool A",
      "Winner Final",
      "Loser Final",
    ]);
    // A second match in the final's stage can take the final's result.
    expect(sourceOptions(draft, 1, 1).map((o) => o.label)).toContain("Loser Final");
    expect(sourceOptions(draft, 1, 0).map((o) => o.label)).not.toContain("Loser Final");
  });
});
