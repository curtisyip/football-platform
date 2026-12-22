import {
  bulkPreviewSchema,
  noticeListSchema,
  placementResultSchema,
  scheduleViewSchema,
  type BulkApply,
  type BulkInput,
  type MatchPlacementInput,
  type NoticeInput,
  type ScheduleFixture,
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

export type MatchAction = "postpone" | "cancel" | "reinstate";

/** Postpone (no new time yet), cancel or reinstate a match, with a notice (I1, I2). */
export function useMatchState(tournamentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      fixtureId,
      action,
      notice,
    }: {
      fixtureId: string;
      action: MatchAction;
      notice?: string | undefined;
    }) =>
      sendJson(
        "POST",
        `/api/tournaments/${tournamentId}/fixtures/${fixtureId}/${action}`,
        notice ? { notice } : {},
        placementResultSchema,
      ),
    onSuccess: (result) => {
      queryClient.setQueryData(scheduleQuery(tournamentId).queryKey, result.schedule);
      void queryClient.invalidateQueries({ queryKey: ["tournaments", tournamentId, "desk"] });
      void queryClient.invalidateQueries({ queryKey: noticesQuery(tournamentId).queryKey });
    },
  });
}

export const noticesQuery = (tournamentId: string) =>
  queryOptions({
    queryKey: ["tournaments", tournamentId, "notices"],
    queryFn: () => getJson(`/api/tournaments/${tournamentId}/notices`, noticeListSchema),
  });

/** Publish a notice, or clear one (I3; decision 0015). */
export function useNoticeChange(tournamentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (
      change: { kind: "create"; body: NoticeInput } | { kind: "clear"; noticeId: string },
    ) =>
      change.kind === "create"
        ? sendJson(
            "POST",
            `/api/tournaments/${tournamentId}/notices`,
            change.body,
            noticeListSchema,
          )
        : sendJson(
            "POST",
            `/api/tournaments/${tournamentId}/notices/${change.noticeId}/clear`,
            {},
            noticeListSchema,
          ),
    onSuccess: (list) => {
      queryClient.setQueryData(noticesQuery(tournamentId).queryKey, list);
      void queryClient.invalidateQueries({ queryKey: scheduleQuery(tournamentId).queryKey });
    },
  });
}

/** Today in the tournament's time zone (YYYY-MM-DD). */
export function todayIn(timeZone: string, now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(now);
}

/** A live day: today is one of the tournament's days, so notices are on by default (I2). */
export function isLiveDay(view: ScheduleView, now = new Date()): boolean {
  const today = todayIn(view.tournament.timeZone, now);
  return today >= view.tournament.startDate && today <= view.tournament.endDate;
}

/** A first draft of a notice about a change to a match (I2); the organiser edits it. */
export function draftNotice(
  view: ScheduleView,
  f: ScheduleFixture,
  change: { kind: "move"; pitchId: string; date: string; time: string } | { kind: MatchAction },
): string {
  const match = `${f.ageGroupName} ${f.label} (${f.home.name} v ${f.away.name})`;
  const severalVenues = new Set(view.pitches.map((p) => p.venueName)).size > 1;
  const slot = (pitchId: string, date: string, time: string) => {
    const p = view.pitches.find((x) => x.id === pitchId);
    const pitch = p ? pitchLabel(p.venueName, p.name, severalVenues) : "?";
    return `${formatMatchDay(date)} ${time} on ${pitch}`;
  };
  switch (change.kind) {
    case "move": {
      const was = f.placement
        ? ` from ${slot(f.placement.pitchId, f.placement.date, f.placement.time)}`
        : "";
      return `${match} has moved${was} to ${slot(change.pitchId, change.date, change.time)}.`;
    }
    case "postpone":
      return `${match} is postponed. A new time will follow.`;
    case "cancel":
      return `${match} is cancelled.`;
    case "reinstate":
      return `${match} will be played. Time to be confirmed.`;
  }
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

/** What a bulk shift or pitch move would do (I7; decision 0015). Changes nothing. */
export function useBulkPreview(tournamentId: string) {
  return useMutation({
    mutationFn: (change: BulkInput) =>
      sendJson(
        "POST",
        `/api/tournaments/${tournamentId}/schedule/bulk/preview`,
        change,
        bulkPreviewSchema,
      ),
  });
}

/** Apply a previewed bulk change: one logged change, one notice (I8). */
export function useBulkApply(tournamentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: BulkApply) =>
      sendJson(
        "POST",
        `/api/tournaments/${tournamentId}/schedule/bulk`,
        body,
        placementResultSchema,
      ),
    onSuccess: (result) => {
      queryClient.setQueryData(scheduleQuery(tournamentId).queryKey, result.schedule);
      void queryClient.invalidateQueries({ queryKey: ["tournaments", tournamentId, "desk"] });
      void queryClient.invalidateQueries({ queryKey: noticesQuery(tournamentId).queryKey });
    },
  });
}
