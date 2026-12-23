import { useQuery } from "@tanstack/react-query";
import { Link, Outlet, useNavigate } from "react-router";
import { BallMark } from "@/components/BallMark";
import { Button } from "@/components/ui/button";
import { currentUserQuery, useSignOut } from "@/lib/auth";

/**
 * The frame of every organiser page: a dark pitch-green bar like the public site's
 * (decision 0017) with the signed-in user and sign-out.
 */
export function AppLayout() {
  const me = useQuery(currentUserQuery);
  const signOut = useSignOut();
  const navigate = useNavigate();

  return (
    <div className="app min-h-svh">
      <header className="bg-[var(--darker)] text-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 py-2">
          <Link
            to="/"
            className="inline-flex min-h-11 items-center gap-2.5 font-extrabold focus-visible:rounded focus-visible:outline-3 focus-visible:outline-[var(--gold)]"
          >
            <BallMark />
            {me.data?.role === "TEAM_MANAGER"
              ? "Team manager"
              : me.data?.role === "REFEREE"
                ? "Referee"
                : "Tournament organiser"}
          </Link>
          <div className="flex items-center gap-3">
            <span className="hidden text-sm text-white/75 sm:inline">{me.data?.name}</span>
            <Button
              variant="outline"
              className="border-white/30 bg-transparent text-white hover:bg-white/10 hover:text-white"
              disabled={signOut.isPending}
              onClick={() =>
                signOut.mutate(undefined, { onSettled: () => void navigate("/sign-in") })
              }
            >
              Sign out
            </Button>
          </div>
        </div>
      </header>
      <Outlet />
    </div>
  );
}
