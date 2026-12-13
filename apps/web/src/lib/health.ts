import { healthResponseSchema } from "@football/schemas";
import { queryOptions } from "@tanstack/react-query";
import { getJson } from "./api";

export const healthQuery = queryOptions({
  queryKey: ["health"],
  queryFn: () => getJson("/api/health", healthResponseSchema, [503]),
});
