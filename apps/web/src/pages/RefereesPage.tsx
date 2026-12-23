import type { RefereeBoard } from "@football/schemas";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { FormError } from "@/components/form/FormError";
import { OneTimePassword } from "@/components/OneTimePassword";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/lib/api";
import { formatDateRange } from "@/lib/format";
import {
  byDay,
  refereeBoardQuery,
  statusWords,
  useNewRefereePassword,
  useRefereeChange,
} from "@/lib/referees";

/** The organiser's referees and appointments (R1, R2; decision 0018 §6). */
export function RefereesPage() {
  const { tournamentId = "" } = useParams();
  const board = useQuery(refereeBoardQuery(tournamentId));

  if (board.isPending) {
    return (
      <p role="status" className="p-4">
        Loading…
      </p>
    );
  }
  if (board.isError) {
    const notFound = board.error instanceof ApiError && board.error.status === 404;
    return (
      <main className="mx-auto flex max-w-2xl flex-col gap-4 p-4">
        <h1 className="text-2xl font-semibold">
          {notFound ? "Tournament not found" : "Could not load the referees"}
        </h1>
        <Link to="/" className="underline underline-offset-4">
          Back to tournaments
        </Link>
      </main>
    );
  }
  const b = board.data;
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 p-4">
      <Link to={`/tournaments/${tournamentId}`} className="text-sm underline underline-offset-4">
        {b.tournament.name}
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Referees</h1>
        <Link
          to={`/tournaments/${tournamentId}/match-sheets`}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          Print match sheets
        </Link>
      </div>
      <RefereesSection board={b} />
      <AppointmentsSection board={b} />
    </main>
  );
}

function RefereesSection({ board }: { board: RefereeBoard }) {
  const change = useRefereeChange(board.tournament.id);
  const reset = useNewRefereePassword(board.tournament.id);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [shown, setShown] = useState<{ name: string; email: string; password: string } | null>(
    null,
  );
  return (
    <section aria-labelledby="referees-heading" className="flex flex-col gap-3">
      <h2 id="referees-heading" className="text-lg font-semibold">
        Referees
      </h2>
      <p className="text-sm text-muted-foreground">
        A referee signs in to see the matches you appoint them to. Nothing is emailed: you get a
        password to pass on yourself. Referees' names are not shown on the public site.
      </p>
      {shown && <OneTimePassword {...shown} onDone={() => setShown(null)} />}
      <FormError error={change.error ?? reset.error} />
      {board.referees.length === 0 ? (
        <p className="text-sm text-muted-foreground">No referees yet.</p>
      ) : (
        <ul className="flex flex-col divide-y rounded-lg border bg-card">
          {board.referees.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 p-2">
              <span>
                <span className="block">{r.name}</span>
                <span className="block text-sm text-muted-foreground">
                  {r.email} · {r.appointments} {r.appointments === 1 ? "match" : "matches"}
                </span>
              </span>
              <span className="flex flex-wrap gap-1">
                {r.canResetPassword && (
                  <Button
                    variant="outline"
                    disabled={reset.isPending}
                    aria-label={`New password for ${r.name}`}
                    onClick={() => {
                      if (
                        window.confirm(
                          `Make a new password for ${r.name}? They will be signed out.`,
                        )
                      ) {
                        reset.mutate(r.id, {
                          onSuccess: (res) =>
                            setShown({ name: r.name, email: r.email, password: res.password }),
                        });
                      }
                    }}
                  >
                    New password
                  </Button>
                )}
                <Button
                  variant="outline"
                  disabled={change.isPending}
                  aria-label={`Remove ${r.name}`}
                  onClick={() => {
                    const also =
                      r.appointments > 0
                        ? ` Their ${r.appointments} ${r.appointments === 1 ? "appointment" : "appointments"} will be cleared.`
                        : "";
                    if (window.confirm(`Remove ${r.name} as a referee?${also}`)) {
                      change.mutate({ kind: "remove", userId: r.id });
                    }
                  }}
                >
                  Remove
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex flex-col gap-2 sm:flex-row sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          const body = { name, email };
          change.mutate(
            { kind: "add", body },
            {
              onSuccess: (r) => {
                setName("");
                setEmail("");
                setShown(
                  r.password
                    ? { name: body.name.trim(), email: body.email.trim(), password: r.password }
                    : null,
                );
              },
            },
          );
        }}
      >
        <div className="flex flex-1 flex-col gap-2">
          <label htmlFor="referee-name" className="text-sm font-medium">
            Referee's name
          </label>
          <Input
            id="referee-name"
            autoComplete="off"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="flex flex-1 flex-col gap-2">
          <label htmlFor="referee-email" className="text-sm font-medium">
            Referee's email
          </label>
          <Input
            id="referee-email"
            type="email"
            autoComplete="off"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <Button
          type="submit"
          disabled={change.isPending || name.trim() === "" || email.trim() === ""}
        >
          Add referee
        </Button>
      </form>
    </section>
  );
}

function AppointmentsSection({ board }: { board: RefereeBoard }) {
  const change = useRefereeChange(board.tournament.id);
  const clashing = new Set(board.warnings.flatMap((w) => w.fixtureIds));
  return (
    <section aria-labelledby="appointments-heading" className="flex flex-col gap-3">
      <h2 id="appointments-heading" className="text-lg font-semibold">
        Appointments
      </h2>
      {board.matches.length === 0 ? (
        <p className="text-muted-foreground">
          No matches yet. Matches appear once an age group's draw is locked.
        </p>
      ) : board.referees.length === 0 ? (
        <p className="text-muted-foreground">Add a referee above to appoint them to matches.</p>
      ) : null}
      <FormError error={change.error} />
      {board.warnings.length > 0 && (
        <div role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
          <p className="font-medium">
            {board.warnings.length === 1 ? "A clash" : "Clashes"} to check (saved anyway):
          </p>
          <ul className="list-disc pl-5">
            {board.warnings.map((w) => (
              <li key={w.fixtureIds.join()}>{w.message}</li>
            ))}
          </ul>
        </div>
      )}
      {board.referees.length > 0 &&
        byDay(board.matches).map((group) => (
          <div key={group.date ?? "none"} className="flex flex-col gap-2">
            <h3 className="font-semibold">
              {group.date ? formatDateRange(group.date, group.date) : "Day not set"}
            </h3>
            <ul className="flex flex-col divide-y rounded-lg border bg-card">
              {group.matches.map((m) => {
                const when = m.placement
                  ? `${m.placement.time} · ${m.placement.pitchName}, ${m.placement.venueName}`
                  : "Time and pitch not set";
                const status = statusWords(m.status);
                const selectId = `referee-${m.fixtureId}`;
                return (
                  <li
                    key={m.fixtureId}
                    className={`flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between ${clashing.has(m.fixtureId) ? "bg-amber-50" : ""}`}
                  >
                    <div>
                      <p className="text-sm text-muted-foreground">
                        {when}
                        {status && ` · ${status}`}
                      </p>
                      <p className="font-medium">
                        {m.ageGroupName} {m.label}
                      </p>
                      <p className="text-sm">
                        {m.home.name} v {m.away.name}
                      </p>
                    </div>
                    <label htmlFor={selectId} className="sr-only">
                      Referee for {m.ageGroupName} {m.label}, {m.home.name} v {m.away.name}
                    </label>
                    <select
                      id={selectId}
                      className="h-11 rounded-lg border border-input bg-card px-2 sm:h-9 sm:w-56"
                      value={m.refereeId ?? ""}
                      disabled={change.isPending}
                      onChange={(e) =>
                        change.mutate({
                          kind: "appoint",
                          fixtureId: m.fixtureId,
                          refereeId: e.target.value || null,
                        })
                      }
                    >
                      <option value="">No referee</option>
                      {board.referees.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
    </section>
  );
}
