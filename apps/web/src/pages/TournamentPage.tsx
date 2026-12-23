import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { AgeGroupsSection } from "@/components/AgeGroupsSection";
import { DeskVolunteersSection } from "@/components/DeskVolunteersSection";
import { PublicSiteSection } from "@/components/PublicSiteSection";
import { RulesSection } from "@/components/RulesSection";
import { TournamentDetailsForm } from "@/components/TournamentDetailsForm";
import { VenuesSection } from "@/components/VenuesSection";
import { Button, buttonVariants } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { formatDateRange } from "@/lib/format";
import { tournamentQuery, useTournamentChange } from "@/lib/tournaments";

/** One tournament: its details, age groups, venues, pitches and standings rules (B1, B2, B3). */
export function TournamentPage() {
  const { tournamentId = "" } = useParams();
  const tournament = useQuery(tournamentQuery(tournamentId));
  const change = useTournamentChange(tournamentId);
  const [editing, setEditing] = useState(false);

  if (tournament.isPending)
    return (
      <p role="status" className="p-4">
        Loading…
      </p>
    );
  if (tournament.isError) {
    const notFound = tournament.error instanceof ApiError && tournament.error.status === 404;
    return (
      <main className="mx-auto flex max-w-2xl flex-col gap-4 p-4">
        <h1 className="text-2xl font-semibold">
          {notFound ? "Tournament not found" : "Could not load the tournament"}
        </h1>
        <Link to="/" className="underline underline-offset-4">
          Back to tournaments
        </Link>
      </main>
    );
  }

  const t = tournament.data;
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-6 p-4">
      <Link to="/" className="text-sm underline underline-offset-4">
        All tournaments
      </Link>
      {editing ? (
        <section aria-label="Edit tournament details" className="flex flex-col gap-3">
          <h1 className="text-2xl font-semibold">Edit details</h1>
          <TournamentDetailsForm
            defaultValues={{
              name: t.name,
              startDate: t.startDate,
              endDate: t.endDate,
              timeZone: t.timeZone,
            }}
            submitLabel="Save details"
            pending={change.isPending}
            error={change.error}
            onSubmit={(body) =>
              change.mutate({ kind: "details", body }, { onSuccess: () => setEditing(false) })
            }
            onCancel={() => {
              change.reset();
              setEditing(false);
            }}
          />
        </section>
      ) : (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold">{t.name}</h1>
            <p className="text-muted-foreground">
              {formatDateRange(t.startDate, t.endDate)} · {t.timeZone.replaceAll("_", " ")}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 sm:justify-end">
            <Link to={`/tournaments/${t.id}/desk`} className={buttonVariants()}>
              Score desk
            </Link>
            <Link
              to={`/tournaments/${t.id}/schedule`}
              className={buttonVariants({ variant: "outline" })}
            >
              Schedule
            </Link>
            <Link
              to={`/tournaments/${t.id}/squads`}
              className={buttonVariants({ variant: "outline" })}
            >
              Squads
            </Link>
            <Link
              to={`/tournaments/${t.id}/referees`}
              className={buttonVariants({ variant: "outline" })}
            >
              Referees
            </Link>
            {/* Rendered by the API, not the organiser app: a plain link (decision 0009). */}
            <a
              href={`/t/${t.id}`}
              target="_blank"
              rel="noopener"
              className={buttonVariants({ variant: "outline" })}
            >
              Public site
            </a>
            <Button variant="outline" onClick={() => setEditing(true)}>
              Edit details
            </Button>
          </div>
        </div>
      )}
      <AgeGroupsSection tournament={t} />
      <VenuesSection tournament={t} />
      <RulesSection tournament={t} />
      <DeskVolunteersSection tournament={t} />
      <PublicSiteSection tournament={t} />
    </main>
  );
}
