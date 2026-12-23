import { zodResolver } from "@hookform/resolvers/zod";
import { FORMATS, getFormat } from "@football/engine";
import {
  ageGroupCreateSchema,
  ageGroupFormatSchema,
  type AgeGroup,
  type AgeGroupCreateInput,
  type TournamentDetail,
} from "@football/schemas";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link } from "react-router";
import { Field } from "@/components/form/Field";
import { FormError } from "@/components/form/FormError";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDateRange } from "@/lib/format";
import { useTournamentChange } from "@/lib/tournaments";

/** Age groups with their cap, pools and public standings setting (B2, B4). */
export function AgeGroupsSection({ tournament }: { tournament: TournamentDetail }) {
  const change = useTournamentChange(tournament.id);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);

  return (
    <section aria-labelledby="age-groups-heading" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 id="age-groups-heading" className="text-lg font-semibold">
          Age groups
        </h2>
        {!adding && (
          <Button variant="outline" onClick={() => setAdding(true)}>
            Add age group
          </Button>
        )}
      </div>
      <FormError error={change.error} />
      {adding && (
        <AgeGroupForm
          idPrefix="new-age-group"
          chooseFormat
          submitLabel="Add age group"
          pending={change.isPending}
          onCancel={() => setAdding(false)}
          onSubmit={(body) =>
            change.mutate({ kind: "addAgeGroup", body }, { onSuccess: () => setAdding(false) })
          }
        />
      )}
      {tournament.ageGroups.length === 0 && !adding && (
        <p className="text-muted-foreground">No age groups yet.</p>
      )}
      <ul className="flex flex-col gap-2">
        {tournament.ageGroups.map((ageGroup) => (
          <li key={ageGroup.id}>
            {editing === ageGroup.id ? (
              <AgeGroupForm
                idPrefix={`age-group-${ageGroup.id}`}
                defaultValues={{
                  name: ageGroup.name,
                  teamCap: ageGroup.teamCap,
                  standingsPublic: ageGroup.standingsPublic,
                  bornOnOrAfter: ageGroup.bornOnOrAfter ?? "",
                  format: ageGroup.format,
                }}
                submitLabel="Save age group"
                pending={change.isPending}
                onCancel={() => setEditing(null)}
                onSubmit={({ format: _fixed, ...body }) =>
                  change.mutate(
                    { kind: "updateAgeGroup", ageGroupId: ageGroup.id, body },
                    { onSuccess: () => setEditing(null) },
                  )
                }
              />
            ) : (
              <AgeGroupRow
                tournamentId={tournament.id}
                ageGroup={ageGroup}
                onEdit={() => setEditing(ageGroup.id)}
                onDelete={() => {
                  if (window.confirm(`Delete ${ageGroup.name}?`)) {
                    change.mutate({ kind: "deleteAgeGroup", ageGroupId: ageGroup.id });
                  }
                }}
              />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function AgeGroupRow(props: {
  tournamentId: string;
  ageGroup: AgeGroup;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { ageGroup } = props;
  return (
    <div className="flex flex-col gap-2 rounded-lg border p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-medium">
            <Link
              to={`/tournaments/${props.tournamentId}/age-groups/${ageGroup.id}`}
              className="underline underline-offset-4"
            >
              {ageGroup.name}
            </Link>
          </h3>
          <p className="text-sm text-muted-foreground">
            {ageGroup.teamCount} of {ageGroup.teamCap} teams · Pools{" "}
            {ageGroup.pools.map((p) => p.name).join(", ")} · Standings{" "}
            {ageGroup.standingsPublic ? "shown publicly" : "hidden from the public"}
            {ageGroup.bornOnOrAfter &&
              ` · Born on or after ${formatDateRange(ageGroup.bornOnOrAfter, ageGroup.bornOnOrAfter)}`}
          </p>
          <p className="text-sm text-muted-foreground">{getFormat(ageGroup.format).label}</p>
        </div>
        <div className="flex gap-1">
          <Button variant="ghost" aria-label={`Edit ${ageGroup.name}`} onClick={props.onEdit}>
            Edit
          </Button>
          {ageGroup.teamCount === 0 && (
            <Button variant="ghost" aria-label={`Delete ${ageGroup.name}`} onClick={props.onDelete}>
              Delete
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Add or edit an age group. The format is chosen when it is added and fixed after (B2). */
function AgeGroupForm(props: {
  idPrefix: string;
  /** Show the format choice: only when adding (decision 0011). */
  chooseFormat?: boolean;
  defaultValues?: AgeGroupCreateInput;
  submitLabel: string;
  pending: boolean;
  onSubmit: (body: AgeGroupCreateInput) => void;
  onCancel: () => void;
}) {
  const form = useForm<AgeGroupCreateInput>({
    resolver: zodResolver(ageGroupCreateSchema),
    defaultValues: props.defaultValues ?? {
      name: "",
      teamCap: 16,
      standingsPublic: true,
      bornOnOrAfter: "",
      format: "POOLS_4X4_CUP8_PLATE8",
    },
  });
  const { errors } = form.formState;
  const p = props.idPrefix;
  return (
    <form
      noValidate
      onSubmit={(e) => void form.handleSubmit(props.onSubmit)(e)}
      className="flex flex-col gap-3 rounded-lg border p-4"
    >
      <div className="grid grid-cols-2 gap-3">
        <Field id={`${p}-name`} label="Name, e.g. U10" error={errors.name?.message}>
          {(aria) => <Input {...aria} {...form.register("name")} />}
        </Field>
        <Field id={`${p}-cap`} label="Team cap" error={errors.teamCap?.message}>
          {(aria) => (
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              {...aria}
              {...form.register("teamCap")}
            />
          )}
        </Field>
      </div>
      {props.chooseFormat && (
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-sm font-medium">Format</legend>
          {ageGroupFormatSchema.options.map((id) => (
            <label key={id} className="flex min-h-11 items-center gap-3 md:min-h-8">
              <input type="radio" className="size-5" value={id} {...form.register("format")} />
              {FORMATS[id]?.label ?? id}
            </label>
          ))}
        </fieldset>
      )}
      <Field
        id={`${p}-born`}
        label="Players born on or after (optional, for passport checks)"
        error={errors.bornOnOrAfter?.message}
      >
        {(aria) => (
          <Input type="date" className="max-w-48" {...aria} {...form.register("bornOnOrAfter")} />
        )}
      </Field>
      <label className="flex min-h-11 items-center gap-3 md:min-h-8">
        <input type="checkbox" className="size-5" {...form.register("standingsPublic")} />
        Show standings on the public site
      </label>
      <div className="flex gap-2">
        <Button type="submit" disabled={props.pending}>
          {props.submitLabel}
        </Button>
        <Button type="button" variant="outline" onClick={props.onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
