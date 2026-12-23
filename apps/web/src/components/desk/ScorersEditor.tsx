import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { matchGoalsSchema, type Goal, type MatchGoals, type Side } from "@football/schemas";
import { FormError } from "@/components/form/FormError";
import { Button } from "@/components/ui/button";
import { getJson, sendJson } from "@/lib/api";

const selectClass =
  "h-11 md:h-9 w-full rounded-lg border border-input bg-background px-2 text-base md:text-sm";

/** One select's value: "" not recorded, "UNKNOWN", "OWN_GOAL", or "p:<player id>". */
type Choice = string;

const goalsKey = (tournamentId: string, fixtureId: string) =>
  ["tournaments", tournamentId, "fixtures", fixtureId, "goals"] as const;

function choicesFor(m: MatchGoals, side: Side): Choice[] {
  const count = side === "HOME" ? m.home.goals : m.away.goals;
  const recorded = m.goals
    .filter((g) => g.side === side)
    .map((g) => (g.kind === "PLAYER" && g.playerId ? `p:${g.playerId}` : g.kind));
  return Array.from({ length: count }, (_, i) => recorded[i] ?? "");
}

function toGoals(side: Side, choices: readonly Choice[]): Goal[] {
  return choices.flatMap((c): Goal[] => {
    if (c === "") return [];
    if (c.startsWith("p:")) return [{ side, kind: "PLAYER", playerId: c.slice(2) }];
    return [{ side, kind: c === "OWN_GOAL" ? "OWN_GOAL" : "UNKNOWN", playerId: null }];
  });
}

/**
 * The desk's scorers for a played match (J13; decision 0019): one choice per goal, from
 * the scoring side's squad, an own goal by the other team, or unknown. Optional; saved as
 * a whole.
 */
export function ScorersEditor(props: {
  tournamentId: string;
  fixtureId: string;
  onClose: () => void;
}) {
  const key = goalsKey(props.tournamentId, props.fixtureId);
  const query = useQuery({
    queryKey: key,
    queryFn: () =>
      getJson(
        `/api/tournaments/${props.tournamentId}/fixtures/${props.fixtureId}/goals`,
        matchGoalsSchema,
      ),
  });
  if (query.isPending) return <p role="status">Loading scorers…</p>;
  if (query.isError) return <FormError error={query.error} />;
  return <Form {...props} data={query.data} queryKey={key} />;
}

function Form(props: {
  tournamentId: string;
  fixtureId: string;
  onClose: () => void;
  data: MatchGoals;
  queryKey: ReturnType<typeof goalsKey>;
}) {
  const { data } = props;
  const client = useQueryClient();
  const [home, setHome] = useState(() => choicesFor(data, "HOME"));
  const [away, setAway] = useState(() => choicesFor(data, "AWAY"));
  const save = useMutation({
    mutationFn: () =>
      sendJson(
        "PUT",
        `/api/tournaments/${props.tournamentId}/fixtures/${props.fixtureId}/goals`,
        { goals: [...toGoals("HOME", home), ...toGoals("AWAY", away)] },
        matchGoalsSchema,
      ),
    onSuccess: (saved) => client.setQueryData(props.queryKey, saved),
  });

  const column = (side: Side, choices: Choice[], set: (c: Choice[]) => void) => {
    const team = side === "HOME" ? data.home : data.away;
    const other = side === "HOME" ? data.away : data.home;
    return (
      <fieldset className="flex min-w-0 flex-1 flex-col gap-2">
        <legend className="mb-1 font-semibold">
          {team.name} <span className="font-normal text-muted-foreground">({team.goals})</span>
        </legend>
        {choices.map((c, i) => (
          <label key={i} className="flex items-center gap-2 text-sm">
            <span className="w-14 flex-none text-muted-foreground">Goal {i + 1}</span>
            <select
              className={selectClass}
              value={c}
              onChange={(e) => set(choices.map((x, j) => (j === i ? e.target.value : x)))}
            >
              <option value="">Not recorded</option>
              {team.players.map((p) => (
                <option key={p.id} value={`p:${p.id}`}>
                  {p.shirtNumber === null ? "" : `${p.shirtNumber} · `}
                  {p.fullName}
                </option>
              ))}
              <option value="OWN_GOAL">Own goal by {other.name}</option>
              <option value="UNKNOWN">Scorer not known</option>
            </select>
          </label>
        ))}
        {team.goals > 0 && team.players.length === 0 && (
          <p className="text-xs text-muted-foreground">No squad entered for {team.name} yet.</p>
        )}
      </fieldset>
    );
  };

  return (
    <form
      className="flex flex-col gap-3 rounded-xl border bg-secondary/30 p-3"
      aria-label={`Scorers, ${data.label}`}
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <div className="flex flex-col gap-4 sm:flex-row">
        {column("HOME", home, setHome)}
        {column("AWAY", away, setAway)}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save scorers"}
        </Button>
        <Button type="button" variant="outline" onClick={props.onClose}>
          Close
        </Button>
        <span aria-live="polite" className="text-sm">
          {save.isSuccess && !save.isPending ? "Scorers saved" : ""}
        </span>
      </div>
      <FormError error={save.error} />
    </form>
  );
}
