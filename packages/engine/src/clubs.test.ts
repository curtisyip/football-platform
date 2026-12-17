import { describe, expect, it } from "vitest";
import { clubCompareKey, clubNameKey, findSimilarClubs } from "./clubs.js";

const club = (name: string) => ({ id: name, name });

describe("clubNameKey (C3)", () => {
  it("ignores case, outer spaces and repeated spaces", () => {
    expect(clubNameKey("  Eastern   Suburbs AFC ")).toBe("eastern suburbs afc");
  });
});

describe("clubCompareKey", () => {
  it("drops accents, punctuation and filler words", () => {
    expect(clubCompareKey("Ōtāhuhu F.C.")).toBe("otahuhu");
    expect(clubCompareKey("The Ponsonby Association Football Club Inc.")).toBe("ponsonby");
    expect(clubCompareKey("Glenfield Rovers")).toBe("glenfield rovers");
  });
});

describe("findSimilarClubs (C3, rule 6: warn, don't block)", () => {
  const existing = [
    club("Eastern Suburbs AFC"),
    club("Western Springs AFC"),
    club("Ōtāhuhu United"),
    club("Bay Olympic"),
    club("Fencibles United"),
  ];

  it("flags the same club written differently", () => {
    expect(findSimilarClubs("Eastern Suburbs", existing)).toEqual([club("Eastern Suburbs AFC")]);
    expect(findSimilarClubs("Western Springs F.C.", existing)).toEqual([
      club("Western Springs AFC"),
    ]);
    expect(findSimilarClubs("Otahuhu United", existing)).toEqual([club("Ōtāhuhu United")]);
  });

  it("flags small typos", () => {
    expect(findSimilarClubs("Esatern Suburbs", existing)).toEqual([club("Eastern Suburbs AFC")]);
    expect(findSimilarClubs("Bay Olympik", existing)).toEqual([club("Bay Olympic")]);
  });

  it("does not flag an exact match, which reuses the club", () => {
    expect(findSimilarClubs("  eastern suburbs afc ", existing)).toEqual([]);
  });

  it("does not flag genuinely different clubs", () => {
    expect(findSimilarClubs("Eastern Rangers", existing)).toEqual([]);
    expect(findSimilarClubs("Fencibles", existing)).toEqual([]);
    expect(findSimilarClubs("Bay", existing)).toEqual([]);
  });

  it("does not treat very short names a letter apart as alike", () => {
    expect(findSimilarClubs("Club A", [club("Club B")])).toEqual([]);
    expect(findSimilarClubs("Club A", [club("A FC")])).toHaveLength(1);
  });

  it("does not flag names made only of filler words", () => {
    expect(findSimilarClubs("FC", [club("AFC")])).toEqual([]);
  });

  it("is stricter for short names: one letter apart, not two", () => {
    expect(findSimilarClubs("Onehunga", [club("Onehungo")])).toHaveLength(1);
    expect(findSimilarClubs("Manurewa", [club("Manukau")])).toEqual([]);
    expect(findSimilarClubs("Bucks", [club("Ducks")])).toHaveLength(1);
    expect(findSimilarClubs("Bucks", [club("Docks")])).toEqual([]);
  });
});
