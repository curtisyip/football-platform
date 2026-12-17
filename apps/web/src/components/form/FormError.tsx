import { Alert, AlertDescription } from "@/components/ui/alert";
import { errorMessage } from "@/lib/format";

/** The failure of the last save, shown above a form. */
export function FormError({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <Alert variant="destructive">
      <AlertDescription>{errorMessage(error)}</AlertDescription>
    </Alert>
  );
}
