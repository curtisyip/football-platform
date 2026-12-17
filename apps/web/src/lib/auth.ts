import { currentUserSchema, type CurrentUser, type SignInRequest } from "@football/schemas";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError, getJson, sendJson } from "./api";

/** The signed-in user, or null when there is no valid session. */
export const currentUserQuery = queryOptions({
  queryKey: ["auth", "me"],
  queryFn: async (): Promise<CurrentUser | null> => {
    try {
      return await getJson("/api/auth/me", currentUserSchema);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return null;
      throw error;
    }
  },
  staleTime: 5 * 60_000,
  retry: false,
});

export function useSignIn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: SignInRequest) =>
      sendJson("POST", "/api/auth/sign-in", body, currentUserSchema),
    onSuccess: (user) => queryClient.setQueryData(currentUserQuery.queryKey, user),
  });
}

export function useSignOut() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => sendJson("POST", "/api/auth/sign-out"),
    onSettled: () => {
      // Drop everything cached for this user, then mark them signed out.
      queryClient.clear();
      queryClient.setQueryData(currentUserQuery.queryKey, null);
    },
  });
}

/** Only same-app paths are allowed as a post-sign-in destination (no open redirects). */
export function safeNextPath(next: string | null): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/";
  return next;
}
