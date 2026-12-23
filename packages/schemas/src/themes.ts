import { z } from "zod";

/**
 * Colour themes for a tournament's public site (J11; decision 0019). Presets only: each is
 * checked for WCAG AA contrast in themes.test.ts, so scores and links stay readable.
 *
 * - `deep`: header, match card rows and table headers, with white text on it.
 * - `darker`: footer and score boxes, with white text on it.
 * - `brand`: links and buttons on white.
 * - `soft`: a light tint for highlighted rows.
 * - `accent` with `accentInk`: the winner's score, the points column and primary buttons.
 */
export const THEMES = {
  forest: {
    label: "Forest green and gold",
    deep: "#0b3d24",
    darker: "#072a19",
    brand: "#17663a",
    soft: "#e7f3eb",
    accent: "#f2c230",
    accentInk: "#241c00",
  },
  navy: {
    label: "Navy and red",
    deep: "#1c2639",
    darker: "#121a29",
    brand: "#1f4b8f",
    soft: "#e8eef8",
    accent: "#d7262e",
    accentInk: "#ffffff",
  },
  royal: {
    label: "Royal blue and sky",
    deep: "#13306b",
    darker: "#0b2150",
    brand: "#1d4ed8",
    soft: "#e6eefc",
    accent: "#7dd3fc",
    accentInk: "#06283d",
  },
  charcoal: {
    label: "Black and gold",
    deep: "#1f2023",
    darker: "#111214",
    brand: "#3d3f45",
    soft: "#f1f1ef",
    accent: "#f5b800",
    accentInk: "#1d1500",
  },
  maroon: {
    label: "Maroon and gold",
    deep: "#561021",
    darker: "#3a0915",
    brand: "#8b1a2e",
    soft: "#f8eaed",
    accent: "#f4c542",
    accentInk: "#2a1d00",
  },
  teal: {
    label: "Teal and orange",
    deep: "#0b4a46",
    darker: "#06322f",
    brand: "#0f6e67",
    soft: "#e4f3f1",
    accent: "#f7913d",
    accentInk: "#2a1200",
  },
} as const satisfies Record<string, ThemeColours>;

export interface ThemeColours {
  label: string;
  deep: string;
  darker: string;
  brand: string;
  soft: string;
  accent: string;
  accentInk: string;
}

export type ThemeName = keyof typeof THEMES;
export const THEME_NAMES = Object.keys(THEMES) as [ThemeName, ...ThemeName[]];
export const DEFAULT_THEME: ThemeName = "forest";
export const themeSchema = z.enum(THEME_NAMES);
