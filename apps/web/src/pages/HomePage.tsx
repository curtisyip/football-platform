import { useQuery } from "@tanstack/react-query";
import { currentUserQuery } from "@/lib/auth";
import { MyTeamsPage } from "./MyTeamsPage";
import { TournamentsPage } from "./TournamentsPage";

/** The start page for each role: tournaments for organisers and desk volunteers, teams for managers. */
export function HomePage() {
  const me = useQuery(currentUserQuery);
  if (me.data?.role === "TEAM_MANAGER") return <MyTeamsPage />;
  return <TournamentsPage />;
}
