import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { healthQuery } from "@/lib/health";

/** Phase 0 placeholder: proves the app reaches the API through the same-origin /api path. */
export function HomePage() {
  const health = useQuery(healthQuery);

  let status: string;
  if (health.isPending) status = "Checking…";
  else if (health.isError) status = "API unreachable";
  else if (health.data.status === "ok") status = "API and database OK";
  else status = "API up, database unavailable";

  return (
    <main className="mx-auto flex min-h-svh max-w-md flex-col justify-center gap-4 p-6">
      <h1 className="text-2xl font-semibold">Tournament organiser</h1>
      <p role="status">{status}</p>
      <Button
        onClick={() => void health.refetch()}
        disabled={health.isFetching}
        className="self-start"
      >
        Check again
      </Button>
    </main>
  );
}
