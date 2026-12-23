import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { buttonVariants } from "@/components/ui/button";
import { formatDateRange } from "@/lib/format";
import { byDay, myMatchesQuery, statusWords } from "@/lib/referees";

/** A referee's home page: the matches they are appointed to, by day (R3; decision 0018). */
export function MyMatchesPage() {
  const matches = useQuery(myMatchesQuery);
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">My matches</h1>
        {matches.data && matches.data.length > 0 && (
          <Link
            to="/my/match-sheets"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Print match sheets
          </Link>
        )}
      </div>
      {matches.isPending && <p role="status">Loading…</p>}
      {matches.isError && <p role="alert">Could not load your matches. Reload to try again.</p>}
      {matches.data?.length === 0 && (
        <p className="text-muted-foreground">
          No appointments yet. The tournament organiser appoints you to matches.
        </p>
      )}
      {matches.data &&
        byDay(matches.data).map((group) => (
          <section
            key={group.date ?? "none"}
            aria-label={group.date ? formatDateRange(group.date, group.date) : "Day not set"}
            className="flex flex-col gap-2"
          >
            <h2 className="text-lg font-semibold">
              {group.date ? formatDateRange(group.date, group.date) : "Day not set"}
            </h2>
            <ul className="flex flex-col gap-2">
              {group.matches.map((m) => {
                const status = statusWords(m.status);
                return (
                  <li
                    key={m.fixtureId}
                    className="rounded-2xl border border-l-4 border-l-primary bg-card p-4"
                  >
                    <p className="text-lg font-bold">
                      {m.placement ? m.placement.time : "Time to be set"}
                      {m.placement && (
                        <span className="font-normal text-muted-foreground">
                          {" "}
                          · {m.placement.pitchName}, {m.placement.venueName}
                        </span>
                      )}
                    </p>
                    <p className="font-medium">
                      {m.home.name} v {m.away.name}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {m.tournament.name} · {m.ageGroupName} {m.label}
                      {status && (
                        <>
                          {" · "}
                          <strong className="text-foreground">{status}</strong>
                        </>
                      )}
                    </p>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
    </main>
  );
}
