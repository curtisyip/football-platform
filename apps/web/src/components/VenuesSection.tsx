import { zodResolver } from "@hookform/resolvers/zod";
import {
  venueInputSchema,
  type TournamentDetail,
  type Venue,
  type VenueInput,
} from "@football/schemas";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Field } from "@/components/form/Field";
import { FormError } from "@/components/form/FormError";
import { InlineNameForm } from "@/components/InlineNameForm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useTournamentChange } from "@/lib/tournaments";

/** Venues and their pitches (B1). */
export function VenuesSection({ tournament }: { tournament: TournamentDetail }) {
  const change = useTournamentChange(tournament.id);
  const [adding, setAdding] = useState(false);

  return (
    <section aria-labelledby="venues-heading" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 id="venues-heading" className="text-lg font-semibold">
          Venues and pitches
        </h2>
        {!adding && (
          <Button variant="outline" onClick={() => setAdding(true)}>
            Add venue
          </Button>
        )}
      </div>
      <FormError error={change.error} />
      {adding && (
        <VenueForm
          idPrefix="new-venue"
          submitLabel="Add venue"
          pending={change.isPending}
          onCancel={() => setAdding(false)}
          onSubmit={(body) =>
            change.mutate({ kind: "addVenue", body }, { onSuccess: () => setAdding(false) })
          }
        />
      )}
      {tournament.venues.length === 0 && !adding && (
        <p className="text-muted-foreground">No venues yet.</p>
      )}
      {tournament.venues.map((venue) => (
        <VenueCard key={venue.id} venue={venue} change={change} />
      ))}
    </section>
  );
}

function VenueCard({
  venue,
  change,
}: {
  venue: Venue;
  change: ReturnType<typeof useTournamentChange>;
}) {
  const [editing, setEditing] = useState(false);
  const [renamingPitch, setRenamingPitch] = useState<string | null>(null);
  // Pitches show as a compact row of names; renaming and deleting are one tap away.
  const [editingPitches, setEditingPitches] = useState(venue.pitches.length === 0);

  return (
    <div className="flex flex-col gap-3 rounded-lg border p-4">
      {editing ? (
        <VenueForm
          idPrefix={`venue-${venue.id}`}
          defaultValues={{ name: venue.name, address: venue.address ?? "" }}
          submitLabel="Save venue"
          pending={change.isPending}
          onCancel={() => setEditing(false)}
          onSubmit={(body) =>
            change.mutate(
              { kind: "updateVenue", venueId: venue.id, body },
              { onSuccess: () => setEditing(false) },
            )
          }
        />
      ) : (
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="font-medium">{venue.name}</h3>
            {venue.address && <p className="text-sm text-muted-foreground">{venue.address}</p>}
          </div>
          <div className="flex gap-1">
            <Button
              variant="ghost"
              aria-label={`Edit ${venue.name}`}
              onClick={() => setEditing(true)}
            >
              Edit
            </Button>
            <Button
              variant="ghost"
              aria-label={`Delete ${venue.name}`}
              onClick={() => {
                if (
                  window.confirm(`Delete ${venue.name} and its ${venue.pitches.length} pitches?`)
                ) {
                  change.mutate({ kind: "deleteVenue", venueId: venue.id });
                }
              }}
            >
              Delete
            </Button>
          </div>
        </div>
      )}

      {!editingPitches ? (
        <div className="flex flex-wrap items-center gap-2">
          <ul aria-label={`Pitches at ${venue.name}`} className="flex flex-wrap gap-1.5">
            {venue.pitches.map((pitch) => (
              <li key={pitch.id} className="rounded-full border bg-muted/50 px-3 py-0.5 text-sm">
                {pitch.name}
              </li>
            ))}
          </ul>
          <Button
            variant="ghost"
            aria-label={`Edit pitches at ${venue.name}`}
            onClick={() => setEditingPitches(true)}
          >
            Edit pitches
          </Button>
        </div>
      ) : (
        <>
          <ul className="flex flex-col divide-y">
            {venue.pitches.map((pitch) => (
              <li key={pitch.id} className="py-1">
                {renamingPitch === pitch.id ? (
                  <InlineNameForm
                    id={`pitch-${pitch.id}`}
                    label="Pitch name"
                    defaultValue={pitch.name}
                    maxLength={60}
                    submitLabel="Save"
                    pending={change.isPending}
                    onCancel={() => setRenamingPitch(null)}
                    onSubmit={(name) =>
                      change.mutate(
                        {
                          kind: "updatePitch",
                          venueId: venue.id,
                          pitchId: pitch.id,
                          body: { name },
                        },
                        { onSuccess: () => setRenamingPitch(null) },
                      )
                    }
                  />
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <span>{pitch.name}</span>
                    <div className="flex gap-1">
                      <Button
                        variant="ghost"
                        aria-label={`Rename ${pitch.name}`}
                        onClick={() => setRenamingPitch(pitch.id)}
                      >
                        Rename
                      </Button>
                      <Button
                        variant="ghost"
                        aria-label={`Delete ${pitch.name}`}
                        onClick={() => {
                          if (window.confirm(`Delete ${pitch.name}?`)) {
                            change.mutate({
                              kind: "deletePitch",
                              venueId: venue.id,
                              pitchId: pitch.id,
                            });
                          }
                        }}
                      >
                        Delete
                      </Button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
          <InlineNameForm
            id={`add-pitch-${venue.id}`}
            label={`New pitch at ${venue.name}`}
            maxLength={60}
            submitLabel="Add pitch"
            pending={change.isPending}
            onSubmit={(name, reset) =>
              change.mutate(
                { kind: "addPitch", venueId: venue.id, body: { name } },
                { onSuccess: reset },
              )
            }
          />
          {venue.pitches.length > 0 && (
            <Button
              variant="outline"
              className="self-start"
              onClick={() => {
                setRenamingPitch(null);
                setEditingPitches(false);
              }}
            >
              Done
            </Button>
          )}
        </>
      )}
    </div>
  );
}

function VenueForm(props: {
  idPrefix: string;
  defaultValues?: VenueInput;
  submitLabel: string;
  pending: boolean;
  onSubmit: (body: VenueInput) => void;
  onCancel: () => void;
}) {
  const form = useForm<VenueInput>({
    resolver: zodResolver(venueInputSchema),
    defaultValues: props.defaultValues ?? { name: "", address: "" },
  });
  const { errors } = form.formState;
  return (
    <form
      noValidate
      onSubmit={(e) => void form.handleSubmit(props.onSubmit)(e)}
      className="flex flex-col gap-3 rounded-lg border p-4"
    >
      <Field id={`${props.idPrefix}-name`} label="Venue name" error={errors.name?.message}>
        {(aria) => <Input {...aria} {...form.register("name")} />}
      </Field>
      <Field
        id={`${props.idPrefix}-address`}
        label="Address (optional)"
        error={errors.address?.message}
      >
        {(aria) => <Input {...aria} {...form.register("address")} />}
      </Field>
      <div className="flex gap-2">
        <Button type="submit" disabled={props.pending}>
          {props.submitLabel}
        </Button>
        <Button type="button" variant="outline" onClick={props.onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
