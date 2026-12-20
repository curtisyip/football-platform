import { describeKnockouts, getFormat } from "@football/engine";
import type { AgeGroupDetail } from "@football/schemas";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { FormError } from "@/components/form/FormError";
import { PairingList } from "@/components/PairingList";
import { Button } from "@/components/ui/button";
import { lockPreviewQuery, useSwapPreview, type useAgeGroupChange } from "@/lib/age-groups";

type Change = ReturnType<typeof useAgeGroupChange>;

const selectClass =
  "h-11 md:h-8 w-full rounded-lg border border-input bg-transparent px-2 text-base md:text-sm";

/**
 * The draw lock (D4, E1; decision 0005): review then lock; once locked, swap two teams
 * with a preview, or unlock while no fixture has a time or a result.
 */
export function DrawSection(props: {
  tournamentId: string;
  ageGroup: AgeGroupDetail;
  change: Change;
}) {
  const { ageGroup } = props;
  const locked = ageGroup.drawLockedAt !== null;
  return (
    <section aria-labelledby="draw-heading" className="flex flex-col gap-3 rounded-lg border p-4">
      <h2 id="draw-heading" className="text-lg font-semibold">
        Draw
      </h2>
      {locked ? <LockedDraw {...props} /> : <UnlockedDraw {...props} />}
    </section>
  );
}

function UnlockedDraw({
  tournamentId,
  ageGroup,
  change,
}: {
  tournamentId: string;
  ageGroup: AgeGroupDetail;
  change: Change;
}) {
  const [reviewing, setReviewing] = useState(false);
  const preview = useQuery({ ...lockPreviewQuery(tournamentId, ageGroup.id), enabled: reviewing });

  if (!reviewing) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground">
          Not locked. Teams can be placed freely; fixtures are created when you lock.
        </p>
        <Button onClick={() => setReviewing(true)}>Review and lock</Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      {preview.isPending && <p role="status">Checking the draw…</p>}
      {preview.isError && <FormError error={preview.error} />}
      {preview.data && !preview.data.ready && (
        <div role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm">
          <p className="font-medium">The draw cannot be locked yet:</p>
          <ul className="list-disc pl-5">
            {preview.data.problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}
      {preview.data?.ready && (
        <>
          {preview.data.warnings.length > 0 && (
            <div role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
              <p className="font-medium">Allowed, but check:</p>
              <ul className="list-disc pl-5">
                {preview.data.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}
          <p>
            Locking fixes the pools and creates {preview.data.fixtures.length} fixtures: the pool
            matches, then {describeKnockouts(getFormat(ageGroup.format))}, whose teams fill in as
            results arrive. After that, teams can only be swapped between pools, with a preview.
          </p>
          <PairingList pairings={preview.data.fixtures} label="Fixtures to be created" />
        </>
      )}
      <FormError error={change.error} />
      <div className="flex gap-2">
        {preview.data?.ready && (
          <Button
            disabled={change.isPending}
            onClick={() =>
              change.mutate({ kind: "lock" }, { onSuccess: () => setReviewing(false) })
            }
          >
            Lock draw
          </Button>
        )}
        <Button variant="outline" onClick={() => setReviewing(false)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

function LockedDraw({
  tournamentId,
  ageGroup,
  change,
}: {
  tournamentId: string;
  ageGroup: AgeGroupDetail;
  change: Change;
}) {
  const [swapping, setSwapping] = useState(false);
  const lockedAt = new Date(ageGroup.drawLockedAt ?? "").toLocaleString("en-NZ", {
    dateStyle: "medium",
    timeStyle: "short",
  });
  const knockouts = describeKnockouts(getFormat(ageGroup.format));
  return (
    <div className="flex flex-col gap-3">
      <p>
        Locked {lockedAt}. {ageGroup.fixtures.length} pool fixtures, then {knockouts}.
      </p>
      <FormError error={change.error} />
      {swapping ? (
        <SwapForm
          tournamentId={tournamentId}
          ageGroup={ageGroup}
          change={change}
          onDone={() => setSwapping(false)}
        />
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setSwapping(true)}>
            Swap two teams
          </Button>
          <Button
            variant="outline"
            disabled={change.isPending}
            onClick={() => {
              if (
                window.confirm(
                  `Unlock the ${ageGroup.name} draw? Its ${ageGroup.fixtures.length} fixtures will be deleted, with ${knockouts}, and teams can be placed freely again.`,
                )
              ) {
                change.mutate({ kind: "unlock" });
              }
            }}
          >
            Unlock draw
          </Button>
        </div>
      )}
    </div>
  );
}

function SwapForm(props: {
  tournamentId: string;
  ageGroup: AgeGroupDetail;
  change: Change;
  onDone: () => void;
}) {
  const { ageGroup, change } = props;
  const [teamAId, setTeamAId] = useState("");
  const [teamBId, setTeamBId] = useState("");
  const preview = useSwapPreview(props.tournamentId, ageGroup.id);
  const poolName = (id: string | null) => ageGroup.pools.find((p) => p.id === id)?.name ?? "?";
  const placed = ageGroup.teams
    .filter((t) => t.poolId !== null)
    .sort(
      (a, b) =>
        poolName(a.poolId).localeCompare(poolName(b.poolId)) ||
        (a.position ?? 0) - (b.position ?? 0),
    );
  const teamA = placed.find((t) => t.id === teamAId);
  const choicesB = placed.filter((t) => teamA && t.poolId !== teamA.poolId);

  const select = (
    id: string,
    label: string,
    value: string,
    onChange: (v: string) => void,
    teams: typeof placed,
  ) => (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <select
        id={id}
        className={selectClass}
        value={value}
        onChange={(e) => {
          preview.reset();
          onChange(e.target.value);
        }}
      >
        <option value="">Choose a team</option>
        {teams.map((t) => (
          <option key={t.id} value={t.id}>
            Pool {poolName(t.poolId)}: {t.name}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        {select(
          "swap-a",
          "Team",
          teamAId,
          (v) => {
            setTeamAId(v);
            setTeamBId("");
          },
          placed,
        )}
        {select("swap-b", "Swap with", teamBId, setTeamBId, choicesB)}
      </div>
      <FormError error={preview.error} />
      {preview.data && (
        <div className="flex flex-col gap-2 rounded-lg bg-muted p-3">
          <p className="font-medium">{preview.data.summary}</p>
          <p className="text-sm">
            {preview.data.removed.length} fixtures will be replaced by {preview.data.added.length}{" "}
            new ones. Matches kicked off or scheduled: {preview.data.scheduledAffected}. Results
            affected: {preview.data.resultsAffected}.
          </p>
          {preview.data.warnings.map((w) => (
            <p key={w} className="text-sm text-amber-900">
              {w}
            </p>
          ))}
          <PairingList pairings={preview.data.removed} label="Removed" />
          <PairingList pairings={preview.data.added} label="Added" />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {preview.data ? (
          <Button
            disabled={change.isPending}
            onClick={() =>
              change.mutate(
                { kind: "swap", body: { teamAId, teamBId } },
                { onSuccess: props.onDone },
              )
            }
          >
            Confirm swap
          </Button>
        ) : (
          <Button
            disabled={!teamAId || !teamBId || preview.isPending}
            onClick={() => preview.mutate({ teamAId, teamBId })}
          >
            Preview swap
          </Button>
        )}
        <Button variant="outline" onClick={props.onDone}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
