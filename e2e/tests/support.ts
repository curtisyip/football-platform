import { expect, type Page } from "@playwright/test";

export function credentials(role: "organiser" | "desk" = "organiser") {
  const email = role === "desk" ? process.env.E2E_DESK_EMAIL : process.env.E2E_EMAIL;
  const password = process.env.E2E_PASSWORD;
  if (!email || !password) throw new Error("global-setup did not create the e2e accounts");
  return { email, password };
}

export async function signIn(page: Page, role: "organiser" | "desk" = "organiser"): Promise<void> {
  const { email, password } = credentials(role);
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Tournaments" })).toBeVisible();
}

/** A name unique to this test run, so parallel tests never collide. */
export function unique(prefix: string): string {
  return `${prefix} ${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Sets up a full draw through the real API from inside the signed-in page (same origin,
 * real CSRF checks): a tournament, a U10 age group and 16 teams in 4 pools of 4. Team
 * "P1" is Pool P, position 1. With `lock`, the draw is locked too; with `poolResults`,
 * every pool match is then won 1-0 by the higher-placed team, so each pool finishes in
 * draw order. Returns the age group page's path and the tournament id.
 */
export async function fullDraw(
  page: Page,
  name: string,
  options: { lock?: boolean; poolResults?: boolean } = {},
): Promise<{ path: string; tournamentId: string }> {
  return page.evaluate(
    async ({ tournamentName, lock, poolResults }) => {
      const call = async (method: string, path: string, body?: unknown) => {
        const headers = { "Content-Type": "application/json", "X-Requested-With": "football-app" };
        const res = await fetch(
          path,
          body === undefined
            ? { method, headers }
            : { method, headers, body: JSON.stringify(body) },
        );
        if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
        return res.json();
      };
      const t = await call("POST", "/api/tournaments", {
        name: tournamentName,
        startDate: "2027-01-16",
        endDate: "2027-01-17",
      });
      const withAgeGroup = await call("POST", `/api/tournaments/${t.id}/age-groups`, {
        name: "U10",
      });
      const ageGroupId: string = withAgeGroup.ageGroups[0].id;
      const base = `/api/tournaments/${t.id}/age-groups/${ageGroupId}`;
      const detail = await call("GET", base);
      for (const pool of detail.pools as { id: string; name: string }[]) {
        for (const position of [1, 2, 3, 4]) {
          const added = await call("POST", `${base}/teams`, {
            name: `${pool.name}${position}`,
            clubName: `Club ${pool.name}${position}`,
          });
          const team = added.ageGroup.teams.find(
            (x: { name: string }) => x.name === `${pool.name}${position}`,
          );
          await call("PUT", `${base}/teams/${team.id}/placement`, { poolId: pool.id });
        }
      }
      if (lock) await call("POST", `${base}/draw/lock`, {});
      if (lock && poolResults) {
        const desk = await call("GET", `/api/tournaments/${t.id}/desk`);
        for (const f of desk.fixtures as { id: string; stage: string; resultVersion: number }[]) {
          if (f.stage !== "POOL") continue;
          await call("PUT", `/api/tournaments/${t.id}/fixtures/${f.id}/result`, {
            saveKey: crypto.randomUUID(),
            expectedVersion: f.resultVersion,
            change: { kind: "score", homeGoals: 1, awayGoals: 0 },
          });
        }
      }
      return {
        path: `/tournaments/${t.id}/age-groups/${ageGroupId}`,
        tournamentId: t.id as string,
      };
    },
    {
      tournamentName: name,
      lock: options.lock ?? false,
      poolResults: options.poolResults ?? false,
    },
  );
}
