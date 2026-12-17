import { TIEBREAKER_LABELS, type Tiebreaker } from "@football/engine";
import type { AgeGroupDetail, PoolStandings } from "@football/schemas";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { FormError } from "@/components/form/FormError";
import { Button } from "@/components/ui/button";
import { standingsQuery, useTieDecision } from "@/lib/age-groups";

/** Pool tables for a locked age group (H1), and tie decisions once a pool is done (H2). */
export function StandingsSection({
  tournamentId,
  ageGroup,
}: {
  tournamentId: string;
  ageGroup: AgeGroupDetail;
}) {
  const standings = useQuery(standingsQuery(tournamentId, ageGroup.id));
  if (ageGroup.drawLockedAt === null) return null;
  return (
    <section aria-labelledby="standings-heading" className="flex flex-col gap-3">
      <h2 id="standings-heading" className="text-lg font-semibold">
        Standings
      </h2>
      {standings.isPending && <p role="status">Loading standings…</p>}
      <FormError error={standings.error} />
      {standings.data?.pools.map((pool) => (
        <PoolTable
          key={pool.poolId}
          tournamentId={tournamentId}
          ageGroupId={ageGroup.id}
          pool={pool}
        />
      ))}
    </section>
  );
}

const separatedText = (by: PoolStandings["rows"][number]["separatedBy"]) =>
  by === null || by === "points"
    ? null
    : by === "manual"
      ? "by the organiser's decision"
      : `on ${TIEBREAKER_LABELS[by as Tiebreaker].toLowerCase()}`;

function PoolTable(props: { tournamentId: string; ageGroupId: string; pool: PoolStandings }) {
  const { pool } = props;
  const teams = pool.rows.length;
  const results = pool.rows.reduce((sum, r) => sum + r.played, 0) / 2;
  const matches = (teams * (teams - 1)) / 2;
  const cell = "px-1.5 py-1 text-right tabular-nums";
  const wide = `${cell} hidden sm:table-cell`;
  return (
    <div className="flex flex-col gap-2 rounded-lg border p-3">
      <h3 className="font-medium">
        Pool {pool.poolName}{" "}
        <span className="font-normal text-muted-foreground">
          {pool.complete ? "· complete" : `· ${results} of ${matches} results`}
        </span>
      </h3>
      <table className="w-full text-sm">
        <caption className="sr-only">Pool {pool.poolName} standings</caption>
        <thead>
          <tr className="text-muted-foreground">
            <th scope="col" className="px-1.5 py-1 text-left">
              Pos
            </th>
            <th scope="col" className="px-1.5 py-1 text-left">
              Team
            </th>
            <th scope="col" className={cell} title="Played">
              P
            </th>
            <th scope="col" className={cell} title="Won">
              W
            </th>
            <th scope="col" className={cell} title="Drawn">
              D
            </th>
            <th scope="col" className={cell} title="Lost">
              L
            </th>
            <th scope="col" className={wide} title="Goals for">
              GF
            </th>
            <th scope="col" className={wide} title="Goals against">
              GA
            </th>
            <th scope="col" className={cell} title="Goal difference">
              GD
            </th>
            <th scope="col" className={cell} title="Points">
              Pts
            </th>
          </tr>
        </thead>
        <tbody>
          {pool.rows.map((r) => {
            const note = separatedText(r.separatedBy);
            return (
              <tr key={r.team.id} className="border-t">
                <td className="px-1.5 py-1">
                  {r.position}
                  {r.tied ? "=" : ""}
                </td>
                <td className="px-1.5 py-1">
                  {r.team.name}
                  {r.withdrawn && (
                    <span className="ml-2 rounded bg-amber-100 px-1.5 text-xs text-amber-950">
                      Withdrawn
                    </span>
                  )}
                  {note && <span className="block text-xs text-muted-foreground">{note}</span>}
                </td>
                <td className={cell}>{r.played}</td>
                <td className={cell}>{r.won}</td>
                <td className={cell}>{r.drawn}</td>
                <td className={cell}>{r.lost}</td>
                <td className={wide}>{r.goalsFor}</td>
                <td className={wide}>{r.goalsAgainst}</td>
                <td className={cell}>
                  {r.goalDifference > 0 ? `+${r.goalDifference}` : r.goalDifference}
                </td>
                <td className={`${cell} font-medium`}>{r.points}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {pool.complete &&
        pool.unresolvedTies.map((tie) => (
          <TieDecision
            key={tie.map((t) => t.id).join("|")}
            tournamentId={props.tournamentId}
            ageGroupId={props.ageGroupId}
            poolId={pool.poolId}
            poolName={pool.poolName}
            tie={tie}
          />
        ))}
    </div>
  );
}

function TieDecision(props: {
  tournamentId: string;
  ageGroupId: string;
  poolId: string;
  poolName: string;
  tie: { id: string; name: string }[];
}) {
  const [order, setOrder] = useState(props.tie);
  const decide = useTieDecision(props.tournamentId, props.ageGroupId);
  const move = (index: number, by: -1 | 1) => {
    const next = [...order];
    const [item] = next.splice(index, 1);
    if (item) next.splice(index + by, 0, item);
    setOrder(next);
  };
  return (
    <div role="alert" className="flex flex-col gap-2 rounded-lg bg-amber-50 p-3 text-amber-950">
      <p className="font-medium">
        {order.length} teams in Pool {props.poolName} are level after every tiebreaker. Decide their
        order.
      </p>
      <ol
        className="flex flex-col gap-2"
        aria-label={`Order for the tie in Pool ${props.poolName}`}
      >
        {order.map((team, index) => (
          <li key={team.id} className="flex items-center gap-2">
            <span className="w-6">{index + 1}.</span>
            <span className="flex-1">{team.name}</span>
            <Button
              variant="outline"
              aria-label={`Move ${team.name} up`}
              disabled={index === 0}
              onClick={() => move(index, -1)}
            >
              ↑
            </Button>
            <Button
              variant="outline"
              aria-label={`Move ${team.name} down`}
              disabled={index === order.length - 1}
              onClick={() => move(index, 1)}
            >
              ↓
            </Button>
          </li>
        ))}
      </ol>
      <FormError error={decide.error} />
      <div>
        <Button
          disabled={decide.isPending}
          onClick={() => decide.mutate({ poolId: props.poolId, order: order.map((t) => t.id) })}
        >
          Save this order
        </Button>
      </div>
    </div>
  );
}
