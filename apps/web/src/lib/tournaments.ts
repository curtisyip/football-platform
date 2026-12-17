import {
  tournamentDetailSchema,
  tournamentSummarySchema,
  type PitchInput,
  type TournamentDetail,
  type TournamentDetailsInput,
  type VenueInput,
} from "@football/schemas";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { getJson, sendJson } from "./api";

export const tournamentsQuery = queryOptions({
  queryKey: ["tournaments"],
  queryFn: () => getJson("/api/tournaments", tournamentSummarySchema.array()),
});

export const tournamentQuery = (id: string) =>
  queryOptions({
    queryKey: ["tournaments", id],
    queryFn: () => getJson(`/api/tournaments/${id}`, tournamentDetailSchema),
  });

export function useCreateTournament() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: TournamentDetailsInput) =>
      sendJson("POST", "/api/tournaments", body, tournamentDetailSchema),
    onSuccess: (detail) => {
      queryClient.setQueryData(tournamentQuery(detail.id).queryKey, detail);
      void queryClient.invalidateQueries({ queryKey: tournamentsQuery.queryKey, exact: true });
    },
  });
}

type Change =
  | { kind: "details"; body: TournamentDetailsInput }
  | { kind: "addVenue"; body: VenueInput }
  | { kind: "updateVenue"; venueId: string; body: VenueInput }
  | { kind: "deleteVenue"; venueId: string }
  | { kind: "addPitch"; venueId: string; body: PitchInput }
  | { kind: "updatePitch"; venueId: string; pitchId: string; body: PitchInput }
  | { kind: "deletePitch"; venueId: string; pitchId: string };

function send(id: string, change: Change): Promise<TournamentDetail> {
  const base = `/api/tournaments/${id}`;
  const s = tournamentDetailSchema;
  switch (change.kind) {
    case "details":
      return sendJson("PUT", base, change.body, s);
    case "addVenue":
      return sendJson("POST", `${base}/venues`, change.body, s);
    case "updateVenue":
      return sendJson("PATCH", `${base}/venues/${change.venueId}`, change.body, s);
    case "deleteVenue":
      return sendJson("DELETE", `${base}/venues/${change.venueId}`, undefined, s);
    case "addPitch":
      return sendJson("POST", `${base}/venues/${change.venueId}/pitches`, change.body, s);
    case "updatePitch":
      return sendJson(
        "PATCH",
        `${base}/venues/${change.venueId}/pitches/${change.pitchId}`,
        change.body,
        s,
      );
    case "deletePitch":
      return sendJson(
        "DELETE",
        `${base}/venues/${change.venueId}/pitches/${change.pitchId}`,
        undefined,
        s,
      );
  }
}

/** Every change returns the updated tournament, which replaces the cached copy. */
export function useTournamentChange(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: Change) => send(id, change),
    onSuccess: (detail, change) => {
      queryClient.setQueryData(tournamentQuery(id).queryKey, detail);
      if (change.kind === "details") {
        void queryClient.invalidateQueries({ queryKey: tournamentsQuery.queryKey, exact: true });
      }
    },
  });
}
