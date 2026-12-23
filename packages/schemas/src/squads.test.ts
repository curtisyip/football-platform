import { describe, expect, it } from "vitest";
import { accountInputSchema, playerInputSchema } from "./squads.js";

describe("playerInputSchema (P1; decision 0018)", () => {
  it("trims, and turns blank optional fields into null", () => {
    expect(
      playerInputSchema.parse({
        fullName: "  Aroha Smith ",
        birthDate: "2016-04-02",
        shirtNumber: "",
        passportNumber: " ",
        passportExpiry: "",
      }),
    ).toEqual({
      fullName: "Aroha Smith",
      birthDate: "2016-04-02",
      shirtNumber: null,
      passportNumber: null,
      passportExpiry: null,
    });
  });

  it("takes a shirt number typed into a form, from 0 to 99", () => {
    const base = { fullName: "A", birthDate: "2016-01-01" };
    expect(playerInputSchema.parse({ ...base, shirtNumber: "0" }).shirtNumber).toBe(0);
    expect(playerInputSchema.parse({ ...base, shirtNumber: "99" }).shirtNumber).toBe(99);
    expect(playerInputSchema.safeParse({ ...base, shirtNumber: "100" }).success).toBe(false);
    expect(playerInputSchema.safeParse({ ...base, shirtNumber: "7.5" }).success).toBe(false);
  });

  it("needs a name and a birth date, and refuses spaces in a passport number", () => {
    expect(playerInputSchema.safeParse({ fullName: "", birthDate: "2016-01-01" }).success).toBe(
      false,
    );
    expect(playerInputSchema.safeParse({ fullName: "A" }).success).toBe(false);
    expect(
      playerInputSchema.safeParse({
        fullName: "A",
        birthDate: "2016-01-01",
        passportNumber: "AB 12",
      }).success,
    ).toBe(false);
  });

  it("drops fields that are not in the list (rule 11)", () => {
    const parsed = playerInputSchema.parse({
      fullName: "A",
      birthDate: "2016-01-01",
      school: "Somewhere Primary",
    });
    expect(parsed).not.toHaveProperty("school");
  });
});

describe("accountInputSchema (A4)", () => {
  it("lower-cases the email and needs a name", () => {
    expect(accountInputSchema.parse({ name: " Pat ", email: " Pat@Example.NZ " })).toEqual({
      name: "Pat",
      email: "pat@example.nz",
    });
    expect(accountInputSchema.safeParse({ name: "", email: "pat@example.nz" }).success).toBe(false);
  });
});
