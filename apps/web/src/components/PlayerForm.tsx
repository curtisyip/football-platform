import { zodResolver } from "@hookform/resolvers/zod";
import { playerInputSchema, type PlayerInput } from "@football/schemas";
import { useForm } from "react-hook-form";
import { Field } from "@/components/form/Field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/**
 * Add or edit a player (P1; decision 0018). Only these fields exist (rule 11): no photos,
 * addresses, schools, medical or parents' details.
 */
export function PlayerForm(props: {
  idPrefix: string;
  defaultValues?: PlayerInput;
  submitLabel: string;
  pending: boolean;
  onSubmit: (body: PlayerInput) => void;
  onCancel: () => void;
}) {
  const form = useForm<PlayerInput>({
    resolver: zodResolver(playerInputSchema),
    defaultValues: props.defaultValues ?? {
      fullName: "",
      birthDate: "",
      shirtNumber: "",
      passportNumber: "",
      passportExpiry: "",
    },
  });
  const { errors } = form.formState;
  const p = props.idPrefix;
  return (
    <form
      noValidate
      onSubmit={(e) => void form.handleSubmit(props.onSubmit)(e)}
      className="flex flex-col gap-3 rounded-lg border bg-card p-4"
    >
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <Field id={`${p}-name`} label="Full name" error={errors.fullName?.message}>
          {(aria) => <Input autoComplete="off" {...aria} {...form.register("fullName")} />}
        </Field>
        <Field id={`${p}-shirt`} label="Shirt number" error={errors.shirtNumber?.message}>
          {(aria) => (
            <Input
              type="number"
              inputMode="numeric"
              min={0}
              max={99}
              className="sm:w-28"
              {...aria}
              {...form.register("shirtNumber")}
            />
          )}
        </Field>
      </div>
      <Field id={`${p}-birth`} label="Date of birth" error={errors.birthDate?.message}>
        {(aria) => (
          <Input type="date" className="max-w-48" {...aria} {...form.register("birthDate")} />
        )}
      </Field>
      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-medium">
          Passport (optional until the organiser checks it)
        </legend>
        <Field id={`${p}-passport`} label="Passport number" error={errors.passportNumber?.message}>
          {(aria) => <Input autoComplete="off" {...aria} {...form.register("passportNumber")} />}
        </Field>
        <Field id={`${p}-expiry`} label="Expiry date" error={errors.passportExpiry?.message}>
          {(aria) => <Input type="date" {...aria} {...form.register("passportExpiry")} />}
        </Field>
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
