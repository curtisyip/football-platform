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
          <div className="flex gap-2">
            <Link to="/clubs" className={buttonVariants({ variant: "outline" })}>
              Club logos
            </Link>
            <Link to="/tournaments/new" className={buttonVariants()}>
              New tournament
            </Link>
          </div>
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
              className="block rounded-2xl border border-t-4 border-t-primary bg-card p-4 shadow-[0_1px_2px_rgb(16_40_24/0.06),0_2px_8px_rgb(16_40_24/0.04)] transition-colors hover:border-primary/40 hover:bg-secondary/40 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <span className="block text-lg font-bold">{t.name}</span>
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
