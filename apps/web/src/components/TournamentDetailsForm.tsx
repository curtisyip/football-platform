import { zodResolver } from "@hookform/resolvers/zod";
import {
  DEFAULT_TIME_ZONE,
  tournamentDetailsInputSchema,
  type TournamentDetailsInput,
} from "@football/schemas";
import { useForm } from "react-hook-form";
import { Field } from "@/components/form/Field";
import { FormError } from "@/components/form/FormError";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const TIME_ZONES = Intl.supportedValuesOf("timeZone");

const selectClass =
  "h-11 md:h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-base md:text-sm";

/** Name, dates and time zone of a tournament (B1), for creating and editing. */
export function TournamentDetailsForm(props: {
  defaultValues?: TournamentDetailsInput;
  submitLabel: string;
  pending: boolean;
  error: unknown;
  onSubmit: (values: TournamentDetailsInput) => void;
  onCancel?: () => void;
}) {
  const form = useForm<TournamentDetailsInput>({
    resolver: zodResolver(tournamentDetailsInputSchema),
    defaultValues: props.defaultValues ?? {
      name: "",
      startDate: "",
      endDate: "",
      timeZone: DEFAULT_TIME_ZONE,
    },
  });
  const { errors } = form.formState;

  return (
    <form
      noValidate
      onSubmit={(e) => void form.handleSubmit(props.onSubmit)(e)}
      className="flex flex-col gap-4"
    >
      <FormError error={props.error} />
      <Field id="name" label="Tournament name" error={errors.name?.message}>
        {(aria) => <Input {...aria} {...form.register("name")} />}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field id="startDate" label="First day" error={errors.startDate?.message}>
          {(aria) => <Input type="date" {...aria} {...form.register("startDate")} />}
        </Field>
        <Field id="endDate" label="Last day" error={errors.endDate?.message}>
          {(aria) => <Input type="date" {...aria} {...form.register("endDate")} />}
        </Field>
      </div>
      <Field id="timeZone" label="Time zone" error={errors.timeZone?.message}>
        {(aria) => (
          <select className={selectClass} {...aria} {...form.register("timeZone")}>
            {TIME_ZONES.map((zone) => (
              <option key={zone} value={zone}>
                {zone.replaceAll("_", " ")}
              </option>
            ))}
          </select>
        )}
      </Field>
      <div className="flex gap-2">
        <Button type="submit" disabled={props.pending}>
          {props.pending ? "Saving…" : props.submitLabel}
        </Button>
        {props.onCancel && (
          <Button type="button" variant="outline" onClick={props.onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}
