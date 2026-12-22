import type { AgeGroupDetail, MatchDaySlot } from "@football/schemas";
import { useState } from "react";
import { FormError } from "@/components/form/FormError";
import { Warnings } from "@/components/Warnings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { useAgeGroupChange } from "@/lib/age-groups";
import { formatMatchDay } from "@/lib/match-days";

type Change = ReturnType<typeof useAgeGroupChange>;

/**
 * Match days (decision 0012 §7): the day each round of the groups, and each stage's
 * matches, is played, for leagues over weeks. Dates only; times and pitches arrive with
 * scheduling. A day outside the tournament's dates is saved with a warning.
 */
export function MatchDaysSection(props: { ageGroup: AgeGroupDetail; change: Change }) {
  const { ageGroup, change } = props;
  if (ageGroup.matchDays.length === 0) return null;
  const stages = [...new Set(ageGroup.matchDays.map((s) => s.stage))];
  return (
    <section aria-labelledby="match-days-heading" className="flex flex-col gap-3">
      <h2 id="match-days-heading" className="text-lg font-semibold">
        Match days
      </h2>
      <p className="text-sm text-muted-foreground">
        The day each round is played, shown on the desk and the public pages. Times and pitches come
        later.
      </p>
      <FormError error={change.error} />
      <Warnings warnings={change.data?.warnings} />
      {stages.map((stage) => (
        <div key={stage} className="flex flex-col gap-1">
          <h3 className="font-medium">{stage}</h3>
          <ul className="flex flex-col divide-y rounded-lg border">
            {ageGroup.matchDays
              .filter((s) => s.stage === stage)
              .map((slot) => (
                <MatchDayRow key={`${slot.key}-${slot.date ?? ""}`} slot={slot} change={change} />
              ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

function MatchDayRow({ slot, change }: { slot: MatchDaySlot; change: Change }) {
  const [date, setDate] = useState(slot.date ?? "");
  const inputId = `match-day-${slot.key}`;
  const count = slot.fixtureIds.length;
  const current = slot.mixed
    ? "Different days"
    : slot.date
      ? formatMatchDay(slot.date)
      : "No date yet";
  const save = (value: string | null) =>
    change.mutate({ kind: "setMatchDay", body: { fixtureIds: slot.fixtureIds, date: value } });
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 p-2">
      <label htmlFor={inputId} className="min-w-40 flex-1">
        {slot.label}{" "}
        <span className="text-sm text-muted-foreground">
          ({count} {count === 1 ? "match" : "matches"}) · {current}
        </span>
      </label>
      <Input
        id={inputId}
        type="date"
        className="w-40"
        value={date}
        onChange={(e) => setDate(e.target.value)}
      />
      <Button
        type="button"
        size="sm"
        disabled={!date || change.isPending || (date === slot.date && !slot.mixed)}
        onClick={() => save(date)}
      >
        Save
      </Button>
      {(slot.date || slot.mixed) && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={change.isPending}
          onClick={() => save(null)}
        >
          Clear
        </Button>
      )}
    </li>
  );
}
