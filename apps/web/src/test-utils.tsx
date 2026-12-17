import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { vi } from "vitest";
import { routes } from "./router";

export const TEST_USER = {
  id: "0193f4a2-7c1e-7000-8000-000000000001",
  email: "sam@example.nz",
  name: "Sam Organiser",
  role: "ORGANISER",
};

export type Handler = (init: RequestInit | undefined) => Response;

/** Stubs fetch with one handler per "METHOD path". Unlisted calls fail the test. */
export function stubApi(handlers: Record<string, Handler>) {
  const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${path}`;
    const handler = handlers[key];
    if (!handler) throw new Error(`Unexpected request: ${key}`);
    return handler(init);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

export const json = (status: number, body: unknown) => () => Response.json(body, { status });

/** The parsed JSON body of the first call to `METHOD path`. */
export function sentBody(fetchMock: ReturnType<typeof stubApi>, method: string, path: string) {
  const call = fetchMock.mock.calls.find(
    ([p, init]) => p === path && (init?.method ?? "GET") === method,
  );
  return JSON.parse(String(call?.[1]?.body)) as unknown;
}

/** Renders the whole app at `path` with a fresh query cache. */
export function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}
