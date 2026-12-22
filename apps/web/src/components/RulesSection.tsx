import {
  DEFAULT_SCHEDULE_RULES,
  DEFAULT_SEEDING_MAP,
  DEFAULT_SHOOT_OUT_RULES,
  DEFAULT_STANDINGS_RULES,
  POOLS_4X4_CUP8_PLATE8,
  TIEBREAKER_LABELS,
  TIEBREAKERS,
  seedingMapProblems,
} from "@football/engine";
import {
  DEFAULT_FORFEIT_GOALS,
  tournamentRulesSchema,
  type SeedingMapInput,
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
 * teams still level (H1; decision 0006), the forfeit score (G3; decision 0007) and the
 * pool-to-bracket seeding map (E5; decision 0008 §2), and shoot-outs for level pool
 * matches (decision 0011 §4).
 * A manual decision is always the last tiebreaker.
 */
export function RulesSection({ tournament }: { tournament: TournamentDetail }) {
  const [editing, setEditing] = useState(false);
  const rules = tournament.rules;
  return (
    <section aria-labelledby="rules-heading" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 id="rules-heading" className="text-lg font-semibold">
          Rules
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
          <p>
            {rules.shootOuts.enabled
              ? `A level pool match goes to a shoot-out: ${rules.shootOuts.win} points to the winner, ${rules.shootOuts.loss} to the loser${rules.shootOuts.winnerGoal ? ", and the winner is counted one extra goal" : ""}.`
              : "Pool matches can end level (a draw)."}
          </p>
          <p>A forfeit counts as {rules.forfeitGoals}-0 to the other team.</p>
          <p>
            A match lasts {rules.schedule.matchMinutes} minutes; teams should have at least{" "}
            {rules.schedule.minRestMinutes} minutes&apos; rest between matches.
          </p>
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
          <p>
            Cup quarter-finals: {pairsText(rules.seeding.cup)}. Plate quarter-finals:{" "}
            {pairsText(rules.seeding.plate)}. A change applies to draws locked afterwards.
          </p>
        </div>
      )}
    </section>
  );
}

const pairsText = (pairs: SeedingMapInput["cup"]) =>
  pairs.map(([h, a]) => `${h} v ${a}`).join(", ");
type ReadonlySeeding = Record<"cup" | "plate", readonly (readonly [string, string])[]>;
const copySeeding = (map: ReadonlySeeding): SeedingMapInput => ({
  cup: map.cup.map(([h, a]) => [h, a]),
  plate: map.plate.map(([h, a]) => [h, a]),
});
const POOL_POSITIONS = {
  cup: POOLS_4X4_CUP8_PLATE8.poolNames.flatMap((p) => [`${p}1`, `${p}2`]),
  plate: POOLS_4X4_CUP8_PLATE8.poolNames.flatMap((p) => [`${p}3`, `${p}4`]),
};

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
  const [schedule, setSchedule] = useState({
    matchMinutes: String(props.rules.schedule.matchMinutes),
    minRestMinutes: String(props.rules.schedule.minRestMinutes),
  });
  const [shootOuts, setShootOuts] = useState({
    enabled: props.rules.shootOuts.enabled,
    win: String(props.rules.shootOuts.win),
    loss: String(props.rules.shootOuts.loss),
    winnerGoal: props.rules.shootOuts.winnerGoal,
  });
  const [seeding, setSeeding] = useState<SeedingMapInput>(copySeeding(props.rules.seeding));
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
      shootOuts,
      forfeitGoals,
      seeding,
      schedule,
    });
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [i.path.join("."), i.message])));
      return;
    }
    const seedingProblems = seedingMapProblems(parsed.data.seeding, POOLS_4X4_CUP8_PLATE8);
    if (seedingProblems.length > 0) {
      setErrors({ seeding: seedingProblems.join(" ") });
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
    setSchedule({
      matchMinutes: String(DEFAULT_SCHEDULE_RULES.matchMinutes),
      minRestMinutes: String(DEFAULT_SCHEDULE_RULES.minRestMinutes),
    });
    setShootOuts({
      enabled: false,
      win: String(DEFAULT_SHOOT_OUT_RULES.win),
      loss: String(DEFAULT_SHOOT_OUT_RULES.loss),
      winnerGoal: DEFAULT_SHOOT_OUT_RULES.winnerGoal,
    });
    setSeeding(copySeeding(DEFAULT_SEEDING_MAP));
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

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 text-sm font-medium">Level pool matches</legend>
        <label className="flex min-h-11 items-center gap-3 md:min-h-0">
          <input
            type="checkbox"
            className="size-5"
            checked={shootOuts.enabled}
            onChange={(e) => setShootOuts({ ...shootOuts, enabled: e.target.checked })}
          />
          <span>A level pool match goes to a penalty shoot-out (no draws)</span>
        </label>
        {shootOuts.enabled && (
          <>
            <div className="grid grid-cols-2 gap-3">
              {(["win", "loss"] as const).map((key) => (
                <Field
                  key={key}
                  id={`shoot-out-${key}`}
                  label={`For a shoot-out ${key}`}
                  error={errors[`shootOuts.${key}`]}
                >
                  {(aria) => (
                    <Input
                      {...aria}
                      inputMode="numeric"
                      value={shootOuts[key]}
                      onChange={(e) => setShootOuts({ ...shootOuts, [key]: e.target.value })}
                    />
                  )}
                </Field>
              ))}
            </div>
            <label className="flex min-h-11 items-center gap-3 md:min-h-0">
              <input
                type="checkbox"
                className="size-5"
                checked={shootOuts.winnerGoal}
                onChange={(e) => setShootOuts({ ...shootOuts, winnerGoal: e.target.checked })}
              />
              <span>
                Count the shoot-out winner one extra goal (0-0 counts as 1-0, as Cup Manager does)
              </span>
            </label>
          </>
        )}
      </fieldset>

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

      <fieldset className="grid grid-cols-2 gap-3">
        <legend className="mb-2 text-sm font-medium">Scheduling (minutes)</legend>
        {(
          [
            ["matchMinutes", "Match length"],
            ["minRestMinutes", "Least rest between a team's matches"],
          ] as const
        ).map(([key, label]) => (
          <Field key={key} id={`schedule-${key}`} label={label} error={errors[`schedule.${key}`]}>
            {(aria) => (
              <Input
                {...aria}
                inputMode="numeric"
                className="w-24"
                value={schedule[key]}
                onChange={(e) => setSchedule({ ...schedule, [key]: e.target.value })}
              />
            )}
          </Field>
        ))}
      </fieldset>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 text-sm font-medium">Quarter-finals (pool and position)</legend>
        <p className="text-sm text-muted-foreground">
          &quot;A1&quot; is 1st in Pool A. A change applies to draws locked afterwards.
        </p>
        {(["cup", "plate"] as const).map((bracket) => (
          <div key={bracket} className="flex flex-col gap-2">
            <p className="text-sm font-medium">{bracket === "cup" ? "Cup" : "Plate"}</p>
            {seeding[bracket].map((pair, qf) => (
              <div key={qf} className="flex items-center gap-2">
                <span className="w-10 text-sm text-muted-foreground">QF{qf + 1}</span>
                {([0, 1] as const).map((side) => (
                  <select
                    key={side}
                    aria-label={`${bracket === "cup" ? "Cup" : "Plate"} QF${qf + 1} ${side === 0 ? "home" : "away"}`}
                    className={`${selectClass} w-24`}
                    value={pair[side]}
                    onChange={(e) => {
                      const next = copySeeding(seeding);
                      const target = next[bracket][qf];
                      if (target) target[side] = e.target.value;
                      setSeeding(next);
                    }}
                  >
                    {POOL_POSITIONS[bracket].map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                ))}
              </div>
            ))}
          </div>
        ))}
        {errors["seeding"] && (
          <p role="alert" className="text-sm text-destructive">
            {errors["seeding"]}
          </p>
        )}
      </fieldset>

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
