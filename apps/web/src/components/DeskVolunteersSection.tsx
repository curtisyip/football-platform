import type { TournamentDetail } from "@football/schemas";
import { useState } from "react";
import { FormError } from "@/components/form/FormError";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useTournamentChange } from "@/lib/tournaments";

/**
 * Desk volunteers who may enter and correct scores in this tournament (A2; decision 0007
 * §1). Accounts are created by hand first; the organiser gives them access by email.
 */
export function DeskVolunteersSection({ tournament }: { tournament: TournamentDetail }) {
  const change = useTournamentChange(tournament.id);
  const [email, setEmail] = useState("");
  return (
    <section aria-labelledby="desk-heading" className="flex flex-col gap-3">
      <h2 id="desk-heading" className="text-lg font-semibold">
        Desk volunteers
      </h2>
      {tournament.deskVolunteers.length === 0 ? (
        <p className="text-sm text-muted-foreground">Only you can enter scores so far.</p>
      ) : (
        <ul className="flex flex-col divide-y rounded-lg border">
          {tournament.deskVolunteers.map((v) => (
            <li key={v.id} className="flex items-center justify-between gap-2 p-2">
              <span>
                <span className="block">{v.name}</span>
                <span className="block text-sm text-muted-foreground">{v.email}</span>
              </span>
              <Button
                variant="outline"
                disabled={change.isPending}
                onClick={() => {
                  if (window.confirm(`Remove desk access for ${v.name}?`)) {
                    change.mutate({ kind: "revokeDesk", userId: v.id });
                  }
                }}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex flex-col gap-2 sm:flex-row sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          change.mutate({ kind: "grantDesk", email }, { onSuccess: () => setEmail("") });
        }}
      >
        <div className="flex flex-1 flex-col gap-2">
          <label htmlFor="desk-email" className="text-sm font-medium">
            Desk account email
          </label>
          <Input
            id="desk-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <Button type="submit" disabled={change.isPending || email.trim() === ""}>
          Give desk access
        </Button>
      </form>
      <FormError error={change.error} />
    </section>
  );
}
