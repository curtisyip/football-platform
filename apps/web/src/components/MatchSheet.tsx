import type { MatchSheet as Sheet } from "@football/schemas";
import { formatMatchDay } from "@/lib/match-days";
import { statusWords } from "@/lib/referees";

/** Blank rows under each squad, for players added on the day. */
const SPARE_ROWS = 3;

/**
 * One match on one printed page (R4, K1; decision 0018 §6): the match, the referee, boxes
 * for the score (and penalties in a knockout), both squads with columns for goals and
 * cards, and lines to sign. The desk enters the result from it if a save cannot be made.
 */
export function MatchSheet({ sheet: s }: { sheet: Sheet }) {
  const day = s.placement?.date ?? s.matchDay;
  const status = statusWords(s.status);
  const box =
    "inline-block h-9 w-10 shrink-0 rounded border-2 border-foreground/70 align-middle sm:w-12";
  return (
    <article
      aria-label={`Match sheet: ${s.ageGroupName} ${s.label}, ${s.home.name} v ${s.away.name}`}
      className="flex flex-col gap-4 rounded-lg border bg-card p-5 print:break-after-page print:rounded-none print:border-0 print:p-0"
    >
      <header className="flex flex-wrap items-start justify-between gap-2 border-b pb-3">
        <div>
          <p className="text-sm text-muted-foreground print:text-foreground">{s.tournament.name}</p>
          <h2 className="text-xl font-bold">
            {s.ageGroupName} · {s.label}
          </h2>
          {status && <p className="text-sm font-medium">{status}</p>}
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 text-sm">
          <dt className="text-muted-foreground print:text-foreground">Date</dt>
          <dd>{day ? formatMatchDay(day) : "________________"}</dd>
          <dt className="text-muted-foreground print:text-foreground">Kick-off</dt>
          <dd>{s.placement?.time ?? "________"}</dd>
          <dt className="text-muted-foreground print:text-foreground">Pitch</dt>
          <dd>
            {s.placement ? `${s.placement.pitchName}, ${s.placement.venueName}` : "____________"}
          </dd>
          <dt className="text-muted-foreground print:text-foreground">Referee</dt>
          <dd>{s.refereeName ?? "________________"}</dd>
        </dl>
      </header>

      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 text-center sm:gap-3">
        <p className="min-w-0 text-right font-semibold break-words sm:text-lg">{s.home.name}</p>
        <div className="flex items-center gap-2" aria-label="Full-time score">
          <span className={box} />
          <span aria-hidden>–</span>
          <span className={box} />
        </div>
        <p className="min-w-0 text-left font-semibold break-words sm:text-lg">{s.away.name}</p>
        {s.knockout && (
          <>
            <p className="text-right text-sm">Penalties, if level</p>
            <div className="flex items-center gap-2" aria-label="Penalty score">
              <span className={box} />
              <span aria-hidden>–</span>
              <span className={box} />
            </div>
            <span />
          </>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 print:grid-cols-2">
        <SquadTable title={s.home.name} squad={s.home.squad} />
        <SquadTable title={s.away.name} squad={s.away.squad} />
      </div>

      <footer className="grid grid-cols-1 gap-4 pt-2 text-sm sm:grid-cols-3 print:grid-cols-3">
        {["Referee", `${s.home.name} manager`, `${s.away.name} manager`].map((who) => (
          <p key={who} className="border-t border-foreground/60 pt-1">
            {who}
          </p>
        ))}
      </footer>
    </article>
  );
}

function SquadTable({ title, squad }: { title: string; squad: Sheet["home"]["squad"] }) {
  const cell = "border border-foreground/30 px-2 py-1";
  return (
    <table className="w-full border-collapse text-sm">
      <caption className="pb-1 text-left font-medium">{title}</caption>
      <thead>
        <tr className="text-left">
          <th className={`${cell} w-10 font-medium`}>No.</th>
          <th className={`${cell} font-medium`}>Player</th>
          <th className={`${cell} w-14 font-medium`}>Goals</th>
          <th className={`${cell} w-14 font-medium`}>Cards</th>
        </tr>
      </thead>
      <tbody>
        {squad.map((p, i) => (
          <tr key={`${p.shirtNumber ?? "-"}-${p.fullName}-${i}`}>
            <td className={`${cell} tabular-nums`}>{p.shirtNumber ?? ""}</td>
            <td className={cell}>{p.fullName}</td>
            <td className={cell} />
            <td className={cell} />
          </tr>
        ))}
        {Array.from({ length: SPARE_ROWS }, (_, i) => (
          <tr key={`spare-${i}`} aria-hidden>
            <td className={`${cell} h-7`} />
            <td className={cell} />
            <td className={cell} />
            <td className={cell} />
          </tr>
        ))}
      </tbody>
    </table>
  );
}
