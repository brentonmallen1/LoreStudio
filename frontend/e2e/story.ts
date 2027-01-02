import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { ADMIN, API_PORT } from "./servers";

/**
 * What a test starts from, made through the API so the test itself is only the journey. Each
 * test has an account and a story of its own, so they pass alone and in any order.
 */

/** A call to the API as this account; fails the test on any refusal. */
export async function call<T>(
  token: string | null,
  method: "GET" | "POST" | "PATCH",
  path: string,
  body?: object,
): Promise<T> {
  const response = await fetch(`http://127.0.0.1:${API_PORT}/api${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body && JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
  return (await response.json()) as T;
}

/** Sign the page in, in Writer mode with the first-run questions and tour done. Returns the token. */
async function signIn(page: Page, account: { username: string; password: string }): Promise<string> {
  const { access_token: token } = await call<{ access_token: string }>(null, "POST", "/auth/login", account);
  const ui = { mode: "writer", welcome: "done", start_here: "done" };
  const prefs = { ls_rail_tour: "seen" };
  await call(token, "PATCH", "/auth/me", { settings: { ui, prefs } });
  await openAs(page, token);
  return token;
}

/** Open this page's browser as the account the token belongs to, changing nothing on the account. */
export async function openAs(page: Page, token: string): Promise<void> {
  await page.addInitScript(`localStorage.setItem("ls_token", ${JSON.stringify(token)})`);
}

/** Sign in as the account that has the sample novel. It is shared, so a test only reads it. */
export function signInAsSeeded(page: Page): Promise<string> {
  return signIn(page, ADMIN);
}

/** Sign in as a writer nobody else is. */
export async function signInAsNewWriter(page: Page): Promise<string> {
  const account = { username: `writer-${randomUUID()}`, password: "browser-tests-only" };
  const { access_token: admin } = await call<{ access_token: string }>(null, "POST", "/auth/login", ADMIN);
  await call(admin, "POST", "/users", { ...account, display_name: "A writer" });
  return signIn(page, account);
}

/** A new story of one section holding these scenes in order, and nothing else. */
export async function newStory(
  token: string,
  scenes: { title: string; text: string }[],
): Promise<{ id: string; sceneIds: string[] }> {
  const { id } = await call<{ id: string }>(token, "POST", "/stories", {
    title: "The Salt Road",
    scaffold: false,
  });
  const add = (node: object) =>
    call<{ id: string }>(token, "POST", `/stories/${id}/structure`, node).then((made) => made.id);
  const parent_id = await add({ title: "Part One", level: 0, level_type: "section" });
  const sceneIds: string[] = [];
  for (const [position, { title, text }] of scenes.entries()) {
    const content = text && `<p>${text}</p>`;
    sceneIds.push(await add({ title, content, parent_id, level: 1, level_type: "scene", position }));
  }
  return { id, sceneIds };
}
