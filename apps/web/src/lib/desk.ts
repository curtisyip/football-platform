import {
  deskFixtureSchema,
  deskViewSchema,
  resultConflictSchema,
  resultPreviewSchema,
  resultSaveResponseSchema,
  type DeskFixture,
  type DeskView,
  type ResultChange,
} from "@football/schemas";
import { queryOptions, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ApiError, getJson, sendJson } from "./api";

export const deskQuery = (tournamentId: string) =>
  queryOptions({
    queryKey: ["tournaments", tournamentId, "desk"],
    queryFn: () => getJson(`/api/tournaments/${tournamentId}/desk`, deskViewSchema),
  });

/**
 * Puts fixtures the server returned into the cached desk list, and refreshes the age
 * group's standings and bracket. Where the age group has a bracket, the desk list is
 * fetched again too: a result can fill or change bracket sides (decision 0008 §3).
 */
export function replaceFixture(
  queryClient: QueryClient,
  tournamentId: string,
  ...fixtures: DeskFixture[]
) {
  const byId = new Map(fixtures.map((f) => [f.id, f]));
  const key = deskQuery(tournamentId).queryKey;
  queryClient.setQueryData(key, (view: DeskView | undefined) =>
    view ? { ...view, fixtures: view.fixtures.map((f) => byId.get(f.id) ?? f) } : view,
  );
  const ageGroupIds = new Set(fixtures.map((f) => f.ageGroupId));
  const view = queryClient.getQueryData<DeskView>(key);
  for (const ageGroupId of ageGroupIds) {
    for (const part of ["standings", "bracket"]) {
      void queryClient.invalidateQueries({
        queryKey: ["tournaments", tournamentId, "age-groups", ageGroupId, part],
      });
    }
    if (view?.fixtures.some((f) => f.ageGroupId === ageGroupId && f.stage !== "POOL")) {
      void queryClient.invalidateQueries({ queryKey: key });
    }
  }
}

/** What a correction would change (G4). Changes nothing on the server. */
export function useResultPreview(tournamentId: string) {
  return useMutation({
    mutationFn: (input: { fixtureId: string; change: ResultChange }) =>
      sendJson(
        "POST",
        `/api/tournaments/${tournamentId}/fixtures/${input.fixtureId}/result-preview`,
        { change: input.change },
        resultPreviewSchema,
      ),
  });
}

export function useKickOff(tournamentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { fixtureId: string; started: boolean }) =>
      sendJson(
        "PUT",
        `/api/tournaments/${tournamentId}/fixtures/${input.fixtureId}/kick-off`,
        { started: input.started },
        deskFixtureSchema,
      ),
    onSuccess: (fixture) => replaceFixture(queryClient, tournamentId, fixture),
  });
}

// ---------- Saves that are never lost silently (G5; decision 0007 §3, §5) ----------

/** Timing, exported so tests can shorten it. */
export const deskSaveTiming = { retryDelaysMs: [1000, 2000, 4000], savedVisibleMs: 15_000 };

export type EntryState = "saving" | "retrying" | "saved" | "failed" | "refused";

export interface DeskEntry {
  fixtureId: string;
  /** e.g. "U9 Pool A: Harbourside 2-1 Lakeside", so a failed entry makes sense on its own. */
  summary: string;
  change: ResultChange;
  /** Kept for every retry of this entry, so the server applies it once. */
  saveKey: string;
  expectedVersion: number;
  /** Knockout matches the correction preview said this clears (decision 0008 §5). */
  confirmClears?: string[] | undefined;
  state: EntryState;
  message?: string | undefined;
}

type Entries = Record<string, DeskEntry>;
const storageKey = (tournamentId: string) => `football-desk-entries:${tournamentId}`;

/** Entries not confirmed saved when the page was last open. Never sent again by themselves. */
function restore(tournamentId: string): Entries {
  try {
    const raw = localStorage.getItem(storageKey(tournamentId));
    const stored = raw ? (JSON.parse(raw) as Entries) : {};
    return Object.fromEntries(
      Object.entries(stored).map(([id, e]) => [
        id,
        e.state === "saving" || e.state === "retrying"
          ? {
              ...e,
              state: "failed",
              message: "Not confirmed before the page closed. Retry to save it.",
            }
          : e,
      ]),
    );
  } catch {
    return {};
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Server and network trouble is worth retrying; a refusal (4xx) is not. */
const retryable = (error: unknown) =>
  !(error instanceof ApiError) ||
  error.status >= 500 ||
  error.status === 408 ||
  error.status === 429;

function subscribeOnline(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

/**
 * Score saves for one tournament's desk. Each entry shows saving, saved or failed; a save
 * that fails for want of a connection is retried after 1, 2 and 4 seconds, then waits for
 * Retry. Unsaved entries are kept in local storage across reloads.
 */
export function useDeskSaves(tournamentId: string) {
  const queryClient = useQueryClient();
  const [entries, setEntries] = useState<Entries>(() => restore(tournamentId));
  const entriesRef = useRef(entries);
  const [unreachable, setUnreachable] = useState(false);
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine);
  // Retries stop when the desk closes; the entry stays in local storage for next time.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    entriesRef.current = entries;
    const unsaved = Object.fromEntries(
      Object.entries(entries).filter(([, e]) => e.state !== "saved"),
    );
    if (Object.keys(unsaved).length > 0) {
      localStorage.setItem(storageKey(tournamentId), JSON.stringify(unsaved));
    } else {
      localStorage.removeItem(storageKey(tournamentId));
    }
  }, [entries, tournamentId]);

  /** Updates an entry only if it is still the same attempt (same save key). */
  const patch = useCallback((entry: DeskEntry, change: Partial<DeskEntry>) => {
    setEntries((prev) => {
      const current = prev[entry.fixtureId];
      if (!current || current.saveKey !== entry.saveKey) return prev;
      return { ...prev, [entry.fixtureId]: { ...current, ...change } };
    });
  }, []);

  const send = useCallback(
    async (entry: DeskEntry) => {
      const url = `/api/tournaments/${tournamentId}/fixtures/${entry.fixtureId}/result`;
      const body = {
        saveKey: entry.saveKey,
        expectedVersion: entry.expectedVersion,
        change: entry.change,
        ...(entry.confirmClears?.length ? { confirmClears: entry.confirmClears } : {}),
      };
      for (let attempt = 0; mounted.current; attempt++) {
        try {
          const res = await sendJson("PUT", url, body, resultSaveResponseSchema);
          setUnreachable(false);
          replaceFixture(queryClient, tournamentId, res.fixture, ...res.cleared);
          patch(entry, { state: "saved", message: undefined });
          setTimeout(() => {
            setEntries((prev) => {
              const current = prev[entry.fixtureId];
              if (current?.saveKey !== entry.saveKey || current.state !== "saved") return prev;
              const { [entry.fixtureId]: _done, ...rest } = prev;
              return rest;
            });
          }, deskSaveTiming.savedVisibleMs);
          return;
        } catch (error) {
          if (!retryable(error)) {
            setUnreachable(false);
            const conflict =
              error instanceof ApiError ? resultConflictSchema.safeParse(error.body) : null;
            if (conflict?.success) replaceFixture(queryClient, tournamentId, conflict.data.fixture);
            patch(entry, {
              state: "refused",
              message: error instanceof Error ? error.message : "The save was refused.",
            });
            return;
          }
          if (!(error instanceof ApiError)) setUnreachable(true);
          const delay = deskSaveTiming.retryDelaysMs[attempt];
          if (delay === undefined) {
            patch(entry, {
              state: "failed",
              message: "Not saved. Check the connection, then press Retry.",
            });
            return;
          }
          patch(entry, { state: "retrying", message: "Not saved yet. Trying again…" });
          await sleep(delay);
        }
      }
    },
    [patch, queryClient, tournamentId],
  );

  const submit = useCallback(
    (
      fixture: DeskFixture,
      change: ResultChange,
      summary: string,
      expectedVersion = fixture.resultVersion,
      confirmClears?: string[],
    ) => {
      const entry: DeskEntry = {
        fixtureId: fixture.id,
        summary,
        change,
        saveKey: crypto.randomUUID(),
        expectedVersion,
        confirmClears,
        state: "saving",
      };
      setEntries((prev) => ({ ...prev, [fixture.id]: entry }));
      void send(entry);
    },
    [send],
  );

  /** Sends the same entry again, with the same save key, so it can never apply twice. */
  const retry = useCallback(
    (fixtureId: string) => {
      const entry = entriesRef.current[fixtureId];
      if (!entry) return;
      const again: DeskEntry = { ...entry, state: "saving", message: undefined };
      setEntries((prev) => ({ ...prev, [fixtureId]: again }));
      void send(again);
    },
    [send],
  );

  const dismiss = useCallback((fixtureId: string) => {
    setEntries((prev) => {
      const { [fixtureId]: _gone, ...rest } = prev;
      return rest;
    });
  }, []);

  return { entries, submit, retry, dismiss, connectionProblem: !online || unreachable };
}
