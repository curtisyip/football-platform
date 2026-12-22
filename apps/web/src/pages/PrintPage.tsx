import type { DeskFixture } from "@football/schemas";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { Button } from "@/components/ui/button";
import { deciderText, STATUS_LABEL } from "@/components/desk/format";
import { standingsQuery } from "@/lib/age-groups";
import { deskQuery } from "@/lib/desk";
import { formatMatchDay, inPlayOrder } from "@/lib/match-days";

/**
 * A print-friendly page for one age group (K1; decision 0016): the match sheet with empty
 * score boxes for the desk's paper fallback (G5), and the standings. The browser prints it
 * or saves it as PDF; there is no generated PDF.
 */
export function PrintPage() {
  const { tournamentId = "", ageGroupId = "" } = useParams();
  const desk = useQuery(deskQuery(tournamentId));
  const standings = useQuery(standingsQuery(tournamentId, ageGroupId));

  if (desk.isPending || standings.isPending) {
    return <p className="p-6 text-muted-foreground">Loading…</p>;
  }
  const ageGroup = desk.data?.ageGroups.find((a) => a.id === ageGroupId);
  if (!desk.data || !ageGroup) {
    return (
      <main className="p-6">
        <p>That age group has no fixtures yet: lock its draw first.</p>
        <Link to={`/tournaments/${tournamentId}`} className="underline underline-offset-4">
          Back to the tournament
        </Link>
      </main>
    );
  }
  const fixtures = inPlayOrder(desk.data.fixtures.filter((f) => f.ageGroupId === ageGroupId));
  const days = [...new Set(fixtures.map((f) => f.placement?.date ?? f.matchDay ?? ""))];
  const pools = standings.data?.pools ?? [];

  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-6 p-6 print:max-w-none print:p-0 print:text-[11pt]">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link
          to={`/tournaments/${tournamentId}/age-groups/${ageGroupId}`}
          className="text-sm underline underline-offset-4"
        >
          Back to {ageGroup.name}
        </Link>
        <Button type="button" size="sm" onClick={() => window.print()}>
          Print or save as PDF
        </Button>
      </div>
      <header>
        <h1 className="text-2xl font-semibold">
          {desk.data.tournament.name}: {ageGroup.name}
        </h1>
        <p className="text-sm text-muted-foreground">
          Printed {new Date().toLocaleString("en-NZ", { dateStyle: "medium", timeStyle: "short" })}.
          Kick-off times are New Zealand time.
        </p>
      </header>

      <section aria-labelledby="sheet-heading" className="flex flex-col gap-3">
        <h2 id="sheet-heading" className="text-lg font-semibold">
          Match sheet
        </h2>
        {days.map((day) => (
          <table key={day} className="w-full border-collapse text-sm print:break-inside-auto">
            <caption className="py-1 text-left font-medium">
              {day ? formatMatchDay(day) : "Day not set"}
            </caption>
            <thead>
              <tr className="border-b text-left">
                <th className="py-1 pr-2 font-medium">Time</th>
                <th className="py-1 pr-2 font-medium">Pitch</th>
                <th className="py-1 pr-2 font-medium">Match</th>
                <th className="py-1 pr-2 text-right font-medium">Home</th>
                <th className="py-1 text-center font-medium" colSpan={2}>
                  Score
                </th>
                <th className="py-1 pl-2 font-medium">Away</th>
              </tr>
            </thead>
            <tbody>
              {fixtures
                .filter((f) => (f.placement?.date ?? f.matchDay ?? "") === day)
                .map((f) => (
                  <SheetRow key={f.id} fixture={f} />
                ))}
            </tbody>
          </table>
        ))}
      </section>

      {pools.length > 0 && (
        <section
          aria-labelledby="standings-heading"
          className="flex flex-col gap-3 print:break-before-page"
        >
          <h2 id="standings-heading" className="text-lg font-semibold">
            Standings
          </h2>
          {pools.map((p) => (
            <table
              key={p.poolId}
              className="w-full border-collapse text-sm print:break-inside-avoid"
            >
              <caption className="py-1 text-left font-medium">
                {p.groupName}
                {p.complete ? "" : " (not final)"}
              </caption>
              <thead>
                <tr className="border-b text-right">
                  <th className="py-1 pr-2 text-left font-medium">#</th>
                  <th className="py-1 pr-2 text-left font-medium">Team</th>
                  {["P", "W", "D", "L", "GF", "GA", "GD", "Pts"].map((h) => (
                    <th key={h} className="py-1 pl-2 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {p.rows.map((r) => (
                  <tr key={r.team.id} className="border-b text-right tabular-nums">
                    <td className="py-1 pr-2 text-left">{r.position}</td>
                    <td className="py-1 pr-2 text-left">
                      {r.team.name}
                      {r.withdrawn ? " (withdrawn)" : ""}
                    </td>
                    {[
                      r.played,
                      r.won,
                      r.drawn,
                      r.lost,
                      r.goalsFor,
                      r.goalsAgainst,
                      r.goalDifference,
                      r.points,
                    ].map((n, i) => (
                      <td key={i} className="py-1 pl-2">
                        {n}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
        </section>
      )}
    </main>
  );
}

/** A result prints as entered; otherwise two empty boxes to write the score in. */
function SheetRow({ fixture: f }: { fixture: DeskFixture }) {
  const r = f.result;
  const box = "inline-block h-6 w-8 rounded border border-foreground/60 align-middle";
  const note =
    f.status === "postponed" || f.status === "cancelled" || f.status === "not-played"
      ? STATUS_LABEL[f.status]
      : r
        ? deciderText(r, f).trim()
        : "";
  return (
    <tr className="border-b align-middle print:break-inside-avoid">
      <td className="py-1.5 pr-2 tabular-nums">{f.placement?.time ?? ""}</td>
      <td className="py-1.5 pr-2">{f.placement?.pitchName ?? ""}</td>
      <td className="py-1.5 pr-2 text-muted-foreground print:text-foreground">
        {f.label}
        {note && <span className="block text-xs">{note}</span>}
      </td>
      <td className="py-1.5 pr-2 text-right">{f.home.name}</td>
      <td className="w-10 py-1.5 text-center tabular-nums">
        {r ? r.homeGoals : <span className={box} aria-label="Home score" />}
      </td>
      <td className="w-10 py-1.5 text-center tabular-nums">
        {r ? r.awayGoals : <span className={box} aria-label="Away score" />}
      </td>
      <td className="py-1.5 pl-2">{f.away.name}</td>
    </tr>
  );
}
