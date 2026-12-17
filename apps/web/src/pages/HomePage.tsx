import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { healthQuery } from "@/lib/health";

/** Placeholder home until the tournament list (Phase 1 step 6): shows the API and database status. */
export function HomePage() {
  const health = useQuery(healthQuery);

  let status: string;
  if (health.isPending) status = "Checking…";
  else if (health.isError) status = "API unreachable";
  else if (health.data.status === "ok") status = "API and database OK";
  else status = "API up, database unavailable";

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 p-6">
      <h1 className="text-2xl font-semibold">Home</h1>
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
