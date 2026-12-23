import type { Warning } from "@football/schemas";
import type { Prisma } from "../generated/prisma/client.js";

type Tx = Prisma.TransactionClient;

/** Who plays a match: the same code with the same teams or sources is the same match. */
interface Sides {
  code: string;
  homeTeamId: string | null;
  awayTeamId: string | null;
  homeSource: string | null;
  awaySource: string | null;
}

const sameMatch = (a: Sides, b: Sides) =>
  a.homeTeamId === b.homeTeamId &&
  a.awayTeamId === b.awayTeamId &&
  a.homeSource === b.homeSource &&
  a.awaySource === b.awaySource;

/**
 * Keeps the referee appointments of an age group's fixtures (or only those in some pools)
 * before the fixtures are deleted by an unlock or a swap (R2; decision 0018 §6). Returns
 * how many were held.
 */
export async function holdAppointments(
  tx: Tx,
  ageGroupId: string,
  poolIds?: string[],
): Promise<number> {
  const appointments = await tx.refereeAppointment.findMany({
    where: {
      fixture: { ageGroupId, ...(poolIds ? { poolId: { in: poolIds } } : {}) },
    },
    select: {
      tournamentId: true,
      userId: true,
      fixture: {
        select: {
          code: true,
          label: true,
          homeTeamId: true,
          awayTeamId: true,
          homeSource: true,
          awaySource: true,
        },
      },
    },
  });
  if (appointments.length === 0) return 0;
  await tx.heldRefereeAppointment.deleteMany({
    where: { ageGroupId, code: { in: appointments.map((a) => a.fixture.code) } },
  });
  await tx.heldRefereeAppointment.createMany({
    data: appointments.map((a) => ({
      ageGroupId,
      tournamentId: a.tournamentId,
      userId: a.userId,
      ...a.fixture,
    })),
  });
  return appointments.length;
}

/**
 * Gives held appointments back to the new fixtures that are the same match, then forgets
 * every held appointment of the age group. Each one that could not be given back is a
 * warning, never a block (rule 6).
 */
export async function restoreAppointments(
  tx: Tx,
  ageGroupId: string,
): Promise<{ restored: number; dropped: string[]; warnings: Warning[] }> {
  const held = await tx.heldRefereeAppointment.findMany({
    where: { ageGroupId },
    include: { access: { select: { user: { select: { name: true } } } } },
    orderBy: { code: "asc" },
  });
  if (held.length === 0) return { restored: 0, dropped: [], warnings: [] };
  const fixtures = await tx.fixture.findMany({
    where: { ageGroupId, code: { in: held.map((h) => h.code) } },
    select: {
      id: true,
      code: true,
      homeTeamId: true,
      awayTeamId: true,
      homeSource: true,
      awaySource: true,
      referee: { select: { fixtureId: true } },
    },
  });
  const byCode = new Map(fixtures.map((f) => [f.code, f]));
  const back = [];
  const lost = [];
  for (const h of held) {
    const fixture = byCode.get(h.code);
    if (fixture && !fixture.referee && sameMatch(h, fixture)) back.push({ h, fixture });
    else lost.push(h);
  }
  if (back.length > 0) {
    await tx.refereeAppointment.createMany({
      data: back.map(({ h, fixture }) => ({
        fixtureId: fixture.id,
        tournamentId: h.tournamentId,
        userId: h.userId,
      })),
    });
  }
  await tx.heldRefereeAppointment.deleteMany({ where: { ageGroupId } });
  return {
    restored: back.length,
    dropped: lost.map((h) => h.code),
    warnings: lost.map((h) => ({
      code: "referee-appointment-dropped" as const,
      message: `${h.access.user.name} is no longer the referee for ${h.label}: its teams changed.`,
    })),
  };
}
