import { pitchLabel } from "@football/engine";
import type { ScheduleFixture, ScheduleView } from "@football/schemas";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { FormError } from "@/components/form/FormError";
import { NoticesSection } from "@/components/NoticesSection";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Warnings } from "@/components/Warnings";
import { ApiError } from "@/lib/api";
import { formatMatchDay } from "@/lib/match-days";
import {
  draftNotice,
  isLiveDay,
  nextFreeTime,
  previewConflicts,
  scheduleQuery,
  useMatchState,
  usePlaceMatch,
  type MatchAction,
} from "@/lib/schedule";

const selectClass =
  "h-11 md:h-8 rounded-lg border border-input bg-transparent px-2 text-base md:text-sm";

type Place = ReturnType<typeof usePlaceMatch>;

/**
 * The schedule (F1 to F4; decision 0014): matches still to place, per age group, and the
 * placed ones by day and time. A slot picker (pitch, date, time) places a match; its
 * conflicts show while picking and never block (F3).
 */
export function SchedulePage() {
  const { tournamentId = "" } = useParams();
  const schedule = useQuery(scheduleQuery(tournamentId));
  const place = usePlaceMatch(tournamentId);
  const [ageGroupId, setAgeGroupId] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  if (schedule.isPending)
    return (
      <p role="status" className="p-4">
        Loading…
      </p>
    );
  if (schedule.isError) {
    const notFound = schedule.error instanceof ApiError && schedule.error.status === 404;
    return (
      <main className="mx-auto flex max-w-3xl flex-col gap-4 p-4">
        <h1 className="text-2xl font-semibold">
          {notFound ? "Tournament not found" : "Could not load the schedule"}
        </h1>
        <Link to="/" className="underline underline-offset-4">
          Back to tournaments
        </Link>
      </main>
    );
  }

  const view = schedule.data;
  const inConflict = new Set(view.conflicts.flatMap((c) => c.fixtureIds));
  const unplaced = view.fixtures.filter(
    (f) =>
      f.placement === null &&
      f.status !== "cancelled" &&
      (!ageGroupId || f.ageGroupId === ageGroupId),
  );
  const cancelled = view.fixtures.filter((f) => f.status === "cancelled");
  const placed = view.fixtures
    .filter((f) => f.placement !== null)
    .sort(
      (a, b) =>
        (a.placement?.startsAt ?? "").localeCompare(b.placement?.startsAt ?? "") ||
        (a.placement?.pitchName ?? "").localeCompare(b.placement?.pitchName ?? ""),
    );
  const days = [...new Set(placed.map((f) => f.placement?.date ?? ""))];
  const remaining = view.ageGroups.reduce((n, a) => n + a.unplaced, 0);

  const row = (f: ScheduleFixture) => (
    <MatchRow
      key={f.id}
      view={view}
      fixture={f}
      conflict={inConflict.has(f.id)}
      open={open === f.id}
      onOpen={() => {
        place.reset();
        setOpen(open === f.id ? null : f.id);
      }}
      onDone={() => setOpen(null)}
      place={place}
    />
  );

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 p-4">
      <Link to={`/tournaments/${tournamentId}`} className="text-sm underline underline-offset-4">
        {view.tournament.name}
      </Link>
      <div>
        <h1 className="text-2xl font-semibold">Schedule</h1>
        <p className="text-sm text-muted-foreground">
          Matches last {view.tournament.matchMinutes} minutes; teams should have at least{" "}
          {view.tournament.minRestMinutes} minutes&apos; rest. Times are in{" "}
          {view.tournament.timeZone.replaceAll("_", " ")} time. Change these in the
          tournament&apos;s rules.
        </p>
      </div>

      {view.pitches.length === 0 && (
        <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
          Add a venue and its pitches on the{" "}
          <Link to={`/tournaments/${tournamentId}`} className="underline underline-offset-4">
            tournament page
          </Link>{" "}
          before placing matches.
        </p>
      )}
      {view.ageGroups.length === 0 && (
        <p className="text-sm text-muted-foreground">
          No age group&apos;s draw is locked yet, so there are no matches to place.
        </p>
      )}

      {/* Conflicts are listed below; the save's other warnings (dates) show here. */}
      {open === null && (
        <Warnings
          warnings={place.data?.warnings.filter((w) => w.code === "outside-tournament-dates")}
        />
      )}

      {view.conflicts.length > 0 && (
        <section
          aria-labelledby="conflicts-heading"
          className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950"
        >
          <h2 id="conflicts-heading" className="font-medium">
            {view.conflicts.length} {view.conflicts.length === 1 ? "warning" : "warnings"} (allowed,
            but check them)
          </h2>
          <ul className="list-disc pl-5">
            {view.conflicts.map((c) => (
              <li key={`${c.kind}-${c.fixtureIds.join("-")}`}>{c.message}</li>
            ))}
          </ul>
        </section>
      )}

      <NoticesSection tournamentId={tournamentId} />

      <section aria-labelledby="unplaced-heading" className="flex flex-col gap-3">
        <h2 id="unplaced-heading" className="text-lg font-semibold">
          To place <span className="font-normal text-muted-foreground">({remaining})</span>
        </h2>
        <ul className="flex flex-wrap gap-2 text-sm">
          {view.ageGroups.map((a) => (
            <li key={a.id} className="rounded-lg border px-2 py-1">
              {a.name}: {a.unplaced} of {a.total} to place
            </li>
          ))}
        </ul>
        {view.ageGroups.length > 1 && (
          <label className="flex items-center gap-2 text-sm">
            Age group
            <select
              className={selectClass}
              value={ageGroupId}
              onChange={(e) => setAgeGroupId(e.target.value)}
            >
              <option value="">All</option>
              {view.ageGroups.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {unplaced.length === 0 ? (
          <p className="text-sm text-muted-foreground">Every match is placed.</p>
        ) : (
          <ul className="flex flex-col divide-y rounded-lg border">{unplaced.map(row)}</ul>
        )}
      </section>

      <section aria-labelledby="placed-heading" className="flex flex-col gap-3">
        <h2 id="placed-heading" className="text-lg font-semibold">
          Placed <span className="font-normal text-muted-foreground">({placed.length})</span>
        </h2>
        {placed.length === 0 && (
          <p className="text-sm text-muted-foreground">No match is placed yet.</p>
        )}
        {days.map((day) => (
          <div key={day} className="flex flex-col gap-1">
            <h3 className="font-medium">{formatMatchDay(day)}</h3>
            <ul className="flex flex-col divide-y rounded-lg border">
              {placed.filter((f) => f.placement?.date === day).map(row)}
            </ul>
          </div>
        ))}
      </section>

      {cancelled.length > 0 && (
        <section aria-labelledby="cancelled-heading" className="flex flex-col gap-3">
          <h2 id="cancelled-heading" className="text-lg font-semibold">
            Cancelled{" "}
            <span className="font-normal text-muted-foreground">({cancelled.length})</span>
          </h2>
          <ul className="flex flex-col divide-y rounded-lg border">{cancelled.map(row)}</ul>
        </section>
      )}
    </main>
  );
}

function MatchRow(props: {
  view: ScheduleView;
  fixture: ScheduleFixture;
  conflict: boolean;
  open: boolean;
  onOpen: () => void;
  onDone: () => void;
  place: Place;
}) {
  const { fixture: f } = props;
  const p = f.placement;
  return (
    <li
      aria-label={`${f.ageGroupName} ${f.label}: ${f.home.name} v ${f.away.name}`}
      className="flex flex-col gap-2 p-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>
          {p && (
            <span className="mr-2 font-medium tabular-nums">
              {p.time} ·{" "}
              {pitchLabel(
                p.venueName,
                p.pitchName,
                new Set(props.view.pitches.map((x) => x.venueName)).size > 1,
              )}
            </span>
          )}
          <span className="text-muted-foreground">
            {f.ageGroupName} · {f.label}
          </span>
          <span className="block">
            {f.home.name} v {f.away.name}
          </span>
          {props.conflict && (
            <span className="rounded bg-amber-100 px-1.5 text-xs text-amber-950">Warning</span>
          )}
          {(f.status === "postponed" || f.status === "cancelled") && (
            <span className="rounded bg-amber-100 px-1.5 text-xs text-amber-950">
              {f.status === "postponed" ? "Postponed" : "Cancelled"}
            </span>
          )}
          {f.flags.includes("cancelled-unresolved") && (
            <span className="block text-xs text-amber-950">
              Record a forfeit or walkover at the desk to decide it.
            </span>
          )}
        </span>
        {f.status === "cancelled" ? null : (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={props.view.pitches.length === 0}
            onClick={props.onOpen}
          >
            {props.open ? "Close" : p ? "Move" : "Place"}
          </Button>
        )}
      </div>
      {props.open && (
        <SlotPicker view={props.view} fixture={f} place={props.place} onDone={props.onDone} />
      )}
      {f.status === "cancelled" && (
        <MatchActions view={props.view} fixture={f} actions={["reinstate"]} />
      )}
    </li>
  );
}

/** Choose a pitch, a date and a time (F1). Warnings show as you pick (F2) and never block (F3). */
function SlotPicker(props: {
  view: ScheduleView;
  fixture: ScheduleFixture;
  place: Place;
  onDone: () => void;
}) {
  const { view, fixture, place } = props;
  const firstPitch = fixture.placement?.pitchId ?? view.pitches[0]?.id ?? "";
  const firstDate = fixture.placement?.date ?? fixture.matchDay ?? view.tournament.startDate;
  const [pitchId, setPitchId] = useState(firstPitch);
  const [date, setDate] = useState(firstDate);
  const [time, setTime] = useState(
    fixture.placement?.time ?? nextFreeTime(view, firstPitch, firstDate, fixture.id),
  );
  // Moving a placed or postponed match is a change the public should hear about (I2).
  const reschedule = fixture.placement !== null || fixture.status === "postponed";
  const notice = useNoticeDraft(
    view,
    draftNotice(view, fixture, { kind: "move", pitchId, date, time }),
  );
  const ready = pitchId !== "" && /^\d{4}-\d{2}-\d{2}$/.test(date) && /^\d{2}:\d{2}$/.test(time);
  const warnings = ready
    ? previewConflicts(view, { fixtureId: fixture.id, pitchId, date, time })
    : [];
  const id = (name: string) => `${name}-${fixture.id}`;
  const actions: MatchAction[] =
    fixture.result !== null
      ? []
      : fixture.status === "postponed"
        ? ["reinstate", "cancel"]
        : ["postpone", "cancel"];

  const save = () =>
    place.mutate(
      {
        fixtureId: fixture.id,
        body: {
          placement: { pitchId, date, time },
          ...(reschedule && notice.text ? { notice: notice.text } : {}),
        },
      },
      { onSuccess: props.onDone },
    );

  return (
    <div className="flex flex-col gap-2 rounded-lg bg-muted/50 p-2">
      <div className="flex flex-wrap items-end gap-2">
        <label htmlFor={id("pitch")} className="flex flex-col gap-1 text-sm">
          Pitch
          <select
            id={id("pitch")}
            className={selectClass}
            value={pitchId}
            onChange={(e) => {
              setPitchId(e.target.value);
              if (!fixture.placement) setTime(nextFreeTime(view, e.target.value, date, fixture.id));
            }}
          >
            {view.pitches.map((p) => (
              <option key={p.id} value={p.id}>
                {view.pitches.some((x) => x.venueName !== p.venueName)
                  ? `${p.venueName} · ${p.name}`
                  : p.name}
              </option>
            ))}
          </select>
        </label>
        <label htmlFor={id("date")} className="flex flex-col gap-1 text-sm">
          Date
          <Input
            id={id("date")}
            type="date"
            className="w-40"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <label htmlFor={id("time")} className="flex flex-col gap-1 text-sm">
          Kick-off
          <Input
            id={id("time")}
            type="time"
            step={300}
            className="w-32"
            value={time}
            onChange={(e) => setTime(e.target.value.slice(0, 5))}
          />
        </label>
      </div>
      {warnings.length > 0 && (
        <ul
          role="status"
          className="list-disc rounded-lg bg-amber-50 p-2 pl-6 text-sm text-amber-950"
        >
          {warnings.map((w) => (
            <li key={`${w.kind}-${w.fixtureIds.join("-")}`}>{w.message}</li>
          ))}
        </ul>
      )}
      {reschedule && <NoticeFields id={id("notice")} notice={notice} />}
      <FormError error={place.error} />
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" disabled={!ready || place.isPending} onClick={save}>
          {warnings.length > 0 ? "Place anyway" : fixture.placement ? "Move here" : "Place"}
        </Button>
        {fixture.placement && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={place.isPending}
            onClick={() =>
              place.mutate(
                { fixtureId: fixture.id, body: { placement: null } },
                { onSuccess: props.onDone },
              )
            }
          >
            Take off the schedule
          </Button>
        )}
      </div>
      {actions.length > 0 && (
        <MatchActions view={view} fixture={fixture} actions={actions} onDone={props.onDone} />
      )}
    </div>
  );
}

type NoticeDraft = ReturnType<typeof useNoticeDraft>;

/**
 * A notice drafted from the change (I2): on by default during the tournament's days, and
 * editable. Until edited it follows the change (a new time, another pitch).
 */
function useNoticeDraft(view: ScheduleView, draft: string) {
  const [on, setOn] = useState(() => isLiveDay(view));
  const [edited, setEdited] = useState<string | null>(null);
  const value = edited ?? draft;
  return {
    on,
    setOn,
    value,
    setValue: setEdited,
    text: on ? value.trim() || undefined : undefined,
  };
}

function NoticeFields({ id, notice }: { id: string; notice: NoticeDraft }) {
  return (
    <div className="flex flex-col gap-1 text-sm">
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={notice.on}
          onChange={(e) => notice.setOn(e.target.checked)}
        />
        Publish a notice on the public site
      </label>
      {notice.on && (
        <>
          <label htmlFor={id} className="sr-only">
            Notice
          </label>
          <textarea
            id={id}
            rows={2}
            maxLength={500}
            className="rounded-lg border border-input bg-background p-2 text-base md:text-sm"
            value={notice.value}
            onChange={(e) => notice.setValue(e.target.value)}
          />
        </>
      )}
    </div>
  );
}

const ACTION_TEXT: Record<MatchAction, { button: string; confirm: string; explain: string }> = {
  postpone: {
    button: "Postpone",
    confirm: "Postpone the match",
    explain: "It comes off the schedule and stays in To place until it has a new time.",
  },
  cancel: {
    button: "Cancel match",
    confirm: "Cancel the match",
    explain:
      "It comes off the schedule. A knockout then waits until you record a forfeit or walkover at the desk.",
  },
  reinstate: {
    button: "Reinstate",
    confirm: "Reinstate the match",
    explain: "It goes back to To place, without a time.",
  },
};

/** Postpone, cancel or reinstate a match, with a notice (I1, I2; decision 0015). */
function MatchActions(props: {
  view: ScheduleView;
  fixture: ScheduleFixture;
  actions: MatchAction[];
  onDone?: () => void;
}) {
  const { view, fixture } = props;
  const change = useMatchState(view.tournament.id);
  const [pending, setPending] = useState<MatchAction | null>(null);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {props.actions.map((a) => (
          <Button
            key={a}
            type="button"
            size="sm"
            variant={pending === a ? "secondary" : "outline"}
            onClick={() => {
              change.reset();
              setPending(pending === a ? null : a);
            }}
          >
            {ACTION_TEXT[a].button}
          </Button>
        ))}
      </div>
      {pending && (
        <ActionConfirm
          key={pending}
          view={view}
          fixture={fixture}
          action={pending}
          change={change}
          onBack={() => setPending(null)}
          onDone={() => {
            setPending(null);
            props.onDone?.();
          }}
        />
      )}
    </div>
  );
}

function ActionConfirm(props: {
  view: ScheduleView;
  fixture: ScheduleFixture;
  action: MatchAction;
  change: ReturnType<typeof useMatchState>;
  onBack: () => void;
  onDone: () => void;
}) {
  const { view, fixture, action, change } = props;
  const notice = useNoticeDraft(view, draftNotice(view, fixture, { kind: action }));
  return (
    <div
      role="group"
      aria-label={ACTION_TEXT[action].confirm}
      className="flex flex-col gap-2 rounded-lg border bg-background p-2"
    >
      <p className="text-sm">{ACTION_TEXT[action].explain}</p>
      <NoticeFields id={`notice-${action}-${fixture.id}`} notice={notice} />
      <FormError error={change.error} />
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          disabled={change.isPending}
          onClick={() =>
            change.mutate(
              { fixtureId: fixture.id, action, notice: notice.text },
              { onSuccess: props.onDone },
            )
          }
        >
          {ACTION_TEXT[action].confirm}
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={props.onBack}>
          Back
        </Button>
      </div>
    </div>
  );
}
