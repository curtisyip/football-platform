import {
  ageGroupChangeResultSchema,
  ageGroupDetailSchema,
  clubListSchema,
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
  | { kind: "place"; teamId: string; poolId: string | null };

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
