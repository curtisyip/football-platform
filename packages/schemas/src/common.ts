import { z } from "zod";

/** A required, trimmed, single-line name. */
export const nameSchema = (max = 120) =>
  z
    .string()
    .trim()
    .min(1, "Enter a name.")
    .max(max, `Use at most ${max} characters.`)
    .refine((value) => !/[\r\n]/.test(value), "Use a single line.");

/** Optional free text: blank becomes null. */
export const optionalTextSchema = (max = 200) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters.`)
    .nullish()
    .transform((value) => (value ? value : null));

/** A calendar date as YYYY-MM-DD (no time, no zone). */
export const isoDateSchema = z.iso.date("Enter a date.");

export const idSchema = z.uuid();
