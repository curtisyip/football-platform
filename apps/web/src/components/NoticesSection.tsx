import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { FormError } from "@/components/form/FormError";
import { Button } from "@/components/ui/button";
import { formatMatchDay } from "@/lib/match-days";
import { noticesQuery, useNoticeChange } from "@/lib/schedule";

/**
 * Notices on the public site (I2, I3; decision 0015): a tournament-wide notice is a banner
 * on every public page; a match notice shows on the match and its teams' pages. Shown on
 * the site only, never sent. Clearing takes a notice down; it stays in the record.
 */
export function NoticesSection({ tournamentId }: { tournamentId: string }) {
  const notices = useQuery(noticesQuery(tournamentId));
  const change = useNoticeChange(tournamentId);
  const [text, setText] = useState("");
  const active = notices.data?.filter((n) => !n.cleared) ?? [];
  const cleared = (notices.data?.length ?? 0) - active.length;

  return (
    <section aria-labelledby="notices-heading" className="flex flex-col gap-3">
      <h2 id="notices-heading" className="text-lg font-semibold">
        Notices <span className="font-normal text-muted-foreground">({active.length})</span>
      </h2>
      <p className="text-sm text-muted-foreground">
        Shown on the public site only. Changing a match offers a notice about it.
      </p>
      {active.length > 0 && (
        <ul className="flex flex-col divide-y rounded-lg border">
          {active.map((n) => (
            <li key={n.id} className="flex items-start justify-between gap-2 p-2 text-sm">
              <span>
                <span className="block text-muted-foreground">
                  {formatMatchDay(n.createdLocal.date)} {n.createdLocal.time} ·{" "}
                  {n.fixture ? n.fixture.label : "Whole tournament"}
                </span>
                {n.text}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={change.isPending}
                onClick={() => change.mutate({ kind: "clear", noticeId: n.id })}
              >
                Clear
              </Button>
            </li>
          ))}
        </ul>
      )}
      {cleared > 0 && (
        <p className="text-sm text-muted-foreground">
          {cleared} cleared {cleared === 1 ? "notice" : "notices"} kept in the record.
        </p>
      )}
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          change.mutate({ kind: "create", body: { text } }, { onSuccess: () => setText("") });
        }}
      >
        <label htmlFor="tournament-notice" className="text-sm font-medium">
          Notice for the whole tournament
        </label>
        <textarea
          id="tournament-notice"
          rows={2}
          maxLength={500}
          className="rounded-lg border border-input bg-background p-2 text-base md:text-sm"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <FormError error={change.error} />
        <div>
          <Button type="submit" size="sm" disabled={change.isPending || text.trim() === ""}>
            Publish notice
          </Button>
        </div>
      </form>
    </section>
  );
}
