import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { myTeamsQuery } from "@/lib/squads";

/** A team manager's home page: the teams whose players they look after (decision 0018 §3). */
export function MyTeamsPage() {
  const teams = useQuery(myTeamsQuery);
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-4 p-4">
      <h1 className="text-2xl font-semibold">My teams</h1>
      {teams.isPending && <p role="status">Loading…</p>}
      {teams.isError && <p role="alert">Could not load your teams. Reload to try again.</p>}
      {teams.data?.length === 0 && (
        <p className="text-muted-foreground">
          No teams yet. Ask the tournament organiser to add you as a team manager.
        </p>
      )}
      <ul className="flex flex-col gap-2">
        {teams.data?.map((t) => (
          <li key={t.id}>
            <Link
              to={`/teams/${t.id}`}
              className="block rounded-2xl border border-t-4 border-t-primary bg-card p-4 shadow-[0_1px_2px_rgb(16_40_24/0.06),0_2px_8px_rgb(16_40_24/0.04)] transition-colors hover:border-primary/40 hover:bg-secondary/40 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <span className="block text-lg font-bold">{t.name}</span>
              <span className="block text-sm text-muted-foreground">
                {t.clubName} · {t.ageGroupName} · {t.tournamentName} · {t.playerCount}{" "}
                {t.playerCount === 1 ? "player" : "players"}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
