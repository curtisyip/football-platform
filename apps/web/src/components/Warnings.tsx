import type { Warning } from "@football/schemas";

/** Warnings from the last save. They never block anything (rule 6). */
export function Warnings({ warnings }: { warnings: readonly Warning[] | undefined }) {
  if (!warnings || warnings.length === 0) return null;
  return (
    <div role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
      <p className="font-medium">Saved, with {warnings.length === 1 ? "a warning" : "warnings"}:</p>
      <ul className="list-disc pl-5">
        {warnings.map((w) => (
          <li key={w.message}>{w.message}</li>
        ))}
      </ul>
    </div>
  );
}
