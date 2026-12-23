import { z } from "zod";
import { idSchema, isoDateSchema, nameSchema } from "./common.js";

/** Formats the API accepts. Each must have a definition in @football/engine's FORMATS. */
export const ageGroupFormatSchema = z.enum(["POOLS_4X4_CUP8_PLATE8", "GROUP_ROUND_ROBIN_FINAL"]);
export type AgeGroupFormatId = z.infer<typeof ageGroupFormatSchema>;

/** Edit an age group (B2, B4). The format is fixed once created. */
export const ageGroupInputSchema = z.object({
  name: nameSchema(40),
  teamCap: z.coerce
    .number("Enter a number.")
    .int("Enter a whole number.")
    .min(1, "Allow at least 1 team.")
    .max(99, "Allow at most 99 teams.")
    .default(16),
  /** Whether standings are shown on the public site. Default: shown (B4 [CONFIRM]). */
  standingsPublic: z.boolean().default(true),
  /** Players born before this date get a warning (P3; decision 0018) [CONFIRM]. Blank: none. */
  bornOnOrAfter: z
    .union([z.literal(""), z.null(), isoDateSchema])
    .optional()
    .transform((value) => value || null),
});
export type AgeGroupInput = z.input<typeof ageGroupInputSchema>;
export type AgeGroupDetails = z.output<typeof ageGroupInputSchema>;

/** Create an age group: its details and its format (decision 0011). */
export const ageGroupCreateSchema = ageGroupInputSchema.extend({
  format: ageGroupFormatSchema.default("POOLS_4X4_CUP8_PLATE8"),
});
export type AgeGroupCreateInput = z.input<typeof ageGroupCreateSchema>;
export type AgeGroupCreate = z.output<typeof ageGroupCreateSchema>;

export const poolSchema = z.object({ id: idSchema, name: z.string() });
export type Pool = z.infer<typeof poolSchema>;

export const ageGroupSchema = z.object({
  id: idSchema,
  name: z.string(),
  teamCap: z.number().int(),
  format: ageGroupFormatSchema,
  standingsPublic: z.boolean(),
  bornOnOrAfter: isoDateSchema.nullable(),
  teamCount: z.number().int(),
  drawLocked: z.boolean(),
  pools: z.array(poolSchema),
});
export type AgeGroup = z.infer<typeof ageGroupSchema>;
