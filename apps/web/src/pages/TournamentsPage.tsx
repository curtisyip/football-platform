import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { buttonVariants } from "@/components/ui/button";
import { currentUserQuery } from "@/lib/auth";
import { formatDateRange } from "@/lib/format";
import { tournamentsQuery } from "@/lib/tournaments";

/** The organiser's tournaments, or the ones a desk volunteer scores, newest first. */
export function TournamentsPage() {
  const me = useQuery(currentUserQuery);
  const tournaments = useQuery(tournamentsQuery);
  const isOrganiser = me.data?.role === "ORGANISER";

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-4 p-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Tournaments</h1>
        {isOrganiser && (
          <Link to="/tournaments/new" className={buttonVariants()}>
            New tournament
          </Link>
        )}
      </div>
      {tournaments.isPending && <p role="status">Loading…</p>}
      {tournaments.isError && <p role="alert">Could not load tournaments. Reload to try again.</p>}
      {tournaments.data?.length === 0 && (
        <p className="text-muted-foreground">
          {isOrganiser
            ? "No tournaments yet. Create your first one."
            : "No tournaments to show yet."}
        </p>
      )}
      <ul className="flex flex-col gap-2">
        {tournaments.data?.map((t) => (
          <li key={t.id}>
            <Link
              to={t.access === "desk" ? `/tournaments/${t.id}/desk` : `/tournaments/${t.id}`}
              className="block rounded-lg border p-4 hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <span className="block font-medium">{t.name}</span>
              <span className="block text-sm text-muted-foreground">
                {formatDateRange(t.startDate, t.endDate)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
