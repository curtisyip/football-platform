import type { SquadOverview, SquadOverviewTeam } from "@football/schemas";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { ApiError } from "@/lib/api";
import { squadOverviewQuery } from "@/lib/squads";

/**
 * Every team's squad state in one tournament (P2, P3; decision 0018): players, passports
 * still to check and warnings, so the organiser need not open each team to find them.
 */
export function SquadsOverviewPage() {
  const { tournamentId = "" } = useParams();
  const overview = useQuery(squadOverviewQuery(tournamentId));
  const [onlyToDo, setOnlyToDo] = useState(false);

  if (overview.isPending) {
    return (
      <p role="status" className="p-4">
        Loading…
      </p>
    );
  }
  if (overview.isError) {
    const notFound = overview.error instanceof ApiError && overview.error.status === 404;
    return (
      <main className="mx-auto flex max-w-2xl flex-col gap-4 p-4">
        <h1 className="text-2xl font-semibold">
          {notFound ? "Tournament not found" : "Could not load the squads"}
        </h1>
        <Link to="/" className="underline underline-offset-4">
          Back to tournaments
        </Link>
      </main>
    );
  }
  const o = overview.data;
  const totals = sum(o);
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 p-4">
      <Link to={`/tournaments/${tournamentId}`} className="text-sm underline underline-offset-4">
        {o.tournament.name}
      </Link>
      <h1 className="text-2xl font-semibold">Squads and passports</h1>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Tile label="Players" value={totals.players} />
        <Tile label="Passports checked" value={totals.checked} />
        <Tile label="Passports to check" value={totals.toCheck} />
        <Tile label="Warnings" value={totals.warnings} />
      </dl>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={onlyToDo}
          onChange={(e) => setOnlyToDo(e.target.checked)}
          className="size-4"
        />
        Only teams with something to do
      </label>
      {o.ageGroups.map((ag) => {
        const teams = onlyToDo ? ag.teams.filter(needsWork) : ag.teams;
        return (
          <section key={ag.id} aria-labelledby={`ag-${ag.id}`} className="flex flex-col gap-2">
            <h2 id={`ag-${ag.id}`} className="text-lg font-semibold">
              {ag.name}
            </h2>
            <p className="text-sm text-muted-foreground">
              {ag.bornOnOrAfter
                ? `Players must be born on or after ${ag.bornOnOrAfter}.`
                : "No birth date cut-off set for this age group."}
            </p>
            {teams.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {ag.teams.length === 0 ? "No teams yet." : "Nothing to do here."}
              </p>
            ) : (
              <ul className="flex flex-col divide-y rounded-lg border bg-card">
                {teams.map((t) => (
                  <TeamRow key={t.id} team={t} />
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </main>
  );
}

function TeamRow({ team: t }: { team: SquadOverviewTeam }) {
  return (
    <li className="flex flex-col gap-1 p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <Link
          to={`/teams/${t.id}`}
          className="font-medium underline underline-offset-4"
          aria-label={`Squad of ${t.name}`}
        >
          {t.name}
        </Link>
        <span className="text-sm text-muted-foreground">
          {t.clubName}
          {t.status === "WITHDRAWN" && " · withdrawn"}
        </span>
      </div>
      <p className="text-sm">
        {plural(t.players, "player")} · {plural(t.managers, "manager")} · passports checked{" "}
        {t.passportsChecked}
        {t.passportsToCheck > 0 && (
          <span className="font-medium text-amber-900"> · {t.passportsToCheck} to check</span>
        )}
      </p>
      {t.warnings.length > 0 && (
        <ul className="list-disc pl-5 text-sm text-amber-900">
          {t.warnings.map((w) => (
            <li key={`${w.playerId}-${w.code}`}>{w.message}</li>
          ))}
        </ul>
      )}
    </li>
  );
}

function Tile({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-2xl font-semibold">{value}</dd>
    </div>
  );
}

const needsWork = (t: SquadOverviewTeam) =>
  t.status === "CONFIRMED" && (t.players === 0 || t.passportsToCheck > 0 || t.warnings.length > 0);

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function sum(o: SquadOverview) {
  const teams = o.ageGroups.flatMap((ag) => ag.teams);
  const add = (pick: (t: SquadOverviewTeam) => number) =>
    teams.reduce((total, t) => total + pick(t), 0);
  return {
    players: add((t) => t.players),
    checked: add((t) => t.passportsChecked),
    toCheck: add((t) => t.passportsToCheck),
    warnings: add((t) => t.warnings.length),
  };
}
