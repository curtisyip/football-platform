import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { PoolsSection } from "@/components/PoolsSection";
import { TeamsSection } from "@/components/TeamsSection";
import { ApiError } from "@/lib/api";
import { ageGroupQuery, useAgeGroupChange } from "@/lib/age-groups";

/** One age group: its pools and teams (C2, C3, D3, D6). */
export function AgeGroupPage() {
  const { tournamentId = "", ageGroupId = "" } = useParams();
  const ageGroup = useQuery(ageGroupQuery(tournamentId, ageGroupId));
  const change = useAgeGroupChange(tournamentId, ageGroupId);

  if (ageGroup.isPending)
    return (
      <p role="status" className="p-4">
        Loading…
      </p>
    );
  if (ageGroup.isError) {
    const notFound = ageGroup.error instanceof ApiError && ageGroup.error.status === 404;
    return (
      <main className="mx-auto flex max-w-2xl flex-col gap-4 p-4">
        <h1 className="text-2xl font-semibold">
          {notFound ? "Age group not found" : "Could not load the age group"}
        </h1>
        <Link to="/" className="underline underline-offset-4">
          Back to tournaments
        </Link>
      </main>
    );
  }

  const a = ageGroup.data;
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 p-4">
      <Link to={`/tournaments/${tournamentId}`} className="text-sm underline underline-offset-4">
        {a.tournament.name}
      </Link>
      <h1 className="text-2xl font-semibold">{a.name}</h1>
      <PoolsSection ageGroup={a} change={change} />
      <TeamsSection ageGroup={a} change={change} />
    </main>
  );
}
