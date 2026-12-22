import {
  findSameClubInPools,
  getFormat,
  isDrawNumber,
  MAX_DRAW_NUMBER,
  proposeDraw,
  type DrawProposal,
} from "@football/engine";
import type { AgeGroupDetail } from "@football/schemas";
import { useState } from "react";
import { FormError } from "@/components/form/FormError";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { useAgeGroupChange } from "@/lib/age-groups";
import { drawPools } from "@/lib/structure";

type Change = ReturnType<typeof useAgeGroupChange>;

/** A fresh draw number. Randomness lives here, not in the engine (CLAUDE.md, rule 1). */
function randomDrawNumber(): number {
  const [n = 0] = crypto.getRandomValues(new Uint32Array(1));
  return (n % MAX_DRAW_NUMBER) + 1;
}

/**
 * The seeded draw (D2; decision 0013), before lock. The organiser sees the proposed pools
 * first (rule 7) and can try another number; "Use this draw" saves it, replacing the
 * current placements. The draw number is shown so the same draw can be made again.
 */
export function SeededDraw({ ageGroup, change }: { ageGroup: AgeGroupDetail; change: Change }) {
  const [shown, setShown] = useState<{ drawNumber: number; proposal: DrawProposal } | null>(null);
  const [typed, setTyped] = useState("");
  const format = getFormat(ageGroup.format);
  const pools = drawPools(ageGroup);
  const confirmed = ageGroup.teams.filter((t) => t.status === "CONFIRMED");
  const placedNow = confirmed.filter((t) => t.poolId !== null).length;
  const seeded = confirmed.filter((t) => t.seed !== null).length;

  const show = (drawNumber: number) => {
    change.reset();
    setShown({
      drawNumber,
      proposal: proposeDraw(
        confirmed.map((t) => ({ id: t.id, name: t.name, seed: t.seed })),
        pools.map((p) => ({ name: p.name, capacity: p.size ?? format.poolSize.max })),
        drawNumber,
      ),
    });
  };
  const typedNumber = Number(typed);

  const team = (id: string) => confirmed.find((t) => t.id === id);
  const sameClub = shown
    ? findSameClubInPools(
        shown.proposal.placements.map((p) => {
          const t = team(p.teamId);
          return {
            teamName: t?.name ?? "",
            clubId: t?.club.id ?? "",
            clubName: t?.club.name ?? "",
            poolName: pools.find((x) => x.name === p.poolName)?.label ?? p.poolName,
          };
        }),
      )
    : [];

  const use = () => {
    if (!shown) return;
    const poolId = new Map(pools.map((p) => [p.name, p.id]));
    change.mutate(
      {
        kind: "makeDraw",
        body: {
          drawNumber: shown.drawNumber,
          placements: shown.proposal.placements.map((p) => ({
            teamId: p.teamId,
            poolId: poolId.get(p.poolName) ?? "",
          })),
        },
      },
      { onSuccess: () => setShown(null) },
    );
  };

  return (
    <div className="flex flex-col gap-3 rounded-lg border p-3">
      <h3 className="font-medium">Seeded draw</h3>
      <p className="text-sm text-muted-foreground">
        Teams are drawn in pots by seed: as many teams per pot as there are pools, one from each pot
        into each pool, at random. Unseeded teams are drawn after the seeded ones.{" "}
        {seeded === 0
          ? "No team has a seed, so the draw is random."
          : `${seeded} of ${confirmed.length} teams have a seed.`}
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <Button type="button" size="sm" onClick={() => show(randomDrawNumber())}>
          {shown ? "Try another draw" : "Propose a draw"}
        </Button>
        <label htmlFor="draw-number" className="text-sm">
          Or a draw number
        </label>
        <Input
          id="draw-number"
          inputMode="numeric"
          className="w-28"
          value={typed}
          onChange={(e) => setTyped(e.target.value.trim())}
        />
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!isDrawNumber(typedNumber)}
          onClick={() => show(typedNumber)}
        >
          Show this draw
        </Button>
      </div>
      {shown && (
        <div role="region" aria-label="Proposed draw" className="flex flex-col gap-3">
          <p className="font-medium">Draw number {shown.drawNumber}</p>
          {shown.proposal.problems.length > 0 ? (
            <ul role="alert" className="list-disc pl-5 text-sm text-destructive">
              {shown.proposal.problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          ) : (
            <>
              {(shown.proposal.notes.length > 0 || sameClub.length > 0) && (
                <ul
                  role="status"
                  className="list-disc rounded-lg bg-amber-50 p-3 pl-8 text-sm text-amber-950"
                >
                  {shown.proposal.notes.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                  {sameClub.map((g) => (
                    <li key={`${g.poolName}-${g.clubName}`}>
                      {/* The group's own name: "Pool D", "Group A". */}
                      {`${g.poolName} has ${g.teamNames.length} ${g.clubName} teams: ${g.teamNames.join(", ")}.`}
                    </li>
                  ))}
                </ul>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                {pools.map((pool) => (
                  <div key={pool.id} className="rounded-lg bg-muted/50 p-2">
                    <h4 className="text-sm font-medium">{pool.label}</h4>
                    <ol className="text-sm">
                      {shown.proposal.placements
                        .filter((p) => p.poolName === pool.name)
                        .map((p) => {
                          const t = team(p.teamId);
                          return (
                            <li key={p.teamId}>
                              {t?.name}{" "}
                              <span className="text-muted-foreground">
                                (pot {p.pot}
                                {t?.seed != null ? `, seed ${t.seed}` : ""})
                              </span>
                            </li>
                          );
                        })}
                    </ol>
                  </div>
                ))}
              </div>
              {placedNow > 0 && (
                <p className="text-sm">
                  This replaces the current placements of {placedNow}{" "}
                  {placedNow === 1 ? "team" : "teams"}.
                </p>
              )}
              <FormError error={change.error} />
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" disabled={change.isPending} onClick={use}>
                  Use this draw
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => setShown(null)}>
                  Cancel
                </Button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
