import { createBrowserRouter } from "react-router";
import { AppLayout } from "./components/AppLayout";
import { RequireSignIn } from "./components/RequireSignIn";
import { AgeGroupPage } from "./pages/AgeGroupPage";
import { DeskPage } from "./pages/DeskPage";
import { NewTournamentPage } from "./pages/NewTournamentPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { SchedulePage } from "./pages/SchedulePage";
import { SignInPage } from "./pages/SignInPage";
import { TournamentPage } from "./pages/TournamentPage";
import { TournamentsPage } from "./pages/TournamentsPage";

export const routes = [
  { path: "/sign-in", element: <SignInPage /> },
  {
    element: <RequireSignIn />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { path: "/", element: <TournamentsPage /> },
          { path: "/tournaments/new", element: <NewTournamentPage /> },
          { path: "/tournaments/:tournamentId", element: <TournamentPage /> },
          { path: "/tournaments/:tournamentId/desk", element: <DeskPage /> },
          { path: "/tournaments/:tournamentId/schedule", element: <SchedulePage /> },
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
