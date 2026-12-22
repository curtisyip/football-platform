import type { BulkInput, BulkPreview, ScheduleView } from "@football/schemas";
import { pitchLabel } from "@football/engine";
import { useState } from "react";
import { FormError } from "@/components/form/FormError";
import { NoticeFields } from "@/components/NoticeDraft";
import { useNoticeDraft } from "@/lib/use-notice-draft";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatMatchDay } from "@/lib/match-days";
import { useBulkApply, useBulkPreview } from "@/lib/schedule";

const selectClass =
  "h-9 rounded-lg border border-input bg-background px-2 text-base md:text-sm focus-visible:outline-2 focus-visible:outline-ring";

/**
 * Shift a time range by N minutes, or move one pitch's matches to another (I6), always
 * through a preview (I7). Applied, it is one logged change with one notice (I8); it is
 * undone by the opposite change. Matches under way or finished stay put (I9).
 */
export function BulkChange({ view }: { view: ScheduleView }) {
  const [open, setOpen] = useState(false);
  const days = [
    ...new Set(view.fixtures.flatMap((f) => (f.placement ? [f.placement.date] : []))),
  ].sort();
  return (
    <section aria-labelledby="bulk-heading" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="bulk-heading" className="text-lg font-semibold">
          Shift or move matches
        </h2>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={days.length === 0}
          onClick={() => setOpen(!open)}
        >
          {open ? "Close" : "Open"}
        </Button>
      </div>
      {open && days.length > 0 && <BulkForm view={view} days={days} />}
    </section>
  );
}

function BulkForm({ view, days }: { view: ScheduleView; days: string[] }) {
  const severalVenues = new Set(view.pitches.map((p) => p.venueName)).size > 1;
  const name = (p: ScheduleView["pitches"][number]) =>
    severalVenues ? `${p.venueName} · ${p.name}` : p.name;
  const [kind, setKind] = useState<"shift" | "move-pitch">("shift");
  const [date, setDate] = useState(days[0] ?? view.tournament.startDate);
  const [from, setFrom] = useState("00:00");
  const [to, setTo] = useState("23:59");
  const [minutes, setMinutes] = useState("30");
  const [pitchId, setPitchId] = useState("");
  const [fromPitchId, setFromPitchId] = useState(view.pitches[0]?.id ?? "");
  const [toPitchId, setToPitchId] = useState(view.pitches[1]?.id ?? "");
  const preview = useBulkPreview(view.tournament.id);
  const apply = useBulkApply(view.tournament.id);
  const [shown, setShown] = useState<{ change: BulkInput; preview: BulkPreview } | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const change = (): BulkInput => ({
    date,
    from,
    to,
    operation:
      kind === "shift"
        ? { kind, minutes: Number(minutes), pitchId: pitchId || null }
        : { kind, fromPitchId, toPitchId },
  });
  const edit =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setShown(null);
      setDone(null);
      preview.reset();
      apply.reset();
    };
  const id = (n: string) => `bulk-${n}`;

  return (
    <div className="flex flex-col gap-3 rounded-lg border p-3">
      <fieldset className="flex flex-wrap gap-4 text-sm">
        <legend className="sr-only">Change</legend>
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name="bulk-kind"
            checked={kind === "shift"}
            onChange={() => edit(setKind)("shift")}
          />
          Shift by minutes
        </label>
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name="bulk-kind"
            checked={kind === "move-pitch"}
            onChange={() => edit(setKind)("move-pitch")}
          />
          Move to another pitch
        </label>
      </fieldset>
      <div className="flex flex-wrap items-end gap-2">
        <label htmlFor={id("date")} className="flex flex-col gap-1 text-sm">
          Day
          <select
            id={id("date")}
            className={selectClass}
            value={date}
            onChange={(e) => edit(setDate)(e.target.value)}
          >
            {days.map((d) => (
              <option key={d} value={d}>
                {formatMatchDay(d)}
              </option>
            ))}
          </select>
        </label>
        <label htmlFor={id("from")} className="flex flex-col gap-1 text-sm">
          Kicking off from
          <Input
            id={id("from")}
            type="time"
            className="w-32"
            value={from}
            onChange={(e) => edit(setFrom)(e.target.value.slice(0, 5))}
          />
        </label>
        <label htmlFor={id("to")} className="flex flex-col gap-1 text-sm">
          to
          <Input
            id={id("to")}
            type="time"
            className="w-32"
            value={to}
            onChange={(e) => edit(setTo)(e.target.value.slice(0, 5))}
          />
        </label>
      </div>
      {kind === "shift" ? (
        <div className="flex flex-wrap items-end gap-2">
          <label htmlFor={id("pitch")} className="flex flex-col gap-1 text-sm">
            On
            <select
              id={id("pitch")}
              className={selectClass}
              value={pitchId}
              onChange={(e) => edit(setPitchId)(e.target.value)}
            >
              <option value="">Every pitch</option>
              {view.pitches.map((p) => (
                <option key={p.id} value={p.id}>
                  {name(p)}
                </option>
              ))}
            </select>
          </label>
          <label htmlFor={id("minutes")} className="flex flex-col gap-1 text-sm">
            Minutes (negative for earlier)
            <Input
              id={id("minutes")}
              type="number"
              step={5}
              className="w-32"
              value={minutes}
              onChange={(e) => edit(setMinutes)(e.target.value)}
            />
          </label>
        </div>
      ) : (
        <div className="flex flex-wrap items-end gap-2">
          <label htmlFor={id("from-pitch")} className="flex flex-col gap-1 text-sm">
            From pitch
            <select
              id={id("from-pitch")}
              className={selectClass}
              value={fromPitchId}
              onChange={(e) => edit(setFromPitchId)(e.target.value)}
            >
              {view.pitches.map((p) => (
                <option key={p.id} value={p.id}>
                  {name(p)}
                </option>
              ))}
            </select>
          </label>
          <label htmlFor={id("to-pitch")} className="flex flex-col gap-1 text-sm">
            To pitch
            <select
              id={id("to-pitch")}
              className={selectClass}
              value={toPitchId}
              onChange={(e) => edit(setToPitchId)(e.target.value)}
            >
              {view.pitches.map((p) => (
                <option key={p.id} value={p.id}>
                  {name(p)}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      <FormError error={preview.error} />
      <div>
        <Button
          type="button"
          size="sm"
          disabled={preview.isPending}
          onClick={() => {
            const c = change();
            setDone(null);
            apply.reset();
            preview.mutate(c, { onSuccess: (p) => setShown({ change: c, preview: p }) });
          }}
        >
          Preview
        </Button>
      </div>
      {shown && (
        <PreviewPanel
          key={shown.preview.token}
          view={view}
          shown={shown}
          apply={apply}
          severalVenues={severalVenues}
          onApplied={(n) => {
            setShown(null);
            setDone(`${n} ${n === 1 ? "match" : "matches"} changed.`);
          }}
        />
      )}
      {done && (
        <p role="status" className="text-sm">
          {done} To undo, apply the opposite change.
        </p>
      )}
    </div>
  );
}

function PreviewPanel(props: {
  view: ScheduleView;
  shown: { change: BulkInput; preview: BulkPreview };
  apply: ReturnType<typeof useBulkApply>;
  severalVenues: boolean;
  onApplied: (count: number) => void;
}) {
  const { preview, change } = props.shown;
  const notice = useNoticeDraft(props.view, preview.notice);
  const pitch = (n: string) => pitchLabel("", n, false);
  const slot = (s: { time: string; pitchName: string; date: string }) =>
    `${s.date === change.date ? "" : `${formatMatchDay(s.date)} `}${s.time} ${pitch(s.pitchName)}`;
  return (
    <div
      role="region"
      aria-label="Preview"
      className="flex flex-col gap-2 rounded-lg bg-muted/50 p-2 text-sm"
    >
      {preview.moves.length === 0 ? (
        <p>No matches to change in that range.</p>
      ) : (
        <>
          <p className="font-medium">
            {preview.moves.length} {preview.moves.length === 1 ? "match" : "matches"} change:
          </p>
          <ul className="flex flex-col gap-1">
            {preview.moves.map((m) => (
              <li key={m.fixtureId}>
                <span className="text-muted-foreground">{m.label}</span> {m.teams}:{" "}
                <s>{slot(m.before)}</s> → {slot(m.after)}
              </li>
            ))}
          </ul>
        </>
      )}
      {preview.skipped.length > 0 && (
        <div>
          <p className="font-medium">Left where they are:</p>
          <ul className="list-disc pl-5">
            {preview.skipped.map((s) => (
              <li key={s.fixtureId}>
                {s.label} ({s.reason === "in-progress" ? "under way" : "finished"})
              </li>
            ))}
          </ul>
        </div>
      )}
      {preview.conflicts.length > 0 && (
        <ul role="status" className="list-disc rounded-lg bg-amber-50 p-2 pl-6 text-amber-950">
          {preview.conflicts.map((c) => (
            <li key={`${c.kind}-${c.fixtureIds.join("-")}`}>{c.message}</li>
          ))}
        </ul>
      )}
      {preview.moves.length > 0 && (
        <>
          <NoticeFields id="bulk-notice" notice={notice} />
          <FormError error={props.apply.error} />
          <div>
            <Button
              type="button"
              size="sm"
              disabled={props.apply.isPending}
              onClick={() =>
                props.apply.mutate(
                  { change, token: preview.token, ...(notice.text ? { notice: notice.text } : {}) },
                  { onSuccess: () => props.onApplied(preview.moves.length) },
                )
              }
            >
              {preview.conflicts.length > 0 ? "Apply anyway" : "Apply"}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
