import type { Player, Squad } from "@football/schemas";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { FormError } from "@/components/form/FormError";
import { OneTimePassword } from "@/components/OneTimePassword";
import { PlayerForm } from "@/components/PlayerForm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/lib/api";
import { formatDateRange } from "@/lib/format";
import { squadQuery, useNewManagerPassword, useSquadChange } from "@/lib/squads";

const day = (d: string) => formatDateRange(d, d);

/**
 * A team's squad (P1 to P4; decision 0018), for its managers and the organiser. Only the
 * organiser checks passports and manages the team's manager accounts.
 */
export function SquadPage() {
  const { teamId = "" } = useParams();
  const squad = useQuery(squadQuery(teamId));

  if (squad.isPending) {
    return (
      <p role="status" className="p-4">
        Loading…
      </p>
    );
  }
  if (squad.isError) {
    const notFound = squad.error instanceof ApiError && squad.error.status === 404;
    return (
      <main className="mx-auto flex max-w-2xl flex-col gap-4 p-4">
        <h1 className="text-2xl font-semibold">
          {notFound ? "Team not found" : "Could not load the team"}
        </h1>
        <Link to="/" className="underline underline-offset-4">
          Back to the start
        </Link>
      </main>
    );
  }
  const s = squad.data;
  const { team } = s;
  const organiser = s.access === "organiser";
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 p-4">
      {organiser ? (
        <Link
          to={`/tournaments/${team.tournament.id}/age-groups/${team.ageGroup.id}`}
          className="text-sm underline underline-offset-4"
        >
          {team.tournament.name} · {team.ageGroup.name}
        </Link>
      ) : (
        <Link to="/" className="text-sm underline underline-offset-4">
          My teams
        </Link>
      )}
      <div>
        <h1 className="text-2xl font-semibold">{team.name}</h1>
        <p className="text-muted-foreground">
          {team.clubName} · {team.ageGroup.name} · {team.tournament.name},{" "}
          {formatDateRange(team.tournament.startDate, team.tournament.endDate)}
          {team.status === "WITHDRAWN" && " · Withdrawn"}
        </p>
      </div>
      <PlayersSection squad={s} />
      {organiser && <ManagersSection squad={s} />}
    </main>
  );
}

function PlayersSection({ squad }: { squad: Squad }) {
  const change = useSquadChange(squad.team.id);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const organiser = squad.access === "organiser";
  const cutOff = squad.team.ageGroup.bornOnOrAfter;
  const checked = squad.players.filter((p) => p.passportCheckedAt !== null).length;

  return (
    <section aria-labelledby="players-heading" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 id="players-heading" className="text-lg font-semibold">
          Players{" "}
          <span className="font-normal text-muted-foreground">
            ({squad.players.length}
            {squad.players.length > 0 && `, ${checked} passports checked`})
          </span>
        </h2>
        {!adding && (
          <Button variant="outline" onClick={() => setAdding(true)}>
            Add player
          </Button>
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        Names and shirt numbers appear on the public team page. Dates of birth and passports are
        seen only by the team's managers and the organiser.
        {cutOff && ` Players should be born on or after ${day(cutOff)}.`}
      </p>
      <FormError error={change.error} />
      {squad.warnings.length > 0 && (
        <div role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
          <p className="font-medium">To check:</p>
          <ul className="list-disc pl-5">
            {squad.warnings.map((w) => (
              <li key={`${w.playerId}-${w.code}`}>{w.message}</li>
            ))}
          </ul>
        </div>
      )}
      {adding && (
        <PlayerForm
          idPrefix="new-player"
          submitLabel="Add player"
          pending={change.isPending}
          onCancel={() => setAdding(false)}
          onSubmit={(body) =>
            change.mutate({ kind: "addPlayer", body }, { onSuccess: () => setAdding(false) })
          }
        />
      )}
      {squad.players.length === 0 && !adding && (
        <p className="text-muted-foreground">No players yet.</p>
      )}
      {squad.players.length > 0 && (
        <ul className="flex flex-col divide-y rounded-lg border bg-card">
          {squad.players.map((player) => (
            <li key={player.id} className="p-3">
              {editing === player.id ? (
                <PlayerForm
                  idPrefix={`player-${player.id}`}
                  defaultValues={toInput(player)}
                  submitLabel="Save player"
                  pending={change.isPending}
                  onCancel={() => setEditing(null)}
                  onSubmit={(body) =>
                    change.mutate(
                      { kind: "updatePlayer", playerId: player.id, body },
                      { onSuccess: () => setEditing(null) },
                    )
                  }
                />
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <span
                      aria-hidden="true"
                      className="inline-flex min-w-9 justify-center rounded-md bg-primary px-1.5 py-0.5 text-sm font-extrabold text-primary-foreground"
                    >
                      {player.shirtNumber ?? "–"}
                    </span>
                    <div>
                      <p className="font-medium">
                        {player.fullName}
                        {player.shirtNumber !== null && (
                          <span className="sr-only">, shirt {player.shirtNumber}</span>
                        )}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        Born {day(player.birthDate)} ·{" "}
                        {player.passportNumber
                          ? `Passport ${player.passportNumber}${player.passportExpiry ? `, expires ${day(player.passportExpiry)}` : ""}`
                          : "No passport yet"}{" "}
                        ·{" "}
                        <span
                          className={
                            player.passportCheckedAt ? "font-medium text-primary" : undefined
                          }
                        >
                          {player.passportCheckedAt ? "Checked" : "Not checked"}
                        </span>
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {organiser && player.passportNumber && (
                      <Button
                        variant="ghost"
                        disabled={change.isPending}
                        aria-label={`${player.passportCheckedAt ? "Undo passport check for" : "Mark passport checked for"} ${player.fullName}`}
                        onClick={() =>
                          change.mutate({
                            kind: "checkPassport",
                            playerId: player.id,
                            checked: player.passportCheckedAt === null,
                          })
                        }
                      >
                        {player.passportCheckedAt ? "Undo check" : "Mark checked"}
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      aria-label={`Edit ${player.fullName}`}
                      onClick={() => setEditing(player.id)}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      aria-label={`Remove ${player.fullName}`}
                      disabled={change.isPending}
                      onClick={() => {
                        if (window.confirm(`Remove ${player.fullName} from the squad?`)) {
                          change.mutate({ kind: "removePlayer", playerId: player.id });
                        }
                      }}
                    >
                      Remove
                    </Button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ManagersSection({ squad }: { squad: Squad }) {
  const change = useSquadChange(squad.team.id);
  const reset = useNewManagerPassword(squad.team.id);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [shown, setShown] = useState<{ name: string; email: string; password: string } | null>(
    null,
  );

  return (
    <section aria-labelledby="managers-heading" className="flex flex-col gap-3">
      <h2 id="managers-heading" className="text-lg font-semibold">
        Team managers
      </h2>
      <p className="text-sm text-muted-foreground">
        A team manager signs in to add and edit this team's players. Nothing is emailed: you get a
        password to pass on yourself.
      </p>
      {shown && <OneTimePassword {...shown} onDone={() => setShown(null)} />}
      <FormError error={change.error ?? reset.error} />
      {squad.managers.length === 0 ? (
        <p className="text-sm text-muted-foreground">No team managers yet.</p>
      ) : (
        <ul className="flex flex-col divide-y rounded-lg border bg-card">
          {squad.managers.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 p-2">
              <span>
                <span className="block">{m.name}</span>
                <span className="block text-sm text-muted-foreground">{m.email}</span>
              </span>
              <span className="flex gap-1">
                {m.canResetPassword && (
                  <Button
                    variant="outline"
                    disabled={reset.isPending}
                    aria-label={`New password for ${m.name}`}
                    onClick={() => {
                      if (
                        window.confirm(
                          `Make a new password for ${m.name}? They will be signed out.`,
                        )
                      ) {
                        reset.mutate(m.id, {
                          onSuccess: (r) =>
                            setShown({ name: m.name, email: m.email, password: r.password }),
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
                  aria-label={`Remove ${m.name}`}
                  onClick={() => {
                    if (window.confirm(`Remove ${m.name} as a manager of ${squad.team.name}?`)) {
                      change.mutate({ kind: "removeManager", userId: m.id });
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
            { kind: "addManager", body },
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
          <label htmlFor="manager-name" className="text-sm font-medium">
            Manager's name
          </label>
          <Input
            id="manager-name"
            autoComplete="off"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="flex flex-1 flex-col gap-2">
          <label htmlFor="manager-email" className="text-sm font-medium">
            Manager's email
          </label>
          <Input
            id="manager-email"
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
          Add team manager
        </Button>
      </form>
    </section>
  );
}

function toInput(p: Player) {
  return {
    fullName: p.fullName,
    birthDate: p.birthDate,
    shirtNumber: p.shirtNumber ?? "",
    passportNumber: p.passportNumber ?? "",
    passportExpiry: p.passportExpiry ?? "",
  };
}
