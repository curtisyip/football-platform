import type { LoadReport } from "./data-load.service.js";

/** The data load report as Markdown, for the terminal and for docs/ (C7; decision 0010). */
export function formatReport(report: LoadReport): string {
  const out: string[] = [`# Data load: ${report.tournamentName}`, ""];
  out.push(`Tournament id: ${report.tournamentId}`, "");
  const section = (title: string, lines: string[], none: string) => {
    out.push(`### ${title}`, "");
    if (lines.length === 0) out.push(none);
    else for (const line of lines) out.push(`- ${line}`);
    out.push("");
  };
  for (const a of report.ageGroups) {
    out.push(`## ${a.name}`, "");
    out.push(
      `${a.teams} teams, ${a.fixtures} generated fixtures, ${a.resultsApplied} results applied${a.matchDays > 0 ? `, ${a.matchDays} match days given` : ""}.`,
      "",
    );
    section("Organiser rows with no generated fixture", a.unmatchedRows, "None.");
    section("Generated fixtures with no organiser row", a.fixturesWithoutRow, "None.");
    section("Home and away the other way round (applied turned round)", a.swapped, "None.");
    section("Ties after every tiebreaker", a.ties, "None.");
    if (a.referenceChecked === 0) {
      out.push("### Correctness gate", "", "No reference given for this age group.", "");
    } else {
      section(
        `Correctness gate (${a.referenceChecked} reference positions checked)`,
        a.differences,
        "All match the reference.",
      );
    }
  }
  section("Warnings (never blocking)", report.warnings, "None.");
  return out.join("\n");
}

/** True when the correctness gate passed and every row and fixture matched. */
export function isClean(report: LoadReport): boolean {
  return report.ageGroups.every(
    (a) =>
      a.unmatchedRows.length === 0 &&
      a.fixturesWithoutRow.length === 0 &&
      a.differences.length === 0,
  );
}
