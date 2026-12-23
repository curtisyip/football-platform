import type { MatchSheet as Sheet } from "@football/schemas";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { MatchSheet } from "@/components/MatchSheet";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { matchSheetsQuery, myMatchSheetsQuery, refereeBoardQuery } from "@/lib/referees";
import { tournamentQuery } from "@/lib/tournaments";

const select =
  "h-9 rounded-md border border-input bg-transparent px-2 text-sm shadow-xs focus-visible:outline-2";

/**
 * The organiser's printable match sheets (R4, K1; decision 0018 §6), one match per page:
 * every match not cancelled, or one age group's, or one referee's.
 */
export function MatchSheetsPage() {
  const { tournamentId = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const ageGroupId = params.get("ageGroup") ?? "";
  const refereeId = params.get("referee") ?? "";
  const tournament = useQuery(tournamentQuery(tournamentId));
  const board = useQuery(refereeBoardQuery(tournamentId));
  const sheets = useQuery(
    matchSheetsQuery(tournamentId, {
      ...(ageGroupId ? { ageGroupId } : {}),
      ...(refereeId ? { refereeId } : {}),
    }),
  );
  const choose = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  if (sheets.isError && sheets.error instanceof ApiError && sheets.error.status === 404) {
    return (
      <main className="p-6">
        <h1 className="text-2xl font-semibold">Tournament not found</h1>
        <Link to="/" className="underline underline-offset-4">
          Back to tournaments
        </Link>
      </main>
    );
  }
  return (
    <SheetsLayout
      back={{ to: `/tournaments/${tournamentId}/referees`, label: "Back to referees" }}
      title={tournament.data ? `${tournament.data.name}: match sheets` : "Match sheets"}
      sheets={sheets.data}
      failed={sheets.isError}
      filters={
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm">
            Age group
            <select
              className={select}
              value={ageGroupId}
              onChange={(e) => choose("ageGroup", e.target.value)}
            >
              <option value="">All age groups</option>
              {tournament.data?.ageGroups.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Referee
            <select
              className={select}
              value={refereeId}
              onChange={(e) => choose("referee", e.target.value)}
            >
              <option value="">Any referee</option>
              {board.data?.referees.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      }
    />
  );
}

/** A referee's printable sheets for their own matches (R4). */
export function MyMatchSheetsPage() {
  const sheets = useQuery(myMatchSheetsQuery);
  return (
    <SheetsLayout
      back={{ to: "/", label: "Back to my matches" }}
      title="My match sheets"
      sheets={sheets.data}
      failed={sheets.isError}
    />
  );
}

function SheetsLayout(props: {
  back: { to: string; label: string };
  title: string;
  sheets: Sheet[] | undefined;
  failed: boolean;
  filters?: ReactNode;
}) {
  const { sheets } = props;
  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-6 p-6 print:max-w-none print:p-0 print:text-[11pt]">
      <div className="flex flex-col gap-3 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link to={props.back.to} className="text-sm underline underline-offset-4">
            {props.back.label}
          </Link>
          <Button
            type="button"
            size="sm"
            disabled={!sheets || sheets.length === 0}
            onClick={() => window.print()}
          >
            Print or save as PDF
          </Button>
        </div>
        <h1 className="text-2xl font-semibold">{props.title}</h1>
        <p className="text-sm text-muted-foreground">
          One match per page, with both squads by shirt number. Cancelled matches are left out.
          Kick-off times are New Zealand time.
        </p>
        {props.filters}
      </div>
      {props.failed && <p role="alert">Could not load the match sheets. Reload to try again.</p>}
      {!sheets && !props.failed && <p role="status">Loading…</p>}
      {sheets?.length === 0 && <p className="text-muted-foreground">No matches to print.</p>}
      {sheets?.map((s) => (
        <MatchSheet key={s.fixtureId} sheet={s} />
      ))}
    </main>
  );
}
