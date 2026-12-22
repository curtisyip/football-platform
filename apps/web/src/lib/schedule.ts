import {
  placementResultSchema,
  scheduleViewSchema,
  type MatchPlacementInput,
  type ScheduleView,
} from "@football/schemas";
import { pitchLabel, scheduleConflicts, type ScheduleConflict } from "@football/engine";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { getJson, sendJson } from "./api";
import { formatMatchDay } from "./match-days";

export const scheduleQuery = (tournamentId: string) =>
  queryOptions({
    queryKey: ["tournaments", tournamentId, "schedule"],
    queryFn: () => getJson(`/api/tournaments/${tournamentId}/schedule`, scheduleViewSchema),
  });

/** Places, moves or unplaces a match; the response replaces the cached schedule. */
export function usePlaceMatch(tournamentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ fixtureId, body }: { fixtureId: string; body: MatchPlacementInput }) =>
      sendJson(
        "PUT",
        `/api/tournaments/${tournamentId}/fixtures/${fixtureId}/placement`,
        body,
        placementResultSchema,
      ),
    onSuccess: (result) => {
      queryClient.setQueryData(scheduleQuery(tournamentId).queryKey, result.schedule);
      // The desk shows times and match days too.
      void queryClient.invalidateQueries({ queryKey: ["tournaments", tournamentId, "desk"] });
    },
  });
}

/** Postpone (no new time yet), cancel or reinstate a match (I1; decision 0015). */
export function useMatchState(tournamentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      fixtureId,
      action,
    }: {
      fixtureId: string;
      action: "postpone" | "cancel" | "reinstate";
    }) =>
      sendJson(
        "POST",
        `/api/tournaments/${tournamentId}/fixtures/${fixtureId}/${action}`,
        {},
        placementResultSchema,
      ),
    onSuccess: (result) => {
      queryClient.setQueryData(scheduleQuery(tournamentId).queryKey, result.schedule);
      void queryClient.invalidateQueries({ queryKey: ["tournaments", tournamentId, "desk"] });
    },
  });
}

/**
 * Wall-clock milliseconds for a local date and time. Every time in one tournament is in
 * its own zone, so comparing wall-clock times is enough for a preview; the API, which
 * works in real instants, has the last word (CLAUDE.md, rule 1).
 */
export const wallClock = (date: string, time: string) => Date.parse(`${date}T${time}:00Z`);

export interface Candidate {
  fixtureId: string;
  pitchId: string;
  date: string;
  time: string;
}

/**
 * The conflicts the schedule would have with one match placed as `candidate`, for the
 * slot picker's instant warnings (F2). Only conflicts involving that match.
 */
export function previewConflicts(view: ScheduleView, candidate: Candidate): ScheduleConflict[] {
  const oneDay = view.tournament.startDate === view.tournament.endDate;
  const severalVenues = new Set(view.pitches.map((p) => p.venueName)).size > 1;
  const pitchName = (id: string) => {
    const p = view.pitches.find((x) => x.id === id);
    return p ? pitchLabel(p.venueName, p.name, severalVenues) : "?";
  };
  const matches = view.fixtures.map((f) => {
    const placed =
      f.id === candidate.fixtureId
        ? { pitchId: candidate.pitchId, date: candidate.date, time: candidate.time }
        : f.placement;
    return {
      id: f.id,
      label: `${f.ageGroupName} ${f.label}`,
      pitchId: placed?.pitchId ?? null,
      pitchName: placed ? pitchName(placed.pitchId) : null,
      start: placed ? wallClock(placed.date, placed.time) : null,
      teams: [f.home, f.away].flatMap((s) => (s.id ? [{ id: s.id, name: s.name }] : [])),
      feeders: f.feederIds,
    };
  });
  return scheduleConflicts(matches, view.tournament, (ms) => {
    const iso = new Date(ms).toISOString();
    const time = iso.slice(11, 16);
    return oneDay ? time : `${formatMatchDay(iso.slice(0, 10))} ${time}`;
  }).filter((c) => c.fixtureIds.includes(candidate.fixtureId));
}

/** When a pitch is next free on a day: the end of its last match, or 09:00. */
export function nextFreeTime(view: ScheduleView, pitchId: string, date: string, skip: string) {
  const ends = view.fixtures
    .filter((f) => f.id !== skip && f.placement?.pitchId === pitchId && f.placement.date === date)
    .map(
      (f) => wallClock(date, f.placement?.time ?? "00:00") + view.tournament.matchMinutes * 60_000,
    );
  if (ends.length === 0) return "09:00";
  const latest = new Date(Math.max(...ends)).toISOString().slice(11, 16);
  return latest < "23:59" ? latest : "09:00";
}
