import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { DrawSection } from "@/components/DrawSection";
import { ExportsSection } from "@/components/ExportsSection";
import { FixturesSection } from "@/components/FixturesSection";
import { MatchDaysSection } from "@/components/MatchDaysSection";
import { PoolsSection } from "@/components/PoolsSection";
import { BracketSection } from "@/components/BracketSection";
import { StandingsSection } from "@/components/StandingsSection";
import { TeamsSection } from "@/components/TeamsSection";
import { SectionMenu } from "@/components/SectionMenu";
import { StructureSection } from "@/components/StructureSection";
import { ApiError } from "@/lib/api";
import { ageGroupQuery, useAgeGroupChange } from "@/lib/age-groups";

/** One age group: draw, pools, fixtures and teams (C2, C3, D3, D4, D6, E1). */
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
  const locked = a.drawLockedAt !== null;
  // The stages after the draw's groups: "Cup and Plate", "Final", "Playoff A, Playoff B".
  const knockoutLabel =
    a.structure.stages
      .slice(1)
      .map((s) => s.name)
      .join(", ") || "Later stages";
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 p-4">
      <Link to={`/tournaments/${tournamentId}`} className="text-sm underline underline-offset-4">
        {a.tournament.name}
      </Link>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-semibold">{a.name}</h1>
        <a
          href={`/t/${tournamentId}/a/${a.id}`}
          target="_blank"
          rel="noopener"
          className="text-sm underline underline-offset-4"
        >
          Public page
        </a>
      </div>
      <SectionMenu
        sections={[
          ["structure-heading", "Stages"],
          ["draw-heading", "Draw"],
          ["pools-heading", "Pools"],
          ...(locked
            ? ([
                ["standings-heading", "Standings"],
                ["brackets-heading", knockoutLabel],
              ] as const)
            : []),
          ...(a.matchDays.length > 0 ? ([["match-days-heading", "Match days"]] as const) : []),
          ...(a.fixtures.length > 0 ? ([["fixtures-heading", "Fixtures"]] as const) : []),
          ["teams-heading", "Teams"],
        ]}
      />
      <StructureSection ageGroup={a} change={change} />
      <DrawSection tournamentId={tournamentId} ageGroup={a} change={change} />
      <PoolsSection ageGroup={a} change={change} />
      <StandingsSection tournamentId={tournamentId} ageGroup={a} />
      {locked && a.structure.stages.length > 1 && (
        <BracketSection tournamentId={tournamentId} ageGroupId={a.id} title={knockoutLabel} />
      )}
      <MatchDaysSection ageGroup={a} change={change} />
      <FixturesSection ageGroup={a} />
      <TeamsSection ageGroup={a} change={change} />
      {locked && <ExportsSection tournamentId={tournamentId} ageGroupId={a.id} />}
    </main>
  );
}
