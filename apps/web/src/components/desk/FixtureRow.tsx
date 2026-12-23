import type { DeskFixture, ResultChange } from "@football/schemas";
import { useState } from "react";
import { FormError } from "@/components/form/FormError";
import { Button } from "@/components/ui/button";
import { useKickOff, type DeskEntry } from "@/lib/desk";
import { formatMatchDay } from "@/lib/match-days";
import { pitchLabel } from "@football/engine";
import { scoreLine, STATUS_LABEL, teamsKnown } from "./format";
import { ScoreEntry } from "./ScoreEntry";
import { ScorersEditor } from "./ScorersEditor";

const ENTRY_TEXT: Record<DeskEntry["state"], string> = {
  saving: "Saving…",
  retrying: "Not saved yet. Trying again…",
  saved: "Saved",
  failed: "Not saved",
  refused: "Not saved",
};

/** One match at the desk: result or status, save state, and the entry form when open. */
export function FixtureRow(props: {
  tournamentId: string;
  fixture: DeskFixture;
  forfeitGoals: number;
  poolShootOuts: boolean;
  entry: DeskEntry | undefined;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  onSubmit: (change: ResultChange, expectedVersion: number, confirmClears?: string[]) => void;
  onRetry: () => void;
  onDismiss: () => void;
}) {
  const { fixture, entry } = props;
  const kickOff = useKickOff(props.tournamentId);
  const [scorers, setScorers] = useState(false);
  // J13: scorers can be recorded once a played result with goals is saved.
  const canScore =
    fixture.result?.outcome === "PLAYED" &&
    fixture.result.homeGoals + fixture.result.awayGoals > 0 &&
    entry?.state !== "saving" &&
    entry?.state !== "retrying";
  const busy = entry?.state === "saving" || entry?.state === "retrying";
  const known = teamsKnown(fixture);
  const winner =
    fixture.winner === "HOME" ? fixture.home : fixture.winner === "AWAY" ? fixture.away : null;
  const forfeited = fixture.result?.forfeitedBy
    ? ` (${fixture.result.forfeitedBy === "HOME" ? fixture.home.name : fixture.away.name} forfeited)`
    : "";

  return (
    <li
      className="flex flex-col gap-2 p-3"
      aria-label={`${fixture.ageGroupName} ${fixture.label}: ${fixture.home.name} v ${fixture.away.name}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="text-sm text-muted-foreground">
          {fixture.ageGroupName} ·{" "}
          {fixture.matchDay ? `${formatMatchDay(fixture.matchDay)} · ` : ""}
          {fixture.placement && (
            <span className="font-medium text-foreground">
              {fixture.placement.time} ·{" "}
              {pitchLabel(fixture.placement.venueName, fixture.placement.pitchName, false)} ·{" "}
            </span>
          )}
          {fixture.label}
        </span>
        <span className="text-sm">
          {STATUS_LABEL[fixture.status]}
          {forfeited}
          {fixture.flags.includes("withdrawn-team") && (
            <span className="ml-2 rounded bg-amber-100 px-1.5 text-xs text-amber-950">
              Withdrawn team
            </span>
          )}
          {fixture.flags.includes("result-for-other-teams") && (
            <span className="ml-2 rounded bg-amber-100 px-1.5 text-xs text-amber-950">
              Result was for other teams
            </span>
          )}
        </span>
      </div>
      <p className={known ? "text-lg font-medium" : "text-lg italic text-muted-foreground"}>
        {scoreLine(fixture, fixture.result)}
      </p>
      {winner && fixture.stage !== "POOL" && <p className="text-sm">{winner.name} go through.</p>}
      {fixture.flags.includes("cancelled-unresolved") && (
        <p role="status" className="rounded-lg bg-amber-50 p-2 text-sm text-amber-950">
          Cancelled. Record a forfeit or walkover to decide who goes through; until then the next
          round waits.
        </p>
      )}
      {!known && !fixture.result && (
        <p className="text-sm text-muted-foreground">
          The teams are not known yet. Scores can be entered once they are.
        </p>
      )}

      {entry && (
        <div
          role={entry.state === "failed" || entry.state === "refused" ? "alert" : "status"}
          className={
            entry.state === "saved"
              ? "text-sm text-green-800"
              : entry.state === "saving"
                ? "text-sm text-muted-foreground"
                : "flex flex-col gap-2 rounded-lg bg-destructive/10 p-2 text-sm"
          }
        >
          <span className="font-medium">{ENTRY_TEXT[entry.state]}</span>
          {entry.state !== "saved" && entry.state !== "saving" && (
            <>
              <span>{entry.summary}</span>
              {entry.message && <span>{entry.message}</span>}
            </>
          )}
          {(entry.state === "failed" || entry.state === "refused") && (
            <span className="flex flex-wrap gap-2">
              {entry.state === "failed" && <Button onClick={props.onRetry}>Retry</Button>}
              <Button variant="outline" onClick={props.onDismiss}>
                Discard this entry
              </Button>
            </span>
          )}
        </div>
      )}

      {props.open ? (
        <ScoreEntry
          tournamentId={props.tournamentId}
          fixture={fixture}
          forfeitGoals={props.forfeitGoals}
          poolShootOuts={props.poolShootOuts}
          onSubmit={props.onSubmit}
          onCancel={props.onClose}
        />
      ) : (
        (known || fixture.result) && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant={fixture.result ? "outline" : "default"}
              disabled={busy}
              onClick={props.onOpen}
            >
              {fixture.result ? "Correct" : "Enter score"}
            </Button>
            {canScore && !scorers && (
              <Button variant="outline" onClick={() => setScorers(true)}>
                Scorers
              </Button>
            )}
            {!fixture.result && known && fixture.status !== "cancelled" && (
              <Button
                variant="outline"
                disabled={kickOff.isPending}
                onClick={() =>
                  kickOff.mutate({ fixtureId: fixture.id, started: fixture.startedAt === null })
                }
              >
                {fixture.startedAt ? "Undo kick-off" : "Kicked off"}
              </Button>
            )}
          </div>
        )
      )}
      {scorers && canScore && !props.open && (
        <ScorersEditor
          tournamentId={props.tournamentId}
          fixtureId={fixture.id}
          onClose={() => setScorers(false)}
        />
      )}
      <FormError error={kickOff.error} />
    </li>
  );
}
