import {
  matchSheetListSchema,
  myMatchListSchema,
  newPasswordResultSchema,
  refereeAccountResultSchema,
  refereeBoardSchema,
  type AccountInput,
  type MatchStatus,
  type RefereeBoard,
} from "@football/schemas";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { getJson, sendJson } from "./api";

/** A tournament's referees and every match with its referee (R1, R2; decision 0018). */
export const refereeBoardQuery = (tournamentId: string) =>
  queryOptions({
    queryKey: ["tournaments", tournamentId, "referees"],
    queryFn: () => getJson(`/api/tournaments/${tournamentId}/referees`, refereeBoardSchema),
  });

/** Printable match sheets (R4, K1): all, or one age group's, or one referee's. */
export const matchSheetsQuery = (
  tournamentId: string,
  filter: { ageGroupId?: string; refereeId?: string },
) => {
  const params = new URLSearchParams();
  if (filter.ageGroupId) params.set("ageGroupId", filter.ageGroupId);
  if (filter.refereeId) params.set("refereeId", filter.refereeId);
  const query = params.size > 0 ? `?${params}` : "";
  return queryOptions({
    queryKey: ["tournaments", tournamentId, "match-sheets", filter],
    queryFn: () =>
      getJson(`/api/tournaments/${tournamentId}/match-sheets${query}`, matchSheetListSchema),
  });
};

/** A referee's sheets for their own matches (R4). */
export const myMatchSheetsQuery = queryOptions({
  queryKey: ["my", "match-sheets"],
  queryFn: () => getJson("/api/my/match-sheets", matchSheetListSchema),
});

/** A referee's own appointed matches (R3). */
export const myMatchesQuery = queryOptions({
  queryKey: ["my", "matches"],
  queryFn: () => getJson("/api/my/matches", myMatchListSchema),
});

export type RefereeChange =
  | { kind: "add"; body: AccountInput }
  | { kind: "remove"; userId: string }
  | { kind: "appoint"; fixtureId: string; refereeId: string | null };

async function send(
  tournamentId: string,
  change: RefereeChange,
): Promise<{ board: RefereeBoard; password: string | null }> {
  const base = `/api/tournaments/${tournamentId}`;
  switch (change.kind) {
    case "add":
      return sendJson("POST", `${base}/referees`, change.body, refereeAccountResultSchema);
    case "remove":
      return {
        board: await sendJson(
          "DELETE",
          `${base}/referees/${change.userId}`,
          undefined,
          refereeBoardSchema,
        ),
        password: null,
      };
    case "appoint":
      return {
        board: await sendJson(
          "PUT",
          `${base}/fixtures/${change.fixtureId}/referee`,
          { refereeId: change.refereeId },
          refereeBoardSchema,
        ),
        password: null,
      };
  }
}

export function useRefereeChange(tournamentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: RefereeChange) => send(tournamentId, change),
    onSuccess: (result) =>
      queryClient.setQueryData(refereeBoardQuery(tournamentId).queryKey, result.board),
  });
}

export function useNewRefereePassword(tournamentId: string) {
  return useMutation({
    mutationFn: (userId: string) =>
      sendJson(
        "POST",
        `/api/tournaments/${tournamentId}/referees/${userId}/password`,
        {},
        newPasswordResultSchema,
      ),
  });
}

/** Words for a match's state, or null when it is simply still to be played. */
export function statusWords(status: MatchStatus): string | null {
  switch (status) {
    case "awaiting":
      return null;
    case "in-progress":
      return "In progress";
    case "finished":
      return "Finished";
    case "not-played":
      return "Not played";
    case "postponed":
      return "Postponed";
    case "cancelled":
      return "Cancelled";
  }
}

/** Matches grouped by day: placed or dated ones by date, then "Day not set". */
export function byDay<T extends { placement: { date: string } | null; matchDay: string | null }>(
  matches: readonly T[],
): { date: string | null; matches: T[] }[] {
  const groups = new Map<string | null, T[]>();
  for (const m of matches) {
    const date = m.placement?.date ?? m.matchDay;
    groups.set(date, [...(groups.get(date) ?? []), m]);
  }
  return [...groups]
    .sort(([a], [b]) => (a === null ? 1 : b === null ? -1 : a.localeCompare(b)))
    .map(([date, list]) => ({ date, matches: list }));
}
