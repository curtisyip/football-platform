import { createBrowserRouter } from "react-router";
import { AppLayout } from "./components/AppLayout";
import { RequireSignIn } from "./components/RequireSignIn";
import { HomePage } from "./pages/HomePage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { SignInPage } from "./pages/SignInPage";

export const routes = [
  { path: "/sign-in", element: <SignInPage /> },
  {
    element: <RequireSignIn />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { path: "/", element: <HomePage /> },
          { path: "*", element: <NotFoundPage /> },
        ],
      },
    ],
  },
];

export const router = createBrowserRouter(routes);
