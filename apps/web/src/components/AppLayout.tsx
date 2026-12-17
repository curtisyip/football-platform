import { useQuery } from "@tanstack/react-query";
import { Link, Outlet, useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import { currentUserQuery, useSignOut } from "@/lib/auth";

/** Header with the signed-in user and sign-out, around every organiser page. */
export function AppLayout() {
  const me = useQuery(currentUserQuery);
  const signOut = useSignOut();
  const navigate = useNavigate();

  return (
    <div className="min-h-svh">
      <header className="flex items-center justify-between gap-2 border-b px-4 py-2">
        <Link to="/" className="font-semibold">
          Tournament organiser
        </Link>
        <div className="flex items-center gap-2">
          <span className="hidden text-sm text-muted-foreground sm:inline">{me.data?.name}</span>
          <Button
            variant="outline"
            disabled={signOut.isPending}
            onClick={() =>
              signOut.mutate(undefined, { onSettled: () => void navigate("/sign-in") })
            }
          >
            Sign out
          </Button>
        </div>
      </header>
      <Outlet />
    </div>
  );
}
