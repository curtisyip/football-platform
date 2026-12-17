import { z } from "zod";
import { emailSchema } from "./auth.js";
import { idSchema } from "./common.js";

/** Give a desk account access to a tournament (A2; decision 0007 §1). */
export const deskAccessInputSchema = z.object({ email: emailSchema });
export type DeskAccessInput = z.infer<typeof deskAccessInputSchema>;

export const deskVolunteerSchema = z.object({ id: idSchema, name: z.string(), email: z.string() });
export type DeskVolunteer = z.infer<typeof deskVolunteerSchema>;
