import { describe, expect, it } from "vitest";
import { THEMES, themeSchema } from "./themes.js";

// Colour themes stay readable (J11; decision 0019): WCAG AA, 4.5:1 for normal text.

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

describe("themes (J11)", () => {
  for (const [name, t] of Object.entries(THEMES)) {
    it(`${name} passes AA contrast`, () => {
      expect(contrast("#ffffff", t.deep)).toBeGreaterThanOrEqual(4.5);
      expect(contrast("#ffffff", t.darker)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t.brand, "#ffffff")).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t.brand, t.soft)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t.accentInk, t.accent)).toBeGreaterThanOrEqual(4.5);
    });
  }

  it("refuses names that are not presets", () => {
    expect(themeSchema.safeParse("navy").success).toBe(true);
    expect(themeSchema.safeParse("#ff0000").success).toBe(false);
  });
});
