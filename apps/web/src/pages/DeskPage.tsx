import type { DeskFixture } from "@football/schemas";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { changeSummary } from "@/components/desk/format";
import { FixtureRow } from "@/components/desk/FixtureRow";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/lib/api";
import { deskQuery, useDeskSaves } from "@/lib/desk";

const selectClass =
  "h-11 md:h-8 w-full rounded-lg border border-input bg-transparent px-2 text-base md:text-sm";

/**
 * The central score desk (G1 to G5): find a match by age group, team or "awaiting
 * result", enter two scores and save. Every entry shows saved or failed; unsaved entries
 * stay at the top until saved or discarded, whatever the filters (decision 0007 §5).
 */
export function DeskPage() {
  const { tournamentId = "" } = useParams();
  const desk = useQuery(deskQuery(tournamentId));
  const saves = useDeskSaves(tournamentId);
  const [ageGroupId, setAgeGroupId] = useState("");
  const [team, setTeam] = useState("");
  const [awaitingOnly, setAwaitingOnly] = useState(true);
  const [open, setOpen] = useState<string | null>(null);

  if (desk.isPending)
    return (
      <p role="status" className="p-4">
        Loading…
      </p>
    );
  if (desk.isError) {
    const notFound = desk.error instanceof ApiError && desk.error.status === 404;
    return (
      <main className="mx-auto flex max-w-2xl flex-col gap-4 p-4">
        <h1 className="text-2xl font-semibold">
          {notFound ? "Tournament not found" : "Could not load the desk"}
        </h1>
        <Link to="/" className="underline underline-offset-4">
          Back to tournaments
        </Link>
      </main>
    );
  }

  const view = desk.data;
  const byId = new Map(view.fixtures.map((f) => [f.id, f]));
  const unsaved = Object.values(saves.entries).filter(
    (e) => e.state !== "saved" && e.state !== "saving",
  );
  const needle = team.trim().toLowerCase();
  const shown = view.fixtures.filter((f) => {
    if (saves.entries[f.id] || open === f.id) return true; // never hide a match being worked on
    if (ageGroupId && f.ageGroupId !== ageGroupId) return false;
    if (awaitingOnly && (f.status === "finished" || f.status === "not-played")) return false;
    if (needle && !`${f.home.name} ${f.away.name}`.toLowerCase().includes(needle)) return false;
    return true;
  });

  const row = (f: DeskFixture) => (
    <FixtureRow
      key={f.id}
      tournamentId={tournamentId}
      fixture={f}
      forfeitGoals={view.tournament.forfeitGoals}
      poolShootOuts={view.tournament.poolShootOuts}
      entry={saves.entries[f.id]}
      open={open === f.id}
      onOpen={() => setOpen(f.id)}
      onClose={() => setOpen(null)}
      onSubmit={(change, expectedVersion, confirmClears) => {
        saves.submit(
          f,
          change,
          changeSummary(f, change, view.tournament.forfeitGoals),
          expectedVersion,
          confirmClears,
        );
        setOpen(null);
      }}
      onRetry={() => saves.retry(f.id)}
      onDismiss={() => saves.dismiss(f.id)}
    />
  );

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-4 p-4">
      {view.access === "organiser" && (
        <Link to={`/tournaments/${tournamentId}`} className="text-sm underline underline-offset-4">
          {view.tournament.name}
        </Link>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Score desk</h1>
        {saves.connectionProblem && (
          <p
            role="status"
            className="rounded-lg bg-destructive px-3 py-1 text-sm font-medium text-white"
          >
            No connection
          </p>
        )}
      </div>
      {view.access === "desk" && (
        <p className="-mt-3 text-muted-foreground">{view.tournament.name}</p>
      )}

      {unsaved.length > 0 && (
        <section
          aria-labelledby="unsaved-heading"
          className="flex flex-col gap-2 rounded-lg border-2 border-destructive p-3"
        >
          <h2 id="unsaved-heading" className="font-semibold">
            Not saved ({unsaved.length})
          </h2>
          <p className="text-sm">
            These entries are kept here until they are saved or you discard them.
          </p>
          <ul className="flex flex-col divide-y">
            {unsaved.map((e) => {
              const f = byId.get(e.fixtureId);
              return f ? row(f) : null;
            })}
          </ul>
        </section>
      )}

      <section aria-label="Find a match" className="grid gap-3 sm:grid-cols-3">
        <div className="flex flex-col gap-2">
          <label htmlFor="desk-age-group" className="text-sm font-medium">
            Age group
          </label>
          <select
            id="desk-age-group"
            className={selectClass}
            value={ageGroupId}
            onChange={(e) => setAgeGroupId(e.target.value)}
          >
            <option value="">All age groups</option>
            {view.ageGroups.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="desk-team" className="text-sm font-medium">
            Team
          </label>
          <Input
            id="desk-team"
            value={team}
            onChange={(e) => setTeam(e.target.value)}
            placeholder="Part of a name"
          />
        </div>
        <label className="flex min-h-11 items-center gap-3 self-end md:min-h-8">
          <input
            type="checkbox"
            className="size-5"
            checked={awaitingOnly}
            onChange={(e) => setAwaitingOnly(e.target.checked)}
          />
          <span>Awaiting result only</span>
        </label>
      </section>

      {view.fixtures.length === 0 ? (
        <p className="text-muted-foreground">
          No matches yet. Fixtures appear once an age group&apos;s draw is locked.
        </p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground" aria-live="polite">
            Showing {shown.length} of {view.fixtures.length} matches
          </p>
          <ul aria-label="Matches" className="flex flex-col divide-y rounded-lg border">
            {shown.filter((f) => !unsaved.some((e) => e.fixtureId === f.id)).map(row)}
          </ul>
        </>
      )}
    </main>
  );
}
