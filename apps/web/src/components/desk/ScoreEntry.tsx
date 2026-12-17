import {
  resultChangeSchema,
  type DeskFixture,
  type ResultChange,
  type ResultPreview,
} from "@football/schemas";
import { useState } from "react";
import { FormError } from "@/components/form/FormError";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useResultPreview } from "@/lib/desk";
import { scoreLine } from "./format";

/**
 * Entering or correcting one result (G2, G4). A first entry saves straight away; a
 * correction or clearing shows its effect on the standings first and is confirmed
 * against the version previewed (decision 0007 §4).
 */
export function ScoreEntry(props: {
  tournamentId: string;
  fixture: DeskFixture;
  forfeitGoals: number;
  onSubmit: (change: ResultChange, expectedVersion: number) => void;
  onCancel: () => void;
}) {
  const { fixture } = props;
  const correcting = fixture.result !== null;
  const played = fixture.result?.outcome === "PLAYED" ? fixture.result : null;
  const [home, setHome] = useState(played ? String(played.homeGoals) : "");
  const [away, setAway] = useState(played ? String(played.awayGoals) : "");
  const [error, setError] = useState<string | null>(null);
  const [forfeiting, setForfeiting] = useState(false);
  const preview = useResultPreview(props.tournamentId);
  const [pending, setPending] = useState<ResultChange | null>(null);

  const go = (change: ResultChange) => {
    if (correcting) {
      setPending(change);
      preview.mutate({ fixtureId: fixture.id, change });
    } else {
      props.onSubmit(change, fixture.resultVersion);
    }
  };

  const submitScore = (event: React.FormEvent) => {
    event.preventDefault();
    const parsed = resultChangeSchema.safeParse({
      kind: "score",
      homeGoals: home.trim() || undefined,
      awayGoals: away.trim() || undefined,
    });
    if (!parsed.success) {
      setError("Enter both scores as whole numbers from 0 to 99.");
      return;
    }
    setError(null);
    go(parsed.data);
  };

  if (pending && (preview.isPending || preview.data || preview.error)) {
    return (
      <CorrectionPreview
        fixture={fixture}
        preview={preview.data}
        error={preview.error}
        onConfirm={(version) => props.onSubmit(pending, version)}
        onBack={() => {
          preview.reset();
          setPending(null);
        }}
      />
    );
  }

  return (
    <form onSubmit={submitScore} className="flex flex-col gap-3" noValidate>
      <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
        <div className="flex flex-col gap-1">
          <label htmlFor={`home-${fixture.id}`} className="text-sm font-medium">
            {fixture.home.name}
          </label>
          <Input
            id={`home-${fixture.id}`}
            inputMode="numeric"
            autoFocus
            value={home}
            onChange={(e) => setHome(e.target.value)}
            className="text-center text-lg"
          />
        </div>
        <span className="pb-2 text-muted-foreground">–</span>
        <div className="flex flex-col gap-1">
          <label htmlFor={`away-${fixture.id}`} className="text-sm font-medium">
            {fixture.away.name}
          </label>
          <Input
            id={`away-${fixture.id}`}
            inputMode="numeric"
            value={away}
            onChange={(e) => setAway(e.target.value)}
            className="text-center text-lg"
          />
        </div>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit">{correcting ? "Preview change" : "Save score"}</Button>
        <Button type="button" variant="outline" onClick={() => setForfeiting(!forfeiting)}>
          Forfeit…
        </Button>
        {correcting && (
          <Button type="button" variant="outline" onClick={() => go({ kind: "clear" })}>
            Clear result
          </Button>
        )}
        <Button type="button" variant="outline" onClick={props.onCancel}>
          Cancel
        </Button>
      </div>
      {forfeiting && (
        <div className="flex flex-col gap-2 rounded-lg bg-muted p-3">
          <p className="text-sm">
            Which team forfeited? The other team wins {props.forfeitGoals}-0.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => go({ kind: "forfeit", forfeitedBy: "HOME" })}
            >
              {fixture.home.name} forfeited
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => go({ kind: "forfeit", forfeitedBy: "AWAY" })}
            >
              {fixture.away.name} forfeited
            </Button>
          </div>
        </div>
      )}
    </form>
  );
}

function CorrectionPreview(props: {
  fixture: DeskFixture;
  preview: ResultPreview | undefined;
  error: Error | null;
  onConfirm: (version: number) => void;
  onBack: () => void;
}) {
  const { preview, fixture } = props;
  const place = (p: { position: number; tied: boolean; points: number }) =>
    `${p.position}${p.tied ? "=" : ""} (${p.points} pts)`;
  return (
    <div className="flex flex-col gap-3 rounded-lg bg-muted p-3" aria-label="Correction preview">
      {!preview && !props.error && <p role="status">Working out what changes…</p>}
      <FormError error={props.error} />
      {preview && (
        <>
          <p>
            <span className="text-muted-foreground">Now:</span> {scoreLine(fixture, preview.before)}
            <br />
            <span className="text-muted-foreground">After:</span>{" "}
            {preview.after ? scoreLine(fixture, preview.after) : "no result"}
          </p>
          {preview.standingsChanges.length === 0 ? (
            <p className="text-sm">Pool {preview.poolName} standings do not change.</p>
          ) : (
            <div className="text-sm">
              <p className="font-medium">Pool {preview.poolName} standings change:</p>
              <ul className="list-disc pl-5">
                {preview.standingsChanges.map((c) => (
                  <li key={c.team.id}>
                    {c.team.name}: {place(c.before)} → {place(c.after)}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {preview.completeBefore && !preview.completeAfter && (
            <p className="text-sm text-amber-900">
              Pool {preview.poolName} will no longer be complete.
            </p>
          )}
        </>
      )}
      <div className="flex flex-wrap gap-2">
        {preview && (
          <Button onClick={() => props.onConfirm(preview.currentVersion)}>
            Confirm correction
          </Button>
        )}
        <Button variant="outline" onClick={props.onBack}>
          Back
        </Button>
      </div>
    </div>
  );
}
