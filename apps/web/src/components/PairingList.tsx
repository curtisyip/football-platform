import type { PairingPreview } from "@football/schemas";

/** A compact list of pairings for previews: "Pool A, round 1: Home v Away". */
export function PairingList({
  pairings,
  label,
}: {
  pairings: readonly PairingPreview[];
  label: string;
}) {
  if (pairings.length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      <h4 className="text-sm font-medium">{label}</h4>
      <ul className="flex flex-col gap-0.5 text-sm">
        {pairings.map((p) => (
          <li key={`${p.label}-${p.home}-${p.away}`}>
            <span className="text-muted-foreground">{p.label}:</span> {p.home} v {p.away}
          </li>
        ))}
      </ul>
    </div>
  );
}
