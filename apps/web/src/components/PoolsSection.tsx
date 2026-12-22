import { describePoolSize, findSameClubInPools, getFormat } from "@football/engine";
import type { AgeGroupDetail, Team } from "@football/schemas";
import type { useAgeGroupChange } from "@/lib/age-groups";
import { SeededDraw } from "@/components/SeededDraw";
import { drawPools, groupLabel } from "@/lib/structure";

type Change = ReturnType<typeof useAgeGroupChange>;

const selectClass =
  "h-11 md:h-8 rounded-lg border border-input bg-transparent px-2 text-base md:text-sm";

/**
 * The seeded draw (D2) and manual pool placement (D3, D6). Each team has a pool picker; a full pool cannot take
 * another team. Same-club pools are always shown as warnings, never blocked (rule 6).
 * Once the draw is locked (D4) the pools are read-only, changed only by a swap, and a
 * team withdrawn after lock stays in its place, marked (decision 0005 §5).
 */
export function PoolsSection({ ageGroup, change }: { ageGroup: AgeGroupDetail; change: Change }) {
  const format = getFormat(ageGroup.format);
  const pools = drawPools(ageGroup);
  const capacity = (poolId: string) =>
    pools.find((p) => p.id === poolId)?.size ?? format.poolSize.max;
  const locked = ageGroup.drawLockedAt !== null;
  const confirmed = ageGroup.teams.filter((t) => t.status === "CONFIRMED");
  const shown = locked ? ageGroup.teams.filter((t) => t.poolId !== null) : confirmed;
  const poolName = (id: string | null) => (id === null ? null : groupLabel(ageGroup, id));
  const sameClub = findSameClubInPools(
    confirmed.map((t) => ({
      teamName: t.name,
      clubId: t.club.id,
      clubName: t.club.name,
      poolName: poolName(t.poolId),
    })),
  );
  const unplaced = confirmed.filter((t) => t.poolId === null);
  const inPool = (poolId: string) =>
    shown.filter((t) => t.poolId === poolId).sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  const isFull = (poolId: string) => inPool(poolId).length >= capacity(poolId);

  const picker = (team: Team) => (
    <select
      aria-label={`Pool for ${team.name}`}
      className={selectClass}
      value={team.poolId ?? ""}
      disabled={change.isPending}
      onChange={(e) =>
        change.mutate({ kind: "place", teamId: team.id, poolId: e.target.value || null })
      }
    >
      <option value="">Not in a pool</option>
      {pools.map((pool) => (
        <option key={pool.id} value={pool.id} disabled={pool.id !== team.poolId && isFull(pool.id)}>
          {pool.label}
          {pool.id !== team.poolId && isFull(pool.id) ? " (full)" : ""}
        </option>
      ))}
    </select>
  );

  return (
    <section aria-labelledby="pools-heading" className="flex flex-col gap-3">
      <h2 id="pools-heading" className="text-lg font-semibold">
        Pools
      </h2>
      {!locked && pools.length > 0 && <SeededDraw ageGroup={ageGroup} change={change} />}
      {sameClub.length > 0 && (
        <div role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
          <p className="font-medium">Same club in a pool (allowed, but check it is intended):</p>
          <ul className="list-disc pl-5">
            {sameClub.map((group) => (
              <li key={`${group.poolName}-${group.clubName}`}>
                {/* The group's own name: "Pool D", "Group A". */}
                {`${group.poolName} has ${group.teamNames.length} ${group.clubName} teams: ${group.teamNames.join(", ")}.`}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {pools.map((pool) => {
          const teams = inPool(pool.id);
          return (
            <div key={pool.id} className="flex flex-col gap-2 rounded-lg border p-3">
              <h3 className="font-medium">
                {pool.label}{" "}
                <span className="font-normal text-muted-foreground">
                  ({teams.length} of {pool.size ?? describePoolSize(format)})
                </span>
              </h3>
              {teams.length === 0 && <p className="text-sm text-muted-foreground">Empty</p>}
              <ul className="flex flex-col gap-2">
                {teams.map((team) => (
                  <li key={team.id} className="flex items-center justify-between gap-2">
                    <span>
                      <span className="block">{team.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {team.club.name}
                        {team.status === "WITHDRAWN" && (
                          <span className="ml-2 rounded bg-amber-100 px-1.5 text-amber-950">
                            Withdrawn
                          </span>
                        )}
                      </span>
                    </span>
                    {!locked && picker(team)}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
      {!locked && (
        <div className="flex flex-col gap-2 rounded-lg border border-dashed p-3">
          <h3 className="font-medium">
            Not in a pool{" "}
            <span className="font-normal text-muted-foreground">({unplaced.length})</span>
          </h3>
          {unplaced.length === 0 && (
            <p className="text-sm text-muted-foreground">Every confirmed team is in a pool.</p>
          )}
          <ul className="flex flex-col gap-2">
            {unplaced.map((team) => (
              <li key={team.id} className="flex items-center justify-between gap-2">
                <span>
                  <span className="block">{team.name}</span>
                  <span className="block text-xs text-muted-foreground">{team.club.name}</span>
                </span>
                {picker(team)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
