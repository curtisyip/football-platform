import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TEST_USER, json, renderAt, sentBody, stubApi } from "@/test-utils";

// Club logos by link (J12; decision 0019).

const C = "0193f4a2-7c1e-7000-8000-0000000000c1";
const club = { id: C, name: "Kauri Park FC", teamCount: 2, logoUrl: null };
const LOGO = "https://kauripark.example.nz/logo.png";

afterEach(() => vi.unstubAllGlobals());

describe("club logos (J12)", () => {
  it("shows initials until a logo link is saved, then the logo", async () => {
    const api = stubApi({
      "GET /api/auth/me": json(200, TEST_USER),
      "GET /api/clubs": json(200, [club]),
      [`PUT /api/clubs/${C}/logo`]: json(200, [{ ...club, logoUrl: LOGO }]),
    });
    renderAt("/clubs");
    expect(await screen.findByRole("heading", { name: "Club logos" })).toBeVisible();
    expect(await screen.findByText("KP")).toBeVisible();
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Kauri Park FC"), LOGO);
    await userEvent.click(save);
    expect(await screen.findByText("Saved.")).toBeVisible();
    expect(sentBody(api, "PUT", `/api/clubs/${C}/logo`)).toEqual({ logoUrl: LOGO });
    const img = screen.getByRole("img", { name: "Kauri Park FC logo" });
    expect(img).toHaveAttribute("src", LOGO);
    expect(img).toHaveAttribute("referrerpolicy", "no-referrer");
  });

  it("shows the API's message when a link is refused", async () => {
    stubApi({
      "GET /api/auth/me": json(200, TEST_USER),
      "GET /api/clubs": json(200, [club]),
      [`PUT /api/clubs/${C}/logo`]: json(400, {
        message: "Paste a link that starts with https://.",
      }),
    });
    renderAt("/clubs");
    await userEvent.type(await screen.findByLabelText("Kauri Park FC"), "http://x.nz/a.png");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Paste a link that starts with https://.",
    );
  });
});
