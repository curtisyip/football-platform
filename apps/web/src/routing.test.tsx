import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { routes } from "./router";

const USER = {
  id: "0193f4a2-7c1e-7000-8000-000000000001",
  email: "sam@example.nz",
  name: "Sam Organiser",
  role: "ORGANISER",
};

type Handler = (init: RequestInit | undefined) => Response;

/** Stubs fetch with one handler per "METHOD path". Unlisted calls fail the test. */
function stubApi(handlers: Record<string, Handler>) {
  const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
    const handler = handlers[`${init?.method ?? "GET"} ${path}`];
    if (!handler) throw new Error(`Unexpected request: ${init?.method ?? "GET"} ${path}`);
    return handler(init);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const json = (status: number, body: unknown) => () => Response.json(body, { status });
const health = json(200, { status: "ok", checks: { database: "ok" } });

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

afterEach(() => vi.unstubAllGlobals());

describe("sign-in flow (A1)", () => {
  it("sends a signed-out visitor to sign in, remembering where they were going", async () => {
    stubApi({ "GET /api/auth/me": json(401, { message: "Sign in to continue." }) });
    const router = renderAt("/somewhere?x=1");
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/sign-in");
    expect(router.state.location.search).toBe("?next=%2Fsomewhere%3Fx%3D1");
  });

  it("signs in with the CSRF header, then shows the home page with the user's name", async () => {
    let signedIn = false;
    const fetchMock = stubApi({
      "GET /api/auth/me": () =>
        signedIn ? Response.json(USER) : Response.json({ message: "no" }, { status: 401 }),
      "POST /api/auth/sign-in": () => {
        signedIn = true;
        return Response.json(USER);
      },
      "GET /api/health": health,
    });
    const router = renderAt("/");

    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Email"), "  Sam@Example.NZ ");
    await user.type(screen.getByLabelText("Password"), "a long enough password");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("heading", { name: "Home" })).toBeInTheDocument();
    expect(screen.getByText("Sam Organiser")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/");

    const signInCall = fetchMock.mock.calls.find(([path]) => path === "/api/auth/sign-in");
    const init = signInCall?.[1];
    expect(init?.headers).toMatchObject({ "X-Requested-With": "football-app" });
    expect(JSON.parse(String(init?.body))).toEqual({
      email: "sam@example.nz",
      password: "a long enough password",
    });
  });

  it("shows the server's message when the password is wrong", async () => {
    stubApi({
      "GET /api/auth/me": json(401, { message: "Sign in to continue." }),
      "POST /api/auth/sign-in": json(401, { message: "Email or password is incorrect." }),
    });
    renderAt("/sign-in");
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Email"), "sam@example.nz");
    await user.type(screen.getByLabelText("Password"), "wrong");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Email or password is incorrect.")).toBeInTheDocument();
  });

  it("checks the form before sending anything", async () => {
    const fetchMock = stubApi({ "GET /api/auth/me": json(401, { message: "no" }) });
    renderAt("/sign-in");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Enter your email address.")).toBeInTheDocument();
    expect(screen.getByText("Enter your password.")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("signs out and returns to the sign-in page", async () => {
    let signedIn = true;
    stubApi({
      "GET /api/auth/me": () =>
        signedIn ? Response.json(USER) : Response.json({ message: "no" }, { status: 401 }),
      "GET /api/health": health,
      "POST /api/auth/sign-out": () => {
        signedIn = false;
        return new Response(null, { status: 204 });
      },
    });
    const router = renderAt("/");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/sign-in"));
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
  });
});
