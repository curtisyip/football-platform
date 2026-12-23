/**
 * Squad warnings (P3; decision 0018). They never block a save (rule 6). Dates are
 * calendar dates as YYYY-MM-DD, so they compare as strings.
 */

export interface SquadPlayer {
  id: string;
  fullName: string;
  birthDate: string;
  passportNumber: string | null;
  passportExpiry: string | null;
}

export interface SquadRules {
  /** Players born before this date are too old for the age group; null when not set. */
  bornOnOrAfter: string | null;
  /** The tournament's last day: a passport must be valid until then. */
  lastDay: string;
}

export type SquadWarningCode = "no-passport" | "passport-expires" | "born-too-early";

export interface SquadWarning {
  playerId: string;
  code: SquadWarningCode;
  message: string;
}

export function squadWarnings(players: readonly SquadPlayer[], rules: SquadRules): SquadWarning[] {
  const warnings: SquadWarning[] = [];
  for (const p of players) {
    if (rules.bornOnOrAfter !== null && p.birthDate < rules.bornOnOrAfter) {
      warnings.push({
        playerId: p.id,
        code: "born-too-early",
        message: `${p.fullName} was born on ${p.birthDate}, before this age group's cut-off of ${rules.bornOnOrAfter}.`,
      });
    }
    if (p.passportNumber === null) {
      warnings.push({
        playerId: p.id,
        code: "no-passport",
        message: `${p.fullName} has no passport number yet.`,
      });
    } else if (p.passportExpiry !== null && p.passportExpiry < rules.lastDay) {
      warnings.push({
        playerId: p.id,
        code: "passport-expires",
        message: `${p.fullName}'s passport expires on ${p.passportExpiry}, before the tournament ends.`,
      });
    }
  }
  return warnings;
}
