import {
  managedTeamListSchema,
  newPasswordResultSchema,
  squadAccountResultSchema,
  squadOverviewSchema,
  squadSchema,
  type AccountInput,
  type PlayerInput,
  type Squad,
} from "@football/schemas";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { getJson, sendJson } from "./api";

/** A team's squad (P1 to P4; decision 0018), for its managers and the organiser. */
export const squadQuery = (teamId: string) =>
  queryOptions({
    queryKey: ["teams", teamId],
    queryFn: () => getJson(`/api/teams/${teamId}`, squadSchema),
  });

/** Every team's passport checks and warnings in a tournament (P2, P3), for the organiser. */
export const squadOverviewQuery = (tournamentId: string) =>
  queryOptions({
    queryKey: ["tournaments", tournamentId, "squads"],
    queryFn: () => getJson(`/api/tournaments/${tournamentId}/squads`, squadOverviewSchema),
  });

/** A team manager's own teams. */
export const myTeamsQuery = queryOptions({
  queryKey: ["my", "teams"],
  queryFn: () => getJson("/api/my/teams", managedTeamListSchema),
});

export type SquadChange =
  | { kind: "addPlayer"; body: PlayerInput }
  | { kind: "updatePlayer"; playerId: string; body: PlayerInput }
  | { kind: "removePlayer"; playerId: string }
  | { kind: "checkPassport"; playerId: string; checked: boolean }
  | { kind: "addManager"; body: AccountInput }
  | { kind: "removeManager"; userId: string };

/** The squad after the change, and a new manager's one-time password when there is one. */
async function send(
  teamId: string,
  change: SquadChange,
): Promise<{ squad: Squad; password: string | null }> {
  const base = `/api/teams/${teamId}`;
  const squad = (p: Promise<Squad>) => p.then((s) => ({ squad: s, password: null }));
  switch (change.kind) {
    case "addPlayer":
      return squad(sendJson("POST", `${base}/players`, change.body, squadSchema));
    case "updatePlayer":
      return squad(
        sendJson("PATCH", `${base}/players/${change.playerId}`, change.body, squadSchema),
      );
    case "removePlayer":
      return squad(
        sendJson("DELETE", `${base}/players/${change.playerId}`, undefined, squadSchema),
      );
    case "checkPassport":
      return squad(
        sendJson(
          "PUT",
          `${base}/players/${change.playerId}/passport-check`,
          { checked: change.checked },
          squadSchema,
        ),
      );
    case "addManager":
      return sendJson("POST", `${base}/managers`, change.body, squadAccountResultSchema);
    case "removeManager":
      return squad(sendJson("DELETE", `${base}/managers/${change.userId}`, undefined, squadSchema));
  }
}

export function useSquadChange(teamId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: SquadChange) => send(teamId, change),
    onSuccess: (result) => {
      queryClient.setQueryData(squadQuery(teamId).queryKey, result.squad);
      void queryClient.invalidateQueries({ queryKey: myTeamsQuery.queryKey });
    },
  });
}

/** A fresh one-time password for a team manager (A4). */
export function useNewManagerPassword(teamId: string) {
  return useMutation({
    mutationFn: (userId: string) =>
      sendJson(
        "POST",
        `/api/teams/${teamId}/managers/${userId}/password`,
        {},
        newPasswordResultSchema,
      ),
  });
}
