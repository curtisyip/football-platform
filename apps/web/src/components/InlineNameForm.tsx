import { zodResolver } from "@hookform/resolvers/zod";
import { nameSchema } from "@football/schemas";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** A one-field form for adding or renaming something (a pitch, an age group). */
export function InlineNameForm(props: {
  id: string;
  label: string;
  defaultValue?: string;
  submitLabel: string;
  maxLength?: number;
  pending: boolean;
  onSubmit: (name: string, reset: () => void) => void;
  onCancel?: () => void;
}) {
  const schema = z.object({ name: nameSchema(props.maxLength) });
  const form = useForm<{ name: string }>({
    resolver: zodResolver(schema),
    defaultValues: { name: props.defaultValue ?? "" },
  });
  const error = form.formState.errors.name?.message;
  const errorId = `${props.id}-error`;

  return (
    <form
      noValidate
      onSubmit={(e) =>
        void form.handleSubmit(({ name }) => props.onSubmit(name, () => form.reset({ name: "" })))(
          e,
        )
      }
      className="flex flex-col gap-1"
    >
      <label htmlFor={props.id} className="sr-only">
        {props.label}
      </label>
      <div className="flex gap-2">
        <Input
          id={props.id}
          placeholder={props.label}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          {...form.register("name")}
        />
        <Button type="submit" variant="secondary" disabled={props.pending}>
          {props.submitLabel}
        </Button>
        {props.onCancel && (
          <Button type="button" variant="ghost" onClick={props.onCancel}>
            Cancel
          </Button>
        )}
      </div>
      {error && (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}
