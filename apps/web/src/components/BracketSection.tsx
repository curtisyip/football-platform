import type { AgeGroupBracket, DeskFixture } from "@football/schemas";
import { useQuery } from "@tanstack/react-query";
import { FormError } from "@/components/form/FormError";
import { deciderText } from "@/components/desk/format";
import { bracketQuery } from "@/lib/age-groups";

const ROUNDS = [
  { name: "Quarter-finals", match: (label: string) => /QF\d$/.test(label) },
  { name: "Semi-finals", match: (label: string) => /SF\d$|semi \d$/.test(label) },
  { name: "Final and placings", match: (label: string) => /final$|place$/.test(label) },
];

/**
 * The Cup and Plate (E2, E3; decision 0008). Sides show the team once known, otherwise
 * the rule that will decide it ("Winner Cup QF1"). Results are entered at the score desk.
 */
export function BracketSection(props: { tournamentId: string; ageGroupId: string }) {
  const query = useQuery(bracketQuery(props.tournamentId, props.ageGroupId));
  if (query.isPending) return <p role="status">Loading the brackets…</p>;
  if (query.isError) return <FormError error={query.error} />;
  const data = query.data;
  if (data.brackets.length === 0) {
    return (
      <section aria-labelledby="brackets-heading" className="flex flex-col gap-2">
        <h2 id="brackets-heading" className="text-lg font-semibold">
          Cup and Plate
        </h2>
        <p className="text-sm text-muted-foreground">
          This draw was locked before brackets existed. Unlock and lock it again to add them.
        </p>
      </section>
    );
  }
  // The one-group formats (decision 0011) have a final or placing matches: no rounds.
  const rounds = data.brackets.some((b) => b.fixtures.some((f) => /QF\d$/.test(f.label)));
  return (
    <section aria-labelledby="brackets-heading" className="flex flex-col gap-4">
      <h2 id="brackets-heading" className="text-lg font-semibold">
        {rounds ? "Cup and Plate" : data.brackets.map((b) => b.name).join(" and ")}
      </h2>
      {data.brackets.map((b) => (
        <section
          key={b.bracket}
          aria-label={rounds ? b.name : undefined}
          className="flex flex-col gap-2"
        >
          {rounds && <h3 className="font-medium">{b.name}</h3>}
          {!rounds ? (
            <ul className="grid gap-2 md:grid-cols-3">
              {b.fixtures.map((f) => (
                <BracketMatch key={f.id} fixture={f} />
              ))}
            </ul>
          ) : (
            <div className="grid gap-4 md:grid-cols-3">
              {ROUNDS.map((round) => (
                <div key={round.name} className="flex flex-col gap-2">
                  <h4 className="text-sm text-muted-foreground">{round.name}</h4>
                  <ul className="flex flex-col gap-2">
                    {b.fixtures
                      .filter((f) => round.match(f.label))
                      .map((f) => (
                        <BracketMatch key={f.id} fixture={f} />
                      ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </section>
      ))}
      <Placings placings={data.placings} />
    </section>
  );
}

function BracketMatch({ fixture: f }: { fixture: DeskFixture }) {
  const side = (which: "HOME" | "AWAY") => {
    const team = which === "HOME" ? f.home : f.away;
    const goals = f.result ? (which === "HOME" ? f.result.homeGoals : f.result.awayGoals) : null;
    const won = f.winner === which;
    return (
      <div className="flex justify-between gap-2">
        <span
          className={
            team.id === null ? "italic text-muted-foreground" : won ? "font-semibold" : undefined
          }
        >
          {team.name}
        </span>
        {goals !== null && <span className={won ? "font-semibold" : undefined}>{goals}</span>}
      </div>
    );
  };
  return (
    <li
      aria-label={`${f.label}: ${f.home.name} v ${f.away.name}`}
      className="flex flex-col gap-1 rounded-lg border p-2 text-sm"
    >
      <span className="text-xs text-muted-foreground">{f.label}</span>
      {side("HOME")}
      {side("AWAY")}
      {f.result && f.result.decidedBy && f.result.decidedBy !== "NORMAL" && (
        <span className="text-xs text-muted-foreground">{deciderText(f.result).trim()}</span>
      )}
      {f.result?.outcome === "FORFEIT" && (
        <span className="text-xs text-muted-foreground">Forfeit</span>
      )}
      {f.flags.includes("result-for-other-teams") && (
        <span className="text-xs text-amber-900">The result was entered for other teams.</span>
      )}
    </li>
  );
}

function Placings({ placings }: { placings: AgeGroupBracket["placings"] }) {
  if (!placings.some((p) => p.team)) return null;
  return (
    <section aria-label="Final placings" className="flex flex-col gap-2">
      <h3 className="font-medium">Final placings</h3>
      <ol className="grid gap-1 text-sm sm:grid-cols-2">
        {placings.map((p) => (
          <li key={p.position} className="flex gap-2">
            <span className="w-8 text-muted-foreground">{p.position}.</span>
            <span className={p.team ? undefined : "text-muted-foreground"}>
              {p.team?.name ?? "Not decided yet"}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
