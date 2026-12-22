import {
  ageGroupChangeResultSchema,
  ageGroupDetailSchema,
  ageGroupBracketSchema,
  ageGroupStandingsSchema,
  clubListSchema,
  lockPreviewSchema,
  swapPreviewSchema,
  type CompetitionStructureInput,
  type DrawInput,
  type MatchDayInput,
  type SwapInput,
  type AgeGroupChangeResult,
  type TeamInput,
} from "@football/schemas";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { getJson, sendJson } from "./api";
import { tournamentQuery } from "./tournaments";

export const ageGroupQuery = (tournamentId: string, ageGroupId: string) =>
  queryOptions({
    queryKey: ["tournaments", tournamentId, "age-groups", ageGroupId],
    queryFn: () =>
      getJson(`/api/tournaments/${tournamentId}/age-groups/${ageGroupId}`, ageGroupDetailSchema),
  });

export const clubsQuery = queryOptions({
  queryKey: ["clubs"],
  queryFn: () => getJson("/api/clubs", clubListSchema),
});

export type AgeGroupChange =
  | { kind: "addTeam"; body: TeamInput }
  | { kind: "updateTeam"; teamId: string; body: TeamInput }
  | { kind: "withdraw"; teamId: string }
  | { kind: "reinstate"; teamId: string }
  | { kind: "place"; teamId: string; poolId: string | null }
  | { kind: "lock" }
  | { kind: "unlock" }
  | { kind: "makeDraw"; body: DrawInput }
  | { kind: "swap"; body: SwapInput }
  | { kind: "setStructure"; body: CompetitionStructureInput }
  | { kind: "clearStructure" }
  | { kind: "setMatchDay"; body: MatchDayInput };

function send(base: string, change: AgeGroupChange): Promise<AgeGroupChangeResult> {
  const s = ageGroupChangeResultSchema;
  switch (change.kind) {
    case "addTeam":
      return sendJson("POST", `${base}/teams`, change.body, s);
    case "updateTeam":
      return sendJson("PATCH", `${base}/teams/${change.teamId}`, change.body, s);
    case "withdraw":
      return sendJson("POST", `${base}/teams/${change.teamId}/withdraw`, {}, s);
    case "reinstate":
      return sendJson("POST", `${base}/teams/${change.teamId}/reinstate`, {}, s);
    case "lock":
      return sendJson("POST", `${base}/draw/lock`, {}, s);
    case "unlock":
      return sendJson("POST", `${base}/draw/unlock`, {}, s);
    case "makeDraw":
      return sendJson("POST", `${base}/draw/make`, change.body, s);
    case "swap":
      return sendJson("POST", `${base}/draw/swap`, change.body, s);
    case "setStructure":
      return sendJson("PUT", `${base}/structure`, change.body, s);
    case "clearStructure":
      return sendJson("DELETE", `${base}/structure`, undefined, s);
    case "setMatchDay":
      return sendJson("PUT", `${base}/match-days`, change.body, s);
    case "place":
      return sendJson(
        "PUT",
        `${base}/teams/${change.teamId}/placement`,
        { poolId: change.poolId },
        s,
      );
  }
}

/**
 * Every change returns the updated age group (which replaces the cached copy) and any
 * warnings, which the page shows until the next change.
 */
export function useAgeGroupChange(tournamentId: string, ageGroupId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: AgeGroupChange) =>
      send(`/api/tournaments/${tournamentId}/age-groups/${ageGroupId}`, change),
    onSuccess: (result) => {
      queryClient.setQueryData(ageGroupQuery(tournamentId, ageGroupId).queryKey, result.ageGroup);
      // Team counts on the tournament page and the club list may have changed.
      void queryClient.invalidateQueries({
        queryKey: tournamentQuery(tournamentId).queryKey,
        exact: true,
      });
      void queryClient.invalidateQueries({ queryKey: clubsQuery.queryKey });
    },
  });
}

/** What locking would do (D4). Fetched only when the organiser opens the review. */
export const lockPreviewQuery = (tournamentId: string, ageGroupId: string) =>
  queryOptions({
    queryKey: ["tournaments", tournamentId, "age-groups", ageGroupId, "lock-preview"],
    queryFn: () =>
      getJson(
        `/api/tournaments/${tournamentId}/age-groups/${ageGroupId}/draw/lock-preview`,
        lockPreviewSchema,
      ),
    staleTime: 0,
  });

/** What a swap would change (D4). Changes nothing on the server. */
export function useSwapPreview(tournamentId: string, ageGroupId: string) {
  return useMutation({
    mutationFn: (body: SwapInput) =>
      sendJson(
        "POST",
        `/api/tournaments/${tournamentId}/age-groups/${ageGroupId}/draw/swap-preview`,
        body,
        swapPreviewSchema,
      ),
  });
}

/** Pool standings for one age group (H1), derived on the server from results. */
/** The Cup and Plate with sides resolved now, and final placings (E2, E3). */
export const bracketQuery = (tournamentId: string, ageGroupId: string) =>
  queryOptions({
    queryKey: ["tournaments", tournamentId, "age-groups", ageGroupId, "bracket"],
    queryFn: () =>
      getJson(
        `/api/tournaments/${tournamentId}/age-groups/${ageGroupId}/bracket`,
        ageGroupBracketSchema,
      ),
  });

export const standingsQuery = (tournamentId: string, ageGroupId: string) =>
  queryOptions({
    queryKey: ["tournaments", tournamentId, "age-groups", ageGroupId, "standings"],
    queryFn: () =>
      getJson(
        `/api/tournaments/${tournamentId}/age-groups/${ageGroupId}/standings`,
        ageGroupStandingsSchema,
      ),
  });

/** The organiser's order for a tie no rule could break (H2). */
export function useTieDecision(tournamentId: string, ageGroupId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { poolId: string; order: string[] }) =>
      sendJson(
        "PUT",
        `/api/tournaments/${tournamentId}/age-groups/${ageGroupId}/pools/${input.poolId}/tie-decision`,
        { order: input.order },
        ageGroupStandingsSchema,
      ),
    onSuccess: (standings) => {
      queryClient.setQueryData(standingsQuery(tournamentId, ageGroupId).queryKey, standings);
      // A decided tie can fill a bracket side (decision 0008 §3).
      void queryClient.invalidateQueries({
        queryKey: bracketQuery(tournamentId, ageGroupId).queryKey,
      });
    },
  });
}
