import { useQuery } from "@tanstack/react-query";
import { Navigate, Outlet, useLocation } from "react-router";
import { currentUserQuery } from "@/lib/auth";

/** Wraps every organiser page: no session sends the user to sign in, then back here. */
export function RequireSignIn() {
  const location = useLocation();
  const me = useQuery(currentUserQuery);

  if (me.isPending) {
    return (
      <p role="status" className="p-6 text-muted-foreground">
        Loading…
      </p>
    );
  }
  if (me.isError) {
    return (
      <p role="alert" className="p-6">
        Could not reach the server. Check your connection and reload the page.
      </p>
    );
  }
  if (!me.data) {
    const next = location.pathname + location.search;
    const search = next === "/" ? "" : `?next=${encodeURIComponent(next)}`;
    return <Navigate to={`/sign-in${search}`} replace />;
  }
  return <Outlet />;
}
