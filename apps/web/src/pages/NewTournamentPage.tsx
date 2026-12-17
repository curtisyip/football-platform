import { useNavigate } from "react-router";
import { TournamentDetailsForm } from "@/components/TournamentDetailsForm";
import { useCreateTournament } from "@/lib/tournaments";

export function NewTournamentPage() {
  const navigate = useNavigate();
  const create = useCreateTournament();
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-4 p-4">
      <h1 className="text-2xl font-semibold">New tournament</h1>
      <TournamentDetailsForm
        submitLabel="Create tournament"
        pending={create.isPending}
        error={create.error}
        onSubmit={(values) =>
          create.mutate(values, { onSuccess: (t) => void navigate(`/tournaments/${t.id}`) })
        }
        onCancel={() => void navigate("/")}
      />
    </main>
  );
}
