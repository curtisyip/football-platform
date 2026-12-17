import type { ReactNode } from "react";
import { Label } from "@/components/ui/label";

/** A labelled form control with its error message wired up for screen readers (N10). */
export function Field(props: {
  id: string;
  label: string;
  error?: string | undefined;
  children: (aria: { id: string; "aria-invalid"?: true; "aria-describedby"?: string }) => ReactNode;
}) {
  const errorId = `${props.id}-error`;
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={props.id}>{props.label}</Label>
      {props.children({
        id: props.id,
        ...(props.error ? { "aria-invalid": true, "aria-describedby": errorId } : {}),
      })}
      {props.error && (
        <p id={errorId} className="text-sm text-destructive">
          {props.error}
        </p>
      )}
    </div>
  );
}
