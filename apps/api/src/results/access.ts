import { ForbiddenException, NotFoundException } from "@nestjs/common";
import type { Tiebreaker, StandingsRules } from "@football/engine";
import type { CurrentUser } from "@football/schemas";
import type { Prisma } from "../generated/prisma/client.js";

type Db = Prisma.TransactionClient;

/**
 * A tournament the user may score: their own, or one they have desk access to (A2, A3;
 * decision 0007 §1). Anything else is "not found".
 */
export async function accessibleTournament(db: Db, user: CurrentUser, tournamentId: string) {
  const row = await db.tournament.findFirst({
    where: {
      id: tournamentId,
      OR: [{ organiserId: user.id }, { deskAccess: { some: { userId: user.id } } }],
    },
  });
  if (!row) throw new NotFoundException("Tournament not found.");
  return {
    ...row,
    access: row.organiserId === user.id ? ("organiser" as const) : ("desk" as const),
  };
}

/** For actions desk volunteers may not take, in a tournament they can see. */
export function assertOrganiserAccess(access: "organiser" | "desk"): void {
  if (access !== "organiser") throw new ForbiddenException("Only the organiser can do this.");
}

/** The engine's rule set from a tournament row (decision 0006). */
export function standingsRules(row: {
  pointsWin: number;
  pointsDraw: number;
  pointsLoss: number;
  tiebreakers: string[];
  reapplyHeadToHead: boolean;
  shootOutWin: number;
  shootOutLoss: number;
  shootOutWinnerGoal: boolean;
}): StandingsRules {
  return {
    points: { win: row.pointsWin, draw: row.pointsDraw, loss: row.pointsLoss },
    shootOut: {
      win: row.shootOutWin,
      loss: row.shootOutLoss,
      winnerGoal: row.shootOutWinnerGoal,
    },
    // The database check allows only known tiebreakers.
    tiebreakers: row.tiebreakers as Tiebreaker[],
    reapplyHeadToHead: row.reapplyHeadToHead,
  };
}
