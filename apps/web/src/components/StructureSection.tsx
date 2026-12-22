import {
  describeSlot,
  fixtureCounts,
  ordinal,
  type CompetitionStructure,
  type SlotSource,
} from "@football/engine";
import type { AgeGroupDetail } from "@football/schemas";
import { useState } from "react";
import { FormError } from "@/components/form/FormError";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { useAgeGroupChange } from "@/lib/age-groups";
import {
  encodeSource,
  fromDraft,
  gamesPerTeam,
  nextCode,
  sourceOptions,
  toDraft,
  type Draft,
  type DraftGroup,
  type DraftMatch,
} from "@/lib/structure";

type Change = ReturnType<typeof useAgeGroupChange>;

const selectClass =
  "h-11 md:h-8 w-full rounded-lg border border-input bg-transparent px-2 text-base md:text-sm";

/**
 * How an age group is played (B2; decision 0012 §6): its stages of groups and matches,
 * and the final placings. Before the draw is locked the organiser can set their own, or
 * go back to the format's.
 */
export function StructureSection(props: { ageGroup: AgeGroupDetail; change: Change }) {
  const { ageGroup, change } = props;
  const [editing, setEditing] = useState(false);
  const locked = ageGroup.drawLockedAt !== null;
  return (
    <section
      aria-labelledby="structure-heading"
      className="flex flex-col gap-3 rounded-lg border p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="structure-heading" className="text-lg font-semibold">
          How it&apos;s played
        </h2>
        {!locked && !editing && (
          <div className="flex flex-wrap gap-2">
            {ageGroup.customStructure && (
              <Button
                variant="outline"
                disabled={change.isPending}
                onClick={() => change.mutate({ kind: "clearStructure" })}
              >
                Use the format
              </Button>
            )}
            <Button variant="outline" onClick={() => setEditing(true)}>
              {ageGroup.customStructure ? "Edit stages" : "Customise stages"}
            </Button>
          </div>
        )}
      </div>
      {editing ? (
        <StructureEditor
          structure={ageGroup.structure}
          change={change}
          onDone={() => setEditing(false)}
        />
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {ageGroup.customStructure
              ? "Set for this age group."
              : "From the format. Customise it to copy an event's own stages."}
            {locked ? " The draw is locked, so it cannot change." : ""}
          </p>
          {!editing && <FormError error={change.error} />}
          <StructureSummary structure={ageGroup.structure} />
        </>
      )}
    </section>
  );
}

/** Each stage with its groups, matches and fixture count, then the final placings. */
export function StructureSummary({ structure }: { structure: CompetitionStructure }) {
  const counts = fixtureCounts(structure);
  const describe = (s: SlotSource) => describeSlot(s, structure);
  return (
    <div className="flex flex-col gap-3 text-sm">
      {structure.stages.map((stage, i) => (
        <div key={stage.code} className="flex flex-col gap-1">
          <h3 className="font-medium">
            {stage.name}{" "}
            <span className="font-normal text-muted-foreground">
              ({counts[i]?.count ?? 0} {counts[i]?.count === 1 ? "match" : "matches"})
            </span>
          </h3>
          <ul className="list-disc pl-5">
            {stage.groups.map((g) => (
              <li key={g.code}>
                {g.name}: {g.size} teams, {gamesPerTeam(g)} games each
                {g.rounds > 1 ? ` (${g.rounds} round robins)` : ""}
                {i > 0 && <>. Places: {g.slots.map(describe).join(", ")}</>}
              </li>
            ))}
            {stage.matches.map((m) => (
              <li key={m.code}>
                {m.label}: {describe(m.home)} v {describe(m.away)}
                {m.drawAllowed ? " (may end level)" : ""}
              </li>
            ))}
          </ul>
        </div>
      ))}
      {structure.placings.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="font-medium">Final placings</h3>
          <ol className="list-none">
            {structure.placings.map((p) => (
              <li key={p.position}>
                {ordinal(p.position)}: {describe(p.source)}
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

function StructureEditor(props: {
  structure: CompetitionStructure;
  change: Change;
  onDone: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(props.structure));
  const { structure, problems } = fromDraft(draft);
  const update = (f: (d: Draft) => void) =>
    setDraft((d) => {
      const next = structuredClone(d);
      f(next);
      return next;
    });

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Teams are drawn into the first stage&apos;s groups. Every later place comes from a position
        in a group or the result of a match played before it.
      </p>
      {draft.stages.map((stage, s) => (
        <fieldset key={stage.code} className="flex flex-col gap-3 rounded-lg border p-3">
          <legend className="px-1 text-sm font-medium">Stage {s + 1}</legend>
          <div className="flex items-end gap-2">
            <label className="flex flex-1 flex-col gap-1 text-sm">
              Stage name
              <Input
                value={stage.name}
                onChange={(e) => update((d) => void (d.stages[s]!.name = e.target.value))}
              />
            </label>
            {draft.stages.length > 1 && (
              <Button
                variant="outline"
                aria-label={`Remove ${stage.name || `stage ${s + 1}`}`}
                onClick={() => update((d) => void d.stages.splice(s, 1))}
              >
                Remove stage
              </Button>
            )}
          </div>
          {stage.groups.map((group, g) => (
            <GroupEditor
              key={group.code}
              group={group}
              first={s === 0}
              options={sourceOptions(draft, s, null)}
              onChange={(f) => update((d) => f(d.stages[s]!.groups[g]!))}
              onRemove={() => update((d) => void d.stages[s]!.groups.splice(g, 1))}
            />
          ))}
          {stage.matches.map((match, m) => (
            <MatchEditor
              key={match.code}
              match={match}
              options={sourceOptions(draft, s, m)}
              onChange={(f) => update((d) => f(d.stages[s]!.matches[m]!))}
              onRemove={() => update((d) => void d.stages[s]!.matches.splice(m, 1))}
            />
          ))}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() =>
                update((d) => {
                  const code = nextCode(d, "group");
                  d.stages[s]!.groups.push({
                    code,
                    name: `Group ${code}`,
                    size: 4,
                    rounds: 1,
                    slots: Array.from({ length: 4 }, () => (s === 0 ? { kind: "draw" } : null)),
                  });
                })
              }
            >
              Add group
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                update(
                  (d) =>
                    void d.stages[s]!.matches.push({
                      code: nextCode(d, "match"),
                      label: "",
                      section: "",
                      home: null,
                      away: null,
                      drawAllowed: false,
                    }),
                )
              }
            >
              Add match
            </Button>
          </div>
        </fieldset>
      ))}
      <div>
        <Button
          variant="outline"
          onClick={() =>
            update(
              (d) =>
                void d.stages.push({
                  code: nextCode(d, "stage"),
                  name: "",
                  groups: [],
                  matches: [],
                }),
            )
          }
        >
          Add stage
        </Button>
      </div>

      <fieldset className="flex flex-col gap-2 rounded-lg border p-3">
        <legend className="px-1 text-sm font-medium">Final placings</legend>
        {draft.placings.map((p, i) => (
          <div key={i} className="flex items-end gap-2">
            <div className="flex-1">
              <SourcePicker
                label={`${ordinal(p.position)} place`}
                value={p.source}
                options={sourceOptions(draft, draft.stages.length, null)}
                onChange={(source) => update((d) => void (d.placings[i]!.source = source))}
              />
            </div>
            <Button
              variant="outline"
              aria-label={`Remove ${ordinal(p.position)} place`}
              onClick={() =>
                update((d) => {
                  d.placings.splice(i, 1);
                  d.placings.forEach((x, n) => (x.position = n + 1));
                })
              }
            >
              Remove
            </Button>
          </div>
        ))}
        <div>
          <Button
            variant="outline"
            onClick={() =>
              update((d) => void d.placings.push({ position: d.placings.length + 1, source: null }))
            }
          >
            Add placing
          </Button>
        </div>
      </fieldset>

      {problems.length > 0 ? (
        <div role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm">
          <p className="font-medium">Not ready to save:</p>
          <ul className="list-disc pl-5">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      ) : (
        <div role="status" className="flex flex-col gap-1 rounded-lg bg-muted p-3 text-sm">
          <p className="font-medium">
            {fixtureCounts(structure).reduce((n, c) => n + c.count, 0)} matches in all:
          </p>
          <StructureSummary structure={structure} />
        </div>
      )}
      <FormError error={props.change.error} />
      <div className="flex gap-2">
        <Button
          disabled={problems.length > 0 || props.change.isPending}
          onClick={() =>
            props.change.mutate(
              { kind: "setStructure", body: structure },
              { onSuccess: props.onDone },
            )
          }
        >
          Save stages
        </Button>
        <Button variant="outline" onClick={props.onDone}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

function GroupEditor(props: {
  group: DraftGroup;
  first: boolean;
  options: ReturnType<typeof sourceOptions>;
  onChange: (f: (g: DraftGroup) => void) => void;
  onRemove: () => void;
}) {
  const { group } = props;
  const name = group.name || "this group";
  return (
    <div className="flex flex-col gap-2 rounded-md bg-muted/40 p-2">
      <div className="grid grid-cols-[1fr_5rem_8rem] items-end gap-2">
        <label className="flex flex-col gap-1 text-sm">
          Group name
          <Input
            value={group.name}
            onChange={(e) => props.onChange((g) => void (g.name = e.target.value))}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Teams
          <Input
            type="number"
            min={2}
            max={30}
            aria-label={`Teams in ${name}`}
            value={group.size}
            onChange={(e) =>
              props.onChange((g) => {
                const size = Math.max(2, Math.min(30, Number(e.target.value) || 2));
                g.size = size;
                g.slots = Array.from(
                  { length: size },
                  (_, i) => g.slots[i] ?? (props.first ? { kind: "draw" } : null),
                );
              })
            }
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Plays
          <select
            className={selectClass}
            aria-label={`Round robins in ${name}`}
            value={group.rounds}
            onChange={(e) => props.onChange((g) => void (g.rounds = Number(e.target.value)))}
          >
            <option value={1}>Once</option>
            <option value={2}>Twice</option>
            <option value={3}>Three times</option>
          </select>
        </label>
      </div>
      {!props.first &&
        group.slots.map((slot, i) => (
          <SourcePicker
            key={i}
            label={`Place ${i + 1} in ${name}`}
            value={slot}
            options={props.options}
            onChange={(source) => props.onChange((g) => void (g.slots[i] = source))}
          />
        ))}
      <div>
        <Button variant="outline" aria-label={`Remove ${name}`} onClick={props.onRemove}>
          Remove group
        </Button>
      </div>
    </div>
  );
}

function MatchEditor(props: {
  match: DraftMatch;
  options: ReturnType<typeof sourceOptions>;
  onChange: (f: (m: DraftMatch) => void) => void;
  onRemove: () => void;
}) {
  const { match } = props;
  const name = match.label || "this match";
  return (
    <div className="flex flex-col gap-2 rounded-md bg-muted/40 p-2">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-sm">
          Match name
          <Input
            value={match.label}
            placeholder="Cup final"
            onChange={(e) => props.onChange((m) => void (m.label = e.target.value))}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Shown under (optional)
          <Input
            value={match.section}
            placeholder="Cup"
            aria-label={`Shown under, for ${name}`}
            onChange={(e) => props.onChange((m) => void (m.section = e.target.value))}
          />
        </label>
      </div>
      <SourcePicker
        label={`Home side of ${name}`}
        value={match.home}
        options={props.options}
        onChange={(source) => props.onChange((m) => void (m.home = source))}
      />
      <SourcePicker
        label={`Away side of ${name}`}
        value={match.away}
        options={props.options}
        onChange={(source) => props.onChange((m) => void (m.away = source))}
      />
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={match.drawAllowed}
          onChange={(e) => props.onChange((m) => void (m.drawAllowed = e.target.checked))}
        />
        May end level (otherwise it needs a winner)
      </label>
      <div>
        <Button variant="outline" aria-label={`Remove ${name}`} onClick={props.onRemove}>
          Remove match
        </Button>
      </div>
    </div>
  );
}

function SourcePicker(props: {
  label: string;
  value: SlotSource | null;
  options: ReturnType<typeof sourceOptions>;
  onChange: (source: SlotSource | null) => void;
}) {
  const value = encodeSource(props.value);
  const known = value === "" || props.options.some((o) => o.value === value);
  return (
    <label className="flex flex-col gap-1 text-sm">
      {props.label}
      <select
        className={selectClass}
        value={value}
        onChange={(e) =>
          props.onChange(props.options.find((o) => o.value === e.target.value)?.source ?? null)
        }
      >
        <option value="">Choose…</option>
        {!known && <option value={value}>No longer available: choose again</option>}
        {props.options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
