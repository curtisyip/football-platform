import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HomePage } from "./HomePage";

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <HomePage />
    </QueryClientProvider>,
  );
}

function stubFetch(status: number, body: unknown) {
  const fetchMock = vi.fn(async () => Response.json(body, { status }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("HomePage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("calls the same-origin health endpoint and shows OK", async () => {
    const fetchMock = stubFetch(200, { status: "ok", checks: { database: "ok" } });
    renderPage();
    expect(await screen.findByText("API and database OK")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/health", expect.anything());
  });

  it("shows a degraded database from a 503 response", async () => {
    stubFetch(503, { status: "degraded", checks: { database: "fail" } });
    renderPage();
    expect(await screen.findByText("API up, database unavailable")).toBeInTheDocument();
  });

  it("shows unreachable when the API errors", async () => {
    stubFetch(502, "Bad gateway");
    renderPage();
    expect(await screen.findByText("API unreachable")).toBeInTheDocument();
  });
});
