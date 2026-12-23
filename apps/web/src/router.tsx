import { createBrowserRouter } from "react-router";
import { AppLayout } from "./components/AppLayout";
import { RequireSignIn } from "./components/RequireSignIn";
import { AgeGroupPage } from "./pages/AgeGroupPage";
import { DeskPage } from "./pages/DeskPage";
import { HomePage } from "./pages/HomePage";
import { MatchSheetsPage, MyMatchSheetsPage } from "./pages/MatchSheetsPage";
import { NewTournamentPage } from "./pages/NewTournamentPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { PrintPage } from "./pages/PrintPage";
import { RefereesPage } from "./pages/RefereesPage";
import { SquadsOverviewPage } from "./pages/SquadsOverviewPage";
import { ClubsPage } from "./pages/ClubsPage";
import { SchedulePage } from "./pages/SchedulePage";
import { SignInPage } from "./pages/SignInPage";
import { SquadPage } from "./pages/SquadPage";
import { TournamentPage } from "./pages/TournamentPage";

export const routes = [
  { path: "/sign-in", element: <SignInPage /> },
  {
    element: <RequireSignIn />,
    children: [
      // Printed pages have no app navigation (K1).
      {
        path: "/tournaments/:tournamentId/age-groups/:ageGroupId/print",
        element: <PrintPage />,
      },
      { path: "/tournaments/:tournamentId/match-sheets", element: <MatchSheetsPage /> },
      { path: "/my/match-sheets", element: <MyMatchSheetsPage /> },
      {
        element: <AppLayout />,
        children: [
          { path: "/", element: <HomePage /> },
          { path: "/teams/:teamId", element: <SquadPage /> },
          { path: "/tournaments/new", element: <NewTournamentPage /> },
          { path: "/clubs", element: <ClubsPage /> },
          { path: "/tournaments/:tournamentId", element: <TournamentPage /> },
          { path: "/tournaments/:tournamentId/desk", element: <DeskPage /> },
          { path: "/tournaments/:tournamentId/schedule", element: <SchedulePage /> },
          { path: "/tournaments/:tournamentId/referees", element: <RefereesPage /> },
          { path: "/tournaments/:tournamentId/squads", element: <SquadsOverviewPage /> },
          {
            path: "/tournaments/:tournamentId/age-groups/:ageGroupId",
            element: <AgeGroupPage />,
          },
          { path: "*", element: <NotFoundPage /> },
        ],
      },
    ],
  },
];

export const router = createBrowserRouter(routes);
