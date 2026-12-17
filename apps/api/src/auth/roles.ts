import { ForbiddenException } from "@nestjs/common";
import type { CurrentUser } from "@football/schemas";

/** Setup actions are for organisers only (roles table in the requirements, section 3). */
export function assertOrganiser(user: CurrentUser): void {
  if (user.role !== "ORGANISER") {
    throw new ForbiddenException("Only organisers can do this.");
  }
}
