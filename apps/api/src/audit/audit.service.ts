import { Injectable } from "@nestjs/common";
import type { Prisma } from "../generated/prisma/client.js";

/** Who made a change: a signed-in user, or a named script that has no user (decision 0004 §7). */
export type AuditActor = { userId: string } | { script: string };

export interface AuditRecord {
  actor: AuditActor;
  /** The tournament the change belongs to, when there is one. */
  tournamentId?: string;
  /** Dotted action name, e.g. "team.create", "team.withdraw", "pool-placement.move". */
  action: string;
  entityType: string;
  entityId: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  /**
   * Fields holding personal data (e.g. a team's adult contact). Their values are never
   * stored; `after._personalFieldsChanged` lists which of them changed (decision 0004 §7).
   */
  personalFields?: readonly string[];
}

/** Key added to `after` naming the personal fields that changed, without their values. */
export const PERSONAL_FIELDS_CHANGED = "_personalFieldsChanged";

/**
 * Writes audit entries (L1, N8). Always call `record` with the transaction client of the
 * change itself, so the change and its entry are saved together or not at all.
 * Entries are append-only: nothing in the application updates or deletes them.
 */
@Injectable()
export class AuditService {
  async record(tx: Prisma.TransactionClient, entry: AuditRecord): Promise<void> {
    const personal = entry.personalFields ?? [];
    const before = entry.before && toJson(omit(entry.before, personal));
    let after = entry.after && toJson(omit(entry.after, personal));

    const changed = personal.filter(
      (field) => !sameValue(entry.before?.[field], entry.after?.[field]),
    );
    if (changed.length > 0) after = { ...(after ?? {}), [PERSONAL_FIELDS_CHANGED]: changed };

    await tx.auditEntry.create({
      data: {
        ...("userId" in entry.actor
          ? { actorUserId: entry.actor.userId }
          : { actorLabel: entry.actor.script }),
        tournamentId: entry.tournamentId ?? null,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
        ...(before === undefined ? {} : { before }),
        ...(after === undefined ? {} : { after }),
      },
    });
  }
}

function omit(value: Record<string, unknown>, keys: readonly string[]): Record<string, unknown> {
  return Object.fromEntries(Object.entries(value).filter(([key]) => !keys.includes(key)));
}

/** Plain JSON: dates become ISO strings, undefined fields are dropped. */
function toJson(value: Record<string, unknown>): Prisma.InputJsonObject {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonObject;
}

function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}
