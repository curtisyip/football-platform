import type { AgeGroupDetail, Team } from "@football/schemas";
import { useState } from "react";
import { Link } from "react-router";
import { FormError } from "@/components/form/FormError";
import { TeamForm } from "@/components/TeamForm";
import { Warnings } from "@/components/Warnings";
import { Button, buttonVariants } from "@/components/ui/button";
import type { useAgeGroupChange } from "@/lib/age-groups";

type Change = ReturnType<typeof useAgeGroupChange>;

/** The age group's teams: add, edit, withdraw and reinstate (C2, C3). */
export function TeamsSection({ ageGroup, change }: { ageGroup: AgeGroupDetail; change: Change }) {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const confirmed = ageGroup.teams.filter((t) => t.status === "CONFIRMED");
  const withdrawn = ageGroup.teams.filter((t) => t.status === "WITHDRAWN");
  const full = confirmed.length >= ageGroup.teamCap;

  return (
    <section aria-labelledby="teams-heading" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 id="teams-heading" className="text-lg font-semibold">
          Teams{" "}
          <span className="font-normal text-muted-foreground">
            ({confirmed.length} of {ageGroup.teamCap})
          </span>
        </h2>
        {!adding && !full && ageGroup.drawLockedAt === null && (
          <Button variant="outline" onClick={() => setAdding(true)}>
            Add team
          </Button>
        )}
      </div>
      <FormError error={change.error} />
      <Warnings warnings={change.data?.warnings} />
      {adding && (
        <TeamForm
          idPrefix="new-team"
          submitLabel="Add team"
          pending={change.isPending}
          onCancel={() => setAdding(false)}
          onSubmit={(body) =>
            change.mutate({ kind: "addTeam", body }, { onSuccess: () => setAdding(false) })
          }
        />
      )}
      {ageGroup.teams.length === 0 && !adding && (
        <p className="text-muted-foreground">No teams yet.</p>
      )}
      <ul className="flex flex-col divide-y rounded-lg border">
        {[...confirmed, ...withdrawn].map((team) => (
          <li key={team.id} className="p-3">
            {editing === team.id ? (
              <TeamForm
                idPrefix={`team-${team.id}`}
                defaultValues={toInput(team)}
                submitLabel="Save team"
                pending={change.isPending}
                onCancel={() => setEditing(null)}
                onSubmit={(body) =>
                  change.mutate(
                    { kind: "updateTeam", teamId: team.id, body },
                    { onSuccess: () => setEditing(null) },
                  )
                }
              />
            ) : (
              <TeamRow
                team={team}
                pending={change.isPending}
                onEdit={() => setEditing(team.id)}
                onWithdraw={() => {
                  if (window.confirm(`Withdraw ${team.name}? It will also leave its pool.`)) {
                    change.mutate({ kind: "withdraw", teamId: team.id });
                  }
                }}
                onReinstate={() => change.mutate({ kind: "reinstate", teamId: team.id })}
              />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function TeamRow(props: {
  team: Team;
  pending: boolean;
  onEdit: () => void;
  onWithdraw: () => void;
  onReinstate: () => void;
}) {
  const { team } = props;
  const withdrawn = team.status === "WITHDRAWN";
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className={withdrawn ? "text-muted-foreground" : undefined}>
        <p className="font-medium">
          {team.name}
          {team.seed !== null && <span className="ml-2 text-sm font-normal">Seed {team.seed}</span>}
          {withdrawn && <span className="ml-2 text-sm font-normal">Withdrawn</span>}
        </p>
        <p className="text-sm text-muted-foreground">{team.club.name}</p>
      </div>
      <div className="flex flex-wrap gap-1">
        <Link
          to={`/teams/${team.id}`}
          aria-label={`Players and managers of ${team.name}`}
          className={buttonVariants({ variant: "ghost" })}
        >
          Players
        </Link>
        <Button variant="ghost" aria-label={`Edit ${team.name}`} onClick={props.onEdit}>
          Edit
        </Button>
        {withdrawn ? (
          <Button
            variant="ghost"
            aria-label={`Reinstate ${team.name}`}
            disabled={props.pending}
            onClick={props.onReinstate}
          >
            Reinstate
          </Button>
        ) : (
          <Button
            variant="ghost"
            aria-label={`Withdraw ${team.name}`}
            disabled={props.pending}
            onClick={props.onWithdraw}
          >
            Withdraw
          </Button>
        )}
      </div>
    </div>
  );
}

function toInput(team: Team) {
  return {
    name: team.name,
    clubName: team.club.name,
    seed: team.seed ?? "",
    contactName: team.contactName ?? "",
    contactEmail: team.contactEmail ?? "",
    contactPhone: team.contactPhone ?? "",
  };
}
