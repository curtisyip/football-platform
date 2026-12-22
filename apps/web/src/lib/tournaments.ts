import {
  tournamentDetailSchema,
  tournamentSummarySchema,
  type AgeGroupCreateInput,
  type AgeGroupInput,
  type PitchInput,
  type PublicInfoInput,
  type TournamentRulesInput,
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
  | { kind: "rules"; body: TournamentRulesInput }
  | { kind: "publicInfo"; body: PublicInfoInput }
  | { kind: "grantDesk"; email: string }
  | { kind: "revokeDesk"; userId: string }
  | { kind: "addVenue"; body: VenueInput }
  | { kind: "updateVenue"; venueId: string; body: VenueInput }
  | { kind: "deleteVenue"; venueId: string }
  | { kind: "addPitch"; venueId: string; body: PitchInput }
  | { kind: "updatePitch"; venueId: string; pitchId: string; body: PitchInput }
  | { kind: "deletePitch"; venueId: string; pitchId: string }
  | { kind: "addAgeGroup"; body: AgeGroupCreateInput }
  | { kind: "updateAgeGroup"; ageGroupId: string; body: AgeGroupInput }
  | { kind: "deleteAgeGroup"; ageGroupId: string };

function send(id: string, change: Change): Promise<TournamentDetail> {
  const base = `/api/tournaments/${id}`;
  const venue = (venueId: string) => `${base}/venues/${venueId}`;
  const s = tournamentDetailSchema;
  switch (change.kind) {
    case "details":
      return sendJson("PUT", base, change.body, s);
    case "rules":
      return sendJson("PUT", `${base}/rules`, change.body, s);
    case "publicInfo":
      return sendJson("PUT", `${base}/public-info`, change.body, s);
    case "grantDesk":
      return sendJson("POST", `${base}/desk-access`, { email: change.email }, s);
    case "revokeDesk":
      return sendJson("DELETE", `${base}/desk-access/${change.userId}`, undefined, s);
    case "addVenue":
      return sendJson("POST", `${base}/venues`, change.body, s);
    case "updateVenue":
      return sendJson("PATCH", venue(change.venueId), change.body, s);
    case "deleteVenue":
      return sendJson("DELETE", venue(change.venueId), undefined, s);
    case "addPitch":
      return sendJson("POST", `${venue(change.venueId)}/pitches`, change.body, s);
    case "updatePitch":
      return sendJson(
        "PATCH",
        `${venue(change.venueId)}/pitches/${change.pitchId}`,
        change.body,
        s,
      );
    case "deletePitch":
      return sendJson("DELETE", `${venue(change.venueId)}/pitches/${change.pitchId}`, undefined, s);
    case "addAgeGroup":
      return sendJson("POST", `${base}/age-groups`, change.body, s);
    case "updateAgeGroup":
      return sendJson("PATCH", `${base}/age-groups/${change.ageGroupId}`, change.body, s);
    case "deleteAgeGroup":
      return sendJson("DELETE", `${base}/age-groups/${change.ageGroupId}`, undefined, s);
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
      if (change.kind === "rules") {
        // Standings and bracket sides are derived from the rules.
        void queryClient.invalidateQueries({ queryKey: ["tournaments", id, "age-groups"] });
      }
    },
  });
}
