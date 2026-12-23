import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { clubListSchema, type ClubListItem } from "@football/schemas";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { sendJson } from "@/lib/api";
import { clubsQuery } from "@/lib/age-groups";

/**
 * The organiser's clubs and their logos (J12; decision 0019). A logo is a link to an image
 * the club already hosts: nothing is uploaded. Without one the public site shows the
 * club's initials.
 */
export function ClubsPage() {
  const clubs = useQuery(clubsQuery);
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-4 p-4">
      <Link to="/" className="text-sm text-muted-foreground hover:underline">
        ← Tournaments
      </Link>
      <h1 className="text-2xl font-semibold">Club logos</h1>
      <p className="text-sm text-muted-foreground">
        Paste a link to each club&apos;s logo, from the club&apos;s own website. It must start with
        https://. Clubs without a logo show their initials on the public site.
      </p>
      {clubs.isPending && <p role="status">Loading…</p>}
      {clubs.isError && <p role="alert">Could not load clubs. Reload to try again.</p>}
      {clubs.data?.length === 0 && (
        <p className="text-muted-foreground">No clubs yet. Clubs are added with their teams.</p>
      )}
      <ul className="flex flex-col gap-2">
        {clubs.data?.map((club) => (
          <ClubRow key={club.id} club={club} />
        ))}
      </ul>
    </main>
  );
}

function initials(name: string): string {
  const skip = new Set(["FC", "AFC", "SC", "FFC", "CLUB", "THE", "OF", "AND", "&"]);
  const words = name.split(/\s+/).filter((w) => w && !skip.has(w.toUpperCase()));
  return (words.length > 0 ? words : name.split(/\s+/))
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
}

function Badge({ name, url }: { name: string; url: string | null }) {
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <span className="flex size-12 flex-none items-center justify-center overflow-hidden rounded-lg border bg-white font-bold text-primary">
      {url && broken !== url ? (
        <img
          src={url}
          alt={`${name} logo`}
          className="size-10 object-contain"
          referrerPolicy="no-referrer"
          onError={() => setBroken(url)}
        />
      ) : (
        <span aria-hidden="true">{initials(name)}</span>
      )}
    </span>
  );
}

function ClubRow({ club }: { club: ClubListItem }) {
  const queryClient = useQueryClient();
  const [value, setValue] = useState(club.logoUrl ?? "");
  const save = useMutation({
    mutationFn: (logoUrl: string) =>
      sendJson("PUT", `/api/clubs/${club.id}/logo`, { logoUrl }, clubListSchema),
    onSuccess: (list) => queryClient.setQueryData(clubsQuery.queryKey, list),
  });
  const changed = value.trim() !== (club.logoUrl ?? "");
  const inputId = `logo-${club.id}`;
  return (
    <li className="flex flex-col gap-2 rounded-2xl border bg-card p-3 sm:flex-row sm:items-center">
      <div className="flex min-w-0 items-center gap-3 sm:w-56">
        <Badge name={club.name} url={club.logoUrl} />
        <div className="min-w-0">
          <label htmlFor={inputId} className="block font-semibold break-words">
            {club.name}
          </label>
          <span className="text-xs text-muted-foreground">
            {club.teamCount} {club.teamCount === 1 ? "team" : "teams"}
          </span>
        </div>
      </div>
      <form
        className="flex flex-1 flex-col gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(value.trim());
        }}
      >
        <div className="flex gap-2">
          <Input
            id={inputId}
            type="url"
            inputMode="url"
            placeholder="https://"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            aria-describedby={`${inputId}-status`}
          />
          <Button type="submit" disabled={!changed || save.isPending}>
            {save.isPending ? "Saving…" : "Save"}
          </Button>
        </div>
        <p id={`${inputId}-status`} className="text-xs" aria-live="polite">
          {save.isError ? (
            <span role="alert" className="text-destructive">
              {save.error instanceof Error ? save.error.message : "Could not save."}
            </span>
          ) : save.isSuccess && !changed ? (
            <span className="text-muted-foreground">Saved.</span>
          ) : null}
        </p>
      </form>
    </li>
  );
}
