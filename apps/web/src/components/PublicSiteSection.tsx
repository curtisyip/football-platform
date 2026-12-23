import { zodResolver } from "@hookform/resolvers/zod";
import {
  THEMES,
  THEME_NAMES,
  publicInfoSchema,
  type PublicInfo,
  type PublicInfoInput,
  type TournamentDetail,
} from "@football/schemas";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Field } from "@/components/form/Field";
import { FormError } from "@/components/form/FormError";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useTournamentChange } from "@/lib/tournaments";

const textareaClass = "rounded-lg border border-input bg-card p-2 text-base md:text-sm";

/**
 * What the public home page shows about the tournament (decision 0017): a hero photo and
 * a wide-screen video (links to files the organiser hosts), About text, key dates and an
 * adult organiser contact. All optional.
 */
export function PublicSiteSection({ tournament }: { tournament: TournamentDetail }) {
  const [editing, setEditing] = useState(false);
  const info = tournament.publicInfo;
  const { theme, showScorers: _showScorers, ...details } = info;
  const filled = Object.values(details).some((v) => v !== null);
  return (
    <section aria-labelledby="public-site-heading" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 id="public-site-heading" className="text-lg font-semibold">
          Public site
        </h2>
        {!editing && (
          <Button variant="outline" onClick={() => setEditing(true)}>
            Edit public site
          </Button>
        )}
      </div>
      {editing ? (
        <PublicSiteForm tournamentId={tournament.id} info={info} onDone={() => setEditing(false)} />
      ) : (
        <>
          <p className="flex items-center gap-2 text-sm">
            <Swatch name={theme} />
            Colours: {THEMES[theme].label}
          </p>
          <p className="text-sm">
            Goal scorers: {info.showScorers ? "shown publicly by name" : "not shown publicly"}
          </p>
          {filled ? (
            <Details info={info} />
          ) : (
            <p className="text-sm text-muted-foreground">
              Add a hero photo, About text, key dates and a contact for the public home page.
            </p>
          )}
        </>
      )}
    </section>
  );
}

function Details({ info }: { info: PublicInfo }) {
  return (
    <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[10rem_1fr]">
      <dt className="text-muted-foreground">Hero photo</dt>
      <dd className="break-all">{info.heroImageUrl ?? "None: a drawn banner"}</dd>
      <dt className="text-muted-foreground">Video (wide screens)</dt>
      <dd className="break-all">{info.heroVideoUrl ?? "None"}</dd>
      <dt className="text-muted-foreground">About</dt>
      <dd>
        {info.about ? `${info.about.slice(0, 120)}${info.about.length > 120 ? "…" : ""}` : "None"}
      </dd>
      <dt className="text-muted-foreground">Key dates</dt>
      <dd>{info.keyDates ? `${info.keyDates.split("\n").length} lines` : "None"}</dd>
      <dt className="text-muted-foreground">Contact</dt>
      <dd>{[info.contactName, info.contactEmail].filter(Boolean).join(", ") || "None"}</dd>
    </dl>
  );
}

/** A theme's header colour with its accent, as a small sample. */
function Swatch({ name }: { name: keyof typeof THEMES }) {
  const t = THEMES[name];
  return (
    <span
      aria-hidden
      className="inline-flex h-6 w-10 shrink-0 overflow-hidden rounded border border-black/10"
    >
      <span className="flex-1" style={{ background: t.deep }} />
      <span className="w-3" style={{ background: t.accent }} />
    </span>
  );
}

function PublicSiteForm(props: { tournamentId: string; info: PublicInfo; onDone: () => void }) {
  const change = useTournamentChange(props.tournamentId);
  const form = useForm<PublicInfoInput, unknown, PublicInfo>({
    resolver: zodResolver(publicInfoSchema),
    defaultValues: {
      theme: props.info.theme,
      heroImageUrl: props.info.heroImageUrl ?? "",
      heroVideoUrl: props.info.heroVideoUrl ?? "",
      about: props.info.about ?? "",
      keyDates: props.info.keyDates ?? "",
      contactName: props.info.contactName ?? "",
      contactEmail: props.info.contactEmail ?? "",
      showScorers: props.info.showScorers,
    },
  });
  const { errors } = form.formState;
  return (
    <form
      noValidate
      onSubmit={(e) =>
        void form.handleSubmit((body) =>
          change.mutate({ kind: "publicInfo", body }, { onSuccess: props.onDone }),
        )(e)
      }
      className="flex flex-col gap-4 rounded-lg border p-4"
    >
      <FormError error={change.error} />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">Colours</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {THEME_NAMES.map((name) => (
            <label
              key={name}
              className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border p-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5"
            >
              <input type="radio" value={name} className="size-4" {...form.register("theme")} />
              <Swatch name={name} />
              {THEMES[name].label}
            </label>
          ))}
        </div>
      </fieldset>
      <Field id="heroImageUrl" label="Hero photo link" error={errors.heroImageUrl?.message}>
        {(aria) => (
          <Input type="url" placeholder="https://" {...aria} {...form.register("heroImageUrl")} />
        )}
      </Field>
      <p className="-mt-2 text-sm text-muted-foreground">
        A link to a photo you host and have the rights to. Keep it under about 200 KB so the page
        stays fast on phones.
      </p>
      <Field
        id="heroVideoUrl"
        label="Video link (wide screens only)"
        error={errors.heroVideoUrl?.message}
      >
        {(aria) => (
          <Input
            type="url"
            placeholder="https://…/video.mp4"
            {...aria}
            {...form.register("heroVideoUrl")}
          />
        )}
      </Field>
      <p className="-mt-2 text-sm text-muted-foreground">
        A muted MP4 that loops behind the title on computers. Phones and people who turn off motion
        see the photo instead.
      </p>
      <Field id="about" label="About" error={errors.about?.message}>
        {(aria) => (
          <textarea rows={5} className={textareaClass} {...aria} {...form.register("about")} />
        )}
      </Field>
      <Field id="keyDates" label="Key dates (one per line)" error={errors.keyDates?.message}>
        {(aria) => (
          <textarea
            rows={4}
            placeholder="Sat 16 Jan: Pool matches"
            className={textareaClass}
            {...aria}
            {...form.register("keyDates")}
          />
        )}
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="contactName" label="Contact name" error={errors.contactName?.message}>
          {(aria) => <Input {...aria} {...form.register("contactName")} />}
        </Field>
        <Field id="contactEmail" label="Contact email" error={errors.contactEmail?.message}>
          {(aria) => <Input type="email" {...aria} {...form.register("contactEmail")} />}
        </Field>
      </div>
      <p className="-mt-2 text-sm text-muted-foreground">
        Shown publicly. An adult organiser only, ideally a shared tournament address.
      </p>
      <label className="flex items-start gap-3 rounded-lg border p-3 text-sm">
        <input
          type="checkbox"
          className="mt-0.5 size-5 accent-primary"
          {...form.register("showScorers")}
        />
        <span>
          <span className="block font-medium">Show goal scorers&apos; names publicly</span>
          <span className="text-muted-foreground">
            Children&apos;s names next to their goals, on match and team pages and the top scorers
            list. Off: the public sees team statistics only, and scorers stay in this app. Check
            that clubs and families have agreed first.
          </span>
        </span>
      </label>
      <div className="flex gap-2">
        <Button type="submit" disabled={change.isPending}>
          {change.isPending ? "Saving…" : "Save public site"}
        </Button>
        <Button type="button" variant="outline" onClick={props.onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
