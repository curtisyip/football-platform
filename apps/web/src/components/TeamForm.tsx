import { zodResolver } from "@hookform/resolvers/zod";
import { clubNameKey, findSimilarClubs } from "@football/engine";
import { teamInputSchema, type TeamInput } from "@football/schemas";
import { useQuery } from "@tanstack/react-query";
import { useForm, useWatch } from "react-hook-form";
import { Field } from "@/components/form/Field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { clubsQuery } from "@/lib/age-groups";

/**
 * Add or edit a team (C2, C3). The club field suggests the organiser's clubs and warns,
 * as you type, when a new name looks like an existing club. It never blocks (rule 6).
 * The contact is one adult; there are no player fields (C5).
 */
export function TeamForm(props: {
  idPrefix: string;
  defaultValues?: TeamInput;
  submitLabel: string;
  pending: boolean;
  onSubmit: (body: TeamInput) => void;
  onCancel: () => void;
}) {
  const clubs = useQuery(clubsQuery);
  const form = useForm<TeamInput>({
    resolver: zodResolver(teamInputSchema),
    defaultValues: props.defaultValues ?? {
      name: "",
      clubName: "",
      seed: "",
      contactName: "",
      contactEmail: "",
      contactPhone: "",
    },
  });
  const { errors } = form.formState;
  const p = props.idPrefix;

  const clubName = useWatch({ control: form.control, name: "clubName" }) ?? "";
  const known = clubs.data ?? [];
  const exact = known.some((c) => clubNameKey(c.name) === clubNameKey(clubName));
  const similar = clubName.trim() && !exact ? findSimilarClubs(clubName, known) : [];

  return (
    <form
      noValidate
      onSubmit={(e) => void form.handleSubmit(props.onSubmit)(e)}
      className="flex flex-col gap-3 rounded-lg border p-4"
    >
      <Field id={`${p}-name`} label="Team name" error={errors.name?.message}>
        {(aria) => <Input {...aria} {...form.register("name")} />}
      </Field>
      <Field id={`${p}-club`} label="Club" error={errors.clubName?.message}>
        {(aria) => (
          <Input list={`${p}-clubs`} autoComplete="off" {...aria} {...form.register("clubName")} />
        )}
      </Field>
      <datalist id={`${p}-clubs`}>
        {known.map((c) => (
          <option key={c.id} value={c.name} />
        ))}
      </datalist>
      {similar.length > 0 && (
        <div
          role="status"
          className="flex flex-col gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-950"
        >
          {similar.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center justify-between gap-2">
              <span>
                Looks like existing club <strong>{c.name}</strong>. A new club will be created
                unless you use it.
              </span>
              <Button
                type="button"
                variant="outline"
                onClick={() => form.setValue("clubName", c.name, { shouldValidate: true })}
              >
                Use {c.name}
              </Button>
            </div>
          ))}
        </div>
      )}
      <Field id={`${p}-seed`} label="Seed (optional)" error={errors.seed?.message}>
        {(aria) => (
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            className="max-w-28"
            {...aria}
            {...form.register("seed")}
          />
        )}
      </Field>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 text-sm font-medium">Team contact (an adult, optional)</legend>
        <Field id={`${p}-contact-name`} label="Name" error={errors.contactName?.message}>
          {(aria) => <Input autoComplete="off" {...aria} {...form.register("contactName")} />}
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id={`${p}-contact-email`} label="Email" error={errors.contactEmail?.message}>
            {(aria) => (
              <Input
                type="email"
                inputMode="email"
                autoComplete="off"
                {...aria}
                {...form.register("contactEmail")}
              />
            )}
          </Field>
          <Field id={`${p}-contact-phone`} label="Phone" error={errors.contactPhone?.message}>
            {(aria) => (
              <Input type="tel" autoComplete="off" {...aria} {...form.register("contactPhone")} />
            )}
          </Field>
        </div>
      </fieldset>
      <div className="flex gap-2">
        <Button type="submit" disabled={props.pending}>
          {props.pending ? "Saving…" : props.submitLabel}
        </Button>
        <Button type="button" variant="outline" onClick={props.onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
