import { Link } from "react-router";

const link = "underline underline-offset-4";

/** Downloads and a print-friendly page for one age group (K1; decision 0016). */
export function ExportsSection(props: { tournamentId: string; ageGroupId: string }) {
  const base = `/api/tournaments/${props.tournamentId}/age-groups/${props.ageGroupId}/export`;
  return (
    <section aria-labelledby="exports-heading" className="flex flex-col gap-2">
      <h2 id="exports-heading" className="text-lg font-semibold">
        Exports
      </h2>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <li>
          <a className={link} href={`${base}/schedule`} download>
            Schedule (CSV)
          </a>
        </li>
        <li>
          <a className={link} href={`${base}/results`} download>
            Results (CSV)
          </a>
        </li>
        <li>
          <a className={link} href={`${base}/standings`} download>
            Standings (CSV)
          </a>
        </li>
        <li>
          <Link
            className={link}
            to={`/tournaments/${props.tournamentId}/age-groups/${props.ageGroupId}/print`}
          >
            Print-friendly page
          </Link>
        </li>
      </ul>
    </section>
  );
}
