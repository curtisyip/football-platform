import { DEFAULT_STANDINGS_RULES, TIEBREAKER_LABELS, TIEBREAKERS } from "@football/engine";
import {
  DEFAULT_FORFEIT_GOALS,
  tournamentRulesSchema,
  type TiebreakerId,
  type TournamentDetail,
} from "@football/schemas";
import { useState } from "react";
import { Field } from "@/components/form/Field";
import { FormError } from "@/components/form/FormError";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useTournamentChange } from "@/lib/tournaments";

type Rules = TournamentDetail["rules"];

const selectClass =
  "h-11 md:h-8 w-full rounded-lg border border-input bg-transparent px-2 text-base md:text-sm";

/**
 * The rule set (B3): points, tiebreaker order and whether head-to-head is reapplied among
 * teams still level (H1; decision 0006), and the forfeit score (G3; decision 0007).
 * A manual decision is always the last tiebreaker.
 */
export function RulesSection({ tournament }: { tournament: TournamentDetail }) {
  const [editing, setEditing] = useState(false);
  const rules = tournament.rules;
  return (
    <section aria-labelledby="rules-heading" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 id="rules-heading" className="text-lg font-semibold">
          Standings rules
        </h2>
        {!editing && (
          <Button variant="outline" onClick={() => setEditing(true)}>
            Edit rules
          </Button>
        )}
      </div>
      {editing ? (
        <RulesForm tournamentId={tournament.id} rules={rules} onDone={() => setEditing(false)} />
      ) : (
        <div className="flex flex-col gap-2 text-sm">
          <p>
            Win {rules.points.win}, draw {rules.points.draw}, loss {rules.points.loss} points.
          </p>
          <p>A forfeit counts as {rules.forfeitGoals}-0 to the other team.</p>
          <p>Teams level on points are separated by:</p>
          <ol className="list-decimal pl-6">
            {rules.tiebreakers.map((t) => (
              <li key={t}>{TIEBREAKER_LABELS[t]}</li>
            ))}
            <li>The organiser&apos;s decision</li>
          </ol>
          <p className="text-muted-foreground">
            {rules.reapplyHeadToHead
              ? "When head-to-head separates only some of three or more teams, it is applied again to those still level."
              : "Head-to-head is not applied again to teams still level; the next rule decides."}
          </p>
        </div>
      )}
    </section>
  );
}

function RulesForm(props: { tournamentId: string; rules: Rules; onDone: () => void }) {
  const change = useTournamentChange(props.tournamentId);
  const [points, setPoints] = useState({
    win: String(props.rules.points.win),
    draw: String(props.rules.points.draw),
    loss: String(props.rules.points.loss),
  });
  const [order, setOrder] = useState<TiebreakerId[]>([...props.rules.tiebreakers]);
  const [reapply, setReapply] = useState(props.rules.reapplyHeadToHead);
  const [forfeitGoals, setForfeitGoals] = useState(String(props.rules.forfeitGoals));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const unused = TIEBREAKERS.filter((t) => !order.includes(t));

  const move = (index: number, by: -1 | 1) => {
    const next = [...order];
    const [item] = next.splice(index, 1);
    if (item) next.splice(index + by, 0, item);
    setOrder(next);
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const parsed = tournamentRulesSchema.safeParse({
      points,
      tiebreakers: order,
      reapplyHeadToHead: reapply,
      forfeitGoals,
    });
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [i.path.join("."), i.message])));
      return;
    }
    setErrors({});
    change.mutate({ kind: "rules", body: parsed.data }, { onSuccess: props.onDone });
  };

  const reset = () => {
    setPoints({
      win: String(DEFAULT_STANDINGS_RULES.points.win),
      draw: String(DEFAULT_STANDINGS_RULES.points.draw),
      loss: String(DEFAULT_STANDINGS_RULES.points.loss),
    });
    setOrder([...DEFAULT_STANDINGS_RULES.tiebreakers]);
    setReapply(DEFAULT_STANDINGS_RULES.reapplyHeadToHead);
    setForfeitGoals(String(DEFAULT_FORFEIT_GOALS));
    setErrors({});
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <fieldset className="grid grid-cols-3 gap-3">
        <legend className="mb-2 text-sm font-medium">Points</legend>
        {(["win", "draw", "loss"] as const).map((key) => (
          <Field
            key={key}
            id={`points-${key}`}
            label={`For a ${key}`}
            error={errors[`points.${key}`]}
          >
            {(aria) => (
              <Input
                {...aria}
                inputMode="numeric"
                value={points[key]}
                onChange={(e) => setPoints({ ...points, [key]: e.target.value })}
              />
            )}
          </Field>
        ))}
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">Tiebreakers after points, in order</legend>
        <ol className="flex flex-col gap-2" aria-label="Tiebreaker order">
          {order.map((t, index) => (
            <li key={t} className="flex items-center gap-2">
              <span className="w-6 text-muted-foreground">{index + 1}.</span>
              <span className="flex-1">{TIEBREAKER_LABELS[t]}</span>
              <Button
                type="button"
                variant="outline"
                aria-label={`Move ${TIEBREAKER_LABELS[t]} up`}
                disabled={index === 0}
                onClick={() => move(index, -1)}
              >
                ↑
              </Button>
              <Button
                type="button"
                variant="outline"
                aria-label={`Move ${TIEBREAKER_LABELS[t]} down`}
                disabled={index === order.length - 1}
                onClick={() => move(index, 1)}
              >
                ↓
              </Button>
              <Button
                type="button"
                variant="outline"
                aria-label={`Remove ${TIEBREAKER_LABELS[t]}`}
                onClick={() => setOrder(order.filter((x) => x !== t))}
              >
                ✕
              </Button>
            </li>
          ))}
          <li className="text-muted-foreground">Then the organiser decides.</li>
        </ol>
        {errors["tiebreakers"] && (
          <p className="text-sm text-destructive">{errors["tiebreakers"]}</p>
        )}
        {unused.length > 0 && (
          <div className="flex flex-col gap-2">
            <label htmlFor="add-tiebreaker" className="text-sm font-medium">
              Add a tiebreaker
            </label>
            <select
              id="add-tiebreaker"
              className={selectClass}
              value=""
              onChange={(e) => {
                const value = e.target.value as TiebreakerId;
                if (value) setOrder([...order, value]);
              }}
            >
              <option value="">Choose…</option>
              {unused.map((t) => (
                <option key={t} value={t}>
                  {TIEBREAKER_LABELS[t]}
                </option>
              ))}
            </select>
          </div>
        )}
      </fieldset>

      <label className="flex min-h-11 items-center gap-3 md:min-h-0">
        <input
          type="checkbox"
          className="size-5"
          checked={reapply}
          onChange={(e) => setReapply(e.target.checked)}
        />
        <span>Apply head-to-head again to teams still level after a partial split</span>
      </label>

      <Field
        id="forfeit-goals"
        label="Goals awarded to the other team when a team forfeits"
        error={errors["forfeitGoals"]}
      >
        {(aria) => (
          <Input
            {...aria}
            inputMode="numeric"
            className="w-24"
            value={forfeitGoals}
            onChange={(e) => setForfeitGoals(e.target.value)}
          />
        )}
      </Field>

      <FormError error={change.error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={change.isPending}>
          Save rules
        </Button>
        <Button type="button" variant="outline" onClick={reset}>
          Use defaults
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            change.reset();
            props.onDone();
          }}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}
