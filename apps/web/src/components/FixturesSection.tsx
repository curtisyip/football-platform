import type { AgeGroupDetail } from "@football/schemas";
import { groupLabel } from "@/lib/structure";

/** Pool fixtures by round (E1). Times and pitches arrive with scheduling. */
export function FixturesSection({ ageGroup }: { ageGroup: AgeGroupDetail }) {
  if (ageGroup.fixtures.length === 0) return null;
  const poolName = (id: string) => groupLabel(ageGroup, id);
  const rounds = [...new Set(ageGroup.fixtures.map((f) => f.round))];
  return (
    <section aria-labelledby="fixtures-heading" className="flex flex-col gap-3">
      <h2 id="fixtures-heading" className="text-lg font-semibold">
        Fixtures{" "}
        <span className="font-normal text-muted-foreground">({ageGroup.fixtures.length})</span>
      </h2>
      {rounds.map((round) => (
        <div key={round} className="flex flex-col gap-1">
          <h3 className="font-medium">Round {round}</h3>
          <ul className="flex flex-col divide-y rounded-lg border">
            {ageGroup.fixtures
              .filter((f) => f.round === round)
              .map((f) => (
                <li key={f.id} className="flex flex-wrap items-baseline gap-x-2 p-2">
                  <span className="w-20 shrink-0 text-sm text-muted-foreground">
                    {poolName(f.poolId)}
                  </span>
                  <span>
                    {f.home.name} <span className="text-muted-foreground">v</span> {f.away.name}
                  </span>
                  {f.flags.includes("withdrawn-team") && (
                    <span className="rounded bg-amber-100 px-1.5 text-xs text-amber-950">
                      Withdrawn team
                    </span>
                  )}
                </li>
              ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
