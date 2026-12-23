import { useQuery } from "@tanstack/react-query";
import { currentUserQuery } from "@/lib/auth";
import { MyMatchesPage } from "./MyMatchesPage";
import { MyTeamsPage } from "./MyTeamsPage";
import { TournamentsPage } from "./TournamentsPage";

/**
 * The start page for each role: tournaments for organisers and desk volunteers, teams for
 * team managers, appointed matches for referees (decision 0018).
 */
export function HomePage() {
  const me = useQuery(currentUserQuery);
  if (me.data?.role === "TEAM_MANAGER") return <MyTeamsPage />;
  if (me.data?.role === "REFEREE") return <MyMatchesPage />;
  return <TournamentsPage />;
}
